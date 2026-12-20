import { getDatabase } from '../database/init';
import { ERAS } from '../constants/game';
import { precisionOnlySql } from '../constants/modes';
import { effectiveEcart } from '../utils/scoring';
import { getProgress, sealsCount, expeditionsCompleted, CHAPTERS } from './campaignService';
import { i18n } from '../i18n';

import type { IconName } from '../components/AppIcon';
/** Icône de chaque badge (médaillon), partagée par l'écran Badges et l'écran de fin. */
export const BADGE_ICONS: Record<string, IconName> = {
  maitre_antiquite:        'library',
  expert_moyen_age:        'shield',
  cartographe_renaissance: 'compass',
  chroniqueur_lumieres:    'bulb',
  erudit_xix:              'school',
  temoin_xxe:              'radio',
  temoin_xxie:             'phone-portrait',
  premier_pas:             'footsteps',
  archiviste:              'albums',
  historien:               'book',
  marathonien:             'walk',
  perfectionniste:         'locate',
  oracle:                  'eye',
  chasseur_serie:          'flame',
  batisseur:               'construct',
  eclair:                  'flash',
  premier_sceau:           'ribbon',
  gardien_frise:           'trophy',
  explorateur:             'navigate',
  oeil_de_lynx:            'scan',
  conservateur:            'images',
};

/** Nom traduit d'un badge (repli : libellé FR de la définition). */
export function getBadgeName(badge: Pick<Badge, 'id' | 'label'>): string {
  return i18n.t(`badges.items.${badge.id}.name`, { defaultValue: badge.label });
}

/** Description traduite d'un badge (repli : description FR de la définition). */
export function getBadgeDescription(badge: Pick<Badge, 'id' | 'description'>): string {
  return i18n.t(`badges.items.${badge.id}.desc`, { defaultValue: badge.description });
}

export interface Badge {
  id: string;
  label: string;
  description: string;
  unlocked: boolean;
  unlockedAt?: string;
}

const BADGE_DEFINITIONS: Omit<Badge, 'unlocked' | 'unlockedAt'>[] = [
  // Badges d'ère
  { id: 'maitre_antiquite',        label: 'Maître de l’Antiquité',        description: 'Précision moyenne < 30 ans sur 20 événements de l’Antiquité' },
  { id: 'expert_moyen_age',        label: 'Expert du Moyen Âge',          description: 'Précision moyenne < 30 ans sur 20 événements du Moyen Âge' },
  { id: 'cartographe_renaissance', label: 'Cartographe de la Renaissance', description: 'Précision moyenne < 30 ans sur 20 événements de la Renaissance (1500-1699)' },
  { id: 'chroniqueur_lumieres',    label: 'Chroniqueur des Lumières',     description: 'Précision moyenne < 30 ans sur 20 événements du XVIIIe siècle (Lumières)' },
  { id: 'erudit_xix',              label: 'Érudit du XIXe',               description: 'Précision moyenne < 30 ans sur 20 événements du XIXe siècle' },
  { id: 'temoin_xxe',              label: 'Témoin du XXe',                description: 'Précision moyenne < 30 ans sur 20 événements du XXe siècle' },
  { id: 'temoin_xxie',             label: 'Témoin du XXIe',               description: 'Précision moyenne < 30 ans sur 20 événements du XXIe siècle' },

  // Badges de progression
  { id: 'premier_pas',             label: 'Premier pas',                  description: 'Joue ton premier événement' },
  { id: 'archiviste',              label: 'Archiviste',                   description: '50 événements joués au total' },
  { id: 'historien',               label: 'Historien',                    description: '200 événements joués au total' },
  { id: 'marathonien',             label: 'Marathonien',                  description: '500 événements joués au total' },

  // Badges de performance
  { id: 'perfectionniste',         label: 'Perfectionniste',              description: '10 placements consécutifs à moins de 5 ans' },
  { id: 'oracle',                  label: 'Oracle',                       description: '3 événements parfaits (0 an d’écart) en une session' },
  { id: 'chasseur_serie',          label: 'Chasseur en série',            description: 'Atteindre un streak de 20 dans une seule session' },

  // Nouveaux modes et campagne
  { id: 'batisseur',               label: 'Bâtisseur',                    description: 'Placer 15 cartes dans une même partie de Construis ta frise' },
  { id: 'eclair',                  label: 'Éclair',                       description: 'Enchaîner 15 bonnes réponses en Avant ou après' },
  { id: 'premier_sceau',           label: 'Premier sceau',                description: 'Vaincre le premier Gardien de la campagne' },
  { id: 'gardien_frise',           label: 'Gardien de la Frise',          description: 'Réunir les 7 sceaux de la campagne' },
  { id: 'explorateur',             label: 'Explorateur',                  description: 'Terminer 3 expéditions de la semaine' },

  // Galerie
  { id: 'oeil_de_lynx',            label: 'Œil de lynx',                  description: 'Reconnaître les 10 images d’une partie de Que montre l’image ?' },
  { id: 'conservateur',            label: 'Conservateur',                 description: 'Jouer 100 images dans la Galerie' },
];

const ERA_TO_BADGE: Record<string, string> = {
  antiquite:   'maitre_antiquite',
  moyenage:    'expert_moyen_age',
  renaissance: 'cartographe_renaissance',
  lumieres:    'chroniqueur_lumieres',
  xix:         'erudit_xix',
  xx:          'temoin_xxe',
  xxi:         'temoin_xxie',
};

function getEraForYear(year: number): string | null {
  for (const era of ERAS) {
    if (year >= era.yearMin && year <= era.yearMax) return era.key;
  }
  return null;
}

