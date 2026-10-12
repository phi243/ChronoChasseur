/**
 * Sauvegarde en ligne de la progression (Firestore), pour les comptes reliés
 * (Google ou e-mail). Les joueurs « invités » (anonymes) restent 100 % locaux.
 *
 * Organisation Firestore :
 *   users/{uid}                 → manifeste { version, updatedAt, xp, parts[] }
 *   users/{uid}/data/{part}     → { rows: [...] } (tables découpées en morceaux)
 *
 * Fusion (jamais de perte) : la progression du téléphone et celle du compte
 * sont réunies, sans doublon :
 *   - sessions        : multi-ensemble (chaque partie distincte compte une fois)
 *   - event_history   : union par (source, id, date)
 *   - event_srs       : on garde l'état révisé le plus récemment
 *   - badges          : union, date de déblocage la plus ancienne
 *   - daily_played    : meilleur résultat par jour
 *   - campagne        : meilleures étoiles et meilleur score par étape
 *   - XP              : maximum des deux (l'XP est cumulative sur un même compte)
 *   - réglages        : la version modifiée le plus récemment l'emporte
 *                       (document `data/prefs_0`, envoyé à part : une ancienne
 *                       version des règles Firestore ne bloque pas le reste)
 */
import {
  doc, getDoc, getDocs, collection, writeBatch, serverTimestamp,
} from 'firebase/firestore';
import { getDatabase } from '../database/init';
import { getFirebase, getCurrentUser } from './firebaseClient';
import { getTotalExperience } from './levelService';
import { readSyncedPrefs, applySyncedPrefs, onSyncedSettingChanged } from './settingsService';

const FORMAT_VERSION = 1;
const ROWS_PER_PART = 1500;
const KEY_LAST_BACKUP = 'cloud_last_backup';
/** Empreinte des données au moment de la dernière sauvegarde réussie. */
const KEY_LAST_FINGERPRINT = 'cloud_last_fingerprint';
const PREFS_PART = 'prefs_0';
const PREFS_STAMP = '__updated_at';

interface CloudPrefs { updatedAt: string | null; values: [string, string][] }

type Row = (string | number | null)[];

interface LocalSnapshot {
  sessions: Row[];      // [mode, date, score, events_count, streak_max]
  history: Row[];       // [event_id, event_source, year, ecart, played_at, mode]
  srs: Row[];           // [event_key, event_source, event_id, ef, interval_days, repetitions, last_played_at, due_at]
  badges: Row[];        // [id, unlocked_at]
  daily: Row[];         // [date, score, events_count, completed]
  campaign: Row[];      // [stage_id, stars, best_score, completed_at]
  xp: number;
}

/** true si l'utilisateur courant a un compte relié (pas un simple invité). */
export function hasLinkedAccount(): boolean {
  const u = getCurrentUser();
  return !!u && !u.isAnonymous;
}

async function readSnapshot(): Promise<LocalSnapshot> {
  const db = await getDatabase();
  const rows = async (sql: string) => (await db.getAllAsync<any>(sql)).map((r) => Object.values(r) as Row);
  return {
    sessions: await rows('SELECT mode, date, score, events_count, streak_max FROM sessions ORDER BY id'),
    history: await rows('SELECT event_id, event_source, year, ecart, played_at, mode FROM event_history ORDER BY id'),
    srs: await rows('SELECT event_key, event_source, event_id, ef, interval_days, repetitions, last_played_at, due_at FROM event_srs'),
    badges: await rows('SELECT id, unlocked_at FROM badges'),
    daily: await rows('SELECT date, score, events_count, completed FROM daily_played'),
    campaign: await rows('SELECT stage_id, stars, best_score, completed_at FROM campaign_progress'),
    xp: await getTotalExperience(),
  };
}

/**
 * Empreinte légère des données sauvegardées (nombres de lignes, dernières
 * dates, XP) : si elle n'a pas changé depuis la dernière sauvegarde, la
 * sauvegarde automatique n'écrit rien (aucune écriture Firestore inutile).
 */
