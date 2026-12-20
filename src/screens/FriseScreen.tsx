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
import FriseBoard from '../components/FriseBoard';
import { getEventPool, recordEventHistory, type EventData } from '../utils/events';
import { formatYear, getEraLabel } from '../constants/game';
import { modeInfo } from '../constants/modes';
import { getStage, starsForFrise, FRISE_STAGE_MISTAKES, CHAPTERS } from '../services/campaignService';
import { addExperience } from '../services/levelService';
import { play as playSound } from '../services/soundService';
import { finishFreeGame, finishStage, hapticResult, hapticTap } from '../utils/modeRuntime';
import type { WikiLang } from '../services/wikiEventsService';
import { cleanFilters, withFilterLabel } from '../utils/gameFilters';
import { TutorialTarget, useTutorial, usePracticeTour } from '../tutorial/TutorialContext';
import { PRACTICE_ROUNDS } from '../tutorial/tours';

/**
 * « Construis ta frise » : on ne devine pas l'année, on place chaque
 * événement PAR RAPPORT aux autres. Une carte de départ est posée ; à chaque
 * tour, le joueur touche l'emplacement où glisser le nouvel événement.
 *
 * - Plus la frise s'allonge, plus les intervalles se resserrent : chaque
 *   carte rapporte davantage (10 points × cartes déjà posées).
 * - Une erreur coûte une vie (3 en tout) ; la carte est quand même posée à sa
 *   vraie place, avec son année : on apprend en jouant.
 * - Étape de campagne : 8 cartes dans une époque, étoiles selon les erreurs.
 */

type Props = NativeStackScreenProps<RootStackParamList, 'Frise'>;

const LIVES = FRISE_STAGE_MISTAKES + 1;
const key = (e: EventData) => `${e._source}:${e.id}`;


interface Placed { ev: EventData; anchor?: boolean }

