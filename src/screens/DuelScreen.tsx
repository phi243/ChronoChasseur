import React, { useRef, useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, SafeAreaView, StatusBar,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Timeline, { TimelineHandle } from '../components/Timeline';
import DraggableEventCard from '../components/DraggableEventCard';
import { getRandomEvent, EventData, recordEventHistory } from '../utils/events';
import { calculateScore, getScoreColor } from '../utils/scoring';
import { useTheme } from '../theme/ThemeContext';
import { START_YEAR, END_YEAR } from '../constants/game';
import Slider from '@react-native-community/slider';

type Props = NativeStackScreenProps<RootStackParamList, 'Duel'>;

type DuelPhase = 'playing_p1' | 'transition' | 'playing_p2' | 'round_result' | 'final';

const MAX_ROUNDS = 5;

export default function DuelScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const timelineRef = useRef<TimelineHandle>(null);

  const [currentEvent, setCurrentEvent] = useState<EventData | null>(null);
  const [phase, setPhase] = useState<DuelPhase>('playing_p1');
  const [round, setRound] = useState(1);

  const [p1Year, setP1Year] = useState<number | null>(null);
  const [p2Year, setP2Year] = useState<number | null>(null);
  const [estimatedYear, setEstimatedYear] = useState<number>(0);
  const [overDrop, setOverDrop] = useState(false);

  const [p1Total, setP1Total] = useState(0);
  const [p2Total, setP2Total] = useState(0);
  const [p1RoundScore, setP1RoundScore] = useState(0);
  const [p2RoundScore, setP2RoundScore] = useState(0);

  useEffect(() => { loadEvent(); }, []);

  const loadEvent = async () => {
    const ev = await getRandomEvent();
    if (ev) {
      setCurrentEvent(ev);
      setP1Year(null);
      setP2Year(null);
      setEstimatedYear(Math.round((START_YEAR + END_YEAR) / 2));
      setPhase('playing_p1');
      setOverDrop(false);
    }
  };

  const handleDragMove = (x: number, y: number) => {
    if (!timelineRef.current) return;
    timelineRef.current.getLayout().then((l) => {
      setOverDrop(y >= l.y - 50 && y <= l.y + l.height + 50);
    });
  };

  const handleDrop = async (absX: number, absY: number) => {
    if (!timelineRef.current || !currentEvent) return;
    const layout = await timelineRef.current.getLayout();
    const { x, y, height, contentWidth, scrollX } = layout;
    if (absY >= y - 50 && absY <= y + height + 50) {
      const relX = absX - x + scrollX;
      const year = Math.round(START_YEAR + (relX / contentWidth) * (END_YEAR - START_YEAR));
      setEstimatedYear(Math.min(END_YEAR, Math.max(START_YEAR, year)));
      timelineRef.current?.scrollToYear(year);
    }
    setOverDrop(false);
  };

  const handleConfirmP1 = () => {
    setP1Year(estimatedYear);
    setPhase('transition');
  };

  const handleStartP2 = () => {
    setEstimatedYear(Math.round((START_YEAR + END_YEAR) / 2));
    setPhase('playing_p2');
  };

  const handleConfirmP2 = async () => {
    if (!currentEvent || p1Year === null) return;
    const p2y = estimatedYear;
    setP2Year(p2y);

    const e1 = Math.abs(p1Year - currentEvent.year);
    const e2 = Math.abs(p2y - currentEvent.year);
    const s1 = calculateScore(e1);
    const s2 = calculateScore(e2);

    setP1RoundScore(s1);
    setP2RoundScore(s2);
    setP1Total((p) => p + s1);
    setP2Total((p) => p + s2);

    await recordEventHistory(String(currentEvent.id), currentEvent._source ?? 'local', currentEvent.year, Math.min(e1, e2));

    setPhase('round_result');
  };

  const handleNextRound = () => {
    if (round >= MAX_ROUNDS) {
      setPhase('final');
    } else {
      setRound((r) => r + 1);
      loadEvent();
    }
  };

  const formatY = (y: number) => y < 0 ? `${Math.abs(y)} av. J.-C.` : String(y);

  if (!currentEvent) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <Text style={{ color: colors.text }}>Chargement…</Text>
      </View>
    );
  }

  // Écran final
  if (phase === 'final') {
    const winner = p1Total > p2Total ? 'Joueur 1' : p2Total > p1Total ? 'Joueur 2' : 'Égalité';
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          <Text style={{ fontSize: 22, fontWeight: '700', color: '#1D9E75', marginBottom: 24 }}>
            {winner === 'Égalité' ? '🤝 Égalité !' : `🏆 ${winner} gagne !`}
          </Text>
          <View style={{ width: '100%', gap: 14, marginBottom: 32 }}>
            {[{ label: 'Joueur 1', score: p1Total }, { label: 'Joueur 2', score: p2Total }].map((p) => (
              <View key={p.label} style={[styles.finalCard, {
                backgroundColor: colors.surface, borderColor: colors.border,
                borderTopColor: p.label === winner ? '#1D9E75' : colors.border,
                borderTopWidth: p.label === winner ? 3 : 1,
              }]}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{p.label}</Text>
                <Text style={{ fontSize: 22, fontWeight: '800', color: '#1D9E75' }}>
                  {p.score.toLocaleString('fr-FR')} pts
                </Text>
              </View>
            ))}
          </View>
          <TouchableOpacity style={styles.bigBtn} onPress={() => navigation.replace('Duel')}>
            <Text style={styles.bigBtnTxt}>Rejouer</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.popToTop()} style={{ marginTop: 12 }}>
            <Text style={{ color: colors.textDim, fontSize: 14 }}>Accueil</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const currentPlayer = phase === 'playing_p1' || phase === 'transition' ? 1 : 2;
  const playerColor = currentPlayer === 1 ? '#1D9E75' : '#D85A30';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" />

      {/* Header */}
      <View style={[styles.header, { borderBottomColor: '#633806' }]}>
        <View style={[styles.playerBadge, { borderColor: '#1D9E75' }]}>
          <Text style={[styles.playerScore, { color: '#1D9E75' }]}>{p1Total.toLocaleString('fr-FR')}</Text>
          <Text style={[styles.playerLabel, { color: colors.textDim }]}>J1</Text>
        </View>
        <View style={{ alignItems: 'center' }}>
          <Text style={{ color: colors.textDim, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 }}>DUEL</Text>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>Manche {round}/{MAX_ROUNDS}</Text>
        </View>
        <View style={[styles.playerBadge, { borderColor: '#D85A30', alignItems: 'flex-end' }]}>
          <Text style={[styles.playerScore, { color: '#D85A30' }]}>{p2Total.toLocaleString('fr-FR')}</Text>
          <Text style={[styles.playerLabel, { color: colors.textDim }]}>J2</Text>
        </View>
      </View>

      <Timeline
        ref={timelineRef}
        highlight={overDrop}
        playerYear={phase === 'round_result' ? (currentPlayer === 1 ? p1Year : p2Year) : estimatedYear}
        trueYear={phase === 'round_result' ? currentEvent.year : null}
        linkColor={phase === 'round_result' ? getScoreColor(Math.abs((p1Year ?? 0) - currentEvent.year)) : playerColor}
        showResult={phase === 'round_result'}
      />

      {/* Corps selon la phase */}
      <View style={styles.body}>
        {phase === 'transition' && (
          <View style={[styles.transCard, { backgroundColor: colors.surface, borderColor: '#D85A30' }]}>
            <Text style={[styles.transTitle, { color: '#D85A30' }]}>Au tour du Joueur 2</Text>
            <Text style={[styles.transSub, { color: colors.textDim }]}>Joueur 1 a choisi — ne regardez pas !</Text>
            <TouchableOpacity style={[styles.bigBtn, { backgroundColor: '#D85A30', marginTop: 16, width: '100%' }]} onPress={handleStartP2}>
              <Text style={styles.bigBtnTxt}>Joueur 2 — Commencer</Text>
            </TouchableOpacity>
          </View>
        )}

        {(phase === 'playing_p1' || phase === 'playing_p2') && (
          <>
            <View style={[styles.playerIndicator, { backgroundColor: playerColor }]}>
              <Text style={styles.playerIndicatorTxt}>
                Tour du Joueur {phase === 'playing_p1' ? '1' : '2'}
              </Text>
            </View>
            <View style={[styles.dropZone, { borderColor: colors.border }, overDrop && { borderColor: playerColor, backgroundColor: 'rgba(255,255,255,0.05)' }]}>
              <Text style={[styles.dropTxt, { color: colors.textDim }, overDrop && { color: playerColor }]}>
                {overDrop ? 'Relâchez ici' : 'Glissez la carte sur la frise'}
              </Text>
            </View>
            {estimatedYear !== null && (
              <View style={{ width: '100%', paddingTop: 6 }}>
                <Text style={{ color: colors.textDim, fontSize: 11, textAlign: 'center', marginBottom: 4 }}>
                  Année sélectionnée : <Text style={{ color: playerColor, fontWeight: '700' }}>{formatY(estimatedYear)}</Text>
                </Text>
                <Slider
                  style={{ width: '100%', height: 32 }}
                  minimumValue={START_YEAR}
                  maximumValue={END_YEAR}
                  step={1}
                  value={estimatedYear}
                  onValueChange={(v) => { setEstimatedYear(Math.round(v)); timelineRef.current?.scrollToYear(Math.round(v)); }}
                  minimumTrackTintColor={playerColor}
                  maximumTrackTintColor={colors.border}
                  thumbTintColor={playerColor}
                />
                <TouchableOpacity
                  style={[styles.bigBtn, { backgroundColor: playerColor, marginTop: 8 }]}
                  onPress={phase === 'playing_p1' ? handleConfirmP1 : handleConfirmP2}
                >
                  <Text style={styles.bigBtnTxt}>Confirmer</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}

        {phase === 'round_result' && p1Year !== null && p2Year !== null && (
          <View style={{ width: '100%', gap: 10 }}>
            <View style={styles.duelResultRow}>
              <View style={[styles.duelResultCard, { borderColor: '#1D9E75', backgroundColor: colors.surface }]}>
                <Text style={[styles.duelResultPlayer, { color: '#1D9E75' }]}>J1</Text>
                <Text style={[styles.duelResultYear, { color: colors.text }]}>{formatY(p1Year)}</Text>
                <Text style={{ color: '#1D9E75', fontWeight: '700', fontSize: 16 }}>+{p1RoundScore}</Text>
                <Text style={{ color: colors.textDim, fontSize: 11 }}>
                  écart {Math.abs(p1Year - currentEvent.year)} ans
                </Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text style={{ color: colors.textDim, fontSize: 20, fontWeight: '700' }}>VS</Text>
                <Text style={{ color: '#1D9E75', fontSize: 11, marginTop: 4 }}>
                  Vrai : {formatY(currentEvent.year)}
                </Text>
              </View>
              <View style={[styles.duelResultCard, { borderColor: '#D85A30', backgroundColor: colors.surface }]}>
                <Text style={[styles.duelResultPlayer, { color: '#D85A30' }]}>J2</Text>
                <Text style={[styles.duelResultYear, { color: colors.text }]}>{formatY(p2Year)}</Text>
                <Text style={{ color: '#D85A30', fontWeight: '700', fontSize: 16 }}>+{p2RoundScore}</Text>
                <Text style={{ color: colors.textDim, fontSize: 11 }}>
                  écart {Math.abs(p2Year - currentEvent.year)} ans
                </Text>
              </View>
            </View>
            <TouchableOpacity style={[styles.bigBtn, { backgroundColor: '#633806' }]} onPress={handleNextRound}>
              <Text style={styles.bigBtnTxt}>
                {round >= MAX_ROUNDS ? 'Voir les résultats' : 'Manche suivante'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Carte draggable */}
      {(phase === 'playing_p1' || phase === 'playing_p2') && (
        <View style={styles.cardArea}>
          <DraggableEventCard
            event={currentEvent}
            onDrop={handleDrop}
            onDragMove={handleDragMove}
            disabled={false}
            showCategory={true}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 2 },
  playerBadge: { borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minWidth: 80 },
  playerScore: { fontSize: 18, fontWeight: '800' },
  playerLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.6, marginTop: 2 },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 12, justifyContent: 'flex-start', gap: 10 },
  transCard: { borderRadius: 14, borderWidth: 2, padding: 20, alignItems: 'center' },
  transTitle: { fontSize: 20, fontWeight: '800', marginBottom: 6 },
  transSub: { fontSize: 13, textAlign: 'center' },
  playerIndicator: { borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6, alignSelf: 'center' },
  playerIndicatorTxt: { color: '#fff', fontWeight: '700', fontSize: 13 },
  dropZone: { height: 52, borderWidth: 2, borderStyle: 'dashed', borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  dropTxt: { fontSize: 14, fontWeight: '600' },
  bigBtn: { backgroundColor: '#1D9E75', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  bigBtnTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
  duelResultRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  duelResultCard: { flex: 1, borderRadius: 12, borderWidth: 1.5, padding: 14, alignItems: 'center', gap: 4 },
  duelResultPlayer: { fontSize: 13, fontWeight: '700', letterSpacing: 0.5 },
  duelResultYear: { fontSize: 16, fontWeight: '700' },
  cardArea: { position: 'absolute', bottom: '10%', left: 0, right: 0, alignItems: 'center' },
  finalCard: { borderRadius: 12, borderWidth: 1, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});