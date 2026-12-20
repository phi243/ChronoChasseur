import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, StatusBar, BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import ModeHeader from '../components/ModeHeader';
import AppIcon from '../components/AppIcon';
import PairBoard from '../components/PairBoard';
import { getEventPool, recordEventHistory, type EventData } from '../utils/events';
import { getEraLabel } from '../constants/game';
import { modeInfo } from '../constants/modes';
import { getStage, starsForPairs, CHAPTERS } from '../services/campaignService';
import { addExperience } from '../services/levelService';
import { play as playSound } from '../services/soundService';
import { finishFreeGame, finishStage, hapticResult, hapticTap } from '../utils/modeRuntime';
import type { WikiLang } from '../services/wikiEventsService';
import { PAIR_LEVELS, pickPair } from '../utils/pairs';
import { cleanFilters, withFilterLabel } from '../utils/gameFilters';
import { TutorialTarget, useTutorial, usePracticeTour } from '../tutorial/TutorialContext';
import { PRACTICE_ROUNDS } from '../tutorial/tours';

/**
 * « Avant ou après ? » : deux événements, lequel s'est produit en premier ?
 *
 * Partie libre (60 s) : cinq niveaux. Plus la série monte, plus les deux
 * dates sont proches (300 ans et plus → moins de 10 ans). Une erreur coûte
 * 5 secondes et fait redescendre d'un niveau. Les deux années s'affichent
 * après chaque réponse : on apprend en jouant.
 *
 * Étape de campagne : 10 paires dans une époque, de plus en plus serrées,
 * sans chrono ; les étoiles dépendent des bonnes réponses.
 */

type Props = NativeStackScreenProps<RootStackParamList, 'AvantApres'>;

const GAME_SECONDS = 60;
const WRONG_PENALTY = 5;
/**
 * Temps rendu par une bonne réponse : 30 s si elle a pris 20 s ou moins,
 * 15 s au-delà. Le chrono ne dépasse jamais sa valeur de départ : aux
 * niveaux serrés on réfléchit plus longtemps, et le temps baisse peu à peu.
 */
const FAST_ANSWER_SECONDS = 20;
const BONUS_FAST = 30;
const BONUS_SLOW = 15;
const LEVELS = PAIR_LEVELS;
const LEVEL_EVERY = 4;

