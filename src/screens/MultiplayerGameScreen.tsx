/**
 * Écran de jeu multijoueur en ligne (tour par tour).
 *
 *   - `gameState` (posé par `multiplayerGameService.startGame()`) contient la
 *     pioche d'événements, le tour courant, le joueur actif et les scores.
 *   - Seul le joueur actif peut glisser la carte sur la frise (ou saisir une
 *     date), ajuster l'année puis confirmer ; le placement est envoyé par
 *     `submitPlacement()` qui passe la main.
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
import {
  View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, StatusBar,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, useNavigation, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { doc, deleteDoc } from 'firebase/firestore';

import Timeline, { TimelineHandle } from '../components/Timeline';
import DraggableEventCard from '../components/DraggableEventCard';
import DateInputModal from '../components/DateInputModal';
import { useDialog } from '../components/AppDialog';
import {
  subscribeGameState, submitPlacement, passStalledTurn, submitRacePlacement, finishRace,
  TURN_TIMEOUT_SEC, RACE_SECONDS, EMPTY_RACE, GameState, RaceState,
} from '../services/multiplayerGameService';
import { getFirebase } from '../services/firebaseClient';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { START_YEAR, END_YEAR, formatYear } from '../constants/game';
import { calculateScore, effectiveEcart } from '../utils/scoring';
import type { RootStackParamList } from '../navigation/AppNavigator';

import AppIcon, { IconBadge } from '../components/AppIcon';
import OnlineRelativeBoard from '../components/OnlineRelativeBoard';
import OnlineImageBoard from '../components/OnlineImageBoard';
import OnlineRaceBoard from '../components/OnlineRaceBoard';
/** Course : attente max de l'adversaire après la fin du chrono (s), avant de clore. */
const RACE_GRACE_SEC = 20;
/** Durée d'affichage du feedback (vraie année + points) après placement. */
const FEEDBACK_MS = 1800;
/** Écart max (ans) pour qu'un placement soit compté comme « correct ». */
const CORRECT_ECART = 10;

type Nav = NativeStackNavigationProp<RootStackParamList, 'MultijoueurGame'>;
type RouteT = RouteProp<RootStackParamList, 'MultijoueurGame'>;

