import { getDatabase } from '../database/init';

/**
 * Progression continue de niveau, basée sur une courbe à racine carrée.
 * - 0 XP    -> niveau 1
 * - 200 XP  -> niveau 2
 * - 800 XP  -> niveau 3
 * - 1800 XP -> niveau 4
 * - 5 000 XP -> niveau 6
 * - 11 250 XP -> niveau 8
 * - 20 000 XP -> niveau 11
 * - 50 000 XP -> niveau 17
 * - plafond du calcul à 99 (ne peut jamais dépasser)
 */
export function getLevel(experience: number): number {
  const xp = Math.max(0, Math.floor(experience));
  const level = Math.floor(Math.sqrt(xp / 50)) + 1;
  return Math.min(99, Math.max(1, level));
}

/**
 * Titre du joueur en fonction de son niveau — version FR hardcodée.
 * Conservée pour compatibilité ; les écrans qui veulent un titre traduit
 * doivent utiliser `getTitleKey()` puis passer la clé dans `t()`.
 */
export function getTitle(level: number): string {
  if (level >= 50) return 'Oracle Temporel';
  if (level >= 31) return 'Gardien des Ages';
  if (level >= 16) return 'Archiviste Accompli';
  if (level >= 6)  return 'Historien Curieux';
  return 'Apprenti Chroniqueur';
}

/**
 * Renvoie la CLÉ i18n correspondant au titre du niveau, à passer ensuite
 * dans `t(...)` pour obtenir le libellé dans la langue active.
 */
export function getTitleKey(level: number): string {
  if (level >= 50) return 'levels.titles.oracle';
  if (level >= 31) return 'levels.titles.guardian';
  if (level >= 16) return 'levels.titles.archivist';
  if (level >= 6)  return 'levels.titles.curious';
  return 'levels.titles.apprentice';
}

/**
 * XP nécessaire pour atteindre le niveau N (utile pour la barre de progression).
 * Formule inverse de getLevel : xp = 50 * (N-1)^2
 */
export function getXPForLevel(level: number): number {
  if (level <= 1) return 0;
  return 50 * Math.pow(level - 1, 2);
}

export async function getTotalExperience(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM user_stats WHERE key = ?', ['total_xp']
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
