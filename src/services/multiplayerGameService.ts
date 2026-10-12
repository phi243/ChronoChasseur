/**
 * src/services/multiplayerGameService.ts — L15+
 *
 * Logique de synchronisation du gameplay multijoueur.
 */

import {
  doc, getDoc, updateDoc, onSnapshot, runTransaction, serverTimestamp,
} from 'firebase/firestore';
import { getFirebase } from './firebaseClient';
import { pickMultiplayerEvents, MultiplayerEvent } from './multiplayerEventsService';
import type { WikiLang } from './wikiEventsService';

export interface Placement {
  eventIndex: number;
  guessedYear: number;
  correct: boolean;
  points: number;
}

/**
 * Type de partie :
 *   - 'classic'    : un événement par tour, à dater sur la frise ;
 *   - 'avantapres' : une paire par tour (events[2t], events[2t+1]) ;
 *   - 'frise'      : frise commune, events[0] = carte de départ, le tour t pose events[t + 1].
 * Absent (anciens salons) = 'classic'.
 */
export type GameKind = 'classic' | 'avantapres' | 'frise' | 'img_epoque' | 'img_quiz';

export interface GameState {
  kind?:        GameKind;
  /** Duel classique : les deux joueurs placent la même carte à chaque manche. */
  sameCard?:    boolean;
  /** Expert : la catégorie des cartes est masquée. */
  hideCategory?: boolean;
  /** Nombre de tours de la partie (absent = un tour par événement). */
  totalTurns?:  number;
  currentTurn:  number;
  activePlayer: 'host' | 'guest';
  events:       MultiplayerEvent[];
  placements:   {
    host:  Placement[];
    guest: Placement[];
  };
  hostScore:   number;
  guestScore:  number;
  startedAt:   unknown;
  finishedAt:  unknown | null;
}

export async function startGame(code: string, language: string): Promise<void> {
  const fb = getFirebase();
  if (!fb) throw new Error('firebase-not-ready');
  const db = fb.db;

  const roomRef = doc(db, 'rooms', code);
  const roomSnap = await getDoc(roomRef);
  if (!roomSnap.exists()) throw new Error('room-not-found');
  
  const roomData = roomSnap.data();
  const gameMode = roomData.gameMode || 'classique';
  const gameFilters = roomData.gameFilters || {};

  // Pioche thématique dynamique
  const events = await pickMultiplayerEvents(
    language as WikiLang,
    gameMode,
    gameFilters
  );

  if (events.length < 1) {
    throw new Error('no-events');
  }
  const kind: GameKind = ['avantapres', 'frise', 'img_epoque', 'img_quiz'].includes(gameMode)
    ? (gameMode as GameKind)
    : 'classic';
  const totalTurns = kind === 'avantapres'
    ? Math.floor(events.length / 2)
    : kind === 'frise' ? events.length - 1 : events.length;
  if (totalTurns < 2) throw new Error('no-events');

  await updateDoc(roomRef, {
    status: 'playing',
    gameState: {
      kind,
      totalTurns,
      sameCard:     kind === 'classic',
      hideCategory: gameMode === 'expert',
      currentTurn:  0,
      activePlayer: 'host',
      events,
      placements:   { host: [], guest: [] },
      hostScore:    0,
      guestScore:   0,
      startedAt:    serverTimestamp(),
      finishedAt:   null,
    },
    updatedAt: serverTimestamp(),
  });
}

export function subscribeGameState(
  code: string,
  callback: (gameState: GameState | null, status: string | null) => void,
): () => void {
  const fb = getFirebase();
  if (!fb) return () => {};
  const db = fb.db;

  return onSnapshot(doc(db, 'rooms', code), (snapshot) => {
    if (snapshot.exists()) {
      const data = snapshot.data();
      callback((data.gameState as GameState) || null, (data.status as string) || null);
    } else {
      callback(null, null);
    }
  });
}

export async function submitPlacement(
  code: string,
  role: 'host' | 'guest',
  eventIndex: number,
  guessedYear: number,
  correct: boolean,
  points: number,
): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  const db = fb.db;

  const roomRef = doc(db, 'rooms', code);
  await runTransaction(db, async (transaction) => {
    const docSnap = await transaction.get(roomRef);
    if (!docSnap.exists()) return;
    const data = docSnap.data();
    const gs = data.gameState as GameState | undefined;
    if (!gs) return;

    if (data.status === 'finished') return;

    gs.placements[role].push({ eventIndex, guessedYear, correct, points });

    if (role === 'host') gs.hostScore  += points;
    else                 gs.guestScore += points;

    gs.currentTurn  += 1;
    gs.activePlayer  = gs.activePlayer === 'host' ? 'guest' : 'host';

    // Condition de fin de partie basée dynamiquement sur la taille du deck pioché
    let newStatus = data.status;
    if (gs.currentTurn >= (gs.totalTurns ?? gs.events.length)) {
      newStatus = 'finished';
      gs.finishedAt = serverTimestamp();
    }

    transaction.update(roomRef, {
      status:    newStatus,
      gameState: gs,
      updatedAt: serverTimestamp(),
    });
  });
}