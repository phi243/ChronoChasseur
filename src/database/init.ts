import * as SQLite from 'expo-sqlite';

let db: SQLite.SQLiteDatabase | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (db) return db;
  db = await SQLite.openDatabaseAsync('chrono-chasseur.db');
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      desc TEXT,
      year INTEGER NOT NULL,
      category TEXT,
      difficulty INTEGER DEFAULT 3,
      source_url TEXT,
      times_played INTEGER DEFAULT 0,
      avg_error REAL DEFAULT NULL
    );

    CREATE TABLE IF NOT EXISTS wiki_events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      desc TEXT,
      year INTEGER NOT NULL,
      category TEXT,
      difficulty INTEGER DEFAULT 2,
      source TEXT,
      fetched_date TEXT
    );

    CREATE TABLE IF NOT EXISTS event_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL,
      event_source TEXT NOT NULL,
      year INTEGER NOT NULL,
      ecart INTEGER NOT NULL,
      played_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mode TEXT,
      date TEXT,
      score INTEGER,
      events_count INTEGER,
      streak_max INTEGER
    );

    CREATE TABLE IF NOT EXISTS daily_played (
      date TEXT PRIMARY KEY,
      score INTEGER,
      events_count INTEGER,
      completed INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS user_stats (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS badges (
      id TEXT PRIMARY KEY,
      unlocked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS daily_events (
      id TEXT PRIMARY KEY,
      title TEXT,
      desc TEXT,
      year INTEGER,
      category TEXT,
      difficulty INTEGER,
      source TEXT,
      date TEXT
    );
  `);
  console.log('Base de données prête');
  return db;
}