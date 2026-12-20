import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import AppIcon from '../components/AppIcon';
import PairBoard from '../components/PairBoard';
import FriseBoard, { type FriseCard } from '../components/FriseBoard';
import { getEventPool, recordEventHistory, type EventData } from '../utils/events';
import { buildDuoPairs, olderIndex } from '../utils/pairs';
import { formatYear } from '../constants/game';
import { modeInfo } from '../constants/modes';
import { play as playSound } from '../services/soundService';
import { hapticResult, hapticTap } from '../utils/modeRuntime';
import type { WikiLang } from '../services/wikiEventsService';
import { cleanFilters, withFilterLabel } from '../utils/gameFilters';

/**
 * Duel sur un seul téléphone pour les modes relatifs.
 *
 * - Avant ou après ? : 8 manches. À chaque manche, chaque joueur reçoit SA
 *   paire, de même difficulté que celle de l'adversaire : on joue à tour de
 *   rôle sous les yeux de l'autre sans pouvoir copier. Les dates se
 *   rapprochent au fil des manches. 100 points par bonne réponse.
 * - Construis ta frise : une seule frise pour deux, 12 cartes posées à tour
 *   de rôle. Plus la frise est longue, plus une carte bien placée rapporte
 *   (10 points par carte déjà posée). Chaque carte posée garde la couleur
 *   de son joueur.
 */

type Props = NativeStackScreenProps<RootStackParamList, 'DuoLocal'>;
type Player = 1 | 2;

const P1_COLOR = '#188462';
const P2_COLOR = '#C64E25';
const AA_ROUNDS = 8;
const FRISE_CARDS = 12;
const AA_POINTS = 100;

export default function DuoLocalScreen({ route, navigation }: Props) {
  const { colors, theme, accent } = useTheme();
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
  const pColor = (p: Player) => (p === 1 ? P1_COLOR : P2_COLOR);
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
        setPairs(buildDuoPairs(pool, AA_ROUNDS));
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
    const pts = ok ? 10 * placed.length : 0;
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
    return (
      <SafeAreaView style={[styles.safe, styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={info.color} />
      </SafeAreaView>
    );
  }
  if (totalTurns < 2) {
    return (
      <SafeAreaView style={[styles.safe, styles.center, { backgroundColor: colors.background, padding: 32 }]}>
        <AppIcon name="cloud-download-outline" size={44} color={info.color} />
        <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('avantApres.emptyTitle')}</Text>
        <Text style={[styles.emptyBody, { color: colors.textDim }]}>{t('avantApres.emptyBody')}</Text>
        <TouchableOpacity style={[styles.bigBtn, { backgroundColor: info.color }]} onPress={() => { leavingRef.current = true; navigation.goBack(); }} accessibilityRole="button">
          <Text style={styles.bigBtnTxt}>{t('common.back')}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (finished) {
    const winner: Player | null = scores[0] > scores[1] ? 1 : scores[1] > scores[0] ? 2 : null;
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={[styles.center, { flex: 1, padding: 24 }]}>
          <Text style={[styles.overline, { color: accent(info.color) }]}>{modeLabel.toUpperCase()}</Text>
          <Text style={[styles.finalTitle, { color: colors.text }]}>
            {winner ? t('duel.wins', { player: pName(winner) }) : t('duel.tie')}
          </Text>
          <View style={{ width: '100%', gap: 12, marginBottom: 28 }}>
            {([1, 2] as const).map((n) => (
              <View key={n} style={[styles.finalCard, {
                backgroundColor: colors.surface, borderColor: winner === n ? pColor(n) : colors.border,
                borderWidth: winner === n ? 2 : 1,
              }]}>
                <View>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{pName(n)}</Text>
                  <Text style={{ fontSize: 12, color: colors.textDim, marginTop: 2 }}>
                    {t(mode === 'avantapres' ? 'duo.correctPairs' : 'duo.correctCards', { n: correct[n - 1], total: Math.ceil(totalTurns / 2) })}
                  </Text>
                </View>
                <Text style={{ fontSize: 22, fontWeight: '800', color: pColor(n) }}>
                  {scores[n - 1].toLocaleString()} {t('multiplayer.game.ptsSuffix')}
                </Text>
              </View>
            ))}
          </View>
          <TouchableOpacity style={[styles.bigBtn, { backgroundColor: info.color, width: '100%' }]} onPress={() => navigation.replace('DuoLocal', { mode, filters })} accessibilityRole="button">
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

  const round = Math.floor(turn / 2) + 1;
  const rounds = Math.ceil(totalTurns / 2);
  const answered = mode === 'avantapres' ? chosen !== null : !!reveal;
  const nextPlayer: Player = player === 1 ? 2 : 1;
  const isLast = turn + 1 >= totalTurns;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />

      {/* Scores : le joueur dont c'est le tour est encadré */}
      <View style={[styles.header, { borderBottomColor: info.color }]}>
        {([1, 2] as const).map((n) => (
          <View
            key={n}
            style={[styles.playerBadge, {
              borderColor: player === n ? pColor(n) : colors.border,
              backgroundColor: player === n ? pColor(n) + '18' : 'transparent',
              alignItems: n === 1 ? 'flex-start' : 'flex-end',
            }]}
          >
            <Text style={[styles.playerScore, { color: pColor(n) }]}>{scores[n - 1].toLocaleString()}</Text>
            <Text style={[styles.playerLabel, { color: colors.textDim }]}>{t(n === 1 ? 'duel.p1Short' : 'duel.p2Short')}</Text>
          </View>
        )).reduce<React.ReactNode[]>((acc, el, i) => {
          if (i === 1) {
            acc.push(
              <View key="mid" style={{ alignItems: 'center', flex: 1 }}>
                <Text style={[styles.modeTxt, { color: accent(info.color) }]} numberOfLines={1}>{modeLabel.toUpperCase()}</Text>
                <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{t('duel.round', { n: round, total: rounds })}</Text>
              </View>,
            );
          }
          acc.push(el);
          return acc;
        }, [])}
      </View>

      <View style={styles.body}>
        <View style={[styles.turnPill, { backgroundColor: pColor(player) }]}>
          <Text style={styles.turnTxt}>{t('duel.turnOf', { player: pName(player) })}</Text>
        </View>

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
            color={pColor(player)}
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
          <TouchableOpacity style={[styles.bigBtn, { backgroundColor: isLast ? info.color : pColor(nextPlayer) }]} onPress={nextTurn} accessibilityRole="button">
            <Text style={styles.bigBtnTxt}>
              {isLast ? t('game.seeResults') : t('duo.handTo', { player: pName(nextPlayer) })}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 2, gap: 8 },
  playerBadge: { borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, minWidth: 84 },
  playerScore: { fontSize: 18, fontWeight: '800' },
  playerLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.6, marginTop: 2 },
  modeTxt: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, gap: 10, width: '100%', maxWidth: 620, alignSelf: 'center' },
  turnPill: { alignSelf: 'center', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5 },
  turnTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },
  question: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  bigBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', paddingHorizontal: 16 },
  ghostBtn: { borderWidth: 1, marginTop: 10 },
  bigBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 15 },
  overline: { fontSize: 12, fontWeight: '800', letterSpacing: 1, marginBottom: 6 },
  finalTitle: { fontSize: 24, fontWeight: '800', marginBottom: 22, textAlign: 'center' },
  finalCard: { borderRadius: 12, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '800', marginTop: 14, textAlign: 'center' },
  emptyBody: { fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 20, textAlign: 'center' },
});
