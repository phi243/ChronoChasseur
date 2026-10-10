/**
 * src/services/multiplayerEventsService.ts — L15+
 *
 * Pioche dynamique des événements multijoueur selon le mode et les filtres choisis.
 */

import { getDatabase } from '../database/init';
import { stripDates, enrichTitle } from './wikiEventsService';
import { extractCountry } from '../utils/country';
import type { WikiLang } from './wikiEventsService';

export interface MultiplayerEvent {
  id:       string;
  title:    string;
  desc:     string;
  year:     number;
  category: string;
  source:   string;
}

const MAX_DESC_CHARS = 600;

interface DbRow {
  id:         string | number;
  title:      string | null;
  desc:       string | null;
  year:       number;
  category:   string | null;
  source:     string | null;
  source_url: string | null;
}

export async function pickMultiplayerEvents(
  lang: WikiLang,
  gameMode: string,
  gameFilters: any
): Promise<MultiplayerEvent[]> {
  const db = await getDatabase();

  // Initialisation des requêtes de base
  let wikiQuery = `SELECT id, title, desc, year, category, source, NULL as source_url
                   FROM wiki_events
                  WHERE lang = ?
                    AND year IS NOT NULL
                    AND title IS NOT NULL AND length(trim(title)) > 0
                    AND desc  IS NOT NULL AND length(trim(desc))  > 0`;

  let localQuery = `SELECT id, title, desc, year, category, NULL as source, source_url
                    FROM events
                   WHERE year IS NOT NULL
                     AND title IS NOT NULL AND length(trim(title)) > 0
                     AND desc  IS NOT NULL AND length(trim(desc))  > 0`;

  const wikiArgs: any[] = [lang];
  const localArgs: any[] = [];

  // Application des filtres selon le mode de jeu
  if (gameMode === 'thematique' && gameFilters?.category) {
    wikiQuery += ` AND category = ?`;
    localQuery += ` AND category = ?`;
    wikiArgs.push(gameFilters.category);
    localArgs.push(gameFilters.category);
  } else if (gameMode === 'siecle' && gameFilters?.yearMin !== undefined && gameFilters?.yearMax !== undefined) {
    wikiQuery += ` AND year >= ? AND year <= ?`;
    localQuery += ` AND year >= ? AND year <= ?`;
    wikiArgs.push(gameFilters.yearMin, gameFilters.yearMax);
    localArgs.push(gameFilters.yearMin, gameFilters.yearMax);
  } else if (gameMode === 'expert') {
    // Mode Expert : Uniquement des événements anciens ou complexes (avant l'an 1500)
    wikiQuery += ` AND year < 1500`;
    localQuery += ` AND year < 1500`;
  }

  const wikiRows = await db.getAllAsync<DbRow>(wikiQuery, wikiArgs);
  const localRows = await db.getAllAsync<DbRow>(localQuery, localArgs);

  type Tagged = { row: DbRow; src: 'wiki' | 'local' };
  let merged: Tagged[] = [
    ...wikiRows.map((r) => ({ row: r, src: 'wiki'  as const })),
    ...localRows.map((r) => ({ row: r, src: 'local' as const })),
  ];

  // Filtrage géographique pour le mode Pays
  if (gameMode === 'pays' && gameFilters?.countryKey) {
    merged = merged.filter((item) => {
      const textToSearch = `${item.row.title ?? ''} ${item.row.desc ?? ''}`;
      return extractCountry(textToSearch) === gameFilters.countryKey;
    });
  }

  if (merged.length === 0) {
    throw new Error('no-events');
  }

  // Mélange Fisher-Yates
  for (let i = merged.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [merged[i], merged[j]] = [merged[j], merged[i]];
  }

  // Détermination de la taille du deck (7 cartes pour le Défi Quotidien, maximum 10 sinon)
  const targetSize = gameMode === 'quotidien' ? 7 : 10;
  const deckSize = Math.min(targetSize, merged.length);
  const picked = merged.slice(0, deckSize);

  return picked.map<MultiplayerEvent>(({ row, src }) => {
    const rawTitle = (row.title ?? '').trim();
    const rawDesc  = (row.desc  ?? '').trim();
    const stripped = stripDates(rawTitle, rawDesc, row.year);
    const title = enrichTitle(stripped.title, stripped.desc);
    let desc  = stripped.desc;
    if (desc.length > MAX_DESC_CHARS) {
      desc = desc.slice(0, MAX_DESC_CHARS - 1).trimEnd() + '…';
    }
    const source = (src === 'wiki' ? (row.source ?? '') : (row.source_url ?? '')) || '';
    return {
      id:       `${src}:${row.id}`,
      title:    title || rawTitle || `Événement ${row.year}`,
      desc,
      year:     row.year,
      category: row.category ?? 'autre',
      source,
    };
  });
}