import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { formatYear } from '../constants/game';
import type { GameState, RaceState, Placement } from '../services/multiplayerGameService';
import type { MultiplayerEvent } from '../services/multiplayerEventsService';
import {
  rematchCode, startRematch, subscribeRoom, displayPseudo, type RoomData,
} from '../services/multiplayerService';
import { getCurrentUid } from '../services/firebaseClient';
import AppIcon, { IconBadge, type IconName } from './AppIcon';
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
        titles: cards.filter((c): c is MultiplayerEvent => !!c).map((c) => `${formatYear(c.year)} · ${c.title}`),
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
  const headColor = tie ? colors.primary : won ? colors.success : colors.alert;
  const icon: IconName = tie ? 'people' : won ? 'trophy' : 'flag';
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
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <IconBadge name={icon} color={headColor} size={64} filled={won} style={styles.icon} />
        <Text style={[styles.headline, { color: headColor }]} accessibilityRole="header">{headline}</Text>

        <View style={[styles.scores, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.scoreCol}>
            <Text style={[styles.scoreWho, { color: colors.textDim }]}>{t('multiplayer.game.you')}</Text>
            <Text style={[styles.scoreVal, { color: colors.text }]}>{myScore.toLocaleString()}</Text>
          </View>
          <View style={[styles.scoreSep, { backgroundColor: colors.border }]} />
          <View style={styles.scoreCol}>
            <Text style={[styles.scoreWho, { color: colors.textDim }]} numberOfLines={1}>{oppName}</Text>
            <Text style={[styles.scoreVal, { color: colors.text }]}>{oppScore.toLocaleString()}</Text>
          </View>
        </View>

        {recap.length > 0 && (
          <>
            <Text style={[styles.section, { color: colors.text }]} accessibilityRole="header">{t('multiplayer.game.recapTitle')}</Text>
            {recap.map((r) => (
              <View key={r.key} style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                {r.titles.map((title, i) => (
                  <Text key={i} style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
                ))}
                {answer(t('multiplayer.game.you'), r.me)}
                {answer(oppName, r.opp)}
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.background }]}>
        {wantedBy && (
          <Text style={[styles.wanted, { color: colors.text }]} accessibilityLiveRegion="polite">
            {t('multiplayer.game.rematchWanted', { name: wantedBy })}
          </Text>
        )}
        <View style={styles.btnRow}>
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={onLeave}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Text style={[styles.btnTxt, { color: colors.text }]}>{t('common.back')}</Text>
          </TouchableOpacity>
          {room && (
            <TouchableOpacity
              style={[styles.btn, styles.btnMain, { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill }]}
              onPress={rematch}
              disabled={busy}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityState={{ busy }}
            >
              {busy ? <ActivityIndicator color="#fff" /> : (
                <>
                  <AppIcon name="refresh" size={18} color="#fff" />
                  <Text style={[styles.btnTxt, { color: '#fff' }]}>
                    {wantedBy ? t('multiplayer.game.rematchAccept') : t('multiplayer.game.rematch')}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 24, alignItems: 'center' },
  icon: { marginTop: 8, marginBottom: 10 },
  headline: { fontSize: 24, fontWeight: '800', textAlign: 'center' },
  scores: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 520, borderRadius: 14, borderWidth: 1, paddingVertical: 14, marginTop: 16 },
  scoreCol: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  scoreWho: { fontSize: 13, fontWeight: '600' },
  scoreVal: { fontSize: 28, fontWeight: '800' },
  scoreSep: { width: 1, height: 36 },
  section: { alignSelf: 'stretch', fontSize: 17, fontWeight: '800', marginTop: 24, marginBottom: 10 },
  row: { width: '100%', maxWidth: 520, borderRadius: 12, borderWidth: 1, padding: 12, marginBottom: 8, gap: 4 },
  rowTitle: { fontSize: 14, fontWeight: '700', lineHeight: 19 },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  answerWho: { flex: 1, fontSize: 13 },
  answerWhat: { fontSize: 13, fontWeight: '600' },
  answerPts: { minWidth: 64, fontSize: 13, fontWeight: '700', textAlign: 'right' },
  footer: { borderTopWidth: 1, padding: 16, gap: 12 },
  wanted: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
  btnRow: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12 },
  btnMain: { flex: 1.4 },
  btnTxt: { fontSize: 15, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
});
