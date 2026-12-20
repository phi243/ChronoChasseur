import { getDatabase } from '../database/init';
import { detectDeviceLanguage } from '../i18n';

/**
 * Préférences utilisateur (cache + persistance SQLite).
 *
 * L7 → L11 :
 *   - `language`            : 'fr' | 'en' | 'es' | 'zh' | 'tr'
 *   - `animationsReduced`   : bool — true = animations réduites (accessibilité).
 *   - `lastCountryFilter`   : pays choisi en dernier dans le mode « Pays ciblé ».
 *
 * Décor de l'accueil : `homeDecor`, une époque fixe ou « une par jour ».
 *
 * L13 ajoute :
 *   - `multiplayerPseudo`   : string — pseudonyme affiché aux autres joueurs
 *     dans les salons multijoueur en ligne. Vide tant que l'utilisateur ne l'a
 *     pas défini (l'écran multijoueur l'oblige à le saisir au premier lancement).
 */

export type ThemeMode      = 'system' | 'light' | 'dark';
/** Décor de l'accueil : une époque par jour, ou toujours la même. */
export type HomeDecor = 'daily' | 'antiquite' | 'moyenage' | 'renaissance' | 'lumieres' | 'xix' | 'xx' | 'xxi';
const HOME_DECORS: HomeDecor[] = ['daily', 'antiquite', 'moyenage', 'renaissance', 'lumieres', 'xix', 'xx', 'xxi'];
export type EraDistribution = 'equitable' | 'naturel';
export type LangCode       = 'fr' | 'en' | 'es' | 'zh' | 'tr';

export interface AppSettings {
  hapticsEnabled: boolean;
  soundEnabled: boolean;
  dailyReminderEnabled: boolean;
  dailyReminderHour: number;
  dailyReminderMinute: number;
  onboardingCompleted: boolean;
  themeMode: ThemeMode;
  homeDecor: HomeDecor;
  eraDistribution: EraDistribution;
  language: LangCode;
  animationsReduced: boolean;
  lastCountryFilter: string | null;
  /** L13 — pseudonyme multijoueur (vide = jamais saisi). Max 16 caractères. */
  multiplayerPseudo: string;
  /** Le rappel quotidien a déjà été proposé au joueur (pour ne pas insister). */
  reminderOffered: boolean;
  /** Afficher le contenu sensible : textes violents, images de guerres ou de catastrophes (masqué par défaut). */
  showSensitiveImages: boolean;
  /** Tutoriel : chapitres terminés (identifiants, cf. tutorial/tours). */
  tutorialDone: string[];
  /** Tutoriel : bannière de l'accueil masquée par le joueur. */
  tutorialBannerHidden: boolean;
  /** Joueurs signalés : leur pseudo n'apparaît plus dans le classement. */
  hiddenPlayers: string[];
  /** Derniers choix pour chaque jeu (avec qui, quelles fiches), et dernier jeu lancé. */
  launchChoices: LaunchMemory;
}

export type PlayWith = 'solo' | 'local' | 'online';
export interface LaunchChoice {
  who: PlayWith;
  filters?: { category?: string; yearMin?: number; yearMax?: number; countryKey?: string };
}
export interface LaunchMemory { last: string | null; games: Record<string, LaunchChoice> }

const DEFAULTS: AppSettings = {
  hapticsEnabled: true,
  soundEnabled: true,
  dailyReminderEnabled: false,
  dailyReminderHour: 9,
  dailyReminderMinute: 0,
  onboardingCompleted: false,
  themeMode: 'system',
  homeDecor: 'daily',
  eraDistribution: 'equitable',
  language: 'fr',
  animationsReduced: false,
  lastCountryFilter: null,
  multiplayerPseudo: '',
  reminderOffered: false,
  showSensitiveImages: false,
  tutorialDone: [],
  tutorialBannerHidden: false,
  hiddenPlayers: [],
  launchChoices: { last: null, games: {} },
};

let cache: AppSettings = { ...DEFAULTS };
let initialized = false;

