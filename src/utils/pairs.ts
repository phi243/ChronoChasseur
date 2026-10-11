/**
 * Tirage des paires pour « Avant ou après ? » (solo, duo local, en ligne).
 */
import type { EventData } from './events';

/** Écarts (en années) visés par niveau de difficulté, du plus facile au plus serré. */
export const PAIR_LEVELS = [
  { min: 300, max: 100000 },
  { min: 100, max: 299 },
  { min: 30, max: 99 },
  { min: 10, max: 29 },
  { min: 1, max: 9 },
];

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
export function buildDuoPairs<T extends PairEvent>(pool: T[], rounds: number): [T, T][] {
  const used = new Set<string>();
  const out: [T, T][] = [];
  for (let r = 0; r < rounds; r++) {
    const lv = PAIR_LEVELS[Math.min(PAIR_LEVELS.length - 1, Math.floor((r * PAIR_LEVELS.length) / rounds))];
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
