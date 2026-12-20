import type { SQLiteDatabase } from 'expo-sqlite';
import { getDatabase } from './init';

/**
 * File d'attente des transactions SQLite.
 *
 * Toute l'app partage une seule connexion, et SQLite refuse une transaction à
 * l'intérieur d'une autre (« cannot start a transaction within a
 * transaction »). Un téléchargement en arrière-plan qui écrivait au moment où
 * l'app se relançait suffisait à bloquer le démarrage. Les transactions
 * passent donc toutes par ici, l'une après l'autre, dans l'ordre d'arrivée.
 *
 * À n'utiliser que pour les écritures : `task` ne doit pas attendre le réseau,
 * ni appeler `runInTransaction` (elle s'attendrait elle-même).
 */
let tail: Promise<unknown> = Promise.resolve();

export function runInTransaction<T>(task: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  const run = tail.then(() => execute(task));
  tail = run.catch(() => {});
  return run;
}

async function execute<T>(task: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  const db = await getDatabase();
  let result!: T;
  const attempt = () => db.withTransactionAsync(async () => { result = await task(db); });
  try {
    await attempt();
  } catch (err: any) {
    // Transaction restée ouverte (app fermée en pleine écriture) : l'échec l'a
    // annulée, on recommence une fois.
    if (!/within a transaction/i.test(String(err?.message ?? err))) throw err;
    await attempt();
  }
  return result;
}
