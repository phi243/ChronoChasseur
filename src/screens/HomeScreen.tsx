import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, StatusBar, ScrollView, BackHandler, useWindowDimensions, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Constants from 'expo-constants';
import { getBestScore } from '../database/sessions';
import {
  countAvailableEvents, countPlayableEvents, ensureEnoughEventsForLang, freshenEvents, hasPlayedTodayChallenge, DAILY_CHALLENGE_SIZE,
} from '../services/wikiEventsService';
import { useTheme } from '../theme/ThemeContext';
import { getTotalExperience, getLevel, getTitleKey, getXPForLevel } from '../services/levelService';
import { countDueEvents } from '../services/repetitionService';
import { getEncyclopediaProgress } from '../services/encyclopediaService';
import { getUnlockedBadges } from '../services/badgeService';
import {
  getProgress, nextStage, sealsCount, totalStars, MAX_CAMPAIGN_STARS, CHAPTERS, isExpeditionUnlocked,
  weeklyExpedition, type StageDef,
} from '../services/campaignService';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { SUPPORTED_LANGUAGES } from '../i18n';
import { useDialog } from '../components/AppDialog';
import OptionSheet, { type SheetOption } from '../components/OptionSheet';
import { useStageLauncher } from '../components/useStageLauncher';
import type { RootStackParamList } from '../navigation/AppNavigator';
import type { WikiLang } from '../services/wikiEventsService';
import { describeAccount } from '../services/accountService';
import { subscribeAuth, initFirebase } from '../services/firebaseClient';
import { MODE_INFO, CUSTOM_GAMES, type ImageMode, type CustomGame } from '../constants/modes';
import PlayChoiceModal from '../components/PlayChoiceModal';
import { launchSolo, launchLocal, launchOnline, onlineDescFor } from '../utils/playLauncher';
import { ensureImages } from '../services/imageService';
import { getLanguagePref } from '../services/settingsService';
import { createRoom, getOrCreatePseudo } from '../services/multiplayerService';
import { useOnlineError } from '../components/useOnlineError';
import { syncNow } from '../services/cloudSyncService';
import { getDailyProgress } from '../services/dailyProgressService';
import { flushPendingDailyScore } from '../services/dailyOnlineService';
import { getEraLabel } from '../constants/game';
import AppIcon, { IconBadge, type IconName } from '../components/AppIcon';
import { TutorialTarget, useTutorial, useTutorialScroller } from '../tutorial/TutorialContext';
import { CHAPTERS as TUTORIAL_CHAPTERS } from '../tutorial/tours';
import { getTutorialDone, isTutorialBannerHidden, setTutorialBannerHidden } from '../services/settingsService';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Accueil'>;
type Tab = 'play' | 'gallery' | 'learn' | 'progress' | 'profile';

/** Nombre d'événements Wikipédia visé par langue avant d'arrêter le téléchargement auto. */
const TARGET_EVENTS = 400;

/** Parties rapides (grille 2 × 2). */
const QUICK_MODES = ['marathon', 'sprint', 'frise', 'avantapres'] as const;
const QUICK_SUB: Record<(typeof QUICK_MODES)[number], string> = {
  marathon: 'home.modeMarathonSub',
  sprint: 'home.modeSprintSub',
  frise: 'modes.frise.desc',
  avantapres: 'modes.avantApres.desc',
};

/**
 * Accueil organisé en quatre onglets :
 *   - Jouer     : défi du jour, campagne, parties rapides, à la carte, avec des amis
 *   - Apprendre : révision, encyclopédie, contenus disponibles
 *   - Progrès   : niveau, statistiques, records, badges, sauvegarde
 *   - Profil    : compte, réglages, thème, à propos
 */
