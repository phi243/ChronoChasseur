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
import type { RoomData } from './multiplayerService';
import { isTrustedUrl } from '../utils/links';

export interface Placement {
  eventIndex: number;
  guessedYear: number;
  correct: boolean;
  points: number;
  /** Tour passé par l'adversaire après une minute sans jouer (0 point). */
  passed?: boolean;
}

/** Délai (s) sans jouer au-delà duquel l'adversaire peut passer le tour (vérifié par les règles Firestore). */
export const TURN_TIMEOUT_SEC = 60;

/**
 * Type de partie :
 *   - 'classic'    : un événement par tour, à dater sur la frise ;
 *   - 'avantapres' : une paire par tour (events[2t], events[2t+1]) ;
 *   - 'frise'      : frise commune, events[0] = carte de départ, le tour t pose events[t + 1].
 * Absent (anciens salons) = 'classic'.
 */
export type GameKind = 'classic' | 'avantapres' | 'frise' | 'img_epoque' | 'img_quiz' | 'race';

/** Durée d'une course en ligne (les deux joueurs jouent en même temps). */
export const RACE_SECONDS = 90;
/** Cartes d'une course (assez pour ne pas en manquer en 90 s). */
export const RACE_CARDS = 15;

/**
 * Course en ligne : progression d'UN joueur, rangée dans le salon à part
 * (`raceHost` / `raceGuest`) pour que chacun n'écrive que la sienne.
 */
export interface RaceState {
  placements: { eventIndex: number; guessedYear: number; points: number }[];
  score: number;
  done: boolean;
}

export const EMPTY_RACE: RaceState = { placements: [], score: 0, done: false };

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
  const kind: GameKind = gameMode === 'course'
    ? 'race'
    : ['avantapres', 'frise', 'img_epoque', 'img_quiz'].includes(gameMode)
      ? (gameMode as GameKind)
      : 'classic';
  const totalTurns = kind === 'avantapres'
    ? Math.floor(events.length / 2)
    : kind === 'frise' ? events.length - 1 : events.length;
  if (totalTurns < 2) throw new Error('no-events');

  await updateDoc(roomRef, {
    status: 'playing',
    // Course : la progression de chaque joueur, à part (cf. règles Firestore).
    ...(kind === 'race' ? { raceHost: EMPTY_RACE, raceGuest: EMPTY_RACE } : {}),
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

/** Cartes reçues de l'autre joueur : liens et images limités à Wikimedia. */
function sanitizeEvents(events: MultiplayerEvent[] | undefined): MultiplayerEvent[] {
  return (events ?? []).map((e) => ({
    ...e,
    source: isTrustedUrl(e.source) ? e.source : '',
    ...(e.image ? { image: { ...e.image, url: isTrustedUrl(e.image.url) ? e.image.url : '' } } : {}),
  }));
}

export function subscribeGameState(
  code: string,
  callback: (
    gameState: GameState | null,
    status: string | null,
    race?: { host: RaceState; guest: RaceState },
    room?: RoomData,
  ) => void,
): () => void {
  const fb = getFirebase();
  if (!fb) return () => {};
  const db = fb.db;

  return onSnapshot(doc(db, 'rooms', code), (snapshot) => {
    if (snapshot.exists()) {
      const data = snapshot.data();
      const gs = data.gameState as GameState | undefined;
      callback(
        gs ? { ...gs, events: sanitizeEvents(gs.events) } : null,
        (data.status as string) || null,
        { host: (data.raceHost as RaceState) ?? EMPTY_RACE, guest: (data.raceGuest as RaceState) ?? EMPTY_RACE },
        data as RoomData,
      );
    } else {
      callback(null, null);
    }
  });
}

/** Course : ajoute un placement à MA progression (sans toucher à celle de l'adversaire). */
export async function submitRacePlacement(
  code: string,
  role: 'host' | 'guest',
  eventIndex: number,
  guessedYear: number,
  points: number,
): Promise<void> {
  const fb = getFirebase();
  if (!fb) throw new Error('firebase-not-ready');
  const db = fb.db;
  const roomRef = doc(db, 'rooms', code);
  const field = role === 'host' ? 'raceHost' : 'raceGuest';
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(roomRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.status !== 'playing') return;
    const race: RaceState = { ...EMPTY_RACE, ...(data[field] as RaceState | undefined) };
    // Coup déjà enregistré (double appui, nouvel essai réseau) : rien à faire.
    if (race.done || race.placements.length !== eventIndex) return;
    race.placements = [...race.placements, { eventIndex, guessedYear, points }];
    race.score += points;
    transaction.update(roomRef, { [field]: race, updatedAt: serverTimestamp() });
  });
}

/**
 * Course : MA course est finie. Si l'adversaire avait fini aussi, la partie se
 * termine. `force` clôt la partie sans l'attendre (adversaire parti en cours).
 */
export async function finishRace(code: string, role: 'host' | 'guest', force = false): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  const db = fb.db;
  const roomRef = doc(db, 'rooms', code);
  const field = role === 'host' ? 'raceHost' : 'raceGuest';
  const other = role === 'host' ? 'raceGuest' : 'raceHost';
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(roomRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.status !== 'playing') return;
    const race: RaceState = { ...EMPTY_RACE, ...(data[field] as RaceState | undefined), done: true };
    const otherDone = !!(data[other] as RaceState | undefined)?.done;
    transaction.update(roomRef, {
      [field]: race,
      status: otherDone || force ? 'finished' : 'playing',
      updatedAt: serverTimestamp(),
    });
  });
}

/**
 * Passe le tour d'un adversaire qui ne joue plus (application fermée,
 * réseau coupé…) : son coup compte 0 point et la main revient. Les règles
 * Firestore n'acceptent ce coup qu'après TURN_TIMEOUT_SEC s sans activité.
 */
export async function passStalledTurn(code: string, myRole: 'host' | 'guest'): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  const db = fb.db;
  const roomRef = doc(db, 'rooms', code);
  const oppRole = myRole === 'host' ? 'guest' : 'host';
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(roomRef);
    if (!snap.exists()) return;
    const data = snap.data();
    const gs = data.gameState as GameState | undefined;
    if (!gs || data.status !== 'playing' || gs.activePlayer !== oppRole) return;
    // Index de la carte du tour, selon le jeu (cf. plateaux en ligne).
    const t = gs.currentTurn;
    const eventIndex = gs.kind === 'avantapres' ? t * 2 : gs.kind === 'frise' ? t + 1 : t;
    gs.placements[oppRole].push({ eventIndex, guessedYear: 0, correct: false, points: 0, passed: true });
    gs.currentTurn += 1;
    gs.activePlayer = myRole;
    let newStatus = data.status;
    if (gs.currentTurn >= (gs.totalTurns ?? gs.events.length)) {
      newStatus = 'finished';
      gs.finishedAt = serverTimestamp();
    }
    transaction.update(roomRef, { status: newStatus, gameState: gs, updatedAt: serverTimestamp() });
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