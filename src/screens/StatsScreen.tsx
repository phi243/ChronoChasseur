import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getDatabase } from '../database/init';
import { CURRENT_RULES_SQL } from '../database/sessions';
import Heatmap from '../components/Heatmap';
import ScoreLineChart from '../components/ScoreLineChart';
import { getCategoryLabel, getEraLabel } from '../constants/game';
import { ERA_LOOKS } from '../constants/eras';
import EmptyState from '../components/EmptyState';
import { RELATIVE_MODES, modeFilterSql } from '../constants/modes';
import { getEraAccuracyFromHistory } from '../services/badgeService';
import { formatYearSpan } from '../utils/scoring';
import { Text } from '../ui/Text';
import { Chip, Heading, Segmented } from '../ui/kit';
import { useRoute, type RouteProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/AppNavigator';

/**
 * Statistiques du joueur.
 *
 * Un filtre de mode (ligne défilante) s'applique à TOUT l'écran :
 *  - chiffres clés (parties, placements, score moyen par événement, meilleur
 *    score, précision = part des écarts ≤ 20 ans, meilleure série) ;
 *  - calendrier d'activité (`event_history.mode`) ;
 *  - évolution du score (30 dernières parties du mode) ;
 *  - répartition des écarts, du plus juste au plus loin ;
 *  - écart moyen par époque ;
 *  - catégories les plus jouées (événements intégrés ET Wikipédia).
 *
 * Les graphiques sont dessinés par l'app (vues + SVG) pour s'adapter à toutes
 * les largeurs d'écran et garder la même identité visuelle que le reste.
 */


const LOCALE_FOR_LANG: Record<string, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  es: 'es-ES',
  zh: 'zh-CN',
  tr: 'tr-TR',
};

/** Jeux de dates et de comparaison. */
const EVENT_MODES = [
  { key: 'all', tabKey: 'stats.modeAll' },
  { key: 'marathon', tabKey: 'modes.marathon.name' },
  { key: 'sprint', tabKey: 'modes.sprint.name' },
  { key: 'quotidien', tabKey: 'home.dailyTitle' },
  { key: 'expert', tabKey: 'modes.expert.name' },
  // Comprend les anciens modes « Thématique », « Siècle ciblé » et « Pays ciblé ».
  { key: 'libre', tabKey: 'modes.free.name' },
  { key: 'revision', tabKey: 'home.modeReview' },
  { key: 'frise', tabKey: 'modes.frise.name' },
  { key: 'avantapres', tabKey: 'modes.avantApres.name' },
];

/** Jeux d'images (statistiques séparées). */
const IMAGE_MODE_TABS = [
  { key: 'all_images', tabKey: 'stats.modeAll' },
  { key: 'img_epoque', tabKey: 'modes.imgEpoch.name' },
  { key: 'img_quiz', tabKey: 'modes.imgQuiz.name' },
];

/** Modes notés « juste / faux » (taux de réussite plutôt qu'un écart en années). */
const SUCCESS_MODES = [...RELATIVE_MODES, 'img_quiz'] as readonly string[];

/**
 * Buckets pour la distribution des ecarts. Chaque entree definit
 * son label i18n et ses bornes [min, max] inclusives.
 */
const ECART_BUCKETS: { min: number; max: number; key: string }[] = [
  { min: 0,   max: 0,    key: 'stats.bucketExact' },     // 0
  { min: 1,   max: 5,    key: 'stats.bucket1_5' },       // 1-5
  { min: 6,   max: 20,   key: 'stats.bucket6_20' },      // 6-20
  { min: 21,  max: 50,   key: 'stats.bucket21_50' },     // 21-50
  { min: 51,  max: 150,  key: 'stats.bucket51_150' },    // 51-150
  { min: 151, max: 9999, key: 'stats.bucket150plus' },   // 150+
];

interface AggregatedStats {
  totalGames: number;
  totalPlacements: number;
  avgScore: number;
  bestScore: number;
  bestStreak: number;
  accuracyPct: number;          // % d'ecarts <= 20 ans (ou % de réussite pour un mode relatif)
  isRelative: boolean;
  recentScores: { x: number; y: number }[];
  distribution: number[];        // 6 entrees (par bucket)
  topCategories: { key: string; name: string; count: number }[];
}

