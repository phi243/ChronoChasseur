import React, { useEffect, useState } from 'react';
import { View, StyleSheet, FlatList, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../navigation/AppNavigator';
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
import { INK } from '../constants/eras';
import { Text } from '../ui/Text';
import { Chip, Heading, Segmented } from '../ui/kit';

/** Couleurs du podium (or, argent, bronze), sous des chiffres à l'encre. */
const PODIUM = ['#F3BD52', '#D2CFC8', '#E3A57C'];

const MODE_KEYS: { key: string; tabKey: string }[] = [
  { key: 'quotidien', tabKey: 'home.dailyTitle' },
  { key: 'marathon', tabKey: 'leaderboard.tabMarathon' },
  { key: 'sprint', tabKey: 'leaderboard.tabSprint' },
  { key: 'expert', tabKey: 'leaderboard.tabExpert' },
  { key: 'avantapres', tabKey: 'modes.avantApres.name' },
  { key: 'frise', tabKey: 'modes.frise.name' },
  { key: 'img_epoque', tabKey: 'modes.imgEpoch.name' },
  { key: 'img_quiz', tabKey: 'modes.imgQuiz.name' },
  // Un record par jeu et par filtre (thème, siècle, pays).
  { key: 'custom', tabKey: 'leaderboard.tabFiltered' },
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
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const daily = !!useRoute<RouteProp<RootStackParamList, 'Classement'>>().params?.daily;
  const dialog = useDialog();
  const t = useT();
  const { language } = useLanguage();
  const locale = LOCALE_FOR_LANG[language] ?? 'fr-FR';

  const [activeMode, setActiveMode] = useState<string>(daily ? 'quotidien' : 'marathon');
  const [scores, setScores] = useState<HighScoreEntry[]>([]);
  const [custom, setCustom] = useState<CustomRecord[]>([]);
  const [stats, setStats] = useState<ModeStats | null>(null);
  const [loading, setLoading] = useState(true);
  /** Onglet Quotidien : mes scores, ou le classement commun du jour. */
  const [dailyView, setDailyView] = useState<'mine' | 'world'>('world');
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

  const Row = ({ rank, title, sub, score, me = false, children }: {
    rank: number; title: string; sub?: string; score?: string; me?: boolean; children?: React.ReactNode;
  }) => (
    <View style={[styles.row, { borderBottomColor: colors.border }, me && { backgroundColor: colors.surface }]}>
      <View style={[styles.rank, { backgroundColor: PODIUM[rank - 1] ?? 'transparent' }]}>
        <Text style={[styles.rankTxt, { color: rank <= 3 ? INK : colors.text }]} maxFontSizeMultiplier={1.2}>{rank}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{title}</Text>
        {sub ? <Text style={[styles.sub, { color: colors.textDim }]}>{sub}</Text> : null}
      </View>
      {score ? <Text style={[styles.score, { color: colors.text }]}>{score}</Text> : null}
      {children}
    </View>
  );

  const renderRow = ({ item, index }: { item: HighScoreEntry; index: number }) => (
    <Row
      rank={index + 1}
      title={`${item.score.toLocaleString(locale)} ${t('common.points')}`}
      sub={[
        t(item.eventsCount > 1 ? 'encyclopedia.eventsCount' : 'encyclopedia.eventCount', { n: item.eventsCount }),
        item.streakMax > 0 ? t('leaderboard.streakShort', { n: item.streakMax }) : '',
        formatDate(item.date, locale),
      ].filter(Boolean).join(', ')}
    />
  );

  const renderCustom = ({ item, index }: { item: CustomRecord; index: number }) => {
    const { mode, filters } = parseSessionKey(item.key);
    return (
      <Row
        rank={index + 1}
        title={withFilterLabel(t(modeInfo(mode).labelKey), filters, t)}
        sub={[
          t('leaderboard.customSub', { n: item.games }),
          item.bestStreak > 0 ? t('leaderboard.streakShort', { n: item.bestStreak }) : '',
          item.lastDate ? formatDate(item.lastDate, locale) : '',
        ].filter(Boolean).join(', ')}
        score={item.best.toLocaleString(locale)}
      />
    );
  };

  const list = [styles.list, { paddingBottom: insets.bottom + 24 }];
  const wait = <View style={styles.loader}><ActivityIndicator color={colors.text} /></View>;

  const uid = myUid();
  const renderBoard = () => {
    if (board === 'loading') return wait;
    if (!board) return <EmptyState title={t('leaderboard.dailyOfflineTitle')} description={t('leaderboard.dailyOfflineDesc')} />;
    if (board.top.length === 0) return <EmptyState title={t('leaderboard.dailyEmptyTitle')} description={t('leaderboard.dailyEmptyDesc')} />;
    const meInTop = board.top.some((r) => r.uid === uid);
    return (
      <FlatList
        data={board.top}
        keyExtractor={(r) => r.uid}
        renderItem={({ item, index }) => {
          const isMe = item.uid === uid;
          return (
            <Row
              rank={index + 1}
              me={isMe}
              title={`${item.pseudo}${isMe ? ` ${t('multiplayer.youTag')}` : ''}`}
              sub={t('leaderboard.dailyCards', { n: item.events })}
              score={item.score.toLocaleString(locale)}
            >
              {!isMe && (
                <TouchableOpacity
                  onPress={() => onReport(item)}
                  style={styles.report}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('leaderboard.reportA11y', { name: item.pseudo })}
                >
                  <AppIcon name="flag-outline" size={18} color={colors.textDim} />
                </TouchableOpacity>
              )}
            </Row>
          );
        }}
        contentContainerStyle={list}
        ListHeaderComponent={(
          <Text style={[styles.mine, { color: colors.text }]}>
            {board.me
              ? t('leaderboard.dailyMyRank', { rank: board.me.rank, total: board.total })
              : t('leaderboard.dailyNotPlayed', { total: board.total })}
            {board.me && !meInTop ? `, ${board.me.score.toLocaleString(locale)} ${t('common.points')}` : ''}
          </Text>
        )}
      />
    );
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {MODE_KEYS.map((m) => <Chip key={m.key} label={t(m.tabKey)} on={m.key === activeMode} onPress={() => setActiveMode(m.key)} />)}
        </ScrollView>
      </View>

      {activeMode === 'quotidien' && (
        <View style={styles.inner}>
          <Segmented
            options={[{ key: 'world', label: t('leaderboard.dailyWorld') }, { key: 'mine', label: t('leaderboard.dailyMine') }]}
            value={dailyView}
            onChange={setDailyView}
            style={styles.segment}
          />
        </View>
      )}

      {activeMode === 'quotidien' && dailyView === 'world' ? renderBoard() : loading ? wait : activeMode === 'custom' ? (
        custom.length === 0
          ? <EmptyState title={t('leaderboard.customEmptyTitle')} description={t('leaderboard.customEmptyDesc')} />
          : <FlatList data={custom} keyExtractor={(c) => c.key} renderItem={renderCustom} contentContainerStyle={list} />
      ) : scores.length === 0 ? (
        <EmptyState title={t('leaderboard.emptyTitle')} />
      ) : (
        <FlatList
          data={scores}
          keyExtractor={(s) => String(s.id)}
          renderItem={renderRow}
          contentContainerStyle={list}
          ListHeaderComponent={stats && (
            <>
              <View style={styles.stats}>
                {([
                  [stats.bestScore.toLocaleString(locale), t('leaderboard.bestScore')],
                  [stats.totalGames.toLocaleString(locale), t('leaderboard.games')],
                  [stats.bestStreak.toLocaleString(locale), t('end.bestStreak')],
                ] as const).map(([v, l]) => (
                  <View key={l} style={[styles.stat, { backgroundColor: colors.surface }]}>
                    <Text style={[styles.statVal, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
                    <Text style={[styles.sub, { color: colors.text }]}>{l}</Text>
                  </View>
                ))}
              </View>
              <Heading>{t('leaderboard.top10')}</Heading>
            </>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 },
  tabs: { gap: 8, paddingHorizontal: 18, paddingVertical: 8 },
  segment: { marginTop: 4, marginBottom: 4 },
  list: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 8 },
  stats: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  stat: { flex: 1, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 10 },
  statVal: { fontSize: 23, lineHeight: 28, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, minHeight: 64, paddingVertical: 8 },
  rank: { width: 38, height: 38, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  rankTxt: { fontSize: 18, fontWeight: '800' },
  title: { fontSize: 16.5, lineHeight: 21, fontWeight: '700' },
  sub: { fontSize: 14, lineHeight: 19 },
  score: { fontSize: 18, fontWeight: '800' },
  report: { padding: 8 },
  mine: { fontSize: 16, lineHeight: 22, fontWeight: '700', paddingVertical: 6 },
  loader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