async function localFingerprint(): Promise<string> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<Record<string, string | number | null>>(
    `SELECT
       (SELECT COUNT(*) FROM sessions) AS s,
       (SELECT COUNT(*) FROM event_history) AS h,
       (SELECT COUNT(*) || '/' || IFNULL(MAX(last_played_at), '') FROM event_srs) AS r,
       (SELECT COUNT(*) FROM badges) AS b,
       (SELECT COUNT(*) || '/' || IFNULL(SUM(completed), 0) || '/' || IFNULL(SUM(score), 0) FROM daily_played) AS d,
       (SELECT COUNT(*) || '/' || IFNULL(SUM(stars), 0) || '/' || IFNULL(SUM(best_score), 0) FROM campaign_progress) AS c`,
  );
  const xp = await getTotalExperience();
  return [row?.s, row?.h, row?.r, row?.b, row?.d, row?.c, xp].join('|');
}

async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  );
}

async function getSetting(key: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return row?.value ?? null;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out.length ? out : [[]];
}

async function setLastBackup(iso: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [KEY_LAST_BACKUP, iso],
  );
}

/** Date ISO de la dernière sauvegarde réussie (ou null). */
export async function getLastBackup(): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [KEY_LAST_BACKUP]);
  return row?.value ?? null;
}

/** Envoie la progression locale sur le compte (remplace la sauvegarde précédente). */
export async function backupNow(): Promise<boolean> {
  const fb = getFirebase();
  const user = getCurrentUser();
  if (!fb || !user || user.isAnonymous) return false;

  const fingerprint = await localFingerprint();
  const snap = await readSnapshot();
  const parts: { name: string; rows: Row[] }[] = [];
  (['sessions', 'history', 'srs', 'badges', 'daily', 'campaign'] as const).forEach((table) => {
    chunk(snap[table], ROWS_PER_PART).forEach((rows, i) => {
      // Firestore n'accepte pas les tableaux imbriqués : chaque ligne est encodée en JSON.
      parts.push({ name: `${table}_${i}`, rows });
    });
  });

  const userRef = doc(fb.db, 'users', user.uid);
  const previous = await getDoc(userRef);
  const oldParts: string[] = (previous.exists() ? previous.data().parts : []) ?? [];

  // Lots de 400 écritures max (limite Firestore : 500).
  const ops: ((b: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const p of parts) {
    ops.push((b) => b.set(doc(fb.db, 'users', user.uid, 'data', p.name), { rows: p.rows.map((r) => JSON.stringify(r)) }));
  }
  for (const name of oldParts) {
    if (!parts.some((p) => p.name === name)) {
      ops.push((b) => b.delete(doc(fb.db, 'users', user.uid, 'data', name)));
    }
  }
  ops.push((b) => b.set(userRef, {
    version: FORMAT_VERSION,
    updatedAt: serverTimestamp(),
    xp: snap.xp,
    parts: parts.map((p) => p.name),
  }));
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(fb.db);
    ops.slice(i, i + 400).forEach((op) => op(batch));
    await batch.commit();
  }
  await setLastBackup(new Date().toISOString());
  await setSetting(KEY_LAST_FINGERPRINT, fingerprint);

  // Réglages : écriture séparée, un refus (anciennes règles) n'annule pas la sauvegarde.
  try {
    const prefs = await readSyncedPrefs();
    if (prefs.updatedAt) {
      const rows = [JSON.stringify([PREFS_STAMP, prefs.updatedAt]), ...prefs.values.map((r) => JSON.stringify(r))];
      const batch = writeBatch(fb.db);
      batch.set(doc(fb.db, 'users', user.uid, 'data', PREFS_PART), { rows });
      await batch.commit();
    }
  } catch (e) {
    console.warn('[cloudSync] prefs backup skipped', (e as any)?.code ?? 'erreur');
  }
  return true;
}