export default function FriseScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const stage = route.params?.stageId ? getStage(route.params.stageId) : null;
  const isStage = !!stage;
  // Entraînement du tutoriel : quelques cartes, sans record.
  const practice = !isStage && !!route.params?.practice;
  const tutorial = useTutorial();
  usePracticeTour('practice.frise', practice);
  const color = isStage
    ? CHAPTERS.find((c) => c.key === stage!.chapter)?.color ?? modeInfo('frise').color
    : modeInfo('frise').color;

  const [loading, setLoading] = useState(true);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [current, setCurrent] = useState<EventData | null>(null);
  const [lives, setLives] = useState(LIVES);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [reveal, setReveal] = useState<{ ok: boolean; index: number; points: number } | null>(null);

  const poolRef = useRef<EventData[]>([]);
  const usedRef = useRef<Set<string>>(new Set());
  const stats = useRef({ score: 0, attempts: 0, correct: 0, mistakes: 0, bestStreak: 0 });
  const endingRef = useRef(false);

  const lang = language as WikiLang;
  // Partie « À la carte » : un thème, un siècle ou un pays (jamais pour une étape).
  const filters = useMemo(() => (stage ? {} : cleanFilters(route.params?.filters)), [stage, route.params?.filters]);
  const yearMin = stage?.yearMin ?? filters.yearMin;
  const yearMax = stage?.yearMax ?? filters.yearMax;

  /** Prochaine carte : de préférence une année absente de la frise. */
  const drawCard = useCallback(async (onFrise: Placed[]): Promise<EventData | null> => {
    const years = new Set(onFrise.map((p) => p.ev.year));
    const take = () => {
      const pool = poolRef.current;
      let idx = pool.findIndex((e) => !usedRef.current.has(key(e)) && !years.has(e.year));
      if (idx < 0) idx = pool.findIndex((e) => !usedRef.current.has(key(e)));
      if (idx < 0) return null;
      const ev = pool[idx];
      usedRef.current.add(key(ev));
      return ev;
    };
    let ev = take();
    if (!ev && !isStage) {
      // Partie libre très longue : on recharge un lot.
      const more = await getEventPool({ count: 60, yearMin, yearMax, category: filters.category, countryKey: filters.countryKey, lang });
      poolRef.current = [...poolRef.current, ...more.filter((e) => !usedRef.current.has(key(e)))];
      ev = take();
    }
    return ev;
  }, [isStage, lang, yearMin, yearMax, filters]);

  // ----- Chargement -----
  useEffect(() => {
    (async () => {
      const need = isStage ? stage!.count + 8 : 60;
      let pool = await getEventPool({ count: need, yearMin, yearMax, category: filters.category, countryKey: filters.countryKey, lang });
      if (stage && pool.length < stage.count + 1) {
        const ch = CHAPTERS.find((c) => c.key === stage.chapter);
        if (ch) pool = await getEventPool({ count: need, yearMin: ch.yearMin, yearMax: ch.yearMax, lang });
      }
      poolRef.current = pool;
      if (pool.length < (isStage ? stage!.count + 1 : 6)) { setLoading(false); return; }
      // Carte de départ : l'année médiane du lot, pour équilibrer « avant » et « après ».
      const sample = pool.slice(0, Math.min(pool.length, 20));
      const years = sample.map((e) => e.year).sort((a, b) => a - b);
      const median = years[Math.floor(years.length / 2)];
      const anchor = sample.reduce((best, e) => (Math.abs(e.year - median) < Math.abs(best.year - median) ? e : best), sample[0]);
      usedRef.current.add(key(anchor));
      const start: Placed[] = [{ ev: anchor, anchor: true }];
      setPlaced(start);
      setCurrent(await drawCard(start));
      setLoading(false);
    })().catch(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- Fin -----
  const finish = useCallback(async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    const s = stats.current;
    if (practice) {
      if (s.attempts >= PRACTICE_ROUNDS.frise) void tutorial.completeChapter('frise');
      navigation.goBack();
      return;
    }
    if (stage) {
      const completed = s.attempts >= stage.count && s.mistakes <= FRISE_STAGE_MISTAKES;
      await finishStage(navigation, {
        stageId: stage.id,
        stars: starsForFrise(completed, s.mistakes),
        score: s.score,
        detail: completed
          ? t('frise.stageDetail', { n: s.correct, total: stage.count })
          : t('frise.stageFailed'),
        friseCards: s.correct,
      });
    } else {
      await finishFreeGame(navigation, {
        mode: 'frise',
        score: s.score,
        played: s.attempts,
        maxStreak: s.bestStreak,
        friseCards: s.correct,
        filters,
      });
    }
  }, [navigation, stage, t, filters, practice, tutorial]);

  // ----- Placement -----
  const place = (slot: number) => {
    if (!current || reveal || endingRef.current) return;
    hapticTap();
    const before = placed[slot - 1]?.ev.year;
    const after = placed[slot]?.ev.year;
    const y = current.year;
    const ok = (before === undefined || before <= y) && (after === undefined || y <= after);

    // La carte rejoint toujours sa VRAIE place (on apprend même en se trompant).
    const next = [...placed, { ev: current }].sort((a, b) => a.ev.year - b.ev.year);
    const trueIndex = next.findIndex((p) => p.ev === current);
    const lo = before ?? -Infinity;
    const hi = after ?? Infinity;
    const ecart = ok ? 0 : Math.round(y < lo ? lo - y : y - hi);

    const newStreak = ok ? streak + 1 : 0;
    const pts = ok ? Math.round(10 * placed.length * (newStreak >= 5 ? 1.5 : 1)) : 0;
    const s = stats.current;
    s.attempts += 1;
    s.score += pts;
    if (ok) s.correct += 1; else s.mistakes += 1;
    s.bestStreak = Math.max(s.bestStreak, newStreak);

    hapticResult(ok);
    playSound(ok ? 'success' : 'error');
    setPlaced(next);
    setStreak(newStreak);
    setScore(s.score);
    if (!ok) setLives((l) => l - 1);
    setReveal({ ok, index: trueIndex, points: pts });
    recordEventHistory(String(current.id), current._source ?? 'local', y, ecart, 'frise').catch(() => {});
    addExperience(ok ? 5 : 1).catch(() => {});
    tutorial.signal('frise.placed');

  };

  const continueGame = async () => {
    if (!reveal) return;
    tutorial.signal('frise.next');
    const s = stats.current;
    const out = s.mistakes >= LIVES;
    const done = (isStage && s.attempts >= stage!.count) || (practice && s.attempts >= PRACTICE_ROUNDS.frise);
    if (out || done) { finish(); return; }
    const ev = await drawCard(placed);
    if (!ev) { finish(); return; }
    setCurrent(ev);
    setReveal(null);
  };

  // ----- Quitter -----
  const onQuit = useCallback(async () => {
    const ok = await dialog.confirm({
      icon: 'exit-outline',
      title: t('common.quit'),
      message: isStage ? t('avantApres.quitStage') : t('frise.quitFree'),
      confirmText: t('common.quit'),
    });
    if (!ok) return;
    if (!isStage && !practice && stats.current.attempts > 0) finish();
    else navigation.goBack();
  }, [dialog, finish, isStage, practice, navigation, t]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onQuit(); return true; });
    return () => sub.remove();
  }, [onQuit]);

  // ----- Rendu -----
  if (loading) {
    return (
      <SafeAreaView style={[styles.safe, styles.centerAll, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={color} />
      </SafeAreaView>
    );
  }
  if (!current && !reveal) {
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

  const label = isStage
    ? `${getEraLabel(stage!.chapter)} · ${t('campaign.kinds.frise.name')}`
    : practice
      ? `${t('tutorial.practiceLabel')} · ${t('modes.frise.name')}`
      : withFilterLabel(t('modes.frise.name'), filters, t);
  const headerCenter = (
    <View style={styles.headerCenter}>
      <TutorialTarget id="frise.lives" style={styles.hearts}>
        {Array.from({ length: LIVES }, (_, i) => (
          <AppIcon key={i} name={i < lives ? 'heart' : 'heart-outline'} size={17} color={i < lives ? colors.danger : colors.textDim} />
        ))}
      </TutorialTarget>
      {(isStage || practice) && (
        <Text style={[styles.progressTxt, { color: colors.textDim }]}>
          {Math.min(stats.current.attempts + (reveal ? 0 : 1), isStage ? stage!.count : PRACTICE_ROUNDS.frise)} / {isStage ? stage!.count : PRACTICE_ROUNDS.frise}
        </Text>
      )}
    </View>
  );


  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ModeHeader color={color} label={label} onQuit={onQuit} center={headerCenter} score={score} />

      <TutorialTarget id="frise.board" style={styles.inner}>
        <FriseBoard
          placed={placed}
          current={current}
          color={color}
          onPlace={place}
          reveal={reveal ? {
            ok: reveal.ok,
            index: reveal.index,
            headline: reveal.ok ? t('frise.right', { n: reveal.points }) : t('frise.wrong', { year: formatYear(placed[reveal.index].ev.year) }),
            action: { label: t('common.next'), onPress: continueGame },
          } : null}
        />
      </TutorialTarget>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  centerAll: { justifyContent: 'center', alignItems: 'center' },
  inner: { flex: 1, width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12 },
  headerCenter: { alignItems: 'center', gap: 2 },
  hearts: { flexDirection: 'row', gap: 4 },
  progressTxt: { fontSize: 12, fontWeight: '700' },
  primaryBtn: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 36, alignItems: 'center', minWidth: 200 },
  primaryTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  emptyTitle: { fontSize: 18, fontWeight: '800', marginTop: 14, textAlign: 'center' },
  emptyBody: { fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 20, textAlign: 'center' },
});
