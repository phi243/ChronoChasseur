import React, { useRef, useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, StatusBar, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Timeline, { TimelineHandle } from '../components/Timeline';
import DraggableEventCard from '../components/DraggableEventCard';
import DateInputModal from '../components/DateInputModal';
import { getRandomEventFiltered, EventData, recordEventHistory } from '../utils/events';
import { calculateScore, getScoreColor, formatYearSpan, effectiveEcart } from '../utils/scoring';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import { START_YEAR, END_YEAR, formatYear } from '../constants/game';
import { scheduleCloudBackup } from '../services/cloudSyncService';
import { modeInfo } from '../constants/modes';
import { cleanFilters, withFilterLabel } from '../utils/gameFilters';
import type { WikiLang } from '../services/wikiEventsService';

import AppIcon, { IconBadge } from '../components/AppIcon';
type Props = NativeStackScreenProps<RootStackParamList, 'Duel'>;

type DuelPhase = 'playing_p1' | 'transition' | 'playing_p2' | 'round_result' | 'final';

const MAX_ROUNDS = 5;
const P1_COLOR = '#188462';
const P2_COLOR = '#C64E25';

/**
 * Duel local à 2 joueurs sur le même téléphone, 5 manches.
 * Chaque joueur place la même carte à tour de rôle (le placement du joueur 1
 * est masqué pendant le tour du joueur 2), puis on compare les écarts.
 * « À la carte » : événements filtrés (thème, siècle, pays) ; Expert : sans catégorie.
 */
export default function DuelScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const dialog = useDialog();
  const filters = cleanFilters(route.params?.filters);
  const expert = !!route.params?.expert;
  const headerLabel = withFilterLabel(t(expert ? modeInfo('expert').labelKey : 'modes.duel.name'), filters, t);
  const timelineRef = useRef<TimelineHandle>(null);

  const [currentEvent, setCurrentEvent] = useState<EventData | null>(null);
  const [phase, setPhase] = useState<DuelPhase>('playing_p1');
  const [round, setRound] = useState(1);

  const [p1Year, setP1Year] = useState<number | null>(null);
  const [p2Year, setP2Year] = useState<number | null>(null);
  const [estimatedYear, setEstimatedYear] = useState<number | null>(null);
  const [overDrop, setOverDrop] = useState(false);
  const [dateInputVisible, setDateInputVisible] = useState(false);

  const [empty, setEmpty] = useState(false);
  const [p1Total, setP1Total] = useState(0);
  const [p2Total, setP2Total] = useState(0);
  const [p1RoundScore, setP1RoundScore] = useState(0);
  const [p2RoundScore, setP2RoundScore] = useState(0);

  const playerName = (n: 1 | 2) => t(n === 1 ? 'duel.player1' : 'duel.player2');

  useEffect(() => { loadEvent(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Quitter en cours de duel demande confirmation (le score n'est pas conservé).
  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', (e) => {
      if (phase === 'final' || empty) return;
      e.preventDefault();
      dialog.confirm({
        title: t('duel.quitTitle'),
        message: t('duel.quitBody'),
        confirmText: t('multiplayer.game.quitCta'),
        destructive: true,
      }).then((ok) => { if (ok) navigation.dispatch(e.data.action); });
    });
    return sub;
  }, [navigation, phase, empty, dialog, t]);

  const resetMarker = () => {
    setEstimatedYear(null);
    setTimeout(() => timelineRef.current?.scrollToYear(1000), 100);
  };

  const loadEvent = async () => {
    const ev = await getRandomEventFiltered(filters, language as WikiLang);
    if (ev) {
      setCurrentEvent(ev);
      setP1Year(null);
      setP2Year(null);
      setPhase('playing_p1');
      setOverDrop(false);
      resetMarker();
    } else {
      // Filtre sans événement : écran explicatif plutôt qu'un chargement sans fin.
      setEmpty(true);
    }
  };

  const handleDragMove = (_x: number, y: number) => {
    if (!timelineRef.current) return;
    timelineRef.current.getLayout().then((l) => {
      setOverDrop(y >= l.y - 50 && y <= l.y + l.height + 50);
    });
  };

  const handleDrop = async (absX: number, absY: number) => {
    if (!timelineRef.current || !currentEvent) return;
    const layout = await timelineRef.current.getLayout();
    const { x, y, height, scrollX } = layout;
    if (absY >= y - 50 && absY <= y + height + 50) {
      // La frise n'est pas linéaire (chaque ère a la même largeur) : on passe
      // par la conversion de la frise elle-même.
      const year = timelineRef.current.getYearForX(absX - x + scrollX);
      const clamped = Math.min(END_YEAR, Math.max(START_YEAR, year));
      setEstimatedYear(clamped);
      timelineRef.current.scrollToYear(clamped);
    }
    setOverDrop(false);
  };

  const handleConfirmP1 = () => {
    if (estimatedYear === null) return;
    setP1Year(estimatedYear);
    setEstimatedYear(null);
    setPhase('transition');
  };

  const handleStartP2 = () => {
    resetMarker();
    setPhase('playing_p2');
  };

  const handleConfirmP2 = async () => {
    if (!currentEvent || p1Year === null || estimatedYear === null) return;
    const p2y = estimatedYear;
    setP2Year(p2y);

    const e1 = Math.abs(p1Year - currentEvent.year);
    const e2 = Math.abs(p2y - currentEvent.year);
    // Même barème qu'en solo, adapté à l'époque.
    const s1 = calculateScore(effectiveEcart(e1, currentEvent.year));
    const s2 = calculateScore(effectiveEcart(e2, currentEvent.year));

    setP1RoundScore(s1);
    setP2RoundScore(s2);
    setP1Total((p) => p + s1);
    setP2Total((p) => p + s2);
    setPhase('round_result');
    timelineRef.current?.showYears(p1Year, p2y, currentEvent.year);

    recordEventHistory(String(currentEvent.id), currentEvent._source ?? 'local', currentEvent.year, Math.min(e1, e2), 'duel')
      .catch(() => {});
  };

  const handleNextRound = () => {
    if (round >= MAX_ROUNDS) {
      setPhase('final');
      scheduleCloudBackup();
    } else {
      setRound((r) => r + 1);
      loadEvent();
    }
  };

  if (empty && (!currentEvent || phase !== 'final')) {
    return (
      <SafeAreaView style={[styles.safe, styles.center, { backgroundColor: colors.background, padding: 32 }]}>
        <Text style={[styles.finalTitle, { color: colors.text, marginBottom: 10 }]}>{t('game.noEventsTitle')}</Text>
        <Text style={{ color: colors.textDim, textAlign: 'center', marginBottom: 24 }}>{t('game.noEventsBody')}</Text>
        <TouchableOpacity style={[styles.bigBtn, { backgroundColor: colors.primaryFill, alignSelf: 'stretch' }]} onPress={() => navigation.goBack()} accessibilityRole="button">
          <Text style={styles.bigBtnTxt}>{t('common.back')}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (!currentEvent) {
    return (
      <SafeAreaView style={[styles.safe, styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{ color: colors.textDim, marginTop: 12 }}>{t('common.loading')}</Text>
      </SafeAreaView>
    );
  }

  // ===== Écran final =====
  if (phase === 'final') {
    const winner: 1 | 2 | null = p1Total > p2Total ? 1 : p2Total > p1Total ? 2 : null;
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={[styles.center, { flex: 1, padding: 24 }]}>
          <Text style={[styles.finalTitle, { color: colors.primary }]}>
            {winner ? t('duel.wins', { player: playerName(winner) }) : t('duel.tie')}
          </Text>
          <View style={{ width: '100%', gap: 14, marginBottom: 32 }}>
            {([1, 2] as const).map((n) => {
              const score = n === 1 ? p1Total : p2Total;
              const color = n === 1 ? P1_COLOR : P2_COLOR;
              return (
                <View key={n} style={[styles.finalCard, {
                  backgroundColor: colors.surface, borderColor: colors.border,
                  borderTopColor: winner === n ? color : colors.border,
                  borderTopWidth: winner === n ? 3 : 1,
                }]}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{playerName(n)}</Text>
                  <Text style={{ fontSize: 22, fontWeight: '800', color }}>
                    {score.toLocaleString()} {t('multiplayer.game.ptsSuffix')}
                  </Text>
                </View>
              );
            })}
          </View>
          <TouchableOpacity style={[styles.bigBtn, { backgroundColor: colors.primaryFill, width: '100%' }]} onPress={() => navigation.replace('Duel', { filters, expert })} accessibilityRole="button">
            <View style={styles.rowCenter}>
              <AppIcon name="refresh" size={18} color="#fff" />
              <Text style={styles.bigBtnTxt}>{t('duel.replay')}</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bigBtn, styles.ghostBtn, { borderColor: colors.border, backgroundColor: colors.surface, width: '100%' }]}
            onPress={() => navigation.popToTop()}
            accessibilityRole="button"
          >
            <Text style={[styles.bigBtnTxt, { color: colors.text }]}>{t('pause.home')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const currentPlayer: 1 | 2 = phase === 'playing_p1' || phase === 'transition' ? 1 : 2;
  const playerColor = currentPlayer === 1 ? P1_COLOR : P2_COLOR;
  const isPlaying = phase === 'playing_p1' || phase === 'playing_p2';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />

      <View style={[styles.header, { borderBottomColor: '#985D19' }]}>
        <View style={[styles.playerBadge, { borderColor: P1_COLOR }]}>
          <Text style={[styles.playerScore, { color: P1_COLOR }]}>{p1Total.toLocaleString()}</Text>
          <Text style={[styles.playerLabel, { color: colors.textDim }]}>{t('duel.p1Short')}</Text>
        </View>
        <View style={{ alignItems: 'center' }}>
          <Text style={{ color: colors.textDim, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 }} numberOfLines={1}>
            {headerLabel.toUpperCase()}
          </Text>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
            {t('duel.round', { n: round, total: MAX_ROUNDS })}
          </Text>
        </View>
        <View style={[styles.playerBadge, { borderColor: P2_COLOR, alignItems: 'flex-end' }]}>
          <Text style={[styles.playerScore, { color: P2_COLOR }]}>{p2Total.toLocaleString()}</Text>
          <Text style={[styles.playerLabel, { color: colors.textDim }]}>{t('duel.p2Short')}</Text>
        </View>
      </View>

      {/* En transition, la frise ne montre rien : le joueur 2 ne doit pas voir le choix du joueur 1. */}
      <Timeline
        ref={timelineRef}
        highlight={overDrop}
        playerYear={phase === 'round_result' ? p2Year : isPlaying ? estimatedYear : null}
        trueYear={phase === 'round_result' ? currentEvent.year : null}
        linkColor={phase === 'round_result' && p2Year !== null ? getScoreColor(effectiveEcart(Math.abs(p2Year - currentEvent.year), currentEvent.year)) : playerColor}
        showResult={phase === 'round_result'}
        allowDragMarker={isPlaying && estimatedYear !== null}
        onPlayerYearChange={(y) => setEstimatedYear(y)}
      />

      {/* Pas de ScrollView ici : il capterait le geste de glisser-déposer de la carte. */}
      <View style={styles.body}>
        {phase === 'transition' && (
          <View style={[styles.transCard, { backgroundColor: colors.surface, borderColor: P2_COLOR }]}>
            <IconBadge name="phone-portrait-outline" color={P2_COLOR} size={56} style={styles.transIcon} />
            <Text style={[styles.transTitle, { color: P2_COLOR }]}>{t('duel.turnOf', { player: playerName(2) })}</Text>
            <Text style={[styles.transSub, { color: colors.textDim }]}>{t('duel.passPhone', { player: playerName(2) })}</Text>
            <TouchableOpacity style={[styles.bigBtn, { backgroundColor: P2_COLOR, marginTop: 16, width: '100%' }]} onPress={handleStartP2} accessibilityRole="button">
              <Text style={styles.bigBtnTxt}>{t('duel.start', { player: playerName(2) })}</Text>
            </TouchableOpacity>
          </View>
        )}

        {isPlaying && (
          <>
            <View style={[styles.playerIndicator, { backgroundColor: playerColor }]}>
              <Text style={styles.playerIndicatorTxt}>{t('duel.turnOf', { player: playerName(currentPlayer) })}</Text>
            </View>

            {estimatedYear === null ? (
              <>
                <View style={[styles.dropZone, { borderColor: overDrop ? playerColor : colors.border }]}>
                  <Text style={[styles.dropTxt, { color: overDrop ? playerColor : colors.textDim }]}>
                    {overDrop ? t('game.dropHere') : t('game.dragHint')}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.keyboardBtn, { backgroundColor: colors.surface, borderColor: playerColor }]}
                  onPress={() => setDateInputVisible(true)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                >
                  <Text style={[styles.keyboardBtnTxt, { color: playerColor }]}>{t('game.enterDate.button')}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <View style={[styles.confirmBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={{ color: colors.textDim, fontSize: 11, textAlign: 'center', marginBottom: 2 }}>
                  {t('duel.selectedYear')}
                </Text>
                <Text style={[styles.confirmYear, { color: playerColor }]}>{formatYear(estimatedYear)}</Text>
                <Slider
                  style={{ width: '100%', height: 32 }}
                  minimumValue={START_YEAR}
                  maximumValue={END_YEAR}
                  step={1}
                  value={estimatedYear}
                  onValueChange={(v) => { const r = Math.round(v); setEstimatedYear(r); timelineRef.current?.scrollToYear(r); }}
                  minimumTrackTintColor={playerColor}
                  maximumTrackTintColor={colors.border}
                  thumbTintColor={playerColor}
                />
                <View style={styles.confirmBtns}>
                  <TouchableOpacity style={[styles.changeBtn, { backgroundColor: colors.background }]} onPress={() => setEstimatedYear(null)} accessibilityRole="button">
                    <Text style={{ color: colors.textDim, fontWeight: '600' }}>{t('game.changePosition')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.changeBtn, { backgroundColor: playerColor }]}
                    onPress={phase === 'playing_p1' ? handleConfirmP1 : handleConfirmP2}
                    accessibilityRole="button"
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>{t('common.confirm')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {estimatedYear === null && (
              <View style={styles.cardArea}>
                <DraggableEventCard
                  event={currentEvent}
                  onDrop={handleDrop}
                  onDragMove={handleDragMove}
                  disabled={false}
                  showCategory={!expert}
                />
              </View>
            )}
          </>
        )}

        {phase === 'round_result' && p1Year !== null && p2Year !== null && (
          <View style={{ width: '100%', gap: 10 }}>
            <Text style={[styles.resultEvent, { color: colors.text }]} numberOfLines={3}>{currentEvent.title}</Text>
            <View style={styles.duelResultRow}>
              {([1, 2] as const).map((n) => {
                const y = n === 1 ? p1Year : p2Year;
                const pts = n === 1 ? p1RoundScore : p2RoundScore;
                const color = n === 1 ? P1_COLOR : P2_COLOR;
                return (
                  <View key={n} style={[styles.duelResultCard, { borderColor: color, backgroundColor: colors.surface }]}>
                    <Text style={[styles.duelResultPlayer, { color }]}>{t(n === 1 ? 'duel.p1Short' : 'duel.p2Short')}</Text>
                    <Text style={[styles.duelResultYear, { color: colors.text }]}>{formatYear(y)}</Text>
                    <Text style={{ color, fontWeight: '700', fontSize: 16 }}>+{pts}</Text>
                    <Text style={{ color: colors.textDim, fontSize: 11 }}>
                      {t('game.gap', { value: formatYearSpan(Math.abs(y - currentEvent.year)) })}
                    </Text>
                  </View>
                );
              })}
            </View>
            <Text style={[styles.trueYear, { color: colors.primary }]}>
              {t('duel.trueYear', { year: formatYear(currentEvent.year) })}
            </Text>
            <TouchableOpacity style={[styles.bigBtn, { backgroundColor: '#985D19' }]} onPress={handleNextRound} accessibilityRole="button">
              <Text style={styles.bigBtnTxt}>
                {round >= MAX_ROUNDS ? t('game.seeResults') : t('duel.nextRound')}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <DateInputModal
        visible={dateInputVisible}
        minYear={START_YEAR}
        maxYear={END_YEAR}
        accent={playerColor}
        colors={colors}
        t={t}
        onConfirm={(y) => {
          setDateInputVisible(false);
          setEstimatedYear(y);
          timelineRef.current?.scrollToYear(y);
        }}
        onClose={() => setDateInputVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 2 },
  playerBadge: { borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minWidth: 80 },
  playerScore: { fontSize: 18, fontWeight: '800' },
  playerLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.6, marginTop: 2 },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 10, alignItems: 'center' },
  transCard: { width: '100%', borderRadius: 14, borderWidth: 2, padding: 20, alignItems: 'center' },
  transIcon: { marginBottom: 10 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  transTitle: { fontSize: 20, fontWeight: '800', marginBottom: 6, textAlign: 'center' },
  transSub: { fontSize: 13, textAlign: 'center' },
  playerIndicator: { borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6, alignSelf: 'center' },
  playerIndicatorTxt: { color: '#fff', fontWeight: '700', fontSize: 13 },
  dropZone: { width: '100%', height: 52, borderWidth: 2, borderStyle: 'dashed', borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  dropTxt: { fontSize: 14, fontWeight: '600' },
  keyboardBtn: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1 },
  keyboardBtnTxt: { fontSize: 13, fontWeight: '700' },
  confirmBox: { width: '100%', borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1 },
  confirmYear: { fontSize: 28, fontWeight: '800', marginBottom: 4 },
  confirmBtns: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 8 },
  changeBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  cardArea: { width: '100%', alignItems: 'center', marginTop: 4 },
  bigBtn: { borderRadius: 12, paddingVertical: 13, alignItems: 'center', paddingHorizontal: 16 },
  ghostBtn: { borderWidth: 1, marginTop: 10 },
  bigBtnTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
  resultEvent: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  duelResultRow: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  duelResultCard: { flex: 1, borderRadius: 12, borderWidth: 1.5, padding: 14, alignItems: 'center', gap: 4 },
  duelResultPlayer: { fontSize: 13, fontWeight: '700', letterSpacing: 0.5 },
  duelResultYear: { fontSize: 16, fontWeight: '700' },
  trueYear: { fontSize: 15, fontWeight: '800', textAlign: 'center' },
  finalTitle: { fontSize: 24, fontWeight: '800', marginBottom: 24, textAlign: 'center' },
  finalCard: { borderRadius: 12, borderWidth: 1, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
