import React, { useRef, useState, useEffect, useCallback } from 'react';
import { View, StyleSheet, StatusBar, ActivityIndicator, BackHandler, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList, GameFilters } from '../navigation/AppNavigator';
import Panorama, { MARK_GUESS, MARK_TRUTH } from '../ui/Panorama';
import EventFiche from '../ui/EventFiche';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';
import Sheet from '../ui/Modal';
import { Button, Lives } from '../ui/kit';
import ModeHeader from '../components/ModeHeader';
import ResultFiche from '../components/ResultFiche';
import EmptyState from '../components/EmptyState';
import EventDetailModal from '../components/EventDetailModal';
import PauseModal from '../components/PauseModal';
import ConfettiOverlay from '../components/ConfettiOverlay';
import { saveSession, getBestScore } from '../database/sessions';
import {
  getRandomEvent, getRandomEventForCountry, recordEventHistory, EventData,
} from '../utils/events';
import {
  calculateScore, applyStreakMultiplier, applyHintPenalty, applySpeedBonus,
  getScoreLabel, getStreakMultiplier, HintType,
  STREAK_MAX_ECART, STREAK_BONUS_1, ERROR_SECONDS, MARATHON_LIVES, EXPERT_MULTIPLIER,
  effectiveEcart, errorMargin, filterSpan, marginStep,
} from '../utils/scoring';
import {
  fetchTodayChallenge, markTodayChallengeCompleted, hasPlayedTodayChallenge, loadMoreEventsForCountry,
} from '../services/wikiEventsService';
import { getDailyProgress, saveDailyProgress, clearDailyProgress } from '../services/dailyProgressService';
import { localDateString } from '../utils/date';
import type { WikiLang } from '../services/wikiEventsService';
import { useTheme } from '../theme/ThemeContext';
import { centuryLabel, formatYear, getEraLabel } from '../constants/game';
import { INK, eraLookAt } from '../constants/eras';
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

import { getStage, starsForPlacement, placementLimits } from '../services/campaignService';
import { finishStage } from '../utils/modeRuntime';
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
  noHint?: boolean;
  /** Indices pour toute la partie (absent : autant qu'on veut). Illimités, ils rendaient la partie imperdable. */
  hints?: number;
  /** La marge d'erreur se resserre au fil des fiches. */
  tightening?: boolean;
  noCategory?: boolean;
  scoreMultiplier?: number;
}

