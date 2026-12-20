/**
 * Tirage des paires pour « Avant ou après ? » (solo, duo local, en ligne).
 */
import type { EventData } from './events';

export interface PairLevel { min: number; max: number }

/** Écarts (en années) visés par niveau de difficulté, du plus facile au plus serré. */
const PAIR_LEVELS: PairLevel[] = [
  { min: 300, max: 100000 },
  { min: 100, max: 299 },
  { min: 30, max: 99 },
  { min: 10, max: 29 },
  { min: 1, max: 9 },
];

/** Les cinq niveaux ; sur un seul siècle, les écarts sont réduits en proportion. */
export function pairLevels(span?: number | null): PairLevel[] {
  if (!span || span >= 400) return PAIR_LEVELS;
  const at = (f: number) => Math.max(1, Math.round(span * f));
  return [
    { min: at(0.4), max: span },
    { min: at(0.25), max: at(0.4) - 1 },
    { min: at(0.12), max: at(0.25) - 1 },
    { min: at(0.05), max: at(0.12) - 1 },
    { min: 1, max: Math.max(1, at(0.05) - 1) },
  ];
}

export interface PairEvent {
  id: string | number;
  title: string;
  desc: string;
  year: number;
  category: string;
  _source?: 'local' | 'wiki';
}

const keyOf = (e: PairEvent) => `${e._source ?? ''}:${e.id}`;

/** Paire dont l'écart est dans [min, max] ; relâche les contraintes si besoin. */
export function pickPair<T extends PairEvent>(pool: T[], min: number, max: number, used: Set<string>): [T, T] | null {
  const attempt = (lo: number, hi: number, avoidUsed: boolean) => {
    for (let i = 0; i < 300; i++) {
      const a = pool[Math.floor(Math.random() * pool.length)];
      const b = pool[Math.floor(Math.random() * pool.length)];
      if (!a || !b || a === b || a.year === b.year) continue;
      const gap = Math.abs(a.year - b.year);
      if (gap < lo || gap > hi) continue;
      if (avoidUsed && (used.has(keyOf(a)) || used.has(keyOf(b)))) continue;
      return [a, b] as [T, T];
    }
    return null;
  };
  const pr = attempt(min, max, true)
    ?? attempt(Math.max(1, Math.floor(min / 3)), max * 3, true)
    ?? attempt(1, 100000, true)
    ?? attempt(1, 100000, false);
  if (pr) { used.add(keyOf(pr[0])); used.add(keyOf(pr[1])); }
  return pr;
}

/**
 * Paires d'un duel : à chaque manche, chaque joueur reçoit SA paire, de même
 * difficulté que celle de l'adversaire (on peut donc se regarder jouer sans
 * se souffler les réponses). Ordre : manche 1 joueur A, manche 1 joueur B…
 * La difficulté monte au fil des manches.
 */
export function buildDuoPairs<T extends PairEvent>(pool: T[], rounds: number, span?: number | null): [T, T][] {
  const levels = pairLevels(span);
  const used = new Set<string>();
  const out: [T, T][] = [];
  for (let r = 0; r < rounds; r++) {
    const lv = levels[Math.min(levels.length - 1, Math.floor((r * levels.length) / rounds))];
    for (let p = 0; p < 2; p++) {
      const pr = pickPair(pool, lv.min, lv.max, used);
      if (pr) out.push(pr);
    }
  }
  return out;
}

/** Index (0 ou 1) de l'événement le plus ancien de la paire. */
export function olderIndex(pair: [PairEvent, PairEvent]): 0 | 1 {
  return pair[0].year < pair[1].year ? 0 : 1;
}

export type { EventData };