export default function HomeScreen() {
  const { colors, theme, toggleTheme, accent } = useTheme();
  const navigation = useNavigation<Nav>();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const showOnlineError = useOnlineError();
  const { launch } = useStageLauncher();
  const { width } = useWindowDimensions();

  const [tab, setTab] = useState<Tab>('play');
  const [eventCount, setEventCount] = useState(0);
  const [playableCount, setPlayableCount] = useState(0);
  const [bestScores, setBestScores] = useState<Record<string, number>>({});
  const [dailyDone, setDailyDone] = useState(false);
  /** Défi du jour commencé : nombre de cartes déjà jouées (0 = pas commencé). */
  const [dailyPlayed, setDailyPlayed] = useState(0);
  const [xp, setXp] = useState(0);
  const [dueCount, setDueCount] = useState(0);
  const [encyclopedia, setEncyclopedia] = useState<{ seen: number; total: number }>({ seen: 0, total: 0 });
  const [badges, setBadges] = useState({ got: 0, total: 0 });
  const [campaign, setCampaign] = useState<{ next: StageDef | null; seals: number; stars: number; expedition: boolean }>({
    next: null, seals: 0, stars: 0, expedition: false,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [sheet, setSheet] = useState<'custom' | 'customFilter' | 'friends' | 'duo' | null>(null);
  // « À la carte » : jeu choisi (étape 1), puis « tous les événements » → choix solo / à deux / en ligne.
  const [customGame, setCustomGame] = useState<CustomGame | null>(null);
  const [customPlayAll, setCustomPlayAll] = useState(false);
  // Galerie : réserve d'images hors connexion et mode choisi.
  const [imgMode, setImgMode] = useState<ImageMode | null>(null);
  const [isGuest, setIsGuest] = useState(describeAccount().isGuest);
  // Tutoriel : progression (bannière) et visite guidée en cours.
  const tutorial = useTutorial();
  const [tutoDone, setTutoDone] = useState(getTutorialDone().length);
  const [tutoBannerHidden, setTutoBannerHidden] = useState(isTutorialBannerHidden());
  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  useTutorialScroller((dy) => scrollRef.current?.scrollTo({ y: Math.max(0, scrollY.current + dy), animated: true }));
  // L'étape de visite peut demander un onglet précis.
  useEffect(() => { if (tutorial.homeTab) setTab(tutorial.homeTab); }, [tutorial.homeTab]);
  useEffect(() => { setTutoDone(getTutorialDone().length); }, [tutorial.progressVersion]);

  useEffect(() => {
    let unsub = () => {};
    initFirebase().then(() => {
      setIsGuest(describeAccount().isGuest);
      unsub = subscribeAuth(() => setIsGuest(describeAccount().isGuest));
    });
    return () => unsub();
  }, []);

  // Bouton retour Android : revient d'abord à l'onglet Jouer.
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab !== 'play') { setTab('play'); return true; }
      return false;
    });
    return () => sub.remove();
  }, [tab]));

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
    for (const m of [...QUICK_MODES, 'img_epoque', 'img_quiz']) scores[m] = await getBestScore(m);
    setBestScores(scores);
    setDailyDone(await hasPlayedTodayChallenge());
    setDailyPlayed((await getDailyProgress(lang).catch(() => null))?.played ?? 0);
    // Score du jour resté en attente faute de réseau.
    void flushPendingDailyScore();
    setXp(await getTotalExperience());
    setDueCount(await countDueEvents());
    try { setEncyclopedia(await getEncyclopediaProgress(lang)); } catch {}
    try {
      const all = await getUnlockedBadges();
      setBadges({ got: all.filter((b) => b.unlocked).length, total: all.length });
    } catch {}
    try {
      const p = await getProgress();
      setCampaign({ next: nextStage(p), seals: sealsCount(p), stars: totalStars(p), expedition: isExpeditionUnlocked(p) });
    } catch {}

    if (count < TARGET_EVENTS) {
      setLoadingMore(true);
      ensureEnoughEventsForLang(lang, TARGET_EVENTS, (n) => setEventCount(n))
        .catch(() => {})
        .finally(() => {
          setLoadingMore(false);
          countPlayableEvents(lang).then(setPlayableCount).catch(() => {});
        });
    } else {
      // En ligne : de nouveaux jours de l'année arrivent de Wikipédia (sans effet hors connexion).
      freshenEvents(lang, 4);
    }
  }, [language]);

  useFocusEffect(useCallback(() => {
    refresh();
    setIsGuest(describeAccount().isGuest);
    setTutoDone(getTutorialDone().length);
  }, [refresh]));

  // Tirer l'accueil vers le bas : synchronise la progression avec le compte
  // (récupère ce qui a été joué ailleurs, puis sauvegarde ce téléphone).
  const [pulling, setPulling] = useState(false);
  const onPullRefresh = useCallback(async () => {
    // L'indicateur Android ne se referme que si `refreshing` change : on le
    // passe toujours à true puis à false, même en mode invité.
    setPulling(true);
    try {
      if (describeAccount().isGuest) {
        dialog.toast(t('account.pullGuest'));
      } else {
        const ok = await syncNow();
        dialog.toast(ok ? t('account.syncedToast') : t('account.syncFailedToast'));
      }
      await refresh();
    } finally {
      setPulling(false);
    }
  }, [dialog, t, refresh]);

  // Galerie : en ligne, les parties puisent directement dans Wikipédia ; on
  // complète seulement, en silence, la petite réserve pour jouer hors connexion
  // (son contenu se gère dans les Réglages).
  useEffect(() => {
    if (tab !== 'gallery') return;
    ensureImages(language as WikiLang).catch(() => {});
  }, [tab, language]);

  const playImagesOnline = async (mode: ImageMode) => {
    try {
      const pseudo = await getOrCreatePseudo();
      const res = await createRoom(pseudo, getLanguagePref(), mode, {});
      navigation.navigate('MultijoueurLobby', { code: res.code, role: 'host' });
    } catch (err) {
      showOnlineError(err, () => navigation.navigate('ImageJeu', { mode, players: 1 }));
    }
  };

  // ----- Actions -----
  const openMode = (key: string) => {
    if (key === 'frise') { navigation.navigate('Frise'); return; }
    if (key === 'avantapres') { navigation.navigate('AvantApres'); return; }
    navigation.navigate('Jeu', { mode: key });
  };

  const openDaily = () => {
    if (dailyDone) {
      dialog.show({ icon: 'calendar', title: t('modes.daily.name'), message: t('home.dailyComeBack') });
      return;
    }
    navigation.navigate('Jeu', { mode: 'quotidien' });
  };

  const openReview = () => {
    if (dueCount === 0) {
      dialog.show({ icon: 'refresh-circle', title: t('home.modeReview'), message: t('learn.reviewEmpty') });
      return;
    }
    navigation.navigate('Jeu', { mode: 'revision' });
  };

  const continueCampaign = () => {
    if (campaign.next) launch(campaign.next, { showStory: campaign.next.index === 1 });
    else navigation.navigate('Campagne');
  };

  // Étape 1 : le jeu.
  const GAME_DESC: Record<CustomGame, string> = {
    marathon: 'modes.marathon.desc',
    sprint: 'modes.sprint.desc',
    expert: 'modes.expert.desc',
    avantapres: 'modes.avantApres.desc',
    frise: 'modes.frise.desc',
    libre: 'modes.free.desc',
  };
  const customOptions: SheetOption[] = CUSTOM_GAMES.map((g) => ({
    key: g,
    icon: MODE_INFO[g].icon,
    color: MODE_INFO[g].color,
    title: t(MODE_INFO[g].labelKey),
    desc: t(GAME_DESC[g]),
    step: true,
    onPress: () => { setCustomGame(g); setSheet('customFilter'); },
  }));
  // Étape 2 : les événements (tous, un thème, un siècle ou un pays).
  const customFilterOptions: SheetOption[] = customGame ? [
    { key: 'all', icon: 'globe-outline', color: MODE_INFO[customGame].color, title: t('custom.allEvents'), desc: t('custom.allEventsDesc'), onPress: () => setCustomPlayAll(true) },
    { key: 'thematique', icon: MODE_INFO.thematique.icon, color: MODE_INFO.thematique.color, title: t('home.modeTheme'), desc: t('home.modeThemeSub'), onPress: () => navigation.navigate('ModeSelect', { type: 'thematique', game: customGame }) },
    { key: 'siecle', icon: MODE_INFO.siecle.icon, color: MODE_INFO.siecle.color, title: t('modes.centuryTargeted.name'), desc: t('modes.centuryTargeted.desc'), onPress: () => navigation.navigate('ModeSelect', { type: 'siecle', game: customGame }) },
    { key: 'pays', icon: MODE_INFO.pays.icon, color: MODE_INFO.pays.color, title: t('modes.countryTargeted.name'), desc: t('modes.countryTargeted.desc'), onPress: () => navigation.navigate('ModeSelect', { type: 'pays', game: customGame }) },
  ] : [];

  const closeCustomPlay = () => setCustomPlayAll(false);
  const playCustomOnline = async () => {
    if (!customGame) return;
    try {
      await launchOnline(navigation, customGame);
      setCustomPlayAll(false);
    } catch (err) {
      setCustomPlayAll(false);
      showOnlineError(err, () => launchSolo(navigation, customGame));
    }
  };
  const friendsOptions: SheetOption[] = [
    { key: 'duel', icon: 'phone-portrait-outline', color: MODE_INFO.duel.color, title: t('play.friendsLocal'), desc: t('modes.duel.desc'), step: true, onPress: () => setSheet('duo') },
    { key: 'online', icon: 'globe-outline', color: '#A95121', title: t('play.friendsOnline'), desc: t('home.multiplayerSub'), onPress: () => navigation.navigate('MultijoueurAccueil') },
  ];

  // Duel sur ce téléphone : choix du mode.
  const duoOptions: SheetOption[] = [
    { key: 'classic', icon: 'locate-outline', color: MODE_INFO.duel.color, title: t('duo.classic'), desc: t('duo.classicDesc'), onPress: () => navigation.navigate('Duel') },
    { key: 'expert', icon: MODE_INFO.expert.icon, color: MODE_INFO.expert.color, title: t('modes.expert.name'), desc: t('duo.expertDesc'), onPress: () => navigation.navigate('Duel', { expert: true }) },
    { key: 'avantapres', icon: MODE_INFO.avantapres.icon, color: MODE_INFO.avantapres.color, title: t('modes.avantApres.name'), desc: t('duo.avantApresDesc'), onPress: () => navigation.navigate('DuoLocal', { mode: 'avantapres' }) },
    { key: 'frise', icon: MODE_INFO.frise.icon, color: MODE_INFO.frise.color, title: t('modes.frise.name'), desc: t('duo.friseDesc'), onPress: () => navigation.navigate('DuoLocal', { mode: 'frise' }) },
  ];

  const dayLabel = new Date().toLocaleDateString(language, { day: 'numeric', month: 'long' });
  const downloading = loadingMore && eventCount < TARGET_EVENTS;
  const gridCols = width >= 600 ? 4 : 2;

  // ----- Petits blocs réutilisés -----
  const RowCard = ({ icon, color, title, sub, onPress, badge, children }: {
    icon: IconName; color: string; title: string; sub?: string; onPress: () => void; badge?: string; children?: React.ReactNode;
  }) => (
    <TouchableOpacity
      style={[styles.rowCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
    >
      <IconBadge name={icon} color={color} size={44} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
        {sub ? <Text style={[styles.rowSub, { color: colors.textDim }]}>{sub}</Text> : null}
        {children}
      </View>
      {badge ? (
        <View style={[styles.countPill, { backgroundColor: color }]}>
          <Text style={styles.countPillTxt}>{badge}</Text>
        </View>
      ) : null}
      <AppIcon name="chevron-forward" size={18} color={colors.textDim} />
    </TouchableOpacity>
  );

  const Section = ({ label }: { label: string }) => (
    <Text style={[styles.sectionLabel, { color: colors.textDim }]}>{label.toUpperCase()}</Text>
  );

  const ProgressBar = ({ pct, color }: { pct: number; color: string }) => (
    <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
      <View style={[styles.progressFill, { backgroundColor: color, width: `${Math.round(Math.min(1, Math.max(0, pct)) * 100)}%` }]} />
    </View>
  );

  // ----- Onglets -----
  const renderPlay = () => {
    const campaignColor = MODE_INFO.campagne.color;
    const nextCh = campaign.next ? CHAPTERS.find((c) => c.key === campaign.next!.chapter) : null;
    return (
      <>
        <View style={styles.brand}>
          <Text style={[styles.appTitle, { color: colors.text }]}>{t('app.name')}</Text>
          <Text style={[styles.appSub, { color: colors.textDim }]}>{t('app.tagline')}</Text>
        </View>

        {/* Tutoriel : progression, tant qu'il n'est pas terminé */}
        {tutoDone < TUTORIAL_CHAPTERS.length && !tutoBannerHidden && (
          <View style={[styles.tutoBanner, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
            <TouchableOpacity style={styles.tutoMain} onPress={() => navigation.navigate('Tutoriel')} activeOpacity={0.8} accessibilityRole="button">
              <IconBadge name="school-outline" color={colors.primary} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: colors.text, fontSize: 14 }]}>
                  {t('tutorial.bannerTitle', { n: tutoDone, total: TUTORIAL_CHAPTERS.length })}
                </Text>
                <Text style={[styles.rowSub, { color: colors.textDim }]}>
                  {tutoDone === 0 ? t('tutorial.bannerStart') : t('tutorial.bannerResume')}
                </Text>
                <View style={{ marginTop: 6 }}><ProgressBar pct={tutoDone / TUTORIAL_CHAPTERS.length} color={colors.primary} /></View>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => { setTutoBannerHidden(true); setTutorialBannerHidden(true).catch(() => {}); }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('tutorial.bannerHide')}
            >
              <AppIcon name="close" size={18} color={colors.textDim} />
            </TouchableOpacity>
          </View>
        )}

        {/* Défi du jour */}
        <TutorialTarget id="home.daily">
        <TouchableOpacity
          style={[styles.daily, { backgroundColor: dailyDone ? colors.surface : MODE_INFO.quotidien.color, borderColor: dailyDone ? colors.border : MODE_INFO.quotidien.color }]}
          onPress={openDaily}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          {/* Pastille claire : icône blanche sur fond violet (défi à jouer), violette sinon. */}
          <IconBadge name={dailyDone ? 'checkmark-done' : 'calendar'} color={dailyDone ? MODE_INFO.quotidien.color : '#ffffff'} size={46} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.dailyOver, { color: dailyDone ? colors.textDim : 'rgba(255,255,255,0.85)' }]}>
              {t('modes.daily.name').toUpperCase()} · {dayLabel}
            </Text>
            <Text style={[styles.dailyTitle, { color: dailyDone ? colors.text : '#fff' }]}>
              {dailyDone ? t('play.dailyDone') : dailyPlayed > 0 ? t('play.dailyResume') : t('play.dailyCta')}
            </Text>
            <Text style={[styles.dailySub, { color: dailyDone ? colors.textDim : 'rgba(255,255,255,0.9)' }]}>
              {dailyDone
                ? t('home.dailyAlreadyPlayed')
                : dailyPlayed > 0
                  ? t('play.dailyResumeSub', { n: Math.min(dailyPlayed + 1, DAILY_CHALLENGE_SIZE), total: DAILY_CHALLENGE_SIZE })
                  : t('home.modeDailySub')}
            </Text>
          </View>
          {!dailyDone && <AppIcon name="arrow-forward" size={22} color="#fff" />}
        </TouchableOpacity>
        </TutorialTarget>

        {/* Campagne */}
        <TutorialTarget id="home.campaign">
        <View style={[styles.campaign, { backgroundColor: colors.surface, borderColor: campaignColor }]}>
          <TouchableOpacity style={styles.campaignHead} onPress={() => navigation.navigate('Campagne')} activeOpacity={0.8} accessibilityRole="button">
            <IconBadge name="map" color={campaignColor} size={46} filled />
            <View style={{ flex: 1 }}>
              <Text style={[styles.campaignTitle, { color: colors.text }]}>{t('campaign.title')}</Text>
              <Text style={[styles.rowSub, { color: colors.textDim }]}>
                {t('campaign.sealsProgress', { n: campaign.seals, total: CHAPTERS.length })} · {t('campaign.starsProgress', { n: campaign.stars, total: MAX_CAMPAIGN_STARS })}
              </Text>
            </View>
            <AppIcon name="chevron-forward" size={18} color={colors.textDim} />
          </TouchableOpacity>
          <View style={styles.sealsMini}>
            {CHAPTERS.map((c, i) => (
              <View key={c.key} style={[styles.sealDot, { backgroundColor: i < campaign.seals ? c.color : colors.border }]} />
            ))}
          </View>
          <TouchableOpacity style={[styles.campaignBtn, { backgroundColor: campaignColor }]} onPress={continueCampaign} activeOpacity={0.85} accessibilityRole="button">
            <Text style={styles.campaignBtnTxt} numberOfLines={1}>
              {campaign.next
                ? (campaign.stars === 0 ? t('campaign.begin') : t('campaign.continueAt', { era: getEraLabel(campaign.next.chapter), stage: t(`campaign.kinds.${campaign.next.kind}.name`) }))
                : t('campaign.openMap')}
            </Text>
            <AppIcon name="arrow-forward" size={18} color="#fff" />
          </TouchableOpacity>
          {campaign.expedition && (
            <Text style={[styles.expHint, { color: nextCh ? accent(nextCh.color) : colors.textDim }]}>
              {t('campaign.expeditionHint', { era: getEraLabel(weeklyExpedition().chapter.key) })}
            </Text>
          )}
        </View>
        </TutorialTarget>

        {/* Parties rapides */}
        <Section label={t('play.quick')} />
        <TutorialTarget id="home.quick">
        <View style={styles.grid}>
          {QUICK_MODES.map((k) => {
            const info = MODE_INFO[k];
            return (
              <TouchableOpacity
                key={k}
                style={[styles.quickCard, { width: gridCols === 4 ? '23.5%' : '48.5%', backgroundColor: colors.surface, borderColor: colors.border, borderTopColor: info.color }]}
                onPress={() => openMode(k)}
                activeOpacity={0.75}
                accessibilityRole="button"
              >
                <AppIcon name={info.icon} size={22} color={accent(info.color)} />
                <Text style={[styles.quickTitle, { color: colors.text }]} numberOfLines={1}>{t(info.labelKey)}</Text>
                <Text style={[styles.quickSub, { color: colors.textDim }]} numberOfLines={3}>{t(QUICK_SUB[k])}</Text>
                {bestScores[k] > 0 && (
                  <Text style={[styles.best, { color: accent(info.color) }]}>{t('home.bestScore', { n: bestScores[k].toLocaleString() })}</Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
        </TutorialTarget>

        <Section label={t('play.more')} />
        <TutorialTarget id="home.custom">
          <RowCard icon="options-outline" color={MODE_INFO.thematique.color} title={t('play.custom')} sub={t('play.customSub')} onPress={() => setSheet('custom')} />
        </TutorialTarget>
        <TutorialTarget id="home.friends">
          <RowCard icon="people-outline" color={MODE_INFO.duel.color} title={t('play.friends')} sub={t('play.friendsSub')} onPress={() => setSheet('friends')} />
        </TutorialTarget>
      </>
    );
  };

  const renderGallery = () => {
    const modes: { key: ImageMode; sub: string }[] = [
      { key: 'img_epoque', sub: t('gallery.epochDesc') },
      { key: 'img_quiz', sub: t('gallery.quizDesc') },
    ];
    return (
      <>
        <Text style={[styles.tabTitle, { color: colors.text }]}>{t('tabs.gallery')}</Text>
        <Text style={[styles.tabIntro, { color: colors.textDim }]}>{t('gallery.intro')}</Text>

        {/* Les deux jeux */}
        {modes.map((m) => {
          const info = MODE_INFO[m.key];
          return (
            <TutorialTarget key={m.key} id={`gallery.${m.key}`}>
            <TouchableOpacity
              style={[styles.galleryCard, { backgroundColor: colors.surface, borderColor: colors.border, borderLeftColor: info.color }]}
              onPress={() => setImgMode(m.key)}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <IconBadge name={info.icon} color={info.color} size={48} filled />
              <View style={{ flex: 1 }}>
                <Text style={[styles.campaignTitle, { color: colors.text, fontSize: 17 }]}>{t(info.labelKey)}</Text>
                <Text style={[styles.rowSub, { color: colors.textDim }]}>{m.sub}</Text>
                {bestScores[m.key] > 0 && (
                  <Text style={[styles.best, { color: accent(info.color), marginTop: 4 }]}>{t('home.bestScore', { n: bestScores[m.key].toLocaleString() })}</Text>
                )}
              </View>
              <AppIcon name="chevron-forward" size={18} color={colors.textDim} />
            </TouchableOpacity>
            </TutorialTarget>
          );
        })}
      </>
    );
  };

  const galleryOptions: SheetOption[] = imgMode ? [
    { key: 'solo', icon: 'person-outline', color: MODE_INFO[imgMode].color, title: t('gallery.playSolo'), desc: t('gallery.playSoloDesc'), onPress: () => navigation.navigate('ImageJeu', { mode: imgMode, players: 1 }) },
    { key: 'duo', icon: 'phone-portrait-outline', color: MODE_INFO.duel.color, title: t('play.friendsLocal'), desc: t('gallery.playDuoDesc'), onPress: () => navigation.navigate('ImageJeu', { mode: imgMode, players: 2 }) },
    { key: 'online', icon: 'globe-outline', color: '#A95121', title: t('play.friendsOnline'), desc: t('gallery.playOnlineDesc'), onPress: () => { playImagesOnline(imgMode); } },
  ] : [];

  const renderLearn = () => (
    <>
      <Text style={[styles.tabTitle, { color: colors.text }]}>{t('tabs.learn')}</Text>
      <Text style={[styles.tabIntro, { color: colors.textDim }]}>{t('learn.intro')}</Text>
      <TutorialTarget id="learn.review">
      <RowCard
        icon={MODE_INFO.revision.icon}
        color={MODE_INFO.revision.color}
        title={t('home.modeReview')}
        sub={dueCount > 0 ? t('learn.reviewDue', { n: dueCount }) : t('learn.reviewNone')}
        badge={dueCount > 0 ? (dueCount > 99 ? '99+' : String(dueCount)) : undefined}
        onPress={openReview}
      />
      </TutorialTarget>
      <TutorialTarget id="learn.encyclopedia">
      <RowCard
        icon="library-outline"
        color={colors.primary}
        title={t('encyclopedia.title')}
        sub={encyclopedia.total > 0
          ? t('home.encyclopediaProgress', { seen: encyclopedia.seen.toLocaleString(), total: encyclopedia.total.toLocaleString() })
          : t('encyclopedia.subtitle')}
        onPress={() => navigation.navigate('Encyclopedie')}
      >
        {encyclopedia.total > 0 && <View style={{ marginTop: 8 }}><ProgressBar pct={encyclopedia.seen / encyclopedia.total} color={colors.primary} /></View>}
      </RowCard>
      </TutorialTarget>
      <TutorialTarget id="learn.tutorial">
        <RowCard
          icon="school-outline"
          color={colors.primary}
          title={t('learn.tutorial')}
          sub={t('tutorial.progressSub', { n: tutoDone, total: TUTORIAL_CHAPTERS.length })}
          onPress={() => navigation.navigate('Tutoriel')}
        >
          <View style={{ marginTop: 8 }}><ProgressBar pct={tutoDone / TUTORIAL_CHAPTERS.length} color={colors.primary} /></View>
        </RowCard>
      </TutorialTarget>
      <View style={[styles.infoPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <AppIcon name={downloading ? 'cloud-download-outline' : 'albums-outline'} size={16} color={colors.textDim} />
        <Text style={[styles.infoTxt, { color: colors.textDim }]}>
          {t('home.eventsAvailable', { n: playableCount.toLocaleString() })}
          {downloading ? ` — ${t('home.loadingForLang', { lang: langLabel })}` : ''}
        </Text>
      </View>
    </>
  );

  const renderProgress = () => (
    <>
      <Text style={[styles.tabTitle, { color: colors.text }]}>{t('tabs.progress')}</Text>
      <TutorialTarget id="progress.level">
      <View style={[styles.levelCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.levelText, { color: colors.primary }]}>
          {t('home.levelTitle', { level, title: t(getTitleKey(level)) })}
        </Text>
        <ProgressBar pct={levelPct} color={colors.primary} />
        <Text style={[styles.levelXp, { color: colors.textDim }]}>
          {t('home.xpToNext', { n: Math.max(0, levelEnd - xp), level: level + 1 })}
        </Text>
      </View>
      </TutorialTarget>

      {isGuest && (
        <TouchableOpacity
          style={[styles.saveBanner, { backgroundColor: colors.surface, borderColor: colors.primary }]}
          onPress={() => navigation.navigate('Compte')}
          activeOpacity={0.8}
          accessibilityRole="button"
        >
          <IconBadge name="cloud-upload-outline" color={colors.primary} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.text, fontSize: 14 }]}>{t('account.bannerTitle')}</Text>
            <Text style={[styles.rowSub, { color: colors.textDim }]}>{t('account.bannerSub')}</Text>
          </View>
          <AppIcon name="chevron-forward" size={18} color={colors.primary} />
        </TouchableOpacity>
      )}

      <TutorialTarget id="progress.list" style={{ gap: 10 }}>
      <RowCard icon="stats-chart-outline" color={colors.primary} title={t('home.myStats')} sub={t('progress.statsSub')} onPress={() => navigation.navigate('Stats')} />
      <RowCard icon="trophy-outline" color="#C9A227" title={t('leaderboard.title')} sub={t('leaderboard.subtitle')} onPress={() => navigation.navigate('Classement')} />
      <RowCard icon="ribbon-outline" color="#B8860B" title={t('home.myBadges')} sub={t('progress.badgesSub', { n: badges.got, total: badges.total })} onPress={() => navigation.navigate('Badges')}>
        {badges.total > 0 && <View style={{ marginTop: 8 }}><ProgressBar pct={badges.got / badges.total} color="#C9A227" /></View>}
      </RowCard>
      <RowCard icon="map-outline" color={MODE_INFO.campagne.color} title={t('campaign.title')} sub={t('campaign.starsProgress', { n: campaign.stars, total: MAX_CAMPAIGN_STARS })} onPress={() => navigation.navigate('Campagne')}>
        <View style={{ marginTop: 8 }}><ProgressBar pct={campaign.stars / MAX_CAMPAIGN_STARS} color={MODE_INFO.campagne.color} /></View>
      </RowCard>
      </TutorialTarget>
    </>
  );

  const renderProfile = () => {
    const acc = describeAccount();
    const version = Constants?.expoConfig?.version ?? '';
    return (
      <>
        <Text style={[styles.tabTitle, { color: colors.text }]}>{t('tabs.profile')}</Text>
        <TutorialTarget id="profile.account">
        <TouchableOpacity
          style={[styles.accountCard, { backgroundColor: colors.surface, borderColor: isGuest ? colors.border : colors.primary }]}
          onPress={() => navigation.navigate('Compte')}
          activeOpacity={0.8}
          accessibilityRole="button"
        >
          <IconBadge name={isGuest ? 'person-circle-outline' : 'cloud-done-outline'} color={colors.primary} size={52} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>{isGuest ? t('account.guestTitle') : t('account.linkedTitle')}</Text>
            <Text style={[styles.rowSub, { color: isGuest ? colors.textDim : colors.primary }]} numberOfLines={isGuest ? 2 : 1}>
              {isGuest ? t('profile.guestSub') : acc.email ?? ''}
            </Text>
          </View>
          <AppIcon name="chevron-forward" size={18} color={colors.textDim} />
        </TouchableOpacity>
        </TutorialTarget>
        <TutorialTarget id="profile.settings">
        <RowCard icon="settings-outline" color={colors.primary} title={t('settings.title')} sub={t('profile.settingsSub', { lang: langLabel })} onPress={() => navigation.navigate('Reglages')} />
        </TutorialTarget>
        <RowCard
          icon={theme === 'dark' ? 'sunny-outline' : 'moon-outline'}
          color={colors.primary}
          title={theme === 'dark' ? t('profile.lightTheme') : t('profile.darkTheme')}
          sub={t('profile.themeSub')}
          onPress={toggleTheme}
        />
        <Text style={[styles.version, { color: colors.textDim }]}>{t('app.name')} · {t('settings.versionLabel', { v: version })}</Text>
      </>
    );
  };

  const TABS: { key: Tab; icon: IconName; iconActive: IconName; label: string; dot?: boolean; badge?: number }[] = [
    { key: 'play', icon: 'game-controller-outline', iconActive: 'game-controller', label: t('tabs.play') },
    { key: 'gallery', icon: 'images-outline', iconActive: 'images', label: t('tabs.gallery') },
    { key: 'learn', icon: 'library-outline', iconActive: 'library', label: t('tabs.learn'), badge: dueCount },
    { key: 'progress', icon: 'trending-up-outline', iconActive: 'trending-up', label: t('tabs.progress') },
    { key: 'profile', icon: 'person-circle-outline', iconActive: 'person-circle', label: t('tabs.profile'), dot: isGuest },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        key={tab}
        onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={64}
        refreshControl={(
          <RefreshControl
            refreshing={pulling}
            onRefresh={onPullRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
            progressBackgroundColor={colors.surface}
          />
        )}
      >
        {tab === 'play' && renderPlay()}
        {tab === 'gallery' && renderGallery()}
        {tab === 'learn' && renderLearn()}
        {tab === 'progress' && renderProgress()}
        {tab === 'profile' && renderProfile()}
      </ScrollView>

      {/* Barre d'onglets */}
      <TutorialTarget id="home.tabbar">
      <View style={[styles.tabBar, { backgroundColor: colors.surface, borderTopColor: colors.border }]} accessibilityRole="tablist">
        {TABS.map((tb) => {
          const active = tab === tb.key;
          return (
            <TutorialTarget key={tb.key} id={`home.tab.${tb.key}`} style={styles.tabSlot}>
            <TouchableOpacity
              style={styles.tabItem}
              onPress={() => setTab(tb.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tb.label}
            >
              <View>
                <AppIcon name={active ? tb.iconActive : tb.icon} size={24} color={active ? colors.primary : colors.textDim} />
                {tb.dot && <View style={[styles.tabDot, { backgroundColor: '#C64E25', borderColor: colors.surface }]} />}
                {!!tb.badge && tb.badge > 0 && (
                  <View style={[styles.tabBadge, { backgroundColor: MODE_INFO.revision.color, borderColor: colors.surface }]}>
                    <Text style={styles.tabBadgeTxt}>{tb.badge > 99 ? '99+' : tb.badge}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.tabLabel, { color: active ? colors.primary : colors.textDim, fontWeight: active ? '800' : '600' }]} numberOfLines={1}>
                {tb.label}
              </Text>
            </TouchableOpacity>
            </TutorialTarget>
          );
        })}
      </View>
      </TutorialTarget>

      {/* À la carte : une seule fenêtre, deux étapes (le jeu, puis les événements). */}
      <OptionSheet
        visible={sheet === 'custom' || (sheet === 'customFilter' && !!customGame)}
        title={sheet === 'customFilter' && customGame ? t(MODE_INFO[customGame].labelKey) : t('play.custom')}
        subtitle={sheet === 'customFilter' ? t('custom.chooseFilter') : t('duo.chooseMode')}
        options={sheet === 'customFilter' ? customFilterOptions : customOptions}
        onClose={() => setSheet(null)}
        onBack={sheet === 'customFilter' ? () => setSheet('custom') : undefined}
      />
      <PlayChoiceModal
        visible={customPlayAll && !!customGame}
        title={customGame ? `${t(MODE_INFO[customGame].labelKey)} · ${t('custom.allEvents')}` : ''}
        color={customGame ? MODE_INFO[customGame].color : colors.primary}
        onClose={closeCustomPlay}
        onSolo={() => { closeCustomPlay(); if (customGame) launchSolo(navigation, customGame); }}
        onLocal={() => { closeCustomPlay(); if (customGame) launchLocal(navigation, customGame); }}
        onOnline={playCustomOnline}
        onlineDesc={customGame ? onlineDescFor(customGame, t) : undefined}
      />
      <OptionSheet
        visible={!!imgMode}
        title={imgMode ? t(MODE_INFO[imgMode].labelKey) : ''}
        subtitle={t('gallery.howToPlay')}
        options={galleryOptions}
        onClose={() => setImgMode(null)}
      />
      {/* Avec des amis : une seule fenêtre, deux étapes (où jouer, puis le jeu sur ce téléphone). */}
      <OptionSheet
        visible={sheet === 'friends' || sheet === 'duo'}
        title={sheet === 'duo' ? t('play.friendsLocal') : t('play.friends')}
        subtitle={sheet === 'duo' ? t('duo.chooseMode') : t('play.friendsSub')}
        options={sheet === 'duo' ? duoOptions : friendsOptions}
        onClose={() => setSheet(null)}
        onBack={sheet === 'duo' ? () => setSheet('friends') : undefined}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingBottom: 24, paddingTop: 8, gap: 10, width: '100%', maxWidth: 720, alignSelf: 'center' },
  brand: { alignItems: 'center', marginTop: 4, marginBottom: 2 },
  appTitle: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  appSub: { fontSize: 13, marginTop: 2, textAlign: 'center' },
  tabTitle: { fontSize: 26, fontWeight: '800', marginTop: 6 },
  tabIntro: { fontSize: 13, lineHeight: 19, marginBottom: 2 },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, marginTop: 10 },

  daily: { borderRadius: 18, borderWidth: 1.5, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  dailyOver: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  dailyTitle: { fontSize: 18, fontWeight: '800', marginTop: 2 },
  dailySub: { fontSize: 12, marginTop: 2 },

  campaign: { borderRadius: 18, borderWidth: 1.5, padding: 14, gap: 12 },
  campaignHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  campaignTitle: { fontSize: 18, fontWeight: '800' },
  sealsMini: { flexDirection: 'row', gap: 6 },
  sealDot: { flex: 1, height: 6, borderRadius: 3 },
  campaignBtn: { borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  campaignBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '800', flexShrink: 1 },
  expHint: { fontSize: 12, fontWeight: '700', textAlign: 'center' },

  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  quickCard: { borderRadius: 14, borderWidth: 1, borderTopWidth: 4, padding: 12, gap: 4, minHeight: 124 },
  quickTitle: { fontSize: 15, fontWeight: '800', marginTop: 2 },
  quickSub: { fontSize: 12, lineHeight: 16 },
  best: { fontSize: 11, fontWeight: '700', marginTop: 'auto' },
  galleryCard: { borderRadius: 16, borderWidth: 1, borderLeftWidth: 5, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },

  rowCard: { borderRadius: 14, borderWidth: 1, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  rowSub: { fontSize: 12, marginTop: 2, lineHeight: 16 },
  countPill: { minWidth: 24, height: 24, borderRadius: 12, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
  countPillTxt: { color: '#fff', fontSize: 12, fontWeight: '800' },
  infoPill: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, alignSelf: 'center', marginTop: 6 },
  infoTxt: { fontSize: 12, fontWeight: '500', flexShrink: 1 },

  levelCard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 8 },
  levelText: { fontSize: 15, fontWeight: '800' },
  levelXp: { fontSize: 12 },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  saveBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: 1, padding: 12 },
  accountCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1.5, padding: 14 },
  version: { fontSize: 12, textAlign: 'center', marginTop: 12 },

  tabBar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 6, paddingBottom: 4 },
  tabSlot: { flex: 1 },
  // Pas de flex ici : l'onglet est dans un emplacement (tabSlot) qui partage la largeur.
  tabItem: { alignItems: 'center', gap: 2, paddingVertical: 4 },
  tutoBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1.5, padding: 12 },
  tutoMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  tabLabel: { fontSize: 11 },
  tabDot: { position: 'absolute', top: -1, right: -3, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  tabBadge: { position: 'absolute', top: -6, right: -14, minWidth: 18, height: 18, borderRadius: 9, borderWidth: 2, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 3 },
  tabBadgeTxt: { color: '#fff', fontSize: 9, fontWeight: '800' },
});
