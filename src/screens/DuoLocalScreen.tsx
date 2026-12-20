import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import EmptyState from '../components/EmptyState';
import ModeHeader from '../components/ModeHeader';
import DuelEnd from '../components/DuelEnd';
import PairBoard from '../components/PairBoard';
import FriseBoard, { type FriseCard } from '../components/FriseBoard';
import { getEventPool, recordEventHistory, type EventData } from '../utils/events';
import { buildDuoPairs, olderIndex } from '../utils/pairs';
import { formatYear } from '../constants/game';
import { modeInfo } from '../constants/modes';
import { FAMILY, INK, PLAYER_INK } from '../constants/eras';
import { Text } from '../ui/Text';
import GameFrame from '../ui/GameFrame';
import Versus from '../ui/Versus';
import { Button } from '../ui/kit';
import { play as playSound } from '../services/soundService';
import { hapticResult, hapticTap } from '../utils/modeRuntime';
import type { WikiLang } from '../services/wikiEventsService';
import { cleanFilters, withFilterLabel } from '../utils/gameFilters';
import { filterSpan, friseDuoPoints } from '../utils/scoring';

/**
 * Duel sur un seul téléphone pour les modes relatifs.
 *
 * - Avant ou après ? : 8 manches. À chaque manche, chaque joueur reçoit SA
 *   paire, de même difficulté que celle de l'adversaire : on joue à tour de
 *   rôle sous les yeux de l'autre sans pouvoir copier. Les dates se
 *   rapprochent au fil des manches. 100 points par bonne réponse.
 * - Construis ta frise : une seule frise pour deux, 12 cartes posées à tour
 *   de rôle. Plus on avance, plus une carte bien placée rapporte (20 points
 *   de plus à chaque manche, les deux joueurs à égalité). Chaque carte posée garde la couleur
 *   de son joueur.
 */

type Props = NativeStackScreenProps<RootStackParamList, 'DuoLocal'>;
type Player = 1 | 2;

const AA_ROUNDS = 8;
const FRISE_CARDS = 12;
const AA_POINTS = 100;