const EMPTY_STATS: AggregatedStats = {
  totalGames: 0,
  totalPlacements: 0,
  avgScore: 0,
  bestScore: 0,
  bestStreak: 0,
  accuracyPct: 0,
  isRelative: false,
  recentScores: [],
  distribution: [0, 0, 0, 0, 0, 0],
  topCategories: [],
};

interface SessionsSchema {
  hasTable: boolean;
  modeCol: string | null;       // 'mode' | 'game_mode' | null
  scoreCol: string | null;      // 'score' | 'total_score' | null
  placementsCol: string | null; // 'events_count' | 'event_count' | 'events_played' | 'placements' | null
  streakCol: string | null;     // 'streak_max' | 'max_streak' | 'best_streak' | null
  dateCol: string | null;       // 'date' | 'played_at' | 'created_at' | 'timestamp' | null
  idCol: string;                // 'id' fallback
}

const SESSION_COL_CANDIDATES = {
  mode:        ['mode', 'game_mode', 'modeKey', 'mode_key'],
  score:       ['score', 'total_score', 'totalScore', 'final_score'],
  placements:  ['events_count', 'event_count', 'events_played', 'eventsPlayed', 'placements', 'placements_count', 'n_events'],
  streak:      ['streak_max', 'max_streak', 'best_streak', 'bestStreak', 'streakMax', 'maxStreak'],
  date:        ['date', 'played_at', 'created_at', 'timestamp', 'createdAt', 'playedAt'],
};

async function detectSessionsSchema(db: SQLiteDatabase): Promise<SessionsSchema> {
  const res: SessionsSchema = {
    hasTable: false,
    modeCol: null, scoreCol: null, placementsCol: null,
    streakCol: null, dateCol: null, idCol: 'id',
  };
  try {
    const tinfo = await db.getAllAsync<{ name: string }>('PRAGMA table_info(sessions)');
    if (!tinfo || tinfo.length === 0) return res;
    res.hasTable = true;
    const names = new Set(tinfo.map((c) => c.name));
    for (const cand of SESSION_COL_CANDIDATES.mode)        if (names.has(cand)) { res.modeCol = cand;       break; }
    for (const cand of SESSION_COL_CANDIDATES.score)       if (names.has(cand)) { res.scoreCol = cand;      break; }
    for (const cand of SESSION_COL_CANDIDATES.placements)  if (names.has(cand)) { res.placementsCol = cand; break; }
    for (const cand of SESSION_COL_CANDIDATES.streak)      if (names.has(cand)) { res.streakCol = cand;     break; }
    for (const cand of SESSION_COL_CANDIDATES.date)        if (names.has(cand)) { res.dateCol = cand;       break; }
    if (!names.has('id') && names.has('rowid')) res.idCol = 'rowid';
  } catch {
    // table absente -> pas de stats sessions
  }
  return res;
}

