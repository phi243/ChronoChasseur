import { ERAS } from '../constants/game';

/**
 * Géométrie du panorama. Chaque époque occupe UNE unité de large (un écran) :
 * les siècles récents, plus riches, se lisent donc à l'année près, et
 * l'Antiquité tient aussi dans un écran.
 */
export const N = ERAS.length;
const MIN = ERAS.map((e) => e.yearMin);
const MAX = ERAS.map((e) => e.yearMax);

/** Position (0 à N) du milieu d'une année. */
export function posOf(year: number): number {
  'worklet';
  for (let i = 0; i < N; i++) {
    if (year <= MAX[i] || i === N - 1) {
      const span = MAX[i] - MIN[i] + 1;
      return i + Math.min(0.9999, Math.max(0.0001, (year - MIN[i] + 0.5) / span));
    }
  }
  return N - 0.0001;
}

/** Année sous une position. */
export function yearAt(pos: number): number {
  'worklet';
  const i = Math.max(0, Math.min(N - 1, Math.floor(pos)));
  const span = MAX[i] - MIN[i] + 1;
  return Math.max(MIN[i], Math.min(MAX[i], MIN[i] + Math.floor((pos - i) * span)));
}

export interface Tick { x: number; year: number; major: boolean }

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

/**
 * Graduations entre deux abscisses (en points), quand une époque mesure
 * `unit` points. Les nombres sont espacés d'au moins `gap` points.
 */
export function ticksBetween(from: number, to: number, unit: number, gap = 66): Tick[] {
  const out: Tick[] = [];
  let lastNumber = -Infinity;
  for (let i = 0; i < N; i++) {
    const left = i * unit;
    if (left + unit < from || left > to) continue;
    const span = MAX[i] - MIN[i] + 1;
    const perYear = unit / span;
    const major = STEPS.find((s) => s * perYear >= gap) ?? 1000;
    const minor = STEPS.find((s) => s * perYear >= 9 && major % s === 0) ?? major;
    const first = Math.ceil(Math.max(MIN[i], MIN[i] + (from - left) / perYear) / minor) * minor;
    for (let y = first; y <= MAX[i]; y += minor) {
      const x = left + (y - MIN[i] + 0.5) * perYear;
      if (x >= to) break;
      if (x < from) continue;
      // Pas de nombre collé au bord d'une époque : il chevaucherait son voisin.
      const room = x - left > 20 && left + unit - x > 20;
      const number = y % major === 0 && (room || unit < gap * 2) && x - lastNumber >= gap * 0.8;
      if (number) lastNumber = x;
      out.push({ x, year: y, major: number });
    }
  }
  return out;
}
