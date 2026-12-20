import React, { useRef, useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, ActivityIndicator, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Slider from '@react-native-community/slider';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList, GameFilters } from '../navigation/AppNavigator';
import Timeline, { TimelineHandle } from '../components/Timeline';
import DraggableEventCard from '../components/DraggableEventCard';
import ScorePopup from '../components/ScorePopup';
import EventDetailModal from '../components/EventDetailModal';
import PauseModal from '../components/PauseModal';
import ConfettiOverlay from '../components/ConfettiOverlay';
import DateInputModal from '../components/DateInputModal';
import { saveSession, getBestScore } from '../database/sessions';
import {
  getRandomEvent, getRandomEventForCountry, recordEventHistory, EventData,
} from '../utils/events';
import {
  calculateScore, applyStreakMultiplier, applyHintPenalty, applySpeedBonus,
  getScoreColor, getScoreLabel, getStreakMultiplier, HintType,
  STREAK_MAX_ECART, STREAK_BONUS_1, ERROR_ECART, MARATHON_LIVES, EXPERT_MULTIPLIER, effectiveEcart,
} from '../utils/scoring';
import {
  fetchTodayChallenge, markTodayChallengeCompleted, hasPlayedTodayChallenge, loadMoreEventsForCountry,
} from '../services/wikiEventsService';
import { getDailyProgress, saveDailyProgress, clearDailyProgress } from '../services/dailyProgressService';
import { localDateString } from '../utils/date';
import type { WikiLang } from '../services/wikiEventsService';
import { useTheme } from '../theme/ThemeContext';
import { START_YEAR, END_YEAR, formatYear } from '../constants/game';
import { addExperience } from '../services/levelService';
import { checkAndUnlockBadges } from '../services/badgeService';
import { scheduleCloudBackup } from '../services/cloudSyncService';
import { updateSrsAfterPlay } from '../services/repetitionService';
import { isHapticsEnabled, areAnimationsReduced } from '../services/settingsService';
import { rescheduleDailyReminder } from '../services/notificationService';
import { submitDailyScore } from '../services/dailyOnlineService';
import { play as playSound } from '../services/soundService';
import { getCountryLabelTranslated } from '../utils/country';
import { useT, useLanguage } from '../i18n/LanguageContext';

import AppIcon, { IconBadge } from '../components/AppIcon';
import { getStage, starsForPlacement, placementLimits, CHAPTERS } from '../services/campaignService';
import { finishStage } from '../utils/modeRuntime';
import { getEraLabel } from '../constants/game';
import { LEGACY_FILTER_MODES, sessionModeKey, withFilterLabel } from '../utils/gameFilters';
import { TutorialTarget, useTutorial, usePracticeTour } from '../tutorial/TutorialContext';
import { PRACTICE_ROUNDS } from '../tutorial/tours';
type Props = NativeStackScreenProps<RootStackParamList, 'Jeu'>;

interface ModeCfg {
  /** Nombre d'événements de la partie (Infinity = jusqu'à ce que le joueur arrête). */
  maxEvents: number;
  timerSec: number | null;
  /** Nombre d'erreurs autorisées (null = illimité). */
  lives: number | null;
  labelKey: string;
  color: string;
  noHint?: boolean;
  noCategory?: boolean;
  scoreMultiplier?: number;
}

const MODE_CONFIG: Record<string, ModeCfg> = {
  marathon:   { maxEvents: Infinity, timerSec: null, lives: MARATHON_LIVES, labelKey: 'modes.marathon.name',        color: '#188462' },
  sprint:     { maxEvents: Infinity, timerSec: 90,   lives: null, labelKey: 'modes.sprint.name',          color: '#C64E25' },
  quotidien:  { maxEvents: 7,        timerSec: null, lives: null, labelKey: 'modes.daily.name',           color: '#655DBF' },
  expert:     { maxEvents: Infinity, timerSec: null, lives: MARATHON_LIVES, labelKey: 'modes.expert.name', color: '#B7461F', noHint: true, noCategory: true, scoreMultiplier: EXPERT_MULTIPLIER },
  // Entraînement libre : sans vies ni chrono (anciens modes « Thématique », « Siècle ciblé », « Pays ciblé »).
  libre:      { maxEvents: Infinity, timerSec: null, lives: null, labelKey: 'modes.free.name',             color: '#137863' },
  revision:   { maxEvents: 20,       timerSec: null, lives: null, labelKey: 'home.modeReview',            color: '#1E6CB9' },
  // Étapes « Reconnaissance » / « Le Gardien » de la campagne (réglées par l'étape).
  campagne:   { maxEvents: 5,        timerSec: null, lives: null, labelKey: 'modes.campaign.name',        color: '#376DA2' },
};

function formatTime(sec: number) { return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }

