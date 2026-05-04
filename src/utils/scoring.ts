export function calculateScore(ecart: number): number {
  if (ecart <= 1) return 1000;
  if (ecart <= 5) return 850;
  if (ecart <= 15) return 650;
  if (ecart <= 40) return 400;
  if (ecart <= 100) return 200;
  return 50;
}

export function applyStreakMultiplier(score: number, streak: number): number {
  if (streak >= 10) return Math.round(score * 2.0);
  if (streak >= 5) return Math.round(score * 1.5);
  return score;
}

export function applyHintPenalty(score: number): number {
  return Math.round(score * 0.65);
}

export function getScoreColor(ecart: number): string {
  if (ecart <= 10) return '#27500A';
  if (ecart <= 50) return '#633806';
  return '#712B13';
}

export function getScoreLabel(ecart: number): string {
  if (ecart <= 1) return 'Parfait !';
  if (ecart <= 5) return 'Excellent !';
  if (ecart <= 15) return 'Très bien !';
  if (ecart <= 40) return 'Pas mal';
  if (ecart <= 100) return 'Approximatif';
  return 'Loin du compte';
}