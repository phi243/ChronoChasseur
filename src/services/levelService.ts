import { getDatabase } from '../database/init';

export function getLevel(experience: number): number {
  if (experience < 5000) return 1;
  if (experience < 15000) return 6;
  if (experience < 30000) return 16;
  if (experience < 50000) return 31;
  return 50;
}

export function getTitle(level: number): string {
  if (level >= 50) return 'Oracle Temporel';
  if (level >= 31) return 'Gardien des Ages';
  if (level >= 16) return 'Archiviste Accompli';
  if (level >= 6) return 'Historien Curieux';
  return 'Apprenti Chroniqueur';
}

export async function getTotalExperience(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM user_stats WHERE key = ?',
    ['total_xp']
  );
  return row ? parseInt(row.value, 10) : 0;
}

export async function addExperience(amount: number): Promise<number> {
  const db = await getDatabase();
  const current = await getTotalExperience();
  const newTotal = current + amount;
  await db.runAsync(
    'INSERT OR REPLACE INTO user_stats (key, value) VALUES (?, ?)',
    ['total_xp', String(newTotal)]
  );
  return newTotal;
}