/**
 * Écran de jeu multijoueur en ligne (tour par tour).
 *
 *   - `gameState` (posé par `multiplayerGameService.startGame()`) contient la
 *     pioche d'événements, le tour courant, le joueur actif et les scores.
 *   - Seul le joueur actif peut faire glisser le panorama (ou saisir une date)
 *     puis tamponner ; le placement est envoyé par `submitPlacement()`, qui
 *     passe la main.
 *   - Duel classique (`sameCard`) : à chaque manche, les deux joueurs placent
 *     la même carte ; le coup de l'adversaire n'est montré qu'une fois la
 *     manche jouée par les deux.
 *   - Les points suivent le même barème que le solo (`calculateScore`).
 *   - Chaque joueur voit le dernier coup de l'adversaire (sa réponse, la
 *     vraie date et les points), pour suivre la partie.
 *   - Quitter supprime le salon : l'adversaire voit « adversaire parti ».
 *     Une fois la partie terminée, la suppression du salon par l'un des deux
 *     joueurs n'efface pas l'écran de résultats de l'autre.
 */

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useRoute, useNavigation, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { doc, deleteDoc } from 'firebase/firestore';

import { useDialog } from '../components/AppDialog';
import {
  subscribeGameState, submitPlacement, passStalledTurn, submitRacePlacement, finishRace,
  TURN_TIMEOUT_SEC, RACE_SECONDS, EMPTY_RACE, GameState, RaceState,
} from '../services/multiplayerGameService';
import { getFirebase } from '../services/firebaseClient';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { formatYear, getCategoryLabel } from '../constants/game';
import { FAMILY, INK, MUSEUM } from '../constants/eras';
import { calculateScore, effectiveEcart, filterSpan } from '../utils/scoring';
import type { RootStackParamList } from '../navigation/AppNavigator';

import ModeHeader from '../components/ModeHeader';
import EmptyState from '../components/EmptyState';
import Notice from '../components/Notice';
import { AnswerRow } from '../components/ResultFiche';
import OnlineRelativeBoard from '../components/OnlineRelativeBoard';
import OnlineImageBoard from '../components/OnlineImageBoard';
import OnlineRaceBoard from '../components/OnlineRaceBoard';
import OnlineEndPanel from '../components/OnlineEndPanel';
import { displayPseudo, type RoomData } from '../services/multiplayerService';
import { Text } from '../ui/Text';
import { Button } from '../ui/kit';
import DateDesk from '../ui/DateDesk';
import EventFiche from '../ui/EventFiche';
import Fiche from '../ui/Fiche';
import GameFrame from '../ui/GameFrame';
import Versus from '../ui/Versus';
import { MARK_GUESS, MARK_TRUTH } from '../ui/Panorama';

/** Année sous le repère au début de chaque tour. */
const START_AT = 1000;
/** Course : attente max de l'adversaire après la fin du chrono (s), avant de clore. */
const RACE_GRACE_SEC = 20;
/** Durée d'affichage du feedback (vraie année + points) après placement. */
const FEEDBACK_MS = 2600;
/** Écart max (ans) pour qu'un placement soit compté comme « correct ». */
const CORRECT_ECART = 10;

type Nav = NativeStackNavigationProp<RootStackParamList, 'MultijoueurGame'>;
type RouteT = RouteProp<RootStackParamList, 'MultijoueurGame'>;

