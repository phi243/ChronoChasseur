import { i18n } from '../i18n';

/**
 * Calcul du score à partir de l'écart en années (barème par paliers).
 * Au-delà de 100 ans (au barème), la réponse est fausse : aucun point.
 */
export function calculateScore(ecart: number): number {
  if (ecart <= 1)   return 1000;
  if (ecart <= 5)   return 850;
  if (ecart <= 15)  return 650;
  if (ecart <= 40)  return 400;
  if (ecart <= ERROR_ECART) return 200;
  return 0;
}

/**
 * Tolérance selon l'époque : 50 ans d'écart pour un événement de l'Égypte
 * ancienne ne valent pas 50 ans d'écart au XXᵉ siècle (on connaît moins
 * précisément ces dates, et la frise y est plus serrée). Le barème (points,
 * série, vies, appréciation) utilise l'écart divisé par ce facteur ; l'écart
 * réel reste affiché tel quel.
 */
export function eraTolerance(year: number): number {
  if (year < -1000) return 4;
  if (year < 0) return 3;
  if (year < 1000) return 2;
  if (year < 1500) return 1.5;
  return 1;
}

/** Écart « au barème » : écart réel divisé par la tolérance de l'époque. */
export function effectiveEcart(ecart: number, year: number): number {
  return Math.round(ecart / eraTolerance(year));
}

/** Écart maximal (en années) pour qu'un placement prolonge la série. */
export const STREAK_MAX_ECART = 20;
/** Série à partir de laquelle le bonus ×1.5 s'applique. */
export const STREAK_BONUS_1 = 5;
/** Série à partir de laquelle le bonus ×2 s'applique. */
export const STREAK_BONUS_2 = 10;
/**
 * Au-delà de cet écart, un placement compte comme une « erreur »
 * (son d'erreur, vie perdue en mode Marathon).
 */
export const ERROR_ECART = 100;
/** Nombre d'erreurs autorisées en mode Marathon. */
export const MARATHON_LIVES = 3;
/** Multiplicateur appliqué à tous les points du mode Expert. */
export const EXPERT_MULTIPLIER = 2;

/** Multiplicateur de série courant (1, 1.5 ou 2). */
export function getStreakMultiplier(streak: number): number {
  if (streak >= STREAK_BONUS_2) return 2.0;
  if (streak >= STREAK_BONUS_1) return 1.5;
  return 1;
}

/**
 * Multiplicateur de série :
 *   - x1.5 à partir de 5 placements consécutifs <= 20 ans d'écart
 *   - x2.0 à partir de 10 placements consécutifs
 */
export function applyStreakMultiplier(score: number, streak: number): number {
  return Math.round(score * getStreakMultiplier(streak));
}

/**
 * Type d'indice utilisé par le joueur :
 *   - 'century'  → indice "siècle" : -15 % (le moins puissant)
 *   - 'decade'   → indice "décennie" : -35 % (plus puissant)
 *   - 'era'      → réservé pour un futur indice "ère" : -50 %
 */
export type HintType = 'century' | 'decade' | 'era';

const HINT_MULTIPLIER: Record<HintType, number> = {
  century: 0.85,
  decade:  0.65,
  era:     0.50,
};

/** Applique la pénalité d'indice (par défaut l'indice "siècle", -15 %). */
export function applyHintPenalty(score: number, hint: HintType = 'century'): number {
  const mult = HINT_MULTIPLIER[hint] ?? 0.85;
  return Math.round(score * mult);
}

/**
 * Bonus de vitesse : +20 % si le placement est validé en moins de 8 secondes,
 * +10 % si en moins de 15 secondes, sinon 0.
 * À appeler APRÈS calculateScore et streak, AVANT applyHintPenalty.
 */
export function applySpeedBonus(score: number, elapsedSec: number): number {
  if (elapsedSec <= 0) return score;
  if (elapsedSec < 8)  return Math.round(score * 1.20);
  if (elapsedSec < 15) return Math.round(score * 1.10);
  return score;
}

/** Couleur du trait entre la réponse et la bonne date (la frise est toujours sur fond sombre). */
export function getScoreColor(ecart: number): string {
  if (ecart <= 10) return '#7BD88F';
  if (ecart <= ERROR_ECART) return '#F2B441';
  return '#FF8A6B';
}

/** Appréciation traduite du placement selon l'écart. */
export function getScoreLabel(ecart: number): string {
  if (ecart <= 1)   return i18n.t('game.scoreLabels.perfect');
  if (ecart <= 5)   return i18n.t('game.scoreLabels.excellent');
  if (ecart <= 15)  return i18n.t('game.scoreLabels.veryGood');
  if (ecart <= 40)  return i18n.t('game.scoreLabels.notBad');
  if (ecart <= 100) return i18n.t('game.scoreLabels.approx');
  return i18n.t('game.scoreLabels.far');
}

/** « 1 an » / « 12 ans » dans la langue active. */
export function formatYearSpan(n: number): string {
  return `${n} ${n > 1 ? i18n.t('common.yearShortPlural') : i18n.t('common.yearShort')}`;
}
