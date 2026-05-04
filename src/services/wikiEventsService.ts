import { getDatabase } from '../database/init';
import { END_YEAR } from '../constants/game';

const USER_AGENT = 'ChronoChasseur/1.0 (contact@example.com)';
const BASE_URL = 'https://api.wikimedia.org/feed/v1/wikipedia/fr/onthisday/all';

export interface WikiEvent {
  id: string;
  title: string;
  desc: string;
  year: number;
  category: string;
  difficulty: number;
  source: string;
}

function mapCategory(text: string): string {
  const t = text.toLowerCase();
  if (t.includes('guerre') || t.includes('bataille') || t.includes('conflit')) return 'guerres';
  if (t.includes('science') || t.includes('découvert') || t.includes('inventé') || t.includes('physicien') || t.includes('chimiste')) return 'science';
  if (t.includes('art') || t.includes('peinture') || t.includes('musique') || t.includes('roman') || t.includes('film') || t.includes('théâtre')) return 'art';
  if (t.includes('sport') || t.includes('jeux olympiques') || t.includes('champion') || t.includes('coupe du monde')) return 'sport';
  if (t.includes('explor') || t.includes('voyage') || t.includes('expédition') || t.includes('traversée')) return 'exploration';
  return 'politique';
}

function estimateDifficulty(year: number): number {
  if (year < 0) return 5;
  if (year < 1500) return 4;
  if (year < 1800) return 3;
  if (year < 1950) return 2;
  return 2;
}

async function fetchEventsForDate(month: number, day: number): Promise<WikiEvent[]> {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const url = `${BASE_URL}/${mm}/${dd}`;
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (!response.ok) return [];
    const data = await response.json();
    const allEvents = data?.events ?? [];
    const result: WikiEvent[] = [];
    for (const evt of allEvents) {
      if (!evt.year || typeof evt.year !== 'number' || !evt.text) continue;
      if (evt.year > END_YEAR || evt.year < -3000) continue;
      const id = `wiki-${mm}${dd}-${evt.year}-${result.length}`;
      const parts = evt.text.split(' – ');
      const title = parts[0]?.trim() || evt.text.substring(0, 80);
      const desc = evt.text.length > 280 ? evt.text.substring(0, 280) + '…' : evt.text;
      result.push({
        id, title, desc, year: evt.year,
        category: mapCategory(evt.text),
        difficulty: estimateDifficulty(evt.year),
        source: `https://fr.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      });
    }
    return result;
  } catch {
    return [];
  }
}

async function storeWikiEvents(events: WikiEvent[]): Promise<void> {
  const db = await getDatabase();
  for (const ev of events) {
    await db.runAsync(
      `INSERT OR IGNORE INTO wiki_events (id, title, desc, year, category, difficulty, source, fetched_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [ev.id, ev.title, ev.desc, ev.year, ev.category, ev.difficulty, ev.source, new Date().toISOString().split('T')[0]]
    );
  }
}

export async function countAvailableEvents(): Promise<number> {
  const db = await getDatabase();
  const r1 = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) as c FROM events');
  const r2 = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) as c FROM wiki_events');
  return (r1?.c ?? 0) + (r2?.c ?? 0);
}

export async function ensureEnoughEvents(
  targetCount = 400, onProgress?: (count: number) => void
): Promise<void> {
  const current = await countAvailableEvents();
  if (current >= targetCount) return;
  const needed = targetCount - current;
  const daysToFetch = Math.ceil(needed / 8);
  const dates = new Set<string>();
  while (dates.size < daysToFetch) {
    const month = Math.floor(Math.random() * 12) + 1;
    const maxDay = new Date(2024, month, 0).getDate();
    const day = Math.floor(Math.random() * maxDay) + 1;
    dates.add(`${month}-${day}`);
  }
  let fetched = 0;
  for (const dateStr of dates) {
    const [month, day] = dateStr.split('-').map(Number);
    const events = await fetchEventsForDate(month, day);
    await storeWikiEvents(events);
    fetched += events.length;
    onProgress?.(current + fetched);
    await new Promise((r) => setTimeout(r, 300));
  }
}

