import { saveSession } from '../database/sessions';
import React, { useRef, useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Timeline, { TimelineHandle } from '../components/Timeline';
import DraggableEventCard from '../components/DraggableEventCard';
import ScorePopup from '../components/ScorePopup';
import EventDetailModal from '../components/EventDetailModal';
import PauseModal from '../components/PauseModal';
import ConfettiOverlay from '../components/ConfettiOverlay';
import {
  getRandomEvent, getRandomEventForCountry, recordEventHistory, EventData,
} from '../utils/events';
import {
  calculateScore, applyStreakMultiplier, applyHintPenalty, applySpeedBonus,
  getScoreColor, getScoreLabel, HintType,
} from '../utils/scoring';
import {
  fetchTodayChallenge, markTodayChallengeCompleted, loadMoreEventsForCountry,
} from '../services/wikiEventsService';
import type { WikiLang } from '../services/wikiEventsService';
import { useTheme } from '../theme/ThemeContext';
import { START_YEAR, END_YEAR } from '../constants/game';
import { addExperience } from '../services/levelService';
import { checkAndUnlockBadges } from '../services/badgeService';
import { updateSrsAfterPlay } from '../services/repetitionService';
import { isHapticsEnabled, areAnimationsReduced } from '../services/settingsService';
import { rescheduleDailyReminder } from '../services/notificationService';
import { play as playSound } from '../services/soundService';
import { getCountryLabelTranslated } from '../utils/country';
import { useT, useLanguage } from '../i18n/LanguageContext';
import Slider from '@react-native-community/slider';

type Props = NativeStackScreenProps<RootStackParamList, 'Jeu'>;

interface ModeCfg {
  maxEvents: number;
  timerSec: number | null;
  labelKey: string;
  color: string;
  noHint?: boolean;
  noCategory?: boolean;
}

const MODE_CONFIG: Record<string, ModeCfg> = {
  marathon:   { maxEvents: 9999, timerSec: null, labelKey: 'modes.marathon.name',        color: '#1D9E75' },
  sprint:     { maxEvents: 10,   timerSec: 90,   labelKey: 'modes.sprint.name',          color: '#D85A30' },
  quotidien:  { maxEvents: 7,    timerSec: null, labelKey: 'modes.daily.name',           color: '#534AB7' },
  expert:     { maxEvents: 9999, timerSec: null, labelKey: 'modes.expert.name',          color: '#712B13', noHint: true, noCategory: true },
  thematique: { maxEvents: 9999, timerSec: null, labelKey: 'home.modeTheme',             color: '#085041' },
  siecle:     { maxEvents: 9999, timerSec: null, labelKey: 'modes.centuryTargeted.name', color: '#1B5E50' },
  pays:       { maxEvents: 9999, timerSec: null, labelKey: 'modes.countryTargeted.name', color: '#A04D1F' },
  revision:   { maxEvents: 20,   timerSec: null, labelKey: 'home.modeReview',            color: '#0C447C' },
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
  else if (ecart > 100) playSound('error');
  else playSound('click');
}

export default function GameScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const lang = language as WikiLang;

  const modeKey = route.params?.mode ?? 'marathon';
  const filterCategory = route.params?.category;
  const filterYearMin = route.params?.yearMin;
  const filterYearMax = route.params?.yearMax;
  const filterCountryKey = route.params?.countryKey;
  const config = MODE_CONFIG[modeKey] ?? MODE_CONFIG.marathon;
  const isDark = theme === 'dark';
  const animsReduced = areAnimationsReduced();

  const formatYear = (year: number) => year < 0 ? `${Math.abs(year)} ${t('common.bc')}` : String(year);
  const getCenturyLabel = (year: number) => {
    if (year <= 0) return t('game.centuryBC', { n: Math.ceil(Math.abs(year) / 100) });
    return t('game.century', { n: Math.ceil(year / 100) });
  };
  const getDecadeLabel = (year: number) => {
    const decade = Math.floor(year / 10) * 10;
    if (decade < 0) return t('game.decadeBC', { n: Math.abs(decade) });
    return t('game.decade', { n: decade });
  };

  const timelineRef = useRef<TimelineHandle>(null);

  const [currentEvent, setCurrentEvent] = useState<EventData | null>(null);
  const [gameState, setGameState] = useState<'playing' | 'confirming' | 'result'>('playing');
  const [overDropZone, setOverDropZone] = useState(false);
  const [estimatedYear, setEstimatedYear] = useState<number | null>(null);
  const [linkColor, setLinkColor] = useState('#1D9E75');
  const [roundScore, setRoundScore] = useState(0);
  const [roundEcart, setRoundEcart] = useState(0);
  const [roundLabel, setRoundLabel] = useState('');
  const [roundElapsedSec, setRoundElapsedSec] = useState(0);
  const [roundSpeedBonus, setRoundSpeedBonus] = useState(false);
  const [hintUsed, setHintUsed] = useState<HintType | null>(null);
  const [hintLabel, setHintLabel] = useState<string | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [paused, setPaused] = useState(false);

  // L7 — écran d'erreur quand on n'a pas trouvé d'event pour le pays choisi.
  const [countryNoEvents, setCountryNoEvents] = useState(false);
  // L8 — bonus : indicateur de chargement quand on lance "Charger plus d'événements".
  const [loadingMoreCountry, setLoadingMoreCountry] = useState(false);
  const [loadProgress, setLoadProgress] = useState<{ daysTried: number; matched: number }>({
    daysTried: 0, matched: 0,
  });

  // L9 Pack A — confettis pour les placements parfaits et combos.
  const [confettiTrigger, setConfettiTrigger] = useState(false);
  const [confettiIntensity, setConfettiIntensity] = useState<'low' | 'medium' | 'high'>('medium');

  const totalScoreRef = useRef(0);
  const eventsPlayedRef = useRef(0);
  const maxStreakRef = useRef(0);
  const eventStartRef = useRef<number>(Date.now());
  const [totalScore, setTotalScore] = useState(0);
  const [eventsPlayed, setEventsPlayed] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [timeLeft, setTimeLeft] = useState(config.timerSec ?? 0);
  const timerRunning = useRef(false);
  const dailyEventsRef = useRef<EventData[]>([]);

  const [perfectStreak, setPerfectStreak] = useState(0);
  const [perfectInSession, setPerfectInSession] = useState(0);
  const perfectStreakRef = useRef(0);
  const perfectInSessionRef = useRef(0);

  // L10 — évite la double sauvegarde quand l'utilisateur quitte une partie
  // (endSession + onHome + onRestart + unmount peuvent tous être appelés
  // dans la même sortie ; ce ref garantit qu'on n'enregistre qu'une seule fois).
  const sessionSavedRef = useRef(false);

  const computeInitialYear = (): number => {
    if (filterYearMin !== undefined && filterYearMax !== undefined) {
      return Math.round((filterYearMin + filterYearMax) / 2);
    }
    return 1000;
  };

  useEffect(() => {
    loadNextEvent();
    if (config.timerSec !== null) timerRunning.current = true;
    setTimeout(() => { timelineRef.current?.scrollToYear(computeInitialYear()); }, 300);
  }, []);

  useEffect(() => {
    if (config.timerSec === null || !timerRunning.current || paused) return;
    if (timeLeft <= 0) { endSession(); return; }
    const tt = setTimeout(() => setTimeLeft((p) => p - 1), 1000);
    return () => clearTimeout(tt);
  }, [timeLeft, paused]);

  const endSession = async () => {
    timerRunning.current = false;
    const unlockedBadges = await checkAndUnlockBadges({
      perfectStreak: perfectStreakRef.current,
      perfectInSession: perfectInSessionRef.current,
      streakInSession: maxStreakRef.current,
    });

    if (!sessionSavedRef.current) {
      await saveSession(modeKey, totalScoreRef.current, eventsPlayedRef.current, maxStreakRef.current);
      sessionSavedRef.current = true;
    }
    if (modeKey === 'quotidien') {
      await markTodayChallengeCompleted(totalScoreRef.current, eventsPlayedRef.current);
      rescheduleDailyReminder().catch(() => {});
    }
    navigation.replace('Resultat', {
      mode: modeKey,
      totalScore: totalScoreRef.current,
      eventsPlayed: eventsPlayedRef.current,
      maxStreak: maxStreakRef.current,
      label: t(config.labelKey),
      newBadges: unlockedBadges.length > 0 ? unlockedBadges : undefined,
    });
  };

  // L10 — sauve la session en cours même si l'utilisateur quitte avant la fin
  // (Accueil / Recommencer / fermeture de l'app). N'enregistre QUE si au moins
  // 1 événement a été placé, pour ne pas polluer les stats avec des entrées à 0.
  const saveProgressIfAny = async () => {
    if (sessionSavedRef.current) return;
    if (eventsPlayedRef.current <= 0) return;
    try {
      await saveSession(modeKey, totalScoreRef.current, eventsPlayedRef.current, maxStreakRef.current);
      sessionSavedRef.current = true;
    } catch {
      // échec silencieux : ne pas bloquer la sortie d'écran
    }
  };

  const loadNextEvent = async () => {
    let ev: EventData | null = null;
    if (modeKey === 'quotidien') {
      if (dailyEventsRef.current.length === 0) {
        try {
          const daily = await fetchTodayChallenge(lang);
          dailyEventsRef.current = daily.map((d) => ({ ...d, id: 0 }));
        } catch {}
      }
      const nextIndex = eventsPlayedRef.current;
      if (nextIndex < dailyEventsRef.current.length) { ev = dailyEventsRef.current[nextIndex]; }
      else { endSession(); return; }
    } else if (modeKey === 'pays' && filterCountryKey) {
      ev = await getRandomEventForCountry(filterCountryKey, lang);
      if (!ev) {
        setCountryNoEvents(true);
        return;
      }
    } else {
      ev = await getRandomEvent({
        category: filterCategory,
        yearMin: filterYearMin,
        yearMax: filterYearMax,
        revisionOnly: modeKey === 'revision',
        lang,
      });
    }

    if (ev) {
      setCurrentEvent(ev);
      setGameState('playing');
      setEstimatedYear(null);
      setHintUsed(null);
      setHintLabel(null);
      setOverDropZone(false);
      eventStartRef.current = Date.now();
    }
  };

  const handleLoadMoreCountry = async () => {
    if (!filterCountryKey || loadingMoreCountry) return;
    setLoadingMoreCountry(true);
    setLoadProgress({ daysTried: 0, matched: 0 });
    try {
      const result = await loadMoreEventsForCountry(
        lang,
        filterCountryKey,
        8,
        80,
        (p) => setLoadProgress(p),
      );
      if (result.matched > 0) {
        setCountryNoEvents(false);
        setLoadingMoreCountry(false);
        await loadNextEvent();
      } else {
        setLoadingMoreCountry(false);
      }
    } catch {
      setLoadingMoreCountry(false);
    }
  };

  const handleDragMove = (x: number, y: number) => {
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
    }
    setOverDropZone(false);
  };

  const handleHintCentury = () => {
    if (hintUsed) return;
    lightHaptic();
    playSound('click');
    setHintUsed('century');
    setHintLabel(t('game.hintCenturyValue', { value: getCenturyLabel(currentEvent!.year) }));
  };

  const handleHintDecade = () => {
    if (hintUsed) return;
    lightHaptic();
    playSound('click');
    setHintUsed('decade');
    setHintLabel(t('game.hintDecadeValue', { value: getDecadeLabel(currentEvent!.year) }));
  };

  const handleConfirm = async () => {
    if (!currentEvent || estimatedYear === null) return;
    const ecartCalc = Math.abs(estimatedYear - currentEvent.year);
    const newStreak = ecartCalc <= 20 ? streak + 1 : 0;
    const newMaxStreak = Math.max(maxStreak, newStreak);

    const elapsedMs = Date.now() - eventStartRef.current;
    const elapsedSec = elapsedMs / 1000;

    let score = calculateScore(ecartCalc);
    score = applyStreakMultiplier(score, newStreak);
    const beforeSpeed = score;
    score = applySpeedBonus(score, elapsedSec);
    const speedBonusApplied = score > beforeSpeed;
    if (hintUsed) score = applyHintPenalty(score, hintUsed);

    const xpGain = Math.round(score / 10);
    await addExperience(xpGain);

    const newTotal = totalScore + score;
    const newPlayed = eventsPlayed + 1;

    totalScoreRef.current = newTotal;
    eventsPlayedRef.current = newPlayed;
    maxStreakRef.current = newMaxStreak;

    // L9 — combo des placements parfaits
    let nextPerfectStreak = perfectStreakRef.current;
    if (ecartCalc <= 5) {
      nextPerfectStreak = perfectStreakRef.current + 1;
      setPerfectStreak(nextPerfectStreak);
      perfectStreakRef.current = nextPerfectStreak;
    } else {
      setPerfectStreak(0);
      perfectStreakRef.current = 0;
      nextPerfectStreak = 0;
    }
    if (ecartCalc === 0) {
      setPerfectInSession(prev => {
        const next = prev + 1;
        perfectInSessionRef.current = next;
        return next;
      });
    }

    triggerHaptic(ecartCalc);
    playRevealSound(ecartCalc);

    // === L9 Pack A : Confetti ===
    // Sans-faute → high intensity. Combo parfait (≥3) → low intensity.
    if (!animsReduced) {
      if (ecartCalc === 0) {
        setConfettiIntensity('high');
        setConfettiTrigger(true);
        setTimeout(() => setConfettiTrigger(false), 3000);
      } else if (nextPerfectStreak >= 3) {
        setConfettiIntensity('low');
        setConfettiTrigger(true);
        setTimeout(() => setConfettiTrigger(false), 2200);
      }
    }

    const evSource = (currentEvent._source ?? 'local') as 'local' | 'wiki';
    await recordEventHistory(String(currentEvent.id), evSource, currentEvent.year, ecartCalc);
    if (modeKey !== 'quotidien') {
      await updateSrsAfterPlay(evSource, String(currentEvent.id), ecartCalc);
    }

    setRoundScore(score);
    setRoundEcart(ecartCalc);
    setRoundLabel(getScoreLabel(ecartCalc));
    setRoundElapsedSec(elapsedSec);
    setRoundSpeedBonus(speedBonusApplied);
    setLinkColor(getScoreColor(ecartCalc));
    setStreak(newStreak);
    setMaxStreak(newMaxStreak);
    setTotalScore(newTotal);
    setEventsPlayed(newPlayed);
    setGameState('result');
  };

  const handleChange = () => { setGameState('playing'); setEstimatedYear(null); };

  const handleNextEvent = () => {
    setDetailVisible(false);
    setConfettiTrigger(false);
    const isDone = eventsPlayed >= config.maxEvents || (config.timerSec !== null && timeLeft <= 0);
    if (isDone) { endSession(); return; }
    loadNextEvent();
  };

  const adjustYear = (delta: number) => {
    if (estimatedYear === null) return;
    const next = Math.min(END_YEAR, Math.max(START_YEAR, estimatedYear + delta));
    setEstimatedYear(next);
    timelineRef.current?.scrollToYear(next);
  };

  const onPauseOpen = () => { setPaused(true); };
  const onResume = () => { setPaused(false); };
  const onRestart = async () => {
    setPaused(false);
    await saveProgressIfAny(); // L10 — comptabilise la partie en cours
    navigation.replace('Jeu', {
      mode: modeKey,
      category: filterCategory,
      yearMin: filterYearMin,
      yearMax: filterYearMax,
      countryKey: filterCountryKey,
    } as any);
  };
  const onHome = async () => {
    setPaused(false);
    await saveProgressIfAny(); // L10 — comptabilise la partie en cours
    navigation.popToTop();
  };

  // L10 — sauvegarde au unmount pour les sorties non explicites
  // (back hardware Android, app mise en arrière-plan brutalement, etc.).
  useEffect(() => {
    return () => {
      // best-effort : on tente une sauvegarde même si la promesse n'est pas awaitée
      saveProgressIfAny().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (countryNoEvents) {
    const countryLabel = filterCountryKey
      ? getCountryLabelTranslated(filterCountryKey, t)
      : '';
    return (
      <SafeAreaView
        style={[styles.safe, { backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 }]}
        edges={['top', 'bottom']}
      >
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 12, textAlign: 'center' }}>
          {t('game.countryNoEventsTitle')}
        </Text>
        <Text style={{ color: colors.textDim, fontSize: 14, marginBottom: 24, textAlign: 'center', lineHeight: 20 }}>
          {t('game.countryNoEventsBody')}
        </Text>

        {loadingMoreCountry ? (
          <View style={{ alignItems: 'center', marginBottom: 24 }}>
            <ActivityIndicator size="large" color={config.color} />
            <Text style={{ color: colors.textDim, fontSize: 13, marginTop: 12, textAlign: 'center' }}>
              {t('country.loadingMore')}
            </Text>
            {loadProgress.daysTried > 0 && (
              <Text style={{ color: colors.textDim, fontSize: 11, marginTop: 6 }}>
                {t('country.loadingProgress', {
                  days: loadProgress.daysTried,
                  matched: loadProgress.matched,
                })}
              </Text>
            )}
          </View>
        ) : (
          <>
            <TouchableOpacity
              onPress={handleLoadMoreCountry}
              style={{
                backgroundColor: config.color,
                paddingVertical: 14, paddingHorizontal: 28,
                borderRadius: 10, marginBottom: 12,
              }}
              activeOpacity={0.75}
            >
              <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700', textAlign: 'center' }}>
                {countryLabel
                  ? t('country.loadMoreFor', { country: countryLabel })
                  : t('country.loadMore')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={{
                backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1,
                paddingVertical: 12, paddingHorizontal: 28, borderRadius: 10,
              }}
              activeOpacity={0.75}
            >
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>
                {t('game.countryNoEventsCta')}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </SafeAreaView>
    );
  }

  if (!currentEvent) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' }]} edges={['top', 'bottom']}>
        <Text style={{ color: colors.text }}>{t('common.loading')}</Text>
      </SafeAreaView>
    );
  }

  const isUrgent = config.timerSec !== null && timeLeft <= 15;
  const isLastEvent = eventsPlayed + 1 >= config.maxEvents;
  const showHintBtns = !config.noHint && !hintUsed && gameState === 'playing';
  const showCategory = !config.noCategory;

  const hintCenturyBg     = isDark ? '#2D1A0A' : '#FFF4E6';
  const hintCenturyBorder = '#F2994A';
  const hintCenturyText   = isDark ? '#F2994A' : '#B25A10';
  const hintDecadeBg      = isDark ? '#2D0A0A' : '#FFEAEA';
  const hintDecadeBorder  = '#FC8181';
  const hintDecadeText    = isDark ? '#FC8181' : '#B23A3A';
  const hintLabelBg       = isDark ? '#2D1A0A' : '#FFF4E6';
  const hintLabelText     = isDark ? '#F6AD55' : '#B25A10';

  const headerLabel = modeKey === 'pays' && filterCountryKey
    ? `${t(config.labelKey)} · ${getCountryLabelTranslated(filterCountryKey, t)}`
    : t(config.labelKey);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />

      <View style={[styles.header, { borderBottomColor: config.color }]}>
        <View style={{ flex: 1 }}>
          <View style={styles.modeRow}>
            <TouchableOpacity onPress={onPauseOpen} hitSlop={10} style={styles.pauseBtn}>
              <Text style={[styles.pauseTxt, { color: config.color }]}>⏸</Text>
            </TouchableOpacity>
            <Text style={[styles.modeLabel, { color: config.color }]} numberOfLines={1}>
              {headerLabel.toUpperCase()}
            </Text>
          </View>
          <Text style={[styles.counter, { color: colors.text }]}>
            {config.maxEvents < 9999 ? `${eventsPlayed + 1} / ${config.maxEvents}` : `#${eventsPlayed + 1}`}
          </Text>
        </View>
        <View style={styles.headerCenter}>
          {config.timerSec !== null && (
            <View style={[styles.timerBadge, isUrgent && styles.timerUrgent]}>
              <Text style={[styles.timerText, isUrgent && styles.timerTextUrgent]}>{formatTime(timeLeft)}</Text>
            </View>
          )}
          {streak >= 3 && (
            <View style={styles.streakBadge}>
              <Text style={styles.streakText}>×{streak >= 10 ? '2.0' : '1.5'} · {streak}</Text>
            </View>
          )}
          {perfectStreak >= 3 && (
            <View style={[styles.streakBadge, styles.perfectBadge]}>
              <Text style={[styles.streakText, { color: '#0E9F6E' }]}>🎯 {perfectStreak}</Text>
            </View>
          )}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[styles.scoreLbl, { color: colors.textDim }]}>{t('common.score').toUpperCase()}</Text>
          <Text style={[styles.scoreVal, { color: config.color }]}>{totalScore.toLocaleString()}</Text>
        </View>
      </View>

      <Timeline
        ref={timelineRef}
        highlight={overDropZone}
        playerYear={estimatedYear}
        trueYear={gameState === 'result' ? currentEvent.year : null}
        linkColor={linkColor}
        showResult={gameState === 'result'}
        allowDragMarker={gameState === 'confirming'}
        onPlayerYearChange={(year) => setEstimatedYear(year)}
      />

      <View style={styles.bottomArea}>
        <View style={styles.instructionZone}>
          {gameState === 'playing' && (
            <>
              <View style={[styles.dropZone, { borderColor: colors.border }, overDropZone && styles.dropZoneActive]}>
                <Text style={[styles.dropText, { color: colors.textDim }, overDropZone && { color: '#F2994A' }]}>
                  {overDropZone ? t('game.dropHere') : t('game.dragHint')}
                </Text>
              </View>
              {hintLabel && (
                <View style={[styles.hintBox, { backgroundColor: hintLabelBg }]}>
                  <Text style={[styles.hintText, { color: hintLabelText }]}>{hintLabel}</Text>
                </View>
              )}
            </>
          )}

          {gameState === 'confirming' && estimatedYear !== null && (
            <View style={[styles.confirmBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.confirmSub, { color: colors.textDim }]}>{t('game.confirmTitle')}</Text>
              <Text style={{ color: colors.textDim, fontSize: 11, marginBottom: 4 }}>
                {t('game.confirmSubtitle')}
              </Text>
              <View style={styles.yearRow}>
                <TouchableOpacity style={[styles.adjBtn, { backgroundColor: colors.background }]} onPress={() => adjustYear(-1)}>
                  <Text style={[styles.adjBtnTxt, { color: colors.text }]}>−</Text>
                </TouchableOpacity>
                <Text style={[styles.confirmYear, { color: config.color }]}>{formatYear(estimatedYear)}</Text>
                <TouchableOpacity style={[styles.adjBtn, { backgroundColor: colors.background }]} onPress={() => adjustYear(1)}>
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
                minimumTrackTintColor={config.color}
                maximumTrackTintColor={colors.border}
                thumbTintColor={config.color}
              />
              <View style={styles.confirmBtns}>
                <TouchableOpacity style={[styles.changeBtn, { backgroundColor: colors.background }]} onPress={handleChange}>
                  <Text style={[styles.changeTxt, { color: colors.textDim }]}>{t('game.changePosition')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: config.color }]} onPress={handleConfirm}>
                  <Text style={styles.confirmTxt}>{t('common.confirm')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {gameState !== 'confirming' && (
          <View style={styles.cardArea}>
            {showHintBtns && (
              <View style={styles.hintRow}>
                <TouchableOpacity
                  style={[styles.hintBtn, { backgroundColor: hintCenturyBg, borderColor: hintCenturyBorder }]}
                  onPress={handleHintCentury}
                >
                  <Text style={[styles.hintBtnTxt, { color: hintCenturyText }]}>{t('game.hintCentury')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.hintBtn, { backgroundColor: hintDecadeBg, borderColor: hintDecadeBorder }]}
                  onPress={handleHintDecade}
                >
                  <Text style={[styles.hintBtnTxt, { color: hintDecadeText }]}>{t('game.hintDecade')}</Text>
                </TouchableOpacity>
              </View>
            )}
            <DraggableEventCard
              event={currentEvent}
              onDrop={handleDrop}
              onDragMove={handleDragMove}
              disabled={gameState !== 'playing' || paused}
              showCategory={showCategory}
            />
          </View>
        )}
      </View>

      {gameState === 'result' && (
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
          onNext={handleNextEvent}
          onShowDetails={() => setDetailVisible(true)}
        />
      )}

      {/* L9 Pack A — confetti overlay */}
      <ConfettiOverlay trigger={confettiTrigger} intensity={confettiIntensity} />

      <EventDetailModal
        visible={detailVisible}
        event={currentEvent}
        ecart={roundEcart}
        onClose={() => setDetailVisible(false)}
      />

      <PauseModal
        visible={paused}
        onResume={onResume}
        onRestart={onRestart}
        onHome={onHome}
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
  streakBadge: { backgroundColor: '#2D1A0A', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 },
  streakText: { fontSize: 12, fontWeight: '600', color: '#F6AD55' },
  perfectBadge: { backgroundColor: '#D8F0E2', borderWidth: 1, borderColor: '#0E9F6E' },
  scoreLbl: { fontSize: 10, fontWeight: '600', letterSpacing: 0.6, textAlign: 'right' },
  scoreVal: { fontSize: 18, fontWeight: '700', marginTop: 2 },
  bottomArea: { flex: 1, justifyContent: 'space-evenly', alignItems: 'center', paddingVertical: 10 },
  instructionZone: { width: '100%', paddingHorizontal: 16, alignItems: 'center' },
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
  adjBtn: { width: 38, height: 38, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  adjBtnTxt: { fontSize: 22, fontWeight: '700' },
  confirmYear: { fontSize: 30, fontWeight: '800', minWidth: 120, textAlign: 'center' },
  confirmBtns: { flexDirection: 'row', gap: 10, width: '100%' },
  changeBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  changeTxt: { fontWeight: '600' },
  confirmBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  confirmTxt: { color: '#fff', fontWeight: '700' },
  cardArea: { width: '100%', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  hintRow: { flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' },
  hintBtn: {
    borderRadius: 20, borderWidth: 0.5,
    paddingHorizontal: 14, paddingVertical: 6,
  },
  hintBtnTxt: { fontSize: 12, fontWeight: '500' },
});
