import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator, useWindowDimensions,
} from 'react-native';
import { LineChart, BarChart, PieChart } from 'react-native-chart-kit';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getDatabase } from '../database/init';
import Heatmap from '../components/Heatmap';
import { getCategoryLabel } from '../constants/game';
import EmptyState from '../components/EmptyState';

/**
 * StatsScreen v2 (L9 Pack B + L10 + L11 fixes)
 *
 * L10 fixes :
 *  - Cles i18n corrigees : stats.modeAll / stats.modeMarathon / etc. (au lieu de stats.tabAll)
 *  - Auto-detection des colonnes de la table `sessions` via PRAGMA table_info
 *    (gere les noms alternatifs : events_count vs event_count vs eventsPlayed, etc.)
 *  - Les chips de filtre par mode sont TOUJOURS visibles (meme si 0 partie),
 *    pour que l'utilisateur puisse revenir au mode "Tous" sans quitter l'ecran.
 *  - EmptyState affiche un bouton CTA "Voir tous les modes" quand un mode specifique est vide.
 *
 * L11 fixes :
 *  - Bug "memes stats entre tous les modes" : le fallback sur `event_history`
 *    (qui n'a pas de colonne mode) ne se declenche plus que pour le mode "all".
 *    Pour un mode filtre, on affiche 0 honnetement plutot que la somme globale.
 *  - Distribution des ecarts et top categories filtres aussi par mode quand
 *    `event_history` possede une colonne `mode` ou `game_mode`.
 */


const LOCALE_FOR_LANG: Record<string, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  es: 'es-ES',
  zh: 'zh-CN',
  tr: 'tr-TR',
};

/** Tous les modes de jeu (mêmes couleurs que sur l'accueil). */
const MODES = [
  { key: 'all',        tabKey: 'stats.modeAll',              color: '#535D6C' },
  { key: 'marathon',   tabKey: 'modes.marathon.name',        color: '#1D9E75' },
  { key: 'sprint',     tabKey: 'modes.sprint.name',          color: '#D85A30' },
  { key: 'quotidien',  tabKey: 'stats.modeDaily',            color: '#534AB7' },
  { key: 'expert',     tabKey: 'modes.expert.name',          color: '#712B13' },
  { key: 'thematique', tabKey: 'home.modeTheme',             color: '#085041' },
  { key: 'siecle',     tabKey: 'modes.centuryTargeted.name', color: '#1B5E50' },
  { key: 'pays',       tabKey: 'modes.countryTargeted.name', color: '#A04D1F' },
  { key: 'revision',   tabKey: 'home.modeReview',            color: '#0C447C' },
];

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
  accuracyPct: number;          // % d'ecarts <= 20 ans
  recentScores: { x: number; y: number }[];
  distribution: number[];        // 6 entrees (par bucket)
  topCategories: { name: string; count: number }[];
}

