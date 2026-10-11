import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, StatusBar, BackHandler, ScrollView,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import ModeHeader from '../components/ModeHeader';
import AppIcon from '../components/AppIcon';
import { getEventPool, recordEventHistory, type EventData } from '../utils/events';
import { maskYearHints } from '../utils/spoiler';
import { formatYear, getCategoryColor, getCategoryLabel, getEraLabel } from '../constants/game';
import { modeInfo } from '../constants/modes';
import { getStage, starsForFrise, FRISE_STAGE_MISTAKES, CHAPTERS } from '../services/campaignService';
import { addExperience } from '../services/levelService';
import { play as playSound } from '../services/soundService';
import { finishFreeGame, finishStage, hapticResult, hapticTap } from '../utils/modeRuntime';
import type { WikiLang } from '../services/wikiEventsService';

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
const SLOT_H = 46;
const ROW_H = 66;
const key = (e: EventData) => `${e._source}:${e.id}`;

/** Première phrase utile de la description (les titres Wikipédia seuls, « Prusse », sont trop vagues). */
function summary(ev: EventData): string {
  const first = String(ev.desc ?? '').split(/\n+/).map((l) => l.trim()).find((l) => l.length > 0) ?? '';
  return first.replace(/^[a-zà-ÿ]/, (c) => c.toUpperCase());
}

interface Placed { ev: EventData; anchor?: boolean }

export default function FriseScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const { height } = useWindowDimensions();
  const stage = route.params?.stageId ? getStage(route.params.stageId) : null;
  const isStage = !!stage;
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
  const [expanded, setExpanded] = useState(false);

  const poolRef = useRef<EventData[]>([]);
  const usedRef = useRef<Set<string>>(new Set());
  const stats = useRef({ score: 0, attempts: 0, correct: 0, mistakes: 0, bestStreak: 0 });
  const endingRef = useRef(false);
  const scrollRef = useRef<ScrollView>(null);

  const lang = language as WikiLang;
  const yearMin = stage?.yearMin;
  const yearMax = stage?.yearMax;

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
      const more = await getEventPool({ count: 60, lang });
      poolRef.current = [...poolRef.current, ...more.filter((e) => !usedRef.current.has(key(e)))];
      ev = take();
    }
    return ev;
  }, [isStage, lang]);

  // ----- Chargement -----
  useEffect(() => {
    (async () => {
      const need = isStage ? stage!.count + 8 : 60;
      let pool = await getEventPool({ count: need, yearMin, yearMax, lang });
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
      });
    }
  }, [navigation, stage, t]);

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
    setExpanded(false);
    recordEventHistory(String(current.id), current._source ?? 'local', y, ecart, 'frise').catch(() => {});
    addExperience(ok ? 5 : 1).catch(() => {});

    // Fait défiler jusqu'à la carte posée.
    setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, trueIndex * (SLOT_H + ROW_H) - 120), animated: true });
    }, 60);
  };

  const continueGame = async () => {
    if (!reveal) return;
    const s = stats.current;
    const out = s.mistakes >= LIVES;
    const done = isStage && s.attempts >= stage!.count;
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
    if (!isStage && stats.current.attempts > 0) finish();
    else navigation.goBack();
  }, [dialog, finish, isStage, navigation, t]);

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
        <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: color }]} onPress={() => navigation.goBack()}>
          <Text style={styles.primaryTxt}>{t('common.back')}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const label = isStage
    ? `${getEraLabel(stage!.chapter)} · ${t('campaign.kinds.frise.name')}`
    : t('modes.frise.name');
  const headerCenter = (
    <View style={styles.headerCenter}>
      <View style={styles.hearts}>
        {Array.from({ length: LIVES }, (_, i) => (
          <AppIcon key={i} name={i < lives ? 'heart' : 'heart-outline'} size={17} color={i < lives ? '#C5391E' : colors.textDim} />
        ))}
      </View>
      {isStage && (
        <Text style={[styles.progressTxt, { color: colors.textDim }]}>
          {Math.min(stats.current.attempts + (reveal ? 0 : 1), stage!.count)} / {stage!.count}
        </Text>
      )}
    </View>
  );

  const cardDescLines = height < 700 ? 2 : 3;
  const yearText = (y: number) => formatYear(y);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ModeHeader color={color} label={label} onQuit={onQuit} center={headerCenter} score={score} />

      <View style={styles.inner}>
        {/* Carte à placer (ou résultat du dernier placement) */}
        {reveal ? (
          <View style={[styles.feedbackCard, { backgroundColor: colors.surface, borderColor: reveal.ok ? '#2E8B3E' : '#C0392B' }]}>
            <View style={styles.feedbackRow}>
              <AppIcon name={reveal.ok ? 'checkmark-circle' : 'close-circle'} size={22} color={reveal.ok ? '#2E8B3E' : '#C0392B'} />
              <Text style={[styles.feedbackTitle, { color: reveal.ok ? '#2E8B3E' : '#C0392B' }]}>
                {reveal.ok ? t('frise.right', { n: reveal.points }) : t('frise.wrong', { year: yearText(placed[reveal.index].ev.year) })}
              </Text>
            </View>
            <Text style={[styles.feedbackSub, { color: colors.text, fontWeight: '700' }]} numberOfLines={2}>
              {placed[reveal.index].ev.title}
            </Text>
            {!!summary(placed[reveal.index].ev) && (
              <Text style={[styles.feedbackSub, { color: colors.textDim }]} numberOfLines={3}>
                {summary(placed[reveal.index].ev)}
              </Text>
            )}
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: color, alignSelf: 'stretch' }]} onPress={continueGame}>
              <Text style={styles.primaryTxt}>{t('common.next')}</Text>
            </TouchableOpacity>
          </View>
        ) : current ? (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => setExpanded((v) => !v)}
            style={[styles.currentCard, { backgroundColor: colors.surface, borderColor: color }]}
            accessibilityHint={t('frise.tapToRead')}
          >
            <View style={styles.cardTop}>
              <View style={[styles.catPill, { backgroundColor: getCategoryColor(current.category) + '22', borderColor: getCategoryColor(current.category) }]}>
                <Text style={[styles.catTxt, { color: getCategoryColor(current.category) }]}>{getCategoryLabel(current.category).toUpperCase()}</Text>
              </View>
              <Text style={[styles.instruction, { color }]}>{t('frise.instruction')}</Text>
            </View>
            <Text style={[styles.currentTitle, { color: colors.text }]} numberOfLines={expanded ? undefined : 2}>
              {maskYearHints(current.title, current.year)}
            </Text>
            {!!current.desc && (
              <Text style={[styles.currentDesc, { color: colors.textDim }]} numberOfLines={expanded ? 12 : cardDescLines}>
                {maskYearHints(current.desc, current.year)}
              </Text>
            )}
          </TouchableOpacity>
        ) : null}

        {/* La frise : emplacements et cartes posées, du plus ancien au plus récent */}
        <ScrollView ref={scrollRef} style={styles.frise} contentContainerStyle={styles.friseContent}>
          {placed.map((p, i) => (
            <React.Fragment key={key(p.ev)}>
              <Slot
                disabled={!!reveal}
                color={color}
                label={i === 0 ? t('frise.slotBefore', { year: yearText(p.ev.year) }) : t('frise.slotBetween', { a: yearText(placed[i - 1].ev.year), b: yearText(p.ev.year) })}
                onPress={() => place(i)}
              />
              <PlacedRow
                ev={p.ev}
                anchor={!!p.anchor}
                highlight={reveal && reveal.index === i ? (reveal.ok ? 'ok' : 'ko') : null}
                anchorLabel={t('frise.anchor')}
              />
            </React.Fragment>
          ))}
          <Slot
            disabled={!!reveal}
            color={color}
            label={t('frise.slotAfter', { year: yearText(placed[placed.length - 1]?.ev.year ?? 0) })}
            onPress={() => place(placed.length)}
          />
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

