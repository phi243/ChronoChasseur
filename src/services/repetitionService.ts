import { getDatabase } from '../database/init';
import { showsSensitiveImages } from './settingsService';

/** Fiches violentes hors révision, sauf si le joueur a choisi de les voir. */
function safeDueSql(): string {
  return showsSensitiveImages()
    ? ''
    : " AND NOT EXISTS (SELECT 1 FROM wiki_events w WHERE event_source = 'wiki' AND w.id = event_id AND w.sensitive = 1)";
}

/**
 * Implémentation simplifiée de l'algorithme SM-2 (SuperMemo 2) de répétition espacée.
 * On stocke pour chaque événement joué :
 *   - ef             : facteur de facilité (2.5 par défaut, plage [1.3, 2.5+])
 *   - interval_days  : nombre de jours avant la prochaine révision
 *   - repetitions    : nombre de bonnes réponses consécutives
 *   - last_played_at : timestamp ISO de la dernière partie sur cet événement
 *   - due_at         : date ISO à laquelle cet événement redevient à réviser
 *
 * La "qualité" q de la réponse est déduite de l'écart en années, rapporté à
 * l'époque comme pour les points (`effectiveEcart` : 100 ans d'écart dans
 * l'Antiquité valent 25 ans au XXe siècle) :
 *   q=5 (parfait)     si ecart <= 5
 *   q=4 (bon)         si ecart <= 15
 *   q=3 (passable)    si ecart <= 40
 *   q=2 (faible)      si ecart <= 100
 *   q=1 (très faible) sinon
 *
 * Si q < 3 : on remet repetitions = 0 et l'événement repasse en révision dès le lendemain.
 * Si q >= 3 : l'intervalle s'allonge progressivement (1j → 6j → ef×6j → ef² × 6j …).
 */

export interface SrsState {
  eventKey: string;
  eventSource: 'local' | 'wiki';
  eventId: string;
  ef: number;
  intervalDays: number;
  repetitions: number;
  lastPlayedAt: string | null;
  dueAt: string | null;
}

export function makeKey(eventSource: 'local' | 'wiki', eventId: string): string {
  return `${eventSource}:${eventId}`;
}

export function ecartToQuality(ecart: number): number {
  if (ecart <= 5)   return 5;
  if (ecart <= 15)  return 4;
  if (ecart <= 40)  return 3;
  if (ecart <= 100) return 2;
  return 1;
}

function addDays(baseISO: string, days: number): string {
  const t = new Date(baseISO);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString();
}

/**
 * Met à jour l'état SRS d'un événement après une partie. `ecart` : écart
 * « au barème » (cf. `effectiveEcart`), pas l'écart brut.
 * Renvoie le nouvel état pour qu'il puisse être affiché si besoin.
 */
export async function updateSrsAfterPlay(
  eventSource: 'local' | 'wiki',
  eventId: string,
  ecart: number
): Promise<SrsState> {
  const db = await getDatabase();
  const key = makeKey(eventSource, eventId);
  const q = ecartToQuality(ecart);

  const existing = await db.getFirstAsync<{
    ef: number; interval_days: number; repetitions: number;
  }>(
    `SELECT ef, interval_days, repetitions FROM event_srs WHERE event_key = ?`,
    [key]
  );

  let ef = existing?.ef ?? 2.5;
  let intervalDays = existing?.interval_days ?? 0;
  let repetitions = existing?.repetitions ?? 0;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 6;
    else intervalDays = Math.round(intervalDays * ef);
    repetitions += 1;
  }

  // Mise à jour du facteur EF (formule SM-2 originale, plancher à 1.3)
  const efDelta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
  ef = Math.max(1.3, ef + efDelta);

  const nowISO = new Date().toISOString();
  const dueISO = addDays(nowISO, intervalDays);

  await db.runAsync(
    `INSERT INTO event_srs
       (event_key, event_source, event_id, ef, interval_days, repetitions, last_played_at, due_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(event_key) DO UPDATE SET
       ef = excluded.ef,
       interval_days = excluded.interval_days,
       repetitions = excluded.repetitions,
       last_played_at = excluded.last_played_at,
       due_at = excluded.due_at`,
    [key, eventSource, eventId, ef, intervalDays, repetitions, nowISO, dueISO]
  );

  return {
    eventKey: key,
    eventSource,
    eventId,
    ef,
    intervalDays,
    repetitions,
    lastPlayedAt: nowISO,
    dueAt: dueISO,
  };
}

/**
 * Renvoie la liste des événements à réviser (due_at <= maintenant), triés du plus
 * en retard au moins en retard. Limité à `limit` entrées.
 */
export async function getDueEvents(limit: number = 50): Promise<{
  eventSource: 'local' | 'wiki';
  eventId: string;
  dueAt: string;
}[]> {
  const db = await getDatabase();
  const nowISO = new Date().toISOString();
  const rows = await db.getAllAsync<{
    event_source: string; event_id: string; due_at: string;
  }>(
    `SELECT event_source, event_id, due_at FROM event_srs
     WHERE due_at IS NOT NULL AND due_at <= ?${safeDueSql()}
     ORDER BY due_at ASC
     LIMIT ?`,
    [nowISO, limit]
  );
  return rows.map(r => ({
    eventSource: r.event_source as 'local' | 'wiki',
    eventId: r.event_id,
    dueAt: r.due_at,
  }));
}

export async function getSrsState(
  eventSource: 'local' | 'wiki', eventId: string
): Promise<SrsState | null> {
  const db = await getDatabase();
  const key = makeKey(eventSource, eventId);
  const row = await db.getFirstAsync<{
    event_source: string; event_id: string; ef: number; interval_days: number;
    repetitions: number; last_played_at: string | null; due_at: string | null;
  }>(`SELECT * FROM event_srs WHERE event_key = ?`, [key]);
  if (!row) return null;
  return {
    eventKey: key,
    eventSource: row.event_source as 'local' | 'wiki',
    eventId: row.event_id,
    ef: row.ef,
    intervalDays: row.interval_days,
    repetitions: row.repetitions,
    lastPlayedAt: row.last_played_at,
    dueAt: row.due_at,
  };
}

/**
 * Retourne le nombre d'événements actuellement à réviser (utile pour afficher
 * un badge sur le bouton Révision dans HomeScreen, par exemple).
 */
export async function countDueEvents(): Promise<number> {
  const db = await getDatabase();
  const nowISO = new Date().toISOString();
  const row = await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) as c FROM event_srs WHERE due_at IS NOT NULL AND due_at <= ?${safeDueSql()}`,
    [nowISO]
  );
  return row?.c ?? 0;
}
