import { getDatabase } from '../database/init';

export async function getAverageEcart(): Promise<number | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ avg: number }>('SELECT AVG(ecart) as avg FROM event_history');
  return row?.avg ? Math.round(row.avg) : null;
}

export async function getCategoryStats(): Promise<{ category: string; avgEcart: number; count: number }[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ category: string; ecart: number }>(
    `SELECT e.category, h.ecart FROM event_history h
     JOIN events e ON h.event_id = CAST(e.id AS TEXT) AND h.event_source = 'local'
     UNION ALL
     SELECT we.category, h.ecart FROM event_history h
     JOIN wiki_events we ON h.event_id = we.id AND h.event_source = 'wiki'`
  );
  const map: Record<string, { sum: number; count: number }> = {};
  for (const r of rows) {
    if (!map[r.category]) map[r.category] = { sum: 0, count: 0 };
    map[r.category].sum += r.ecart;
    map[r.category].count++;
  }
  return Object.entries(map).map(([cat, val]) => ({
    category: cat,
    avgEcart: Math.round(val.sum / val.count),
    count: val.count,
  })).sort((a, b) => a.avgEcart - b.avgEcart);
}

export async function getDailyScoreEvolution(days: number = 30): Promise<{ date: string; avgScore: number }[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ date: string; total_score: number; total_events: number }>(
    `SELECT date, SUM(score) as total_score, SUM(events_count) as total_events
     FROM sessions
     WHERE date >= date('now', '-${days} days')
     GROUP BY date
     ORDER BY date`
  );
  return rows.map(r => ({
    date: r.date,
    avgScore: r.total_events > 0 ? Math.round(r.total_score / r.total_events) : 0,
  }));
}

export async function getMasteryCounts(): Promise<{ played: number; mastered: number; toReview: number }> {
  const db = await getDatabase();
  const playedRow = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(DISTINCT event_id) as total FROM event_history`
  );
  const masteredRow = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) as total FROM (
       SELECT event_id, MAX(rowid) as max_rowid FROM event_history GROUP BY event_id
     ) recent
     JOIN event_history h ON h.rowid = recent.max_rowid
     WHERE h.ecart <= 20`
  );
  const played = playedRow?.total ?? 0;
  const mastered = masteredRow?.total ?? 0;
  return { played, mastered, toReview: played - mastered };
}