import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, StatusBar,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getTopScores, getModeStats, getCustomRecords, HighScoreEntry, ModeStats, CustomRecord } from '../services/highScoreService';
import { modeInfo } from '../constants/modes';
import { parseSessionKey, withFilterLabel } from '../utils/gameFilters';
import { useT, useLanguage } from '../i18n/LanguageContext';
import EmptyState from '../components/EmptyState';
import { getDailyBoard, myUid, reportPlayer, DailyBoard, DailyScoreRow } from '../services/dailyOnlineService';
import { useDialog } from '../components/AppDialog';
import AppIcon from '../components/AppIcon';
import { getLanguagePref, hidePlayer } from '../services/settingsService';

/** Couleurs du podium (or, argent, bronze). */
const RANK_COLORS: Record<number, string> = { 1: '#C9A227', 2: '#9AA3AE', 3: '#B07A4A' };

const MODE_KEYS: { key: string; tabKey: string; color: string }[] = [
  { key: 'marathon',  tabKey: 'leaderboard.tabMarathon', color: '#188462' },
  { key: 'sprint',    tabKey: 'leaderboard.tabSprint',   color: '#C64E25' },
  { key: 'quotidien', tabKey: 'leaderboard.tabDaily',    color: '#655DBF' },
  { key: 'expert',    tabKey: 'leaderboard.tabExpert',   color: '#B7461F' },
  { key: 'frise',      tabKey: 'modes.frise.name',        color: '#925F2D' },
  { key: 'avantapres', tabKey: 'modes.avantApres.name',   color: '#B63C6F' },
  { key: 'img_epoque', tabKey: 'modes.imgEpoch.name',     color: '#1F7A8C' },
  { key: 'img_quiz',   tabKey: 'modes.imgQuiz.name',      color: '#9A4F96' },
  // Records « À la carte » : un par jeu et par filtre (thème, siècle, pays).
  { key: 'custom',     tabKey: 'play.custom',             color: '#137863' },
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
  const { colors, theme, accent } = useTheme();
  const dialog = useDialog();
  const t = useT();
  const { language } = useLanguage();
  const locale = LOCALE_FOR_LANG[language] ?? 'fr-FR';

  const [activeMode, setActiveMode] = useState<string>('marathon');
  const [scores, setScores] = useState<HighScoreEntry[]>([]);
  const [custom, setCustom] = useState<CustomRecord[]>([]);
  const [stats, setStats] = useState<ModeStats | null>(null);
  const [loading, setLoading] = useState(true);
  /** Onglet Quotidien : mes scores, ou le classement commun du jour. */
  const [dailyView, setDailyView] = useState<'mine' | 'world'>('mine');
  const [board, setBoard] = useState<DailyBoard | null | 'loading'>('loading');

  const loadBoard = async () => {
    setBoard('loading');
    try {
      setBoard(await getDailyBoard(getLanguagePref()));
    } catch {
      setBoard(null);
    }
  };
  useEffect(() => {
    if (activeMode === 'quotidien' && dailyView === 'world') loadBoard();
  }, [activeMode, dailyView]);

  /** Pseudo déplacé : masqué sur ce téléphone et signalé. */
  const onReport = async (row: DailyScoreRow) => {
    const ok = await dialog.confirm({
      icon: 'flag-outline',
      title: t('leaderboard.reportTitle'),
      message: t('leaderboard.reportBody', { name: row.pseudo }),
      confirmText: t('leaderboard.reportCta'),
      destructive: true,
    });
    if (!ok) return;
    await hidePlayer(row.uid);
    setBoard((b) => (b && b !== 'loading' ? { ...b, top: b.top.filter((r) => r.uid !== row.uid) } : b));
    dialog.toast(t('leaderboard.reportDone'));
    reportPlayer(row, getLanguagePref()).catch(() => {});
  };

  const refresh = async (mode: string) => {
    setLoading(true);
    try {
      if (mode === 'custom') {
        setCustom(await getCustomRecords());
        setStats(null);
        return;
      }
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

  const renderCustom = ({ item, index }: { item: CustomRecord; index: number }) => {
    const { mode, filters } = parseSessionKey(item.key);
    const info = modeInfo(mode);
    const podium = RANK_COLORS[index + 1];
    return (
      <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border, borderLeftColor: info.color, borderLeftWidth: 4 }]}>
        <View style={[styles.rankCircle, podium ? { backgroundColor: podium, borderColor: podium } : { borderColor: colors.border }]}>
          <Text style={[styles.rankTxt, { color: podium ? '#fff' : colors.textDim }]}>{index + 1}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.customTitle, { color: colors.text }]} numberOfLines={1}>
            {withFilterLabel(t(info.labelKey), filters, t)}
          </Text>
          <Text style={[styles.rowSub, { color: colors.textDim }]}>
            {t('leaderboard.customSub', { n: item.games })}
            {item.bestStreak > 0 ? ` · ${t('leaderboard.streakShort', { n: item.bestStreak })}` : ''}
            {item.lastDate ? ` · ${formatDate(item.lastDate, locale)}` : ''}
          </Text>
        </View>
        <Text style={[styles.score, { color: accent(info.color) }]}>{item.best.toLocaleString(locale)}</Text>
      </View>
    );
  };

  const uid = myUid();
  const renderBoard = () => {
    if (board === 'loading') {
      return <View style={styles.loader}><ActivityIndicator color={colors.primary} /></View>;
    }
    if (!board) {
      return <EmptyState icon="cloud-offline-outline" title={t('leaderboard.dailyOfflineTitle')} description={t('leaderboard.dailyOfflineDesc')} />;
    }
    if (board.top.length === 0) {
      return <EmptyState icon="calendar-outline" title={t('leaderboard.dailyEmptyTitle')} description={t('leaderboard.dailyEmptyDesc')} />;
    }
    const meInTop = board.top.some((r) => r.uid === uid);
    return (
      <FlatList
        data={board.top}
        keyExtractor={(r) => r.uid}
        renderItem={({ item, index }) => {
          const podium = RANK_COLORS[index + 1];
          const isMe = item.uid === uid;
          return (
            <View style={[styles.row, {
              backgroundColor: colors.surface,
              borderColor: isMe ? '#655DBF' : colors.border,
              borderWidth: isMe ? 2 : 1,
            }]}>
              <View style={[styles.rankCircle, podium ? { backgroundColor: podium, borderColor: podium } : { borderColor: colors.border }]}>
                <Text style={[styles.rankTxt, { color: podium ? '#fff' : colors.textDim }]}>{index + 1}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.customTitle, { color: colors.text }]} numberOfLines={1}>
                  {item.pseudo}{isMe ? ` ${t('multiplayer.youTag')}` : ''}
                </Text>
                <Text style={[styles.rowSub, { color: colors.textDim }]}>{t('leaderboard.dailyCards', { n: item.events })}</Text>
              </View>
              <Text style={[styles.score, { color: accent('#655DBF') }]}>{item.score.toLocaleString(locale)}</Text>
              {!isMe && (
                <TouchableOpacity
                  onPress={() => onReport(item)}
                  style={styles.reportBtn}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('leaderboard.reportA11y', { name: item.pseudo })}
                >
                  <AppIcon name="flag-outline" size={17} color={colors.textDim} />
                </TouchableOpacity>
              )}
            </View>
          );
        }}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        contentContainerStyle={styles.list}
        ListHeaderComponent={(
          <Text style={[styles.boardHead, { color: colors.textDim }]}>
            {board.me
              ? t('leaderboard.dailyMyRank', { rank: board.me.rank, total: board.total })
              : t('leaderboard.dailyNotPlayed', { total: board.total })}
            {board.me && !meInTop ? ` · ${board.me.score.toLocaleString(locale)} pts` : ''}
          </Text>
        )}
      />
    );
  };

  return (
    <View style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primaryFill} />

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
              accessibilityRole="button"
              accessibilityState={{ selected: !!active }}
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

      {activeMode === 'quotidien' && (
        <View style={[styles.segment, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          {(['mine', 'world'] as const).map((v) => {
            const on = dailyView === v;
            return (
              <TouchableOpacity
                key={v}
                style={[styles.segmentBtn, on && { backgroundColor: '#655DBF' }]}
                onPress={() => setDailyView(v)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: !!on }}
              >
                <Text style={{ color: on ? '#fff' : colors.text, fontWeight: on ? '700' : '500', fontSize: 13 }}>
                  {v === 'mine' ? t('leaderboard.dailyMine') : t('leaderboard.dailyWorld')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {activeMode === 'quotidien' && dailyView === 'world' ? (
        <>
          <Text style={[styles.sectionTitle, { color: colors.textDim }]}>{t('leaderboard.dailyWorldTitle')}</Text>
          {renderBoard()}
        </>
      ) : (
      <>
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

      <Text style={[styles.sectionTitle, { color: colors.textDim }]}>
        {activeMode === 'custom' ? t('leaderboard.customTitle') : t('leaderboard.top10')}
      </Text>

      {activeMode === 'custom' && !loading ? (
        custom.length === 0 ? (
          <EmptyState icon="options-outline" title={t('leaderboard.customEmptyTitle')} description={t('leaderboard.customEmptyDesc')} />
        ) : (
          <FlatList
            data={custom}
            keyExtractor={(c) => c.key}
            renderItem={renderCustom}
            ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
            contentContainerStyle={styles.list}
          />
        )
      ) : loading ? (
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
      </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  reportBtn: { padding: 8, marginLeft: 4 },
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
  customTitle: { fontSize: 15, fontWeight: '800' },
  segment: { flexDirection: 'row', marginHorizontal: 16, marginTop: 12, borderRadius: 999, borderWidth: 1, padding: 3 },
  segmentBtn: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 999 },
  boardHead: { fontSize: 13, fontWeight: '600', marginBottom: 10 },
  rowSub:  { fontSize: 11, marginTop: 2 },

  loader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
