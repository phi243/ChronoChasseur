import type { SQLiteDatabase } from 'expo-sqlite';
import { getDatabase } from '../database/init';
import { getDueEvents } from '../services/repetitionService';
import { getEraDistribution, getLanguagePref } from '../services/settingsService';
import { ERAS } from '../constants/game';
import { precisionOnlySql } from '../constants/modes';
import { extractCountry } from './country';
import { freshenEvents, type WikiLang } from '../services/wikiEventsService';

/**
 * Tirage des événements pour les modes de jeu — L8.
 *
 * L8 :
 * - Filtre les événements Wikipedia (`wiki_events`) par langue active. Un
 *   event FR ne sera plus tiré au sort quand l'utilisateur joue en EN.
 * - Les events « locaux » (`events`, base seed française) sont TOUJOURS tirés
 *   quelle que soit la langue de l'interface (~200 events de référence,
 *   intentionnellement indépendants de la langue d'UI car ils n'ont pas de
 *   variantes traduites côté seed). Le contenu Wikipedia (la majorité des
 *   events après quelques sessions) est, lui, par-langue.
 * - Nouvelle fonction `getRandomEventForCountry(countryKey, lang?)` (utilisée
 *   par GameScreen mode « Pays ciblé ») qui filtre par pays + langue.
 *
 * Hérité de L6 :
 * - Respecte le réglage `eraDistribution` ('equitable' | 'naturel') :
 *   - 'equitable' (DEFAUT) : choisit d'abord une ère uniformément, puis tire
 *     dans cette ère.
 *   - 'naturel' : tirage au hasard pondéré par le nombre d'événements.
 * - Le réglage est IGNORÉ quand le mode passe explicitement un yearMin/yearMax.
 */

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
  /** Nombre d'événements récents à exclure du tirage (anti-répétition). 0 pour désactiver. */
  excludeRecent?: number;
  /** Langue active pour les events Wikipedia. Par défaut : langue active des Réglages. */
  lang?: WikiLang;
}

const DEFAULT_EXCLUDE_RECENT = 50;

/**
 * Condition SQL « jamais joué » pour chaque table. Les événements jamais
 * rencontrés passent d'abord : les parties ne tournent pas en rond sur les
 * mêmes cartes (la Révision, elle, fait revenir les événements déjà vus).
 */
const UNPLAYED_SQL = {
  events: `NOT EXISTS (SELECT 1 FROM event_history h WHERE h.event_source = 'local' AND h.event_id = CAST(events.id AS TEXT))`,
  wiki_events: `NOT EXISTS (SELECT 1 FROM event_history h WHERE h.event_source = 'wiki' AND h.event_id = wiki_events.id)`,
} as const;

function andWhere(where: string, cond: string): string {
  return where ? `${where} AND ${cond}` : `WHERE ${cond}`;
}

async function countWhere(db: SQLiteDatabase, table: 'events' | 'wiki_events', where: string, params: (string | number)[]): Promise<number> {
  const r = await db.getFirstAsync<{ c: number }>(`SELECT COUNT(*) as c FROM ${table} ${where}`, params);
  return r?.c ?? 0;
}

/**
 * Récupère les couples (event_source, event_id) des N dernières parties.
 */
async function getRecentEventKeys(db: SQLiteDatabase, limit: number): Promise<Set<string>> {
  if (limit <= 0) return new Set();
  const rows = await db.getAllAsync<{ event_source: string; event_id: string }>(
    `SELECT event_source, event_id FROM event_history
     ORDER BY id DESC
     LIMIT ?`,
    [limit]
  );
  return new Set(rows.map((r) => `${r.event_source}:${r.event_id}`));
}

/**
 * Tirage performant côté SQL : COUNT puis OFFSET aléatoire.
 * Filtre côté JS pour exclure les IDs récents.
 */