// Générateur de nombres pseudo-aléatoires reproductible à partir d'une seed
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

// Seed entière unique pour une date donnée
function dateSeed(year: number, month: number, day: number): number {
  return year * 10000 + month * 100 + day;
}

export async function fetchTodayChallenge(): Promise<WikiEvent[]> {
  const db = await getDatabase();
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const today = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  // Vérifier le cache pour aujourd'hui
  const cached = await db.getAllAsync<WikiEvent>(
    'SELECT * FROM daily_events WHERE date = ?', [today]
  );
  if (cached.length >= 7) return cached.slice(0, 7);

  // Tirer 7 événements depuis le pool complet (local + wiki_events)
  // avec un seed basé sur la date complète (année + mois + jour)
  const seed = dateSeed(year, month, day);
  const rand = seededRandom(seed);

  // Récupérer tous les événements disponibles (ids + années)
  const localIds = await db.getAllAsync<{ id: number; year: number }>(
    'SELECT id, year FROM events'
  );
  const wikiIds = await db.getAllAsync<{ id: string; year: number }>(
    'SELECT id, year FROM wiki_events'
  );

  // Mélanger les deux pools avec le générateur seedé
  const allEntries: { id: string; source: 'local' | 'wiki' }[] = [
    ...localIds.map((e) => ({ id: String(e.id), source: 'local' as const })),
    ...wikiIds.map((e) => ({ id: e.id, source: 'wiki' as const })),
  ];

  // Algorithme de Fisher-Yates seedé
  for (let i = allEntries.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [allEntries[i], allEntries[j]] = [allEntries[j], allEntries[i]];
  }

  // Prendre les 7 premiers et récupérer leurs données complètes
  const selected = allEntries.slice(0, 7);
  const result: WikiEvent[] = [];

  for (const entry of selected) {
    let row: any = null;
    if (entry.source === 'local') {
      row = await db.getFirstAsync<any>(
        'SELECT id, title, desc, year, category, difficulty, source_url FROM events WHERE id = ?',
        [entry.id]
      );
      if (row) {
        const ev: WikiEvent = {
          id: `daily-${today}-${result.length}`,
          title: row.title,
          desc: row.desc,
          year: row.year,
          category: row.category,
          difficulty: row.difficulty,
          source: row.source_url,
        };
        result.push(ev);
      }
    } else {
      row = await db.getFirstAsync<any>(
        'SELECT * FROM wiki_events WHERE id = ?', [entry.id]
      );
      if (row) {
        const ev: WikiEvent = {
          id: `daily-${today}-${result.length}`,
          title: row.title,
          desc: row.desc,
          year: row.year,
          category: row.category,
          difficulty: row.difficulty,
          source: row.source,
        };
        result.push(ev);
      }
    }
    if (result.length === 7) break;
  }

  // Stocker dans daily_events pour le cache
  for (const ev of result) {
    await db.runAsync(
      `INSERT OR IGNORE INTO daily_events (id, title, desc, year, category, difficulty, source, date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [ev.id, ev.title, ev.desc, ev.year, ev.category, ev.difficulty, ev.source, today]
    );
  }

  return result;
}

export async function hasPlayedTodayChallenge(): Promise<boolean> {
  const db = await getDatabase();
  const today = new Date().toISOString().split('T')[0];
  const row = await db.getFirstAsync<{ completed: number }>('SELECT completed FROM daily_played WHERE date = ?', [today]);
  return (row?.completed ?? 0) === 1;
}

export async function markTodayChallengeCompleted(score: number, eventsCount: number): Promise<void> {
  const db = await getDatabase();
  const today = new Date().toISOString().split('T')[0];
  await db.runAsync(
    `INSERT OR REPLACE INTO daily_played (date, score, events_count, completed) VALUES (?, ?, ?, 1)`,
    [today, score, eventsCount]
  );
}