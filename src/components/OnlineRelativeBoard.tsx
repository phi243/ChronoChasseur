import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import PairBoard from './PairBoard';
import FriseBoard, { type FriseCard } from './FriseBoard';
import AppIcon from './AppIcon';
import { olderIndex } from '../utils/pairs';
import { formatYear } from '../constants/game';
import { play as playSound } from '../services/soundService';
import { hapticResult, hapticTap } from '../utils/modeRuntime';
import type { GameState } from '../services/multiplayerGameService';

/**
 * Partie en ligne des modes relatifs, au tour par tour :
 *   - Avant ou après ? : à chaque tour, le joueur actif répond à SA paire
 *     (l'adversaire la voit, sans pouvoir jouer). 100 points par bonne réponse.
 *   - Construis ta frise : une frise commune ; le joueur actif pose la carte
 *     du tour. 10 points par carte déjà posée si elle est bien placée.
 * Le coup est envoyé tel quel (`guessedYear` = carte choisie ou emplacement).
 */

const ME_COLOR = '#188462';
const OPP_COLOR = '#C64E25';
const AA_POINTS = 100;
const REVEAL_MS = 1800;

export default function OnlineRelativeBoard({
  gameState, role, onSubmit,
}: {
  gameState: GameState;
  role: 'host' | 'guest';
  onSubmit: (eventIndex: number, guessed: number, correct: boolean, points: number) => Promise<void>;
}) {
  const { colors } = useTheme();
  const t = useT();
  const kind = gameState.kind;
  const turn = gameState.currentTurn;
  const myTurn = gameState.activePlayer === role;
  const oppRole = role === 'host' ? 'guest' : 'host';

  // Coup local en attente de confirmation du serveur / affichage du résultat.
  const [local, setLocal] = useState<{ turn: number; choice: number; ok: boolean; points: number } | null>(null);
  const [sending, setSending] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Dernier coup joué (par l'un ou l'autre) : affiché brièvement.
  const lastMove = useMemo(() => {
    const all = [
      ...(gameState.placements?.host ?? []).map((p) => ({ ...p, by: 'host' as const })),
      ...(gameState.placements?.guest ?? []).map((p) => ({ ...p, by: 'guest' as const })),
    ];
    return all.sort((a, b) => b.eventIndex - a.eventIndex)[0] ?? null;
  }, [gameState.placements]);

  // Frise : révélation du dernier coup. Le mien reste affiché jusqu'à « Continuer » ;
  // celui de l'adversaire s'affiche quelques instants avant mon tour.
  const [shownMove, setShownMove] = useState<number | null>(null);
  useEffect(() => {
    if (!lastMove) return;
    setShownMove(lastMove.eventIndex);
    if (lastMove.by === role) return;
    if (kind === 'frise') setSending(false); // l'adversaire a joué : mon coup précédent est clos
    const tm = setTimeout(() => setShownMove(null), REVEAL_MS);
    return () => clearTimeout(tm);
  }, [lastMove?.eventIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  const play = async (eventIndex: number, choice: number, ok: boolean, points: number) => {
    if (!myTurn || sending) return;
    hapticTap();
    setSending(true);
    setLocal({ turn, choice, ok, points });
    hapticResult(ok);
    playSound(ok ? 'success' : 'error');
    try {
      await onSubmit(eventIndex, choice, ok, points);
    } catch {
      setLocal(null);
      setSending(false);
    }
    // La réponse reste affichée : le joueur lit les cartes et continue quand il veut.
  };

  const dismiss = () => { setLocal(null); setSending(false); };

  // ===== Avant ou après =====
  if (kind === 'avantapres') {
    // Pendant la révélation, on garde la paire jouée à l'écran.
    const shownTurn = local ? local.turn : turn;
    const pair = gameState.events.slice(shownTurn * 2, shownTurn * 2 + 2) as any;
    if (pair.length < 2) return null;
    const oppLast = (gameState.placements?.[oppRole] ?? []).slice(-1)[0];
    const showOppResult = myTurn && !local && oppLast && oppLast.eventIndex === turn - 1;
    return (
      <View style={styles.wrap}>
        <Text style={[styles.question, { color: colors.text }]}>
          {local || myTurn ? t('avantApres.question') : t('duo.oppAnswering')}
        </Text>
        {showOppResult && (
          <View style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <AppIcon name={oppLast.correct ? 'checkmark-circle' : 'close-circle'} size={16} color={oppLast.correct ? colors.success : colors.danger} />
            <Text style={[styles.bannerTxt, { color: colors.textDim }]}>
              {oppLast.passed ? t('multiplayer.game.turnPassed') : oppLast.correct ? t('duo.oppRight', { n: oppLast.points }) : t('duo.oppWrong')}
            </Text>
          </View>
        )}
        <PairBoard
          pair={pair}
          chosen={local ? (local.choice as 0 | 1) : null}
          disabled={!myTurn || !!local}
          onAnswer={(idx) => {
            const ok = idx === olderIndex(pair);
            play(turn * 2 + idx, idx, ok, ok ? AA_POINTS : 0);
          }}
        />
        {local && (
          <>
            <Text style={[styles.feedback, { color: local.ok ? colors.success : colors.danger }]}>
              {local.ok ? t('avantApres.right', { n: local.points }) : t('avantApres.wrong', { gap: Math.abs(pair[0].year - pair[1].year) })}
            </Text>
            <TouchableOpacity style={[styles.continueBtn, { backgroundColor: ME_COLOR }]} onPress={dismiss} activeOpacity={0.85} accessibilityRole="button">
              <Text style={styles.continueTxt}>{t('gallery.continue')}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    );
  }

  // ===== Construis ta frise =====
  const hostIdx = new Set((gameState.placements?.host ?? []).map((p) => p.eventIndex));
  const mine = role === 'host' ? hostIdx : new Set((gameState.placements?.guest ?? []).map((p) => p.eventIndex));
  const placedCount = Math.min(turn, gameState.events.length - 1);
  const placed: FriseCard[] = [
    { ev: gameState.events[0] as any, anchor: true },
    ...gameState.events.slice(1, placedCount + 1).map((ev, i) => ({
      ev: ev as any,
      ownerColor: mine.has(i + 1) ? ME_COLOR : OPP_COLOR,
    })),
  ].sort((a, b) => a.ev.year - b.ev.year);
  const current = gameState.events[turn + 1] ?? null;

  const revealCard = shownMove !== null ? gameState.events[shownMove] : null;
  const revealIndex = revealCard ? placed.findIndex((c) => c.ev === (revealCard as any)) : -1;
  const revealMove = shownMove !== null && lastMove ? lastMove : null;
  const reveal = revealMove && revealIndex >= 0 ? {
    ok: revealMove.correct,
    index: revealIndex,
    headline: revealMove.passed
      ? t('multiplayer.game.turnPassed')
      : revealMove.by === role
      ? (revealMove.correct ? t('frise.right', { n: revealMove.points }) : t('frise.wrong', { year: formatYear(revealCard!.year) }))
      : (revealMove.correct ? t('duo.oppPlacedRight', { n: revealMove.points }) : t('duo.oppPlacedWrong', { year: formatYear(revealCard!.year) })),
    action: revealMove.by === role ? { label: t('gallery.continue'), onPress: () => { setShownMove(null); setSending(false); } } : undefined,
  } : null;

  return (
    <View style={styles.wrap}>
      <FriseBoard
        placed={placed}
        current={current as any}
        color={myTurn ? ME_COLOR : OPP_COLOR}
        disabled={!myTurn || sending}
        waitingLabel={t('duo.oppPlacing')}
        reveal={reveal}
        onPlace={(slot) => {
          if (!current) return;
          const before = placed[slot - 1]?.ev.year;
          const after = placed[slot]?.ev.year;
          const ok = (before === undefined || before <= current.year) && (after === undefined || current.year <= after);
          play(turn + 1, slot, ok, ok ? 10 * placed.length : 0);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, gap: 10, width: '100%', maxWidth: 620, alignSelf: 'center' },
  question: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  bannerTxt: { fontSize: 12, fontWeight: '600' },
  feedback: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  continueBtn: { borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  continueTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