const KEY_HAPTICS         = 'haptics_enabled';
const KEY_SOUND           = 'sound_enabled';
const KEY_DAILY_ENABLED   = 'daily_reminder_enabled';
const KEY_DAILY_HOUR      = 'daily_reminder_hour';
const KEY_DAILY_MINUTE    = 'daily_reminder_minute';
const KEY_ONBOARDING      = 'onboarding_completed';
const KEY_THEME_MODE      = 'theme_mode';
const KEY_HOME_DECOR      = 'home_decor';
const KEY_ERA_DISTRIB     = 'era_distribution';
const KEY_LANGUAGE        = 'language';
const KEY_ANIM_REDUCED    = 'animations_reduced';
const KEY_LAST_COUNTRY    = 'last_country_filter';
const KEY_MP_PSEUDO       = 'multiplayer_pseudo';
const KEY_REMINDER_OFFER  = 'reminder_offered';
const KEY_PREFS_UPDATED   = 'prefs_updated_at';
const KEY_SENSITIVE_IMG   = 'show_sensitive_images';
const KEY_TUTORIAL_DONE   = 'tutorial_done';
const KEY_TUTORIAL_BANNER = 'tutorial_banner_hidden';
const KEY_HIDDEN_PLAYERS  = 'hidden_players';
const KEY_LAUNCH          = 'launch_choices';

/**
 * Réglages sauvegardés avec le compte en ligne (et donc retrouvés sur un autre
 * téléphone). Restent propres à l'appareil : l'activation du rappel (elle
 * dépend de l'autorisation de notifications), la proposition de rappel et le
 * tutoriel (passé sur le nouveau téléphone avant même de se connecter).
 */
const SYNCED_KEYS = new Set<string>([
  KEY_HAPTICS, KEY_SOUND, KEY_DAILY_HOUR, KEY_DAILY_MINUTE,
  KEY_THEME_MODE, KEY_HOME_DECOR, KEY_ERA_DISTRIB, KEY_LANGUAGE,
  KEY_ANIM_REDUCED, KEY_LAST_COUNTRY, KEY_MP_PSEUDO, KEY_SENSITIVE_IMG,
]);

function parseBool(v: string | null | undefined, fallback: boolean): boolean {
  if (v === '1' || v === 'true') return true;
  if (v === '0' || v === 'false') return false;
  return fallback;
}

function parseList(v: string | null | undefined): string[] {
  if (!v) return [];
  try {
    const arr = JSON.parse(v);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function parseLaunch(v: string | null | undefined): LaunchMemory {
  try {
    const m = JSON.parse(v ?? 'null');
    if (m && typeof m === 'object' && m.games) return { last: typeof m.last === 'string' ? m.last : null, games: m.games };
  } catch {}
  return { last: null, games: {} };
}

function parseInt0(v: string | null | undefined, fallback: number): number {
  if (v === null || v === undefined) return fallback;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

function parseThemeMode(v: string | null | undefined, fallback: ThemeMode): ThemeMode {
  if (v === 'system' || v === 'light' || v === 'dark') return v;
  return fallback;
}

function parseHomeDecor(v: string | null | undefined): HomeDecor {
  return HOME_DECORS.find((d) => d === v) ?? DEFAULTS.homeDecor;
}

function parseEraDistribution(v: string | null | undefined, fallback: EraDistribution): EraDistribution {
  if (v === 'equitable' || v === 'naturel') return v;
  return fallback;
}

function parseLang(v: string | null | undefined, fallback: LangCode): LangCode {
  if (v === 'fr' || v === 'en' || v === 'es' || v === 'zh' || v === 'tr') return v;
  return fallback;
}

async function readRaw(key: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    `SELECT value FROM settings WHERE key = ?`, [key]
  );
  return row?.value ?? null;
}

async function writeRaw(key: string, value: string, markChanged = true): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value]
  );
  // Date du dernier changement d'un réglage synchronisé : départage le
  // téléphone et le compte en ligne (le plus récent l'emporte).
  if (markChanged && SYNCED_KEYS.has(key)) {
    await db.runAsync(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [KEY_PREFS_UPDATED, new Date().toISOString()]
    );
    changeListeners.forEach((fn) => { try { fn(); } catch {} });
  }
}

// ===== Synchronisation avec le compte en ligne =====

type Listener = () => void;
const listeners = new Set<Listener>();
const changeListeners = new Set<Listener>();