export default function DuoLocalScreen({ route, navigation }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const mode = route.params.mode;
  const info = modeInfo(mode);
  // « À la carte » : un thème, un siècle ou un pays.
  const filters = cleanFilters(route.params.filters);
  const modeLabel = withFilterLabel(t(info.labelKey), filters, t);

  const [loading, setLoading] = useState(true);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [correct, setCorrect] = useState<[number, number]>([0, 0]);
  const [turn, setTurn] = useState(0);           // coup joué (0-based), alterné J1 / J2
  const [finished, setFinished] = useState(false);

  // Avant ou après
  const [pairs, setPairs] = useState<[EventData, EventData][]>([]);
  const [chosen, setChosen] = useState<0 | 1 | null>(null);

  // Frise
  const [placed, setPlaced] = useState<FriseCard[]>([]);
  const [deck, setDeck] = useState<EventData[]>([]);
  const [reveal, setReveal] = useState<{ ok: boolean; index: number; points: number } | null>(null);

  const leavingRef = useRef(false);
  const totalTurns = mode === 'avantapres' ? pairs.length : Math.min(FRISE_CARDS, deck.length);
  const player: Player = (turn % 2 === 0 ? 1 : 2);
  const pColor = (p: Player) => PLAYER_INK[p - 1];
  const pName = (p: Player) => t(p === 1 ? 'duel.player1' : 'duel.player2');

  // ----- Chargement -----
  useEffect(() => {
    (async () => {
      const pool = await getEventPool({
        count: mode === 'avantapres' ? 220 : 40,
        yearMin: filters.yearMin,
        yearMax: filters.yearMax,
        category: filters.category,
        countryKey: filters.countryKey,
        lang: language as WikiLang,
      });
      if (mode === 'avantapres') {
        setPairs(buildDuoPairs(pool, AA_ROUNDS, filterSpan(filters)));
      } else if (pool.length > FRISE_CARDS) {
        // Carte de départ : l'année médiane, pour équilibrer « avant » et « après ».
        const sample = pool.slice(0, 20);
        const years = sample.map((e) => e.year).sort((a, b) => a - b);
        const median = years[Math.floor(years.length / 2)];
        const anchor = sample.reduce((best, e) => (Math.abs(e.year - median) < Math.abs(best.year - median) ? e : best), sample[0]);
        const rest = pool.filter((e) => e !== anchor);
        // Évite les années déjà présentes (placement ambigu).
        const usedYears = new Set([anchor.year]);
        const picked: EventData[] = [];
        for (const e of rest) {
          if (picked.length >= FRISE_CARDS) break;
          if (usedYears.has(e.year)) continue;
          usedYears.add(e.year);
          picked.push(e);
        }
        setPlaced([{ ev: anchor, anchor: true }]);
        setDeck(picked);
      }
      setLoading(false);
    })().catch(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- Quitter (confirmation tant que le duel n'est pas fini) -----
  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', (e) => {
      if (finished || leavingRef.current) return;
      e.preventDefault();
      dialog.confirm({
        title: t('duel.quitTitle'),
        message: t('duel.quitBody'),
        confirmText: t('multiplayer.game.quitCta'),
        destructive: true,
      }).then((ok) => { if (ok) { leavingRef.current = true; navigation.dispatch(e.data.action); } });
    });
    return sub;
  }, [navigation, finished, dialog, t]);

  const addPoints = (p: Player, pts: number, ok: boolean) => {
    setScores((s) => (p === 1 ? [s[0] + pts, s[1]] : [s[0], s[1] + pts]));
    if (ok) setCorrect((c) => (p === 1 ? [c[0] + 1, c[1]] : [c[0], c[1] + 1]));
  };

  // ----- Avant ou après -----
  const answerPair = (idx: 0 | 1) => {
    const pair = pairs[turn];
    if (!pair || chosen !== null) return;
    hapticTap();
    const ok = idx === olderIndex(pair);
    setChosen(idx);
    hapticResult(ok);
    playSound(ok ? 'success' : 'error');
    addPoints(player, ok ? AA_POINTS : 0, ok);
    const gap = Math.abs(pair[0].year - pair[1].year);
    for (const ev of pair) {
      recordEventHistory(String(ev.id), ev._source ?? 'local', ev.year, ok ? 0 : gap, 'avantapres').catch(() => {});
    }
  };

  // ----- Frise -----
  const placeCard = (slot: number) => {
    const current = deck[turn];
    if (!current || reveal) return;
    hapticTap();
    const before = placed[slot - 1]?.ev.year;
    const after = placed[slot]?.ev.year;
    const ok = (before === undefined || before <= current.year) && (after === undefined || current.year <= after);
    const card: FriseCard = { ev: current, ownerColor: pColor(player) };
    const next = [...placed, card].sort((a, b) => a.ev.year - b.ev.year);
    const pts = ok ? friseDuoPoints(turn) : 0;
    hapticResult(ok);
    playSound(ok ? 'success' : 'error');
    addPoints(player, pts, ok);
    setPlaced(next);
    setReveal({ ok, index: next.indexOf(card), points: pts });
    const lo = before ?? -Infinity;
    const hi = after ?? Infinity;
    const ecart = ok ? 0 : Math.round(current.year < lo ? lo - current.year : current.year - hi);
    recordEventHistory(String(current.id), current._source ?? 'local', current.year, ecart, 'frise').catch(() => {});
  };

  const nextTurn = useCallback(() => {
    if (turn + 1 >= totalTurns) { setFinished(true); return; }
    setTurn((v) => v + 1);
    setChosen(null);
    setReveal(null);
  }, [turn, totalTurns]);

  // ----- Rendu -----
  if (loading) {
    return <View style={[styles.center, { backgroundColor: colors.background }]}><ActivityIndicator size="large" color={colors.text} /></View>;
  }
  if (totalTurns < 2) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState
          title={t('avantApres.emptyTitle')}
          description={t('avantApres.emptyBody')}
          ctaLabel={t('common.back')}
          onCtaPress={() => { leavingRef.current = true; navigation.goBack(); }}
        />
      </View>
    );
  }

  if (finished) {
    const detail = (n: 0 | 1) => t(mode === 'avantapres' ? 'duo.correctPairs' : 'duo.correctCards', { n: correct[n], total: Math.ceil(totalTurns / 2) });
    return (
      <DuelEnd
        tint={FAMILY.compare}
        label={modeLabel}
        scores={scores}
        details={[detail(0), detail(1)]}
        onReplay={() => navigation.replace('DuoLocal', { mode, filters })}
        onHome={() => navigation.popToTop()}
      />
    );
  }

  const round = Math.floor(turn / 2) + 1;
  const rounds = Math.ceil(totalTurns / 2);
  const answered = mode === 'avantapres' ? chosen !== null : !!reveal;
  const nextPlayer: Player = player === 1 ? 2 : 1;
  const isLast = turn + 1 >= totalTurns;

  return (
    <GameFrame
      tint={FAMILY.compare}
      header={(
        <>
          <ModeHeader
            label={modeLabel}
            onQuit={() => navigation.goBack()}
            center={<Text style={styles.round} maxFontSizeMultiplier={1.25}>{t('duel.round', { n: round, total: rounds })}</Text>}
          />
          <Versus
            left={{ name: pName(1), score: scores[0], active: player === 1 }}
            right={{ name: pName(2), score: scores[1], active: player === 2 }}
          />
        </>
      )}
    >
      <View style={styles.body}>
        {mode === 'avantapres' && pairs[turn] && (
          <>
            <Text style={[styles.question, { color: colors.text }]}>{t('avantApres.question')}</Text>
            <PairBoard pair={pairs[turn]} chosen={chosen} onAnswer={answerPair} />
          </>
        )}

        {mode === 'frise' && (
          <FriseBoard
            placed={placed}
            current={deck[turn] ?? null}
            onPlace={placeCard}
            reveal={reveal ? {
              ok: reveal.ok,
              index: reveal.index,
              headline: reveal.ok
                ? t('frise.right', { n: reveal.points })
                : t('frise.wrong', { year: formatYear(placed[reveal.index].ev.year) }),
            } : null}
          />
        )}

        {answered && (
          <Button big label={isLast ? t('game.seeResults') : t('duo.handTo', { player: pName(nextPlayer) })} onPress={nextTurn} />
        )}
      </View>
    </GameFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 10, width: '100%', maxWidth: 720, alignSelf: 'center' },
  round: { color: INK, fontSize: 16, fontWeight: '700' },
  question: { fontSize: 19, lineHeight: 24, fontWeight: '800' },
});
