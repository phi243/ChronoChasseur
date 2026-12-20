/**
 * src/services/multiplayerService.ts — L15+
 *
 * Gère les salons multijoueur sur Firestore avec support des modes de jeu.
 */

import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot,
  serverTimestamp, FieldValue, Timestamp,
} from 'firebase/firestore';
import {
  initFirebase, ensureAnonymousAuth, getFirebaseError, getFirebase as getFirebaseHandles,
} from './firebaseClient';
import { getMultiplayerPseudo, setMultiplayerPseudo, type LangCode } from './settingsService';
import { withTimeout } from '../utils/async';
import { isOffensivePseudo } from '../utils/pseudo';
import { i18n } from '../i18n';

export type RoomStatus = 'waiting' | 'ready' | 'playing' | 'finished';

export interface RoomData {
  code:        string;
  hostUid:     string;
  hostPseudo:  string;
  guestUid:    string | null;
  guestPseudo: string | null;
  guestReady:  boolean;
  status:      RoomStatus;
  language:    LangCode;
  gameMode:    string;        // 'classique' | 'thematique' | 'siecle' | 'pays'
  gameFilters: any;           // Paramètres de filtrage associés au mode
  createdAt?:  unknown;
  updatedAt?:  unknown;
  /** Date d'expiration (politique TTL Firestore : supprime les salons abandonnés). */
  expiresAt?:  unknown;
}

export interface CreateRoomResult {
  code: string;
  hostUid: string;
}

