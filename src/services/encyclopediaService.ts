import { getDatabase } from '../database/init';
import { precisionOnlySql } from '../constants/modes';
import { ERAS } from '../constants/game';
import { COUNTRIES, extractCountry } from '../utils/country';
import { getLanguagePref } from './settingsService';
import { safeTextSql, type WikiLang } from './wikiEventsService';

/**
 * Service Encyclopédie — L8.
 *
 * Source de vérité = events + wiki_events (croisés avec event_history).
 * Aucune table dédiée. Le pays est détecté à la volée par mots-clés
 * (cf. utils/country.ts).
 *
 * Les fiches suivent la langue active. Une fiche jamais jouée ne dévoile ni
 * son titre, ni son texte, ni son année : seulement son époque et son thème
 * (elle peut encore tomber dans une partie). Les textes violents de Wikipédia
 * sont écartés sauf choix du joueur.
 *
 * Plusieurs milliers de fiches : elles sont lues et analysées UNE fois par
 * ouverture (`loadEncyclopedia`), puis les filtres s'appliquent en mémoire.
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
  /** clé de l'époque */
  era: string | null;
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
}

export interface EncyclopediaSummary {
  total: number;
  seen: number;
  byEra: Record<string, { total: number; seen: number }>;
  byCountry: Record<string, { total: number; seen: number }>;
}

const eraOf = (year: number): string | null =>
  ERAS.find((e) => year >= e.yearMin && year <= e.yearMax)?.key ?? null;

/** Pays d'une fiche, retenu tant que l'app est ouverte (l'analyse du texte est la partie lente). */
const countryCache = new Map<string, { title: string; country: string | null }>();
function countryOf(key: string, title: string, desc: string): string | null {
  const known = countryCache.get(key);
  if (known && known.title === title) return known.country;
  const country = extractCountry(`${title} ${desc}`);
  countryCache.set(key, { title, country });
  return country;
}

/** Toutes les fiches de la langue, triées par date, avec le résumé par époque et par pays. */
export async function loadEncyclopedia(
  lang: WikiLang = (getLanguagePref() as WikiLang),
): Promise<{ events: EncyclopediaEvent[]; summary: EncyclopediaSummary }> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    `SELECT u.*, h.min_ecart, h.plays FROM (
       SELECT 'local' AS src, CAST(id AS TEXT) AS id, title, desc, year, category, difficulty, source_url AS url FROM events
       UNION ALL
       SELECT 'wiki', id, title, desc, year, category, difficulty, source FROM wiki_events WHERE lang = ?${safeTextSql()}
     ) u
     LEFT JOIN (
       SELECT event_source, event_id,
              -- Meilleur écart : seulement les placements « à l'année » (pas Avant/Après ni Frise).
              MIN(CASE WHEN ${precisionOnlySql()} THEN ecart END) AS min_ecart,
              COUNT(*) AS plays
         FROM event_history GROUP BY event_source, event_id
     ) h ON h.event_source = u.src AND h.event_id = u.id
     ORDER BY u.year ASC, u.title ASC`,
    [lang],
  );

  const byEra: EncyclopediaSummary['byEra'] = {};
  for (const era of ERAS) byEra[era.key] = { total: 0, seen: 0 };
  const byCountry: EncyclopediaSummary['byCountry'] = {};
  const events: EncyclopediaEvent[] = [];
  let seen = 0;

  for (let i = 0; i < rows.length; i++) {
    // Rend la main à l'écran pendant l'analyse (première ouverture).
    if (i > 0 && i % 250 === 0) await new Promise((r) => setTimeout(r, 0));
    const r = rows[i];
    const key = `${r.src}:${r.id}`;
    const isSeen = (r.plays ?? 0) > 0;
    const era = eraOf(r.year);
    const country = countryOf(key, r.title ?? '', r.desc ?? '');
    events.push({
      key,
      source: r.src,
      id: String(r.id),
      title: r.title ?? '',
      desc: r.desc ?? '',
      year: r.year,
      category: r.category ?? 'politique',
      difficulty: r.difficulty ?? 3,
      source_url: r.url ?? '',
      country,
      era,
      seen: isSeen,
      bestEcart: r.min_ecart ?? null,
      timesPlayed: r.plays ?? 0,
    });
    if (isSeen) seen += 1;
    if (era) {
      byEra[era].total += 1;
      if (isSeen) byEra[era].seen += 1;
    }
    if (country) {
      const c = (byCountry[country] ??= { total: 0, seen: 0 });
      c.total += 1;
      if (isSeen) c.seen += 1;
    }
  }
  return { events, summary: { total: events.length, seen, byEra, byCountry } };
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’ʼ]/g, "'");

/**
 * Filtres de l'écran. Les fiches découvertes d'abord (dans l'ordre du temps),
 * puis celles à découvrir. La recherche ne porte que sur les premières.
 */
export function filterEncyclopedia(events: EncyclopediaEvent[], filters: EncyclopediaFilters): EncyclopediaEvent[] {
  const q = fold(filters.search?.trim() ?? '');
  const kept = events.filter((e) =>
    (!filters.eraKey || e.era === filters.eraKey)
    && (!filters.countryKey || e.country === filters.countryKey)
    && (!filters.seenOnly || e.seen)
    && (!q || (e.seen && (fold(e.title).includes(q) || fold(e.desc).includes(q) || String(e.year) === q))));
  return [...kept.filter((e) => e.seen), ...kept.filter((e) => !e.seen)];
}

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
            (SELECT COUNT(*) FROM wiki_events WHERE lang = ?${safeTextSql()}) AS wiki`,
    [lang],
  );
  const seenRow = await db.getFirstAsync<{ seen: number }>(
    `SELECT
       (SELECT COUNT(DISTINCT h.event_id) FROM event_history h
          JOIN events e ON h.event_source = 'local' AND h.event_id = CAST(e.id AS TEXT))
     + (SELECT COUNT(DISTINCT h.event_id) FROM event_history h
          JOIN wiki_events w ON h.event_source = 'wiki' AND h.event_id = w.id AND w.lang = ?${safeTextSql('w')})
       AS seen`,
    [lang],
  );
  return { seen: seenRow?.seen ?? 0, total: (totals?.local ?? 0) + (totals?.wiki ?? 0) };
}

/** Pays représentés, du plus fourni au moins fourni. */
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
