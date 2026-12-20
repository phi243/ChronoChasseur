import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet, StatusBar, BackHandler, RefreshControl } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { getBestScore } from '../database/sessions';
import {
  countAvailableEvents, ensureEnoughEventsForLang, freshenEvents, hasPlayedTodayChallenge, type WikiLang,
} from '../services/wikiEventsService';
import { getDailyProgress } from '../services/dailyProgressService';
import { flushPendingDailyScore } from '../services/dailyOnlineService';
import { getLevel, getTitleKey, getTotalExperience, getXPForLevel } from '../services/levelService';
import { countDueEvents } from '../services/repetitionService';
import { getProgress, isExpeditionUnlocked, nextStage, sealsCount, totalStars } from '../services/campaignService';
import { describeAccount } from '../services/accountService';
import { initFirebase, subscribeAuth } from '../services/firebaseClient';
import { syncNow } from '../services/cloudSyncService';
import { ensureImages } from '../services/imageService';
import { getLaunchMemory, getTutorialDone, isTutorialBannerHidden, setTutorialBannerHidden } from '../services/settingsService';
import { GAME_ART, type PlayableGame } from '../constants/gameArt';
import { startGame } from '../utils/playLauncher';
import { useDialog } from '../components/AppDialog';
import { useStageLauncher } from '../components/useStageLauncher';
import { TutorialTarget, useTutorial, useTutorialScroller } from '../tutorial/TutorialContext';
import { CHAPTERS as TUTORIAL_CHAPTERS, type HomeTab as TabKey } from '../tutorial/tours';
import HomeTab, { posterEra, type HomeData } from '../home/HomeTab';
import GamesTab from '../home/GamesTab';
import CollectionTab from '../home/CollectionTab';
import MeTab from '../home/MeTab';
import { Text } from '../ui/Text';
import Glyph, { type GlyphName } from '../ui/Glyph';
import StatusBand from '../ui/StatusBand';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Accueil'>;

/** Nombre d'événements Wikipédia visé par langue avant d'arrêter le téléchargement auto. */
const TARGET_EVENTS = 400;

const TABS: { key: TabKey; icon: GlyphName; label: string }[] = [
  { key: 'home', icon: 'home', label: 'tabs.home' },
  { key: 'games', icon: 'games', label: 'tabs.games' },
  { key: 'collection', icon: 'drawers', label: 'tabs.collection' },
  { key: 'me', icon: 'card', label: 'tabs.me' },
];

/**
 * Écran principal, en quatre onglets : Accueil (défi du jour, campagne),
 * Jeux (les huit jeux), Collection (fiches, sceaux, badges) et Moi (niveau,
 * statistiques, compte, réglages).
 */
