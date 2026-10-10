/**
 * src/screens/MultiplayerGameScreen.tsx — L15 + L15-HF4 + L15-HF4b
 *
 * Écran de jeu multijoueur en ligne (tour-par-tour).
 *
 * L15-HF4 — Trois corrections :
 *   1. **Scores J1/J2 sous le bandeau de notification** : sur Android, le
 *      `SafeAreaView` de `react-native` ne couvre PAS la status bar. On
 *      ajoute `paddingTop = StatusBar.currentHeight` au header pour que les
 *      scores soient bien sous la barre système.
 *   2. **Saisie directe d'une date** : un bouton « ⌨︎ Saisir une date »
 *      ouvre un modal (`DateInputModal`) où le joueur tape l'année au
 *      clavier (avec un toggle « av. J.-C. » pour les dates négatives).
 *      Sur validation, on appelle directement `submitPlacement` avec
 *      l'année tapée (pas d'étape de confirmation intermédiaire en
 *      multijoueur, contrairement au solo).
 *   3. **Layout aligné sur le solo (HF4b)** : la frise est désormais en
 *      HAUT (sous le header) et la carte en BAS — comme dans `GameScreen`
 *      en solo. Avant la frise était en bas, ce qui était incohérent.
 *      La carte se drag du bas vers la frise du haut, dans les deux modes.
 *
 * Architecture :
 *   - Schéma `gameState` posé par `multiplayerGameService.startGame()` :
 *     events[10], currentTurn 0..9, activePlayer 'host'|'guest', scores.
 *   - Chaque joueur voit la même carte au même moment ; seul l'actif peut
 *     drag-and-dropper sur la frise. Quand il release, on calcule l'écart
 *     côté client, on appelle `submitPlacement()` qui passe le tour à l'autre.
 *   - Quand `currentTurn >= 10`, le service passe `status='finished'`.
 *
 * Améliorations L15 par rapport à L14 (livré par l'IA précédente) :
 *
 *   1. **i18n COMPLÈTE** — Plus aucune chaîne en dur. Tout via `useT()` avec
 *      la sous-section `multiplayer.game.*`. Affichage correct dans les 5
 *      langues (FR/EN/ES/ZH/TR).
 *
 *   2. **Bouton « Quitter » TOUJOURS VISIBLE** — en haut à droite. Confirme
 *      via Alert, puis supprime le doc Firestore (peu importe que tu sois
 *      hôte ou invité). L'adversaire reçoit immédiatement gameState=null et
 *      voit l'écran "L'adversaire a quitté la partie".
 *
 *   3. **Écran ABANDON DÉDIÉ** — Quand `gameState` passe à null après avoir
 *      été non-null (= adversaire a quitté), on affiche un écran clair avec
 *      "L'adversaire a quitté la partie" + bouton "Retour", au lieu d'un
 *      Alert qui se ferme et navigate sans contexte.
 *
 *   4. **Feedback visuel post-placement** — Après chaque placement, on
 *      affiche pendant 1.8 s un overlay avec la vraie année et les points
 *      gagnés, AVANT que le tour passe (utile sur le tour-par-tour pour
 *      que chacun comprenne ce qui s'est passé chez l'autre).
 *
 *   5. **Garde-fou drag inactif** — Au tour de l'adversaire, la carte est
 *      bien désactivée (déjà OK en L14 via `disabled={!isMyTurn}`), mais en
 *      L15 on grise aussi visuellement la carte + on affiche "L'adversaire
 *      réfléchit…" en gros.
 */

import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView, ActivityIndicator, Alert,
  TouchableOpacity, StatusBar, Platform,
} from 'react-native';
import { useRoute, useNavigation, useFocusEffect } from '@react-navigation/native';
import { doc, deleteDoc } from 'firebase/firestore';

import Timeline, { TimelineHandle } from '../components/Timeline';
import DraggableEventCard from '../components/DraggableEventCard';
import DateInputModal from '../components/DateInputModal';
import {
  subscribeGameState, submitPlacement, GameState,
} from '../services/multiplayerGameService';
import { getFirebase } from '../services/firebaseClient';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { START_YEAR, END_YEAR } from '../constants/game';

/** L15-HF4 — hauteur de la status bar Android (0 sur iOS, le SafeAreaView le gère). */
const ANDROID_STATUS_BAR_H = Platform.OS === 'android' ? (StatusBar.currentHeight || 0) : 0;

/** Durée d'affichage du feedback (vraie année + points) après placement. */
const FEEDBACK_MS = 1800;

