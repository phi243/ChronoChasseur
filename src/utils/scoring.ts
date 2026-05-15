/**
 * Calcul du score à partir de l'écart en années (formule continue lissée).
 * Plage : 50 → 1000 pts.
 */
export function calculateScore(ecart: number): number {
  if (ecart <= 1)   return 1000;
  if (ecart <= 5)   return 850;
  if (ecart <= 15)  return 650;
  if (ecart <= 40)  return 400;
  if (ecart <= 100) return 200;
  return 50;
}

/**
 * Multiplicateur de série :
 *   - x1.5 à partir de 5 placements consécutifs <= 20 ans d'écart
 *   - x2.0 à partir de 10 placements consécutifs
 */
export function applyStreakMultiplier(score: number, streak: number): number {
  if (streak >= 10) return Math.round(score * 2.0);
  if (streak >= 5)  return Math.round(score * 1.5);
  return score;
}

/**
 * Type d'indice utilisé par le joueur. Les pénalités sont conformes au mockup :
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

/**
 * Applique la pénalité d'indice. Par défaut, c'est l'indice "siècle" (-15 %)
 * pour rester rétro-compatible avec l'ancien appel `applyHintPenalty(score)`.
 */
export function applyHintPenalty(score: number, hint: HintType = 'century'): number {
  const mult = HINT_MULTIPLIER[hint] ?? 0.85;
  return Math.round(score * mult);
}

/**
 * Bonus de vitesse (mockup phase 5) : +20 % si le placement est validé en
 * moins de 8 secondes, +10 % si en moins de 15 secondes, sinon 0.
 * À appeler APRÈS calculateScore et streak, AVANT applyHintPenalty.
 */
export function applySpeedBonus(score: number, elapsedSec: number): number {
  if (elapsedSec <= 0) return score;
  if (elapsedSec < 8)  return Math.round(score * 1.20);
  if (elapsedSec < 15) return Math.round(score * 1.10);
  return score;
}

export function getScoreColor(ecart: number): string {
  if (ecart <= 10) return '#27500A';
  if (ecart <= 50) return '#633806';
  return '#712B13';
}

export function getScoreLabel(ecart: number): string {
  if (ecart <= 1)   return 'Parfait !';
  if (ecart <= 5)   return 'Excellent !';
  if (ecart <= 15)  return 'Très bien !';
  if (ecart <= 40)  return 'Pas mal';
  if (ecart <= 100) return 'Approximatif';
  return 'Loin du compte';
}
