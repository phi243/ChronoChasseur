import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getDatabase } from '../database/init';
import Heatmap from '../components/Heatmap';
import ScoreLineChart from '../components/ScoreLineChart';
import { getCategoryLabel, getCategoryColor } from '../constants/game';
import EmptyState from '../components/EmptyState';
import AppIcon, { type IconName } from '../components/AppIcon';
import { RELATIVE_MODES, modeFilterSql, GALLERY_COLOR } from '../constants/modes';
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
 *  - répartition des écarts, du vert (exact) au rouge (très loin) ;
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

/** Modes des jeux de frise (mêmes couleurs que sur l'accueil). */
const EVENT_MODES = [
  { key: 'all',        tabKey: 'stats.modeAll',              color: '#535D6C' },
  { key: 'marathon',   tabKey: 'modes.marathon.name',        color: '#1D9E75' },
  { key: 'sprint',     tabKey: 'modes.sprint.name',          color: '#D85A30' },
  { key: 'quotidien',  tabKey: 'stats.modeDaily',            color: '#534AB7' },
  { key: 'expert',     tabKey: 'modes.expert.name',          color: '#712B13' },
  { key: 'thematique', tabKey: 'home.modeTheme',             color: '#085041' },
  { key: 'siecle',     tabKey: 'modes.centuryTargeted.name', color: '#1B5E50' },
  { key: 'pays',       tabKey: 'modes.countryTargeted.name', color: '#A04D1F' },
  { key: 'revision',   tabKey: 'home.modeReview',            color: '#0C447C' },
  { key: 'frise',      tabKey: 'modes.frise.name',           color: '#8A5A2B' },
  { key: 'avantapres', tabKey: 'modes.avantApres.name',      color: '#B03A6B' },
];