const MODE_CONFIG: Record<string, ModeCfg> = {
  marathon:   { maxEvents: Infinity, timerSec: null, lives: MARATHON_LIVES, labelKey: 'modes.marathon.name', hints: 3, tightening: true },
  sprint:     { maxEvents: Infinity, timerSec: 90,   lives: null, labelKey: 'modes.sprint.name', hints: 3 },
  quotidien:  { maxEvents: 7,        timerSec: null, lives: null, labelKey: 'modes.daily.name', hints: 2 },
  expert:     { maxEvents: Infinity, timerSec: null, lives: MARATHON_LIVES, labelKey: 'modes.expert.name', noHint: true, tightening: true, noCategory: true, scoreMultiplier: EXPERT_MULTIPLIER },
  // Entraînement libre : sans vies ni chrono (anciens modes « Thématique », « Siècle ciblé », « Pays ciblé »).
  libre:      { maxEvents: Infinity, timerSec: null, lives: null, labelKey: 'modes.free.name' },
  revision:   { maxEvents: 20,       timerSec: null, lives: null, labelKey: 'home.modeReview' },
  // Étapes « Reconnaissance » / « Le Gardien » de la campagne (réglées par l'étape).
  campagne:   { maxEvents: 5,        timerSec: null, lives: null, labelKey: 'modes.campaign.name', hints: 1 },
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
function playRevealSound(ecart: number, missed: boolean) {
  if (ecart === 0) playSound('success');
  else if (missed) playSound('error');
  else playSound('click');
}

/** Le panorama s'ouvre au milieu de l'histoire (au début de la période si elle est limitée). */
const START_AT = 1000;

type EmptyReason = 'country' | 'generic' | 'review' | 'daily' | 'dailyDone';

export default function GameScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const insets = useSafeAreaInsets();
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
        noHint: stage.kind === 'gardien',
        noCategory: stage.kind === 'gardien',
      }
    : baseConfig;
  const isDark = theme === 'dark';
  const isDaily = modeKey === 'quotidien';
  const animsReduced = areAnimationsReduced();

  const getCenturyLabel = (year: number) => {
    return centuryLabel(Math.ceil(Math.abs(year) / 100) || 1, year <= 0);
  };
  const getDecadeLabel = (year: number) => {
    const decade = Math.floor(year / 10) * 10;
    if (decade < 0) return t('game.decadeBC', { n: Math.abs(decade) });
    return t('game.decade', { n: decade });
  };



  const [currentEvent, setCurrentEvent] = useState<EventData | null>(null);
  const [loadingEvent, setLoadingEvent] = useState(true);
  const [emptyReason, setEmptyReason] = useState<EmptyReason | null>(null);
  const [gameState, setGameState] = useState<'playing' | 'result'>('playing');
  /** Année sous le repère. */
  const [year, setYear] = useState(START_AT);
  const [hintsOpen, setHintsOpen] = useState(false);
  const [roundScore, setRoundScore] = useState(0);
  const [roundEcart, setRoundEcart] = useState(0);
  const [roundLabel, setRoundLabel] = useState('');
  const [roundElapsedSec, setRoundElapsedSec] = useState(0);
  const [roundSpeedBonus, setRoundSpeedBonus] = useState(false);
  const [roundLifeLost, setRoundLifeLost] = useState(false);
  const [hintUsed, setHintUsed] = useState<HintType | null>(null);
  const [hintLabel, setHintLabel] = useState<string | null>(null);
  const hintsUsedRef = useRef(0);
  const [roundMargin, setRoundMargin] = useState(0);
  const [roundMissed, setRoundMissed] = useState(false);
  const [detailVisible, setDetailVisible] = useState(false);
  const [paused, setPaused] = useState(false);

  const [loadingMoreCountry, setLoadingMoreCountry] = useState(false);
  const [loadProgress, setLoadProgress] = useState<{ daysTried: number; matched: number }>({
    daysTried: 0, matched: 0,
  });

  const [confettiTrigger, setConfettiTrigger] = useState(false);
  const [confettiIntensity, setConfettiIntensity] = useState<'low' | 'medium' | 'high'>('medium');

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

  /** Marge d'erreur d'une fiche : fixe, ou de plus en plus serrée (Marathon, Expert). */
  const span = stage ? null : filterSpan(filters);
  const marginFor = (eventYear: number, played: number) => errorMargin({
    year: eventYear,
    span: config.tightening || config.timerSec !== null ? span : null,
    step: config.tightening ? marginStep(played) : 1,
  });

  const computeInitialYear = (): number => {
    // Au début de la période et non au milieu : tamponner sans bouger ne rapporte presque rien.
    return filters.yearMin !== undefined && filters.yearMax !== undefined ? filters.yearMin : START_AT;
  };

  useEffect(() => {
    setYear(computeInitialYear());
    loadNextEvent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (config.timerSec === null || !timerRunning.current || paused) return;
    // Temps épuisé pendant la lecture d'une réponse : « Voir les résultats » termine la partie.
    if (timeLeft <= 0) { if (gameState === 'playing') endSession(); return; }
    const tt = setTimeout(() => setTimeLeft((p) => p - 1), 1000);
    return () => clearTimeout(tt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, paused, eventsPlayed, currentEvent, gameState]);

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

  const hintText = (type: HintType, y: number) => (type === 'decade' ? getDecadeLabel(y) : getCenturyLabel(y));
  const hintsLeft = config.hints === undefined ? Infinity : Math.max(0, config.hints - hintsUsedRef.current);

  /** Défi du jour : état complet, pour le reprendre exactement là où on l'a laissé. */
  const saveDaily = (cardHint: HintType | null, streakNow = streak) => saveDailyProgress({
    date: dailyDateRef.current,
    lang,
    played: eventsPlayedRef.current,
    score: totalScoreRef.current,
    streak: streakNow,
    maxStreak: maxStreakRef.current,
    perfectStreak: perfectStreakRef.current,
    maxPerfectStreak: maxPerfectStreakRef.current,
    perfectInSession: perfectInSessionRef.current,
    hints: hintsUsedRef.current,
    cardHint: cardHint === 'era' ? null : cardHint,
  }).catch(() => {});

  /** Défi du jour déjà commencé : on repart de la carte suivante, avec le même score. */
  const resumeDaily = async (): Promise<HintType | null> => {
    const p = await getDailyProgress(lang).catch(() => null);
    if (!p) return null;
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
    hintsUsedRef.current = p.hints ?? 0;
    return p.cardHint ?? null;
  };

  /** Charge l'événement suivant. Renvoie false si aucun événement n'est disponible. */
  const loadNextEvent = async (): Promise<boolean> => {
    setLoadingEvent(true);
    let ev: EventData | null = null;
    /** Indice déjà demandé pour cette carte avant de quitter le défi. */
    let keptHint: HintType | null = null;
    try {
      if (isDaily) {
        if (dailyEventsRef.current === null) {
          if (await hasPlayedTodayChallenge()) { setEmptyReason('dailyDone'); return false; }
          keptHint = await resumeDaily();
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
    setYear(computeInitialYear());
    setGameState('playing');
    setHintUsed(keptHint);
    setHintLabel(keptHint ? hintText(keptHint, ev.year) : null);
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

  /** Le joueur a déplacé le repère (paysage, boutons ou clavier). */
  const onYear = useCallback((y: number) => {
    setYear(y);
    tutorial.signal('game.placed');
  }, [tutorial]);

  const handleHint = (type: HintType) => {
    setHintsOpen(false);
    if (hintUsed || !currentEvent || hintsLeft <= 0) return;
    lightHaptic();
    playSound('click');
    hintsUsedRef.current += 1;
    setHintUsed(type);
    setHintLabel(hintText(type, currentEvent.year));
    // Défi du jour : l'indice est noté tout de suite (quitter ne le rend pas).
    if (isDaily) saveDaily(type);
  };

  const handleConfirm = async () => {
    if (!currentEvent || confirmingRef.current || gameState !== 'playing') return;
    confirmingRef.current = true;
    try {
      const ecartCalc = Math.abs(year - currentEvent.year);
      // Barème adapté à l'époque (l'écart réel reste affiché et enregistré).
      const ecartEff = effectiveEcart(ecartCalc, currentEvent.year);
      ecartSumRef.current += ecartCalc;
      // Hors marge : ni points, ni série (la marge dépend du jeu, de l'époque et de l'avancée).
      const margin = marginFor(currentEvent.year, eventsPlayedRef.current);
      const missed = ecartCalc > margin;
      const newStreak = !missed && ecartEff <= STREAK_MAX_ECART ? streak + 1 : 0;
      const newMaxStreak = Math.max(maxStreakRef.current, newStreak);

      const elapsedSec = (Date.now() - eventStartRef.current) / 1000;

      let score = missed ? 0 : calculateScore(ecartEff);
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

      // Hors marge : une vie en Marathon et en Expert, du temps en Sprint.
      const lifeLost = livesLeftRef.current !== null && missed;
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
      if (isDaily) await saveDaily(null, newStreak);

      triggerHaptic(ecartEff);
      playRevealSound(ecartEff, missed);
      if (missed && config.timerSec !== null) setTimeLeft((v) => Math.max(0, v - ERROR_SECONDS));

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
      setRoundLabel(missed ? t('game.outOfMargin') : getScoreLabel(ecartEff));
      setRoundMargin(margin);
      setRoundMissed(missed);
      setRoundElapsedSec(elapsedSec);
      setRoundSpeedBonus(speedBonusApplied);
      setRoundLifeLost(lifeLost);
      setStreak(newStreak);
      setMaxStreak(newMaxStreak);
      setTotalScore(newTotal);
      setEventsPlayed(newPlayed);
      setGameState('result');
      tutorial.signal('game.confirmed');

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

  // Le temps passé en pause ne compte ni pour le bonus de rapidité, ni pour le chrono.
  const onPauseOpen = () => {
    pausedAtRef.current = Date.now();
    setPaused(true);
  };
  // Retour Android : la partie se met en pause, elle ne s'arrête pas d'un coup.
  useEffect(() => {
    if (emptyReason) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onPauseOpen(); return true; });
    return () => sub.remove();
  }, [emptyReason]);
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
      <View style={[styles.safe, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}>
        <EmptyState
          title={t(titleKey)}
          description={loadingMoreCountry && loadProgress.daysTried > 0
            ? t('country.loadingProgress', { days: loadProgress.daysTried, matched: loadProgress.matched })
            : t(bodyKey)}
          ctaLabel={isCountry ? (countryLabel ? t('country.loadMoreFor', { country: countryLabel }) : t('country.loadMore')) : undefined}
          onCtaPress={isCountry && !loadingMoreCountry ? handleLoadMoreCountry : undefined}
        />
        {!loadingMoreCountry && (
          <View style={styles.pad}><Button kind="soft" label={t('game.countryNoEventsCta')} onPress={() => navigation.goBack()} /></View>
        )}
      </View>
    );
  }

  const isUrgent = config.timerSec !== null && timeLeft <= 15;
  // Pendant l'affichage du résultat, on reste sur le numéro de la carte jouée.
  const currentNumber = gameState === 'result' ? eventsPlayed : eventsPlayed + 1;
  const cote = Number.isFinite(config.maxEvents)
    ? `${Math.min(currentNumber, config.maxEvents)} / ${config.maxEvents}`
    : config.tightening && gameState === 'playing'
      ? t('game.cardMargin', { n: currentNumber, m: errorMargin({ span, step: marginStep(eventsPlayed) }) })
      : t('game.cardNumber', { n: currentNumber });
  // Prochaine fiche plus exigeante : on prévient sur le résultat.
  const nextMargin = config.tightening && gameState === 'result' && marginStep(eventsPlayed) < marginStep(eventsPlayed - 1)
    ? errorMargin({ span, step: marginStep(eventsPlayed) }) : null;
  const streakMult = getStreakMultiplier(streak);
  const showing = gameState === 'result' && currentEvent ? currentEvent.year : year;
  const look = eraLookAt(showing);
  // Le bureau prend la teinte de l'époque sous le repère.
  const desk = isDark ? look.night : look.pale;

  const header = (
    <ModeHeader
      pause
      label={headerLabel}
      onQuit={onPauseOpen}
      score={totalScore}
      wrapQuit={(node) => <TutorialTarget id="game.pause">{node}</TutorialTarget>}
      center={(
        <>
          {config.timerSec !== null && (
            <View style={[styles.timer, isUrgent && styles.timerUrgent]} accessible accessibilityLabel={t('game.timeLeft', { n: Math.max(0, timeLeft) })}>
              <Text style={styles.timerTxt} maxFontSizeMultiplier={1.2}>{formatTime(Math.max(0, timeLeft))}</Text>
            </View>
          )}
          {livesLeft !== null && <Lives left={livesLeft} total={config.lives ?? 0} label={t('game.livesA11y', { n: livesLeft })} />}
          {streak >= 3 && (
            <Text style={styles.streak} accessibilityLabel={t('leaderboard.streakShort', { n: streak })}>
              {t('leaderboard.streakShort', { n: streak })}{streakMult > 1 ? ` ×${streakMult.toLocaleString()}` : ''}
            </Text>
          )}
        </>
      )}
    />
  );

  return (
    <View style={[styles.safe, { backgroundColor: desk }]}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      <TutorialTarget id="game.panorama">
        <Panorama
          year={year}
          onYear={onYear}
          enabled={gameState === 'playing' && !paused}
          header={header}
          marks={gameState === 'result' && currentEvent ? [
            { year: currentEvent.year, label: t('panorama.truth', { year: formatYear(currentEvent.year) }), color: MARK_TRUTH },
            { year, label: t('panorama.you', { year: formatYear(year) }), color: MARK_GUESS },
          ] : null}
          wrapTyping={(node) => <TutorialTarget id="game.keyboard" style={styles.typing}>{node}</TutorialTarget>}
        />
      </TutorialTarget>

      {!currentEvent || loadingEvent ? (
        <View style={styles.loading}><ActivityIndicator size="large" color={colors.text} /></View>
      ) : (
        <>
          <ScrollView style={styles.safe} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
            {gameState === 'result' ? (
              <TutorialTarget id="game.result">
                <ResultFiche
                  title={currentEvent.title}
                  category={currentEvent.category}
                  cote={cote}
                  hole={desk}
                  score={roundScore}
                  ecart={roundEcart}
                  label={roundLabel}
                  streak={streak}
                  hintUsed={hintUsed}
                  elapsedSec={roundElapsedSec}
                  speedBonus={roundSpeedBonus}
                  perfectStreak={perfectStreak}
                  trueYear={currentEvent.year}
                  guessYear={year}
                  margin={roundMargin}
                  missed={roundMissed}
                  timeLost={config.timerSec !== null ? ERROR_SECONDS : 0}
                  nextMargin={isLastEvent ? null : nextMargin}
                  lifeLost={roundLifeLost}
                  livesLeft={livesLeft}
                  expertBonus={!!config.scoreMultiplier}
                  onShowDetails={() => setDetailVisible(true)}
                />
              </TutorialTarget>
            ) : (
              <TutorialTarget id="game.card">
                <EventFiche event={currentEvent} cote={cote} showCategory={!config.noCategory} hole={desk} />
              </TutorialTarget>
            )}
          </ScrollView>

          <View style={[styles.actions, { paddingBottom: insets.bottom + 14 }]}>
            {gameState === 'result' ? (
              <Button big label={isLastEvent ? t('game.seeResults') : t('game.nextCard')} onPress={handleNextEvent} style={styles.grow} />
            ) : (
              <>
                {!config.noHint && (
                  <TutorialTarget id="game.hints">
                    {hintLabel
                      ? <View style={[styles.hintDone, { backgroundColor: colors.card }]}><Text style={[styles.hintTxt, { color: colors.text }]}>{hintLabel}</Text></View>
                      : (
                        <Button
                          big
                          kind="paper"
                          icon="hint"
                          label={Number.isFinite(hintsLeft) ? t('game.hintLeft', { n: hintsLeft }) : t('game.hint')}
                          onPress={() => setHintsOpen(true)}
                          disabled={hintsLeft <= 0}
                        />
                      )}
                  </TutorialTarget>
                )}
                <TutorialTarget id="game.confirm" style={styles.grow}>
                  <Button big kind="stamp" icon="stamp" label={t('game.stamp', { year: formatYear(year) })} onPress={handleConfirm} />
                </TutorialTarget>
              </>
            )}
          </View>
        </>
      )}

      <ConfettiOverlay trigger={confettiTrigger} intensity={confettiIntensity} />

      <Sheet visible={hintsOpen} onClose={() => setHintsOpen(false)}>
        <View style={styles.hints}>
          <View style={styles.hintHead}>
            <Glyph name="hint" size={22} color={colors.text} />
            <Text style={[styles.hintTitle, { color: colors.text }]}>{t('game.hint')}</Text>
          </View>
          <Button kind="soft" label={t('game.hintCentury')} onPress={() => handleHint('century')} />
          <Button kind="soft" label={t('game.hintDecade')} onPress={() => handleHint('decade')} />
        </View>
      </Sheet>

      <EventDetailModal visible={detailVisible} event={currentEvent} ecart={roundEcart} onClose={() => setDetailVisible(false)} />

      <PauseModal
        visible={paused}
        canFinish={eventsPlayed > 0}
        resumable={isDaily}
        onResume={onResume}
        onRestart={onRestart}
        onHome={onHome}
        onFinish={onFinish}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  pad: { paddingHorizontal: 18 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  typing: { alignSelf: 'flex-start' },
  timer: { backgroundColor: INK, borderRadius: 4, paddingHorizontal: 10, paddingVertical: 3 },
  timerUrgent: { backgroundColor: '#B92C1C' },
  timerTxt: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  streak: { color: INK, fontSize: 14, fontWeight: '700' },
  scroll: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 8, width: '100%', maxWidth: 720, alignSelf: 'center' },
  grow: { flex: 1 },
  hintDone: { minHeight: 56, borderRadius: 4, paddingHorizontal: 14, justifyContent: 'center', maxWidth: 150 },
  hintTxt: { fontSize: 15, fontWeight: '700' },
  hints: { padding: 20, gap: 10 },
  hintHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  hintTitle: { fontSize: 22, fontWeight: '800' },
});
