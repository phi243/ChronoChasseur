// src/database/seed.ts
import { getDatabase } from './init';
import eventsData from '../data/events.json';

export async function seedDatabase() {
  const db = await getDatabase();

  // Vérifier si la table contient déjà des données
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM events');
  if (row && row.count > 0) {
    console.log('Base déjà peuplée, seed ignoré.');
    return;
  }

  console.log('Insertion des événements dans la base...');
  for (const event of eventsData) {
    await db.runAsync(
      `INSERT INTO events (id, title, desc, year, category, difficulty, source_url)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        event.id,
        event.title,
        event.desc,
        event.year,
        event.category,
        event.difficulty,
        event.source
      ]
    );
  }
  console.log(`${eventsData.length} événements insérés avec succès.`);
}