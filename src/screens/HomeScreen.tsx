import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, StatusBar, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { getBestScore } from '../database/sessions';
import {
  countAvailableEvents, countPlayableEvents, ensureEnoughEventsForLang, hasPlayedTodayChallenge,
} from '../services/wikiEventsService';
import { useTheme } from '../theme/ThemeContext';
import { getTotalExperience, getLevel, getTitleKey, getXPForLevel } from '../services/levelService';
import { countDueEvents } from '../services/repetitionService';
import { getEncyclopediaProgress } from '../services/encyclopediaService';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { SUPPORTED_LANGUAGES } from '../i18n';
import { getLanguagePref } from '../services/settingsService';
import { createRoom, getOrCreatePseudo, multiplayerErrorKey } from '../services/multiplayerService';
import PlayChoiceModal from '../components/PlayChoiceModal';
import { useDialog } from '../components/AppDialog';
import type { RootStackParamList } from '../navigation/AppNavigator';
import type { WikiLang } from '../services/wikiEventsService';
import { describeAccount } from '../services/accountService';
import { subscribeAuth, initFirebase } from '../services/firebaseClient';

import AppIcon, { IconBadge } from '../components/AppIcon';
type Nav = NativeStackNavigationProp<RootStackParamList, 'Accueil'>;

/** Nombre d'événements Wikipédia visé par langue avant d'arrêter le téléchargement auto. */
const TARGET_EVENTS = 400;

interface ModeDef {
  key: string;
  titleKey: string;
  subKey: string;
  color: string;
  /** Le mode peut aussi se jouer en salon en ligne. */
  online?: boolean;
  /** Écran de choix intermédiaire (catégorie / siècle / pays). */
  select?: 'thematique' | 'siecle' | 'pays';
}

const PRIMARY_MODES: ModeDef[] = [
  { key: 'marathon',  titleKey: 'modes.marathon.name', subKey: 'home.modeMarathonSub', color: '#1D9E75', online: true },
  { key: 'sprint',    titleKey: 'modes.sprint.name',   subKey: 'home.modeSprintSub',   color: '#D85A30' },
  { key: 'quotidien', titleKey: 'modes.daily.name',    subKey: 'home.modeDailySub',    color: '#534AB7' },
];

const SECONDARY_MODES: ModeDef[] = [
  { key: 'expert',     titleKey: 'modes.expert.name',          subKey: 'modes.expert.desc',          color: '#712B13', online: true },
  { key: 'thematique', titleKey: 'home.modeTheme',             subKey: 'home.modeThemeSub',          color: '#085041', select: 'thematique' },
  { key: 'siecle',     titleKey: 'modes.centuryTargeted.name', subKey: 'modes.centuryTargeted.desc', color: '#1B5E50', select: 'siecle' },
  { key: 'pays',       titleKey: 'modes.countryTargeted.name', subKey: 'modes.countryTargeted.desc', color: '#A04D1F', select: 'pays' },
  { key: 'revision',   titleKey: 'home.modeReview',            subKey: 'home.modeReviewSub',         color: '#0C447C' },
  { key: 'duel',       titleKey: 'modes.duel.name',            subKey: 'modes.duel.desc',            color: '#633806' },
];

