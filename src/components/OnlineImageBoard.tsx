import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import AppIcon from './AppIcon';
import GalleryImage from './GalleryImage';
import EpochRound from './EpochRound';
import QuizRound from './QuizRound';
import { formatYear } from '../constants/game';
import { modeInfo } from '../constants/modes';
import type { GameState } from '../services/multiplayerGameService';
import type { MultiplayerEvent } from '../services/multiplayerEventsService';
import type { GalleryCard } from '../services/imageService';

/**
 * Partie en ligne de la Galerie, au tour par tour : chaque joueur reçoit sa
 * propre image (5 chacun). Pendant le tour de l'adversaire, on voit l'image
 * qu'il observe ; dès qu'il a répondu, son résultat s'affiche.
 * Le coup envoyé : l'année choisie (Quelle époque ?) ou `proposition × 10 + époque`
 * (Que montre l'image ?).
 */

function toCard(ev: MultiplayerEvent): GalleryCard {
  return {
    id: ev.id,
    subject: ev.title,
    text: ev.desc,
    year: ev.year,
    category: ev.category,
    uri: ev.image?.url ?? '',
    remoteUrl: ev.image?.url ?? '',
    artist: ev.image?.artist ?? '',
    license: ev.image?.license ?? '',
    licenseUrl: ev.image?.licenseUrl ?? '',
    pageUrl: ev.image?.pageUrl ?? '',
  };
}

export default function OnlineImageBoard({
  gameState, role, onSubmit,
}: {
  gameState: GameState;
  role: 'host' | 'guest';
  onSubmit: (eventIndex: number, guessed: number, correct: boolean, points: number) => Promise<void>;
}) {
  const { colors } = useTheme();
  const t = useT();
  const kind = gameState.kind as 'img_epoque' | 'img_quiz';
  const color = modeInfo(kind).color;
  const turn = gameState.currentTurn;
  const myTurn = gameState.activePlayer === role;
  const oppRole = role === 'host' ? 'guest' : 'host';

  // Tour que j'ai joué et dont j'affiche encore la réponse (jusqu'à « Continuer »).
  const [answeredTurn, setAnsweredTurn] = useState<number | null>(null);
  const shownTurn = answeredTurn ?? (myTurn ? turn : null);

  const oppLast = (gameState.placements?.[oppRole] ?? []).slice(-1)[0];
  const oppJustPlayed = oppLast && oppLast.eventIndex === turn - 1;
  const oppBanner = oppJustPlayed ? (() => {
    const ev = gameState.events[oppLast.eventIndex];
    if (!ev) return null;
    if (kind === 'img_epoque') {
      if (oppLast.passed) return { ok: false, text: t('multiplayer.game.turnPassed') };
      return { ok: oppLast.correct, text: t('gallery.oppEpoch', { guess: formatYear(oppLast.guessedYear), truth: formatYear(ev.year), n: oppLast.points }) };
    }
    return {
      ok: oppLast.correct,
      text: oppLast.correct ? t('gallery.oppQuizRight', { n: oppLast.points }) : t('gallery.oppQuizWrong', { subject: ev.title }),
    };
  })() : null;

  const submit = async (guessed: number, correct: boolean, points: number) => {
    setAnsweredTurn(turn);
    try {
      await onSubmit(turn, guessed, correct, points);
    } catch {
      setAnsweredTurn(null);
    }
  };

  // ===== Tour de l'adversaire =====
  if (shownTurn === null) {
    const ev = gameState.events[turn];
    return (
      <View style={styles.wrap}>
        {oppBanner && <Banner ok={oppBanner.ok} text={oppBanner.text} />}
        {ev && <GalleryImage card={toCard(ev)} revealed={false} dim style={styles.image} />}
        <View style={[styles.waiting, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <AppIcon name="hourglass-outline" size={18} color={colors.textDim} />
          <Text style={[styles.waitingTxt, { color: colors.textDim }]}>{t('gallery.oppObserving')}</Text>
        </View>
      </View>
    );
  }

  // ===== Mon tour (ou la réponse de mon dernier tour) =====
  const ev = gameState.events[shownTurn];
  if (!ev) return null;
  const card = toCard(ev);
  const done = () => setAnsweredTurn(null);
  return (
    <View style={styles.wrap}>
      {oppBanner && answeredTurn === null && <Banner ok={oppBanner.ok} text={oppBanner.text} />}
      {kind === 'img_epoque' ? (
        <EpochRound
          key={ev.id}
          card={card}
          color={color}
          nextLabel={t('gallery.continue')}
          onNext={done}
          onAnswered={(r) => submit(r.year, r.ecart <= 20, r.points)}
        />
      ) : (
        <QuizRound
          key={ev.id}
          card={card}
          choices={(ev.choices ?? []).map((c) => ({ subject: c.s, year: c.y }))}
          answer={ev.answer ?? 0}
          eraChoices={ev.eraChoices ?? []}
          color={color}
          nextLabel={t('gallery.continue')}
          onNext={done}
          onAnswered={(r) => submit(r.choice * 10 + r.era, r.subjectOk, r.points)}
        />
      )}
    </View>
  );
}

function Banner({ ok, text }: { ok: boolean; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppIcon name={ok ? 'checkmark-circle' : 'close-circle'} size={16} color={ok ? colors.success : colors.danger} />
      <Text style={[styles.bannerTxt, { color: colors.textDim }]} numberOfLines={2}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 8, width: '100%', maxWidth: 620, alignSelf: 'center' },
  image: { flex: 1 },
  waiting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingVertical: 12 },
  waitingTxt: { fontSize: 14, fontWeight: '600' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, maxWidth: '100%' },
  bannerTxt: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
});
