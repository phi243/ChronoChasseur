// src/database/seed.ts
import { getDatabase } from './init';
import eventsData from '../data/events.json';

/**
 * Importe les événements de référence (`src/data/events.json`).
 *
 * Exécuté à chaque démarrage, dans une seule transaction (rapide) :
 *   - les nouveaux événements ajoutés au JSON dans une mise à jour de l'app
 *     sont insérés ;
 *   - les événements existants sont mis à jour (corrections de texte, de date…)
 *     sans toucher aux colonnes de suivi (times_played, avg_error).
 */
export async function seedDatabase(): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    for (const event of eventsData) {
      await db.runAsync(
        `INSERT INTO events (id, title, desc, year, category, difficulty, source_url)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           desc = excluded.desc,
           year = excluded.year,
           category = excluded.category,
           difficulty = excluded.difficulty,
           source_url = excluded.source_url`,
        [
          event.id,
          event.title,
          event.desc,
          event.year,
          event.category,
          event.difficulty,
          event.source,
        ],
      );
    }
  });
}