export interface JoinRoomResult {
  code: string;
  guestUid: string;
  room: RoomData;
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH   = 6;
/** Durée de vie d'un salon : au-delà, la politique TTL Firestore le supprime. */
const ROOM_TTL_MS   = 24 * 60 * 60 * 1000;

function generateCode(): string {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return s;
}

export function normalizeCode(input: string): string {
  return (input || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .split('')
    .filter((c) => CODE_ALPHABET.includes(c))
    .join('')
    .slice(0, CODE_LENGTH);
}

export function isValidCode(code: string): boolean {
  return normalizeCode(code).length === CODE_LENGTH;
}

/** Au-delà, on considère que le téléphone n'a pas de connexion utilisable. */
const NETWORK_TIMEOUT_MS = 12000;

/** Exécute une action en ligne ; panne ou lenteur du réseau → erreur « offline ». */
async function online<T>(action: () => Promise<T>): Promise<T> {
  const timedOut = Symbol('timeout');
  let failure: unknown = null;
  const result = await withTimeout<T | typeof timedOut>(
    action().catch((err) => { failure = err ?? new Error('unknown'); return timedOut; }),
    NETWORK_TIMEOUT_MS, timedOut,
  );
  if (failure) throw isNetworkError(failure) ? new Error('offline') : failure;
  if (result === timedOut) throw new Error('offline');
  return result as T;
}

/** L'erreur vient-elle d'une absence de connexion ? */
export function isNetworkError(err: any): boolean {
  const code = String(err?.code ?? '');
  const message = String(err?.message ?? err ?? '');
  return message === 'offline' || code === 'unavailable' || code === 'auth/network-request-failed'
    || /client is offline|network request failed|network-request-failed/i.test(message);
}

/** Identité en ligne ; distingue « pas de réseau » d'un vrai refus. */
async function requireUid(): Promise<string> {
  const uid = await ensureAnonymousAuth();
  if (uid) return uid;
  throw new Error(isNetworkError(getFirebaseError()) ? 'offline' : 'auth-failed');
}

/** Pseudo à afficher pour un autre joueur : neutre s'il est absent ou injurieux. */
export function displayPseudo(pseudo: string | null | undefined): string {
  const p = String(pseudo ?? '').trim().slice(0, 24);
  return p && !isOffensivePseudo(p) ? p : i18n.t('multiplayer.defaultPseudo');
}

export function createRoom(
  pseudo: string,
  language: LangCode,
  gameMode: string = 'classique',
  gameFilters: any = {},
  /** Code imposé (revanche) ; sinon tiré au sort. */
  fixedCode?: string,
): Promise<CreateRoomResult> {
  return online(() => openRoom(pseudo, language, gameMode, gameFilters, fixedCode));
}

async function openRoom(
  pseudo: string, language: LangCode, gameMode: string, gameFilters: any, fixedCode?: string,
): Promise<CreateRoomResult> {
  const fb = await initFirebase();
  if (!fb) throw new Error('firebase-not-ready');

  const uid = await requireUid();

  for (let attempt = 0; attempt < (fixedCode ? 1 : 5); attempt++) {
    const code = fixedCode ?? generateCode();
    const ref = doc(fb.db, 'rooms', code);
    const snap = await getDoc(ref);
    if (snap.exists()) continue;

    const data: Omit<RoomData, 'createdAt' | 'updatedAt'> & {
      createdAt: FieldValue;
      updatedAt: FieldValue;
    } = {
      code,
      hostUid: uid,
      hostPseudo: pseudo.trim().slice(0, 24) || i18n.t('multiplayer.defaultPseudo'),
      guestUid: null,
      guestPseudo: null,
      guestReady: false,
      status: 'waiting',
      language,
      gameMode,
      gameFilters,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      expiresAt: Timestamp.fromMillis(Date.now() + ROOM_TTL_MS),
    };

    await setDoc(ref, data);
    return { code, hostUid: uid };
  }

  throw new Error('room-create-collision');
}

export function joinRoom(rawCode: string, pseudo: string): Promise<JoinRoomResult> {
  return online(() => enterRoom(rawCode, pseudo));
}

async function enterRoom(rawCode: string, pseudo: string): Promise<JoinRoomResult> {
  const fb = await initFirebase();
  if (!fb) throw new Error('firebase-not-ready');

  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) throw new Error('invalid-code');

  const uid = await requireUid();

  const ref = doc(fb.db, 'rooms', code);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('room-not-found');

  const room = snap.data() as RoomData;

  if (room.hostUid === uid) {
    return { code, guestUid: uid, room };
  }

  if (room.guestUid === uid) {
    await updateDoc(ref, {
      guestPseudo: pseudo.trim().slice(0, 24) || i18n.t('multiplayer.defaultPseudo'),
      updatedAt: serverTimestamp(),
    });
    return { code, guestUid: uid, room };
  }

  if (room.guestUid && room.guestUid !== uid) {
    throw new Error('room-full');
  }
  if (room.status !== 'waiting') {
    throw new Error('room-in-progress');
  }

  await updateDoc(ref, {
    guestUid: uid,
    guestPseudo: pseudo.trim().slice(0, 24) || i18n.t('multiplayer.defaultPseudo'),
    guestReady: false,
    status: 'waiting',
    updatedAt: serverTimestamp(),
  });

  const after = await getDoc(ref);
  return {
    code,
    guestUid: uid,
    room: after.data() as RoomData,
  };
}

export function subscribeRoom(
  code: string,
  cb: (room: RoomData | null, error: string | null) => void,
): () => void {
  const fb = getFirebaseHandles();
  if (!fb) {
    cb(null, 'firebase-not-ready');
    return () => {};
  }

  const ref = doc(fb.db, 'rooms', code);
  const unsub = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        cb(null, null);
        return;
      }
      cb(snap.data() as RoomData, null);
    },
    (err) => {
      cb(null, err.message || 'snapshot-error');
    },
  );
  return unsub;
}

export async function leaveRoom(code: string): Promise<void> {
  const fb = await initFirebase();
  if (!fb) return;

  const uid = await ensureAnonymousAuth();
  if (!uid) return;

  const ref = doc(fb.db, 'rooms', code);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const room = snap.data() as RoomData;

  if (room.hostUid === uid) {
    await deleteDoc(ref);
    return;
  }

  if (room.guestUid === uid) {
    await updateDoc(ref, {
      guestUid: null,
      guestPseudo: null,
      guestReady: false,
      status: 'waiting',
      updatedAt: serverTimestamp(),
    });
  }
}

export async function markGuestReady(code: string, ready: boolean): Promise<void> {
  const fb = await initFirebase();
  if (!fb) return;

  const uid = await ensureAnonymousAuth();
  if (!uid) return;

  const ref = doc(fb.db, 'rooms', code);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const room = snap.data() as RoomData;
  if (room.guestUid !== uid) return;

  await updateDoc(ref, {
    guestReady: ready,
    status: ready ? 'ready' : 'waiting',
    updatedAt: serverTimestamp(),
  });
}

