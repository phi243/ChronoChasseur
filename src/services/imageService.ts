/**
 * Galerie : images d'archives pour les jeux « Quelle époque ? » et
 * « Que montre l'image ? ».
 *
 * Source : le flux Wikipédia « Ce jour-là » (déjà utilisé pour les
 * événements) indique pour chaque événement la page principale et son image.
 * On ne garde QUE des images de Wikimedia Commons (contenus libres), avec
 * leur auteur et leur licence (Commons API), affichés dans le jeu.
 *
 * Filtres :
 *   - images « trop parlantes » écartées : cartes, drapeaux, blasons, logos,
 *     affiches, documents, timbres, pièces… (nom du fichier et catégories
 *     Commons), formats non photographiques (SVG, PNG, GIF) et images trop
 *     petites ou trop allongées ;
 *   - images « sensibles » repérées (guerres, catastrophes, violences, via la
 *     catégorie de l'événement, des mots-clés et les catégories Commons) :
 *     masquées tant que le joueur ne les active pas dans les Réglages.
 *
 * Hors connexion sans alourdir l'app : on prépare une réserve d'environ
 * 40 images jamais jouées (≈ 3 Mo), et on n'en conserve jamais plus de 120 par
 * langue (≈ 8 Mo) : les plus jouées sont supprimées en premier.
 */
import * as FileSystem from 'expo-file-system/legacy';
import { getDatabase } from '../database/init';
import { END_YEAR, ERAS } from '../constants/game';
import {
  USER_AGENT, feedUrl, mapCategory, pickMainPage, cleanText, isDateLikeTitle, type WikiLang,
} from './wikiEventsService';
import { showsSensitiveImages } from './settingsService';

/** Images jamais jouées gardées prêtes hors connexion. */
export const READY_TARGET = 40;
/** Fichiers conservés au maximum par langue. */
const MAX_FILES = 120;
/** Fiches (sans fichier) conservées au maximum par langue. */
const MAX_ROWS = 400;
const DATES_PER_RUN = 3;
const DOWNLOADS_PER_RUN = 30;
const THUMB_WIDTH = 500;
const IMG_DIR = `${FileSystem.documentDirectory ?? ''}gallery/`;

export interface GalleryCard {
  id: string;
  subject: string;
  text: string;
  year: number;
  category: string;
  /** Adresse à afficher : fichier local si disponible, sinon l'image en ligne. */
  uri: string;
  remoteUrl: string;
  artist: string;
  license: string;
  licenseUrl: string;
  pageUrl: string;
}

// ===== Filtres =====