export default function MultiplayerGameScreen() {
  const { colors } = useTheme();
  const route = useRoute<RouteT>();
  const navigation = useNavigation<Nav>();
  const t = useT();
  const dialog = useDialog();
  const { code, role } = route.params;
  const opponentRole = role === 'host' ? 'guest' : 'host';

  const [gameState, setGameState] = useState<GameState | null>(null);
  const [status, setStatus]       = useState<string | null>(null);
  const [opponentLeft, setOpponentLeft] = useState<boolean>(false);
  /** Ma dernière réponse, affichée un instant (la carte suivante est déjà arrivée du serveur). */
  const [feedback, setFeedback]   = useState<{ event: GameState['events'][number]; guess: number; points: number } | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [year, setYear] = useState(START_AT);
  /** Course : progression des deux joueurs. */
  const [race, setRace] = useState<{ host: RaceState; guest: RaceState }>({ host: EMPTY_RACE, guest: EMPTY_RACE });
  const [raceStart] = useState(Date.now());
  /** Salon (mode, filtres, pseudos) : gardé pour la revanche même s'il est supprimé ensuite. */
  const [room, setRoom] = useState<RoomData | null>(null);

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Un snapshot a déjà été reçu (distingue « pas encore chargé » de « supprimé »). */
  const everRef = useRef(false);
  const statusRef = useRef<string | null>(null);
  /** Sortie volontaire en cours : ne pas redemander de confirmation. */
  const leavingRef = useRef(false);

  // ===== Souscription au salon =====
  useEffect(() => {
    const unsub = subscribeGameState(code, (gs, st, rc, rm) => {
      if (rc) setRace(rc);
      if (rm) setRoom(rm);
      if (gs == null && st == null) {
        // Salon supprimé : abandon de l'adversaire, sauf si la partie était finie
        // (dans ce cas on garde l'écran de résultats affiché).
        if (everRef.current && statusRef.current !== 'finished') setOpponentLeft(true);
        return;
      }
      if (gs) {
        setGameState(gs);
        everRef.current = true;
      }
      if (st) {
        setStatus(st);
        statusRef.current = st;
      }
    });
    return () => unsub();
  }, [code]);

  useEffect(() => () => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
  }, []);

  // Nouveau tour : le repère revient au départ, et le compteur d'inactivité repart.
  const turnNow = gameState?.currentTurn;
  const [turnSince, setTurnSince] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [passing, setPassing] = useState(false);
  useEffect(() => { setYear(START_AT); setTurnSince(Date.now()); setPassing(false); }, [turnNow]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const idleSec = Math.floor((now - turnSince) / 1000);

  // Course : une fois MA course finie, on n'attend pas indéfiniment un
  // adversaire parti (application fermée) : la partie est close après le délai.
  const isRace = gameState?.kind === 'race';
  const myRaceDone = race[role].done;
  const raceOverdue = isRace && myRaceDone && status === 'playing'
    && now - raceStart > (RACE_SECONDS + RACE_GRACE_SEC) * 1000;
  useEffect(() => {
    if (raceOverdue) finishRace(code, role, true).catch(() => {});
  }, [raceOverdue, code, role]);

  const placeRace = useCallback(
    (index: number, guessedYear: number, points: number) => submitRacePlacement(code, role, index, guessedYear, points),
    [code, role],
  );
  const endMyRace = useCallback(() => {
    finishRace(code, role).catch(() => dialog.toast(t('multiplayer.errGeneric')));
  }, [code, role, dialog, t]);

  const passOpponentTurn = useCallback(async () => {
    if (passing) return;
    setPassing(true);
    try {
      await passStalledTurn(code, role);
    } catch {
      dialog.toast(t('multiplayer.errGeneric'));
      setPassing(false);
    }
  }, [passing, code, role, dialog, t]);

  const deleteRoom = useCallback(async (): Promise<void> => {
    try {
      const fb = getFirebase();
      if (!fb) return;
      await deleteDoc(doc(fb.db, 'rooms', code));
    } catch {
      /* salon déjà supprimé */
    }
  }, [code]);

  const confirmQuit = useCallback(async (onConfirm: () => void) => {
    const ok = await dialog.confirm({
      title: t('multiplayer.game.quitTitle'),
      message: t('multiplayer.game.quitBody'),
      confirmText: t('multiplayer.game.quitCta'),
      cancelText: t('multiplayer.stay'),
      destructive: true,
    });
    if (!ok) return;
    leavingRef.current = true;
    await deleteRoom();
    onConfirm();
  }, [dialog, t, deleteRoom]);

  // Retour système Android pendant la partie : on demande confirmation.
  useFocusEffect(
    useCallback(() => {
      const sub = navigation.addListener('beforeRemove', (e) => {
        if (leavingRef.current || statusRef.current === 'finished' || opponentLeft) return;
        e.preventDefault();
        confirmQuit(() => navigation.dispatch(e.data.action));
      });
      return sub;
    }, [navigation, opponentLeft, confirmQuit]),
  );

  const goHome = useCallback(() => {
    leavingRef.current = true;
    navigation.replace('MultijoueurAccueil');
  }, [navigation]);

  const onFinishBack = useCallback(async () => {
    leavingRef.current = true;
    await deleteRoom();
    navigation.replace('MultijoueurAccueil');
  }, [deleteRoom, navigation]);

  const goToRematch = useCallback((nextCode: string, nextRole: 'host' | 'guest') => {
    leavingRef.current = true;
    void deleteRoom();
    navigation.replace('MultijoueurLobby', { code: nextCode, role: nextRole });
  }, [deleteRoom, navigation]);

  /** Envoie la date tamponnée. */
  const performPlacement = useCallback(async (guessedYear: number) => {
    if (submitting || !gameState) return;
    const currentEventIndex = gameState.currentTurn;
    const currentEvent = gameState.events[currentEventIndex];
    if (!currentEvent || gameState.activePlayer !== role) return;

    const ecart   = Math.abs(currentEvent.year - guessedYear);
    const points  = calculateScore(effectiveEcart(ecart, currentEvent.year));

    setSubmitting(true);
    setFeedback({ event: currentEvent, guess: guessedYear, points });

    try {
      await submitPlacement(code, role, currentEventIndex, guessedYear, effectiveEcart(ecart, currentEvent.year) <= CORRECT_ECART, points);
    } catch {
      dialog.toast(t('multiplayer.errGeneric'));
      setFeedback(null);
      setSubmitting(false);
      return;
    }

    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setFeedback(null);
      setSubmitting(false);
    }, FEEDBACK_MS);
  }, [submitting, gameState, role, code, dialog, t]);

  const names = {
    me: t('multiplayer.game.you'),
    opp: room ? displayPseudo(role === 'host' ? room.guestPseudo : room.hostPseudo) : t('multiplayer.game.opponentShort'),
  };

  // 1) L'adversaire a quitté pendant la partie.
  if (opponentLeft) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState title={t('multiplayer.game.opponentLeftTitle')} description={t('multiplayer.game.opponentLeftBody')} ctaLabel={t('common.back')} onCtaPress={goHome} />
      </View>
    );
  }

  // 2) Chargement initial.
  if (!gameState) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.text} />
        <Text style={[styles.loadingTxt, { color: colors.text }]}>{t('multiplayer.game.loading')}</Text>
      </View>
    );
  }

  const myScore  = isRace ? race[role].score : role === 'host' ? gameState.hostScore  : gameState.guestScore;
  const oppScore = isRace ? race[opponentRole].score : role === 'host' ? gameState.guestScore : gameState.hostScore;

  // 3) Partie terminée → écran de fin.
  if (status === 'finished') {
    return (
      <OnlineEndPanel
        gameState={gameState}
        race={race}
        role={role}
        room={room}
        myScore={myScore}
        oppScore={oppScore}
        onRematch={goToRematch}
        onLeave={onFinishBack}
      />
    );
  }

  // 4) Course : les deux joueurs en même temps, sans tours.
  if (isRace) {
    return (
      <OnlineRaceBoard
        events={gameState.events}
        mine={race[role]}
        opp={race[opponentRole]}
        raceSeconds={RACE_SECONDS}
        span={filterSpan(room?.gameFilters)}
        names={names}
        onPlace={placeRace}
        onFinish={endMyRace}
        onQuit={() => confirmQuit(goHome)}
      />
    );
  }

  // 5) Partie en cours.
  // Chrono de tour : prévenir le joueur actif, permettre à l'autre de passer un tour bloqué.
  const myTurnNow = gameState.activePlayer === role;
  const turnBanner = myTurnNow && idleSec >= TURN_TIMEOUT_SEC - 20 && idleSec < TURN_TIMEOUT_SEC
    ? <Notice text={t('multiplayer.game.hurry', { n: TURN_TIMEOUT_SEC - idleSec })} />
    : !myTurnNow && idleSec >= TURN_TIMEOUT_SEC + 5
      ? (
        <Notice text={t('multiplayer.game.oppIdle')}>
          <Button label={t('multiplayer.game.passTurn')} onPress={passOpponentTurn} busy={passing} />
        </Notice>
      )
      : null;

  const isRelative = gameState.kind === 'avantapres' || gameState.kind === 'frise';
  const isImage = gameState.kind === 'img_epoque' || gameState.kind === 'img_quiz';
  const totalTurns = gameState.totalTurns ?? gameState.events.length;
  const isMyTurn = gameState.activePlayer === role && !feedback;
  const currentEvent = gameState.events[gameState.currentTurn];
  // Duel sur la même carte : tant que je ne l'ai pas jouée, je ne la vois pas
  // pendant que l'adversaire la place (pas de temps de réflexion en plus).
  const myPlacements = gameState.placements?.[role] ?? [];
  const iPlayedCurrent = myPlacements.some((p) => gameState.events[p.eventIndex]?.id === currentEvent?.id);
  const hideWaitingCard = !!gameState.sameCard && !isMyTurn && !iPlayedCurrent;

  // Dernier coup de l'adversaire (affiché quand c'est à moi de jouer).
  // Duel sur la même carte : jamais celui de la carte en cours (ce serait la
  // réponse), mais celui de la manche précédente, jouée par les deux.
  const oppPlacements = gameState.placements?.[opponentRole] ?? [];
  const visibleOpp = gameState.sameCard
    ? oppPlacements.filter((p) => gameState.events[p.eventIndex]?.id !== currentEvent?.id)
    : oppPlacements;
  const lastOpp = visibleOpp.length > 0 ? visibleOpp[visibleOpp.length - 1] : null;
  const lastOppEvent = lastOpp ? gameState.events[lastOpp.eventIndex] : null;
  const showLastOpp = !!(lastOpp && lastOppEvent && isMyTurn && (
    gameState.sameCard ? true : lastOpp.eventIndex === gameState.currentTurn - 1
  ));

  const cote = `${Math.min(gameState.currentTurn + 1, totalTurns)} / ${totalTurns}`;
  const light = isImage;
  const header = (
    <>
      <ModeHeader
        light={light}
        label={isMyTurn || feedback ? t('multiplayer.game.yourTurn') : t('multiplayer.game.opponentThinking')}
        onQuit={() => confirmQuit(goHome)}
        center={<Text style={[styles.turn, { color: light ? '#FFFFFF' : INK }]} maxFontSizeMultiplier={1.25}>{cote}</Text>}
      />
      <Versus
        light={light}
        left={{ name: names.me, score: myScore, active: isMyTurn || !!feedback }}
        right={{ name: names.opp, score: oppScore, active: !isMyTurn && !feedback }}
      />
    </>
  );

  if (isImage || isRelative) {
    const submit = (eventIndex: number, guessed: number, correct: boolean, points: number) => submitPlacement(code, role, eventIndex, guessed, correct, points);
    return (
      <GameFrame tint={isImage ? MUSEUM.wall : FAMILY.compare} light={light} header={header}>
        {turnBanner && <View style={[styles.banner, isImage && { backgroundColor: MUSEUM.wall }]}>{turnBanner}</View>}
        {isImage
          ? <OnlineImageBoard gameState={gameState} role={role} onSubmit={submit} />
          : <OnlineRelativeBoard gameState={gameState} role={role} onSubmit={submit} />}
      </GameFrame>
    );
  }

  return (
    <DateDesk
      year={feedback ? feedback.guess : year}
      onYear={setYear}
      header={header}
      enabled={isMyTurn && !submitting}
      deskYear={feedback ? feedback.event.year : undefined}
      marks={feedback ? [
        { year: feedback.event.year, label: t('panorama.truth', { year: formatYear(feedback.event.year) }), color: MARK_TRUTH },
        { year: feedback.guess, label: t('panorama.you', { year: formatYear(feedback.guess) }), color: MARK_GUESS },
      ] : null}
      actions={isMyTurn ? (
        <Button
          big
          kind="stamp"
          icon="stamp"
          label={t('game.stamp', { year: formatYear(year) })}
          onPress={() => { void performPlacement(year); }}
          busy={submitting}
          style={styles.flex}
        />
      ) : null}
    >
      {turnBanner}
      {showLastOpp && lastOpp && lastOppEvent && (
        <Notice
          text={lastOpp.passed
            ? t('multiplayer.game.oppPassed', { truth: formatYear(lastOppEvent.year) })
            : t('multiplayer.game.opponentLast', { guess: formatYear(lastOpp.guessedYear), truth: formatYear(lastOppEvent.year), pts: lastOpp.points })}
        />
      )}
      {feedback ? (
        <Fiche tab={getCategoryLabel(feedback.event.category)}>
          <Text style={[styles.title, { color: colors.text }]}>{feedback.event.title}</Text>
          <AnswerRow guess={feedback.guess} truth={feedback.event.year} />
          <Text style={[styles.points, { color: feedback.points > 0 ? colors.success : colors.danger }]}>
            {feedback.points > 0 ? `+${feedback.points} ${t('common.points')}` : t('game.noPoints')}
          </Text>
        </Fiche>
      ) : hideWaitingCard ? (
        <Fiche><Text style={[styles.hidden, { color: colors.text }]}>{t('multiplayer.game.cardHidden')}</Text></Fiche>
      ) : currentEvent ? (
        <EventFiche key={currentEvent.id} event={currentEvent} cote={cote} showCategory={!gameState.hideCategory} />
      ) : null}
    </DateDesk>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 14 },
  loadingTxt: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  turn: { fontSize: 16, fontWeight: '700' },
  banner: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  title: { fontSize: 19, lineHeight: 23, fontWeight: '800' },
  points: { fontSize: 20, fontWeight: '800' },
  hidden: { fontSize: 17, lineHeight: 23, fontWeight: '600' },
});
