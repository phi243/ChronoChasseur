import { getDatabase } from '../database/init';
import { CURRENT_RULES_SQL } from '../database/sessions';

/**
 * Service de leaderboard local.
 * Réutilise la table `sessions` (déjà existante) qui stocke chaque partie terminée.
 * On agrège ensuite top-N par mode + total cumulé par mode.
 */

export interface HighScoreEntry {
  id: number;
  mode: string;
  date: string;
  score: number;
  eventsCount: number;
  streakMax: number;
}

export interface ModeStats {
  mode: string;
  bestScore: number;
  totalGames: number;
  totalScore: number;
  bestStreak: number;
}

/**
 * Top N parties d'un mode donné, triées par score DESC.
 */
export async function getTopScores(mode: string, limit = 10): Promise<HighScoreEntry[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: number;
    mode: string;
    date: string;
    score: number;
    events_count: number;
    streak_max: number;
  }>(
    `SELECT id, mode, date, score, events_count, streak_max
     FROM sessions
     WHERE mode = ? AND ${CURRENT_RULES_SQL}
     ORDER BY score DESC
     LIMIT ?`,
    [mode, limit]
  );
  return rows.map((r) => ({
    id: r.id,
    mode: r.mode,
    date: r.date,
    score: r.score ?? 0,
    eventsCount: r.events_count ?? 0,
    streakMax: r.streak_max ?? 0,
  }));
}

/**
 * Stats agrégées pour un mode (best score, total parties, score cumulé, meilleur streak).
 */
export async function getModeStats(mode: string): Promise<ModeStats> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    best: number | null;
    total_games: number | null;
    total_score: number | null;
    best_streak: number | null;
  }>(
    `SELECT
       MAX(score)        AS best,
       COUNT(*)          AS total_games,
       SUM(score)        AS total_score,
       MAX(streak_max)   AS best_streak
     FROM sessions
     WHERE mode = ? AND ${CURRENT_RULES_SQL}`,
    [mode]
  );
  return {
    mode,
    bestScore:   row?.best        ?? 0,
    totalGames:  row?.total_games ?? 0,
    totalScore:  row?.total_score ?? 0,
    bestStreak:  row?.best_streak ?? 0,
  };
}

/** Record d'une combinaison « jeu + filtre » (parties À la carte). */
export interface CustomRecord {
  key: string;
  best: number;
  games: number;
  bestStreak: number;
  lastDate: string;
}

/**
 * Records « À la carte » : meilleure partie de chaque combinaison jeu + filtre
 * (clés `mode:filtre:valeur`, cf. utils/gameFilters), de la meilleure à la moins bonne.
 */
export async function getCustomRecords(limit = 40): Promise<CustomRecord[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ mode: string; best: number | null; games: number | null; streak: number | null; last: string | null }>(
    `SELECT mode, MAX(score) AS best, COUNT(*) AS games, MAX(streak_max) AS streak, MAX(date) AS last
       FROM sessions
      WHERE mode LIKE '%:%' AND ${CURRENT_RULES_SQL}
      GROUP BY mode
      ORDER BY best DESC
      LIMIT ?`,
    [limit],
  );
  return rows.map((r) => ({
    key: r.mode,
    best: r.best ?? 0,
    games: r.games ?? 0,
    bestStreak: r.streak ?? 0,
    lastDate: r.last ?? '',
  }));
}

/**
 * Stats globales (tous modes confondus).
 */
export async function getGlobalStats(): Promise<{
  totalGames: number;
  totalScore: number;
  bestScoreEver: number;
  bestStreakEver: number;
}> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    total_games: number | null;
    total_score: number | null;
    best: number | null;
    best_streak: number | null;
  }>(
    `SELECT
       COUNT(*)        AS total_games,
       SUM(score)      AS total_score,
       MAX(score)      AS best,
       MAX(streak_max) AS best_streak
     FROM sessions`
  );
  return {
    totalGames:     row?.total_games ?? 0,
    totalScore:     row?.total_score ?? 0,
    bestScoreEver:  row?.best        ?? 0,
    bestStreakEver: row?.best_streak ?? 0,
  };
}