/** Modes de la Galerie (statistiques séparées). */
const IMAGE_MODE_TABS = [
  { key: 'all_images', tabKey: 'stats.modeAll',        color: GALLERY_COLOR },
  { key: 'img_epoque', tabKey: 'modes.imgEpoch.name',  color: '#1F7A8C' },
  { key: 'img_quiz',   tabKey: 'modes.imgQuiz.name',   color: '#9A4F96' },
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
    ].join(', ');

    try {
      const sessionsRows = await db.getAllAsync<{ score: number; events_count: number; streak_max: number }>(
        `SELECT ${cols} FROM sessions ${where} ORDER BY ${schema.idCol} ASC`,
        useModeFilter ? sf.params : [],
      );
      totalGames = sessionsRows.length;
      for (const r of sessionsRows) {
        sessionPlacements += r.events_count ?? 0;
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
  const tileProps = { color: colors.text, dim: colors.textDim, surface: colors.surface, border: colors.border, accent: colors.primary };

  return (
    <View style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>

        {/* Jeux de frise / Galerie */}
        <View style={[styles.segment, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="tablist">
          {(['events', 'images'] as const).map((f) => {
            const active = f === family;
            return (
              <TouchableOpacity
                key={f}
                style={[styles.segmentBtn, active && { backgroundColor: f === 'images' ? GALLERY_COLOR : colors.primary }]}
                onPress={() => switchFamily(f)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <AppIcon name={f === 'images' ? 'images-outline' : 'git-commit-outline'} size={16} color={active ? '#fff' : colors.textDim} />
                <Text style={[styles.segmentTxt, { color: active ? '#fff' : colors.text }]}>
                  {t(f === 'images' ? 'stats.familyImages' : 'stats.familyEvents')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Filtre par mode : une ligne qui défile (toujours visible, même sans partie). */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {MODES.map((m) => {
            const active = m.key === mode;
            return (
              <TouchableOpacity
                key={m.key}
                onPress={() => setMode(m.key)}
                style={[
                  styles.chip,
                  { backgroundColor: active ? m.color : colors.surface, borderColor: active ? m.color : colors.border },
                ]}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipTxt, { color: active ? '#fff' : colors.text, fontWeight: active ? '700' : '500' }]}>
                  {t(m.tabKey)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loading ? (
          <View style={{ paddingVertical: 48 }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : isEmpty ? (
          <EmptyState
            icon="stats-chart-outline"
            title={isFilteredEmpty ? t('stats.emptyModeTitle') : t('stats.emptyTitle')}
            description={isFilteredEmpty ? t('stats.emptyModeDesc') : t('stats.emptyDesc')}
            ctaLabel={isFilteredEmpty ? t('stats.seeAllModes') : undefined}
            onCtaPress={isFilteredEmpty ? () => setMode(allKey) : undefined}
            accent={colors.primary}
          />
        ) : (
          <>
            {/* Chiffres clés : 3 rangées de 2 tuiles de même largeur. */}
            <View style={styles.grid}>
              <View style={styles.gridRow}>
                <StatTile icon="game-controller-outline" label={t('stats.totalGames')} value={stats.totalGames.toLocaleString(locale)} {...tileProps} />
                <StatTile icon="flag-outline" label={family === 'images' ? t('end.imagesPlayed') : t('stats.totalPlacements')} value={stats.totalPlacements.toLocaleString(locale)} {...tileProps} />
              </View>
              <View style={styles.gridRow}>
                <StatTile icon="speedometer-outline" label={family === 'images' ? t('end.avgScorePerImage') : t('end.avgScorePerEvent')} value={stats.totalGames > 0 ? stats.avgScore.toLocaleString(locale) : '—'} {...tileProps} />
                <StatTile icon="trophy-outline" label={t('stats.bestScore')} value={stats.totalGames > 0 ? stats.bestScore.toLocaleString(locale) : '—'} {...tileProps} />
              </View>
              <View style={styles.gridRow}>
                <StatTile
                  icon="locate-outline"
                  label={stats.isRelative ? t('stats.successRate') : t('stats.accuracy')}
                  hint={mode === 'all_images' ? t('stats.imageSuccessHint') : stats.isRelative ? t('stats.successRateHint') : t('stats.accuracyHint')}
                  value={`${stats.accuracyPct} %`}
                  {...tileProps}
                />
                <StatTile icon="flame-outline" label={t('end.bestStreak')} value={stats.bestStreak.toLocaleString(locale)} {...tileProps} />
              </View>
            </View>

            {/* Calendrier d'activité (filtré par mode). */}
            <Heatmap mode={mode} />

            {/* Évolution du score */}
            <Section title={t('stats.scoreEvolution')} subtitle={t('stats.evolutionHint')} colors={colors}>
              {stats.recentScores.length >= 2 ? (
                <ScoreLineChart
                  values={stats.recentScores.map((p) => p.y)}
                  color={colors.primary}
                  gridColor={colors.border}
                  labelColor={colors.textDim}
                  locale={locale}
                />
              ) : (
                <Text style={[styles.helper, { color: colors.textDim }]}>{t('stats.evolutionEmpty')}</Text>
              )}
            </Section>

            {/* Distribution des écarts (sans objet pour les modes relatifs) */}
            {!stats.isRelative && (
              <Section title={t('stats.distribution')} subtitle={t('stats.distributionSub')} colors={colors}>
                <DistributionBars
                  values={stats.distribution}
                  labels={ECART_BUCKETS.map((b) => t(b.key))}
                  text={colors.text}
                  dim={colors.textDim}
                  track={colors.border}
                  locale={locale}
                />
              </Section>
            )}

            {/* Catégories les plus jouées */}
            <Section title={t('stats.topCategories')} subtitle={t('stats.categoriesHint')} colors={colors}>
              {stats.topCategories.length > 0 ? (
                <CategoryBars
                  items={stats.topCategories}
                  total={stats.topCategories.reduce((a, c) => a + c.count, 0)}
                  text={colors.text}
                  dim={colors.textDim}
                  track={colors.border}
                  locale={locale}
                />
              ) : (
                <Text style={[styles.helper, { color: colors.textDim }]}>{t('stats.noData')}</Text>
              )}
            </Section>
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** Bloc titré, dans une carte aux couleurs de l'app. */
function Section({
  title, subtitle, colors, children,
}: { title: string; subtitle?: string; colors: any; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.textDim }]}>{title}</Text>
      <View style={[styles.sectionCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {subtitle ? <Text style={[styles.sectionSub, { color: colors.textDim }]}>{subtitle}</Text> : null}
        {children}
      </View>
    </View>
  );
}

function StatTile({
  icon, label, hint, value, color, dim, surface, border, accent,
}: {
  icon: IconName; label: string; hint?: string; value: string;
  color: string; dim: string; surface: string; border: string; accent: string;
}) {
  return (
    <View style={[styles.tile, { backgroundColor: surface, borderColor: border }]}>
      <AppIcon name={icon} size={16} color={accent} />
      <Text style={[styles.tileVal, { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={[styles.tileLbl, { color: dim }]} numberOfLines={2}>{label}</Text>
      {hint ? <Text style={[styles.tileHint, { color: dim }]} numberOfLines={1}>{hint}</Text> : null}
    </View>
  );
}

/** Couleur d'une tranche d'écart : du vert (exact) au rouge (très loin). */
const BUCKET_COLORS = ['#1D9E75', '#3BAF7C', '#8DBF4A', '#E0A23B', '#D8742F', '#C0392B'];

/** Histogramme vertical simple : valeur au-dessus, tranche en dessous. */
function DistributionBars({
  values, labels, text, dim, track, locale,
}: { values: number[]; labels: string[]; text: string; dim: string; track: string; locale: string }) {
  const max = Math.max(1, ...values);
  const BAR_H = 120;
  return (
    <View style={styles.distRow}>
      {values.map((v, i) => (
        <View key={i} style={styles.distCol}>
          <Text style={[styles.distVal, { color: v > 0 ? text : dim }]}>{v.toLocaleString(locale)}</Text>
          <View style={[styles.distTrack, { height: BAR_H, backgroundColor: track + '55' }]}>
            <View
              style={{
                height: v > 0 ? Math.max(4, (v / max) * BAR_H) : 0,
                backgroundColor: BUCKET_COLORS[i] ?? BUCKET_COLORS[BUCKET_COLORS.length - 1],
                borderRadius: 6,
              }}
            />
          </View>
          <Text style={[styles.distLbl, { color: dim }]} numberOfLines={1} adjustsFontSizeToFit>{labels[i]}</Text>
        </View>
      ))}
    </View>
  );
}

/** Catégories : barres horizontales avec la couleur de chaque catégorie. */
function CategoryBars({
  items, total, text, dim, track, locale,
}: {
  items: { key: string; name: string; count: number }[]; total: number;
  text: string; dim: string; track: string; locale: string;
}) {
  const max = Math.max(1, ...items.map((c) => c.count));
  return (
    <View style={{ gap: 12 }}>
      {items.map((c) => {
        const color = getCategoryColor(c.key);
        const pct = total > 0 ? Math.round((c.count / total) * 100) : 0;
        return (
          <View key={c.key}>
            <View style={styles.catHead}>
              <View style={[styles.catDot, { backgroundColor: color }]} />
              <Text style={[styles.catName, { color: text }]} numberOfLines={1}>{c.name}</Text>
              <Text style={[styles.catCount, { color: dim }]}>
                {c.count.toLocaleString(locale)} · {pct} %
              </Text>
            </View>
            <View style={[styles.catTrack, { backgroundColor: track + '66' }]}>
              <View style={{ width: `${(c.count / max) * 100}%`, height: '100%', borderRadius: 4, backgroundColor: color }} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingBottom: 32, width: '100%', maxWidth: 720, alignSelf: 'center' },
  segment: { flexDirection: 'row', marginHorizontal: 16, marginTop: 14, borderRadius: 12, borderWidth: 1, padding: 4, gap: 4 },
  segmentBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 9, paddingVertical: 9 },
  segmentTxt: { fontSize: 13, fontWeight: '700' },
  chipsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  chipTxt: { fontSize: 13 },

  grid: { paddingHorizontal: 16, gap: 10 },
  gridRow: { flexDirection: 'row', gap: 10 },
  tile: {
    flex: 1, borderRadius: 14, borderWidth: 1,
    paddingVertical: 12, paddingHorizontal: 10, alignItems: 'center',
  },
  tileVal: { fontSize: 24, fontWeight: '800', marginTop: 4 },
  tileLbl: {
    fontSize: 10, fontWeight: '700', marginTop: 2,
    textTransform: 'uppercase', letterSpacing: 0.6, textAlign: 'center',
  },
  tileHint: { fontSize: 10, marginTop: 2 },

  section: { marginTop: 22, paddingHorizontal: 16 },
  sectionTitle: {
    paddingBottom: 8, fontSize: 11, fontWeight: '700',
    letterSpacing: 0.8, textTransform: 'uppercase',
  },
  sectionCard: { borderRadius: 14, borderWidth: 1, padding: 14, overflow: 'hidden' },
  sectionSub: { fontSize: 12, marginBottom: 12 },
  helper: { fontSize: 13, fontStyle: 'italic', paddingVertical: 12, textAlign: 'center' },

  distRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  distCol: { flex: 1, alignItems: 'center' },
  distVal: { fontSize: 12, fontWeight: '700', marginBottom: 4 },
  distTrack: { width: '100%', borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
  distLbl: { fontSize: 11, marginTop: 6, fontWeight: '600' },

  catHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 8 },
  catDot: { width: 10, height: 10, borderRadius: 5 },
  catName: { flex: 1, fontSize: 14, fontWeight: '600' },
  catCount: { fontSize: 12, fontWeight: '600' },
  catTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
});