function Slot({ label, onPress, disabled, color }: { label: string; onPress: () => void; disabled: boolean; color: string }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
      style={[styles.slot, { borderColor: disabled ? colors.border : color, opacity: disabled ? 0.35 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <AppIcon name="add-circle-outline" size={16} color={disabled ? colors.textDim : color} />
      <Text style={[styles.slotTxt, { color: disabled ? colors.textDim : color }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

function PlacedRow({ ev, anchor, highlight, anchorLabel }: {
  ev: EventData; anchor: boolean; highlight: 'ok' | 'ko' | null; anchorLabel: string;
}) {
  const { colors } = useTheme();
  const border = highlight === 'ok' ? '#2E8B3E' : highlight === 'ko' ? '#C0392B' : colors.border;
  return (
    <View style={[styles.row, { backgroundColor: colors.surface, borderColor: border, borderWidth: highlight ? 2 : 1 }]}>
      <View style={[styles.yearPill, { backgroundColor: highlight === 'ko' ? '#C0392B' : highlight === 'ok' ? '#2E8B3E' : '#1B2A44' }]}>
        <Text style={styles.yearPillTxt}>{formatYear(ev.year)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={2}>{ev.title}</Text>
        {!!summary(ev) && summary(ev).toLowerCase() !== ev.title.toLowerCase() && (
          <Text style={[styles.rowDesc, { color: colors.textDim }]} numberOfLines={2}>{summary(ev)}</Text>
        )}
        {anchor && <Text style={[styles.anchorTxt, { color: colors.textDim }]}>{anchorLabel}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  centerAll: { justifyContent: 'center', alignItems: 'center' },
  inner: { flex: 1, width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  headerCenter: { alignItems: 'center', gap: 2 },
  hearts: { flexDirection: 'row', gap: 4 },
  progressTxt: { fontSize: 12, fontWeight: '700' },
  currentCard: { borderRadius: 16, borderWidth: 2, padding: 14, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  catPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  catTxt: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  instruction: { fontSize: 11, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  currentTitle: { fontSize: 16, fontWeight: '700', lineHeight: 21 },
  currentDesc: { fontSize: 13, lineHeight: 18 },
  feedbackCard: { borderRadius: 16, borderWidth: 2, padding: 14, gap: 8 },
  feedbackRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  feedbackTitle: { fontSize: 16, fontWeight: '800', flexShrink: 1 },
  feedbackSub: { fontSize: 13 },
  frise: { flex: 1 },
  friseContent: { paddingBottom: 24 },
  slot: {
    height: SLOT_H - 8, marginVertical: 4, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 10,
  },
  slotTxt: { fontSize: 12, fontWeight: '700' },
  row: {
    minHeight: ROW_H, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 10, paddingVertical: 8,
  },
  yearPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, minWidth: 64, alignItems: 'center' },
  yearPillTxt: { color: '#fff', fontSize: 13, fontWeight: '800' },
  rowTitle: { fontSize: 14, fontWeight: '700', lineHeight: 19 },
  rowDesc: { fontSize: 12, lineHeight: 16, marginTop: 2 },
  anchorTxt: { fontSize: 11, marginTop: 2, fontStyle: 'italic' },
  primaryBtn: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 36, alignItems: 'center', minWidth: 200 },
  primaryTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  emptyTitle: { fontSize: 18, fontWeight: '800', marginTop: 14, textAlign: 'center' },
  emptyBody: { fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 20, textAlign: 'center' },
});
