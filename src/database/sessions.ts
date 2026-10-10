import { getDatabase } from './init';
import { localDateString } from '../utils/date';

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
    [mode, localDateString(), totalScore, eventsCount, streakMax]
  );
}

export async function getBestScore(mode: string): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ best: number | null }>(
    `SELECT MAX(score) as best FROM sessions WHERE mode = ?`,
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
