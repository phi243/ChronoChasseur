import { getDatabase } from '../database/init';
import { precisionOnlySql } from '../constants/modes';
import { ERAS } from '../constants/game';
import { COUNTRIES, extractCountry } from '../utils/country';
import { getLanguagePref } from './settingsService';
import type { WikiLang } from './wikiEventsService';

/**
 * Service Encyclopédie — L8.
 *
 * Source de vérité = events + wiki_events (croisés avec event_history).
 * Aucune table dédiée. Le pays est détecté à la volée par mots-clés
 * (cf. utils/country.ts).
 *
 * L8 : `wiki_events` est filtré par `lang` (langue active des Réglages, ou
 * passée en paramètre). Les events locaux (`events`, seed français) restent
 * toujours visibles quelle que soit la langue (intentionnel — voir notes
 * dans utils/events.ts).
 */

export interface EncyclopediaEvent {
  /** clé unique = `${source}:${id}` */
  key: string;
  source: 'local' | 'wiki';
  id: string;
  title: string;
  desc: string;
  year: number;
  category: string;
  difficulty: number;
  /** url Wikipédia ou source_url (peut être vide pour certains événements locaux) */
  source_url: string;
  /** clé de pays détectée (ex. 'france') ou null si non identifié */
  country: string | null;
  /** vrai si déjà rencontré au moins une fois en partie */
  seen: boolean;
  /** meilleure performance (plus petit écart en années), null si jamais joué */
  bestEcart: number | null;
  /** nombre de fois joué */
  timesPlayed: number;
}

export interface EncyclopediaFilters {
  eraKey?: string;
  countryKey?: string;
  search?: string;
  seenOnly?: boolean;
  /** L8 : restreint la liste à une langue. Par défaut = langue active. */
  lang?: WikiLang;
}

export interface EncyclopediaSummary {
  total: number;
  seen: number;
  byEra: Record<string, { total: number; seen: number }>;
  byCountry: Record<string, { total: number; seen: number }>;
}

export async function listEncyclopediaEvents(
  filters: EncyclopediaFilters = {}
): Promise<EncyclopediaEvent[]> {
  const db = await getDatabase();
  const lang: WikiLang = filters.lang ?? (getLanguagePref() as WikiLang);

  // --- WHERE commun (year + recherche) ---
  const baseParts: string[] = [];
  const baseParams: (string | number)[] = [];

  if (filters.eraKey) {
    const era = ERAS.find((e) => e.key === filters.eraKey);
    if (era) {
      baseParts.push('year >= ?');
      baseParts.push('year <= ?');
      baseParams.push(era.yearMin, era.yearMax);
    }
  }
  if (filters.search && filters.search.trim().length > 0) {
    baseParts.push('(LOWER(title) LIKE ? OR LOWER(desc) LIKE ?)');
    const like = `%${filters.search.trim().toLowerCase()}%`;
    baseParams.push(like, like);
  }

  const localWhere = baseParts.length > 0 ? `WHERE ${baseParts.join(' AND ')}` : '';

  // wiki : on ajoute le filtre lang.
  const wikiPartsWithLang = [...baseParts, 'lang = ?'];
  const wikiParamsWithLang = [...baseParams, lang];
  const wikiWhere = `WHERE ${wikiPartsWithLang.join(' AND ')}`;

  const localRows = await db.getAllAsync<any>(
    `SELECT id, title, desc, year, category, difficulty, source_url
     FROM events ${localWhere}
     ORDER BY year ASC`,
    baseParams
  );
  const wikiRows = await db.getAllAsync<any>(
    `SELECT id, title, desc, year, category, difficulty, source
     FROM wiki_events ${wikiWhere}
     ORDER BY year ASC`,
    wikiParamsWithLang
  );

  const histRows = await db.getAllAsync<{
    event_source: string;
    event_id: string;
    min_ecart: number;
    plays: number;
  }>(
    // Meilleur écart : seulement les placements « à l'année » (pas Avant/Après ni Frise).
    `SELECT event_source, event_id,
            MIN(CASE WHEN ${precisionOnlySql()} THEN ecart END) AS min_ecart,
            COUNT(*)   AS plays
     FROM event_history
     GROUP BY event_source, event_id`
  );
  const histMap = new Map<string, { minEcart: number; plays: number }>();
  for (const h of histRows) {
    histMap.set(`${h.event_source}:${h.event_id}`, {
      minEcart: h.min_ecart,
      plays: h.plays,
    });
  }

  const result: EncyclopediaEvent[] = [];

  for (const r of localRows) {
    const key = `local:${r.id}`;
    const h = histMap.get(key);
    const country = extractCountry(`${r.title ?? ''} ${r.desc ?? ''}`);
    result.push({
      key,
      source: 'local',
      id: String(r.id),
      title: r.title ?? '',
      desc: r.desc ?? '',
      year: r.year,
      category: r.category ?? 'politique',
      difficulty: r.difficulty ?? 3,
      source_url: r.source_url ?? '',
      country,
      seen: !!h,
      bestEcart: h ? h.minEcart : null,
      timesPlayed: h ? h.plays : 0,
    });
  }
  for (const r of wikiRows) {
    const key = `wiki:${r.id}`;
    const h = histMap.get(key);
    const country = extractCountry(`${r.title ?? ''} ${r.desc ?? ''}`);
    result.push({
      key,
      source: 'wiki',
      id: String(r.id),
      title: r.title ?? '',
      desc: r.desc ?? '',
      year: r.year,
      category: r.category ?? 'politique',
      difficulty: r.difficulty ?? 2,
      source_url: r.source ?? '',
      country,
      seen: !!h,
      bestEcart: h ? h.minEcart : null,
      timesPlayed: h ? h.plays : 0,
    });
  }

  let filtered = result;
  if (filters.countryKey) {
    filtered = filtered.filter((e) => e.country === filters.countryKey);
  }
  if (filters.seenOnly) {
    filtered = filtered.filter((e) => e.seen);
  }

  filtered.sort((a, b) => (a.year - b.year) || a.title.localeCompare(b.title, lang));

  return filtered;
}

