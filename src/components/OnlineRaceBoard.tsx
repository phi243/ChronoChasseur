import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Slider from '@react-native-community/slider';
import Timeline, { TimelineHandle } from './Timeline';
import DraggableEventCard from './DraggableEventCard';
import DateInputModal from './DateInputModal';
import AppIcon from './AppIcon';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { START_YEAR, END_YEAR, formatYear } from '../constants/game';
import { calculateScore, effectiveEcart } from '../utils/scoring';
import { play as playSound } from '../services/soundService';
import { hapticResult } from '../utils/modeRuntime';
import type { MultiplayerEvent } from '../services/multiplayerEventsService';
import type { RaceState } from '../services/multiplayerGameService';

/**
 * Course en ligne : les deux joueurs placent EN MÊME TEMPS les mêmes cartes,
 * chacun à son rythme, pendant RACE_SECONDS. Chaque carte placée rapporte les
 * points du barème habituel ; la progression de l'adversaire (cartes, score)
 * s'affiche en direct. À la fin du chrono ou des cartes, le joueur a fini.
 */

const RESULT_MS = 1400;

export default function OnlineRaceBoard({
  events, mine, opp, raceSeconds, onPlace, onFinish,
}: {
  events: MultiplayerEvent[];
  mine: RaceState;
  opp: RaceState;
  raceSeconds: number;
  /** Envoie un placement (index de la carte, année proposée, points). */
  onPlace: (index: number, guessedYear: number, points: number) => Promise<void>;
  /** Fin de MA course (chrono écoulé ou toutes les cartes posées). */
  onFinish: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const timelineRef = useRef<TimelineHandle>(null);
  const [startedAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [pendingYear, setPendingYear] = useState<number | null>(null);
  const [overDrop, setOverDrop] = useState(false);
  const [dateInput, setDateInput] = useState(false);
  const [sending, setSending] = useState(false);
  const [last, setLast] = useState<{ points: number; truth: number } | null>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  const left = Math.max(0, raceSeconds - Math.floor((now - startedAt) / 1000));
  const index = mine.placements.length;
  const current = events[index] ?? null;
  const allPlaced = index >= events.length;

  // Fin de MA course : une seule fois.
  useEffect(() => {
    if (finishedRef.current || mine.done) return;
    if (left <= 0 || allPlaced) {
      finishedRef.current = true;
      onFinish();
    }
  }, [left, allPlaced, mine.done, onFinish]);

  // Résultat de la carte précédente : affiché un court instant.
  useEffect(() => {
    if (!last) return;
    const tm = setTimeout(() => setLast(null), RESULT_MS);
    return () => clearTimeout(tm);
  }, [last]);

  const propose = useCallback((year: number) => {
    const y = Math.min(END_YEAR, Math.max(START_YEAR, year));
    setPendingYear(y);
    timelineRef.current?.scrollToYear(y);
  }, []);

  const confirm = async () => {
    if (pendingYear === null || !current || sending || left <= 0) return;
    const ecart = Math.abs(pendingYear - current.year);
    const points = calculateScore(effectiveEcart(ecart, current.year));
    setSending(true);
    try {
      await onPlace(index, pendingYear, points);
      hapticResult(ecart <= 20);
      playSound(points >= 650 ? 'success' : points <= 50 ? 'error' : 'click');
      setLast({ points, truth: current.year });
      setPendingYear(null);
    } catch {
      // Le coup n'est pas parti : le joueur peut réessayer.
    } finally {
      setSending(false);
    }
  };

  const onDrop = async (x: number, y: number) => {
    setOverDrop(false);
    const tl = timelineRef.current;
    if (!tl) return;
    const l = await tl.getLayout();
    if (y < l.y - 50 || y > l.y + l.height + 50) return;
    propose(tl.getYearForX(x - l.x + l.scrollX));
  };

  const urgent = left <= 15;
  const done = mine.done || allPlaced || left <= 0;

  return (
    <View style={styles.wrap}>
      {/* Chrono et progression des deux joueurs */}
      <View style={styles.raceRow}>
        <View style={[styles.timer, { backgroundColor: urgent ? '#C0392B' : '#1B2A44' }]}>
          <Text style={styles.timerTxt}>{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</Text>
        </View>
        <View style={styles.progressCol}>
          <Text style={[styles.progressTxt, { color: colors.text }]}>
            {t('multiplayer.race.you', { n: Math.min(index, events.length), total: events.length, pts: mine.score })}
          </Text>
          <Text style={[styles.progressTxt, { color: colors.textDim }]}>
            {t('multiplayer.race.opp', { n: opp.placements.length, total: events.length, pts: opp.score })}
            {opp.done ? ` · ${t('multiplayer.race.oppDone')}` : ''}
          </Text>
        </View>
      </View>

      <Timeline
        ref={timelineRef}
        highlight={overDrop}
        playerYear={pendingYear}
        allowDragMarker={pendingYear !== null}
        onPlayerYearChange={(y) => setPendingYear(y)}
      />

      {last && (
        <View style={[styles.lastBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.lastTxt, { color: colors.text }]}>
            {t('multiplayer.race.last', { pts: last.points, truth: formatYear(last.truth) })}
          </Text>
        </View>
      )}

      <View style={styles.cardZone}>
        {done ? (
          <View style={[styles.doneBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <AppIcon name="flag-outline" size={28} color={colors.primary} />
            <Text style={[styles.doneTitle, { color: colors.text }]}>{t('multiplayer.race.youDone', { pts: mine.score })}</Text>
            <Text style={[styles.doneSub, { color: colors.textDim }]}>
              {opp.done ? t('multiplayer.race.computing') : t('multiplayer.race.waitOpp')}
            </Text>
          </View>
        ) : pendingYear !== null ? (
          <View style={[styles.confirmBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.yearRow}>
              <TouchableOpacity style={[styles.adjBtn, { backgroundColor: colors.background }]} onPress={() => propose(pendingYear - 1)} accessibilityLabel="-1" accessibilityRole="button">
                <Text style={[styles.adjTxt, { color: colors.text }]}>{'−'}</Text>
              </TouchableOpacity>
              <Text style={[styles.year, { color: colors.primary }]}>{formatYear(pendingYear)}</Text>
              <TouchableOpacity style={[styles.adjBtn, { backgroundColor: colors.background }]} onPress={() => propose(pendingYear + 1)} accessibilityLabel="+1" accessibilityRole="button">
                <Text style={[styles.adjTxt, { color: colors.text }]}>+</Text>
              </TouchableOpacity>
            </View>
            <Slider
              style={{ width: '100%', height: 32 }}
              minimumValue={START_YEAR}
              maximumValue={END_YEAR}
              step={1}
              value={pendingYear}
              onValueChange={(v) => propose(Math.round(v))}
              minimumTrackTintColor={colors.primary}
              maximumTrackTintColor={colors.border}
              thumbTintColor={colors.primary}
            />
            <View style={styles.btns}>
              <TouchableOpacity style={[styles.btn, { backgroundColor: colors.background }]} onPress={() => setPendingYear(null)} accessibilityRole="button">
                <Text style={{ color: colors.textDim, fontWeight: '600' }}>{t('game.changePosition')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, { backgroundColor: colors.primaryFill, opacity: sending ? 0.6 : 1 }]} onPress={confirm} disabled={sending} accessibilityRole="button">
                <Text style={{ color: '#fff', fontWeight: '700' }}>{t('common.confirm')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : current ? (
          <>
            <TouchableOpacity
              style={[styles.keyboardBtn, { backgroundColor: colors.surface, borderColor: colors.primary }]}
              onPress={() => setDateInput(true)}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <Text style={[styles.keyboardTxt, { color: colors.primary }]}>{t('game.enterDate.button')}</Text>
            </TouchableOpacity>
            <View style={{ width: '100%' }}>
              <DraggableEventCard
                key={String(current.id) + index}
                event={current as any}
                onDrop={onDrop}
                onDragMove={(_x, y) => {
                  timelineRef.current?.getLayout().then((l) => setOverDrop(y >= l.y - 50 && y <= l.y + l.height + 50));
                }}
                disabled={sending}
              />
            </View>
          </>
        ) : null}
      </View>

      <DateInputModal
        visible={dateInput}
        minYear={START_YEAR}
        maxYear={END_YEAR}
        accent={colors.primaryFill}
        colors={colors}
        t={t}
        onConfirm={(y) => { setDateInput(false); propose(y); }}
        onClose={() => setDateInput(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  raceRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  timer: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6 },
  timerTxt: { color: '#fff', fontSize: 18, fontWeight: '800' },
  progressCol: { flex: 1, gap: 2 },
  progressTxt: { fontSize: 13, fontWeight: '700' },
  lastBox: { alignSelf: 'center', marginTop: 6, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 6 },
  lastTxt: { fontSize: 13, fontWeight: '700' },
  cardZone: { flex: 1, padding: 16, justifyContent: 'center', alignItems: 'center', gap: 12 },
  keyboardBtn: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1 },
  keyboardTxt: { fontSize: 13, fontWeight: '700' },
  confirmBox: { width: '100%', maxWidth: 520, borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1 },
  yearRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 6 },
  adjBtn: { width: 44, height: 44, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  adjTxt: { fontSize: 22, fontWeight: '700' },
  year: { fontSize: 28, fontWeight: '800', minWidth: 120, textAlign: 'center' },
  btns: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 8 },
  btn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  doneBox: { width: '100%', maxWidth: 520, borderRadius: 14, borderWidth: 1, padding: 20, alignItems: 'center', gap: 8 },
  doneTitle: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  doneSub: { fontSize: 13, textAlign: 'center' },
});