export default function AvantApresScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const stage = route.params?.stageId ? getStage(route.params.stageId) : null;
  const isStage = !!stage;
  // Entraînement du tutoriel : quelques paires, sans chrono ni record.
  const practice = !isStage && !!route.params?.practice;
  const timed = !isStage && !practice;
  const tutorial = useTutorial();
  usePracticeTour('practice.avantapres', practice);
  // Partie « À la carte » : un thème, un siècle ou un pays (jamais pour une étape).
  const filters = useMemo(() => (stage ? {} : cleanFilters(route.params?.filters)), [stage, route.params?.filters]);
  const color = isStage
    ? CHAPTERS.find((c) => c.key === stage!.chapter)?.color ?? modeInfo('avantapres').color
    : modeInfo('avantapres').color;

  const [pool, setPool] = useState<EventData[] | null>(null);
  const [pair, setPair] = useState<[EventData, EventData] | null>(null);
  const [chosen, setChosen] = useState<0 | 1 | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [timeLeft, setTimeLeft] = useState(GAME_SECONDS);
  const [answered, setAnswered] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [lastPoints, setLastPoints] = useState<number | null>(null);

  const usedRef = useRef<Set<string>>(new Set());
  const bestStreakRef = useRef(0);
  const endingRef = useRef(false);
  const pausedRef = useRef(false);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Réponse affichée : le chrono s'arrête jusqu'à « Suivant ». */
  const revealedRef = useRef(false);
  /** Secondes passées sur la paire en cours (hors pause et hors lecture de la réponse). */
  const pairSecondsRef = useRef(0);
  const [timeBonus, setTimeBonus] = useState<number | null>(null);
  const stats = useRef({ score: 0, answered: 0, correct: 0 });

  const level = Math.min(LEVELS.length - 1, Math.floor(streak / LEVEL_EVERY));

  // ----- Chargement -----
  useEffect(() => {
    (async () => {
      const lang = language as WikiLang;
      let p = await getEventPool({
        count: isStage ? 80 : 240,
        yearMin: stage?.yearMin ?? filters.yearMin,
        yearMax: stage?.yearMax ?? filters.yearMax,
        category: filters.category,
        countryKey: filters.countryKey,
        lang,
      });
      // Expédition sur une fenêtre trop pauvre : on élargit à toute l'époque.
      if (stage && p.length < 12) {
        const ch = CHAPTERS.find((c) => c.key === stage.chapter);
        if (ch) p = await getEventPool({ count: 80, yearMin: ch.yearMin, yearMax: ch.yearMax, lang });
      }
      setPool(p);
    })().catch(() => setPool([]));
    return () => { if (advanceTimer.current) clearTimeout(advanceTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nextPair = useCallback((p: EventData[], streakNow: number, index: number) => {
    let min: number; let max: number;
    if (stage) {
      // Étape : écarts proportionnels à l'époque, de plus en plus serrés.
      const span = Math.max(10, stage.yearMax - stage.yearMin);
      const f = Math.pow(1 - index / stage.count, 2);
      min = Math.max(1, Math.round(span * 0.3 * f));
      max = Math.max(min + 4, min * 3);
    } else {
      const lv = LEVELS[Math.min(LEVELS.length - 1, Math.floor(streakNow / LEVEL_EVERY))];
      min = lv.min; max = lv.max;
    }
    setPair(pickPair(p, min, max, usedRef.current));
    setChosen(null);
    setLastPoints(null);
    setTimeBonus(null);
    pairSecondsRef.current = 0;
  }, [stage]);

  useEffect(() => {
    if (pool && pool.length >= 6 && !pair) nextPair(pool, 0, 0);
  }, [pool, pair, nextPair]);

  // ----- Fin -----
  const finish = useCallback(async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    const s = stats.current;
    if (practice) {
      if (s.answered >= PRACTICE_ROUNDS.avantapres) void tutorial.completeChapter('avantapres');
      navigation.goBack();
      return;
    }
    if (stage) {
      const stars = starsForPairs(s.correct, stage.count);
      await finishStage(navigation, {
        stageId: stage.id,
        stars,
        score: s.score,
        detail: t('avantApres.stageDetail', { n: s.correct, total: stage.count }),
        pairStreak: bestStreakRef.current,
      });
    } else {
      await finishFreeGame(navigation, {
        mode: 'avantapres',
        score: s.score,
        played: s.answered,
        maxStreak: bestStreakRef.current,
        filters,
      });
    }
  }, [navigation, stage, t, filters, practice, tutorial]);

  // ----- Chrono (partie libre) -----
  // Minuteur continu : les secondes passées en pause (fenêtre « Quitter ? ») ne comptent pas.
  const started = !!pair;
  useEffect(() => {
    if (!timed || !started) return;
    const id = setInterval(() => {
      if (!pausedRef.current && !endingRef.current && !revealedRef.current) {
        pairSecondsRef.current += 1;
        setTimeLeft((v) => Math.max(0, v - 1));
      }
    }, 1000);
    return () => clearInterval(id);
  }, [timed, started]);
  useEffect(() => {
    if (timed && started && timeLeft <= 0) finish();
  }, [timeLeft, timed, started, finish]);

  // ----- Réponse -----
  const answer = (idx: 0 | 1) => {
    if (!pair || chosen !== null || endingRef.current) return;
    hapticTap();
    const [a, b] = pair;
    const firstIdx: 0 | 1 = a.year < b.year ? 0 : 1;
    const ok = idx === firstIdx;
    const gap = Math.abs(a.year - b.year);
    setChosen(idx);
    hapticResult(ok);
    playSound(ok ? 'success' : 'error');

    const newStreak = ok ? streak + 1 : 0;
    const lvl = Math.min(LEVELS.length - 1, Math.floor(streak / LEVEL_EVERY));
    const pts = ok
      ? Math.round((isStage ? 100 : 10 * (lvl + 1)) * (newStreak >= 5 ? 1.5 : 1))
      : 0;
    setLastPoints(ok ? pts : null);
    setStreak(newStreak);
    bestStreakRef.current = Math.max(bestStreakRef.current, newStreak);
    stats.current.score += pts;
    stats.current.answered += 1;
    if (ok) stats.current.correct += 1;
    setScore(stats.current.score);
    setAnswered(stats.current.answered);
    setCorrectCount(stats.current.correct);
    if (timed) {
      if (ok) {
        const bonus = pairSecondsRef.current <= FAST_ANSWER_SECONDS ? BONUS_FAST : BONUS_SLOW;
        setTimeLeft((v) => Math.min(GAME_SECONDS, v + bonus));
        setTimeBonus(bonus);
      } else {
        setTimeLeft((v) => Math.max(0, v - WRONG_PENALTY));
      }
    }

    // Historique (encyclopédie, activité) : écart 0 si juste, sinon l'écart réel.
    for (const ev of [a, b]) {
      recordEventHistory(String(ev.id), ev._source ?? 'local', ev.year, ok ? 0 : gap, 'avantapres').catch(() => {});
    }
    addExperience(ok ? 4 : 1).catch(() => {});

    // Le chrono est en pause tant que la réponse est affichée : le joueur lit
    // les deux cartes (« Lire la suite ») et continue quand il le souhaite.
    revealedRef.current = true;
    tutorial.signal('aa.answered');
  };

  const goNext = (streakNow: number = streak) => {
    if (advanceTimer.current) { clearTimeout(advanceTimer.current); advanceTimer.current = null; }
    revealedRef.current = false;
    tutorial.signal('aa.next');
    if (endingRef.current || !pool) return;
    if (stage && stats.current.answered >= stage.count) { finish(); return; }
    if (practice && stats.current.answered >= PRACTICE_ROUNDS.avantapres) { finish(); return; }
    nextPair(pool, streakNow, stats.current.answered);
  };

  // ----- Quitter -----
  const onQuit = useCallback(async () => {
    pausedRef.current = true;
    const ok = await dialog.confirm({
      icon: 'exit-outline',
      title: t('common.quit'),
      message: isStage ? t('avantApres.quitStage') : t('avantApres.quitFree'),
      confirmText: t('common.quit'),
    });
    pausedRef.current = false;
    if (!ok) return;
    if (timed && stats.current.answered > 0) finish();
    else navigation.goBack();
  }, [dialog, finish, isStage, timed, navigation, t]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onQuit(); return true; });
    return () => sub.remove();
  }, [onQuit]);

  const headerCenter = useMemo(() => {
    if (!timed) {
      const count = isStage ? stage!.count : PRACTICE_ROUNDS.avantapres;
      return (
        <Text style={[styles.progress, { color: colors.text }]}>
          {Math.min(answered + (chosen === null ? 1 : 0), count)} / {count}
        </Text>
      );
    }
    const urgent = timeLeft <= 10;
    return (
      <View style={[styles.timer, { backgroundColor: urgent ? '#C0392B' : '#1B2A44' }]}>
        <Text style={styles.timerTxt}>{`${Math.floor(Math.max(0, timeLeft) / 60)}:${String(Math.max(0, timeLeft) % 60).padStart(2, '0')}`}</Text>
      </View>
    );
  }, [timed, isStage, answered, chosen, stage, timeLeft, colors.text]);

  // ----- Rendu -----
  if (!pool || (pool.length >= 6 && !pair)) {
    return (
      <SafeAreaView style={[styles.safe, styles.centerAll, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={color} />
      </SafeAreaView>
    );
  }
  if (pool.length < 6 || !pair) {
    return (
      <SafeAreaView style={[styles.safe, styles.centerAll, { backgroundColor: colors.background, padding: 32 }]}>
        <AppIcon name="cloud-download-outline" size={44} color={color} />
        <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('avantApres.emptyTitle')}</Text>
        <Text style={[styles.emptyBody, { color: colors.textDim }]}>{t('avantApres.emptyBody')}</Text>
        <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: color }]} onPress={() => navigation.goBack()} accessibilityRole="button">
          <Text style={styles.primaryTxt}>{t('common.back')}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const firstIdx: 0 | 1 = pair[0].year < pair[1].year ? 0 : 1;
  const revealed = chosen !== null;
  const wasRight = revealed && chosen === firstIdx;
  const label = isStage
    ? `${getEraLabel(stage!.chapter)} · ${t('campaign.kinds.avantapres.name')}`
    : practice
      ? `${t('tutorial.practiceLabel')} · ${t('modes.avantApres.name')}`
      : withFilterLabel(t('modes.avantApres.name'), filters, t);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ModeHeader color={color} label={label} onQuit={onQuit} center={headerCenter} score={score} />

      <View style={styles.body}>
        <View style={styles.questionRow}>
          <Text style={[styles.question, { color: colors.text }]}>{t('avantApres.question')}</Text>
          {!isStage && (
            <View style={styles.levelRow}>
              {LEVELS.map((_, i) => (
                <View key={i} style={[styles.levelDot, { backgroundColor: i <= level ? color : colors.border }]} />
              ))}
              <Text style={[styles.levelTxt, { color: colors.textDim }]}>
                {t('avantApres.level', { n: level + 1 })}
              </Text>
            </View>
          )}
        </View>

        <TutorialTarget id="aa.pair" style={styles.pairWrap}>
          <PairBoard pair={pair} chosen={chosen} onAnswer={answer} />
        </TutorialTarget>

        <TutorialTarget id="aa.footer" style={styles.footer}>
          {revealed ? (
            <>
              <Text style={[styles.feedback, { color: wasRight ? colors.success : colors.danger }]}>
                {wasRight
                  ? t('avantApres.right', { n: lastPoints ?? 0 })
                  : t('avantApres.wrong', { gap: Math.abs(pair[0].year - pair[1].year) })}
              </Text>
              {timed && (
                <Text style={[styles.timeNote, { color: colors.textDim }]}>
                  {wasRight && timeBonus ? t('avantApres.timeBack', { n: timeBonus }) : t('avantApres.timeLost', { n: WRONG_PENALTY })}
                </Text>
              )}
              <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: color }]} onPress={() => goNext()} accessibilityRole="button">
                <Text style={styles.primaryTxt}>
                  {isStage && answered >= stage!.count ? t('avantApres.seeResult') : t('common.next')}
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <View style={styles.streakRow}>
              {streak >= 2 && <AppIcon name="flame" size={16} color="#E07B24" />}
              <Text style={[styles.streakTxt, { color: colors.textDim }]}>
                {isStage
                  ? t('avantApres.stageProgress', { n: correctCount })
                  : streak >= 2 ? t('avantApres.streak', { n: streak }) : t('avantApres.hint')}
              </Text>
            </View>
          )}
        </TutorialTarget>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  centerAll: { justifyContent: 'center', alignItems: 'center' },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 12, width: '100%', maxWidth: 620, alignSelf: 'center' },
  questionRow: { alignItems: 'center', gap: 6 },
  question: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  levelDot: { width: 16, height: 5, borderRadius: 3 },
  levelTxt: { fontSize: 11, fontWeight: '600', marginLeft: 4 },
  card: { flex: 1, borderRadius: 16, padding: 14, gap: 8, justifyContent: 'flex-start' },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  catPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  catTxt: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  yearBadge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  yearTxt: { fontSize: 15, fontWeight: '800' },
  title: { fontSize: 16, fontWeight: '700', lineHeight: 21 },
  desc: { fontSize: 13, lineHeight: 18 },
  firstTag: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 'auto' },
  firstTagTxt: { fontSize: 13, fontWeight: '700' },
  footer: { minHeight: 92, alignItems: 'center', justifyContent: 'center', gap: 8 },
  pairWrap: { flex: 1 },
  feedback: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timeNote: { fontSize: 13, fontWeight: '700', textAlign: 'center', marginTop: -4 },
  streakTxt: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  primaryBtn: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 36, alignItems: 'center', minWidth: 200 },
  primaryTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  progress: { fontSize: 18, fontWeight: '800' },
  timer: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6 },
  timerTxt: { color: '#fff', fontSize: 18, fontWeight: '800' },
  emptyTitle: { fontSize: 18, fontWeight: '800', marginTop: 14, textAlign: 'center' },
  emptyBody: { fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 20, textAlign: 'center' },
});
