import { saveSession } from '../database/sessions';
import React, { useRef, useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, StatusBar, Platform } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Timeline, { TimelineHandle } from '../components/Timeline';
import DraggableEventCard from '../components/DraggableEventCard';
import ScorePopup from '../components/ScorePopup';
import { getRandomEvent, recordEventHistory, EventData } from '../utils/events';
import {
  calculateScore, applyStreakMultiplier, applyHintPenalty,
  getScoreColor, getScoreLabel,
} from '../utils/scoring';
import { fetchTodayChallenge, markTodayChallengeCompleted } from '../services/wikiEventsService';
import { useTheme } from '../theme/ThemeContext';
import { START_YEAR, END_YEAR } from '../constants/game';
import { addExperience } from '../services/levelService';
import { checkAndUnlockBadges } from '../services/badgeService';
import Slider from '@react-native-community/slider';

type Props = NativeStackScreenProps<RootStackParamList, 'Jeu'>;

const MODE_CONFIG: Record<string, {
  maxEvents: number; timerSec: number | null; label: string; color: string;
  noHint?: boolean; noCategory?: boolean;
}> = {
  marathon:   { maxEvents: 9999, timerSec: null, label: 'Marathon',      color: '#1D9E75' },
  sprint:     { maxEvents: 10,   timerSec: 90,   label: 'Sprint',        color: '#D85A30' },
  quotidien:  { maxEvents: 7,    timerSec: null,  label: 'Défi quotidien', color: '#534AB7' },
  expert:     { maxEvents: 9999, timerSec: null,  label: 'Expert',        color: '#712B13', noHint: true, noCategory: true },
  thematique: { maxEvents: 9999, timerSec: null,  label: 'Thématique',    color: '#085041' },
  siecle:     { maxEvents: 9999, timerSec: null,  label: 'Siècle ciblé',  color: '#1B5E50' },
  revision:   { maxEvents: 20,   timerSec: null,  label: 'Révision',      color: '#0C447C' },
};

function formatTime(sec: number) { return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }
function formatYear(year: number) { return year < 0 ? `${Math.abs(year)} av. J.-C.` : String(year); }
function getCenturyLabel(year: number) {
  if (year <= 0) return `${Math.ceil(Math.abs(year) / 100)}e s. av. J.-C.`;
  return `${Math.ceil(year / 100)}e siècle`;
}

