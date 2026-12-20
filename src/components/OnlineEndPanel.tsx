import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { formatYear } from '../constants/game';
import type { GameState, RaceState, Placement } from '../services/multiplayerGameService';
import type { MultiplayerEvent } from '../services/multiplayerEventsService';
import {
  rematchCode, startRematch, subscribeRoom, displayPseudo, type RoomData,
} from '../services/multiplayerService';
import { getCurrentUid } from '../services/firebaseClient';
import { FAMILY, INK } from '../constants/eras';
import { Text } from '../ui/Text';
import Versus from '../ui/Versus';
import { Button, Heading } from '../ui/kit';
import { useOnlineError } from './useOnlineError';

type Role = 'host' | 'guest';

interface Answer { year: number | null; ok: boolean; points: number; passed: boolean }
interface RecapRow { key: string; titles: string[]; me: Answer | null; opp: Answer | null }

/** Jeux où la réponse est une année (ailleurs : bonne ou mauvaise place). */
const YEAR_KINDS = ['classic', 'race', 'img_epoque'];

/** Une ligne par carte (ou par paire), avec la réponse de chacun. */
function buildRecap(gs: GameState, race: { host: RaceState; guest: RaceState }, role: Role): RecapRow[] {
  const kind = gs.kind ?? 'classic';
  const other: Role = role === 'host' ? 'guest' : 'host';
  const rows = new Map<string, RecapRow>();
  const add = (who: 'me' | 'opp', list: Placement[]) => {
    for (const p of list) {
      const cards: (MultiplayerEvent | undefined)[] = kind === 'avantapres'
        ? [gs.events[p.eventIndex], gs.events[p.eventIndex + 1]]
        : [gs.events[p.eventIndex]];
      if (!cards[0]) continue;
      // Duel classique : la même carte est jouée par les deux, à deux tours différents.
      const key = kind === 'classic' ? cards[0].id : String(p.eventIndex);
      const row = rows.get(key) ?? {
        key,
        titles: cards.filter((c): c is MultiplayerEvent => !!c).map((c) => `${formatYear(c.year)}, ${c.title}`),
        me: null,
        opp: null,
      };
      row[who] = {
        year: YEAR_KINDS.includes(kind) ? p.guessedYear : null,
        ok: p.correct,
        points: p.points,
        passed: !!p.passed,
      };
      rows.set(key, row);
    }
  };
  if (kind === 'race') {
    const of = (r: RaceState) => r.placements.map((p) => ({ ...p, correct: p.points > 0 }));
    add('me', of(race[role]));
    add('opp', of(race[other]));
  } else {
    add('me', gs.placements?.[role] ?? []);
    add('opp', gs.placements?.[other] ?? []);
  }
  return [...rows.values()];
}

/**
 * Fin d'une partie en ligne : résultat, revanche et récapitulatif carte par
 * carte (la bonne date, ma réponse, celle de l'adversaire).
 */