/** Prévient quand le joueur modifie un réglage synchronisé (pour sauvegarder). */
export function onSyncedSettingChanged(fn: Listener): () => void {
  changeListeners.add(fn);
  return () => { changeListeners.delete(fn); };
}

/** Prévient quand les réglages ont été remplacés par ceux du compte. */
export function onSettingsReloaded(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Réglages synchronisés de ce téléphone + date de leur dernier changement. */
export async function readSyncedPrefs(): Promise<{ updatedAt: string | null; values: [string, string][] }> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const values: [string, string][] = rows
    .filter((r) => SYNCED_KEYS.has(r.key))
    .map((r) => [r.key, r.value]);
  const updatedAt = rows.find((r) => r.key === KEY_PREFS_UPDATED)?.value ?? null;
  return { updatedAt, values };
}

/**
 * Remplace les réglages synchronisés par ceux du compte (plus récents),
 * recharge le cache et prévient l'interface (thème, langue…).
 */
export async function applySyncedPrefs(values: [string, string][], updatedAt: string): Promise<void> {
  const db = await getDatabase();
  const incoming = new Map(values.filter(([k]) => SYNCED_KEYS.has(k)));
  for (const key of SYNCED_KEYS) {
    const v = incoming.get(key);
    if (v === undefined) await db.runAsync('DELETE FROM settings WHERE key = ?', [key]);
    else await writeRaw(key, String(v), false);
  }
  await writeRaw(KEY_PREFS_UPDATED, updatedAt, false);
  await initSettings();
  listeners.forEach((fn) => { try { fn(); } catch {} });
}

export async function initSettings(): Promise<AppSettings> {
  // Premier lancement : aucune langue enregistrée → on prend celle du
  // téléphone (si elle fait partie des 5 langues gérées) et on la mémorise.
  const storedLanguage = await readRaw(KEY_LANGUAGE);
  const detectedLanguage = storedLanguage === null ? detectDeviceLanguage() : DEFAULTS.language;
  // (pas un choix du joueur : ne doit pas primer sur les réglages du compte)
  if (storedLanguage === null) await writeRaw(KEY_LANGUAGE, detectedLanguage, false);

  cache = {
    hapticsEnabled:        parseBool(await readRaw(KEY_HAPTICS), DEFAULTS.hapticsEnabled),
    soundEnabled:          parseBool(await readRaw(KEY_SOUND), DEFAULTS.soundEnabled),
    dailyReminderEnabled:  parseBool(await readRaw(KEY_DAILY_ENABLED), DEFAULTS.dailyReminderEnabled),
    dailyReminderHour:     parseInt0(await readRaw(KEY_DAILY_HOUR), DEFAULTS.dailyReminderHour),
    dailyReminderMinute:   parseInt0(await readRaw(KEY_DAILY_MINUTE), DEFAULTS.dailyReminderMinute),
    onboardingCompleted:   parseBool(await readRaw(KEY_ONBOARDING), DEFAULTS.onboardingCompleted),
    themeMode:             parseThemeMode(await readRaw(KEY_THEME_MODE), DEFAULTS.themeMode),
    homeDecor:             parseHomeDecor(await readRaw(KEY_HOME_DECOR)),
    eraDistribution:       parseEraDistribution(await readRaw(KEY_ERA_DISTRIB), DEFAULTS.eraDistribution),
    language:              parseLang(storedLanguage, detectedLanguage),
    animationsReduced:     parseBool(await readRaw(KEY_ANIM_REDUCED), DEFAULTS.animationsReduced),
    lastCountryFilter:     (await readRaw(KEY_LAST_COUNTRY)) ?? DEFAULTS.lastCountryFilter,
    multiplayerPseudo:     (await readRaw(KEY_MP_PSEUDO)) ?? DEFAULTS.multiplayerPseudo,
    reminderOffered:       parseBool(await readRaw(KEY_REMINDER_OFFER), DEFAULTS.reminderOffered),
    showSensitiveImages:   parseBool(await readRaw(KEY_SENSITIVE_IMG), DEFAULTS.showSensitiveImages),
    tutorialDone:          parseList(await readRaw(KEY_TUTORIAL_DONE)),
    tutorialBannerHidden:  parseBool(await readRaw(KEY_TUTORIAL_BANNER), DEFAULTS.tutorialBannerHidden),
    hiddenPlayers:         parseList(await readRaw(KEY_HIDDEN_PLAYERS)),
    launchChoices:         parseLaunch(await readRaw(KEY_LAUNCH)),
  };
  initialized = true;
  return cache;
}

