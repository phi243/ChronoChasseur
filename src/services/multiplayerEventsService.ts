/**
 * src/services/multiplayerEventsService.ts — L15+
 *
 * Pioche dynamique des événements multijoueur selon le mode et les filtres choisis.
 */

import { getDatabase } from '../database/init';
import { } from './wikiEventsService';
import { extractCountry } from '../utils/country';
import type { WikiLang } from './wikiEventsService';
import { buildDuoPairs } from '../utils/pairs';
import { filterSpan } from '../utils/scoring';
import { drawImagesForPlay, prepareQuizzes } from './imageService';

/** Manches d'« Avant ou après ? » en ligne (chaque joueur reçoit sa paire). */
const ONLINE_PAIR_ROUNDS = 8;
/** Cartes posées sur la frise commune en ligne (6 chacun). */
const ONLINE_FRISE_CARDS = 12;
/** Manches du duel classique en ligne : les deux joueurs placent la même carte. */
const ONLINE_CLASSIC_ROUNDS = 5;
/** Course en ligne : cartes communes, jouées en même temps (cf. RACE_CARDS). */
const ONLINE_RACE_CARDS = 15;

export interface MultiplayerEvent {
  id:       string;
  title:    string;
  desc:     string;
  year:     number;
  category: string;
  source:   string;
  /** Galerie : image (en ligne, chargée par les deux joueurs) et ses crédits. */
  image?:   { url: string; artist: string; license: string; licenseUrl: string; pageUrl: string };
  /** « Que montre l'image ? » : propositions (sujet + année pour masquer les dates). */
  choices?: { s: string; y: number }[];
  answer?:  number;
  eraChoices?: string[];
}

/** Images d'une partie en ligne de la Galerie (5 chacun). */
const ONLINE_IMAGE_ROUNDS = 10;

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
  // Galerie : images de la réserve de l'hôte (adresses en ligne, pour les deux joueurs).
  if (gameMode === 'img_epoque' || gameMode === 'img_quiz') {
    const cards = await drawImagesForPlay(lang, ONLINE_IMAGE_ROUNDS, true);
    const even = cards.slice(0, cards.length - (cards.length % 2));
    if (even.length < 4) throw new Error('no-events');
    const out: MultiplayerEvent[] = [];
    const quizzes = gameMode === 'img_quiz' ? await prepareQuizzes(even, lang) : [];
    for (const [k, c] of even.entries()) {
      // Aucune valeur `undefined` : Firestore les refuse.
      const ev: MultiplayerEvent = {
        id: `img:${c.id}`,
        title: c.subject,
        desc: c.text.slice(0, MAX_DESC_CHARS),
        year: c.year,
        category: c.category || 'autre',
        source: c.pageUrl,
        image: { url: c.remoteUrl, artist: c.artist, license: c.license, licenseUrl: c.licenseUrl, pageUrl: c.pageUrl },
      };
      if (gameMode === 'img_quiz') {
        const q = quizzes[k];
        ev.choices = q.choices.map((x) => ({ s: x.subject, y: x.year }));
        ev.answer = q.answer;
        ev.eraChoices = q.eraChoices;
      }
      out.push(ev);
    }
    return out;
  }

  const db = await getDatabase();

  // Initialisation des requêtes de base
  let wikiQuery = `SELECT id, title, desc, year, category, source, NULL as source_url
                   FROM wiki_events
                  WHERE lang = ?
                    AND sensitive = 0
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

  // Filtres « À la carte » : valables pour tous les jeux (classique, Expert,
  // Avant ou après, Frise). Les anciens salons « thematique » / « siecle » /
  // « pays » passent par ici aussi.
  if (gameFilters?.category) {
    wikiQuery += ` AND category = ?`;
    localQuery += ` AND category = ?`;
    wikiArgs.push(gameFilters.category);
    localArgs.push(gameFilters.category);
  }
  if (gameFilters?.yearMin !== undefined) {
    wikiQuery += ` AND year >= ?`;
    localQuery += ` AND year >= ?`;
    wikiArgs.push(gameFilters.yearMin);
    localArgs.push(gameFilters.yearMin);
  }
  if (gameFilters?.yearMax !== undefined) {
    wikiQuery += ` AND year <= ?`;
    localQuery += ` AND year <= ?`;
    wikiArgs.push(gameFilters.yearMax);
    localArgs.push(gameFilters.yearMax);
  }

  const wikiRows = await db.getAllAsync<DbRow>(wikiQuery, wikiArgs);
  const localRows = await db.getAllAsync<DbRow>(localQuery, localArgs);

  type Tagged = { row: DbRow; src: 'wiki' | 'local' };
  let merged: Tagged[] = [
    ...wikiRows.map((r) => ({ row: r, src: 'wiki'  as const })),
    ...localRows.map((r) => ({ row: r, src: 'local' as const })),
  ];

  // Filtrage géographique (le pays se déduit du texte)
  if (gameFilters?.countryKey) {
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

  const toEvent = ({ row, src }: Tagged): MultiplayerEvent => {
    const rawTitle = (row.title ?? '').trim();
    const rawDesc  = (row.desc  ?? '').trim();
    // Texte intact : la carte masque elle-même les indices de date à l'affichage.
    let desc  = rawDesc;
    if (desc.length > MAX_DESC_CHARS) {
      desc = desc.slice(0, MAX_DESC_CHARS - 1).trimEnd() + '…';
    }
    const source = (src === 'wiki' ? (row.source ?? '') : (row.source_url ?? '')) || '';
    return {
      id:       `${src}:${row.id}`,
      title:    rawTitle,
      desc,
      year:     row.year,
      category: row.category ?? 'autre',
      source,
    };
  };

  // Avant ou après : paires de difficulté égale pour les deux joueurs, aplaties
  // dans l'ordre des tours (hôte manche 1, invité manche 1, hôte manche 2…).
  if (gameMode === 'avantapres') {
    const pool = merged.slice(0, 260).map(toEvent);
    const pairs = buildDuoPairs(pool, ONLINE_PAIR_ROUNDS, filterSpan(gameFilters));
    return pairs.flatMap((p) => p);
  }

  // Frise commune : carte de départ à l'année médiane, puis des années toutes différentes.
  if (gameMode === 'frise') {
    const pool = merged.slice(0, 80).map(toEvent);
    const sample = pool.slice(0, 20);
    const years = sample.map((e) => e.year).sort((a, b) => a - b);
    const median = years[Math.floor(years.length / 2)];
    const anchor = sample.reduce((best, e) => (Math.abs(e.year - median) < Math.abs(best.year - median) ? e : best), sample[0]);
    const usedYears = new Set([anchor.year]);
    const cards: MultiplayerEvent[] = [];
    for (const e of pool) {
      if (cards.length >= ONLINE_FRISE_CARDS) break;
      if (e === anchor || usedYears.has(e.year)) continue;
      usedYears.add(e.year);
      cards.push(e);
    }
    return [anchor, ...cards];
  }

  // Course : les mêmes cartes pour les deux, jouées en même temps.
  if (gameMode === 'course') {
    return merged.slice(0, ONLINE_RACE_CARDS).map(toEvent);
  }

  // Duel classique / Expert : chaque manche, les deux joueurs placent LA MÊME
  // carte (comme le duel sur un téléphone). La carte est répétée dans la
  // pioche (un tour par joueur) : events[t] reste la carte du tour t.
  const rounds = Math.min(ONLINE_CLASSIC_ROUNDS, merged.length);
  return merged.slice(0, rounds).map(toEvent).flatMap((e) => [e, e]);
}