export default function MultiplayerGameScreen() {
  const { colors, theme } = useTheme();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const t = useT();
  const { code, role } = route.params as { code: string; role: 'host' | 'guest' };

  const [gameState, setGameState] = useState<GameState | null>(null);
  const [status, setStatus]       = useState<string | null>(null);
  /** True dès qu'on a reçu un snapshot non-null une fois. Sert à distinguer
   *  "salon pas encore prêt" de "salon disparu". */
  const [ever, setEver]           = useState<boolean>(false);
  /** Salon supprimé pendant qu'on jouait (= adversaire a quitté). */
  const [opponentLeft, setOpponentLeft] = useState<boolean>(false);
  /** Feedback visuel après mon placement (avant le tick du tour suivant). */
  const [feedback, setFeedback]   = useState<{
    trueYear: number; guessedYear: number; points: number;
  } | null>(null);
  /** Empêche les double-submit (drag plusieurs fois pendant FEEDBACK_MS). */
  const [submitting, setSubmitting] = useState<boolean>(false);
  /** L15-HF4 — modal de saisie directe d'une date au clavier. */
  const [dateInputVisible, setDateInputVisible] = useState<boolean>(false);

  const timelineRef = useRef<TimelineHandle>(null);
  const feedbackTimerRef = useRef<NodeJS.Timeout | null>(null);

  // ===== Souscription au gameState =====
  useEffect(() => {
    const unsub = subscribeGameState(code, (gs, st) => {
      if (gs == null && st == null) {
        // Le doc n'existe plus. Si on avait déjà reçu des données avant,
        // c'est que l'adversaire a quitté.
        if (ever) {
          setOpponentLeft(true);
        }
        return;
      }
      if (gs) {
        setGameState(gs);
        setEver(true);
      }
      if (st) setStatus(st);
    });
    return () => unsub();
  }, [code, ever]);

  // Cleanup du timer de feedback à la sortie.
  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  // Block du back système Android pendant la partie — on demande confirmation.
  useFocusEffect(
    useCallback(() => {
      const sub = navigation.addListener('beforeRemove', (e: any) => {
        // Si on a déjà quitté volontairement (status finished + bouton OK)
        // ou si l'adversaire est parti, on laisse passer.
        if (status === 'finished' || opponentLeft) return;
        e.preventDefault();
        confirmQuit(() => navigation.dispatch(e.data.action));
      });
      return sub;
    }, [navigation, status, opponentLeft]),
  );

  const deleteRoom = useCallback(async (): Promise<void> => {
    try {
      const fb = getFirebase();
      if (!fb) return;
      await deleteDoc(doc(fb.db, 'rooms', code));
    } catch {
      /* salon déjà supprimé → on s'en moque */
    }
  }, [code]);

  const confirmQuit = useCallback((onConfirm: () => void) => {
    Alert.alert(
      t('multiplayer.game.quitTitle'),
      t('multiplayer.game.quitBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('multiplayer.game.quitCta'),
          style: 'destructive',
          onPress: async () => {
            await deleteRoom();
            onConfirm();
          },
        },
      ],
    );
  }, [t, deleteRoom]);

  const onQuit = useCallback(() => {
    confirmQuit(() => navigation.replace('MultijoueurAccueil'));
  }, [confirmQuit, navigation]);

  const onBackFromOpponentLeft = useCallback(() => {
    navigation.replace('MultijoueurAccueil');
  }, [navigation]);

  const onFinishBack = useCallback(async () => {
    // À la fin, on supprime aussi le salon (le perdant ET le gagnant
    // libèrent la ressource). deleteDoc est idempotent côté Firestore.
    await deleteRoom();
    navigation.replace('MultijoueurAccueil');
  }, [deleteRoom, navigation]);

  /**
   * Soumet un placement (commun au drag-and-drop ET à la saisie clavier).
   * Calcule l'écart, les points, affiche le feedback puis transmet à Firestore.
   */
  const performPlacement = useCallback(async (guessedYear: number) => {
    if (submitting) return;
    if (!gameState) return;
    const currentEventIndex = gameState.currentTurn;
    const currentEvent = gameState.events[currentEventIndex];
    if (!currentEvent) return;
    if (gameState.activePlayer !== role) return;

    const ecart   = Math.abs(currentEvent.year - guessedYear);
    const correct = ecart <= 10;
    const points  = Math.max(0, 100 - ecart);

    setSubmitting(true);
    setFeedback({
      trueYear: currentEvent.year,
      guessedYear,
      points,
    });

    try {
      await submitPlacement(code, role, currentEventIndex, guessedYear, correct, points);
    } catch {
      // Si la transaction échoue (rare), on annule juste le feedback local
      // et on laisse le joueur retenter.
    }

    // Laisser le feedback visible avant de passer la main.
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setFeedback(null);
      setSubmitting(false);
    }, FEEDBACK_MS);
  }, [submitting, gameState, role, code]);

  // ===== Drag handler =====
  const handleDrop = useCallback(async (x: number, _y: number) => {
    if (!gameState || !timelineRef.current) return;
    const layout = await timelineRef.current.getLayout();
    const relativeX = x - layout.x + layout.scrollX;
    const guessedYear = timelineRef.current.getYearForX(relativeX);
    await performPlacement(guessedYear);
  }, [gameState, performPlacement]);

  // L15-HF4 — callback du modal de saisie clavier.
  const onDateConfirmed = useCallback((year: number) => {
    setDateInputVisible(false);
    void performPlacement(year);
  }, [performPlacement]);

  // ===== Rendus conditionnels =====

  // 1) L'adversaire a quitté pendant la partie.
  if (opponentLeft) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background, paddingTop: ANDROID_STATUS_BAR_H }]}>
        <StatusBar
          barStyle={theme === 'dark' ? 'light-content' : 'dark-content'}
          backgroundColor={colors.background}
        />
        <View style={styles.center}>
          <Text style={[styles.endTitle, { color: '#D85A30' }]}>
            {t('multiplayer.game.opponentLeftTitle')}
          </Text>
          <Text style={[styles.endBody, { color: colors.text }]}>
            {t('multiplayer.game.opponentLeftBody')}
          </Text>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            onPress={onBackFromOpponentLeft}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnTxt}>{t('common.back')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // 2) Chargement initial.
  if (!gameState) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background, paddingTop: ANDROID_STATUS_BAR_H }]}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingTxt, { color: colors.textDim }]}>
            {t('multiplayer.game.loading')}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // 3) Partie terminée → écran de fin.
  if (status === 'finished') {
    const myScore       = role === 'host' ? gameState.hostScore  : gameState.guestScore;
    const opponentScore = role === 'host' ? gameState.guestScore : gameState.hostScore;
    const isWinner = myScore > opponentScore;
    const isTie    = myScore === opponentScore;

    const headline = isTie
      ? t('multiplayer.game.tie')
      : isWinner
        ? t('multiplayer.game.youWon')
        : t('multiplayer.game.youLost');
    const headlineColor = isTie ? colors.text : (isWinner ? '#4CAF50' : '#D85A30');

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background, paddingTop: ANDROID_STATUS_BAR_H }]}>
        <StatusBar
          barStyle={theme === 'dark' ? 'light-content' : 'dark-content'}
          backgroundColor={colors.background}
        />
        <View style={styles.center}>
          <Text style={[styles.endTitle, { color: colors.text }]}>
            {t('multiplayer.game.finished')}
          </Text>
          <Text style={[styles.endHeadline, { color: headlineColor }]}>
            {headline}
          </Text>

          <View style={[styles.scoreCard, {
            backgroundColor: colors.surface, borderColor: colors.border,
          }]}>
            <View style={styles.scoreRow}>
              <Text style={[styles.scoreLabel, { color: colors.textDim }]}>
                {t('multiplayer.game.yourScore')}
              </Text>
              <Text style={[styles.scoreValue, { color: colors.text }]}>
                {myScore} {t('multiplayer.game.ptsSuffix')}
              </Text>
            </View>
            <View style={[styles.scoreSep, { backgroundColor: colors.border }]} />
            <View style={styles.scoreRow}>
              <Text style={[styles.scoreLabel, { color: colors.textDim }]}>
                {t('multiplayer.game.opponentScore')}
              </Text>
              <Text style={[styles.scoreValue, { color: colors.text }]}>
                {opponentScore} {t('multiplayer.game.ptsSuffix')}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            onPress={onFinishBack}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnTxt}>{t('common.back')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // 4) Partie en cours.
  const isMyTurn = gameState.activePlayer === role && !feedback;
  const currentEventIndex = gameState.currentTurn;
  const currentEvent = gameState.events[currentEventIndex];

  const myScore = role === 'host' ? gameState.hostScore  : gameState.guestScore;
  const oppScore = role === 'host' ? gameState.guestScore : gameState.hostScore;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background, paddingTop: ANDROID_STATUS_BAR_H }]}>
      <StatusBar
        barStyle={theme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.turnTxt, { color: colors.text }]}>
              {t('multiplayer.game.turn')
                .replace('{{n}}', String(gameState.currentTurn + 1))
                .replace('{{total}}', String(gameState.events.length))}
            </Text>
            <Text style={[styles.statusTxt, {
              color: isMyTurn ? colors.primary : '#D85A30',
            }]}>
              {feedback
                ? t('multiplayer.game.placed')
                : (isMyTurn
                    ? t('multiplayer.game.yourTurn')
                    : t('multiplayer.game.opponentThinking'))}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.quitBtn, { borderColor: colors.border }]}
            onPress={onQuit}
            activeOpacity={0.7}
          >
            <Text style={[styles.quitBtnTxt, { color: colors.text }]}>
              {t('multiplayer.game.quit')}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.scoreBoard}>
          <View style={styles.scoreBoardItem}>
            <Text style={[styles.scoreBoardLabel, { color: colors.textDim }]}>
              {t('multiplayer.game.you')}
            </Text>
            <Text style={[styles.scoreBoardValue, { color: colors.text }]}>
              {myScore}
            </Text>
          </View>
          <View style={styles.scoreBoardSeparator} />
          <View style={styles.scoreBoardItem}>
            <Text style={[styles.scoreBoardLabel, { color: colors.textDim }]}>
              {t('multiplayer.game.opponentShort')}
            </Text>
            <Text style={[styles.scoreBoardValue, { color: colors.text }]}>
              {oppScore}
            </Text>
          </View>
        </View>
      </View>

      {/* L15-HF4b — Frise EN HAUT (comme dans le solo), juste sous le header. */}
      <View style={styles.timelineContainer}>
        <Timeline ref={timelineRef} />
      </View>

      <View style={styles.cardContainer}>
        {/* Bouton clavier au-dessus de la carte (zone facile à atteindre). */}
        {isMyTurn && !feedback && (
          <TouchableOpacity
            style={[styles.keyboardBtn, { backgroundColor: colors.surface, borderColor: colors.primary }]}
            onPress={() => setDateInputVisible(true)}
            activeOpacity={0.8}
          >
            <Text style={[styles.keyboardBtnTxt, { color: colors.primary }]}>
              {t('game.enterDate.button')}
            </Text>
          </TouchableOpacity>
        )}

        {currentEvent && (
          <View style={{ opacity: isMyTurn ? 1 : 0.55 }}>
            <DraggableEventCard
              event={currentEvent}
              disabled={!isMyTurn}
              onDrop={handleDrop}
              onDragMove={() => {}}
            />
          </View>
        )}

        {feedback && currentEvent && (
          <View
            pointerEvents="none"
            style={[styles.feedbackOverlay, {
              backgroundColor: colors.surface, borderColor: colors.primary,
            }]}
          >
            <Text style={[styles.feedbackTrue, { color: colors.text }]}>
              {t('multiplayer.game.trueYear')
                .replace(
                  '{{year}}',
                  feedback.trueYear < 0
                    ? `${Math.abs(feedback.trueYear)} ${t('multiplayer.game.bc')}`
                    : String(feedback.trueYear),
                )}
            </Text>
            <Text style={[styles.feedbackPoints, { color: colors.primary }]}>
              +{feedback.points} {t('multiplayer.game.ptsSuffix')}
            </Text>
          </View>
        )}
      </View>

      {/* L15-HF4 — modal de saisie clavier. */}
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

  // L15-HF4 — bouton de saisie clavier (au-dessus de la carte, sous la frise).
  keyboardBtn: {
    marginBottom: 14, alignSelf: 'center',
    paddingVertical: 8, paddingHorizontal: 16,
    borderRadius: 8, borderWidth: 1,
  },
  keyboardBtnTxt: { fontSize: 13, fontWeight: '700' },

  // ===== Header =====
  header:    { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, borderBottomWidth: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  turnTxt:   { fontSize: 18, fontWeight: '800' },
  statusTxt: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  quitBtn:   {
    borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6,
  },
  quitBtnTxt: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },

  scoreBoard: {
    flexDirection: 'row', alignItems: 'center', marginTop: 10,
    paddingTop: 8, gap: 12,
  },
  scoreBoardItem:      { flex: 1, alignItems: 'center' },
  scoreBoardLabel:     { fontSize: 10, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  scoreBoardValue:     { fontSize: 22, fontWeight: '800', marginTop: 2 },
  scoreBoardSeparator: { width: 1, height: 28, backgroundColor: 'rgba(127,127,127,0.3)' },

  // ===== Timeline (HF4b : en HAUT, sous le header) =====
  timelineContainer: { paddingTop: 6, paddingBottom: 4 },

  // ===== Card + feedback (HF4b : en BAS) =====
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

  // ===== Écran de fin / abandon =====
  endTitle:    { fontSize: 26, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  endHeadline: { fontSize: 22, fontWeight: '800', marginBottom: 20, textAlign: 'center' },
  endBody:     { fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 24 },
  scoreCard:   {
    width: '100%', maxWidth: 340, borderRadius: 14, borderWidth: 1,
    padding: 16, marginBottom: 24,
  },
  scoreRow:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  scoreLabel:  { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  scoreValue:  { fontSize: 22, fontWeight: '800' },
  scoreSep:    { height: 1, marginVertical: 6 },

  primaryBtn:    { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 32, minWidth: 200, alignItems: 'center' },
  primaryBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 15, letterSpacing: 0.4 },

  loadingTxt: { marginTop: 16, fontSize: 15, fontWeight: '600' },
});
