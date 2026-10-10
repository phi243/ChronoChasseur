/**
 * src/services/multiplayerService.ts — L15+
 *
 * Gère les salons multijoueur sur Firestore avec support des modes de jeu.
 */

import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot,
  serverTimestamp, FieldValue, Timestamp,
} from 'firebase/firestore';
import { initFirebase, ensureAnonymousAuth, getFirebase as getFirebaseHandles } from './firebaseClient';
import { getMultiplayerPseudo, setMultiplayerPseudo, type LangCode } from './settingsService';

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

export async function createRoom(
  pseudo: string,
  language: LangCode,
  gameMode: string = 'classique',
  gameFilters: any = {}
): Promise<CreateRoomResult> {
  const fb = await initFirebase();
  if (!fb) throw new Error('firebase-not-ready');

  const uid = await ensureAnonymousAuth();
  if (!uid) throw new Error('auth-failed');

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();
    const ref = doc(fb.db, 'rooms', code);
    const snap = await getDoc(ref);
    if (snap.exists()) continue;

    const data: Omit<RoomData, 'createdAt' | 'updatedAt'> & {
      createdAt: FieldValue;
      updatedAt: FieldValue;
    } = {
      code,
      hostUid: uid,
      hostPseudo: pseudo.trim().slice(0, 24) || 'Hôte',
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

export async function joinRoom(
  rawCode: string,
  pseudo: string,
): Promise<JoinRoomResult> {
  const fb = await initFirebase();
  if (!fb) throw new Error('firebase-not-ready');

  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) throw new Error('invalid-code');

  const uid = await ensureAnonymousAuth();
  if (!uid) throw new Error('auth-failed');

  const ref = doc(fb.db, 'rooms', code);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('room-not-found');

  const room = snap.data() as RoomData;

  if (room.hostUid === uid) {
    return { code, guestUid: uid, room };
  }

  if (room.guestUid === uid) {
    await updateDoc(ref, {
      guestPseudo: pseudo.trim().slice(0, 24) || 'Invité',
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
    guestPseudo: pseudo.trim().slice(0, 24) || 'Invité',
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

/** Clé i18n du message à afficher pour une erreur du service multijoueur. */
export function multiplayerErrorKey(code?: string): string {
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
  if (current) return current;
  const generated = generateDefaultPseudo();
  await setMultiplayerPseudo(generated);
  return generated;
}

export function generateDefaultPseudo(): string {
  const n = Math.floor(1000 + Math.random() * 9000);
  return `Joueur${n}`;
}

export function validatePseudo(pseudo: string): null | 'too-short' | 'too-long' | 'invalid-chars' {
  const trimmed = (pseudo || '').trim();
  if (trimmed.length < 2) return 'too-short';
  if (trimmed.length > 16) return 'too-long';
  if (!/^[\p{L}\p{N}\s\-._]+$/u.test(trimmed)) return 'invalid-chars';
  return null;
}