export default function OnlineEndPanel({ gameState, race, role, room, myScore, oppScore, onRematch, onLeave }: {
  gameState: GameState;
  race: { host: RaceState; guest: RaceState };
  role: Role;
  room: RoomData | null;
  myScore: number;
  oppScore: number;
  onRematch: (code: string, role: Role) => void;
  onLeave: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const showOnlineError = useOnlineError();
  const [busy, setBusy] = useState(false);
  /** Pseudo de l'adversaire s'il a déjà ouvert le salon de revanche. */
  const [wantedBy, setWantedBy] = useState<string | null>(null);

  const code = room?.code;
  useEffect(() => {
    if (!code) return;
    return subscribeRoom(rematchCode(code), (next) => {
      const fromOpponent = next && next.hostUid !== getCurrentUid() && next.status === 'waiting' && !next.guestUid;
      setWantedBy(fromOpponent ? displayPseudo(next.hostPseudo) : null);
    });
  }, [code]);

  const recap = useMemo(() => buildRecap(gameState, race, role), [gameState, race, role]);

  const rematch = async () => {
    if (!room || busy) return;
    setBusy(true);
    try {
      const next = await startRematch(room);
      onRematch(next.code, next.role);
    } catch (err) {
      showOnlineError(err);
      setBusy(false);
    }
  };

  const tie = myScore === oppScore;
  const won = myScore > oppScore;
  const tint = tie ? FAMILY.compare : won ? FAMILY.date : FAMILY.look;
  const headline = tie ? t('multiplayer.game.tie') : won ? t('multiplayer.game.youWon') : t('multiplayer.game.youLost');
  const oppName = displayPseudo(role === 'host' ? room?.guestPseudo : room?.hostPseudo);

  const answer = (who: string, a: Answer | null) => {
    if (!a) return null;
    const what = a.passed
      ? t('multiplayer.game.recapPassed')
      : a.year !== null ? formatYear(a.year) : a.ok ? t('multiplayer.game.recapRight') : t('multiplayer.game.recapWrong');
    return (
      <View style={styles.answer}>
        <Text style={[styles.answerWho, { color: colors.textDim }]} numberOfLines={1}>{who}</Text>
        <Text style={[styles.answerWhat, { color: a.points > 0 ? colors.text : colors.textDim }]}>{what}</Text>
        <Text style={[styles.answerPts, { color: a.points > 0 ? colors.success : colors.textDim }]}>
          {a.points} {t('multiplayer.game.ptsSuffix')}
        </Text>
      </View>
    );
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      <View style={{ backgroundColor: tint, paddingTop: insets.top + 22 }}>
        <Text style={[styles.inner, styles.headline]} accessibilityRole="header">{headline}</Text>
        <Versus
          left={{ name: t('multiplayer.game.you'), score: myScore, active: won }}
          right={{ name: oppName, score: oppScore, active: !won && !tie }}
        />
      </View>
      <ScrollView contentContainerStyle={[styles.inner, styles.scroll]}>
        {recap.length > 0 && <Heading style={styles.section}>{t('multiplayer.game.recapTitle')}</Heading>}
        {recap.map((r) => (
          <View key={r.key} style={[styles.row, { borderBottomColor: colors.border }]}>
            {r.titles.map((title, i) => <Text key={i} style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>)}
            {answer(t('multiplayer.game.you'), r.me)}
            {answer(oppName, r.opp)}
          </View>
        ))}
      </ScrollView>

      <View style={[styles.inner, styles.footer, { paddingBottom: insets.bottom + 14 }]}>
        {wantedBy && (
          <Text style={[styles.wanted, { color: colors.text }]} accessibilityLiveRegion="polite">
            {t('multiplayer.game.rematchWanted', { name: wantedBy })}
          </Text>
        )}
        <View style={styles.btns}>
          <Button big kind="soft" label={t('common.back')} onPress={onLeave} style={styles.flex} />
          {room && (
            <Button big label={wantedBy ? t('multiplayer.game.rematchAccept') : t('multiplayer.game.rematch')} onPress={rematch} busy={busy} style={styles.main} />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 },
  headline: { color: INK, fontSize: 38, lineHeight: 43, fontWeight: '900', letterSpacing: -0.6, paddingBottom: 14 },
  scroll: { paddingTop: 16, paddingBottom: 16 },
  section: { marginBottom: 4 },
  row: { borderBottomWidth: 1, paddingVertical: 11, gap: 3 },
  rowTitle: { fontSize: 16, fontWeight: '700', lineHeight: 20 },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  answerWho: { flex: 1, fontSize: 14.5 },
  answerWhat: { fontSize: 14.5, fontWeight: '600' },
  answerPts: { minWidth: 72, fontSize: 14.5, fontWeight: '700', textAlign: 'right' },
  footer: { paddingTop: 10, gap: 10 },
  wanted: { fontSize: 15.5, fontWeight: '700' },
  btns: { flexDirection: 'row', gap: 10 },
  main: { flex: 1.4 },
});