export default function GameScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const modeKey = route.params?.mode ?? 'marathon';
  const filterCategory = route.params?.category;
  const filterYearMin = route.params?.yearMin;
  const filterYearMax = route.params?.yearMax;
  const config = MODE_CONFIG[modeKey] ?? MODE_CONFIG.marathon;

  const timelineRef = useRef<TimelineHandle>(null);

  const [currentEvent, setCurrentEvent] = useState<EventData | null>(null);
  const [gameState, setGameState] = useState<'playing' | 'confirming' | 'result'>('playing');
  const [overDropZone, setOverDropZone] = useState(false);
  const [estimatedYear, setEstimatedYear] = useState<number | null>(null);
  const [linkColor, setLinkColor] = useState('#1D9E75');
  const [roundScore, setRoundScore] = useState(0);
  const [roundEcart, setRoundEcart] = useState(0);
  const [roundLabel, setRoundLabel] = useState('');
  const [hintUsed, setHintUsed] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);

  const totalScoreRef = useRef(0);
  const eventsPlayedRef = useRef(0);
  const maxStreakRef = useRef(0);
  const [totalScore, setTotalScore] = useState(0);
  const [eventsPlayed, setEventsPlayed] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [timeLeft, setTimeLeft] = useState(config.timerSec ?? 0);
  const timerRunning = useRef(false);
  const dailyEventsRef = useRef<EventData[]>([]);

  // Badges / perfect counters
  const [perfectStreak, setPerfectStreak] = useState(0);
  const [perfectInSession, setPerfectInSession] = useState(0);
  const perfectStreakRef = useRef(0);
  const perfectInSessionRef = useRef(0);

  useEffect(() => {
    loadNextEvent();
    if (config.timerSec !== null) timerRunning.current = true;
    setTimeout(() => { timelineRef.current?.scrollToYear(1000); }, 300);
  }, []);

  useEffect(() => {
    if (config.timerSec === null || !timerRunning.current) return;
    if (timeLeft <= 0) { endSession(); return; }
    const t = setTimeout(() => setTimeLeft((p) => p - 1), 1000);
    return () => clearTimeout(t);
  }, [timeLeft]);

  const endSession = async () => {
    timerRunning.current = false;
    // Vérification des badges
    const unlockedBadges = await checkAndUnlockBadges({
      perfectStreak: perfectStreakRef.current,
      perfectInSession: perfectInSessionRef.current,
    });

    await saveSession(modeKey, totalScoreRef.current, eventsPlayedRef.current, maxStreakRef.current);
    if (modeKey === 'quotidien') await markTodayChallengeCompleted(totalScoreRef.current, eventsPlayedRef.current);
    navigation.replace('Resultat', {
      mode: modeKey,
      totalScore: totalScoreRef.current,
      eventsPlayed: eventsPlayedRef.current,
      maxStreak: maxStreakRef.current,
      label: config.label,
      newBadges: unlockedBadges.length > 0 ? unlockedBadges : undefined,
    });
  };

  const loadNextEvent = async () => {
    let ev: EventData | null = null;
    if (modeKey === 'quotidien') {
      if (dailyEventsRef.current.length === 0) {
        try {
          const daily = await fetchTodayChallenge();
          dailyEventsRef.current = daily.map((d) => ({ ...d, id: 0 }));
        } catch {}
      }
      const nextIndex = eventsPlayedRef.current;
      if (nextIndex < dailyEventsRef.current.length) { ev = dailyEventsRef.current[nextIndex]; } 
      else { endSession(); return; }
    } else {
      ev = await getRandomEvent({ category: filterCategory, yearMin: filterYearMin, yearMax: filterYearMax, revisionOnly: modeKey === 'revision' });
    }

    if (ev) {
      setCurrentEvent(ev);
      setGameState('playing');
      setEstimatedYear(null);
      setHintUsed(false);
      setHintVisible(false);
      setOverDropZone(false);
    }
  };

  const handleDragMove = (x: number, y: number) => {
    if (!timelineRef.current || gameState !== 'playing') return;
    timelineRef.current.getLayout().then((layout) => {
      setOverDropZone(y >= layout.y - 50 && y <= layout.y + layout.height + 50);
    });
  };

  const handleDrop = async (absX: number, absY: number) => {
    if (!timelineRef.current || !currentEvent || gameState !== 'playing') return;
    const layout = await timelineRef.current.getLayout();
    const { x, y, height, contentWidth, scrollX } = layout;
    if (absY >= y - 50 && absY <= y + height + 50) {
      const relX = absX - x + scrollX;
      const year = Math.round(START_YEAR + (relX / contentWidth) * (END_YEAR - START_YEAR));
      const clamped = Math.min(END_YEAR, Math.max(START_YEAR, year));
      setEstimatedYear(clamped);
      setGameState('confirming');
      timelineRef.current?.scrollToYear(clamped);
    }
    setOverDropZone(false);
  };

  const handleConfirm = async () => {
    if (!currentEvent || estimatedYear === null) return;
    const ecartCalc = Math.abs(estimatedYear - currentEvent.year);
    const newStreak = ecartCalc <= 20 ? streak + 1 : 0;
    const newMaxStreak = Math.max(maxStreak, newStreak);

    let score = calculateScore(ecartCalc);
    score = applyStreakMultiplier(score, newStreak);
    if (hintUsed) score = applyHintPenalty(score);

    const xpGain = Math.round(score / 10);
    await addExperience(xpGain);

    const newTotal = totalScore + score;
    const newPlayed = eventsPlayed + 1;

    totalScoreRef.current = newTotal;
    eventsPlayedRef.current = newPlayed;
    maxStreakRef.current = newMaxStreak;

    // Mise à jour perfect streak et perfect in session
    if (ecartCalc <= 5) {
      setPerfectStreak(prev => {
        const next = prev + 1;
        perfectStreakRef.current = next;
        return next;
      });
    } else {
      setPerfectStreak(0);
      perfectStreakRef.current = 0;
    }

    if (ecartCalc === 0) {
      setPerfectInSession(prev => {
        const next = prev + 1;
        perfectInSessionRef.current = next;
        return next;
      });
    }

    await recordEventHistory(String(currentEvent.id), currentEvent._source ?? 'local', currentEvent.year, ecartCalc);

    setRoundScore(score);
    setRoundEcart(ecartCalc);
    setRoundLabel(getScoreLabel(ecartCalc));
    setLinkColor(getScoreColor(ecartCalc));
    setStreak(newStreak);
    setMaxStreak(newMaxStreak);
    setTotalScore(newTotal);
    setEventsPlayed(newPlayed);
    setGameState('result');
  };

  const handleChange = () => { setGameState('playing'); setEstimatedYear(null); };

  const handleNextEvent = () => {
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

  if (!currentEvent) {
    return (
      <View style={[styles.safe, { backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: colors.text }}>Chargement des événements…</Text>
      </View>
    );
  }

  const isUrgent = config.timerSec !== null && timeLeft <= 15;
  const isLastEvent = eventsPlayed + 1 >= config.maxEvents;
  const showHintBtn = !config.noHint && !hintUsed && gameState === 'playing';
  const showCategory = !config.noCategory;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />

      <View style={[styles.header, { borderBottomColor: config.color }]}>
        <View>
          <Text style={[styles.modeLabel, { color: config.color }]}>{config.label.toUpperCase()}</Text>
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
        </View>
        <View>
          <Text style={[styles.scoreLbl, { color: colors.textDim }]}>SCORE</Text>
          <Text style={[styles.scoreVal, { color: config.color }]}>{totalScore.toLocaleString('fr-FR')}</Text>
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
                  {overDropZone ? 'Relâchez ici' : 'Glissez la carte sur la frise'}
                </Text>
              </View>
              {hintVisible && (
                <View style={styles.hintBox}>
                  <Text style={styles.hintText}>Siècle : {getCenturyLabel(currentEvent.year)}</Text>
                </View>
              )}
            </>
          )}

          {gameState === 'confirming' && estimatedYear !== null && (
            <View style={[styles.confirmBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.confirmSub, { color: colors.textDim }]}>Ajustement précis</Text>
              <Text style={{ color: colors.textDim, fontSize: 11, marginBottom: 4 }}>
                Déplacez le marqueur sur la frise ou utilisez le curseur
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
                  <Text style={[styles.changeTxt, { color: colors.textDim }]}>Changer</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: config.color }]} onPress={handleConfirm}>
                  <Text style={styles.confirmTxt}>Confirmer</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {gameState !== 'confirming' && (
          <View style={styles.cardArea}>
            {showHintBtn && (
              <TouchableOpacity style={styles.hintBtn} onPress={() => { setHintUsed(true); setHintVisible(true); }}>
                <Text style={styles.hintBtnTxt}>Indice : siècle  (−35 % du score)</Text>
              </TouchableOpacity>
            )}
            <DraggableEventCard
              event={currentEvent}
              onDrop={handleDrop}
              onDragMove={handleDragMove}
              disabled={gameState !== 'playing'}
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
          onNext={handleNextEvent}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 2,
  },
  modeLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.6 },
  counter: { fontSize: 17, fontWeight: '700', marginTop: 2 },
  headerCenter: { alignItems: 'center', gap: 4 },
  timerBadge: { backgroundColor: '#1A365D', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 5 },
  timerUrgent: { backgroundColor: '#5A1A1A' },
  timerText: { fontSize: 17, fontWeight: '700', color: '#63B3ED' },
  timerTextUrgent: { color: '#FC8181' },
  streakBadge: { backgroundColor: '#2D1A0A', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 },
  streakText: { fontSize: 12, fontWeight: '600', color: '#F6AD55' },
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
  hintBox: { marginTop: 8, backgroundColor: '#2D1A0A', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6 },
  hintText: { fontSize: 13, color: '#F6AD55', fontWeight: '500' },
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
  cardArea: { width: '100%', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  hintBtn: {
    backgroundColor: '#2D1A0A', borderRadius: 20, borderWidth: 0.5,
    borderColor: '#F2994A', paddingHorizontal: 14, paddingVertical: 6,
  },
  hintBtnTxt: { fontSize: 12, color: '#F2994A', fontWeight: '500' },
});