export function getSettings(): AppSettings {
  return cache;
}

// Getters synchrones
export function isHapticsEnabled(): boolean       { return cache.hapticsEnabled; }
export function isSoundEnabled(): boolean         { return cache.soundEnabled; }
export function isDailyReminderEnabled(): boolean { return cache.dailyReminderEnabled; }
export function isOnboardingCompleted(): boolean  { return cache.onboardingCompleted; }
export function getReminderTime(): { hour: number; minute: number } {
  return { hour: cache.dailyReminderHour, minute: cache.dailyReminderMinute };
}
export function getThemeMode(): ThemeMode             { return cache.themeMode; }
export function getHomeDecor(): HomeDecor             { return cache.homeDecor; }
export function getEraDistribution(): EraDistribution { return cache.eraDistribution; }
export function getLanguagePref(): LangCode           { return cache.language; }
export function areAnimationsReduced(): boolean       { return cache.animationsReduced; }
export function getLastCountryFilter(): string | null { return cache.lastCountryFilter; }
/** L13 — Lecture synchrone du pseudo multijoueur (vide = jamais saisi). */
export function getMultiplayerPseudo(): string        { return cache.multiplayerPseudo; }

// Setters async
export async function setHapticsEnabled(v: boolean): Promise<void> {
  cache.hapticsEnabled = v;
  await writeRaw(KEY_HAPTICS, v ? '1' : '0');
}

export async function setSoundEnabled(v: boolean): Promise<void> {
  cache.soundEnabled = v;
  await writeRaw(KEY_SOUND, v ? '1' : '0');
}

export async function setDailyReminderEnabled(v: boolean): Promise<void> {
  cache.dailyReminderEnabled = v;
  await writeRaw(KEY_DAILY_ENABLED, v ? '1' : '0');
}

export async function setReminderTime(hour: number, minute: number): Promise<void> {
  const h = Math.max(0, Math.min(23, Math.floor(hour)));
  const m = Math.max(0, Math.min(59, Math.floor(minute)));
  cache.dailyReminderHour = h;
  cache.dailyReminderMinute = m;
  await writeRaw(KEY_DAILY_HOUR, String(h));
  await writeRaw(KEY_DAILY_MINUTE, String(m));
}

export async function setOnboardingCompleted(v: boolean): Promise<void> {
  cache.onboardingCompleted = v;
  await writeRaw(KEY_ONBOARDING, v ? '1' : '0');
}

export async function setThemeMode(m: ThemeMode): Promise<void> {
  cache.themeMode = m;
  await writeRaw(KEY_THEME_MODE, m);
}

export async function setHomeDecor(d: HomeDecor): Promise<void> {
  cache.homeDecor = d;
  await writeRaw(KEY_HOME_DECOR, d);
}

export async function setEraDistribution(d: EraDistribution): Promise<void> {
  cache.eraDistribution = d;
  await writeRaw(KEY_ERA_DISTRIB, d);
}

export async function setLanguagePref(code: LangCode): Promise<void> {
  cache.language = code;
  await writeRaw(KEY_LANGUAGE, code);
}

export async function setAnimationsReduced(v: boolean): Promise<void> {
  cache.animationsReduced = v;
  await writeRaw(KEY_ANIM_REDUCED, v ? '1' : '0');
}

export async function setLastCountryFilter(country: string | null): Promise<void> {
  cache.lastCountryFilter = country;
  if (country === null) {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM settings WHERE key = ?', [KEY_LAST_COUNTRY]);
    await writeRaw(KEY_PREFS_UPDATED, new Date().toISOString(), false);
  } else {
    await writeRaw(KEY_LAST_COUNTRY, country);
  }
}

/** L13 — Met à jour le pseudonyme multijoueur (tronqué à 16 caractères). */
export async function setMultiplayerPseudo(pseudo: string): Promise<void> {
  const trimmed = (pseudo || '').trim().slice(0, 16);
  cache.multiplayerPseudo = trimmed;
  await writeRaw(KEY_MP_PSEUDO, trimmed);
}

