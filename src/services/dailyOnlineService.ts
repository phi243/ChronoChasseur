/**
 * Classement en ligne du défi du jour.
 *
 * Tout le monde joue les mêmes cartes sans qu'elles passent par le réseau du
 * jeu : chaque téléphone les tire lui-même de Wikipédia, avec le même tirage
 * (cf. `fetchTodayChallenge`). Seuls un pseudo et un score sont envoyés, une
 * seule fois par joueur, dans `daily/{jour}_{langue}/scores/{uid}` (cf.
 * firestore.rules). Un défi joué hors connexion reste hors classement.
 *
 * Un score obtenu pendant une coupure de réseau est gardé sur le téléphone et
 * envoyé dès que possible (retour sur l'accueil, classement, redémarrage).
 */
import {
  doc, collection, getDoc, getDocFromServer, setDoc, query, orderBy, limit as qLimit,
  getDocs, where, getCountFromServer, serverTimestamp, Timestamp,
} from 'firebase/firestore';
import { initFirebase, ensureAnonymousAuth, getCurrentUid } from './firebaseClient';
import { getOrCreatePseudo, displayPseudo } from './multiplayerService';
import { getHiddenPlayers } from './settingsService';
import { getDatabase } from '../database/init';
import { localDateString } from '../utils/date';

/** Clé `user_stats` : défi du jour commun, donc classé (`jour|langue`). */
const SHARED_KEY = 'daily_shared';
/** Clé `user_stats` : score à envoyer au classement (JSON PendingScore). */
const PENDING_KEY = 'daily_pending_score';
/** Durée de conservation en ligne (suppression par une règle TTL sur `expiresAt`). */
const KEEP_DAYS = 30;

export interface DailyScoreRow {
  uid: string;
  pseudo: string;
  score: number;
  events: number;
}

interface PendingScore { date: string; lang: string; score: number; events: number }

function dayDocId(date: string, lang: string): string {
  return `${date}_${lang}`;
}

function expiry(): Timestamp {
  return Timestamp.fromMillis(Date.now() + KEEP_DAYS * 24 * 3600 * 1000);
}

async function setStat(key: string, value: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('INSERT OR REPLACE INTO user_stats (key, value) VALUES (?, ?)', [key, value]);
}

async function getStat(key: string): Promise<string> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM user_stats WHERE key = ?', [key]);
  return row?.value ?? '';
}

/** Le défi tiré aujourd'hui est le défi commun : son score pourra être classé. */
export async function markDailyRanked(date: string, lang: string): Promise<void> {
  await setStat(SHARED_KEY, `${date}|${lang}`);
}

/** Langue du défi commun joué aujourd'hui, ou null s'il est hors classement. */
async function sharedLangToday(): Promise<string | null> {
  const [date, lang] = (await getStat(SHARED_KEY)).split('|');
  return date === localDateString() && lang ? lang : null;
}

/** Fin du défi : le score est retenu, puis envoyé tout de suite si le réseau le permet. */
export async function submitDailyScore(score: number, eventsCount: number): Promise<void> {
  const lang = await sharedLangToday();
  if (!lang || eventsCount < 1) return;
  const pending: PendingScore = { date: localDateString(), lang, score: Math.round(score), events: eventsCount };
  await setStat(PENDING_KEY, JSON.stringify(pending));
  await flushPendingDailyScore();
}

let flushing: Promise<void> | null = null;

/** Envoie le score en attente, s'il y en a un (sans effet sinon). */
export function flushPendingDailyScore(): Promise<void> {
  if (!flushing) flushing = sendPending().catch(() => {}).finally(() => { flushing = null; });
  return flushing;
}

async function sendPending(): Promise<void> {
  let p: PendingScore | null = null;
  try { p = JSON.parse((await getStat(PENDING_KEY)) || 'null'); } catch {}
  if (!p) return;
  // Le classement ne vit qu'une journée : un score de la veille n'y a plus sa place.
  if (p.date !== localDateString()) { await setStat(PENDING_KEY, ''); return; }

  const fb = await initFirebase();
  const uid = fb ? await ensureAnonymousAuth() : null;
  if (!fb || !uid) return;
  const ref = doc(fb.db, 'daily', dayDocId(p.date, p.lang), 'scores', uid);
  try {
    // Lecture sur le serveur : échoue tout de suite hors connexion (on réessaiera).
    if (!(await getDocFromServer(ref)).exists()) {
      await setDoc(ref, {
        pseudo: (await getOrCreatePseudo()).slice(0, 24),
        score: p.score,
        events: p.events,
        createdAt: serverTimestamp(),
        expiresAt: expiry(),
      });
    }
  } catch (err: any) {
    if (err?.code !== 'permission-denied') return;
  }
  await setStat(PENDING_KEY, '');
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
  await flushPendingDailyScore();
  const scores = collection(fb.db, 'daily', dayDocId(localDateString(), lang), 'scores');
  const [topSnap, totalSnap, mineSnap] = await Promise.all([
    getDocs(query(scores, orderBy('score', 'desc'), qLimit(size))),
    getCountFromServer(scores),
    getDoc(doc(scores, uid)),
  ]);
  const hidden = new Set(getHiddenPlayers());
  const top: DailyScoreRow[] = topSnap.docs.filter((d) => !hidden.has(d.id)).map((d) => ({
    uid: d.id,
    pseudo: displayPseudo(String(d.data().pseudo ?? '')),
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

/**
 * Signale le pseudo d'un joueur : il disparaît tout de suite de ce téléphone,
 * et le signalement est envoyé à l'équipe du jeu (sans aucune donnée sur la
 * personne qui signale, hormis son identifiant anonyme).
 */
export async function reportPlayer(row: DailyScoreRow, lang: string): Promise<void> {
  const fb = await initFirebase();
  const uid = fb ? await ensureAnonymousAuth() : null;
  if (!fb || !uid) return;
  await setDoc(doc(fb.db, 'reports', `${uid}_${row.uid}`), {
    reporter: uid,
    reported: row.uid,
    pseudo: row.pseudo.slice(0, 24),
    where: dayDocId(localDateString(), lang),
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 180 * 24 * 3600 * 1000),
  });
}
