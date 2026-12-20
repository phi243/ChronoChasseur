import * as SQLite from 'expo-sqlite';

let opening: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Schéma SQLite (L8).
 *
 * L8 ajoute :
 *   - `lang TEXT NOT NULL DEFAULT 'fr'` sur `wiki_events` (langue de l'extrait
 *     Wikipédia). Migration auto via PRAGMA + ALTER TABLE pour les bases
 *     existantes (les events existants restent en 'fr').
 *   - `lang TEXT NOT NULL DEFAULT 'fr'` sur `daily_events` (idem).
 *   - Index `idx_wiki_events_lang` pour accélérer les filtres par langue.
 *   - Table `fetched_dates_lang(date, lang)` pour suivre par-langue les jours
 *     déjà fetchés (la table `fetched_dates` historique reste en place pour FR
 *     et est traitée comme `lang='fr'` par compatibilité).
 */

/**
 * Base de données de l'app, ouverte et mise à jour une seule fois : les appels
 * simultanés attendent tous la même ouverture (personne ne lit une table qui
 * n'est pas encore créée).
 */
export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!opening) {
    opening = openAndMigrate().catch((err) => { opening = null; throw err; });
  }
  return opening;
}

async function openAndMigrate(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync('chrono-chasseur.db');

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
      fetched_date TEXT,
      lang TEXT NOT NULL DEFAULT 'fr'
    );

    CREATE TABLE IF NOT EXISTS event_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL,
      event_source TEXT NOT NULL,
      year INTEGER NOT NULL,
      ecart INTEGER NOT NULL,
      played_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_event_history_recent
      ON event_history (id DESC);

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
      date TEXT,
      lang TEXT NOT NULL DEFAULT 'fr'
    );

    CREATE TABLE IF NOT EXISTS event_srs (
      event_key       TEXT PRIMARY KEY,
      event_source    TEXT NOT NULL,
      event_id        TEXT NOT NULL,
      ef              REAL    NOT NULL DEFAULT 2.5,
      interval_days   INTEGER NOT NULL DEFAULT 0,
      repetitions     INTEGER NOT NULL DEFAULT 0,
      last_played_at  TEXT,
      due_at          TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_event_srs_due
      ON event_srs (due_at ASC);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS fetched_dates_lang (
      date TEXT NOT NULL,
      lang TEXT NOT NULL,
      PRIMARY KEY (date, lang)
    );

    -- Galerie : images d'archives (Wikimedia Commons) liées à un événement.
    -- Le fichier image est téléchargé dans le stockage de l'app (local_path)
    -- pour jouer hors connexion ; un nombre limité est conservé.
    CREATE TABLE IF NOT EXISTS image_cards (
      id TEXT PRIMARY KEY,
      lang TEXT NOT NULL,
      subject TEXT NOT NULL,
      text TEXT,
      year INTEGER NOT NULL,
      category TEXT,
      file TEXT NOT NULL,
      remote_url TEXT NOT NULL,
      local_path TEXT,
      bytes INTEGER NOT NULL DEFAULT 0,
      artist TEXT,
      license TEXT,
      license_url TEXT,
      page_url TEXT,
      sensitive INTEGER NOT NULL DEFAULT 0,
      played_count INTEGER NOT NULL DEFAULT 0,
      last_played_at TEXT,
      added_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_image_cards_lang ON image_cards (lang, played_count);

    CREATE TABLE IF NOT EXISTS image_fetched_dates (
      date TEXT NOT NULL,
      lang TEXT NOT NULL,
      PRIMARY KEY (date, lang)
    );

    -- Campagne et expéditions : meilleures étoiles / meilleur score par étape.
    -- stage_id : « c:<ère>:<n> » (campagne) ou « w:<semaine>:<n> » (expédition).
    CREATE TABLE IF NOT EXISTS campaign_progress (
      stage_id TEXT PRIMARY KEY,
      stars INTEGER NOT NULL DEFAULT 0,
      best_score INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT
    );
  `);

  // ===== Migrations L8 (idempotentes) =====
  // Ajoute la colonne `lang` aux tables existantes si elle manque.
  await migrateAddLangColumn(db, 'wiki_events');
  await migrateAddLangColumn(db, 'daily_events');
  await migrateAddColumn(db, 'event_history', 'mode', 'TEXT');
  // Textes violents (massacres, attentats…) : masqués sauf choix du joueur.
  await migrateAddColumn(db, 'wiki_events', 'sensitive', 'INTEGER NOT NULL DEFAULT 0');
  // Galerie : nature du sujet (Wikidata) et courte description, pour des leurres proches.
  await migrateAddColumn(db, 'image_cards', 'description', 'TEXT');
  await migrateAddColumn(db, 'image_cards', 'qid', 'TEXT');
  await migrateAddColumn(db, 'image_cards', 'klass', 'TEXT');
  await migrateAddColumn(db, 'image_cards', 'occupation', 'TEXT');

  // Index par-langue (créé après ALTER pour que la colonne existe).
  await db.execAsync(`
    CREATE INDEX IF NOT EXISTS idx_wiki_events_lang ON wiki_events (lang);
    CREATE INDEX IF NOT EXISTS idx_wiki_events_year_lang ON wiki_events (year, lang);
    CREATE INDEX IF NOT EXISTS idx_event_history_event ON event_history (event_source, event_id);
  `);

  console.log('Base de données prête (L8)');
  return db;
}

/** Ajoute une colonne à une table si elle n'existe pas encore (migration idempotente). */
async function migrateAddColumn(
  db: SQLite.SQLiteDatabase,
  table: string,
  column: string,
  type: string,
): Promise<void> {
  try {
    const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    if (!cols.some((c) => c.name === column)) {
      await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  } catch (e) {
    console.log(`Migration: colonne ${table}.${column} ignorée`, e);
  }
}

/**
 * Ajoute la colonne `lang TEXT NOT NULL DEFAULT 'fr'` à une table si elle
 * n'existe pas déjà. Sans rien casser pour les bases déjà à jour.
 */
async function migrateAddLangColumn(
  db: SQLite.SQLiteDatabase,
  table: 'wiki_events' | 'daily_events',
): Promise<void> {
  try {
    const cols = await db.getAllAsync<{ name: string }>(
      `PRAGMA table_info(${table})`,
    );
    const hasLang = cols.some((c) => c.name === 'lang');
    if (!hasLang) {
      await db.execAsync(
        `ALTER TABLE ${table} ADD COLUMN lang TEXT NOT NULL DEFAULT 'fr'`,
      );
      console.log(`Migration L8: colonne 'lang' ajoutée à ${table}`);
    }
  } catch (e) {
    // Si la table n'existe pas encore (premier lancement), CREATE TABLE
    // l'a déjà créée avec la colonne — on peut ignorer.
    console.log(`Migration L8: skip ${table}`, e);
  }
}