export function wasReminderOffered(): boolean { return cache.reminderOffered; }

/** Derniers choix de lancement, par jeu. */
export function getLaunchMemory(): LaunchMemory { return cache.launchChoices; }
export async function rememberLaunch(game: string, choice: LaunchChoice): Promise<void> {
  cache.launchChoices = { last: game, games: { ...cache.launchChoices.games, [game]: choice } };
  await writeRaw(KEY_LAUNCH, JSON.stringify(cache.launchChoices));
}

/** Joueurs signalés depuis ce téléphone (identifiants anonymes). */
export function getHiddenPlayers(): string[] { return cache.hiddenPlayers; }
export async function hidePlayer(uid: string): Promise<void> {
  if (cache.hiddenPlayers.includes(uid)) return;
  cache.hiddenPlayers = [...cache.hiddenPlayers, uid].slice(-200);
  await writeRaw(KEY_HIDDEN_PLAYERS, JSON.stringify(cache.hiddenPlayers));
}

/** Contenu sensible (textes et images) : masqué par défaut. */
export function showsSensitiveImages(): boolean { return cache.showSensitiveImages; }
export async function setShowSensitiveImages(v: boolean): Promise<void> {
  cache.showSensitiveImages = v;
  await writeRaw(KEY_SENSITIVE_IMG, v ? '1' : '0');
}

// ===== Tutoriel (propre à l'appareil, comme le premier lancement) =====

export function getTutorialDone(): string[] { return cache.tutorialDone; }
export function isTutorialBannerHidden(): boolean { return cache.tutorialBannerHidden; }

/** Marque un chapitre du tutoriel comme terminé. Renvoie true s'il ne l'était pas. */
export async function markTutorialChapterDone(id: string): Promise<boolean> {
  if (cache.tutorialDone.includes(id)) return false;
  cache.tutorialDone = [...cache.tutorialDone, id];
  await writeRaw(KEY_TUTORIAL_DONE, JSON.stringify(cache.tutorialDone));
  return true;
}

export async function resetTutorialProgress(): Promise<void> {
  cache.tutorialDone = [];
  cache.tutorialBannerHidden = false;
  await writeRaw(KEY_TUTORIAL_DONE, '[]');
  await writeRaw(KEY_TUTORIAL_BANNER, '0');
}

export async function setTutorialBannerHidden(v: boolean): Promise<void> {
  cache.tutorialBannerHidden = v;
  await writeRaw(KEY_TUTORIAL_BANNER, v ? '1' : '0');
}

export async function setReminderOffered(v: boolean): Promise<void> {
  cache.reminderOffered = v;
  await writeRaw(KEY_REMINDER_OFFER, v ? '1' : '0');
}

// Reset

export async function resetStats(): Promise<void> {
  const db = await getDatabase();
  await db.execAsync(`
    DELETE FROM sessions;
    DELETE FROM event_history;
    DELETE FROM event_srs;
    DELETE FROM daily_played;
    DELETE FROM user_stats;
  `);
}

export async function resetBadges(): Promise<void> {
  const db = await getDatabase();
  await db.execAsync(`DELETE FROM badges;`);
}

export async function resetAllProgress(): Promise<void> {
  await resetStats();
  await resetBadges();
  const db = await getDatabase();
  await db.execAsync('DELETE FROM campaign_progress;');
}

/**
 * Déconnexion sur un appareil qui n'est pas le sien : efface la progression
 * et les données personnelles de CE téléphone (pseudo, dernier pays, dates
 * de sauvegarde). La sauvegarde en ligne du compte n'est pas touchée.
 */
export async function eraseLocalPersonalData(): Promise<void> {
  await resetAllProgress();
  const db = await getDatabase();
  for (const key of [
    KEY_MP_PSEUDO, KEY_LAST_COUNTRY, KEY_PREFS_UPDATED,
    KEY_LAUNCH, 'cloud_last_backup', 'cloud_last_fingerprint', 'cloud_sync_state', 'cloud_overwrite_uid',
  ]) {
    await db.runAsync('DELETE FROM settings WHERE key = ?', [key]);
  }
  await initSettings();
  listeners.forEach((fn) => { try { fn(); } catch {} });
}
