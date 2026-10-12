/**
 * Défi du jour en ligne : un défi commun et un classement partagé.
 *
 * Pour que les scores soient comparables, tout le monde doit jouer les MÊMES
 * cartes. Le premier joueur du jour (par langue) publie les 7 événements tirés
 * sur son téléphone dans `daily/{jour}_{langue}` ; les suivants reprennent ce
 * défi au lieu du leur. Chaque joueur enregistre ensuite une seule fois son
 * score dans `daily/{jour}_{langue}/scores/{uid}` (cf. firestore.rules).
 *
 * Sans réseau ou sans Firebase, le défi reste local et hors classement : le
 * jeu fonctionne exactement comme avant.
 */
import {
  doc, collection, getDoc, setDoc, runTransaction, query, orderBy, limit as qLimit,
  getDocs, where, getCountFromServer, serverTimestamp, Timestamp,
} from 'firebase/firestore';
import { initFirebase, ensureAnonymousAuth, getCurrentUid } from './firebaseClient';
import { getOrCreatePseudo } from './multiplayerService';
import { getDatabase } from '../database/init';
import { localDateString } from '../utils/date';
import type { DailyEvent } from './wikiEventsService';

/** Clé `user_stats` : défi du jour joué en commun (`jour|langue`). */
const SHARED_KEY = 'daily_shared';
/** Durée de conservation en ligne (suppression par une règle TTL sur `expiresAt`). */
const KEEP_DAYS = 30;

export interface DailyScoreRow {
  uid: string;
  pseudo: string;
  score: number;
  events: number;
}

function dayDocId(date: string, lang: string): string {
  return `${date}_${lang}`;
}

function expiry(): Timestamp {
  return Timestamp.fromMillis(Date.now() + KEEP_DAYS * 24 * 3600 * 1000);
}

/** Événement publiable (Firestore refuse les valeurs `undefined`). */
function toShared(e: DailyEvent): DailyEvent {
  return {
    id: String(e.id), _source: e._source === 'wiki' ? 'wiki' : 'local',
    title: e.title ?? '', desc: e.desc ?? '', year: Number(e.year),
    category: e.category ?? '', difficulty: Number(e.difficulty) || 3, source: e.source ?? '',
  };
}

function isValidEvent(e: any): e is DailyEvent {
  return e && typeof e.title === 'string' && e.title.length > 0 && Number.isFinite(e.year);
}

/**
 * Défi commun du jour : celui déjà publié, ou `mine` que l'on publie. Renvoie
 * null si le jeu en ligne n'est pas disponible (le défi reste alors local).
 */
export async function shareDailyChallenge(date: string, lang: string, mine: DailyEvent[]): Promise<DailyEvent[] | null> {
  const fb = await initFirebase();
  if (!fb) return null;
  if (!(await ensureAnonymousAuth())) return null;
  const ref = doc(fb.db, 'daily', dayDocId(date, lang));
  const events = await runTransaction(fb.db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) {
      const list = (snap.data().events as any[] | undefined) ?? [];
      return list.filter(isValidEvent).map(toShared);
    }
    const out = mine.map(toShared);
    tx.set(ref, { events: out, createdAt: serverTimestamp(), expiresAt: expiry() });
    return out;
  });
  if (events.length === 0) return null;
  const db = await getDatabase();
  await db.runAsync('INSERT OR REPLACE INTO user_stats (key, value) VALUES (?, ?)', [SHARED_KEY, `${date}|${lang}`]);
  return events;
}

/** Le défi du jour joué ici est-il le défi commun (donc classé) ? Renvoie sa langue. */
async function sharedLangToday(): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM user_stats WHERE key = ?', [SHARED_KEY]);
  const [date, lang] = (row?.value ?? '').split('|');
  return date === localDateString() && lang ? lang : null;
}

/** Enregistre le score du défi du jour dans le classement commun (une seule fois). */
export async function submitDailyScore(score: number, eventsCount: number): Promise<void> {
  const lang = await sharedLangToday();
  if (!lang || eventsCount < 1) return;
  const fb = await initFirebase();
  if (!fb) return;
  const uid = await ensureAnonymousAuth();
  if (!uid) return;
  const pseudo = (await getOrCreatePseudo()).slice(0, 24);
  const ref = doc(fb.db, 'daily', dayDocId(localDateString(), lang), 'scores', uid);
  if ((await getDoc(ref)).exists()) return;
  await setDoc(ref, {
    pseudo,
    score: Math.round(score),
    events: eventsCount,
    createdAt: serverTimestamp(),
    expiresAt: expiry(),
  });
}

export interface DailyBoard {
  top: DailyScoreRow[];
  /** Mon score et mon rang, si j'ai joué le défi commun. */
  me: { rank: number; score: number } | null;
  /** Nombre de joueurs classés. */
  total: number;
}

/** Classement du défi du jour (langue de jeu), ou null hors ligne. */
export async function getDailyBoard(lang: string, size = 20): Promise<DailyBoard | null> {
  const fb = await initFirebase();
  if (!fb) return null;
  const uid = await ensureAnonymousAuth();
  if (!uid) return null;
  const scores = collection(fb.db, 'daily', dayDocId(localDateString(), lang), 'scores');
  const [topSnap, totalSnap, mineSnap] = await Promise.all([
    getDocs(query(scores, orderBy('score', 'desc'), qLimit(size))),
    getCountFromServer(scores),
    getDoc(doc(scores, uid)),
  ]);
  const top: DailyScoreRow[] = topSnap.docs.map((d) => ({
    uid: d.id,
    pseudo: String(d.data().pseudo ?? ''),
    score: Number(d.data().score ?? 0),
    events: Number(d.data().events ?? 0),
  }));
  let me: DailyBoard['me'] = null;
  if (mineSnap.exists()) {
    const myScore = Number(mineSnap.data().score ?? 0);
    const above = await getCountFromServer(query(scores, where('score', '>', myScore)));
    me = { rank: above.data().count + 1, score: myScore };
  }
  return { top, me, total: totalSnap.data().count };
}

/** UID courant, pour repérer ma ligne dans le classement. */
export function myUid(): string | null {
  return getCurrentUid();
}