async function loadStats(mode: string): Promise<AggregatedStats> {
  const db = await getDatabase();
  const schema = await detectSessionsSchema(db);

  let totalGames = 0;
  let sessionPlacements = 0; // placements des parties terminées (pour le score moyen)
  let scoreSum = 0;
  let bestScore = 0;
  let bestStreak = 0;
  let recentScores: { x: number; y: number }[] = [];

  if (schema.hasTable && schema.scoreCol) {
    // Filtre par mode (ou par famille : jeux de frise / Galerie) ; valeurs liées en paramètres.
    const sf = modeFilterSql(mode, 'sessions');
    const useModeFilter = schema.modeCol === 'mode';
    const where = useModeFilter ? `WHERE ${sf.sql}` : '';

    const cols = [
      `${schema.scoreCol} AS score`,
      schema.placementsCol ? `${schema.placementsCol} AS events_count` : `0 AS events_count`,
      schema.streakCol ? `${schema.streakCol} AS streak_max` : `0 AS streak_max`,
      // Meilleur score : comme dans les records, seulement les règles actuelles.
      schema.modeCol === 'mode' && schema.dateCol === 'date' ? `${CURRENT_RULES_SQL} AS counted` : '1 AS counted',
    ].join(', ');

    try {
      const sessionsRows = await db.getAllAsync<{ score: number; events_count: number; streak_max: number; counted: number }>(
        `SELECT ${cols} FROM sessions ${where} ORDER BY ${schema.idCol} ASC`,
        useModeFilter ? sf.params : [],
      );
      totalGames = sessionsRows.length;
      for (const r of sessionsRows) {
        sessionPlacements += r.events_count ?? 0;
        scoreSum += r.score ?? 0;
        if (r.counted) bestScore = Math.max(bestScore, r.score ?? 0);
        bestStreak = Math.max(bestStreak, r.streak_max ?? 0);
      }
      const last30 = sessionsRows.slice(-30);
      recentScores = last30.map((r, i) => ({ x: i + 1, y: r.score ?? 0 }));
    } catch {
      // requete sessions a echoue -> on garde 0
    }
  }

  // Moyenne par ÉVÉNEMENT (et non par partie) : comparable entre un Sprint et un Marathon.
  const avgScore = sessionPlacements > 0 ? Math.round(scoreSum / sessionPlacements) : 0;
  // Les placements sont filtrés par mode quand un mode est choisi (colonne event_history.mode).
  const hf = modeFilterSql(mode, 'h');
  const histWhere = `WHERE ${hf.sql}`;
  const histParams = hf.params;

  // Placements : tous ceux du mode (y compris Avant/Après et Frise).
  let historyCount = 0;
  try {
    const c = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM event_history h ${histWhere}`, histParams);
    historyCount = c?.n ?? 0;
  } catch {}

  // Modes relatifs : pas d'écart en années, mais un taux de réussite
  // (placement juste = écart enregistré à 0).
  const isRelative = SUCCESS_MODES.includes(mode) || mode === 'all_images';

  // Distribution des écarts (filtrée par mode ; seuls les placements « à l'année »).
  const distribution = [0, 0, 0, 0, 0, 0];
  let okCount = 0;
  let totalEcart = 0;
  try {
    const histRows = await db.getAllAsync<{ ecart: number; mode: string | null }>(
      `SELECT h.ecart AS ecart, h.mode AS mode FROM event_history h ${histWhere}`, histParams,
    );
    for (const r of histRows) {
      const e = r.ecart ?? 0;
      // Modes « juste / faux » : réussite = écart 0, pas de répartition en années.
      if (SUCCESS_MODES.includes(r.mode ?? '')) {
        if (e === 0) okCount++;
        totalEcart++;
        continue;
      }
      for (let i = 0; i < ECART_BUCKETS.length; i++) {
        if (e >= ECART_BUCKETS[i].min && e <= ECART_BUCKETS[i].max) {
          distribution[i]++;
          break;
        }
      }
      if (e <= 20) okCount++;
      totalEcart++;
    }
  } catch {
    // event_history absent
  }
  const accuracyPct = totalEcart > 0 ? Math.round((okCount / totalEcart) * 100) : 0;
  // Placements : comptés dans l'historique (comme le calendrier et les écarts),
  // y compris ceux d'une partie abandonnée en cours de route.
  const totalPlacements = Math.max(historyCount, sessionPlacements);

  // Top 5 categories via JOIN
  let topCategories: { key: string; name: string; count: number }[] = [];
  try {
    // Événements Wikipédia ET événements intégrés.
    const catRows = await db.getAllAsync<{ category: string; n: number }>(`
      SELECT category, COUNT(*) AS n FROM (
        SELECT w.category AS category, h.mode AS mode
          FROM event_history h JOIN wiki_events w ON w.id = h.event_id
         WHERE h.event_source = 'wiki'
        UNION ALL
        SELECT e.category AS category, h.mode AS mode
          FROM event_history h JOIN events e ON CAST(e.id AS TEXT) = h.event_id
         WHERE h.event_source = 'local'
        UNION ALL
        SELECT i.category AS category, h.mode AS mode
          FROM event_history h JOIN image_cards i ON i.id = h.event_id
         WHERE h.event_source = 'img'
      ) h
      WHERE category IS NOT NULL AND category <> '' AND ${hf.sql}
      GROUP BY category
      ORDER BY n DESC
      LIMIT 5
    `, histParams);
    topCategories = catRows.map((c) => ({ key: c.category, name: getCategoryLabel(c.category), count: c.n }));
  } catch {
    topCategories = [];
  }

  return {
    totalGames,
    totalPlacements,
    avgScore,
    bestScore,
    bestStreak,
    accuracyPct,
    isRelative,
    recentScores,
    distribution,
    topCategories,
  };
}

export default function StatsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const t = useT();
  const { language } = useLanguage();
  const locale = LOCALE_FOR_LANG[language] ?? 'fr-FR';
  // Deux familles de statistiques : jeux de frise / Galerie (jeux d'images).
  const route = useRoute<RouteProp<RootStackParamList, 'Stats'>>();
  const [family, setFamily] = useState<'events' | 'images'>(route.params?.family ?? 'events');
  const MODES = family === 'images' ? IMAGE_MODE_TABS : EVENT_MODES;
  const allKey = family === 'images' ? 'all_images' : 'all';
  const [mode, setMode] = useState<string>(family === 'images' ? 'all_images' : 'all');
  const switchFamily = (f: 'events' | 'images') => {
    if (f === family) return;
    setFamily(f);
    setMode(f === 'images' ? 'all_images' : 'all');
  };
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<AggregatedStats>(EMPTY_STATS);
  const [eras, setEras] = useState<{ era: string; realEcart: number }[]>([]);
  useEffect(() => { getEraAccuracyFromHistory().then(setEras).catch(() => {}); }, []);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    loadStats(mode)
      .then((s) => { if (mounted) setStats(s); })
      .catch(() => { if (mounted) setStats(EMPTY_STATS); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [mode]);

  const isEmpty = stats.totalGames === 0 && stats.totalPlacements === 0;
  const isFilteredEmpty = isEmpty && mode !== allKey;
  const tiles = [
    [stats.totalGames.toLocaleString(locale), t('stats.totalGames')],
    [stats.totalPlacements.toLocaleString(locale), family === 'images' ? t('end.imagesPlayed') : t('stats.totalPlacements')],
    [stats.totalGames > 0 ? stats.avgScore.toLocaleString(locale) : '0', family === 'images' ? t('end.avgScorePerImage') : t('end.avgScorePerEvent')],
    [stats.totalGames > 0 ? stats.bestScore.toLocaleString(locale) : '0', t('stats.bestScore')],
    [
      `${stats.accuracyPct} %`,
      `${stats.isRelative ? t('stats.successRate') : t('stats.accuracy')} (${mode === 'all_images' ? t('stats.imageSuccessHint') : stats.isRelative ? t('stats.successRateHint') : t('stats.accuracyHint')})`,
    ],
    [stats.bestStreak.toLocaleString(locale), t('end.bestStreak')],
  ];
  const worst = Math.max(1, ...eras.map((e) => e.realEcart));

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 28 }]}>
      <Segmented
        options={[{ key: 'events', label: t('stats.familyEvents') }, { key: 'images', label: t('stats.familyImages') }]}
        value={family}
        onChange={switchFamily}
      />
      {/* Filtre par jeu (toujours visible, même sans partie). */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.chips}>
        {MODES.map((m) => <Chip key={m.key} label={t(m.tabKey)} on={m.key === mode} onPress={() => setMode(m.key)} />)}
      </ScrollView>

      {loading ? <ActivityIndicator color={colors.text} style={styles.wait} /> : isEmpty ? (
        <EmptyState
          title={isFilteredEmpty ? t('stats.emptyModeTitle') : t('stats.emptyTitle')}
          ctaLabel={isFilteredEmpty ? t('stats.seeAllModes') : undefined}
          onCtaPress={isFilteredEmpty ? () => setMode(allKey) : undefined}
        />
      ) : (
        <>
          <View style={styles.grid}>
            {tiles.map(([value, label]) => (
              <View key={label} style={[styles.tile, { backgroundColor: colors.surface }]} accessible>
                <Text style={[styles.tileVal, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
                <Text style={[styles.tileLbl, { color: colors.text }]}>{label}</Text>
              </View>
            ))}
          </View>

          <Heatmap mode={mode} />

          <Heading style={styles.section} right={t('stats.evolutionHint')}>{t('stats.scoreEvolution')}</Heading>
          {stats.recentScores.length >= 2 ? (
            <ScoreLineChart
              values={stats.recentScores.map((p) => p.y)}
              color={colors.text}
              paper={colors.background}
              gridColor={colors.border}
              labelColor={colors.text}
              locale={locale}
            />
          ) : <Text style={[styles.body, { color: colors.text }]}>{t('stats.evolutionEmpty')}</Text>}

          {/* Répartition des écarts (sans objet pour les jeux notés juste ou faux). */}
          {!stats.isRelative && (
            <>
              <Heading style={styles.section} right={t('stats.distributionUnit')}>{t('stats.distribution')}</Heading>
              <DistributionBars values={stats.distribution} labels={ECART_BUCKETS.map((b) => t(b.key))} locale={locale} />
            </>
          )}

          {family === 'events' && mode === 'all' && eras.length > 0 && (
            <>
              <Heading style={styles.section}>{t('stats.byEra')}</Heading>
              {ERA_LOOKS.filter((l) => eras.some((e) => e.era === l.key)).map((look) => {
                const e = eras.find((x) => x.era === look.key)!;
                return <Bar key={look.key} label={getEraLabel(look.key)} value={formatYearSpan(e.realEcart)} part={e.realEcart / worst} color={look.sky} />;
              })}
            </>
          )}

          {stats.topCategories.length > 0 && (
            <>
              <Heading style={styles.section}>{t('stats.topCategories')}</Heading>
              {stats.topCategories.map((c) => (
                <Bar key={c.key} label={c.name} value={c.count.toLocaleString(locale)} part={c.count / Math.max(1, stats.topCategories[0].count)} color={colors.text} />
              ))}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

/** Barre horizontale, avec son nom et sa valeur au-dessus. */
function Bar({ label, value, part, color }: { label: string; value: string; part: number; color: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.bar} accessible>
      <View style={styles.barHead}>
        <Text style={[styles.barName, { color: colors.text }]} numberOfLines={1}>{label}</Text>
        <Text style={[styles.barVal, { color: colors.text }]}>{value}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.surface }]}>
        <View style={{ width: `${Math.max(2, Math.round(part * 100))}%`, height: '100%', backgroundColor: color }} />
      </View>
    </View>
  );
}

/** Histogramme vertical : valeur au-dessus, tranche d'écart en dessous. */
function DistributionBars({ values, labels, locale }: { values: number[]; labels: string[]; locale: string }) {
  const { colors } = useTheme();
  const max = Math.max(1, ...values);
  return (
    <View style={styles.dist}>
      {values.map((v, i) => (
        <View key={labels[i]} style={styles.distCol} accessible accessibilityLabel={`${labels[i]} : ${v}`}>
          <Text style={[styles.distTxt, { color: colors.text }]} maxFontSizeMultiplier={1.2}>{v.toLocaleString(locale)}</Text>
          <View style={[styles.distTrack, { backgroundColor: colors.surface }]}>
            <View style={{ height: v > 0 ? Math.max(4, (v / max) * 120) : 0, backgroundColor: colors.text }} />
          </View>
          <Text style={[styles.distTxt, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{labels[i]}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 8 },
  bleed: { marginHorizontal: -18 },
  chips: { gap: 8, paddingHorizontal: 18, paddingVertical: 12 },
  wait: { marginTop: 48 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '48%', flexGrow: 1, borderRadius: 4, paddingHorizontal: 13, paddingVertical: 11 },
  tileVal: { fontSize: 28, lineHeight: 34, fontWeight: '900' },
  tileLbl: { fontSize: 14, lineHeight: 18 },
  section: { marginTop: 30, marginBottom: 12 },
  body: { fontSize: 15.5, lineHeight: 22 },
  bar: { marginBottom: 12 },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginBottom: 5 },
  barName: { fontSize: 15.5, fontWeight: '600', flexShrink: 1 },
  barVal: { fontSize: 15.5, fontWeight: '700' },
  track: { height: 14, borderRadius: 2, overflow: 'hidden' },
  dist: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  distCol: { flex: 1, alignItems: 'center', gap: 5 },
  distTrack: { width: '100%', height: 120, borderRadius: 2, justifyContent: 'flex-end', overflow: 'hidden' },
  distTxt: { fontSize: 13.5, fontWeight: '600' },
});