const EMPTY_STATS: AggregatedStats = {
  totalGames: 0,
  totalPlacements: 0,
  avgScore: 0,
  bestScore: 0,
  bestStreak: 0,
  accuracyPct: 0,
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
  let totalPlacements = 0;
  let scoreSum = 0;
  let bestScore = 0;
  let bestStreak = 0;
  let recentScores: { x: number; y: number }[] = [];

  if (schema.hasTable && schema.scoreCol) {
    const isAll = mode === 'all';
    const useModeFilter = !isAll && schema.modeCol !== null;
    const where = useModeFilter
      ? `WHERE ${schema.modeCol} = '${mode.replace(/'/g, "''")}'`
      : '';

    const cols = [
      `${schema.scoreCol} AS score`,
      schema.placementsCol ? `${schema.placementsCol} AS events_count` : `0 AS events_count`,
      schema.streakCol ? `${schema.streakCol} AS streak_max` : `0 AS streak_max`,
    ].join(', ');

    try {
      const sessionsRows = await db.getAllAsync<{ score: number; events_count: number; streak_max: number }>(
        `SELECT ${cols} FROM sessions ${where} ORDER BY ${schema.idCol} ASC`,
      );
      totalGames = sessionsRows.length;
      for (const r of sessionsRows) {
        totalPlacements += r.events_count ?? 0;
        scoreSum += r.score ?? 0;
        bestScore = Math.max(bestScore, r.score ?? 0);
        bestStreak = Math.max(bestStreak, r.streak_max ?? 0);
      }
      const last30 = sessionsRows.slice(-30);
      recentScores = last30.map((r, i) => ({ x: i + 1, y: r.score ?? 0 }));
    } catch {
      // requete sessions a echoue -> on garde 0
    }
  }

  // Fallback : si sessions n'existe pas ou est vide, on tente event_history.
  // L11 — IMPORTANT : ce fallback ne s'applique QUE pour le mode "all", car
  // event_history n'a pas de colonne `mode` (cf. recordEventHistory dans utils/events).
  // Pour un mode filtre (Marathon/Sprint/etc.), on prefere afficher 0 honnetement
  // plutot que la somme globale de tous les placements, ce qui faisait croire
  // que tous les modes avaient les memes stats.
  if (mode === 'all' && totalGames === 0 && totalPlacements === 0) {
    try {
      const fallback = await db.getFirstAsync<{ n: number }>(
        'SELECT COUNT(*) AS n FROM event_history',
      );
      if (fallback && fallback.n > 0) {
        totalPlacements = fallback.n;
        // on ne peut pas reconstruire totalGames de maniere fiable, on laisse 0.
      }
    } catch {
      // table event_history absente -> ignore
    }
  }

  // Moyenne par ÉVÉNEMENT (et non par partie) : comparable entre un Sprint et un Marathon.
  const avgScore = totalPlacements > 0 ? Math.round(scoreSum / totalPlacements) : 0;
  // Les placements sont filtrés par mode quand un mode est choisi (colonne event_history.mode).
  const histWhere = mode === 'all' ? '' : 'WHERE h.mode = ?';
  const histParams = mode === 'all' ? [] : [mode];

  // Distribution des ecarts (toute l'historique, independante du mode pour rester pertinente)
  const distribution = [0, 0, 0, 0, 0, 0];
  let okCount = 0;
  let totalEcart = 0;
  try {
    const histRows = await db.getAllAsync<{ ecart: number }>(
      `SELECT h.ecart AS ecart FROM event_history h ${histWhere}`, histParams,
    );
    for (const r of histRows) {
      const e = r.ecart ?? 0;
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

  // Top 5 categories via JOIN
  let topCategories: { name: string; count: number }[] = [];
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
      ) h
      WHERE category IS NOT NULL AND category <> '' ${mode === 'all' ? '' : 'AND h.mode = ?'}
      GROUP BY category
      ORDER BY n DESC
      LIMIT 5
    `, histParams);
    topCategories = catRows.map((c) => ({ name: getCategoryLabel(c.category), count: c.n }));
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
    recentScores,
    distribution,
    topCategories,
  };
}

export default function StatsScreen() {
  const { colors, theme } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const locale = LOCALE_FOR_LANG[language] ?? 'fr-FR';
  const isDark = theme === 'dark';
  const { width: windowWidth } = useWindowDimensions();
  // Largeur des graphiques : écran moins les marges, plafonnée sur tablette.
  const chartWidth = Math.min(windowWidth, 720) - 24;

  const [mode, setMode] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<AggregatedStats>(EMPTY_STATS);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    loadStats(mode)
      .then((s) => { if (mounted) setStats(s); })
      .catch(() => { if (mounted) setStats(EMPTY_STATS); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [mode]);

  // Config commune aux graphes chart-kit
  const chartConfig = useMemo(() => ({
    backgroundGradientFrom: colors.surface,
    backgroundGradientTo: colors.surface,
    decimalPlaces: 0,
    color: (opacity = 1) => `${colors.primary}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`,
    labelColor: () => colors.textDim,
    propsForDots: { r: '3', strokeWidth: '1', stroke: colors.primary },
    propsForBackgroundLines: { strokeDasharray: '4,4', strokeWidth: 1, stroke: colors.border },
    style: { borderRadius: 12 },
  }), [colors, isDark]);

  // Couleurs neutres pour la pie chart (max 5)
  const PIE_COLORS = ['#1D9E75', '#D85A30', '#534AB7', '#F2994A', '#7F1D1D'];

  // Donnees BarChart (distribution des ecarts)
  const distData = {
    labels: ECART_BUCKETS.map((b) => t(b.key)),
    datasets: [{ data: stats.distribution }],
  };

  // Donnees LineChart (evolution score)
  const recentLabels = stats.recentScores.length > 0
    ? stats.recentScores.map((p) => String(p.x))
    : ['1'];
  const recentValues = stats.recentScores.length > 0
    ? stats.recentScores.map((p) => p.y)
    : [0];
  // Une étiquette sur N pour rester lisible, en gardant UNE étiquette par point
  // (sinon les étiquettes ne correspondent plus aux points).
  const labelStep = Math.max(1, Math.ceil(recentLabels.length / 6));
  const lineData = {
    labels: recentLabels.map((l, i) => (i % labelStep === 0 ? l : '')),
    datasets: [{ data: recentValues }],
  };

  // Donnees PieChart (top categories)
  const pieData = stats.topCategories.map((c, i) => ({
    name: c.name,
    population: c.count,
    color: PIE_COLORS[i % PIE_COLORS.length],
    legendFontColor: colors.textDim,
    legendFontSize: 11,
  }));

  const isEmpty = stats.totalGames === 0 && stats.totalPlacements === 0;
  const isFilteredEmpty = isEmpty && mode !== 'all';

  return (
    <View style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>

        {/* Filtre par mode (chips) — TOUJOURS visible (L10) */}
        <View style={styles.chipsRow}>
          {MODES.map((m) => {
            const active = m.key === mode;
            return (
              <TouchableOpacity
                key={m.key}
                onPress={() => setMode(m.key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? m.color : colors.surface,
                    borderColor: active ? m.color : colors.border,
                  },
                ]}
                activeOpacity={0.75}
              >
                <Text style={{
                  color: active ? '#fff' : colors.text,
                  fontWeight: active ? '700' : '500',
                  fontSize: 12,
                }}>
                  {t(m.tabKey)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <View style={{ paddingVertical: 48 }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : isEmpty ? (
          // L10 — EmptyState integre avec CTA pour revenir aux modes "all"
          <EmptyState
            icon="stats-chart-outline"
            title={t('stats.emptyTitle')}
            description={t('stats.emptyDesc')}
            ctaLabel={isFilteredEmpty ? t('stats.modeAll') : undefined}
            onCtaPress={isFilteredEmpty ? () => setMode('all') : undefined}
            accent={colors.primary}
          />
        ) : (
          <>
            {/* Cartes globales 2x2 */}
            <View style={styles.grid}>
              <StatCard label={t('stats.totalGames')}      value={stats.totalGames.toLocaleString(locale)}     color={colors.text} dim={colors.textDim} surface={colors.surface} border={colors.border} />
              <StatCard label={t('stats.totalPlacements')} value={stats.totalPlacements.toLocaleString(locale)} color={colors.text} dim={colors.textDim} surface={colors.surface} border={colors.border} />
              <StatCard label={t('end.avgScorePerEvent')}        value={stats.avgScore.toLocaleString(locale)}        color={colors.text} dim={colors.textDim} surface={colors.surface} border={colors.border} />
              <StatCard label={t('stats.bestScore')}       value={stats.bestScore.toLocaleString(locale)}       color={colors.text} dim={colors.textDim} surface={colors.surface} border={colors.border} />
              <StatCard label={t('stats.accuracy')}        value={`${stats.accuracyPct} %`}                      color={colors.text} dim={colors.textDim} surface={colors.surface} border={colors.border} />
              <StatCard label={t('end.bestStreak')}        value={String(stats.bestStreak)}                      color={colors.text} dim={colors.textDim} surface={colors.surface} border={colors.border} />
            </View>

            {/* Heatmap calendrier 12 mois */}
            <Heatmap />

            {/* Score evolution */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDim }]}>{t('stats.scoreEvolution')}</Text>
              {stats.recentScores.length >= 2 ? (
                <LineChart
                  data={lineData}
                  width={chartWidth}
                  height={200}
                  chartConfig={chartConfig}
                  bezier
                  withInnerLines={true}
                  withOuterLines={false}
                  fromZero
                  style={styles.chart}
                />
              ) : (
                <Text style={[styles.helper, { color: colors.textDim }]}>{t('stats.evolutionHint')}</Text>
              )}
            </View>

            {/* Distribution des ecarts */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDim }]}>{t('stats.distribution')}</Text>
              {stats.distribution.some((d) => d > 0) ? (
                <BarChart
                  data={distData}
                  width={chartWidth}
                  height={210}
                  chartConfig={{ ...chartConfig, barPercentage: 0.65 }}
                  fromZero
                  withInnerLines={false}
                  showBarTops={false}
                  yAxisLabel=""
                  yAxisSuffix=""
                  style={styles.chart}
                  verticalLabelRotation={-15}
                />
              ) : (
                <Text style={[styles.helper, { color: colors.textDim }]}>{t('stats.distributionHint')}</Text>
              )}
            </View>

            {/* Pie categories */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDim }]}>{t('stats.topCategories')}</Text>
              {pieData.length > 0 ? (
                <PieChart
                  data={pieData}
                  width={chartWidth}
                  height={200}
                  chartConfig={chartConfig}
                  accessor="population"
                  backgroundColor="transparent"
                  paddingLeft="8"
                  absolute
                  style={styles.chart}
                />
              ) : (
                <Text style={[styles.helper, { color: colors.textDim }]}>{t('stats.categoriesHint')}</Text>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function StatCard({
  label, value, color, dim, surface, border,
}: { label: string; value: string; color: string; dim: string; surface: string; border: string }) {
  return (
    <View style={[styles.card, { backgroundColor: surface, borderColor: border }]}>
      <Text style={[styles.cardVal, { color }]}>{value}</Text>
      <Text style={[styles.cardLbl, { color: dim }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  title: { fontSize: 22, fontWeight: '700', padding: 16 },
  chipsRow: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
    paddingHorizontal: 16, paddingTop: 14, marginBottom: 12,
  },
  chip: {
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 999, borderWidth: 1,
  },
  grid: {
    flexDirection: 'row', flexWrap: 'wrap',
    paddingHorizontal: 12, gap: 8,
  },
  card: {
    width: '48%',
    borderRadius: 12, borderWidth: 1,
    padding: 14, alignItems: 'center',
  },
  cardVal: { fontSize: 22, fontWeight: '800' },
  cardLbl: {
    fontSize: 10, fontWeight: '600', marginTop: 4,
    textTransform: 'uppercase', letterSpacing: 0.6,
    textAlign: 'center',
  },
  section: { marginTop: 18, paddingHorizontal: 12 },
  sectionTitle: {
    paddingHorizontal: 4, paddingBottom: 8,
    fontSize: 11, fontWeight: '700',
    letterSpacing: 0.8, textTransform: 'uppercase',
  },
  chart: { borderRadius: 12 },
  helper: { fontSize: 12, fontStyle: 'italic', padding: 16, textAlign: 'center' },
});
