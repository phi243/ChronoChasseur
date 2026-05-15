import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, SafeAreaView,
  StatusBar, ScrollView,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { getBestScore } from '../database/sessions';
import {
  countAvailableEvents, ensureEnoughEventsForLang, hasPlayedTodayChallenge,
} from '../services/wikiEventsService';
import { useTheme } from '../theme/ThemeContext';
import { getTotalExperience, getLevel, getTitleKey } from '../services/levelService';
import { countDueEvents } from '../services/repetitionService';
import { getEncyclopediaSummary } from '../services/encyclopediaService';
import { useT, useLanguage } from '../i18n/LanguageContext';
import type { RootStackParamList } from '../navigation/AppNavigator';
import type { WikiLang } from '../services/wikiEventsService';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Accueil'>;

const PRIMARY_MODES = [
  { key: 'marathon',  titleKey: 'modes.marathon.name', subKey: 'home.modeMarathonSub',  color: '#1D9E75' },
  { key: 'sprint',    titleKey: 'modes.sprint.name',   subKey: 'home.modeSprintSub',    color: '#D85A30' },
  { key: 'quotidien', titleKey: 'modes.daily.name',    subKey: 'home.modeDailySub',     color: '#534AB7' },
];

const SECONDARY_MODES = [
  { key: 'expert',      titleKey: 'modes.expert.name',          subKey: 'modes.expert.desc',          color: '#712B13', nav: 'Jeu' },
  { key: 'thematique',  titleKey: 'home.modeTheme',             subKey: 'home.modeThemeSub',          color: '#085041', nav: 'ModeSelect', navParam: { type: 'thematique' } },
  { key: 'siecle',      titleKey: 'modes.centuryTargeted.name', subKey: 'modes.centuryTargeted.desc', color: '#1B5E50', nav: 'ModeSelect', navParam: { type: 'siecle' } },
  { key: 'pays',        titleKey: 'modes.countryTargeted.name', subKey: 'modes.countryTargeted.desc', color: '#A04D1F', nav: 'ModeSelect', navParam: { type: 'pays' } },
  { key: 'revision',    titleKey: 'home.modeReview',            subKey: 'home.modeReviewSub',         color: '#0C447C', nav: 'Jeu' },
  { key: 'duel',        titleKey: 'modes.duel.name',            subKey: 'modes.duel.desc',            color: '#633806', nav: 'Duel' },
];