async function pickRandomFiltered(
  db: SQLiteDatabase,
  table: 'events' | 'wiki_events',
  where: string,
  params: (string | number)[],
  recentKeys: Set<string>,
  source: 'local' | 'wiki'
): Promise<any | null> {
  const countRow = await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) as c FROM ${table} ${where}`, params
  );
  const c = countRow?.c ?? 0;
  if (c === 0) return null;

  const tries = Math.min(6, Math.max(1, recentKeys.size > 0 ? 6 : 1));
  let lastRow: any = null;

  for (let i = 0; i < tries; i++) {
    const offset = Math.floor(Math.random() * c);
    const row = await db.getFirstAsync<any>(
      `SELECT * FROM ${table} ${where} LIMIT 1 OFFSET ?`,
      [...params, offset]
    );
    if (!row) continue;
    lastRow = row;
    const key = `${source}:${row.id}`;
    if (!recentKeys.has(key)) return row;
  }
  return lastRow;
}

export async function getRandomEvent(filter?: EventFilter): Promise<EventData | null> {
  const db = await getDatabase();
  const exclude = filter?.excludeRecent ?? DEFAULT_EXCLUDE_RECENT;
  const recent = await getRecentEventKeys(db, exclude);
  const lang: WikiLang = filter?.lang ?? (getLanguagePref() as WikiLang);
  freshenEvents(lang);

  // ===== Mode Révision (SM-2) =====
  if (filter?.revisionOnly) {
    const due = await getDueEvents(50);
    if (due.length > 0) {
      const top = due.slice(0, 10);
      const pick = top[Math.floor(Math.random() * top.length)];
      if (pick.eventSource === 'local') {
        const row = await db.getFirstAsync<any>(
          `SELECT *, 'local' as _source FROM events WHERE id = ?`, [Number(pick.eventId)]
        );
        if (row) return { ...row, source: row.source_url, _source: 'local' };
      } else {
        const row = await db.getFirstAsync<any>(
          `SELECT * FROM wiki_events WHERE id = ? AND lang = ?`,
          [pick.eventId, lang]
        );
        if (row) return { ...row, _source: 'wiki' };
      }
    }

    const candidates = await db.getAllAsync<{ id: number }>(
      `SELECT DISTINCT CAST(event_id AS INTEGER) as id FROM event_history
       WHERE event_source = 'local' AND ecart > 40 AND ${precisionOnlySql()}`
    );
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      const row = await db.getFirstAsync<any>(
        `SELECT *, 'local' as _source FROM events WHERE id = ?`, [pick.id]
      );
      if (row) return { ...row, source: row.source_url, _source: 'local' };
    }

    const fallback = await pickRandomFiltered(db, 'events', '', [], recent, 'local');
    return fallback ? { ...fallback, source: fallback.source_url, _source: 'local' } : null;
  }

  // ===== WHERE de base (commun aux 2 tables : catégorie + plage d'années) =====
  const baseWhereParts: string[] = [];
  const baseParams: (string | number)[] = [];
  if (filter?.category)              { baseWhereParts.push('category = ?'); baseParams.push(filter.category); }
  if (filter?.yearMin !== undefined) { baseWhereParts.push('year >= ?');    baseParams.push(filter.yearMin); }
  if (filter?.yearMax !== undefined) { baseWhereParts.push('year <= ?');    baseParams.push(filter.yearMax); }

  // Tirage par ère équitable (idem L6) :
  const userPickedRange = filter?.yearMin !== undefined || filter?.yearMax !== undefined;
  const dist = getEraDistribution();

  let extraWhere: string[] = [];
  let extraParams: (string | number)[] = [];

  if (!userPickedRange && dist === 'equitable') {
    const erasShuffled = [...ERAS].sort(() => Math.random() - 0.5);
    for (const era of erasShuffled.slice(0, 3)) {
      const tryParts = [...baseWhereParts, 'year >= ?', 'year <= ?'];
      const tryParams = [...baseParams, era.yearMin, era.yearMax];
      const wLocal = `WHERE ${tryParts.join(' AND ')}`;
      const wWiki  = `WHERE ${[...tryParts, 'lang = ?'].join(' AND ')}`;
      const wWikiParams = [...tryParams, lang];
      const lc = await db.getFirstAsync<{ c: number }>(`SELECT COUNT(*) as c FROM events ${wLocal}`, tryParams);
      const wc = await db.getFirstAsync<{ c: number }>(`SELECT COUNT(*) as c FROM wiki_events ${wWiki}`, wWikiParams);
      if ((lc?.c ?? 0) + (wc?.c ?? 0) > 0) {
        extraWhere = ['year >= ?', 'year <= ?'];
        extraParams = [era.yearMin, era.yearMax];
        break;
      }
    }
  }

  // WHEREs finaux séparés par table : `wiki_events` ajoute le filtre lang.
  const localPartsAll = [...baseWhereParts, ...extraWhere];
  const localParamsAll = [...baseParams, ...extraParams];
  const wikiPartsAll = [...localPartsAll, 'lang = ?'];
  const wikiParamsAll = [...localParamsAll, lang];

  const localWhere = localPartsAll.length > 0 ? `WHERE ${localPartsAll.join(' AND ')}` : '';
  const wikiWhere  = `WHERE ${wikiPartsAll.join(' AND ')}`;

  const localCount = await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) as c FROM events ${localWhere}`, localParamsAll
  );
  const wikiCount = await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) as c FROM wiki_events ${wikiWhere}`, wikiParamsAll
  );
  const lc = localCount?.c ?? 0;
  const wc = wikiCount?.c ?? 0;
  const total = lc + wc;

  if (total === 0) {
    // Mode filtré (catégorie / siècle) sans aucun événement correspondant :
    // on ne triche pas en servant un événement hors filtre, l'écran de jeu
    // affichera « aucun événement disponible ».
    if (filter?.category || userPickedRange) return null;
    // Fallback 1 : tirage sans filtres ères mais en gardant lang sur wiki.
    const wcAny = await db.getFirstAsync<{ c: number }>(
      `SELECT COUNT(*) as c FROM wiki_events WHERE lang = ?`, [lang]
    );
    if ((wcAny?.c ?? 0) > 0) {
      const row = await pickRandomFiltered(db, 'wiki_events', 'WHERE lang = ?', [lang], recent, 'wiki');
      if (row) return { ...row, _source: 'wiki' as const };
    }
    // Fallback 2 : tirage local random sans filtre.
    const fallback = await pickRandomFiltered(db, 'events', '', [], recent, 'local');
    return fallback ? { ...fallback, source: fallback.source_url, _source: 'local' } : null;
  }

  // Jamais joués d'abord ; s'il n'en reste aucun, tirage habituel (hors récents).
  const localFresh = andWhere(localWhere, UNPLAYED_SQL.events);
  const wikiFresh = andWhere(wikiWhere, UNPLAYED_SQL.wiki_events);
  const lu = await countWhere(db, 'events', localFresh, localParamsAll);
  const wu = await countWhere(db, 'wiki_events', wikiFresh, wikiParamsAll);
  const fresh = lu + wu > 0;
  const [lw, ww] = fresh ? [lu, wu] : [lc, wc];
  const useLocal = Math.random() < (lw / (lw + ww));
  if (useLocal || ww === 0) {
    const row = await pickRandomFiltered(db, 'events', fresh ? localFresh : localWhere, localParamsAll, recent, 'local');
    return row ? { ...row, source: row.source_url, _source: 'local' as const } : null;
  } else {
    const row = await pickRandomFiltered(db, 'wiki_events', fresh ? wikiFresh : wikiWhere, wikiParamsAll, recent, 'wiki');
    return row ? { ...row, _source: 'wiki' as const } : null;
  }
}

/**
 * L8 — Tirage spécialisé « Pays ciblé ».
 *
 * Stratégie :
 *  1. On commence par lire en SQL tous les events de la langue active (title +
 *     desc + minimum nécessaire), puis on filtre via `extractCountry()` qui
 *     reste à la volée car le pays n'est pas stocké en colonne (cf.
 *     encyclopediaService L6).
 *  2. On mélange et on retourne le 1er candidat non récent. Si tous sont
 *     récents, on retourne quand même un candidat (cas base trop petite).
 *  3. Renvoie `null` si aucun event ne matche → GameScreen affichera l'écran
 *     d'erreur avec le bouton « Charger plus d'événements pour ce pays ».
 *
 * NB : on utilise les events Wikipedia ET les events locaux (events seed
 * français) car certains pays peuvent n'apparaître que dans les events seed.
 */
export async function getRandomEventForCountry(
  countryKey: string,
  lang?: WikiLang,
  excludeRecent = DEFAULT_EXCLUDE_RECENT,
): Promise<EventData | null> {
  const db = await getDatabase();
  const activeLang: WikiLang = lang ?? (getLanguagePref() as WikiLang);
  const recent = await getRecentEventKeys(db, excludeRecent);

  // 1. Récupère les events de la langue active.
  const wikiRows = await db.getAllAsync<any>(
    `SELECT id, title, desc, year, category, difficulty, source
     FROM wiki_events WHERE lang = ?`,
    [activeLang],
  );
  // Events locaux toujours inclus (seed français, indépendant de la langue UI).
  const localRows = await db.getAllAsync<any>(
    `SELECT id, title, desc, year, category, difficulty, source_url FROM events`,
  );

  // 2. Filtre par pays.
  const candidates: { row: any; source: 'local' | 'wiki' }[] = [];
  for (const r of wikiRows) {
    const ck = extractCountry(`${r.title ?? ''} ${r.desc ?? ''}`);
    if (ck === countryKey) candidates.push({ row: r, source: 'wiki' });
  }
  for (const r of localRows) {
    const ck = extractCountry(`${r.title ?? ''} ${r.desc ?? ''}`);
    if (ck === countryKey) candidates.push({ row: r, source: 'local' });
  }

  if (candidates.length === 0) return null;

  // 3. Mélange + anti-répétition.
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  for (const c of candidates) {
    const key = `${c.source}:${c.row.id}`;
    if (!recent.has(key)) {
      if (c.source === 'wiki') {
        return { ...c.row, _source: 'wiki' as const };
      }
      return { ...c.row, source: c.row.source_url, _source: 'local' as const };
    }
  }

  // Tous récents → on prend le 1er quand même.
  const c = candidates[0];
  if (c.source === 'wiki') return { ...c.row, _source: 'wiki' as const };
  return { ...c.row, source: c.row.source_url, _source: 'local' as const };
}

/** Un événement au hasard selon les filtres « À la carte » (thème, siècle ou pays). */
export async function getRandomEventFiltered(
  filters: { category?: string; yearMin?: number; yearMax?: number; countryKey?: string } | undefined,
  lang?: WikiLang,
): Promise<EventData | null> {
  if (filters?.countryKey) return getRandomEventForCountry(filters.countryKey, lang);
  return getRandomEvent({ category: filters?.category, yearMin: filters?.yearMin, yearMax: filters?.yearMax, lang });
}

/** Enregistre un placement. `mode` permet de filtrer les statistiques par mode de jeu. */
export async function recordEventHistory(
  eventId: string,
  /** 'img' : image de la Galerie (table image_cards). */
  eventSource: 'local' | 'wiki' | 'img',
  year: number,
  ecart: number,
  mode: string | null = null,
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO event_history (event_id, event_source, year, ecart, played_at, mode)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [eventId, eventSource, year, ecart, now, mode]
  );
}

/**
 * Lot d'événements tirés au hasard (base intégrée + Wikipédia dans la langue
 * active), pour les modes qui ont besoin de plusieurs cartes d'un coup
 * (Avant ou après, Construis ta frise, Campagne).
 *
 * - `yearMin` / `yearMax` : restreint à une époque ;
 * - `category` / `countryKey` : parties « À la carte » (un thème, un pays) ;
 * - doublons écartés (même titre) ;
 * - les événements joués récemment passent en dernier, pour varier les parties.
 */
export async function getEventPool(opts: {
  count: number;
  yearMin?: number;
  yearMax?: number;
  category?: string;
  countryKey?: string;
  lang?: WikiLang;
}): Promise<EventData[]> {
  const db = await getDatabase();
  const lang = opts.lang ?? (getLanguagePref() as WikiLang);
  const yMin = opts.yearMin ?? -100000;
  const yMax = opts.yearMax ?? 100000;
  freshenEvents(lang);
  const catSql = opts.category ? ' AND category = ?' : '';
  const catArg = opts.category ? [opts.category] : [];
  // Le pays n'est pas une colonne : il se déduit du texte, on lit donc tout
  // le lot correspondant puis on filtre (comme le tirage « pays » du jeu classique).
  const limit = opts.countryKey ? -1 : Math.max(opts.count * 3, 30);
  let rows = await db.getAllAsync<any>(
    `SELECT u.* FROM (
       SELECT CAST(id AS TEXT) AS id, title, desc, year, category, difficulty,
              source_url AS source, 'local' AS _source
         FROM events WHERE year BETWEEN ? AND ?${catSql}
       UNION ALL
       SELECT id, title, desc, year, category, difficulty, source, 'wiki' AS _source
         FROM wiki_events WHERE lang = ? AND year BETWEEN ? AND ?${catSql}
     ) u
     ORDER BY EXISTS (SELECT 1 FROM event_history h WHERE h.event_source = u._source AND h.event_id = u.id) ASC,
              RANDOM()
     LIMIT ?`,
    [yMin, yMax, ...catArg, lang, yMin, yMax, ...catArg, limit],
  );
  if (opts.countryKey) {
    rows = rows.filter((r) => extractCountry(`${r.title ?? ''} ${r.desc ?? ''}`) === opts.countryKey);
  }
  const recent = await getRecentEventKeys(db, 60);
  const seenTitles = new Set<string>();
  const fresh: EventData[] = [];
  const stale: EventData[] = [];
  for (const r of rows) {
    const norm = String(r.title ?? '').trim().toLowerCase();
    if (!norm || seenTitles.has(norm)) continue;
    seenTitles.add(norm);
    const ev: EventData = { ...r, _source: r._source === 'wiki' ? 'wiki' : 'local' };
    (recent.has(`${ev._source}:${ev.id}`) ? stale : fresh).push(ev);
  }
  return [...fresh, ...stale].slice(0, opts.count);
}