export default function HomeScreen() {
  const { colors, theme, homeDecor } = useTheme();
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const { launch } = useStageLauncher();
  const tutorial = useTutorial();

  const [tab, setTab] = useState<TabKey>('home');
  const [best, setBest] = useState<Record<string, number>>({});
  const [xp, setXp] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [guest, setGuest] = useState(describeAccount().isGuest);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<HomeData>({
    dailyDone: false, dailyPlayed: 0, next: null, seals: 0, stars: 0, expedition: false, due: 0,
    launches: getLaunchMemory(), tutorialDone: getTutorialDone().length, tutorialTotal: TUTORIAL_CHAPTERS.length,
    showTutorial: !isTutorialBannerHidden() && getTutorialDone().length < TUTORIAL_CHAPTERS.length,
  });
  const patch = useCallback((p: Partial<HomeData>) => setData((d) => ({ ...d, ...p })), []);

  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  useTutorialScroller((dy) => scrollRef.current?.scrollTo({ y: Math.max(0, scrollY.current + dy), animated: true }));
  // L'étape de visite peut demander un onglet précis.
  useEffect(() => { if (tutorial.homeTab) setTab(tutorial.homeTab); }, [tutorial.homeTab]);

  const readTutorial = useCallback(() => {
    const done = getTutorialDone().length;
    patch({ tutorialDone: done, showTutorial: done < TUTORIAL_CHAPTERS.length && !isTutorialBannerHidden() });
  }, [patch]);
  useEffect(readTutorial, [readTutorial, tutorial.progressVersion]);

  useEffect(() => {
    let unsub = () => {};
    initFirebase().then(() => {
      setGuest(describeAccount().isGuest);
      unsub = subscribeAuth(() => setGuest(describeAccount().isGuest));
    });
    return () => unsub();
  }, []);

  // Bouton retour Android : revient d'abord à l'accueil.
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab !== 'home') { setTab('home'); return true; }
      return false;
    });
    return () => sub.remove();
  }, [tab]));

  const refresh = useCallback(async () => {
    const lang = language as WikiLang;
    patch({
      dailyDone: await hasPlayedTodayChallenge(),
      dailyPlayed: (await getDailyProgress(lang).catch(() => null))?.played ?? 0,
      due: await countDueEvents(),
      launches: getLaunchMemory(),
    });
    // Score du jour resté en attente faute de réseau.
    void flushPendingDailyScore();
    try {
      const p = await getProgress();
      patch({ next: nextStage(p), seals: sealsCount(p), stars: totalStars(p), expedition: isExpeditionUnlocked(p) });
    } catch {}
    setXp(await getTotalExperience());
    const scores: Record<string, number> = {};
    for (const g of Object.keys(GAME_ART)) scores[g] = await getBestScore(g);
    setBest(scores);
    setVersion((v) => v + 1);

    if ((await countAvailableEvents(lang)) < TARGET_EVENTS) {
      setDownloading(true);
      ensureEnoughEventsForLang(lang, TARGET_EVENTS)
        .catch(() => {})
        .finally(() => { setDownloading(false); setVersion((v) => v + 1); });
    } else {
      // En ligne : de nouveaux jours de l'année arrivent de Wikipédia (sans effet hors connexion).
      freshenEvents(lang, 4);
    }
  }, [language, patch]);

  useFocusEffect(useCallback(() => {
    refresh().catch(() => {});
    setGuest(describeAccount().isGuest);
    readTutorial();
  }, [refresh, readTutorial]));

  // Jeux d'images : la petite réserve pour jouer hors connexion se complète en silence.
  useEffect(() => {
    if (tab === 'games') ensureImages(language as WikiLang).catch(() => {});
  }, [tab, language]);

  // Tirer vers le bas : synchronise avec le compte (récupère ce qui a été joué ailleurs).
  const [pulling, setPulling] = useState(false);
  const onPull = useCallback(async () => {
    // L'indicateur Android ne se referme que si `refreshing` change : toujours true puis false.
    setPulling(true);
    try {
      if (describeAccount().isGuest) dialog.toast(t('account.pullGuest'));
      else dialog.toast((await syncNow()) ? t('account.syncedToast') : t('account.syncFailedToast'));
      await refresh();
    } finally {
      setPulling(false);
    }
  }, [dialog, t, refresh]);

  // ----- Actions -----
  const openGame = (game: PlayableGame) => navigation.navigate('Lancer', { game });
  const openReview = () => {
    if (data.due === 0) dialog.show({ title: t('home.modeReview'), message: t('learn.reviewEmpty') });
    else navigation.navigate('Jeu', { mode: 'revision' });
  };
  const continueCampaign = () => {
    if (data.next) launch(data.next, { showStory: data.next.index === 1 });
    else navigation.navigate('Campagne');
  };
  const replay = () => {
    const { last, games } = data.launches;
    if (!last) return;
    const game = last as PlayableGame;
    const choice = games[last];
    // En ligne, on repasse par l'écran de lancement (il faut un adversaire).
    if (!choice || choice.who === 'online') openGame(game);
    else startGame(navigation, game, choice).catch(() => openGame(game));
  };

  const level = getLevel(xp);
  const from = getXPForLevel(level);
  const to = getXPForLevel(level + 1);
  const account = describeAccount();
  const onPoster = tab === 'home';

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={onPoster || theme === 'light' ? 'dark-content' : 'light-content'} backgroundColor="transparent" translucent />
      <ScrollView
        key={tab}
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={64}
        keyboardShouldPersistTaps="handled"
        refreshControl={(
          <RefreshControl
            refreshing={pulling}
            onRefresh={onPull}
            colors={['#16130F']}
            tintColor={colors.text}
            progressBackgroundColor="#FFFFFF"
            progressViewOffset={insets.top}
          />
        )}
      >
        {tab === 'home' && (
          <HomeTab
            data={data}
            decor={homeDecor}
            top={insets.top}
            onDaily={() => navigation.navigate('Jeu', { mode: 'quotidien' })}
            onRanking={() => navigation.navigate('Classement', { daily: true })}
            onCampaign={() => navigation.navigate('Campagne')}
            onContinue={continueCampaign}
            onReview={openReview}
            onReplay={replay}
            onTutorial={() => navigation.navigate('Tutoriel')}
            onHideTutorial={() => { patch({ showTutorial: false }); setTutorialBannerHidden(true).catch(() => {}); }}
          />
        )}
        {tab === 'games' && (
          <GamesTab best={best} top={insets.top} onGame={openGame} onJoin={() => navigation.navigate('MultijoueurAccueil')} />
        )}
        {tab === 'collection' && (
          <CollectionTab top={insets.top} version={version} downloading={downloading} onCampaign={() => navigation.navigate('Campagne')} />
        )}
        {tab === 'me' && (
          <MeTab
            top={insets.top}
            look={posterEra(homeDecor)}
            go={(screen) => navigation.navigate(screen)}
            data={{
              level,
              rank: t(getTitleKey(level)),
              levelPct: to > from ? (xp - from) / (to - from) : 1,
              xpLeft: Math.max(0, to - xp),
              cardNumber: `N° ${archivistNumber(account.uid)}`,
              guest,
              email: account.email,
              tutorialDone: data.tutorialDone,
              tutorialTotal: data.tutorialTotal,
            }}
          />
        )}
      </ScrollView>
      <StatusBand color={onPoster ? posterEra(homeDecor).sky : colors.background} />

      <TutorialTarget id="home.tabbar">
        <View
          style={[styles.bar, { backgroundColor: colors.background, borderTopColor: colors.text, paddingBottom: insets.bottom }]}
          accessibilityRole="tablist"
        >
          {TABS.map((tb) => {
            const on = tab === tb.key;
            const ink = on ? colors.background : colors.text;
            const dot = (tb.key === 'me' && guest) || (tb.key === 'home' && data.due > 0 && !on);
            return (
              <TutorialTarget key={tb.key} id={`home.tab.${tb.key}`} style={styles.flex}>
                <TouchableOpacity
                  style={[styles.tab, on && { backgroundColor: colors.text }]}
                  onPress={() => setTab(tb.key)}
                  activeOpacity={0.8}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={t(tb.label)}
                >
                  <View>
                    <Glyph name={tb.icon} size={24} color={ink} />
                    {dot && <View style={[styles.dot, { backgroundColor: colors.danger, borderColor: on ? colors.text : colors.background }]} />}
                  </View>
                  <Text style={[styles.tabTxt, { color: ink }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t(tb.label)}</Text>
                </TouchableOpacity>
              </TutorialTarget>
            );
          })}
        </View>
      </TutorialTarget>
    </View>
  );
}

/** Numéro de carte, stable pour un même joueur (tiré de son identifiant anonyme). */
function archivistNumber(uid: string | null): string {
  let h = 7;
  for (const c of uid ?? '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return String(uid ? h % 100000 : 0).padStart(5, '0');
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },
  bar: { flexDirection: 'row', borderTopWidth: 2 },
  tab: { minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: 7, paddingBottom: 6 },
  tabTxt: { fontSize: 12.5, fontWeight: '700' },
  dot: { position: 'absolute', top: -4, right: -7, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
});
