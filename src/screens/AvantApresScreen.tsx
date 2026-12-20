import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, ActivityIndicator, BackHandler } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import ModeHeader from '../components/ModeHeader';
import EmptyState from '../components/EmptyState';
import PairBoard from '../components/PairBoard';
import { getEventPool, recordEventHistory, type EventData } from '../utils/events';
import { getEraLabel } from '../constants/game';
import { FAMILY, INK, eraLook } from '../constants/eras';
import { Text } from '../ui/Text';
import GameFrame from '../ui/GameFrame';
import { Button } from '../ui/kit';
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
  const { colors } = useTheme();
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
  const tint = stage ? eraLook(stage.chapter).sky : FAMILY.compare;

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

  // ----- Rendu -----
  if (!pool || (pool.length >= 6 && !pair)) {
    return <View style={[styles.center, { backgroundColor: colors.background }]}><ActivityIndicator size="large" color={colors.text} /></View>;
  }
  if (pool.length < 6 || !pair) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState title={t('avantApres.emptyTitle')} description={t('avantApres.emptyBody')} ctaLabel={t('common.back')} onCtaPress={() => navigation.goBack()} />
      </View>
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

  const count = stage ? stage.count : PRACTICE_ROUNDS.avantapres;
  const left = Math.max(0, timeLeft);
  const center = timed ? (
    <View style={[styles.timer, left <= 10 && styles.timerUrgent]} accessible accessibilityLabel={t('game.timeLeft', { n: left })}>
      <Text style={styles.timerTxt} maxFontSizeMultiplier={1.2}>{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</Text>
    </View>
  ) : (
    <Text style={styles.progress} maxFontSizeMultiplier={1.25}>{Math.min(answered + (chosen === null ? 1 : 0), count)} / {count}</Text>
  );

  return (
    <GameFrame tint={tint} header={<ModeHeader label={label} onQuit={onQuit} center={center} score={score} />}>
      <View style={styles.body}>
        <View style={styles.ask}>
          <Text style={[styles.question, { color: colors.text }]}>{t('avantApres.question')}</Text>
          {!isStage && (
            <View style={styles.levels} accessible accessibilityLabel={t('avantApres.level', { n: level + 1 })}>
              {LEVELS.map((_, i) => <View key={i} style={[styles.level, { backgroundColor: i <= level ? colors.text : colors.border }]} />)}
            </View>
          )}
        </View>

        <TutorialTarget id="aa.pair" style={styles.flex}>
          <PairBoard pair={pair} chosen={chosen} onAnswer={answer} />
        </TutorialTarget>

        <TutorialTarget id="aa.footer" style={styles.footer}>
          {revealed ? (
            <>
              <View style={styles.flex}>
                <Text style={[styles.feedback, { color: wasRight ? colors.success : colors.danger }]}>
                  {wasRight
                    ? t('avantApres.right', { n: lastPoints ?? 0 })
                    : t('avantApres.wrong', { gap: Math.abs(pair[0].year - pair[1].year) })}
                </Text>
                {timed && (
                  <Text style={[styles.small, { color: colors.text }]}>
                    {wasRight && timeBonus ? t('avantApres.timeBack', { n: timeBonus }) : t('avantApres.timeLost', { n: WRONG_PENALTY })}
                  </Text>
                )}
              </View>
              <Button big label={isStage && answered >= stage!.count ? t('avantApres.seeResult') : t('common.next')} onPress={() => goNext()} />
            </>
          ) : (
            <Text style={[styles.small, { color: colors.text }]}>
              {isStage
                ? t('avantApres.stageProgress', { n: correctCount })
                : streak >= 2 ? t('avantApres.streak', { n: streak }) : ''}
            </Text>
          )}
        </TutorialTarget>
      </View>
    </GameFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 10, width: '100%', maxWidth: 720, alignSelf: 'center' },
  ask: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  question: { fontSize: 19, lineHeight: 24, fontWeight: '800', flexShrink: 1 },
  levels: { flexDirection: 'row', gap: 3 },
  level: { width: 16, height: 9 },
  footer: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  feedback: { fontSize: 17, fontWeight: '800' },
  small: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  timer: { backgroundColor: INK, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 3 },
  timerUrgent: { backgroundColor: '#B92C1C' },
  timerTxt: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  progress: { color: INK, fontSize: 17, fontWeight: '700' },
});