export default function MultiplayerGameScreen() {
  const { colors, theme } = useTheme();
  const route = useRoute<RouteT>();
  const navigation = useNavigation<Nav>();
  const t = useT();
  const dialog = useDialog();
  const { code, role } = route.params;
  const opponentRole = role === 'host' ? 'guest' : 'host';

  const [gameState, setGameState] = useState<GameState | null>(null);
  const [status, setStatus]       = useState<string | null>(null);
  const [opponentLeft, setOpponentLeft] = useState<boolean>(false);
  const [feedback, setFeedback]   = useState<{ trueYear: number; points: number } | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [dateInputVisible, setDateInputVisible] = useState<boolean>(false);
  const [overDrop, setOverDrop] = useState(false);
  /** Année posée, en attente de confirmation (ajustable avant l'envoi). */
  const [pendingYear, setPendingYear] = useState<number | null>(null);
  /** Course : progression des deux joueurs. */
  const [race, setRace] = useState<{ host: RaceState; guest: RaceState }>({ host: EMPTY_RACE, guest: EMPTY_RACE });
  const [raceStart] = useState(Date.now());

  const timelineRef = useRef<TimelineHandle>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Un snapshot a déjà été reçu (distingue « pas encore chargé » de « supprimé »). */
  const everRef = useRef(false);
  const statusRef = useRef<string | null>(null);
  /** Sortie volontaire en cours : ne pas redemander de confirmation. */
  const leavingRef = useRef(false);

  // ===== Souscription au salon =====
  useEffect(() => {
    const unsub = subscribeGameState(code, (gs, st, rc) => {
      if (rc) setRace(rc);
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

  // Nouveau tour : aucune année en attente, et le compteur d'inactivité repart.
  const turnNow = gameState?.currentTurn;
  const [turnSince, setTurnSince] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [passing, setPassing] = useState(false);
  useEffect(() => { setPendingYear(null); setTurnSince(Date.now()); setPassing(false); }, [turnNow]);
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

  /** Envoie un placement (glisser-déposer ou saisie clavier). */
  const performPlacement = useCallback(async (guessedYear: number) => {
    if (submitting || !gameState) return;
    const currentEventIndex = gameState.currentTurn;
    const currentEvent = gameState.events[currentEventIndex];
    if (!currentEvent || gameState.activePlayer !== role) return;

    const ecart   = Math.abs(currentEvent.year - guessedYear);
    const points  = calculateScore(effectiveEcart(ecart, currentEvent.year));

    setSubmitting(true);
    setFeedback({ trueYear: currentEvent.year, points });
    timelineRef.current?.scrollToYear(currentEvent.year);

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

  const handleDragMove = useCallback((_x: number, y: number) => {
    timelineRef.current?.getLayout().then((l) => {
      setOverDrop(y >= l.y - 50 && y <= l.y + l.height + 50);
    });
  }, []);

  /** Pose l'année (sans l'envoyer) : le joueur peut l'ajuster puis confirmer. */
  const proposeYear = useCallback((year: number) => {
    const clamped = Math.min(END_YEAR, Math.max(START_YEAR, year));
    setPendingYear(clamped);
    timelineRef.current?.scrollToYear(clamped);
  }, []);

  // Seul un lâcher SUR la frise compte (un lâcher ailleurs ne joue pas le coup).
  const handleDrop = useCallback(async (x: number, y: number) => {
    setOverDrop(false);
    if (!gameState || !timelineRef.current) return;
    const layout = await timelineRef.current.getLayout();
    if (y < layout.y - 50 || y > layout.y + layout.height + 50) return;
    proposeYear(timelineRef.current.getYearForX(x - layout.x + layout.scrollX));
  }, [gameState, proposeYear]);

  const onDateConfirmed = useCallback((year: number) => {
    setDateInputVisible(false);
    proposeYear(year);
  }, [proposeYear]);

  const confirmPending = useCallback(() => {
    if (pendingYear === null) return;
    const y = pendingYear;
    setPendingYear(null);
    void performPlacement(y);
  }, [pendingYear, performPlacement]);

  const statusBar = (
    <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
  );

  // 1) L'adversaire a quitté pendant la partie.
  if (opponentLeft) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        {statusBar}
        <View style={styles.center}>
          <IconBadge name="exit-outline" color="#D85A30" size={72} style={styles.endIcon} />
          <Text style={[styles.endTitle, { color: '#D85A30' }]}>{t('multiplayer.game.opponentLeftTitle')}</Text>
          <Text style={[styles.endBody, { color: colors.text }]}>{t('multiplayer.game.opponentLeftBody')}</Text>
          <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: colors.primary }]} onPress={goHome} activeOpacity={0.85}>
            <Text style={styles.primaryBtnTxt}>{t('common.back')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // 2) Chargement initial.
  if (!gameState) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        {statusBar}
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingTxt, { color: colors.textDim }]}>{t('multiplayer.game.loading')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const myScore  = isRace ? race[role].score : role === 'host' ? gameState.hostScore  : gameState.guestScore;
  const oppScore = isRace ? race[opponentRole].score : role === 'host' ? gameState.guestScore : gameState.hostScore;

  // 3) Partie terminée → écran de fin.
  if (status === 'finished') {
    const isWinner = myScore > oppScore;
    const isTie    = myScore === oppScore;
    const headline = isTie ? t('multiplayer.game.tie') : isWinner ? t('multiplayer.game.youWon') : t('multiplayer.game.youLost');
    const headlineColor = isTie ? colors.text : (isWinner ? '#2E9E5B' : '#D85A30');

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        {statusBar}
        <View style={styles.center}>
          <IconBadge
            name={isTie ? 'people' : isWinner ? 'trophy' : 'flag'}
            color={headlineColor === colors.text ? colors.primary : headlineColor}
            size={72}
            filled={isWinner}
            style={styles.endIcon}
          />
          <Text style={[styles.endTitle, { color: colors.text }]}>{t('multiplayer.game.finished')}</Text>
          <Text style={[styles.endHeadline, { color: headlineColor }]}>{headline}</Text>

          <View style={[styles.scoreCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.scoreRow}>
              <Text style={[styles.scoreLabel, { color: colors.textDim }]}>{t('multiplayer.game.yourScore')}</Text>
              <Text style={[styles.scoreValue, { color: colors.text }]}>{myScore.toLocaleString()} {t('multiplayer.game.ptsSuffix')}</Text>
            </View>
            <View style={[styles.scoreSep, { backgroundColor: colors.border }]} />
            <View style={styles.scoreRow}>
              <Text style={[styles.scoreLabel, { color: colors.textDim }]}>{t('multiplayer.game.opponentScore')}</Text>
              <Text style={[styles.scoreValue, { color: colors.text }]}>{oppScore.toLocaleString()} {t('multiplayer.game.ptsSuffix')}</Text>
            </View>
          </View>

          <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: colors.primary }]} onPress={onFinishBack} activeOpacity={0.85}>
            <Text style={styles.primaryBtnTxt}>{t('common.back')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // 4) Course : les deux joueurs en même temps, sans tours.
  if (isRace) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        {statusBar}
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.turnTxt, { color: colors.text }]}>{t('multiplayer.modeRace')}</Text>
            </View>
            <TouchableOpacity
              style={[styles.quitBtn, { borderColor: colors.border }]}
              onPress={() => confirmQuit(goHome)}
              activeOpacity={0.7}
            >
              <Text style={[styles.quitBtnTxt, { color: colors.text }]}>{t('multiplayer.game.quit')}</Text>
            </TouchableOpacity>
          </View>
        </View>
        <OnlineRaceBoard
          events={gameState.events}
          mine={race[role]}
          opp={race[opponentRole]}
          raceSeconds={RACE_SECONDS}
          onPlace={placeRace}
          onFinish={endMyRace}
        />
      </SafeAreaView>
    );
  }

  // 5) Partie en cours.
  // Chrono de tour : prévenir le joueur actif, permettre à l'autre de passer un tour bloqué.
  const myTurnNow = gameState.activePlayer === role;
  const turnBanner = myTurnNow && idleSec >= TURN_TIMEOUT_SEC - 20 && idleSec < TURN_TIMEOUT_SEC
    ? (
      <View style={[styles.turnBanner, { backgroundColor: colors.surface, borderColor: '#D85A30' }]}>
        <AppIcon name="time-outline" size={16} color="#D85A30" />
        <Text style={[styles.turnBannerTxt, { color: colors.text }]}>
          {t('multiplayer.game.hurry', { n: TURN_TIMEOUT_SEC - idleSec })}
        </Text>
      </View>
    )
    : !myTurnNow && idleSec >= TURN_TIMEOUT_SEC + 5
      ? (
        <View style={[styles.turnBanner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <AppIcon name="hourglass-outline" size={16} color={colors.textDim} />
          <Text style={[styles.turnBannerTxt, { color: colors.text }]}>{t('multiplayer.game.oppIdle')}</Text>
          <TouchableOpacity
            style={[styles.passBtn, { backgroundColor: colors.primary, opacity: passing ? 0.6 : 1 }]}
            onPress={passOpponentTurn}
            disabled={passing}
            activeOpacity={0.85}
          >
            <Text style={styles.passBtnTxt}>{t('multiplayer.game.passTurn')}</Text>
          </TouchableOpacity>
        </View>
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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      {statusBar}

      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.turnTxt, { color: colors.text }]}>
              {t('multiplayer.game.turn', { n: Math.min(gameState.currentTurn + 1, totalTurns), total: totalTurns })}
            </Text>
            <Text style={[styles.statusTxt, { color: isMyTurn ? colors.primary : '#D85A30' }]}>
              {feedback
                ? t('multiplayer.game.placed')
                : (isMyTurn ? t('multiplayer.game.yourTurn') : t('multiplayer.game.opponentThinking'))}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.quitBtn, { borderColor: colors.border }]}
            onPress={() => confirmQuit(goHome)}
            activeOpacity={0.7}
          >
            <Text style={[styles.quitBtnTxt, { color: colors.text }]}>{t('multiplayer.game.quit')}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.scoreBoard}>
          <View style={styles.scoreBoardItem}>
            <Text style={[styles.scoreBoardLabel, { color: colors.textDim }]}>{t('multiplayer.game.you')}</Text>
            <Text style={[styles.scoreBoardValue, { color: colors.text }]}>{myScore.toLocaleString()}</Text>
          </View>
          <View style={[styles.scoreBoardSeparator, { backgroundColor: colors.border }]} />
          <View style={styles.scoreBoardItem}>
            <Text style={[styles.scoreBoardLabel, { color: colors.textDim }]}>{t('multiplayer.game.opponentShort')}</Text>
            <Text style={[styles.scoreBoardValue, { color: colors.text }]}>{oppScore.toLocaleString()}</Text>
          </View>
        </View>
      </View>

      {turnBanner}

      {isImage ? (
        <OnlineImageBoard
          gameState={gameState}
          role={role}
          onSubmit={(eventIndex, guessed, correct, points) => submitPlacement(code, role, eventIndex, guessed, correct, points)}
        />
      ) : isRelative ? (
        <OnlineRelativeBoard
          gameState={gameState}
          role={role}
          onSubmit={(eventIndex, guessed, correct, points) => submitPlacement(code, role, eventIndex, guessed, correct, points)}
        />
      ) : (
      <>
      <View style={styles.timelineContainer}>
        <Timeline
          ref={timelineRef}
          highlight={overDrop}
          playerYear={isMyTurn ? pendingYear : null}
          allowDragMarker={isMyTurn && pendingYear !== null}
          onPlayerYearChange={(y) => setPendingYear(y)}
        />
      </View>

      {showLastOpp && lastOpp && lastOppEvent && (
        <View style={[styles.lastMove, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.lastMoveTxt, { color: colors.textDim }]} numberOfLines={2}>
            {lastOpp.passed
              ? t('multiplayer.game.oppPassed', { truth: formatYear(lastOppEvent.year) })
              : t('multiplayer.game.opponentLast', {
                guess: formatYear(lastOpp.guessedYear),
                truth: formatYear(lastOppEvent.year),
                pts: lastOpp.points,
              })}
          </Text>
        </View>
      )}

      <View style={styles.cardContainer}>
        {isMyTurn && pendingYear !== null && (
          <View style={[styles.confirmBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.confirmSub, { color: colors.textDim }]}>{t('game.confirmTitle')}</Text>
            <View style={styles.yearRow}>
              <TouchableOpacity style={[styles.adjBtn, { backgroundColor: colors.background }]} onPress={() => proposeYear(pendingYear - 1)} accessibilityLabel="-1">
                <Text style={[styles.adjBtnTxt, { color: colors.text }]}>{'\u2212'}</Text>
              </TouchableOpacity>
              <Text style={[styles.confirmYear, { color: colors.primary }]}>{formatYear(pendingYear)}</Text>
              <TouchableOpacity style={[styles.adjBtn, { backgroundColor: colors.background }]} onPress={() => proposeYear(pendingYear + 1)} accessibilityLabel="+1">
                <Text style={[styles.adjBtnTxt, { color: colors.text }]}>+</Text>
              </TouchableOpacity>
            </View>
            <Slider
              style={{ width: '100%', height: 32, marginBottom: 8 }}
              minimumValue={START_YEAR}
              maximumValue={END_YEAR}
              step={1}
              value={pendingYear}
              onValueChange={(v) => proposeYear(Math.round(v))}
              minimumTrackTintColor={colors.primary}
              maximumTrackTintColor={colors.border}
              thumbTintColor={colors.primary}
            />
            <View style={styles.confirmBtns}>
              <TouchableOpacity style={[styles.changeBtn, { backgroundColor: colors.background }]} onPress={() => setPendingYear(null)}>
                <Text style={{ color: colors.textDim, fontWeight: '600' }}>{t('game.changePosition')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.changeBtn, { backgroundColor: colors.primary }]} onPress={confirmPending}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>{t('common.confirm')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {isMyTurn && pendingYear === null && (
          <TouchableOpacity
            style={[styles.keyboardBtn, { backgroundColor: colors.surface, borderColor: colors.primary }]}
            onPress={() => setDateInputVisible(true)}
            activeOpacity={0.8}
          >
            <Text style={[styles.keyboardBtnTxt, { color: colors.primary }]}>{t('game.enterDate.button')}</Text>
          </TouchableOpacity>
        )}

        {currentEvent && pendingYear === null && hideWaitingCard && (
          <View style={[styles.hiddenCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <AppIcon name="eye-off-outline" size={26} color={colors.textDim} />
            <Text style={[styles.hiddenCardTxt, { color: colors.textDim }]}>{t('multiplayer.game.cardHidden')}</Text>
          </View>
        )}

        {currentEvent && pendingYear === null && !hideWaitingCard && (
          <View style={{ opacity: isMyTurn ? 1 : 0.55, width: '100%' }}>
            <DraggableEventCard
              event={currentEvent}
              disabled={!isMyTurn}
              onDrop={handleDrop}
              onDragMove={handleDragMove}
              showCategory={!gameState.hideCategory}
            />
          </View>
        )}

        {feedback && (
          <View
            pointerEvents="none"
            style={[styles.feedbackOverlay, { backgroundColor: colors.surface, borderColor: colors.primary }]}
          >
            <Text style={[styles.feedbackTrue, { color: colors.text }]}>
              {t('multiplayer.game.trueYear', { year: formatYear(feedback.trueYear) })}
            </Text>
            <Text style={[styles.feedbackPoints, { color: colors.primary }]}>
              +{feedback.points} {t('multiplayer.game.ptsSuffix')}
            </Text>
          </View>
        )}
      </View>

      </>
      )}

      <DateInputModal
        visible={dateInputVisible}
        minYear={START_YEAR}
        maxYear={END_YEAR}
        accent={colors.primary}
        colors={colors}
        t={t}
        onConfirm={onDateConfirmed}
        onClose={() => setDateInputVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:   { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },

  keyboardBtn: {
    marginBottom: 14, alignSelf: 'center',
    paddingVertical: 8, paddingHorizontal: 16,
    borderRadius: 8, borderWidth: 1,
  },
  keyboardBtnTxt: { fontSize: 13, fontWeight: '700' },

  header:    { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, borderBottomWidth: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  turnTxt:   { fontSize: 18, fontWeight: '800' },
  statusTxt: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  quitBtn:   { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  quitBtnTxt: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },

  scoreBoard: { flexDirection: 'row', alignItems: 'center', marginTop: 10, paddingTop: 8, gap: 12 },
  scoreBoardItem:      { flex: 1, alignItems: 'center' },
  scoreBoardLabel:     { fontSize: 10, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  scoreBoardValue:     { fontSize: 22, fontWeight: '800', marginTop: 2 },
  scoreBoardSeparator: { width: 1, height: 28 },

  timelineContainer: { paddingTop: 6, paddingBottom: 4 },
  lastMove: { marginHorizontal: 20, marginTop: 6, borderRadius: 10, borderWidth: 1, paddingVertical: 8, paddingHorizontal: 12 },
  lastMoveTxt: { fontSize: 12, textAlign: 'center' },

  cardContainer: { flex: 1, padding: 20, justifyContent: 'center', alignItems: 'center' },
  feedbackOverlay: {
    position: 'absolute', alignSelf: 'center', top: 20,
    paddingVertical: 14, paddingHorizontal: 22,
    borderRadius: 14, borderWidth: 2,
    alignItems: 'center', minWidth: 220,
    elevation: 8, shadowColor: '#000', shadowOpacity: 0.2,
    shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
  },
  feedbackTrue:   { fontSize: 16, fontWeight: '700' },
  feedbackPoints: { fontSize: 24, fontWeight: '800', marginTop: 6 },

  endIcon:     { marginBottom: 14 },
  endTitle:    { fontSize: 26, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  endHeadline: { fontSize: 22, fontWeight: '800', marginBottom: 20, textAlign: 'center' },
  endBody:     { fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 24 },
  scoreCard:   { width: '100%', maxWidth: 340, borderRadius: 14, borderWidth: 1, padding: 16, marginBottom: 24 },
  scoreRow:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  scoreLabel:  { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  scoreValue:  { fontSize: 22, fontWeight: '800' },
  scoreSep:    { height: 1, marginVertical: 6 },

  primaryBtn:    { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 32, minWidth: 200, alignItems: 'center' },
  primaryBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 15, letterSpacing: 0.4 },

  loadingTxt: { marginTop: 16, fontSize: 15, fontWeight: '600' },

  turnBanner:    { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 8, borderWidth: 1, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12 },
  turnBannerTxt: { flex: 1, fontSize: 13, fontWeight: '600' },
  passBtn:       { borderRadius: 8, paddingVertical: 7, paddingHorizontal: 12 },
  passBtnTxt:    { color: '#fff', fontSize: 12, fontWeight: '800' },
  hiddenCard:    { width: '100%', maxWidth: 520, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', padding: 22, alignItems: 'center', gap: 8 },
  hiddenCardTxt: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  confirmBox:  { width: '100%', maxWidth: 520, borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1 },
  confirmSub:  { fontSize: 11, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  yearRow:     { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 6 },
  adjBtn:      { width: 44, height: 44, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  adjBtnTxt:   { fontSize: 22, fontWeight: '700' },
  confirmYear: { fontSize: 28, fontWeight: '800', minWidth: 120, textAlign: 'center' },
  confirmBtns: { flexDirection: 'row', gap: 10, width: '100%' },
  changeBtn:   { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
});