/**
 * Précision par époque : `avgEcart` tient compte de la tolérance de l'époque
 * (badges : celui d'Antiquité reste possible), `realEcart` est l'écart moyen réel en années (statistiques).
 */
export async function getEraAccuracyFromHistory(): Promise<{ era: string; avgEcart: number; realEcart: number; count: number }[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ year: number; ecart: number }>(
    `SELECT year, ecart FROM event_history WHERE ${precisionOnlySql()}`
  );
  const eraStats: Record<string, { sumEcart: number; sumReal: number; count: number }> = {};
  for (const row of rows) {
    const era = getEraForYear(row.year);
    if (era) {
      if (!eraStats[era]) eraStats[era] = { sumEcart: 0, sumReal: 0, count: 0 };
      eraStats[era].sumEcart += effectiveEcart(row.ecart, row.year);
      eraStats[era].sumReal += row.ecart;
      eraStats[era].count++;
    }
  }
  return Object.entries(eraStats).map(([era, stats]) => ({
    era,
    avgEcart: stats.count > 0 ? Math.round(stats.sumEcart / stats.count) : 0,
    realEcart: stats.count > 0 ? Math.round(stats.sumReal / stats.count) : 0,
    count: stats.count,
  }));
}

export async function getTotalEventsCount(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) as total FROM event_history'
  );
  return row?.total ?? 0;
}

export async function getUnlockedBadges(): Promise<Badge[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string; unlocked_at: string }>(
    'SELECT id, unlocked_at FROM badges'
  );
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
  await db.runAsync(
    'INSERT OR IGNORE INTO badges (id, unlocked_at) VALUES (?, ?)',
    [id, now]
  );
}

/**
 * À appeler en fin de session (ou quand le joueur quitte une partie en cours).
 * Les séries passées doivent être les MAXIMUMS atteints pendant la session,
 * pas la valeur courante (sinon une erreur au dernier coup efface le badge).
 */
export async function checkAndUnlockBadges(
  sessionData: {
    perfectStreak: number;
    perfectInSession: number;
    streakInSession?: number;
    /** Cartes placées dans une partie de Construis ta frise. */
    friseCards?: number;
    /** Meilleure série d'une partie d'Avant ou après. */
    pairStreak?: number;
    /** Toutes les images reconnues dans une partie complète de « Que montre l'image ? ». */
    quizPerfect?: boolean;
  }
): Promise<string[]> {
  const newlyUnlocked: string[] = [];
  const unlocked = await getUnlockedBadges();
  const isUnlocked = (id: string) => unlocked.find(b => b.id === id)?.unlocked;
  const totalEventsPlayed = await getTotalEventsCount();
  const eraAccuracy = await getEraAccuracyFromHistory();

  // ===== Badges d'ère =====
  for (const era of eraAccuracy) {
    if (era.count >= 20 && era.avgEcart < 30) {
      const badgeId = ERA_TO_BADGE[era.era];
      if (badgeId && !isUnlocked(badgeId)) {
        await unlockBadge(badgeId);
        newlyUnlocked.push(badgeId);
      }
    }
  }

  // ===== Badges de progression (cumul d'événements joués) =====
  if (totalEventsPlayed >= 1   && !isUnlocked('premier_pas'))  { await unlockBadge('premier_pas');  newlyUnlocked.push('premier_pas');  }
  if (totalEventsPlayed >= 50  && !isUnlocked('archiviste'))   { await unlockBadge('archiviste');   newlyUnlocked.push('archiviste');   }
  if (totalEventsPlayed >= 200 && !isUnlocked('historien'))    { await unlockBadge('historien');    newlyUnlocked.push('historien');    }
  if (totalEventsPlayed >= 500 && !isUnlocked('marathonien'))  { await unlockBadge('marathonien');  newlyUnlocked.push('marathonien');  }

  // ===== Badges de performance =====
  if (sessionData.perfectStreak    >= 10 && !isUnlocked('perfectionniste'))  { await unlockBadge('perfectionniste'); newlyUnlocked.push('perfectionniste'); }
  if (sessionData.perfectInSession >= 3  && !isUnlocked('oracle'))           { await unlockBadge('oracle');          newlyUnlocked.push('oracle');          }
  if ((sessionData.streakInSession ?? 0) >= 20 && !isUnlocked('chasseur_serie')) {
    await unlockBadge('chasseur_serie');
    newlyUnlocked.push('chasseur_serie');
  }

  // ===== Nouveaux modes et campagne =====
  const unlockIf = async (cond: boolean, id: string) => {
    if (cond && !isUnlocked(id)) { await unlockBadge(id); newlyUnlocked.push(id); }
  };
  await unlockIf((sessionData.friseCards ?? 0) >= 15, 'batisseur');
  await unlockIf((sessionData.pairStreak ?? 0) >= 15, 'eclair');
  await unlockIf(!!sessionData.quizPerfect, 'oeil_de_lynx');
  try {
    const db = await getDatabase();
    const imgs = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM event_history WHERE event_source = 'img'");
    await unlockIf((imgs?.n ?? 0) >= 100, 'conservateur');
  } catch {}
  try {
    const progress = await getProgress();
    const seals = sealsCount(progress);
    await unlockIf(seals >= 1, 'premier_sceau');
    await unlockIf(seals >= CHAPTERS.length, 'gardien_frise');
    await unlockIf(expeditionsCompleted(progress) >= 3, 'explorateur');
  } catch {}

  return newlyUnlocked;
}
