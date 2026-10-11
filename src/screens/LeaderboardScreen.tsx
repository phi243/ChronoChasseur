import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, StatusBar,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getTopScores, getModeStats, HighScoreEntry, ModeStats } from '../services/highScoreService';
import { useT, useLanguage } from '../i18n/LanguageContext';
import EmptyState from '../components/EmptyState';

/** Couleurs du podium (or, argent, bronze). */
const RANK_COLORS: Record<number, string> = { 1: '#C9A227', 2: '#9AA3AE', 3: '#B07A4A' };

const MODE_KEYS: { key: string; tabKey: string; color: string }[] = [
  { key: 'marathon',  tabKey: 'leaderboard.tabMarathon', color: '#1D9E75' },
  { key: 'sprint',    tabKey: 'leaderboard.tabSprint',   color: '#D85A30' },
  { key: 'quotidien', tabKey: 'leaderboard.tabDaily',    color: '#534AB7' },
  { key: 'expert',    tabKey: 'leaderboard.tabExpert',   color: '#712B13' },
  { key: 'frise',      tabKey: 'modes.frise.name',        color: '#8A5A2B' },
  { key: 'avantapres', tabKey: 'modes.avantApres.name',   color: '#B03A6B' },
  { key: 'img_epoque', tabKey: 'modes.imgEpoch.name',     color: '#1F7A8C' },
  { key: 'img_quiz',   tabKey: 'modes.imgQuiz.name',      color: '#9A4F96' },
];

const LOCALE_FOR_LANG: Record<string, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  es: 'es-ES',
  zh: 'zh-CN',
  tr: 'tr-TR',
};

function formatDate(iso: string, locale: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.split('T')[0] ?? iso;
    return d.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return iso;
  }
}

export default function LeaderboardScreen() {
  const { colors, theme } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const locale = LOCALE_FOR_LANG[language] ?? 'fr-FR';

  const [activeMode, setActiveMode] = useState<string>('marathon');
  const [scores, setScores] = useState<HighScoreEntry[]>([]);
  const [stats, setStats] = useState<ModeStats | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async (mode: string) => {
    setLoading(true);
    try {
      const [s, st] = await Promise.all([
        getTopScores(mode, 10),
        getModeStats(mode),
      ]);
      setScores(s);
      setStats(st);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { refresh(activeMode); }, [activeMode]);

  const renderRow = ({ item, index }: { item: HighScoreEntry; index: number }) => {
    const rank = index + 1;
    const podium = RANK_COLORS[rank];
    const eventsLabel = item.eventsCount > 1
      ? t('encyclopedia.eventsCount', { n: item.eventsCount })
      : t('encyclopedia.eventCount', { n: item.eventsCount });
    return (
      <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.rankCircle, podium
          ? { backgroundColor: podium, borderColor: podium }
          : { borderColor: colors.border }]}
        >
          <Text style={[styles.rankTxt, { color: podium ? '#fff' : colors.textDim }]}>{rank}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.score, { color: colors.text }]}>
            {item.score.toLocaleString(locale)} {t('common.points')}
          </Text>
          <Text style={[styles.rowSub, { color: colors.textDim }]}>
            {eventsLabel}
            {item.streakMax > 0 ? ` · ${t('leaderboard.streakShort', { n: item.streakMax })}` : ''}
            {' · '}{formatDate(item.date, locale)}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />

      <View style={styles.tabs}>
        {MODE_KEYS.map((m) => {
          const active = m.key === activeMode;
          return (
            <TouchableOpacity
              key={m.key}
              style={[styles.tab, {
                backgroundColor: active ? m.color : colors.surface,
                borderColor: active ? m.color : colors.border,
              }]}
              onPress={() => setActiveMode(m.key)}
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

      {stats && (
        <View style={[styles.statsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.statCol}>
            <Text style={[styles.statVal, { color: colors.text }]}>
              {stats.bestScore.toLocaleString(locale)}
            </Text>
            <Text style={[styles.statLbl, { color: colors.textDim }]}>{t('leaderboard.bestScore')}</Text>
          </View>
          <View style={[styles.statSep, { backgroundColor: colors.border }]} />
          <View style={styles.statCol}>
            <Text style={[styles.statVal, { color: colors.text }]}>{stats.totalGames}</Text>
            <Text style={[styles.statLbl, { color: colors.textDim }]}>{t('leaderboard.games')}</Text>
          </View>
          <View style={[styles.statSep, { backgroundColor: colors.border }]} />
          <View style={styles.statCol}>
            <Text style={[styles.statVal, { color: colors.text }]}>{stats.bestStreak}</Text>
            <Text style={[styles.statLbl, { color: colors.textDim }]}>{t('end.bestStreak')}</Text>
          </View>
        </View>
      )}

      <Text style={[styles.sectionTitle, { color: colors.textDim }]}>{t('leaderboard.top10')}</Text>

      {loading ? (
        <View style={styles.loader}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : scores.length === 0 ? (
        // L9 Pack A — EmptyState
        <EmptyState
          icon="trophy-outline"
          title={t('leaderboard.emptyTitle')}
          description={t('leaderboard.emptyDesc')}
        />
      ) : (
        <FlatList
          data={scores}
          keyExtractor={(s) => String(s.id)}
          renderItem={renderRow}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          contentContainerStyle={styles.list}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },

  statsCard: {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: 16, marginTop: 14,
    borderRadius: 12, borderWidth: 1, paddingVertical: 14,
  },
  statCol: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 18, fontWeight: '800' },
  statLbl: { fontSize: 10, fontWeight: '600', marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.6 },
  statSep: { width: 1, height: 36 },

  sectionTitle: {
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8,
    fontSize: 11, fontWeight: '700', letterSpacing: 0.8,
  },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 14,
    borderRadius: 12, borderWidth: 1, gap: 14,
  },
  rankCircle: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  rankTxt: { fontSize: 15, fontWeight: '800' },
  score:   { fontSize: 16, fontWeight: '800' },
  rowSub:  { fontSize: 11, marginTop: 2 },

  loader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