function triggerHaptic(ecart: number) {
  if (!isHapticsEnabled()) return;
  try {
    if (ecart === 0) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else if (ecart <= 5)  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    else if (ecart <= 40) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {}
}
function lightHaptic() {
  if (!isHapticsEnabled()) return;
  try { Haptics.selectionAsync(); } catch {}
}
function playRevealSound(ecart: number) {
  if (ecart === 0) playSound('success');
  else if (ecart > ERROR_ECART) playSound('error');
  else playSound('click');
}

type EmptyReason = 'country' | 'generic' | 'review' | 'daily' | 'dailyDone';

export default function GameScreen({ route, navigation }: Props) {
  const { colors, theme, accent } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const lang = language as WikiLang;

  const rawMode = route.params?.mode ?? 'marathon';
  // Anciens modes filtrés (salons, liens) : c'est désormais l'Entraînement libre.
  const modeKey = LEGACY_FILTER_MODES.includes(rawMode) ? 'libre' : rawMode;
  // Étape de campagne : l'époque, le nombre de cartes et la difficulté viennent de l'étape.
  const stage = modeKey === 'campagne' && route.params?.stageId ? getStage(route.params.stageId) : null;
  const filters: GameFilters = {
    category: route.params?.category,
    yearMin: stage ? stage.yearMin : route.params?.yearMin,
    yearMax: stage ? stage.yearMax : route.params?.yearMax,
    countryKey: route.params?.countryKey,
  };
  // Entraînement du tutoriel : quelques cartes, sans vies, chrono ni record.
  const practice = !!route.params?.practice && !stage;
  const tutorial = useTutorial();
  usePracticeTour('practice.classic', practice);
  const baseConfig = practice
    ? { ...MODE_CONFIG.libre, maxEvents: PRACTICE_ROUNDS.classic, labelKey: 'tutorial.practiceLabel' }
    : MODE_CONFIG[modeKey] ?? MODE_CONFIG.marathon;
  // Records : une partie filtrée est enregistrée à part (« marathon:siecle »).
  const sessionKey = stage ? modeKey : sessionModeKey(modeKey, filters);
  const config: ModeCfg = stage
    ? {
        ...baseConfig,
        maxEvents: stage.count,
        color: CHAPTERS.find((c) => c.key === stage.chapter)?.color ?? baseConfig.color,
        noHint: stage.kind === 'gardien',
        noCategory: stage.kind === 'gardien',
      }
    : baseConfig;
  const isDark = theme === 'dark';
  /** Couleur du mode pour les textes et les icônes (toujours lisible sur le thème). */
  const modeColor = accent(config.color);
  const isDaily = modeKey === 'quotidien';
  const animsReduced = areAnimationsReduced();

  const getCenturyLabel = (year: number) => {
    if (year <= 0) return t('game.centuryBC', { n: Math.ceil(Math.abs(year) / 100) || 1 });
    return t('game.century', { n: Math.ceil(year / 100) });
  };
  const getDecadeLabel = (year: number) => {
    const decade = Math.floor(year / 10) * 10;
    if (decade < 0) return t('game.decadeBC', { n: Math.abs(decade) });
    return t('game.decade', { n: decade });
  };

  const timelineRef = useRef<TimelineHandle>(null);

  const [currentEvent, setCurrentEvent] = useState<EventData | null>(null);
  const [loadingEvent, setLoadingEvent] = useState(true);
  const [emptyReason, setEmptyReason] = useState<EmptyReason | null>(null);
  const [gameState, setGameState] = useState<'playing' | 'confirming' | 'result'>('playing');
  const [overDropZone, setOverDropZone] = useState(false);
  // Écran court (petit téléphone) : mise en page resserrée pour que la carte tienne.
  // (taille de texte du système comprise : un grand texte prend plus de place)
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const compact = windowHeight / Math.max(1, fontScale) < 700;
  const [estimatedYear, setEstimatedYear] = useState<number | null>(null);
  const [linkColor, setLinkColor] = useState('#188462');
  const [roundScore, setRoundScore] = useState(0);
  const [roundEcart, setRoundEcart] = useState(0);
  const [roundLabel, setRoundLabel] = useState('');
  const [roundElapsedSec, setRoundElapsedSec] = useState(0);
  const [roundSpeedBonus, setRoundSpeedBonus] = useState(false);
  const [roundLifeLost, setRoundLifeLost] = useState(false);
  const [hintUsed, setHintUsed] = useState<HintType | null>(null);
  const [hintLabel, setHintLabel] = useState<string | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [paused, setPaused] = useState(false);

  const [loadingMoreCountry, setLoadingMoreCountry] = useState(false);
  const [loadProgress, setLoadProgress] = useState<{ daysTried: number; matched: number }>({
    daysTried: 0, matched: 0,
  });

  const [confettiTrigger, setConfettiTrigger] = useState(false);
  const [confettiIntensity, setConfettiIntensity] = useState<'low' | 'medium' | 'high'>('medium');
  const [dateInputVisible, setDateInputVisible] = useState(false);

  const [totalScore, setTotalScore] = useState(0);
  const [eventsPlayed, setEventsPlayed] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [livesLeft, setLivesLeft] = useState<number | null>(config.lives);
  const [timeLeft, setTimeLeft] = useState(config.timerSec ?? 0);
  const [perfectStreak, setPerfectStreak] = useState(0);

  const totalScoreRef = useRef(0);
  const eventsPlayedRef = useRef(0);
  const maxStreakRef = useRef(0);
  const livesLeftRef = useRef<number | null>(config.lives);
  const perfectStreakRef = useRef(0);
  const maxPerfectStreakRef = useRef(0);
  const perfectInSessionRef = useRef(0);
  const eventStartRef = useRef<number>(Date.now());
  const pausedAtRef = useRef<number | null>(null);
  const timerRunning = useRef(false);
  const dailyEventsRef = useRef<EventData[] | null>(null);
  /** Jour du défi en cours : il ne change pas si minuit passe pendant la partie. */
  const dailyDateRef = useRef(localDateString());
  /** Empêche de valider deux fois le même placement (double appui). */
  const confirmingRef = useRef(false);
  /** Empêche de terminer deux fois la partie (timer + bouton en même temps). */
  const endingRef = useRef(false);
  const sessionSavedRef = useRef(false);
  /** Somme des écarts (étapes de campagne : étoiles selon l'écart moyen). */
  const ecartSumRef = useRef(0);

  const computeInitialYear = (): number => {
    if (filters.yearMin !== undefined && filters.yearMax !== undefined) {
      return Math.round((filters.yearMin + filters.yearMax) / 2);
    }
    return 1000;
  };

  useEffect(() => {
    loadNextEvent();
    const tm = setTimeout(() => {
      // Étape de campagne : la frise s'ouvre cadrée sur l'époque.
      if (stage) timelineRef.current?.showYears(stage.yearMin, stage.yearMax);
      else timelineRef.current?.scrollToYear(computeInitialYear());
    }, 300);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (config.timerSec === null || !timerRunning.current || paused) return;
    if (timeLeft <= 0) { endSession(); return; }
    const tt = setTimeout(() => setTimeLeft((p) => p - 1), 1000);
    return () => clearTimeout(tt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, paused, eventsPlayed, currentEvent]);

  /** Enregistre la partie (une seule fois) et débloque les badges mérités. */
  const persistSession = async (finished = false): Promise<string[]> => {
    if (sessionSavedRef.current || eventsPlayedRef.current <= 0) return [];
    // Défi du jour quitté en cours : déjà enregistré carte par carte, il sera repris.
    if (isDaily && !finished) return [];
    // Entraînement : ni partie enregistrée ni badge (l'historique des cartes, lui, compte).
    if (practice) return [];
    sessionSavedRef.current = true;
    // Les étapes de campagne ont leurs propres étoiles : pas de « partie » dans les records.
    if (!stage) {
      try {
        await saveSession(sessionKey, totalScoreRef.current, eventsPlayedRef.current, maxStreakRef.current);
      } catch {}
    }
    scheduleCloudBackup();
    try {
      return await checkAndUnlockBadges({
        perfectStreak: maxPerfectStreakRef.current,
        perfectInSession: perfectInSessionRef.current,
        streakInSession: maxStreakRef.current,
      });
    } catch {
      return [];
    }
  };

  const endSession = async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    timerRunning.current = false;

    if (practice) {
      // Fin de l'entraînement : chapitre validé, retour au tutoriel.
      if (eventsPlayedRef.current >= config.maxEvents) void tutorial.completeChapter('basics');
      navigation.goBack();
      return;
    }

    if (stage) {
      // Fin d'étape : étoiles selon l'écart moyen, rapporté à la durée de l'époque.
      const played = eventsPlayedRef.current;
      if (played === 0) { navigation.goBack(); return; }
      const avg = Math.round(ecartSumRef.current / played);
      const stageBadges = await persistSession();
      await finishStage(navigation, {
        extraBadges: stageBadges,
        stageId: stage.id,
        stars: played >= stage.count ? starsForPlacement(stage, avg) : 0,
        score: totalScoreRef.current,
        detail: t('campaign.placementDetail', { avg, limit: placementLimits(stage)[2] }),
      });
      return;
    }

    const previousBest = await getBestScore(sessionKey).catch(() => 0);
    const unlockedBadges = await persistSession(true);
    if (isDaily && eventsPlayedRef.current > 0) {
      await markTodayChallengeCompleted(totalScoreRef.current, eventsPlayedRef.current, dailyDateRef.current);
      await clearDailyProgress(lang).catch(() => {});
      // Classement commun du jour (si le défi joué est le défi partagé).
      submitDailyScore(totalScoreRef.current, eventsPlayedRef.current).catch(() => {});
      rescheduleDailyReminder().catch(() => {});
    }
    navigation.replace('Resultat', {
      mode: modeKey,
      filters,
      totalScore: totalScoreRef.current,
      eventsPlayed: eventsPlayedRef.current,
      maxStreak: maxStreakRef.current,
      newBadges: unlockedBadges.length > 0 ? unlockedBadges : undefined,
      isNewBest: eventsPlayedRef.current > 0 && totalScoreRef.current > previousBest,
    });
  };

  /** Défi du jour déjà commencé : on repart de la carte suivante, avec le même score. */
  const resumeDaily = async () => {
    const p = await getDailyProgress(lang).catch(() => null);
    if (!p) return;
    totalScoreRef.current = p.score;
    eventsPlayedRef.current = p.played;
    maxStreakRef.current = p.maxStreak;
    perfectStreakRef.current = p.perfectStreak;
    maxPerfectStreakRef.current = p.maxPerfectStreak;
    perfectInSessionRef.current = p.perfectInSession;
    setTotalScore(p.score);
    setEventsPlayed(p.played);
    setStreak(p.streak);
    setMaxStreak(p.maxStreak);
    setPerfectStreak(p.perfectStreak);
  };

  /** Charge l'événement suivant. Renvoie false si aucun événement n'est disponible. */
  const loadNextEvent = async (): Promise<boolean> => {
    setLoadingEvent(true);
    let ev: EventData | null = null;
    try {
      if (isDaily) {
        if (dailyEventsRef.current === null) {
          if (await hasPlayedTodayChallenge()) { setEmptyReason('dailyDone'); return false; }
          await resumeDaily();
          try {
            const daily = await fetchTodayChallenge(lang);
            dailyEventsRef.current = daily.map((d) => ({ ...d }));
          } catch {
            dailyEventsRef.current = [];
          }
        }
        const nextIndex = eventsPlayedRef.current;
        if (nextIndex < dailyEventsRef.current.length) {
          ev = dailyEventsRef.current[nextIndex];
        } else if (eventsPlayedRef.current > 0) {
          endSession();
          return false;
        } else {
          setEmptyReason('daily');
          return false;
        }
      } else if (filters.countryKey) {
        ev = await getRandomEventForCountry(filters.countryKey, lang);
        if (!ev) { setEmptyReason('country'); return false; }
      } else {
        ev = await getRandomEvent({
          category: filters.category,
          yearMin: filters.yearMin,
          yearMax: filters.yearMax,
          revisionOnly: modeKey === 'revision',
          lang,
        });
        if (!ev) { setEmptyReason(modeKey === 'revision' ? 'review' : 'generic'); return false; }
      }
    } finally {
      setLoadingEvent(false);
    }

    setEmptyReason(null);
    // Le chrono (Sprint) démarre avec la première carte affichée. Le drapeau est
    // posé AVANT le setState pour que l'effet du chrono le voie au rendu suivant.
    if (config.timerSec !== null && !endingRef.current) timerRunning.current = true;
    setCurrentEvent(ev);
    setGameState('playing');
    setEstimatedYear(null);
    setHintUsed(null);
    setHintLabel(null);
    setOverDropZone(false);
    eventStartRef.current = Date.now();
    return true;
  };

  const handleLoadMoreCountry = async () => {
    if (!filters.countryKey || loadingMoreCountry) return;
    setLoadingMoreCountry(true);
    setLoadProgress({ daysTried: 0, matched: 0 });
    try {
      const result = await loadMoreEventsForCountry(
        lang, filters.countryKey, 8, 80, (p) => setLoadProgress(p),
      );
      if (result.matched > 0) await loadNextEvent();
    } catch {}
    setLoadingMoreCountry(false);
  };

  const handleDragMove = (_x: number, y: number) => {
    if (!timelineRef.current || gameState !== 'playing' || paused) return;
    timelineRef.current.getLayout().then((layout) => {
      setOverDropZone(y >= layout.y - 50 && y <= layout.y + layout.height + 50);
    });
  };

  const handleDrop = async (absX: number, absY: number) => {
    if (!timelineRef.current || !currentEvent || gameState !== 'playing' || paused) return;
    const layout = await timelineRef.current.getLayout();
    const { x, y, height, scrollX } = layout;
    if (absY >= y - 50 && absY <= y + height + 50) {
      const relX = absX - x + scrollX;
      const year = timelineRef.current.getYearForX(relX);
      const clamped = Math.min(END_YEAR, Math.max(START_YEAR, year));
      lightHaptic();
      playSound('click');
      setEstimatedYear(clamped);
      setGameState('confirming');
      timelineRef.current?.scrollToYear(clamped);
      tutorial.signal('game.placed');
    }
    setOverDropZone(false);
  };

  const handleHint = (type: HintType) => {
    if (hintUsed || !currentEvent) return;
    lightHaptic();
    playSound('click');
    setHintUsed(type);
    setHintLabel(type === 'decade'
      ? t('game.hintDecadeValue', { value: getDecadeLabel(currentEvent.year) })
      : t('game.hintCenturyValue', { value: getCenturyLabel(currentEvent.year) }));
  };

  const handleConfirm = async () => {
    if (!currentEvent || estimatedYear === null || confirmingRef.current) return;
    confirmingRef.current = true;
    try {
      const ecartCalc = Math.abs(estimatedYear - currentEvent.year);
      // Barème adapté à l'époque (l'écart réel reste affiché et enregistré).
      const ecartEff = effectiveEcart(ecartCalc, currentEvent.year);
      ecartSumRef.current += ecartCalc;
      const newStreak = ecartEff <= STREAK_MAX_ECART ? streak + 1 : 0;
      const newMaxStreak = Math.max(maxStreakRef.current, newStreak);

      const elapsedSec = (Date.now() - eventStartRef.current) / 1000;

      let score = calculateScore(ecartEff);
      score = applyStreakMultiplier(score, newStreak);
      const beforeSpeed = score;
      score = applySpeedBonus(score, elapsedSec);
      const speedBonusApplied = score > beforeSpeed;
      if (hintUsed) score = applyHintPenalty(score, hintUsed);
      if (config.scoreMultiplier) score = Math.round(score * config.scoreMultiplier);

      const newTotal = totalScoreRef.current + score;
      const newPlayed = eventsPlayedRef.current + 1;
      totalScoreRef.current = newTotal;
      eventsPlayedRef.current = newPlayed;
      maxStreakRef.current = newMaxStreak;

      // Vies (Marathon / Expert) : un placement à plus de ERROR_ECART ans coûte une vie.
      const lifeLost = livesLeftRef.current !== null && ecartEff > ERROR_ECART;
      if (lifeLost) {
        livesLeftRef.current = Math.max(0, (livesLeftRef.current ?? 0) - 1);
        setLivesLeft(livesLeftRef.current);
      }

      const nextPerfectStreak = ecartEff <= 5 ? perfectStreakRef.current + 1 : 0;
      perfectStreakRef.current = nextPerfectStreak;
      maxPerfectStreakRef.current = Math.max(maxPerfectStreakRef.current, nextPerfectStreak);
      setPerfectStreak(nextPerfectStreak);
      if (ecartCalc === 0) perfectInSessionRef.current += 1;

      // Défi du jour : la carte est comptée dès la réponse, avant de montrer la date.
      if (isDaily) {
        await saveDailyProgress({
          date: dailyDateRef.current,
          lang,
          played: newPlayed,
          score: newTotal,
          streak: newStreak,
          maxStreak: newMaxStreak,
          perfectStreak: nextPerfectStreak,
          maxPerfectStreak: maxPerfectStreakRef.current,
          perfectInSession: perfectInSessionRef.current,
        }).catch(() => {});
      }

      triggerHaptic(ecartEff);
      playRevealSound(ecartEff);

      if (!animsReduced) {
        if (ecartEff === 0) {
          setConfettiIntensity('high');
          setConfettiTrigger(true);
          setTimeout(() => setConfettiTrigger(false), 3000);
        } else if (nextPerfectStreak >= 3) {
          setConfettiIntensity('low');
          setConfettiTrigger(true);
          setTimeout(() => setConfettiTrigger(false), 2200);
        }
      }

      setRoundScore(score);
      setRoundEcart(ecartCalc);
      setRoundLabel(getScoreLabel(ecartEff));
      setRoundElapsedSec(elapsedSec);
      setRoundSpeedBonus(speedBonusApplied);
      setRoundLifeLost(lifeLost);
      setLinkColor(getScoreColor(ecartEff));
      setStreak(newStreak);
      setMaxStreak(newMaxStreak);
      setTotalScore(newTotal);
      setEventsPlayed(newPlayed);
      setGameState('result');
      tutorial.signal('game.confirmed');
      // Montre à la fois le placement du joueur et la bonne réponse.
      timelineRef.current?.showYears(estimatedYear, currentEvent.year);

      // Écritures en base après l'affichage du résultat (n'ajoutent pas de latence).
      const evSource = currentEvent._source ?? 'local';
      const evId = String(currentEvent.id);
      addExperience(Math.round(score / 10)).catch(() => {});
      recordEventHistory(evId, evSource, currentEvent.year, ecartCalc, modeKey).catch(() => {});
      updateSrsAfterPlay(evSource, evId, ecartEff).catch(() => {});
    } finally {
      confirmingRef.current = false;
    }
  };

  const handleChange = () => { setGameState('playing'); setEstimatedYear(null); };

  const handleDateInputConfirmed = (year: number) => {
    if (gameState !== 'playing' || paused) return;
    const clamped = Math.min(END_YEAR, Math.max(START_YEAR, year));
    setDateInputVisible(false);
    lightHaptic();
    playSound('click');
    setEstimatedYear(clamped);
    setGameState('confirming');
    timelineRef.current?.scrollToYear(clamped);
    tutorial.signal('game.placed');
  };

  const isOutOfLives = livesLeft !== null && livesLeft <= 0;
  const isTimeUp = config.timerSec !== null && timeLeft <= 0;
  const isLastEvent = eventsPlayed >= config.maxEvents || isOutOfLives || isTimeUp;

  const handleNextEvent = () => {
    tutorial.signal('game.next');
    setDetailVisible(false);
    setConfettiTrigger(false);
    if (isLastEvent) { endSession(); return; }
    loadNextEvent();
  };

  const adjustYear = (delta: number) => {
    if (estimatedYear === null) return;
    const next = Math.min(END_YEAR, Math.max(START_YEAR, estimatedYear + delta));
    setEstimatedYear(next);
    timelineRef.current?.scrollToYear(next);
  };

  // Le temps passé en pause ne compte ni pour le bonus de rapidité, ni pour le chrono.
  const onPauseOpen = () => {
    pausedAtRef.current = Date.now();
    setPaused(true);
  };
  const onResume = () => {
    if (pausedAtRef.current !== null) {
      eventStartRef.current += Date.now() - pausedAtRef.current;
      pausedAtRef.current = null;
    }
    setPaused(false);
  };
  const onRestart = async () => {
    setPaused(false);
    endingRef.current = true;
    await persistSession();
    navigation.replace('Jeu', { mode: modeKey, ...filters, practice });
  };
  const onHome = async () => {
    setPaused(false);
    endingRef.current = true;
    await persistSession();
    navigation.popToTop();
  };
  const onFinish = () => {
    setPaused(false);
    endSession();
  };

  // Filet de sécurité : si l'écran est quitté autrement (geste retour…),
  // la partie entamée est quand même enregistrée.
  useEffect(() => {
    return () => { persistSession().catch(() => {}); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const headerLabel = stage
    ? `${getEraLabel(stage.chapter)} · ${t(`campaign.kinds.${stage.kind}.name`)}`
    : withFilterLabel(t(config.labelKey), filters, t);

  // ===== Écran « aucun événement » =====
  if (emptyReason) {
    const isCountry = emptyReason === 'country';
    const countryLabel = filters.countryKey ? getCountryLabelTranslated(filters.countryKey) : '';
    const titleKey = isCountry ? 'game.countryNoEventsTitle'
      : emptyReason === 'review' ? 'game.reviewEmptyTitle'
      : emptyReason === 'dailyDone' ? 'play.dailyDone'
      : 'game.noEventsTitle';
    const bodyKey = isCountry ? 'game.countryNoEventsBody'
      : emptyReason === 'review' ? 'game.reviewEmptyBody'
      : emptyReason === 'daily' ? 'game.dailyUnavailableBody'
      : emptyReason === 'dailyDone' ? 'home.dailyComeBack'
      : 'game.noEventsBody';
    return (
      <SafeAreaView
        style={[styles.safe, styles.emptyWrap, { backgroundColor: colors.background }]}
        edges={['top', 'bottom']}
      >
        <Text style={[styles.emptyTitle, { color: colors.text }]}>{t(titleKey)}</Text>
        <Text style={[styles.emptyBody, { color: colors.textDim }]}>{t(bodyKey)}</Text>

        {isCountry && (loadingMoreCountry ? (
          <View style={{ alignItems: 'center', marginBottom: 24 }}>
            <ActivityIndicator size="large" color={modeColor} />
            <Text style={[styles.emptyHint, { color: colors.textDim }]}>{t('country.loadingMore')}</Text>
            {loadProgress.daysTried > 0 && (
              <Text style={{ color: colors.textDim, fontSize: 11, marginTop: 6 }}>
                {t('country.loadingProgress', { days: loadProgress.daysTried, matched: loadProgress.matched })}
              </Text>
            )}
          </View>
        ) : (
          <TouchableOpacity
            onPress={handleLoadMoreCountry}
            style={[styles.emptyPrimaryBtn, { backgroundColor: config.color }]}
            activeOpacity={0.75}
            accessibilityRole="button"
          >
            <Text style={styles.emptyPrimaryTxt}>
              {countryLabel ? t('country.loadMoreFor', { country: countryLabel }) : t('country.loadMore')}
            </Text>
          </TouchableOpacity>
        ))}

        {!loadingMoreCountry && (
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={[styles.emptySecondaryBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            activeOpacity={0.75}
            accessibilityRole="button"
          >
            <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>{t('game.countryNoEventsCta')}</Text>
          </TouchableOpacity>
        )}
      </SafeAreaView>
    );
  }

  const isUrgent = config.timerSec !== null && timeLeft <= 15;
  // Pendant l'affichage du résultat, on reste sur le numéro de la carte jouée.
  const currentNumber = gameState === 'result' ? eventsPlayed : eventsPlayed + 1;
  const showHintBtns = !config.noHint && !hintUsed && gameState === 'playing';
  const showCategory = !config.noCategory;
  const streakMult = getStreakMultiplier(streak);

  const hintCenturyBg     = isDark ? '#2D1A0A' : '#FFF4E6';
  const hintCenturyBorder = '#F2994A';
  const hintCenturyText   = isDark ? '#F2994A' : '#B25A10';
  const hintDecadeBg      = isDark ? '#2D0A0A' : '#FFEAEA';
  const hintDecadeBorder  = '#FC8181';
  const hintDecadeText    = isDark ? '#FC8181' : '#B23A3A';
  const hintLabelBg       = isDark ? '#2D1A0A' : '#FFF4E6';
  const hintLabelText     = isDark ? '#F6AD55' : '#B25A10';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />

      <View style={[styles.header, { borderBottomColor: config.color }]}>
        <View style={{ flex: 1 }}>
          <View style={styles.modeRow}>
            <TutorialTarget id="game.pause">
            <TouchableOpacity
              onPress={onPauseOpen}
              hitSlop={10}
              style={styles.pauseBtn}
              accessibilityRole="button"
              accessibilityLabel={t('pause.title')}
            >
              <AppIcon name="pause" size={20} color={modeColor} />
            </TouchableOpacity>
            </TutorialTarget>
            <Text style={[styles.modeLabel, { color: modeColor }]} numberOfLines={1}>
              {headerLabel.toUpperCase()}
            </Text>
          </View>
          <Text style={[styles.counter, { color: colors.text }]}>
            {Number.isFinite(config.maxEvents)
              ? `${Math.min(currentNumber, config.maxEvents)} / ${config.maxEvents}`
              : `#${currentNumber}`}
          </Text>
        </View>
        <View style={styles.headerCenter}>
          {config.timerSec !== null && (
            <View style={[styles.timerBadge, isUrgent && styles.timerUrgent]}>
              <Text style={[styles.timerText, isUrgent && styles.timerTextUrgent]}>{formatTime(Math.max(0, timeLeft))}</Text>
            </View>
          )}
          {livesLeft !== null && (
            <View
              style={styles.livesRow}
              accessible
              accessibilityLabel={t('game.livesA11y', { n: livesLeft })}
            >
              {Array.from({ length: config.lives ?? 0 }, (_, i) => (
                <AppIcon
                  key={i}
                  name={i < livesLeft ? 'heart' : 'heart-outline'}
                  size={18}
                  color={i < livesLeft ? colors.danger : colors.textDim}
                />
              ))}
            </View>
          )}
          {streak >= 3 && (
            <View style={styles.streakBadge}>
              <AppIcon name="flame" size={13} color="#F6AD55" />
              <Text style={styles.streakText}>
                {streak}{streakMult > 1 ? ` · ×${streakMult.toFixed(1)}` : ''}
              </Text>
            </View>
          )}
          {perfectStreak >= 3 && (
            <View style={[styles.streakBadge, styles.perfectBadge]}>
              <AppIcon name="locate" size={13} color="#0E9F6E" />
              <Text style={[styles.streakText, { color: '#0E9F6E' }]}>{perfectStreak}</Text>
            </View>
          )}
        </View>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Text style={[styles.scoreLbl, { color: colors.textDim }]}>{t('common.score').toUpperCase()}</Text>
          <Text style={[styles.scoreVal, { color: modeColor }]}>{totalScore.toLocaleString()}</Text>
        </View>
      </View>

      <Timeline
        ref={timelineRef}
        highlight={overDropZone}
        playerYear={estimatedYear}
        trueYear={gameState === 'result' && currentEvent ? currentEvent.year : null}
        linkColor={linkColor}
        showResult={gameState === 'result'}
        allowDragMarker={gameState === 'confirming'}
        onPlayerYearChange={(year) => setEstimatedYear(year)}
      />

      <View style={[styles.bottomArea, compact && styles.bottomAreaCompact]}>
        {!currentEvent || loadingEvent ? (
          <ActivityIndicator size="large" color={modeColor} />
        ) : gameState === 'result' ? (
          // Résultat affiché SOUS la frise : placement et bonne réponse restent visibles.
          <TutorialTarget id="game.result" style={styles.resultWrap}>
          <ScorePopup
            score={roundScore}
            ecart={roundEcart}
            label={roundLabel}
            streak={streak}
            hintUsed={hintUsed}
            isLast={isLastEvent}
            elapsedSec={roundElapsedSec}
            speedBonus={roundSpeedBonus}
            perfectStreak={perfectStreak}
            trueYear={currentEvent.year}
            guessYear={estimatedYear}
            lifeLost={roundLifeLost}
            livesLeft={livesLeft}
            expertBonus={!!config.scoreMultiplier}
            onNext={handleNextEvent}
            onShowDetails={() => setDetailVisible(true)}
          />
          </TutorialTarget>
        ) : (
          <>
            <View style={styles.instructionZone}>
              {gameState === 'playing' && (
                <>
                  {!compact && (
                    <View style={[styles.dropZone, { borderColor: colors.border }, overDropZone && styles.dropZoneActive]}>
                      <Text style={[styles.dropText, { color: colors.textDim }, overDropZone && { color: '#F2994A' }]}>
                        {overDropZone ? t('game.dropHere') : t('game.dragHint')}
                      </Text>
                    </View>
                  )}
                  <TutorialTarget id="game.keyboard">
                  <TouchableOpacity
                    style={[styles.keyboardBtn, compact && { marginTop: 0 }, { backgroundColor: colors.surface, borderColor: modeColor }]}
                    onPress={() => setDateInputVisible(true)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                  >
                    <View style={styles.keyboardRow}>
                      <AppIcon name="keypad-outline" size={16} color={modeColor} />
                      <Text style={[styles.keyboardBtnTxt, { color: modeColor }]}>
                        {t('game.enterDate.button')}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  </TutorialTarget>
                  {hintLabel && (
                    <View style={[styles.hintBox, { backgroundColor: hintLabelBg }]}>
                      <Text style={[styles.hintText, { color: hintLabelText }]}>{hintLabel}</Text>
                    </View>
                  )}
                </>
              )}

              {gameState === 'confirming' && estimatedYear !== null && (
                <TutorialTarget id="game.confirm" style={{ width: '100%' }}>
                <View style={[styles.confirmBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Text style={[styles.confirmSub, { color: colors.textDim }]}>{t('game.confirmTitle')}</Text>
                  <View style={styles.yearRow}>
                    <TouchableOpacity
                      style={[styles.adjBtn, { backgroundColor: colors.background }]}
                      onPress={() => adjustYear(-1)}
                      accessibilityRole="button"
                      accessibilityLabel={t('game.yearMinus')}
                    >
                      <Text style={[styles.adjBtnTxt, { color: colors.text }]}>−</Text>
                    </TouchableOpacity>
                    <Text style={[styles.confirmYear, { color: modeColor }]}>{formatYear(estimatedYear)}</Text>
                    <TouchableOpacity
                      style={[styles.adjBtn, { backgroundColor: colors.background }]}
                      onPress={() => adjustYear(1)}
                      accessibilityRole="button"
                      accessibilityLabel={t('game.yearPlus')}
                    >
                      <Text style={[styles.adjBtnTxt, { color: colors.text }]}>+</Text>
                    </TouchableOpacity>
                  </View>
                  <Slider
                    style={{ width: '100%', height: 36, marginBottom: 12 }}
                    minimumValue={START_YEAR}
                    maximumValue={END_YEAR}
                    step={1}
                    value={estimatedYear}
                    onValueChange={(v) => {
                      const rounded = Math.round(v);
                      setEstimatedYear(rounded);
                      timelineRef.current?.scrollToYear(rounded);
                    }}
                    minimumTrackTintColor={modeColor}
                    maximumTrackTintColor={colors.border}
                    thumbTintColor={modeColor}
                    accessibilityLabel={t('game.confirmTitle')}
                    accessibilityValue={{ text: formatYear(estimatedYear) }}
                  />
                  <View style={styles.confirmBtns}>
                    <TouchableOpacity style={[styles.changeBtn, { backgroundColor: colors.background }]} onPress={handleChange} accessibilityRole="button">
                      <Text style={[styles.changeTxt, { color: colors.textDim }]}>{t('game.changePosition')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: config.color }]} onPress={handleConfirm} accessibilityRole="button">
                      <Text style={styles.confirmTxt}>{t('common.confirm')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
                </TutorialTarget>
              )}
            </View>

            {/* La carte reste visible pendant le réglage de l'année : on peut la relire avant de valider. */}
              <View style={styles.cardArea}>
                {showHintBtns && (
                  <TutorialTarget id="game.hints">
                  <View style={styles.hintRow}>
                    <TouchableOpacity
                      style={[styles.hintBtn, { backgroundColor: hintCenturyBg, borderColor: hintCenturyBorder }]}
                      onPress={() => handleHint('century')}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.hintBtnTxt, { color: hintCenturyText }]}>{t('game.hintCentury')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.hintBtn, { backgroundColor: hintDecadeBg, borderColor: hintDecadeBorder }]}
                      onPress={() => handleHint('decade')}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.hintBtnTxt, { color: hintDecadeText }]}>{t('game.hintDecade')}</Text>
                    </TouchableOpacity>
                  </View>
                  </TutorialTarget>
                )}
                <TutorialTarget id="game.card" style={{ width: '100%', alignItems: 'center' }}>
                <DraggableEventCard
                  event={currentEvent}
                  onDrop={handleDrop}
                  onDragMove={handleDragMove}
                  disabled={gameState !== 'playing' || paused}
                  showCategory={showCategory && gameState === 'playing'}
                  showHint={compact}
                  resting={gameState === 'confirming'}
                />
                </TutorialTarget>
              </View>
          </>
        )}
      </View>

      <ConfettiOverlay trigger={confettiTrigger} intensity={confettiIntensity} />

      <EventDetailModal
        visible={detailVisible}
        event={currentEvent}
        ecart={roundEcart}
        onClose={() => setDetailVisible(false)}
      />

      <PauseModal
        visible={paused}
        canFinish={eventsPlayed > 0}
        resumable={isDaily}
        onResume={onResume}
        onRestart={onRestart}
        onHome={onHome}
        onFinish={onFinish}
      />

      <DateInputModal
        visible={dateInputVisible}
        minYear={START_YEAR}
        maxYear={END_YEAR}
        accent={config.color}
        colors={colors}
        t={t}
        onConfirm={handleDateInputConfirmed}
        onClose={() => setDateInputVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 2,
  },
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pauseBtn: { paddingVertical: 2, paddingHorizontal: 6, borderRadius: 6 },
  pauseTxt: { fontSize: 18, fontWeight: '800' },
  modeLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.6, flexShrink: 1 },
  counter: { fontSize: 17, fontWeight: '700', marginTop: 2 },
  headerCenter: { alignItems: 'center', gap: 4 },
  timerBadge: { backgroundColor: '#1A365D', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 5 },
  timerUrgent: { backgroundColor: '#5A1A1A' },
  timerText: { fontSize: 17, fontWeight: '700', color: '#63B3ED' },
  timerTextUrgent: { color: '#FC8181' },
  livesRow: { flexDirection: 'row', gap: 2 },
  streakBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#2D1A0A', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 },
  streakText: { fontSize: 12, fontWeight: '600', color: '#F6AD55' },
  perfectBadge: { backgroundColor: '#D8F0E2', borderWidth: 1, borderColor: '#0E9F6E' },
  scoreLbl: { fontSize: 10, fontWeight: '600', letterSpacing: 0.6, textAlign: 'right' },
  scoreVal: { fontSize: 18, fontWeight: '700', marginTop: 2 },
  bottomArea: { flex: 1, justifyContent: 'space-evenly', alignItems: 'center', paddingVertical: 10 },
  bottomAreaCompact: { paddingVertical: 4, gap: 6 },
  // Largeur plafonnée : lignes lisibles sur tablette, rien ne change sur téléphone.
  instructionZone: { width: '100%', maxWidth: 620, paddingHorizontal: 16, alignItems: 'center' },
  dropZone: {
    width: '100%', height: 56, borderWidth: 2, borderStyle: 'dashed',
    borderRadius: 12, justifyContent: 'center', alignItems: 'center',
  },
  dropZoneActive: { borderColor: '#F2994A', backgroundColor: 'rgba(242,153,74,0.08)' },
  dropText: { fontSize: 15, fontWeight: '600' },
  hintBox: { marginTop: 8, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6 },
  hintText: { fontSize: 13, fontWeight: '500' },
  confirmBox: { width: '100%', borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1 },
  confirmSub: { fontSize: 11, marginBottom: 2, textTransform: 'uppercase', letterSpacing: 0.5 },
  yearRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 8 },
  adjBtn: { width: 44, height: 44, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  adjBtnTxt: { fontSize: 22, fontWeight: '700' },
  confirmYear: { fontSize: 30, fontWeight: '800', minWidth: 120, textAlign: 'center' },
  confirmBtns: { flexDirection: 'row', gap: 10, width: '100%' },
  changeBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  changeTxt: { fontWeight: '600' },
  confirmBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  confirmTxt: { color: '#fff', fontWeight: '700' },
  cardArea: { width: '100%', maxWidth: 620, alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  hintRow: { flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' },
  hintBtn: {
    borderRadius: 20, borderWidth: 0.5,
    paddingHorizontal: 14, paddingVertical: 8,
  },
  hintBtnTxt: { fontSize: 12, fontWeight: '500' },
  keyboardBtn: {
    marginTop: 10, alignSelf: 'center',
    paddingVertical: 8, paddingHorizontal: 16,
    borderRadius: 8, borderWidth: 1,
  },
  keyboardBtnTxt: { fontSize: 13, fontWeight: '700' },
  keyboardRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  emptyWrap: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
  resultWrap: { width: '100%', alignItems: 'center', flexShrink: 1 },
  emptyTitle: { fontSize: 20, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
  emptyBody: { fontSize: 14, marginBottom: 24, textAlign: 'center', lineHeight: 20 },
  emptyHint: { fontSize: 13, marginTop: 12, textAlign: 'center' },
  emptyPrimaryBtn: { paddingVertical: 14, paddingHorizontal: 28, borderRadius: 10, marginBottom: 12 },
  emptyPrimaryTxt: { color: '#fff', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  emptySecondaryBtn: { borderWidth: 1, paddingVertical: 12, paddingHorizontal: 28, borderRadius: 10 },
});