/** Noms de fichiers d'images qui montrent souvent du texte, une date ou un symbole daté. */
const SPOILER_NAME_RE = /(^|[\s_\-(])(map|maps|carte|karte|mapa|harita|flag|drapeau|bandera|bayrak|logo|coat[\s_]of[\s_]arms|blason|escudo|wappen|arm(oir)?ies|poster|affiche|cartel|plakat|signature|firma|imza|stamp|timbre|sello|coin|moneda|banknote|billet|diagram|chart|graph|schema|locator|location|document|letter|lettre|newspaper|journal|cover|couverture|title[\s_]page|frontispi|plaque|inscription|text|calendar|calendrier|timeline|screenshot|infographic)/i;

/** Catégories Commons qui signalent du texte, une carte ou un symbole. */
const SPOILER_CAT_RE = /\b(maps?|flags?|logos?|coats of arms|posters?|documents?|texts?|inscriptions?|signs?|charts?|diagrams?|stamps?|coins?|banknotes?|plaques?|newspapers?|front pages?|book covers?|title pages?|manuscripts?|letters?|signatures?|calendars?|timelines?|screenshots?|infographics?|heraldry|seals?)\b/i;

/** Sujets sensibles (multilingue) : guerres, attentats, catastrophes, violences. */
const SENSITIVE_RE = /(massacre|g[ée]nocid|holocaust|shoah|attentat|terroris|bombard|bombing|bombalama|ex[ée]cut|ejecuci|idam|pendaison|hanged|ahorcad|assassin|asesin|suikast|meurtre|murder|cinayet|tu[ée]e?s\b|killed|muertos|[öo]ld[üu]r|morts?\b|dead\b|victim|v[ií]ctima|kurban|cadavre|corpse|cad[áa]ver|ceset|concentration|toplama kamp|lynch|tortur|guerre|\bwar\b|guerra|sava[sş]|bataille|battle|batalla|muharebe|naufrage|shipwreck|naufragio|s[ée]isme|earthquake|terremoto|deprem|tsunami|explosion|explosi[oó]n|patlama|incendie|incendio|yang[ıi]n|[ée]meute|riot|epidemi|pand[ée]mi|famine|hambruna|k[ıi]tl[ıi]k|屠杀|恐怖|爆炸|处决|暗杀|战争|战役|地震|海啸|空难|遇难|死亡|饥荒)/i;
const SENSITIVE_CAT_RE = /(corpses|dead bodies|victims|executions|massacres?|war crimes|atrocities|bombings?|terrorism|genocide|holocaust|concentration camps?|disasters?|shipwrecks?|casualties|injured|wounded|battles?|wars?\b)/i;

// ===== Outils =====

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

function stripHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

/** Nom du fichier Commons à partir de l'adresse d'une image (null si ce n'est pas Commons). */
function commonsFileFromUrl(url: string): string | null {
  const m = /\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/i.exec(url);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

const keyOfFile = (f: string) => f.replace(/_/g, ' ').trim().toLowerCase();

async function ensureDir(): Promise<void> {
  try {
    const info = await FileSystem.getInfoAsync(IMG_DIR);
    if (!info.exists) await FileSystem.makeDirectoryAsync(IMG_DIR, { intermediates: true });
  } catch {}
}

function sensitiveClause(): string {
  return showsSensitiveImages() ? '' : 'AND sensitive = 0';
}

// ===== Récupération des images (flux + Commons) =====

interface Candidate {
  file: string;
  subject: string;
  text: string;
  year: number;
  category: string;
  sensitive: boolean;
}

async function fetchCandidatesForDate(lang: WikiLang, month: number, day: number): Promise<Candidate[]> {
  const res = await fetch(feedUrl(lang, month, day), {
    headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!res.ok) return [];
  const data = await res.json();
  const events: any[] = [...(data?.events ?? []), ...(data?.selected ?? [])];
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (const evt of events) {
    const year = typeof evt?.year === 'number' ? evt.year : NaN;
    if (!Number.isFinite(year) || year > END_YEAR) continue;
    const page = pickMainPage(evt);
    const thumb: string | undefined = page?.thumbnail?.source ?? page?.originalimage?.source;
    if (!thumb) continue;
    const file = commonsFileFromUrl(thumb);
    if (!file) continue;                                     // image non libre (hors Commons) : écartée
    if (!/\.(jpe?g|tiff?|webp)$/i.test(file)) continue;      // pas de SVG/PNG/GIF (cartes, logos, schémas)
    if (SPOILER_NAME_RE.test(file)) continue;
    const subject = cleanText(String(page?.normalizedtitle ?? page?.title ?? '').replace(/_/g, ' '));
    if (!subject || subject.length > 90 || isDateLikeTitle(subject)) continue;
    const k = keyOfFile(file);
    if (seen.has(k)) continue;
    seen.add(k);
    const evText = cleanText(String(evt?.text ?? '')).slice(0, 400);
    const extract = cleanText(String(page?.extract ?? '')).slice(0, 500);
    const text = extract && extract !== evText ? `${evText}\n\n${extract}` : evText;
    const category = mapCategory(`${subject} ${text}`);
    const sensitive = category === 'guerres' || category === 'desastre' || SENSITIVE_RE.test(`${subject} ${evText}`);
    out.push({ file, subject, text, year, category, sensitive });
  }
  return out;
}

interface CommonsInfo {
  thumbUrl: string;
  artist: string;
  license: string;
  licenseUrl: string;
  pageUrl: string;
  spoiler: boolean;
  sensitive: boolean;
}

/** Auteur, licence, catégories et vignette de chaque fichier (lots de 40). */
async function fetchCommonsInfo(files: string[]): Promise<Map<string, CommonsInfo>> {
  const out = new Map<string, CommonsInfo>();
  for (let i = 0; i < files.length; i += 40) {
    const batch = files.slice(i, i + 40);
    const titles = batch.map((f) => `File:${f}`).join('|');
    const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2'
      + '&prop=imageinfo&iiprop=url|size|mime|extmetadata'
      + `&iiurlwidth=${THUMB_WIDTH}`
      + '&iiextmetadatafilter=Artist|LicenseShortName|LicenseUrl|Categories'
      + `&titles=${encodeURIComponent(titles)}`;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
      if (!res.ok) continue;
      const data = await res.json();
      for (const p of data?.query?.pages ?? []) {
        const ii = p?.imageinfo?.[0];
        if (!ii) continue;
        const name = String(p.title ?? '').replace(/^[^:]+:/, '');
        const meta = ii.extmetadata ?? {};
        const license = stripHtml(meta.LicenseShortName?.value);
        const cats = String(meta.Categories?.value ?? '');
        const w = Number(ii.width) || 0;
        const h = Number(ii.height) || 0;
        const ratio = h > 0 ? w / h : 0;
        const okMime = /image\/(jpeg|tiff|webp)/.test(String(ii.mime ?? ''));
        const okSize = w >= 400 && h >= 300 && ratio >= 0.5 && ratio <= 2.4;
        out.set(keyOfFile(name), {
          thumbUrl: String(ii.thumburl ?? ii.url ?? ''),
          artist: stripHtml(meta.Artist?.value),
          license,
          licenseUrl: String(meta.LicenseUrl?.value ?? ''),
          pageUrl: String(ii.descriptionurl ?? ''),
          // Sans licence connue, image inutilisable ; sinon on écarte les « images à texte ».
          spoiler: !license || !okMime || !okSize || SPOILER_CAT_RE.test(cats),
          sensitive: SENSITIVE_CAT_RE.test(cats),
        });
      }
    } catch {
      // réseau indisponible : on réessaiera plus tard
    }
  }
  return out;
}

/** Ajoute à la réserve les images de quelques dates encore jamais explorées. */
async function collectCards(lang: WikiLang): Promise<number> {
  const db = await getDatabase();
  const done = new Set(
    (await db.getAllAsync<{ date: string }>('SELECT date FROM image_fetched_dates WHERE lang = ?', [lang]))
      .map((r) => r.date),
  );
  const dates: { m: number; d: number; key: string }[] = [];
  for (let tries = 0; tries < 200 && dates.length < DATES_PER_RUN; tries++) {
    const m = 1 + Math.floor(Math.random() * 12);
    const d = 1 + Math.floor(Math.random() * new Date(2000, m, 0).getDate());
    const key = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (done.has(key) || dates.some((x) => x.key === key)) continue;
    dates.push({ m, d, key });
  }
  let added = 0;
  for (const { m, d, key } of dates) {
    let cands: Candidate[] = [];
    try { cands = await fetchCandidatesForDate(lang, m, d); } catch { continue; }
    if (cands.length > 0) {
      const infos = await fetchCommonsInfo(cands.map((c) => c.file));
      const now = new Date().toISOString();
      for (const c of cands) {
        const info = infos.get(keyOfFile(c.file));
        if (!info || info.spoiler || !info.thumbUrl) continue;
        const r = await db.runAsync(
          `INSERT OR IGNORE INTO image_cards
             (id, lang, subject, text, year, category, file, remote_url, artist, license, license_url, page_url, sensitive, added_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [`${lang}:${keyOfFile(c.file)}`, lang, c.subject, c.text, c.year, c.category, c.file, info.thumbUrl,
            info.artist, info.license, info.licenseUrl, info.pageUrl, c.sensitive || info.sensitive ? 1 : 0, now],
        );
        added += r.changes;
      }
    }
    await db.runAsync('INSERT OR IGNORE INTO image_fetched_dates (date, lang) VALUES (?, ?)', [key, lang]);
  }
  return added;
}

/** Télécharge les images de la réserve qui n'ont pas encore de fichier local. */
async function downloadPending(lang: WikiLang, max: number): Promise<number> {
  if (max <= 0 || !FileSystem.documentDirectory) return 0;
  await ensureDir();
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string; remote_url: string }>(
    `SELECT id, remote_url FROM image_cards
      WHERE lang = ? AND local_path IS NULL ${sensitiveClause()}
      ORDER BY played_count ASC, RANDOM() LIMIT ?`,
    [lang, max],
  );
  let ok = 0;
  const worker = async (queue: typeof rows) => {
    for (const r of queue) {
      const dest = `${IMG_DIR}${hash(r.id)}.jpg`;
      try {
        const res = await FileSystem.downloadAsync(r.remote_url, dest, { headers: { 'User-Agent': USER_AGENT } });
        if (res.status !== 200) {
          await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => {});
          if (res.status === 404) await db.runAsync('DELETE FROM image_cards WHERE id = ?', [r.id]);
          continue;
        }
        const info = await FileSystem.getInfoAsync(dest);
        const bytes = info.exists && 'size' in info ? Number(info.size) || 0 : 0;
        await db.runAsync('UPDATE image_cards SET local_path = ?, bytes = ? WHERE id = ?', [dest, bytes, r.id]);
        ok++;
      } catch {
        // hors connexion : on s'arrête là pour cette série
        return;
      }
    }
  };
  // 3 téléchargements en parallèle.
  const lanes: (typeof rows)[] = [[], [], []];
  rows.forEach((r, i) => lanes[i % 3].push(r));
  await Promise.all(lanes.map(worker));
  return ok;
}

/** Supprime les fichiers les plus joués au-delà de la limite (et les vieilles fiches). */
async function evict(lang: WikiLang): Promise<void> {
  const db = await getDatabase();
  const files = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM image_cards WHERE lang = ? AND local_path IS NOT NULL', [lang],
  );
  const excess = (files?.n ?? 0) - MAX_FILES;
  if (excess > 0) {
    const victims = await db.getAllAsync<{ id: string; local_path: string }>(
      `SELECT id, local_path FROM image_cards
        WHERE lang = ? AND local_path IS NOT NULL
        ORDER BY played_count DESC, last_played_at ASC LIMIT ?`,
      [lang, excess],
    );
    for (const v of victims) {
      await FileSystem.deleteAsync(v.local_path, { idempotent: true }).catch(() => {});
      await db.runAsync('UPDATE image_cards SET local_path = NULL, bytes = 0 WHERE id = ?', [v.id]);
    }
  }
  const rows = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM image_cards WHERE lang = ?', [lang]);
  const extra = (rows?.n ?? 0) - MAX_ROWS;
  if (extra > 0) {
    await db.runAsync(
      `DELETE FROM image_cards WHERE id IN (
         SELECT id FROM image_cards WHERE lang = ? AND local_path IS NULL
          ORDER BY played_count DESC, added_at ASC LIMIT ?)`,
      [lang, extra],
    );
  }
}

// ===== API =====

/** Images prêtes hors connexion (fichier local présent, filtre « sensible » appliqué). */
export async function countReadyImages(lang: WikiLang, unplayedOnly = false): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM image_cards
      WHERE lang = ? AND local_path IS NOT NULL ${unplayedOnly ? 'AND played_count = 0' : ''} ${sensitiveClause()}`,
    [lang],
  );
  return row?.n ?? 0;
}

const inFlight = new Map<string, Promise<number>>();

/**
 * Complète la réserve d'images (en arrière-plan, sans bloquer le jeu).
 * Renvoie le nombre d'images prêtes. `onProgress` reçoit ce nombre au fil de l'eau.
 */
export function ensureImages(lang: WikiLang, onProgress?: (ready: number) => void): Promise<number> {
  const running = inFlight.get(lang);
  if (running) return running;
  const job = (async () => {
    try {
      for (let round = 0; round < 4; round++) {
        const fresh = await countReadyImages(lang, true);
        onProgress?.(await countReadyImages(lang));
        if (fresh >= READY_TARGET) break;
        const db = await getDatabase();
        const pending = await db.getFirstAsync<{ n: number }>(
          `SELECT COUNT(*) AS n FROM image_cards WHERE lang = ? AND local_path IS NULL ${sensitiveClause()}`, [lang],
        );
        const need = READY_TARGET - fresh;
        if ((pending?.n ?? 0) < need) {
          const added = await collectCards(lang);
          if (added === 0 && (pending?.n ?? 0) === 0) break;
        }
        const got = await downloadPending(lang, Math.min(DOWNLOADS_PER_RUN, need));
        onProgress?.(await countReadyImages(lang));
        if (got === 0 && (pending?.n ?? 0) === 0) continue;
        if (got === 0) break; // probablement hors connexion
      }
      await evict(lang);
    } catch {
      // réseau ou stockage indisponible : la réserve existante reste utilisable
    }
    const ready = await countReadyImages(lang).catch(() => 0);
    onProgress?.(ready);
    return ready;
  })().finally(() => inFlight.delete(lang));
  inFlight.set(lang, job);
  return job;
}

function rowToCard(r: any): GalleryCard {
  return {
    id: r.id,
    subject: r.subject,
    text: r.text ?? '',
    year: r.year,
    category: r.category ?? '',
    uri: r.local_path || r.remote_url,
    remoteUrl: r.remote_url,
    artist: r.artist ?? '',
    license: r.license ?? '',
    licenseUrl: r.license_url ?? '',
    pageUrl: r.page_url ?? '',
  };
}

/**
 * Images d'une partie : d'abord celles disponibles hors connexion et les
 * moins jouées ; `allowRemote` complète avec des images en ligne (multijoueur).
 */
export async function drawImageCards(lang: WikiLang, count: number, allowRemote = false): Promise<GalleryCard[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM image_cards
      WHERE lang = ? ${allowRemote ? '' : 'AND local_path IS NOT NULL'} ${sensitiveClause()}
      ORDER BY (local_path IS NULL) ASC, played_count ASC, RANDOM() LIMIT ?`,
    [lang, count * 2],
  );
  // Pas deux fois la même année ni le même sujet dans une partie.
  const out: GalleryCard[] = [];
  const subjects = new Set<string>();
  for (const r of rows) {
    const k = String(r.subject).toLowerCase();
    if (subjects.has(k)) continue;
    subjects.add(k);
    out.push(rowToCard(r));
    if (out.length >= count) break;
  }
  return out;
}

export async function markImagesPlayed(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDatabase();
  const now = new Date().toISOString();
  for (const id of ids) {
    await db.runAsync('UPDATE image_cards SET played_count = played_count + 1, last_played_at = ? WHERE id = ?', [now, id]);
  }
}

export interface SubjectChoice { subject: string; year: number }

/**
 * Trois sujets « leurres » plausibles pour « Que montre l'image ? » :
 * d'abord d'autres images de la même catégorie, puis des titres d'événements.
 */
export async function pickDistractors(card: GalleryCard, lang: WikiLang, n = 3): Promise<SubjectChoice[]> {
  const db = await getDatabase();
  const truthEra = eraOfYear(card.year);
  // Candidats : sujets d'autres images et titres d'événements (page principale).
  const fromImages = await db.getAllAsync<{ subject: string; year: number; category: string }>(
    `SELECT subject, year, category FROM image_cards WHERE lang = ? AND id <> ?
      ORDER BY RANDOM() LIMIT 40`,
    [lang, card.id],
  );
  const fromEvents = await db.getAllAsync<{ title: string; year: number; category: string }>(
    `SELECT title, year, category FROM wiki_events WHERE lang = ? AND length(title) < 60
      ORDER BY (ABS(year - ?) <= 150) DESC, RANDOM() LIMIT 40`,
    [lang, card.year],
  );
  // Leurres plausibles : même époque d'abord, puis même catégorie (plus difficiles à départager).
  const seen = new Set([card.subject.trim().toLowerCase()]);
  const scored: { subject: string; year: number; score: number }[] = [];
  const add = (subject: string, year: number, category: string, bonus: number) => {
    const k = subject.trim().toLowerCase();
    if (!k || seen.has(k) || subject.length > 90 || isDateLikeTitle(subject)) return;
    seen.add(k);
    const score = (eraOfYear(year) === truthEra ? 3 : 0)
      + (Math.abs(year - card.year) <= 150 ? 1 : 0)
      + (category === card.category ? 1 : 0)
      + bonus + Math.random() * 0.9;
    scored.push({ subject: subject.trim(), year, score });
  };
  fromImages.forEach((r) => add(r.subject, r.year, r.category, 0.5));
  fromEvents.forEach((r) => add(r.title, r.year, r.category, 0));
  return scored.sort((a, b) => b.score - a.score).slice(0, n).map(({ subject, year }) => ({ subject, year }));
}

/** Quatre époques proposées pour le bonus (la bonne + trois autres, mélangées). */
export function pickEraChoices(year: number): string[] {
  const truth = ERAS.find((e) => year >= e.yearMin && year <= e.yearMax)?.key ?? ERAS[ERAS.length - 1].key;
  const others = ERAS.map((e) => e.key).filter((k) => k !== truth).sort(() => Math.random() - 0.5).slice(0, 3);
  return [truth, ...others].sort(() => Math.random() - 0.5);
}

export function eraOfYear(year: number): string {
  return ERAS.find((e) => year >= e.yearMin && year <= e.yearMax)?.key ?? ERAS[ERAS.length - 1].key;
}

/** Espace occupé par les images hors connexion (toutes langues). */
export async function getImageStorage(): Promise<{ count: number; bytes: number }> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ n: number; b: number }>(
    'SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM image_cards WHERE local_path IS NOT NULL',
  );
  return { count: row?.n ?? 0, bytes: row?.b ?? 0 };
}

/** Libère l'espace : supprime tous les fichiers (les fiches restent, re-téléchargeables). */
export async function clearImageStorage(): Promise<void> {
  const db = await getDatabase();
  await FileSystem.deleteAsync(IMG_DIR, { idempotent: true }).catch(() => {});
  await db.runAsync('UPDATE image_cards SET local_path = NULL, bytes = 0');
}

export interface QuizData { choices: SubjectChoice[]; answer: number; eraChoices: string[] }

/** Propositions d'une manche de « Que montre l'image ? » (la bonne réponse mélangée aux leurres). */
export async function prepareQuiz(card: GalleryCard, lang: WikiLang): Promise<QuizData> {
  const distractors = await pickDistractors(card, lang, 3);
  const choices = [{ subject: card.subject, year: card.year }, ...distractors].sort(() => Math.random() - 0.5);
  return {
    choices,
    answer: choices.findIndex((c) => c.subject === card.subject),
    eraChoices: pickEraChoices(card.year),
  };
}