async function readCloud(): Promise<(LocalSnapshot & { prefs: CloudPrefs }) | null> {
  const fb = getFirebase();
  const user = getCurrentUser();
  if (!fb || !user || user.isAnonymous) return null;
  const manifest = await getDoc(doc(fb.db, 'users', user.uid));
  if (!manifest.exists()) return null;
  const out: LocalSnapshot & { prefs: CloudPrefs } = {
    sessions: [], history: [], srs: [], badges: [], daily: [], campaign: [], xp: Number(manifest.data().xp) || 0,
    prefs: { updatedAt: null, values: [] },
  };
  const docs = await getDocs(collection(fb.db, 'users', user.uid, 'data'));
  docs.forEach((d) => {
    if (d.id === PREFS_PART) {
      for (const r of (d.data().rows ?? []) as string[]) {
        try {
          const [k, v] = JSON.parse(r);
          if (k === PREFS_STAMP) out.prefs.updatedAt = String(v);
          else if (typeof k === 'string' && v !== null && v !== undefined) out.prefs.values.push([k, String(v)]);
        } catch {}
      }
      return;
    }
    const table = d.id.split('_')[0] as keyof Omit<LocalSnapshot, 'xp'>;
    if (!(table in out) || table === ('xp' as any)) return;
    const rows: string[] = d.data().rows ?? [];
    for (const r of rows) {
      try { (out[table] as Row[]).push(JSON.parse(r)); } catch {}
    }
  });
  return out;
}

/** Fusionne la sauvegarde du compte dans la base locale (sans rien effacer). */
async function mergeIntoLocal(cloud: LocalSnapshot): Promise<void> {
  const db = await getDatabase();
  const local = await readSnapshot();

  await db.withTransactionAsync(async () => {
    // Sessions : on ajoute les parties présentes plus souvent dans le compte qu'en local.
    const count = (rows: Row[]) => {
      const m = new Map<string, number>();
      for (const r of rows) { const k = JSON.stringify(r); m.set(k, (m.get(k) ?? 0) + 1); }
      return m;
    };
    const localSessions = count(local.sessions);
    for (const [k, n] of count(cloud.sessions)) {
      const missing = n - (localSessions.get(k) ?? 0);
      const r = JSON.parse(k) as Row;
      for (let i = 0; i < missing; i++) {
        await db.runAsync(
          'INSERT INTO sessions (mode, date, score, events_count, streak_max) VALUES (?, ?, ?, ?, ?)', r,
        );
      }
    }

    // Historique : union.
    const histKeys = new Set(local.history.map((r) => `${r[1]}|${r[0]}|${r[4]}`));
    for (const r of cloud.history) {
      if (histKeys.has(`${r[1]}|${r[0]}|${r[4]}`)) continue;
      await db.runAsync(
        'INSERT INTO event_history (event_id, event_source, year, ecart, played_at, mode) VALUES (?, ?, ?, ?, ?, ?)',
        [r[0], r[1], r[2], r[3], r[4], r[5] ?? null],
      );
    }

    // Révisions : l'état le plus récent l'emporte.
    const srsLocal = new Map(local.srs.map((r) => [String(r[0]), r]));
    for (const r of cloud.srs) {
      const mine = srsLocal.get(String(r[0]));
      if (mine && String(mine[6] ?? '') >= String(r[6] ?? '')) continue;
      await db.runAsync(
        `INSERT INTO event_srs (event_key, event_source, event_id, ef, interval_days, repetitions, last_played_at, due_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(event_key) DO UPDATE SET
           ef = excluded.ef, interval_days = excluded.interval_days, repetitions = excluded.repetitions,
           last_played_at = excluded.last_played_at, due_at = excluded.due_at`, r,
      );
    }

    // Badges : union, date la plus ancienne.
    for (const r of cloud.badges) {
      await db.runAsync(
        `INSERT INTO badges (id, unlocked_at) VALUES (?, ?)
         ON CONFLICT(id) DO UPDATE SET unlocked_at = MIN(unlocked_at, excluded.unlocked_at)`, r,
      );
    }

    // Défis du jour : meilleur résultat par date.
    for (const r of cloud.daily) {
      await db.runAsync(
        `INSERT INTO daily_played (date, score, events_count, completed) VALUES (?, ?, ?, ?)
         ON CONFLICT(date) DO UPDATE SET
           score = MAX(score, excluded.score),
           events_count = MAX(events_count, excluded.events_count),
           completed = MAX(completed, excluded.completed)`, r,
      );
    }

    // Campagne : meilleures étoiles, meilleur score, première date de réussite.
    for (const r of cloud.campaign) {
      await db.runAsync(
        `INSERT INTO campaign_progress (stage_id, stars, best_score, completed_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(stage_id) DO UPDATE SET
           stars = MAX(stars, excluded.stars),
           best_score = MAX(best_score, excluded.best_score),
           completed_at = COALESCE(MIN(completed_at, excluded.completed_at), completed_at, excluded.completed_at)`,
        [r[0], r[1] ?? 0, r[2] ?? 0, r[3] ?? null],
      );
    }

    // XP : maximum.
    if (cloud.xp > local.xp) {
      await db.runAsync(
        'INSERT OR REPLACE INTO user_stats (key, value) VALUES (?, ?)', ['total_xp', String(cloud.xp)],
      );
    }
  });
}