/**
 * Compteurs agrégés. L8 : par défaut, scope sur la langue active.
 */
export async function getEncyclopediaSummary(
  lang: WikiLang = (getLanguagePref() as WikiLang),
): Promise<EncyclopediaSummary> {
  const db = await getDatabase();

  const localRows = await db.getAllAsync<{ id: number; title: string; desc: string; year: number }>(
    'SELECT id, title, desc, year FROM events'
  );
  const wikiRows = await db.getAllAsync<{ id: string; title: string; desc: string; year: number }>(
    'SELECT id, title, desc, year FROM wiki_events WHERE lang = ?',
    [lang],
  );

  const histKeys = await db.getAllAsync<{ event_source: string; event_id: string }>(
    `SELECT DISTINCT event_source, event_id FROM event_history`
  );
  const seenSet = new Set(histKeys.map((h) => `${h.event_source}:${h.event_id}`));

  const byEra: Record<string, { total: number; seen: number }> = {};
  for (const era of ERAS) byEra[era.key] = { total: 0, seen: 0 };

  const byCountry: Record<string, { total: number; seen: number }> = {};

  const eraOf = (year: number) => ERAS.find((e) => year >= e.yearMin && year <= e.yearMax);

  const countOne = (key: string, year: number, country: string | null) => {
    const era = eraOf(year);
    if (era) {
      byEra[era.key].total += 1;
      if (seenSet.has(key)) byEra[era.key].seen += 1;
    }
    if (country) {
      if (!byCountry[country]) byCountry[country] = { total: 0, seen: 0 };
      byCountry[country].total += 1;
      if (seenSet.has(key)) byCountry[country].seen += 1;
    }
  };

  for (const r of localRows) {
    const country = extractCountry(`${r.title ?? ''} ${r.desc ?? ''}`);
    countOne(`local:${r.id}`, r.year, country);
  }
  for (const r of wikiRows) {
    const country = extractCountry(`${r.title ?? ''} ${r.desc ?? ''}`);
    countOne(`wiki:${r.id}`, r.year, country);
  }

  const total = localRows.length + wikiRows.length;
  let seen = 0;
  for (const k of Object.keys(byEra)) seen += byEra[k].seen;

  return { total, seen, byEra, byCountry };
}

/** Liste des pays disposant d'au moins 1 événement, ordonnée par occurrences DESC. */
/**
 * Progression de l'encyclopédie (découverts / total) calculée en SQL, sans
 * analyser le texte des événements : assez rapide pour l'écran d'accueil.
 */
export async function getEncyclopediaProgress(
  lang: WikiLang = (getLanguagePref() as WikiLang),
): Promise<{ seen: number; total: number }> {
  const db = await getDatabase();
  const totals = await db.getFirstAsync<{ local: number; wiki: number }>(
    `SELECT (SELECT COUNT(*) FROM events) AS local,
            (SELECT COUNT(*) FROM wiki_events WHERE lang = ?) AS wiki`,
    [lang],
  );
  const seenRow = await db.getFirstAsync<{ seen: number }>(
    `SELECT
       (SELECT COUNT(DISTINCT h.event_id) FROM event_history h
          JOIN events e ON h.event_source = 'local' AND h.event_id = CAST(e.id AS TEXT))
     + (SELECT COUNT(DISTINCT h.event_id) FROM event_history h
          JOIN wiki_events w ON h.event_source = 'wiki' AND h.event_id = w.id AND w.lang = ?)
       AS seen`,
    [lang],
  );
  return { seen: seenRow?.seen ?? 0, total: (totals?.local ?? 0) + (totals?.wiki ?? 0) };
}

export function listAvailableCountries(
  byCountry: Record<string, { total: number; seen: number }>
): { key: string; label: string; total: number; seen: number }[] {
  return Object.entries(byCountry)
    .map(([key, stats]) => {
      const def = COUNTRIES.find((c) => c.key === key);
      return {
        key,
        label: def?.label ?? key,
        total: stats.total,
        seen: stats.seen,
      };
    })
    .sort((a, b) => b.total - a.total);
}
