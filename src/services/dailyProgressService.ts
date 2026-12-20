/**
 * Défi du jour en cours : la progression est enregistrée après CHAQUE carte.
 *
 * Le défi ne se joue qu'une fois par jour et il est classé : on le reprend
 * donc toujours là où on l'a laissé (accueil, appli fermée, téléphone
 * éteint…), jamais depuis le début en connaissant déjà les réponses.
 */
import { getDatabase } from '../database/init';
import { localDateString } from '../utils/date';

export interface DailyProgress {
  date: string;
  lang: string;
  /** Cartes déjà jouées (la prochaine est donc la carte n° played + 1). */
  played: number;
  score: number;
  streak: number;
  maxStreak: number;
  perfectStreak: number;
  maxPerfectStreak: number;
  perfectInSession: number;
  /** Indices déjà utilisés, et celui de la carte en cours (gardé si on quitte avant de répondre). */
  hints?: number;
  cardHint?: 'century' | 'decade' | null;
}

const KEY_PREFIX = 'daily_progress_';

function parse(value: string | null | undefined): DailyProgress | null {
  try {
    const p = JSON.parse(value ?? 'null');
    return p && typeof p.date === 'string' && Number.isFinite(p.played) && (p.played > 0 || p.hints > 0) ? p : null;
  } catch {
    return null;
  }
}

export async function saveDailyProgress(p: DailyProgress): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO user_stats (key, value) VALUES (?, ?)',
    [KEY_PREFIX + p.lang, JSON.stringify(p)],
  );
}

export async function clearDailyProgress(lang: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM user_stats WHERE key = ?', [KEY_PREFIX + lang]);
}

/** Défi commencé aujourd'hui dans cette langue, ou null. */
export async function getDailyProgress(lang: string): Promise<DailyProgress | null> {
  await archiveOldProgress();
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM user_stats WHERE key = ?', [KEY_PREFIX + lang]);
  const p = parse(row?.value);
  return p?.date === localDateString() ? p : null;
}

/** Un défi d'un jour passé, jamais terminé, rejoint l'historique des parties. */
async function archiveOldProgress(): Promise<void> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM user_stats WHERE key LIKE ?', [`${KEY_PREFIX}%`],
  );
  const today = localDateString();
  for (const row of rows) {
    const p = parse(row.value);
    if (p && p.date >= today) continue;
    if (p && p.played > 0) {
      await db.runAsync(
        'INSERT INTO sessions (mode, date, score, events_count, streak_max) VALUES (?, ?, ?, ?, ?)',
        ['quotidien', p.date, p.score, p.played, p.maxStreak],
      );
    }
    await db.runAsync('DELETE FROM user_stats WHERE key = ?', [row.key]);
  }
}