let syncing: Promise<boolean> | null = null;

/**
 * Synchronisation complète : récupère la sauvegarde du compte, la fusionne
 * avec ce téléphone, puis renvoie le résultat. Sans effet pour un invité.
 */
export function syncNow(): Promise<boolean> {
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      if (!hasLinkedAccount()) return false;
      const cloud = await readCloud();
      if (cloud) {
        await mergeIntoLocal(cloud);
        // Réglages : ceux du compte s'appliquent s'ils sont plus récents que ceux du téléphone.
        const local = await readSyncedPrefs();
        if (cloud.prefs.updatedAt && (!local.updatedAt || cloud.prefs.updatedAt > local.updatedAt)) {
          await applySyncedPrefs(cloud.prefs.values, cloud.prefs.updatedAt);
        }
      }
      return await backupNow();
    } catch (e) {
      // Code seul : le message peut contenir le chemin users/<identifiant>.
      console.warn('[cloudSync] sync failed', (e as any)?.code ?? 'erreur');
      return false;
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

let backupTimer: ReturnType<typeof setTimeout> | null = null;
/** La sauvegarde en attente doit partir même sans changement de données (réglage modifié). */
let pendingForce = false;
let backingUp: Promise<boolean> | null = null;

/** Sauvegarde seulement si la progression a changé depuis la dernière fois. */
async function backupIfChanged(force: boolean): Promise<boolean> {
  if (!hasLinkedAccount()) return false;
  if (backingUp) return backingUp;
  backingUp = (async () => {
    try {
      if (!force && (await localFingerprint()) === (await getSetting(KEY_LAST_FINGERPRINT))) return true;
      return await backupNow();
    } catch (e) {
      console.warn('[cloudSync] auto backup failed', (e as any)?.code ?? 'erreur');
      return false;
    } finally {
      backingUp = null;
    }
  })();
  return backingUp;
}

// Un réglage modifié est sauvegardé lui aussi (regroupé avec les autres écritures).
onSyncedSettingChanged(() => scheduleCloudBackup(8000, true));

/**
 * Sauvegarde automatique différée et regroupée : après une partie, en
 * quittant un écran (partie finie ou non), etc. Rien n'est écrit si les
 * données n'ont pas changé, sauf `force` (réglage modifié).
 */
export function scheduleCloudBackup(delayMs = 4000, force = false): void {
  if (!hasLinkedAccount()) return;
  pendingForce = pendingForce || force;
  if (backupTimer) clearTimeout(backupTimer);
  backupTimer = setTimeout(() => {
    backupTimer = null;
    const f = pendingForce;
    pendingForce = false;
    backupIfChanged(f).catch(() => {});
  }, delayMs);
}

/** Sauvegarde immédiate de ce qui est en attente (appli mise en arrière-plan ou fermée). */
export function flushCloudBackup(): void {
  if (!hasLinkedAccount()) return;
  if (backupTimer) clearTimeout(backupTimer);
  backupTimer = null;
  const f = pendingForce;
  pendingForce = false;
  backupIfChanged(f).catch(() => {});
}

/** Supprime toutes les données du compte en ligne (avant suppression du compte). */
export async function deleteCloudData(): Promise<void> {
  const fb = getFirebase();
  const user = getCurrentUser();
  if (!fb || !user) return;
  const docs = await getDocs(collection(fb.db, 'users', user.uid, 'data'));
  const batch = writeBatch(fb.db);
  docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(fb.db, 'users', user.uid));
  await batch.commit();
}
