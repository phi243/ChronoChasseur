import { getDatabase } from '../database/init';
import { ERAS } from '../constants/game';

export interface Badge {
  id: string;
  label: string;
  description: string;
  unlocked: boolean;
  unlockedAt?: string;
}

const BADGE_DEFINITIONS: Omit<Badge, 'unlocked' | 'unlockedAt'>[] = [
  { id: 'maitre_antiquite', label: 'Maître de l’Antiquité', description: 'Précision moyenne < 30 ans sur 20 événements de l’Antiquité' },
  { id: 'expert_moyen_age', label: 'Expert du Moyen Âge', description: 'Précision moyenne < 30 ans sur 20 événements du Moyen Âge' },
  { id: 'cartographe_renaissance', label: 'Cartographe de la Renaissance', description: 'Précision moyenne < 30 ans sur 20 événements de la Renaissance' },
  { id: 'chroniqueur_lumieres', label: 'Chroniqueur des Lumières', description: 'Précision moyenne < 30 ans sur 20 événements du XVIIIe siècle' },
  { id: 'temoin_xxe', label: 'Témoin du XXe', description: 'Précision moyenne < 30 ans sur 20 événements du XXe siècle' },
  { id: 'perfectionniste', label: 'Perfectionniste', description: '10 placements consécutifs à moins de 5 ans' },
  { id: 'marathonien', label: 'Marathonien', description: '500 événements joués au total' },
  { id: 'oracle', label: 'Oracle', description: '3 événements parfaits (0 an d’écart) en une session' },
];

function getEraForYear(year: number): string | null {
  for (const era of ERAS) {
    if (year >= era.yearMin && year <= era.yearMax) {
      return era.key;
    }
  }
  return null;
}

export async function getEraAccuracyFromHistory(): Promise<{ era: string; avgEcart: number; count: number }[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ year: number; ecart: number }>('SELECT year, ecart FROM event_history');
  
  const eraStats: Record<string, { sumEcart: number; count: number }> = {};
  for (const row of rows) {
    const era = getEraForYear(row.year);
    if (era) {
      if (!eraStats[era]) eraStats[era] = { sumEcart: 0, count: 0 };
      eraStats[era].sumEcart += row.ecart;
      eraStats[era].count++;
    }
  }

  return Object.entries(eraStats).map(([era, stats]) => ({
    era,
    avgEcart: stats.count > 0 ? Math.round(stats.sumEcart / stats.count) : 0,
    count: stats.count,
  }));
}

export async function getTotalEventsCount(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number }>('SELECT COUNT(*) as total FROM event_history');
  return row?.total ?? 0;
}

export async function getUnlockedBadges(): Promise<Badge[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string; unlocked_at: string }>('SELECT id, unlocked_at FROM badges');
  const unlockedMap = new Map(rows.map(r => [r.id, r.unlocked_at]));

  return BADGE_DEFINITIONS.map(b => ({
    ...b,
    unlocked: unlockedMap.has(b.id),
    unlockedAt: unlockedMap.get(b.id),
  }));
}

async function unlockBadge(id: string): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync('INSERT OR IGNORE INTO badges (id, unlocked_at) VALUES (?, ?)', [id, now]);
}

export async function checkAndUnlockBadges(
  sessionData: {
    perfectStreak: number;
    perfectInSession: number;
  }
): Promise<string[]> {
  const newlyUnlocked: string[] = [];
  const unlocked = await getUnlockedBadges();
  const isUnlocked = (id: string) => unlocked.find(b => b.id === id)?.unlocked;

  const totalEventsPlayed = await getTotalEventsCount();
  const eraAccuracy = await getEraAccuracyFromHistory();

  for (const era of eraAccuracy) {
    if (era.count >= 20 && era.avgEcart < 30) {
      let badgeId = '';
      if (era.era === 'antiquite') badgeId = 'maitre_antiquite';
      else if (era.era === 'moyenage') badgeId = 'expert_moyen_age';
      else if (era.era === 'renaissance') badgeId = 'cartographe_renaissance';
      else if (era.era === 'xix') badgeId = 'chroniqueur_lumieres';
      else if (era.era === 'xx') badgeId = 'temoin_xxe';
      else if (era.era === 'xxi') badgeId = 'temoin_xxe';
      if (badgeId && !isUnlocked(badgeId)) {
        await unlockBadge(badgeId);
        newlyUnlocked.push(badgeId);
      }
    }
  }

  if (sessionData.perfectStreak >= 10 && !isUnlocked('perfectionniste')) {
    await unlockBadge('perfectionniste');
    newlyUnlocked.push('perfectionniste');
  }

  if (totalEventsPlayed >= 500 && !isUnlocked('marathonien')) {
    await unlockBadge('marathonien');
    newlyUnlocked.push('marathonien');
  }

  if (sessionData.perfectInSession >= 3 && !isUnlocked('oracle')) {
    await unlockBadge('oracle');
    newlyUnlocked.push('oracle');
  }

  return newlyUnlocked;
}