// ===== Revanche =====

/**
 * Code du salon de revanche : déduit du code de la partie finie, donc connu
 * des deux joueurs sans rien s'envoyer. Le premier qui demande la revanche
 * ouvre ce salon, l'autre le rejoint.
 */
export function rematchCode(code: string): string {
  let h = 2166136261;
  const key = `revanche|${code}`;
  let out = '';
  for (let k = 0; k < CODE_LENGTH; k++) {
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i) + k; h = Math.imul(h, 16777619); }
    out += CODE_ALPHABET[(h >>> 0) % CODE_ALPHABET.length];
  }
  return out;
}

/** Demande (ou accepte) une revanche : même jeu, mêmes filtres. */
export async function startRematch(previous: RoomData): Promise<{ code: string; role: 'host' | 'guest' }> {
  const code = rematchCode(previous.code);
  const pseudo = await getOrCreatePseudo();
  const join = async () => {
    const res = await joinRoom(code, pseudo);
    const role = res.room.hostUid === res.guestUid ? 'host' as const : 'guest' as const;
    // Accepter la revanche, c'est déjà être prêt.
    if (role === 'guest') await markGuestReady(code, true).catch(() => {});
    return { code, role };
  };
  try {
    return await join();
  } catch (err: any) {
    if (err?.message !== 'room-not-found') throw err;
  }
  try {
    await createRoom(pseudo, previous.language, previous.gameMode, previous.gameFilters ?? {}, code);
    return { code, role: 'host' };
  } catch (err: any) {
    if (isNetworkError(err)) throw err;
    // Les deux joueurs ont appuyé en même temps : l'autre a créé le salon.
    return join();
  }
}

/** Clé i18n du message à afficher pour une erreur du service multijoueur. */
export function multiplayerErrorKey(err?: unknown): string {
  if (isNetworkError(err)) return 'multiplayer.errOffline';
  const code = typeof err === 'string' ? err : (err as any)?.message;
  switch (code) {
    case 'room-not-found':        return 'multiplayer.errRoomNotFound';
    case 'room-full':             return 'multiplayer.errRoomFull';
    case 'room-in-progress':      return 'multiplayer.errRoomInProgress';
    case 'invalid-code':          return 'multiplayer.codeInvalid';
    case 'auth-failed':           return 'multiplayer.errAuthFailed';
    case 'firebase-not-ready':    return 'multiplayer.firebaseNotReady';
    case 'room-create-collision': return 'multiplayer.errCreateRetry';
    case 'no-events':             return 'multiplayer.game.errNoEvents';
    default:                      return 'multiplayer.errGeneric';
  }
}

/** Pseudo enregistré, ou un pseudo par défaut créé et mémorisé au premier usage. */
export async function getOrCreatePseudo(): Promise<string> {
  const current = getMultiplayerPseudo();
  if (current && !isOffensivePseudo(current)) return current;
  const generated = generateDefaultPseudo();
  await setMultiplayerPseudo(generated);
  return generated;
}

export function generateDefaultPseudo(): string {
  const n = Math.floor(1000 + Math.random() * 9000);
  return `${i18n.t('multiplayer.defaultPseudo')}${n}`;
}

export function validatePseudo(pseudo: string): null | 'too-short' | 'too-long' | 'invalid-chars' | 'offensive' {
  const trimmed = (pseudo || '').trim();
  if (trimmed.length < 2) return 'too-short';
  if (trimmed.length > 16) return 'too-long';
  if (!/^[\p{L}\p{N}\s\-._]+$/u.test(trimmed)) return 'invalid-chars';
  if (isOffensivePseudo(trimmed)) return 'offensive';
  return null;
}

/** Clé i18n du message pour un pseudo refusé. */
export const PSEUDO_ERROR_KEY = {
  'too-short': 'multiplayer.pseudoTooShort',
  'too-long': 'multiplayer.pseudoTooLong',
  'invalid-chars': 'multiplayer.pseudoInvalidChars',
  offensive: 'multiplayer.pseudoOffensive',
} as const;
