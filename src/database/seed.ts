// src/database/seed.ts
import { getDatabase } from './init';
import { runInTransaction } from './transaction';
import eventsData from '../data/events.json';
import eventsI18n from '../data/eventsI18n.json';
import type { LangCode } from '../services/settingsService';

/**
 * Événements de référence livrés avec l'app (`src/data/events.json`), dans la
 * langue du joueur (`src/data/eventsI18n.json` : { langue: { id: [titre,
 * texte, article Wikipédia] } }).
 *
 * La table `events` contient toujours UNE langue : celle de l'interface. Elle
 * est réécrite au changement de langue ou quand une mise à jour de l'app
 * modifie les textes, sinon l'appel ne fait rien (démarrage plus rapide). Les
 * identifiants ne changent pas : l'historique et la révision restent valables.
 */

type Translation = [title: string, desc: string, article?: string];
const TRANSLATIONS = eventsI18n as unknown as Partial<Record<LangCode, Record<string, Translation>>>;

/**
 * Fiches retirées car en double (même événement, deux numéros) → fiche gardée.
 * Les parties déjà jouées sont rattachées à la fiche gardée.
 */
const REPLACED_IDS: Record<string, string> = {
  51: '2', 57: '3', 160: '4', 99: '6', 146: '7', 58: '8', 190: '9', 165: '12', 125: '16', 71: '18',
  164: '24', 169: '27', 144: '35', 66: '36', 124: '38', 78: '44', 69: '45', 46: '68', 87: '48', 77: '50',
  17: '140', 156: '41', 147: '15',
};

/** Numéro actuel d'un événement intégré (les sauvegardes peuvent citer un ancien doublon). */
export function currentLocalId(id: string): string {
  return REPLACED_IDS[id] ?? id;
}

const STATE_KEY = 'seed_state';

/** Empreinte des textes intégrés : change dès qu'un titre, un texte ou une date est corrigé. */
function dataFingerprint(lang: LangCode): string {
  let h = 2166136261;
  const add = (s: string) => {
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  };
  for (const e of eventsData) add(`${e.id}|${e.year}|${e.category}|${e.title}|${e.desc}`);
  const tr = TRANSLATIONS[lang];
  if (tr) for (const id of Object.keys(tr)) add(`${id}|${tr[id][0]}|${tr[id][1]}`);
  return `${lang}:${(h >>> 0).toString(36)}`;
}

export async function seedDatabase(lang: LangCode): Promise<void> {
  const state = dataFingerprint(lang);
  const db = await getDatabase();
  const done = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [STATE_KEY]);
  if (done?.value === state) return;

  const tr = TRANSLATIONS[lang];
  await runInTransaction(async (tx) => {
    for (const event of eventsData) {
      const [title, desc, article] = tr?.[String(event.id)] ?? [event.title, event.desc];
      const source = article
        ? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(article.replace(/ /g, '_'))}`
        : event.source;
      await tx.runAsync(
        `INSERT INTO events (id, title, desc, year, category, difficulty, source_url)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           desc = excluded.desc,
           year = excluded.year,
           category = excluded.category,
           difficulty = excluded.difficulty,
           source_url = excluded.source_url`,
        [event.id, title, desc, event.year, event.category, event.difficulty, source],
      );
    }
    for (const [oldId, newId] of Object.entries(REPLACED_IDS)) {
      await tx.runAsync('DELETE FROM events WHERE id = ?', [Number(oldId)]);
      await tx.runAsync("UPDATE event_history SET event_id = ? WHERE event_source = 'local' AND event_id = ?", [newId, oldId]);
      await tx.runAsync('DELETE FROM event_srs WHERE event_key = ?', [`local:${oldId}`]);
    }
    await tx.runAsync(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [STATE_KEY, state],
    );
  });
}