export default function HomeScreen() {
  const { colors, theme, toggleTheme } = useTheme();
  const navigation = useNavigation<Nav>();
  const t = useT();
  const { language } = useLanguage();

  const [eventCount, setEventCount] = useState(0);
  const [bestScores, setBestScores] = useState<Record<string, number>>({});
  const [dailyDone, setDailyDone] = useState(false);
  const [level, setLevel] = useState(1);
  const [levelTitle, setLevelTitle] = useState('');
  const [dueCount, setDueCount] = useState(0);
  const [encyclopedia, setEncyclopedia] = useState<{ seen: number; total: number }>({ seen: 0, total: 0 });
  const [loadingMore, setLoadingMore] = useState(false);

  const refresh = async () => {
    const lang = language as WikiLang;
    // L8 : compteur scopé à la langue active.
    const count = await countAvailableEvents(lang);
    setEventCount(count);

    const scores: Record<string, number> = {};
    for (const m of ['marathon', 'sprint', 'quotidien', 'expert']) {
      scores[m] = await getBestScore(m);
    }
    setBestScores(scores);
    setDailyDone(await hasPlayedTodayChallenge());

    const xp = await getTotalExperience();
    const lvl = getLevel(xp);
    setLevel(lvl);
    setLevelTitle(t(getTitleKey(lvl)));

    setDueCount(await countDueEvents());

    try {
      const sum = await getEncyclopediaSummary(lang);
      setEncyclopedia({ seen: sum.seen, total: sum.total });
    } catch {}

    // L8 : on déclenche un fetch initial pour la langue active si elle a moins
    // de 400 events. La langue par défaut (FR) reste seedée par L1-L7.
    if (count < 400) {
      setLoadingMore(true);
      ensureEnoughEventsForLang(lang, 400, (n) => setEventCount(n))
        .catch(() => {})
        .finally(() => setLoadingMore(false));
    } else {
      setLoadingMore(false);
    }
  };

  // useFocusEffect re-run quand on revient sur Home, et quand la langue change.
  useFocusEffect(React.useCallback(() => { refresh(); }, [language]));

  const handleModePress = (mode: typeof SECONDARY_MODES[0]) => {
    if (mode.nav === 'ModeSelect' && (mode as any).navParam) {
      navigation.navigate('ModeSelect', (mode as any).navParam);
    } else if (mode.nav === 'Duel') {
      navigation.navigate('Duel');
    } else {
      navigation.navigate('Jeu', { mode: mode.key });
    }
  };

  const now = new Date();
  const dayLabel = now.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ScrollView contentContainerStyle={styles.scroll}>

        <View style={styles.header}>
          <View style={styles.topRow}>
            <TouchableOpacity style={styles.iconBtn} onPress={toggleTheme}>
              <Text style={{ color: colors.textDim, fontSize: 13, fontWeight: '700' }}>
                {theme === 'dark' ? '☀️' : '🌙'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.navigate('Reglages')}>
              <Text style={{ color: colors.textDim, fontSize: 18, fontWeight: '700' }}>⚙️</Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.appTitle, { color: colors.text }]}>{t('app.name')}</Text>
          <Text style={[styles.appSub, { color: colors.textDim }]}>{t('app.tagline')}</Text>

          <Text style={[styles.levelText, { color: colors.primary }]}>
            {t('home.levelTitle', { level, title: levelTitle })}
          </Text>

          <View style={[styles.countBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.countText, { color: colors.textDim }]}>
              {t('home.eventsAvailable', { n: eventCount })}
              {loadingMore || eventCount < 400 ? ` — ${t('home.loadingForLang')}` : ''}
            </Text>
          </View>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textDim }]}>{t('home.primaryModes').toUpperCase()}</Text>
        {PRIMARY_MODES.map((m) => {
          const isDailyDone = m.key === 'quotidien' && dailyDone;
          return (
            <TouchableOpacity
              key={m.key}
              style={[styles.modeCard, {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderLeftColor: isDailyDone ? colors.border : m.color,
                opacity: isDailyDone ? 0.6 : 1,
              }]}
              onPress={() => !isDailyDone && navigation.navigate('Jeu', { mode: m.key })}
              activeOpacity={isDailyDone ? 1 : 0.75}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.modeTitle, { color: isDailyDone ? colors.textDim : m.color }]}>
                  {t(m.titleKey)}
                  {m.key === 'quotidien' && ` — ${dayLabel}`}
                </Text>
                <Text style={[styles.modeSub, { color: colors.textDim }]}>
                  {isDailyDone ? t('home.dailyAlreadyPlayed') : t(m.subKey)}
                </Text>
                {bestScores[m.key] > 0 && (
                  <Text style={{ fontSize: 11, color: m.color, marginTop: 4, fontWeight: '600' }}>
                    {t('home.bestScore', { n: bestScores[m.key] })}
                  </Text>
                )}
              </View>
              <Text style={[styles.arrow, { color: isDailyDone ? colors.border : m.color }]}>›</Text>
            </TouchableOpacity>
          );
        })}

        <Text style={[styles.sectionLabel, { color: colors.textDim, marginTop: 20 }]}>{t('home.otherModes').toUpperCase()}</Text>
        <View style={styles.gridSecondary}>
          {SECONDARY_MODES.map((m) => {
            const showBadge = m.key === 'revision' && dueCount > 0;
            return (
              <TouchableOpacity
                key={m.key}
                style={[styles.secondaryCard, {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderTopColor: m.color,
                  borderTopWidth: 3,
                }]}
                onPress={() => handleModePress(m)}
                activeOpacity={0.75}
              >
                <View style={styles.secHeader}>
                  <Text style={[styles.secTitle, { color: m.color }]}>{t(m.titleKey)}</Text>
                  {showBadge && (
                    <View style={[styles.dueBadge, { backgroundColor: m.color }]}>
                      <Text style={styles.dueBadgeTxt}>{dueCount > 99 ? '99+' : dueCount}</Text>
                    </View>
                  )}
                </View>
                <Text style={[styles.secSub, { color: colors.textDim }]}>{t(m.subKey)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textDim, marginTop: 20 }]}>{t('home.discovery').toUpperCase()}</Text>

        <TouchableOpacity
          style={[styles.encyclopediaBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => navigation.navigate('Encyclopedie')}
          activeOpacity={0.75}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.encyclopediaTitle, { color: colors.text }]}>📚 {t('encyclopedia.title')}</Text>
            <Text style={[styles.encyclopediaSub, { color: colors.textDim }]}>
              {encyclopedia.total > 0
                ? t('home.encyclopediaProgress', { seen: encyclopedia.seen, total: encyclopedia.total })
                : t('encyclopedia.subtitle')}
            </Text>
            {encyclopedia.total > 0 && (
              <View style={[styles.progressTrack, { backgroundColor: colors.border, marginTop: 8 }]}>
                <View style={[styles.progressFill, {
                  backgroundColor: colors.primary,
                  width: `${Math.min(100, Math.round((encyclopedia.seen / encyclopedia.total) * 100))}%`,
                }]} />
              </View>
            )}
          </View>
          <Text style={[styles.arrow, { color: colors.primary }]}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.encyclopediaBtn, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 8 }]}
          onPress={() => navigation.navigate('Classement')}
          activeOpacity={0.75}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.encyclopediaTitle, { color: colors.text }]}>🏆 {t('leaderboard.title')}</Text>
            <Text style={[styles.encyclopediaSub, { color: colors.textDim }]}>{t('leaderboard.subtitle')}</Text>
          </View>
          <Text style={[styles.arrow, { color: colors.primary }]}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.statsBtn, { borderColor: colors.border, marginTop: 16 }]}
          onPress={() => navigation.navigate('Stats')}
        >
          <Text style={[styles.statsBtnTxt, { color: colors.primary }]}>{t('home.myStats')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.statsBtn, { borderColor: colors.border, marginTop: 8 }]}
          onPress={() => navigation.navigate('Badges')}
        >
          <Text style={[styles.statsBtnTxt, { color: colors.primary }]}>{t('home.myBadges')}</Text>
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingBottom: 32, paddingTop: 12 },
  header: { alignItems: 'center', marginBottom: 24 },
  topRow: {
    width: '100%', flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 8,
  },
  iconBtn: { padding: 8 },
  appTitle: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  appSub: { fontSize: 13, marginTop: 4, marginBottom: 8 },
  levelText: { fontSize: 13, fontWeight: '600', marginBottom: 12 },
  countBadge: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 5 },
  countText: { fontSize: 12, fontWeight: '500' },
  sectionLabel: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 10 },
  modeCard: { borderRadius: 12, borderWidth: 1, borderLeftWidth: 4, padding: 16, marginBottom: 10, flexDirection: 'row', alignItems: 'center' },
  modeTitle: { fontSize: 16, fontWeight: '700', marginBottom: 3 },
  modeSub: { fontSize: 12, marginBottom: 2 },
  arrow: { fontSize: 26, marginLeft: 10 },
  gridSecondary: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  secondaryCard: { borderRadius: 12, borderWidth: 1, padding: 14, width: '47%', minHeight: 80 },
  secHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  secTitle: { fontSize: 14, fontWeight: '700' },
  secSub: { fontSize: 11, lineHeight: 16 },
  dueBadge: {
    minWidth: 22, height: 22, borderRadius: 11,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6,
  },
  dueBadgeTxt: { color: '#fff', fontSize: 11, fontWeight: '700' },

  encyclopediaBtn: {
    borderRadius: 12, borderWidth: 1, padding: 16,
    flexDirection: 'row', alignItems: 'center',
  },
  encyclopediaTitle: { fontSize: 15, fontWeight: '700', marginBottom: 3 },
  encyclopediaSub:   { fontSize: 12 },
  progressTrack:     { height: 5, borderRadius: 3, overflow: 'hidden' },
  progressFill:      { height: '100%', borderRadius: 3 },

  statsBtn: { marginTop: 12, alignItems: 'center', paddingVertical: 14, borderRadius: 12, borderWidth: 1 },
  statsBtnTxt: { fontSize: 14, fontWeight: '600' },
});
