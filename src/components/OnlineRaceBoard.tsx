import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import Notice from './Notice';
import ModeHeader from './ModeHeader';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { formatYear } from '../constants/game';
import { INK } from '../constants/eras';
import { ERROR_SECONDS, calculateScore, effectiveEcart, errorMargin } from '../utils/scoring';
import { Text } from '../ui/Text';
import { Button } from '../ui/kit';
import DateDesk from '../ui/DateDesk';
import EventFiche from '../ui/EventFiche';
import Fiche from '../ui/Fiche';
import Versus from '../ui/Versus';
import { play as playSound } from '../services/soundService';
import { hapticResult } from '../utils/modeRuntime';
import type { MultiplayerEvent } from '../services/multiplayerEventsService';
import type { RaceState } from '../services/multiplayerGameService';

/**
 * Course en ligne : les deux joueurs placent EN MÊME TEMPS les mêmes cartes,
 * chacun à son rythme, pendant RACE_SECONDS. Chaque carte placée rapporte les
 * points du barème habituel, une réponse hors marge coûte 10 secondes ; la progression de l'adversaire (cartes, score)
 * s'affiche en direct. À la fin du chrono ou des cartes, le joueur a fini.
 */

const RESULT_MS = 2200;
const START_AT = 1000;

export default function OnlineRaceBoard({
  events, mine, opp, raceSeconds, span, names, onPlace, onFinish, onQuit,
}: {
  events: MultiplayerEvent[];
  mine: RaceState;
  opp: RaceState;
  raceSeconds: number;
  /** Durée de la période choisie (un siècle), ou null. */
  span: number | null;
  names: { me: string; opp: string };
  /** Envoie un placement (index de la carte, année proposée, points). */
  onPlace: (index: number, guessedYear: number, points: number) => Promise<void>;
  /** Fin de MA course (chrono écoulé ou toutes les cartes posées). */
  onFinish: () => void;
  onQuit: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const [startedAt] = useState(Date.now());
  /** Secondes perdues sur des réponses hors marge. */
  const [lost, setLost] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [year, setYear] = useState(START_AT);
  const [sending, setSending] = useState(false);
  const [last, setLast] = useState<{ points: number; truth: number } | null>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  const left = Math.max(0, raceSeconds - lost - Math.floor((now - startedAt) / 1000));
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

  const confirm = async () => {
    if (!current || sending || left <= 0) return;
    const ecart = Math.abs(year - current.year);
    const missed = ecart > errorMargin({ year: current.year, span });
    const points = missed ? 0 : calculateScore(effectiveEcart(ecart, current.year));
    setSending(true);
    try {
      await onPlace(index, year, points);
      hapticResult(ecart <= 20);
      playSound(points >= 650 ? 'success' : points <= 50 ? 'error' : 'click');
      setLast({ points, truth: current.year });
      if (missed) setLost((v) => v + ERROR_SECONDS);
      setYear(START_AT);
    } catch {
      // Le coup n'est pas parti : le joueur peut réessayer.
    } finally {
      setSending(false);
    }
  };

  const done = mine.done || allPlaced || left <= 0;
  const progress = (n: number) => `${Math.min(n, events.length)} / ${events.length}`;

  return (
    <DateDesk
      year={year}
      onYear={setYear}
      enabled={!done && !sending}
      header={(
        <>
          <ModeHeader
            label={t('multiplayer.modeRace')}
            onQuit={onQuit}
            center={(
              <View style={[styles.timer, left <= 15 && styles.timerUrgent]} accessible accessibilityLabel={t('game.timeLeft', { n: left })}>
                <Text style={styles.timerTxt} maxFontSizeMultiplier={1.2}>{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</Text>
              </View>
            )}
          />
          <Versus
            left={{ name: names.me, score: mine.score, info: progress(index), active: !done }}
            right={{ name: names.opp, score: opp.score, info: opp.done ? t('multiplayer.race.oppDone') : progress(opp.placements.length), active: !opp.done }}
          />
        </>
      )}
      actions={done ? null : (
        <Button big kind="stamp" icon="stamp" label={t('game.stamp', { year: formatYear(year) })} onPress={confirm} busy={sending} style={styles.flex} />
      )}
    >
      {last && (
        <Notice
          ok={last.points > 0}
          text={last.points > 0
            ? t('multiplayer.race.last', { pts: last.points, truth: formatYear(last.truth) })
            : t('multiplayer.race.lastMissed', { s: ERROR_SECONDS, truth: formatYear(last.truth) })}
        />
      )}
      {done ? (
        <Fiche>
          <Text style={[styles.doneTitle, { color: colors.text }]}>{t('multiplayer.race.youDone', { pts: mine.score })}</Text>
          <Text style={[styles.doneTxt, { color: colors.text }]}>{opp.done ? t('multiplayer.race.computing') : t('multiplayer.race.waitOpp')}</Text>
        </Fiche>
      ) : current ? (
        <EventFiche key={`${current.id}${index}`} event={current} cote={progress(index + 1)} />
      ) : null}
    </DateDesk>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  timer: { backgroundColor: INK, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 3 },
  timerUrgent: { backgroundColor: '#B92C1C' },
  timerTxt: { color: '#FFFFFF', fontSize: 21, fontWeight: '800' },
  doneTitle: { fontSize: 21, lineHeight: 26, fontWeight: '800' },
  doneTxt: { fontSize: 16, lineHeight: 22, marginTop: 6 },
});
