import { getDatabase } from './init';
import { localDateTimeString } from '../utils/date';

/**
 * Parties comparables aux parties d'aujourd'hui (condition SQL).
 *
 * Les règles d'Avant ou après, du Marathon, de l'Expert et du Sprint ont changé
 * en 2.1.0 : avant, on pouvait y jouer sans jamais perdre, et ces scores
 * seraient imbattables. Les records ne comptent donc que les parties jouées
 * depuis, reconnaissables à leur heure (« 2026-12-21T18:05:00 », contre une
 * date seule auparavant). Les anciennes restent dans les statistiques.
 */
const CHANGED = ['avantapres', 'marathon', 'expert', 'sprint'];
export const CURRENT_RULES_SQL = `(instr(date, 'T') > 0 OR NOT (${CHANGED.map((m) => `mode = '${m}' OR mode LIKE '${m}:%'`).join(' OR ')}))`;

export async function saveSession(
  mode: string,
  totalScore: number,
  eventsCount: number,
  streakMax: number
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO sessions (mode, date, score, events_count, streak_max)
     VALUES (?, ?, ?, ?, ?)`,
    [mode, localDateTimeString(), totalScore, eventsCount, streakMax]
  );
}

export async function getBestScore(mode: string): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ best: number | null }>(
    `SELECT MAX(score) as best FROM sessions WHERE mode = ? AND ${CURRENT_RULES_SQL}`,
    [mode]
  );
  return row?.best ?? 0;
}

export async function getTotalPlayed(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number | null }>(
    `SELECT SUM(events_count) as total FROM sessions`
  );
  return row?.total ?? 0;
}

export async function getAllSessions(): Promise<{
  mode: string; date: string; score: number; events_count: number; streak_max: number;
}[]> {
  const db = await getDatabase();
  return await db.getAllAsync(
    `SELECT mode, date, score, events_count, streak_max
     FROM sessions ORDER BY date DESC LIMIT 20`
  );
}