export default function HomeScreen() {
  const { colors, theme, toggleTheme } = useTheme();
  const navigation = useNavigation<Nav>();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();

  const [eventCount, setEventCount] = useState(0);
  const [playableCount, setPlayableCount] = useState(0);
  const [bestScores, setBestScores] = useState<Record<string, number>>({});
  const [dailyDone, setDailyDone] = useState(false);
  const [xp, setXp] = useState(0);
  const [dueCount, setDueCount] = useState(0);
  const [encyclopedia, setEncyclopedia] = useState<{ seen: number; total: number }>({ seen: 0, total: 0 });
  const [loadingMore, setLoadingMore] = useState(false);
  const [choice, setChoice] = useState<ModeDef | null>(null);
  const [isGuest, setIsGuest] = useState(describeAccount().isGuest);

  useEffect(() => {
    let unsub = () => {};
    initFirebase().then(() => {
      setIsGuest(describeAccount().isGuest);
      unsub = subscribeAuth(() => setIsGuest(describeAccount().isGuest));
    });
    return () => unsub();
  }, []);

  const level = getLevel(xp);
  const levelStart = getXPForLevel(level);
  const levelEnd = getXPForLevel(level + 1);
  const levelPct = levelEnd > levelStart ? Math.min(1, (xp - levelStart) / (levelEnd - levelStart)) : 1;
  const langLabel = SUPPORTED_LANGUAGES.find((l) => l.code === language)?.label ?? language;

  const refresh = useCallback(async () => {
    const lang = language as WikiLang;
    const count = await countAvailableEvents(lang);
    setEventCount(count);
    setPlayableCount(await countPlayableEvents(lang));

    const scores: Record<string, number> = {};
    for (const m of ['marathon', 'sprint', 'quotidien']) {
      scores[m] = await getBestScore(m);
    }
    setBestScores(scores);
    setDailyDone(await hasPlayedTodayChallenge());
    setXp(await getTotalExperience());
    setDueCount(await countDueEvents());
    try { setEncyclopedia(await getEncyclopediaProgress(lang)); } catch {}

    if (count < TARGET_EVENTS) {
      setLoadingMore(true);
      ensureEnoughEventsForLang(lang, TARGET_EVENTS, (n) => setEventCount(n))
        .catch(() => {})
        .finally(() => {
          setLoadingMore(false);
          countPlayableEvents(lang).then(setPlayableCount).catch(() => {});
        });
    }
  }, [language]);

  useFocusEffect(useCallback(() => {
    refresh();
    // Compte relié depuis l'écran Compte : la carte « Sauvegarde ta progression » disparaît.
    setIsGuest(describeAccount().isGuest);
  }, [refresh]));

  const onPressMode = (m: ModeDef) => {
    if (m.key === 'duel') { navigation.navigate('Duel'); return; }
    if (m.select) { navigation.navigate('ModeSelect', { type: m.select }); return; }
    if (m.key === 'quotidien' && dailyDone) {
      dialog.show({ icon: 'calendar', title: t('modes.daily.name'), message: t('home.dailyComeBack') });
      return;
    }
    if (m.online) { setChoice(m); return; }
    navigation.navigate('Jeu', { mode: m.key });
  };

  const playSolo = () => {
    if (!choice) return;
    const mode = choice.key;
    setChoice(null);
    navigation.navigate('Jeu', { mode });
  };

  const playOnline = async () => {
    if (!choice) return;
    try {
      const pseudo = await getOrCreatePseudo();
      const res = await createRoom(pseudo, getLanguagePref(), choice.key, {});
      setChoice(null);
      navigation.navigate('MultijoueurLobby', { code: res.code, role: 'host' });
    } catch (err: any) {
      dialog.show({ title: t('common.error'), message: t(multiplayerErrorKey(err?.message)) });
    }
  };

  const dayLabel = new Date().toLocaleDateString(language, { day: 'numeric', month: 'long' });
  const downloading = loadingMore && eventCount < TARGET_EVENTS;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ScrollView contentContainerStyle={styles.scroll}>

        <View style={styles.header}>
          <View style={styles.topRow}>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={toggleTheme}
              accessibilityRole="button"
              accessibilityLabel={t('settings.themeMode')}
            >
              <AppIcon name={theme === 'dark' ? 'sunny-outline' : 'moon-outline'} size={24} color={colors.textDim} />
            </TouchableOpacity>
            <View style={styles.topRight}>
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => navigation.navigate('Compte')}
                accessibilityRole="button"
                accessibilityLabel={t('account.title')}
              >
                <AppIcon name={isGuest ? 'person-circle-outline' : 'cloud-done-outline'} size={26} color={colors.primary} />
                {isGuest && <View style={[styles.dot, { backgroundColor: '#D85A30' }]} />}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => navigation.navigate('Reglages')}
                accessibilityRole="button"
                accessibilityLabel={t('settings.title')}
              >
                <AppIcon name="settings-outline" size={24} color={colors.textDim} />
              </TouchableOpacity>
            </View>
          </View>

          <Text style={[styles.appTitle, { color: colors.text }]}>{t('app.name')}</Text>
          <Text style={[styles.appSub, { color: colors.textDim }]}>{t('app.tagline')}</Text>

          <View style={[styles.levelCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.levelText, { color: colors.primary }]}>
              {t('home.levelTitle', { level, title: t(getTitleKey(level)) })}
            </Text>
            <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
              <View style={[styles.progressFill, { backgroundColor: colors.primary, width: `${Math.round(levelPct * 100)}%` }]} />
            </View>
            <Text style={[styles.levelXp, { color: colors.textDim }]}>
              {t('home.xpToNext', { n: Math.max(0, levelEnd - xp), level: level + 1 })}
            </Text>
          </View>

          {isGuest && (
            <TouchableOpacity
              style={[styles.saveBanner, { backgroundColor: colors.surface, borderColor: colors.primary }]}
              onPress={() => navigation.navigate('Compte')}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <IconBadge name="cloud-upload-outline" color={colors.primary} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.saveTitle, { color: colors.text }]}>{t('account.bannerTitle')}</Text>
                <Text style={[styles.saveSub, { color: colors.textDim }]}>{t('account.bannerSub')}</Text>
              </View>
              <Text style={[styles.arrow, { color: colors.primary, fontSize: 22 }]}>›</Text>
            </TouchableOpacity>
          )}

          <View style={[styles.countBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.countText, { color: colors.textDim }]}>
              {t('home.eventsAvailable', { n: playableCount.toLocaleString() })}
              {downloading ? ` — ${t('home.loadingForLang', { lang: langLabel })}` : ''}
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
                opacity: isDailyDone ? 0.65 : 1,
              }]}
              onPress={() => onPressMode(m)}
              activeOpacity={0.75}
              accessibilityRole="button"
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.modeTitle, { color: isDailyDone ? colors.textDim : m.color }]}>
                  {t(m.titleKey)}
                  {m.key === 'quotidien' ? ` — ${dayLabel}` : ''}
                </Text>
                <Text style={[styles.modeSub, { color: colors.textDim }]}>
                  {isDailyDone ? t('home.dailyAlreadyPlayed') : t(m.subKey)}
                </Text>
                {bestScores[m.key] > 0 && (
                  <Text style={[styles.bestTxt, { color: m.color }]}>
                    {t('home.bestScore', { n: bestScores[m.key].toLocaleString() })}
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
                }]}
                onPress={() => onPressMode(m)}
                activeOpacity={0.75}
                accessibilityRole="button"
              >
                <View style={styles.secHeader}>
                  <Text style={[styles.secTitle, { color: m.color }]} numberOfLines={1}>{t(m.titleKey)}</Text>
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

        <Text style={[styles.sectionLabel, { color: colors.textDim, marginTop: 20 }]}>
          {t('home.multiplayerSection').toUpperCase()}
        </Text>
        <TouchableOpacity
          style={[styles.wideCard, { backgroundColor: colors.surface, borderColor: colors.border, borderLeftColor: '#A04D1F', borderLeftWidth: 4 }]}
          onPress={() => navigation.navigate('MultijoueurAccueil')}
          activeOpacity={0.75}
          accessibilityRole="button"
        >
          <View style={{ flex: 1 }}>
            <View style={styles.wideTitleRow}>
              <AppIcon name="globe-outline" size={18} color="#A04D1F" />
              <Text style={[styles.wideTitle, { color: '#A04D1F' }]}>{t('multiplayer.title')}</Text>
            </View>
            <Text style={[styles.wideSub, { color: colors.textDim }]}>{t('home.multiplayerSub')}</Text>
          </View>
          <Text style={[styles.arrow, { color: '#A04D1F' }]}>›</Text>
        </TouchableOpacity>

        <Text style={[styles.sectionLabel, { color: colors.textDim, marginTop: 20 }]}>{t('home.discovery').toUpperCase()}</Text>

        <TouchableOpacity
          style={[styles.wideCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => navigation.navigate('Encyclopedie')}
          activeOpacity={0.75}
          accessibilityRole="button"
        >
          <View style={{ flex: 1 }}>
            <View style={styles.wideTitleRow}>
              <AppIcon name="library-outline" size={18} color={colors.primary} />
              <Text style={[styles.wideTitle, { color: colors.text }]}>{t('encyclopedia.title')}</Text>
            </View>
            <Text style={[styles.wideSub, { color: colors.textDim }]}>
              {encyclopedia.total > 0
                ? t('home.encyclopediaProgress', { seen: encyclopedia.seen.toLocaleString(), total: encyclopedia.total.toLocaleString() })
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
          style={[styles.wideCard, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 8 }]}
          onPress={() => navigation.navigate('Classement')}
          activeOpacity={0.75}
          accessibilityRole="button"
        >
          <View style={{ flex: 1 }}>
            <View style={styles.wideTitleRow}>
              <AppIcon name="trophy-outline" size={18} color={colors.primary} />
              <Text style={[styles.wideTitle, { color: colors.text }]}>{t('leaderboard.title')}</Text>
            </View>
            <Text style={[styles.wideSub, { color: colors.textDim }]}>{t('leaderboard.subtitle')}</Text>
          </View>
          <Text style={[styles.arrow, { color: colors.primary }]}>›</Text>
        </TouchableOpacity>

        <View style={styles.bottomRow}>
          <TouchableOpacity
            style={[styles.bottomBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
            onPress={() => navigation.navigate('Stats')}
            accessibilityRole="button"
          >
            <View style={styles.wideTitleRow}>
              <AppIcon name="stats-chart-outline" size={18} color={colors.primary} />
              <Text style={[styles.bottomBtnTxt, { color: colors.primary }]}>{t('home.myStats')}</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bottomBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
            onPress={() => navigation.navigate('Badges')}
            accessibilityRole="button"
          >
            <View style={styles.wideTitleRow}>
              <AppIcon name="ribbon-outline" size={18} color={colors.primary} />
              <Text style={[styles.bottomBtnTxt, { color: colors.primary }]}>{t('home.myBadges')}</Text>
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <PlayChoiceModal
        visible={!!choice}
        title={choice ? t(choice.titleKey) : ''}
        color={choice?.color ?? colors.primary}
        onClose={() => setChoice(null)}
        onSolo={playSolo}
        onOnline={playOnline}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingBottom: 32, paddingTop: 4 },
  header: { alignItems: 'center', marginBottom: 20 },
  topRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  iconBtn: { padding: 10 },
  topRight: { flexDirection: 'row', alignItems: 'center' },
  dot: { position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: 4 },
  saveBanner: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 10 },
  saveIcon: { fontSize: 22 },
  saveTitle: { fontSize: 13, fontWeight: '700' },
  saveSub: { fontSize: 11, marginTop: 2 },
  iconTxt: { fontSize: 20 },
  appTitle: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  appSub: { fontSize: 13, marginTop: 4, marginBottom: 14, textAlign: 'center' },
  levelCard: { width: '100%', borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 10 },
  levelText: { fontSize: 14, fontWeight: '700', marginBottom: 8 },
  levelXp: { fontSize: 11, marginTop: 6 },
  countBadge: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 5 },
  countText: { fontSize: 12, fontWeight: '500', textAlign: 'center' },
  sectionLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginBottom: 10 },
  modeCard: { borderRadius: 12, borderWidth: 1, borderLeftWidth: 4, padding: 16, marginBottom: 10, flexDirection: 'row', alignItems: 'center' },
  modeTitle: { fontSize: 16, fontWeight: '700', marginBottom: 3 },
  modeSub: { fontSize: 12, marginBottom: 2 },
  bestTxt: { fontSize: 11, marginTop: 4, fontWeight: '600' },
  arrow: { fontSize: 26, marginLeft: 10 },
  gridSecondary: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginBottom: 10 },
  secondaryCard: { borderRadius: 12, borderWidth: 1, borderTopWidth: 3, padding: 14, width: '48.5%', minHeight: 86 },
  secHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 6 },
  secTitle: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  secSub: { fontSize: 11, lineHeight: 16 },
  dueBadge: { minWidth: 22, height: 22, borderRadius: 11, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
  dueBadgeTxt: { color: '#fff', fontSize: 11, fontWeight: '700' },
  wideCard: { borderRadius: 12, borderWidth: 1, padding: 16, flexDirection: 'row', alignItems: 'center' },
  wideTitle: { fontSize: 15, fontWeight: '700' },
  wideTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 3 },
  wideSub: { fontSize: 12 },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  bottomRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  bottomBtn: { flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: 12, borderWidth: 1 },
  bottomBtnTxt: { fontSize: 14, fontWeight: '600' },
});
