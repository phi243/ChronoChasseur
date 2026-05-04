import { getDatabase } from '../database/init';

export interface EventData {
  id: number | string;
  title: string;
  desc: string;
  year: number;
  category: string;
  difficulty: number;
  source: string;
  _source?: 'local' | 'wiki';
}

interface EventFilter {
  category?: string;
  yearMin?: number;
  yearMax?: number;
  revisionOnly?: boolean;
}

export async function getRandomEvent(filter?: EventFilter): Promise<EventData | null> {
  const db = await getDatabase();

  // Mode Révision : événements avec écart > 40 ans dans l'historique
  if (filter?.revisionOnly) {
    const row = await db.getFirstAsync<any>(`
      SELECT e.*, 'local' as _source FROM events e
      WHERE e.id IN (
        SELECT CAST(event_id AS INTEGER) FROM event_history
        WHERE event_source = 'local' AND ecart > 40
      )
      ORDER BY RANDOM() LIMIT 1
    `);
    if (row) return { ...row, source: row.source_url, _source: 'local' };

    // Fallback si pas assez d'historique
    const fallback = await db.getFirstAsync<any>(
      'SELECT * FROM events ORDER BY RANDOM() LIMIT 1'
    );
    return fallback ? { ...fallback, source: fallback.source_url, _source: 'local' } : null;
  }

  // Construire les clauses WHERE
  const whereParts: string[] = [];
  const params: (string | number)[] = [];

  if (filter?.category) {
    whereParts.push('category = ?');
    params.push(filter.category);
  }
  if (filter?.yearMin !== undefined) {
    whereParts.push('year >= ?');
    params.push(filter.yearMin);
  }
  if (filter?.yearMax !== undefined) {
    whereParts.push('year <= ?');
    params.push(filter.yearMax);
  }

  const where = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

  // Compter les événements disponibles dans chaque table
  const localCount = await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) as c FROM events ${where}`, params
  );
  const wikiCount = await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) as c FROM wiki_events ${where}`, params
  );

  const lc = localCount?.c ?? 0;
  const wc = wikiCount?.c ?? 0;
  const total = lc + wc;

  if (total === 0) {
    // Aucun événement pour ce filtre — fallback sans filtre
    const fallback = await db.getFirstAsync<any>('SELECT * FROM events ORDER BY RANDOM() LIMIT 1');
    return fallback ? { ...fallback, source: fallback.source_url, _source: 'local' } : null;
  }

  // Choisir aléatoirement entre local et wiki proportionnellement
  const useLocal = Math.random() < (lc / total);

  if (useLocal || wc === 0) {
    const row = await db.getFirstAsync<any>(
      `SELECT * FROM events ${where} ORDER BY RANDOM() LIMIT 1`, params
    );
    return row ? { ...row, source: row.source_url, _source: 'local' as const } : null;
  } else {
    const row = await db.getFirstAsync<any>(
      `SELECT * FROM wiki_events ${where} ORDER BY RANDOM() LIMIT 1`, params
    );
    return row ? { ...row, _source: 'wiki' as const } : null;
  }
}

export async function recordEventHistory(
  eventId: string,
  eventSource: 'local' | 'wiki',
  year: number,
  ecart: number
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO event_history (event_id, event_source, year, ecart, played_at)
     VALUES (?, ?, ?, ?, ?)`,
    [eventId, eventSource, year, ecart, now]
  );
}