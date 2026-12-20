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
 * En ligne, chaque partie puise dans tout Wikipédia : de nouveaux jours de
 * l'année sont explorés au lancement et les images s'affichent directement
 * depuis Commons (`drawImagesForPlay`).
 *
 * Hors connexion seulement, sans alourdir l'app : on garde une réserve
 * d'environ 60 images jamais jouées (≈ 5 Mo), jamais plus de 160 par langue
 * (≈ 13 Mo) : les plus jouées sont supprimées en premier. Les parties en ligne
 * prennent d'abord des images non téléchargées pour préserver cette réserve.
 *
 * Leurres de « Que montre l'image ? » : chaque fiche connaît la nature de son
 * sujet (Wikidata : « humain » + métier, « sonde spatiale », « cathédrale »…)
 * et sa courte description Wikipédia. Les leurres sont choisis parmi des
 * sujets de même nature, de même époque et à la description proche, dans une
 * réserve de plusieurs centaines de fiches (texte seul, très léger).
 */
import * as FileSystem from 'expo-file-system/legacy';
import { getDatabase } from '../database/init';
import { END_YEAR, ERAS } from '../constants/game';
import {
  USER_AGENT, feedUrl, mapCategory, pickMainPage, cleanText, isDateLikeTitle, isWikipediaReachable,
  type WikiLang,
} from './wikiEventsService';
import { showsSensitiveImages } from './settingsService';
import { withTimeout } from '../utils/async';

/** Images jamais jouées gardées prêtes hors connexion. */
export const READY_TARGET = 60;
/** Fichiers conservés au maximum par langue. */
const MAX_FILES = 160;
/** Fiches (sans fichier) conservées au maximum par langue. */
const MAX_ROWS = 1000;
/** Fiches visées par langue (réserve de leurres plausibles). */
const META_TARGET = 300;
const DATES_PER_RUN = 4;
const DOWNLOADS_PER_RUN = 30;
const THUMB_WIDTH = 500;
const IMG_DIR = `${FileSystem.documentDirectory ?? ''}gallery/`;
/** Images de la partie en cours (en ligne) : cache temporaire, vidé à chaque partie. */
const LIVE_DIR = `${FileSystem.cacheDirectory ?? ''}gallery-live/`;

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
const SENSITIVE_RE = /(massacre|g[ée]nocid|holocaust|shoah|attentat|terroris|bombard|bombing|bombalama|ex[ée]cut|ejecuci|idam|pendaison|hanged|ahorcad|assassin|asesin|suikast|meurtre|murder|cinayet|tu[ée]e?s\b|abattu|abatido|derrib|vurul|shot down|gunned|killed|muertos|[öo]ld[üu]r|morts?\b|dead\b|victim|v[ií]ctima|kurban|cadavre|corpse|cad[áa]ver|ceset|concentration|toplama kamp|lynch|tortur|guerre|\bwar\b|guerra|sava[sş]|bataille|battle|batalla|muharebe|naufrage|shipwreck|naufragio|s[ée]isme|earthquake|terremoto|deprem|tsunami|explosion|explosi[oó]n|patlama|incendie|incendio|yang[ıi]n|[ée]meute|riot|epidemi|pand[ée]mi|famine|hambruna|k[ıi]tl[ıi]k|屠杀|恐怖|爆炸|处决|暗杀|战争|战役|地震|海啸|空难|遇难|死亡|饥荒|击落|擊落)/i;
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

/** `safeOnly` : partie en ligne, images sensibles toujours écartées (l'adversaire n'a rien choisi). */
function sensitiveClause(safeOnly = false): string {
  return showsSensitiveImages() && !safeOnly ? '' : 'AND sensitive = 0';
}

// ===== Récupération des images (flux + Commons) =====

interface Candidate {
  file: string;
  subject: string;
  text: string;
  year: number;
  category: string;
  sensitive: boolean;
  description: string;
  qid: string;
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
    const category = mapCategory(`${subject} ${evText}`, extract);
    const sensitive = category === 'guerres' || category === 'desastre' || SENSITIVE_RE.test(`${subject} ${evText}`);
    const description = cleanText(String(page?.description ?? '')).slice(0, 120);
    const qid = /^Q\d+$/.test(String(page?.wikibase_item ?? '')) ? String(page.wikibase_item) : '';
    out.push({ file, subject, text, year, category, sensitive, description, qid });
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

/** Nature de chaque sujet (Wikidata) : classe (P31) et, pour une personne, son métier (P106). */
async function fetchWikidataKinds(qids: string[]): Promise<Map<string, { klass: string; occ: string }>> {
  const out = new Map<string, { klass: string; occ: string }>();
  const batches: string[][] = [];
  for (let i = 0; i < qids.length; i += 60) batches.push(qids.slice(i, i + 60));
  // Lots en parallèle (une partie entière d'un coup), trois à la fois.
  const run = async (batch: string[]) => {
    const query = `SELECT ?item ?class ?occ WHERE { VALUES ?item { ${batch.map((q) => `wd:${q}`).join(' ')} }
      OPTIONAL { ?item wdt:P31 ?class } OPTIONAL { ?item wdt:P106 ?occ } }`;
    try {
      const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/sparql-results+json' },
      });
      if (!res.ok) return;
      const data = await res.json();
      for (const b of data?.results?.bindings ?? []) {
        const q = String(b.item?.value ?? '').split('/').pop() ?? '';
        const klass = String(b.class?.value ?? '').split('/').pop() ?? '';
        const occ = String(b.occ?.value ?? '').split('/').pop() ?? '';
        const cur = out.get(q) ?? { klass: '', occ: '' };
        // « humain » (Q5) prime sur toute autre classe ; premier métier trouvé.
        if (klass && (!cur.klass || klass === 'Q5')) cur.klass = klass;
        if (occ && !cur.occ) cur.occ = occ;
        out.set(q, cur);
      }
    } catch {
      // Wikidata indisponible : la description seule servira à choisir les leurres
    }
  };
  for (let i = 0; i < batches.length; i += 3) await Promise.all(batches.slice(i, i + 3).map(run));
  return out;
}

/**
 * Rattrapage des fiches sans nature connue (versions précédentes) : identifiant
 * Wikidata et description via l'API Wikipédia, puis nature via Wikidata.
 */
async function backfillKinds(lang: WikiLang): Promise<void> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string; subject: string }>(
    "SELECT id, subject FROM image_cards WHERE lang = ? AND (qid IS NULL OR qid = '') LIMIT 50", [lang],
  );
  if (rows.length === 0) return;
  try {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1`
      + `&prop=pageprops|description&ppprop=wikibase_item&titles=${encodeURIComponent(rows.map((r) => r.subject).join('|'))}`;
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
    if (!res.ok) return;
    const data = await res.json();
    // Titres normalisés / redirigés → titre demandé.
    const back = new Map<string, string>();
    for (const n of [...(data?.query?.normalized ?? []), ...(data?.query?.redirects ?? [])]) back.set(n.to, back.get(n.from) ?? n.from);
    const byTitle = new Map<string, { qid: string; description: string }>();
    for (const p of data?.query?.pages ?? []) {
      const qid = String(p?.pageprops?.wikibase_item ?? '');
      if (!/^Q\d+$/.test(qid)) continue;
      byTitle.set(back.get(p.title) ?? p.title, { qid, description: cleanText(String(p.description ?? '')).slice(0, 120) });
    }
    const kinds = await fetchWikidataKinds([...new Set([...byTitle.values()].map((v) => v.qid))]);
    for (const r of rows) {
      const hit = byTitle.get(r.subject);
      // « - » : introuvable, on ne réessaiera pas.
      if (!hit) { await db.runAsync("UPDATE image_cards SET qid = '-' WHERE id = ?", [r.id]); continue; }
      const k = kinds.get(hit.qid);
      await db.runAsync(
        'UPDATE image_cards SET qid = ?, description = ?, klass = ?, occupation = ? WHERE id = ?',
        [hit.qid, hit.description, k?.klass ?? '', k?.occ ?? '', r.id],
      );
    }
  } catch {
    // hors connexion : on réessaiera plus tard
  }
}

/** Ajoute à la réserve les images de quelques dates encore jamais explorées. */
async function collectCards(lang: WikiLang, nDates = DATES_PER_RUN): Promise<number> {
  const db = await getDatabase();
  const done = new Set(
    (await db.getAllAsync<{ date: string }>('SELECT date FROM image_fetched_dates WHERE lang = ?', [lang]))
      .map((r) => r.date),
  );
  const dates: { m: number; d: number; key: string }[] = [];
  for (let tries = 0; tries < 200 && dates.length < nDates; tries++) {
    const m = 1 + Math.floor(Math.random() * 12);
    const d = 1 + Math.floor(Math.random() * new Date(2000, m, 0).getDate());
    const key = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (done.has(key) || dates.some((x) => x.key === key)) continue;
    dates.push({ m, d, key });
  }
  let added = 0;
  await Promise.all(dates.map(async ({ m, d, key }) => {
    let cands: Candidate[] = [];
    try { cands = await fetchCandidatesForDate(lang, m, d); } catch { return; }
    if (cands.length > 0) {
      const infos = await fetchCommonsInfo(cands.map((c) => c.file));
      const kinds = await fetchWikidataKinds([...new Set(cands.map((c) => c.qid).filter(Boolean))]);
      const now = new Date().toISOString();
      for (const c of cands) {
        const info = infos.get(keyOfFile(c.file));
        if (!info || info.spoiler || !info.thumbUrl) continue;
        const r = await db.runAsync(
          `INSERT OR IGNORE INTO image_cards
             (id, lang, subject, text, year, category, file, remote_url, artist, license, license_url, page_url,
              sensitive, added_at, description, qid, klass, occupation)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [`${lang}:${keyOfFile(c.file)}`, lang, c.subject, c.text, c.year, c.category, c.file, info.thumbUrl,
            info.artist, info.license, info.licenseUrl, info.pageUrl, c.sensitive || info.sensitive ? 1 : 0, now,
            c.description, c.qid, kinds.get(c.qid)?.klass ?? '', kinds.get(c.qid)?.occ ?? ''],
        );
        added += r.changes;
      }
    }
    await db.runAsync('INSERT OR IGNORE INTO image_fetched_dates (date, lang) VALUES (?, ?)', [key, lang]);
  }));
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
      await backfillKinds(lang);
      // Réserve de fiches (texte seul) pour des leurres proches : quelques dates de plus.
      for (let extra = 0; extra < 3; extra++) {
        const db = await getDatabase();
        const rows = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM image_cards WHERE lang = ?', [lang]);
        if ((rows?.n ?? 0) >= META_TARGET) break;
        if ((await collectCards(lang)) === 0) break;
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
 * Images d'une partie, les moins jouées d'abord. `online` : toutes les fiches
 * connues, en commençant par celles qui ne sont pas téléchargées (la réserve
 * hors connexion reste intacte) ; sinon uniquement les fichiers présents.
 */
export async function drawImageCards(
  lang: WikiLang, count: number, online = false, safeOnly = false,
): Promise<GalleryCard[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM image_cards
      WHERE lang = ? ${online ? '' : 'AND local_path IS NOT NULL'} ${sensitiveClause(safeOnly)}
      ORDER BY played_count ASC, (local_path IS NULL) ${online ? 'DESC' : 'ASC'}, RANDOM() LIMIT ?`,
    [lang, count * 3],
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

/** Fiches jamais jouées et pas encore téléchargées (ce que les parties en ligne piochent). */
async function countFreshRemote(lang: WikiLang): Promise<number> {
  const db = await getDatabase();
  const r = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM image_cards
      WHERE lang = ? AND played_count = 0 AND local_path IS NULL ${sensitiveClause()}`,
    [lang],
  );
  return r?.n ?? 0;
}

/**
 * Télécharge les images en ligne d'une partie dans un cache temporaire (avec
 * l'identifiant de l'app, exigé par Wikimedia) : affichage immédiat pendant
 * la partie. En cas d'échec, l'image reste chargée depuis Internet.
 */
async function cacheLiveImages(cards: GalleryCard[]): Promise<GalleryCard[]> {
  if (!FileSystem.cacheDirectory) return cards;
  await FileSystem.deleteAsync(LIVE_DIR, { idempotent: true }).catch(() => {});
  await FileSystem.makeDirectoryAsync(LIVE_DIR, { intermediates: true }).catch(() => {});
  const out = [...cards];
  const queue = out.map((c, i) => ({ c, i })).filter(({ c }) => c.uri.startsWith('http'));
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const dest = `${LIVE_DIR}${hash(job.c.id)}.jpg`;
      try {
        const res = await FileSystem.downloadAsync(job.c.uri, dest, { headers: { 'User-Agent': USER_AGENT } });
        if (res.status === 200) out[job.i] = { ...job.c, uri: dest };
      } catch {}
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}

/**
 * Images d'une partie (seul, à deux ou en ligne).
 * En ligne : on pioche dans toutes les fiches connues, jamais jouées d'abord,
 * et de nouveaux jours de l'année sont explorés sur Wikipédia à chaque partie
 * (on attend seulement s'il ne reste presque plus de fiches neuves).
 * Hors connexion : la réserve téléchargée.
 */
export async function drawImagesForPlay(lang: WikiLang, count: number, safeOnly = false): Promise<GalleryCard[]> {
  const online = await isWikipediaReachable(lang);
  if (online) {
    const explore = collectCards(lang, 3).catch(() => 0);
    if ((await countFreshRemote(lang)) < count * 2) await withTimeout(explore, 8000, 0);
  }
  const cards = await drawImageCards(lang, count, online, safeOnly);
  return online ? withTimeout(cacheLiveImages(cards), 15000, cards) : cards;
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
/** Mots porteurs de sens d'une description (sans accents ni mots outils). */
const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'un', 'une', 'et', 'en', 'au', 'aux', 'of', 'the', 'and', 'in', 'an',
  'el', 'los', 'las', 'del', 'y', 've', 'bir', 'ile', 'que', 'qui', 'par', 'pour', 'sur', 'by', 'for', 'on', 'con', 'por']);
function tokens(text: string, lang: WikiLang): Set<string> {
  const t = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (lang === 'zh') {
    // Chinois : paires de caractères.
    const out = new Set<string>();
    for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
    return out;
  }
  return new Set(t.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !STOP.has(w)));
}
/** Nombre de mots d'un intitulé (caractères pour le chinois). */
function wordCount(s: string, lang: WikiLang): number {
  return lang === 'zh' ? Math.ceil(s.length / 2) : s.trim().split(/\s+/).length;
}
const HAS_NUMBER = /\d{2,}/;

/**
 * Intitulé affiché d'une proposition : sans la précision entre parenthèses de
 * Wikipédia (« François Ier (roi de France) »), qui distinguerait une seule
 * proposition des autres. Gardée seulement si deux propositions deviendraient
 * identiques.
 */
export function quizLabels(subjects: string[]): string[] {
  const short = subjects.map((s) => s.replace(/\s*[(（][^()（）]*[)）]\s*$/, '').trim() || s);
  const dup = (i: number) => short.some((x, j) => j !== i && x.toLowerCase() === short[i].toLowerCase());
  return short.map((x, i) => (dup(i) ? subjects[i] : x));
}

function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  a.forEach((w) => { if (b.has(w)) inter++; });
  return inter / (a.size + b.size - inter);
}

/**
 * Trois sujets « leurres » proches de la bonne réponse, pour que le choix
 * demande vraiment d'observer l'image :
 *   - même nature (Wikidata) : une personne contre des personnes, de même
 *     métier si possible ; une église contre des églises… ;
 *   - description Wikipédia proche (« écrivaine française », « sonde spatiale ») ;
 *   - même époque, même catégorie.
 */
export async function pickDistractors(card: GalleryCard, lang: WikiLang, n = 3): Promise<SubjectChoice[]> {
  const db = await getDatabase();
  const me = await db.getFirstAsync<{ description: string | null; klass: string | null; occupation: string | null }>(
    'SELECT description, klass, occupation FROM image_cards WHERE id = ?', [card.id],
  );
  const myTokens = tokens(`${me?.description ?? ''}`, lang);
  const myKlass = me?.klass ?? '';
  const myOcc = me?.occupation ?? '';
  const truthEra = eraOfYear(card.year);
  // Forme de la bonne réponse : les leurres doivent lui ressembler (longueur,
  // présence d'un nombre), sinon l'intrus se repère sans regarder l'image.
  const [mySubject] = quizLabels([card.subject]);
  const myWords = wordCount(mySubject, lang);
  const myHasNumber = HAS_NUMBER.test(mySubject);
  const myBareSubject = tokens(mySubject.replace(/\d+/g, ' '), lang);

  const pool = await db.getAllAsync<{ subject: string; year: number; category: string; description: string | null; klass: string | null; occupation: string | null }>(
    `SELECT subject, year, category, description, klass, occupation FROM image_cards
      WHERE lang = ? AND id <> ? ORDER BY RANDOM() LIMIT 400`,
    [lang, card.id],
  );
  const seen = new Set([card.subject.trim().toLowerCase()]);
  const scored: { subject: string; year: number; score: number }[] = [];
  for (const r of pool) {
    const k = r.subject.trim().toLowerCase();
    if (!k || seen.has(k) || r.subject.length > 90 || isDateLikeTitle(r.subject)) continue;
    // Même intitulé à l'année près (masquée en jeu) : impossible à départager.
    if (similarity(myBareSubject, tokens(quizLabels([r.subject])[0].replace(/\d+/g, ' '), lang)) >= 0.7) continue;
    seen.add(k);
    const sameKlass = !!myKlass && r.klass === myKlass;
    // Jamais une personne face à un lieu ou un objet (et inversement) : trop facile.
    const humanMismatch = !!myKlass && !!r.klass && ((myKlass === 'Q5') !== (r.klass === 'Q5'));
    const sameOcc = !!myOcc && r.occupation === myOcc;
    // Nature inconnue (fiche pas encore enrichie) : moins sûre, passe après les autres.
    const unknownKind = !!myKlass && !r.klass;
    const [label] = quizLabels([r.subject]);
    const shapeGap = Math.min(2, 0.5 * Math.abs(wordCount(label, lang) - myWords))
      + (HAS_NUMBER.test(label) !== myHasNumber ? 1.5 : 0);
    const score = (humanMismatch ? -6 : 0) + (unknownKind ? -1.5 : 0) - shapeGap
      + (sameOcc ? 4 : 0)
      + (sameKlass ? 3 : 0)
      + 4 * similarity(myTokens, tokens(r.description ?? '', lang))
      + (eraOfYear(r.year) === truthEra ? 2 : 0)
      + (Math.abs(r.year - card.year) <= 150 ? 1 : 0)
      + (r.category === card.category ? 0.5 : 0)
      + Math.random() * 0.6;
    scored.push({ subject: r.subject.trim(), year: r.year, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const out = scored.slice(0, n).map(({ subject, year }) => ({ subject, year }));
  // Réserve encore trop petite : titres d'événements de la même époque.
  if (out.length < n) {
    const more = await db.getAllAsync<{ title: string; year: number }>(
      `SELECT title, year FROM wiki_events WHERE lang = ? AND length(title) < 60
        ORDER BY (ABS(year - ?) <= 150) DESC, RANDOM() LIMIT 20`,
      [lang, card.year],
    );
    for (const r of more) {
      const k = r.title.trim().toLowerCase();
      if (out.length >= n) break;
      if (!k || seen.has(k) || isDateLikeTitle(r.title)) continue;
      seen.add(k);
      out.push({ subject: r.title.trim(), year: r.year });
    }
  }
  return out;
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

function assembleQuiz(card: GalleryCard, distractors: SubjectChoice[]): QuizData {
  const choices = [{ subject: card.subject, year: card.year }, ...distractors].sort(() => Math.random() - 0.5);
  return {
    choices,
    answer: choices.findIndex((c) => c.subject === card.subject),
    eraChoices: pickEraChoices(card.year),
  };
}

/** Propositions d'une manche de « Que montre l'image ? » (la bonne réponse mélangée aux leurres). */
export async function prepareQuiz(card: GalleryCard, lang: WikiLang): Promise<QuizData> {
  return assembleQuiz(card, await pickDistractors(card, lang, 3));
}

// ===== Leurres en ligne : articles « semblables » de Wikipédia =====

interface Similar { title: string; qid: string; description: string }

const LIST_TITLE_RE = /^(liste|list|lista|listesi|列表|portail|portal)\b/i;
const normTitle = (s: string) => quizLabels([s])[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[-\u2010\u2013_]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Articles que Wikipédia juge proches du sujet (recherche « morelike »), du plus proche au moins proche. */
async function fetchSimilarArticles(lang: WikiLang, title: string): Promise<Similar[]> {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2`
    + `&generator=search&gsrsearch=${encodeURIComponent(`morelike:${title}`)}&gsrnamespace=0&gsrlimit=30`
    + '&prop=pageprops|description&ppprop=wikibase_item';
  let pages: any[] = [];
  // Recherche coûteuse côté Wikipédia : parfois refusée quand le serveur est chargé, on réessaie une fois.
  for (let attempt = 0; attempt < 2 && pages.length === 0; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 700));
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
    if (!res.ok) continue;
    const data = await res.json();
    pages = data?.query?.pages ?? [];
  }
  return pages
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((p) => ({
      title: cleanText(String(p.title ?? '')),
      qid: /^Q\d+$/.test(String(p.pageprops?.wikibase_item ?? '')) ? String(p.pageprops.wikibase_item) : '',
      description: cleanText(String(p.description ?? '')),
    }))
    .filter((p) => p.title);
}

/**
 * Leurres de toutes les images d'une partie, choisis en ligne parmi les
 * articles proches (un film face à d'autres films du même genre, un roi face
 * à d'autres souverains…), puis triés par nature Wikidata : jamais une
 * personne face à un lieu, et rien qui pourrait aussi correspondre à l'image
 * sans être de même nature (l'acteur d'un film, par exemple).
 */
/** `fn` sur chaque élément, au plus `size` à la fois, résultats dans l'ordre. */
async function inPool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, lane));
  return out;
}

/** Identifiant Wikidata et description des articles demandés (une seule requête), par titre demandé. */
async function fetchArticleInfo(lang: WikiLang, titles: string[]): Promise<Map<string, Similar>> {
  const out = new Map<string, Similar>();
  const want = [...new Set(titles)].slice(0, 50);
  if (want.length === 0) return out;
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1`
    + `&titles=${encodeURIComponent(want.join('|'))}&prop=pageprops|description&ppprop=wikibase_item`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
  if (!res.ok) return out;
  const data = await res.json();
  // Titre demandé → titre final (normalisation puis redirection).
  const hop = new Map<string, string>();
  for (const n of [...(data?.query?.normalized ?? []), ...(data?.query?.redirects ?? [])]) hop.set(String(n.from), String(n.to));
  const byTitle = new Map<string, any>();
  for (const p of data?.query?.pages ?? []) byTitle.set(String(p.title), p);
  for (const t of want) {
    let final = t;
    for (let k = 0; k < 3 && hop.has(final); k++) final = hop.get(final)!;
    const p = byTitle.get(final);
    if (!p) continue;
    out.set(t, {
      title: final,
      qid: /^Q\d+$/.test(String(p.pageprops?.wikibase_item ?? '')) ? String(p.pageprops.wikibase_item) : '',
      description: cleanText(String(p.description ?? '')),
    });
  }
  return out;
}

/** Natures, natures parentes, métiers et auteurs (compositeur, peintre, écrivain, réalisateur, architecte). */
interface KindSets { classes: Set<string>; parents: Set<string>; occ: Set<string>; creators: Set<string> }

/**
 * Toutes les natures Wikidata de chaque élément (un sujet en a souvent
 * plusieurs : « train de luxe » et « train international »), leurs natures
 * parentes directes et les métiers des personnes.
 */
async function fetchKindSets(qids: string[]): Promise<Map<string, KindSets>> {
  const out = new Map<string, KindSets>();
  const batches: string[][] = [];
  for (let i = 0; i < qids.length; i += 60) batches.push(qids.slice(i, i + 60));
  const run = async (batch: string[]) => {
    const query = `SELECT ?item ?class ?parent ?occ ?creator WHERE { VALUES ?item { ${batch.map((q) => `wd:${q}`).join(' ')} }
      { ?item wdt:P31 ?class } UNION { ?item wdt:P31/wdt:P279 ?parent } UNION { ?item wdt:P106 ?occ }
      UNION { ?item wdt:P170|wdt:P86|wdt:P50|wdt:P57|wdt:P84 ?creator } }`;
    try {
      const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/sparql-results+json' },
      });
      if (!res.ok) return;
      const data = await res.json();
      const id = (v: any) => String(v?.value ?? '').split('/').pop() ?? '';
      for (const b of data?.results?.bindings ?? []) {
        const q = id(b.item);
        const cur = out.get(q) ?? { classes: new Set<string>(), parents: new Set<string>(), occ: new Set<string>(), creators: new Set<string>() };
        if (b.class) cur.classes.add(id(b.class));
        if (b.parent) cur.parents.add(id(b.parent));
        if (b.occ) cur.occ.add(id(b.occ));
        if (b.creator) cur.creators.add(id(b.creator));
        out.set(q, cur);
      }
    } catch {
      // Wikidata indisponible : la description servira seule
    }
  };
  for (let i = 0; i < batches.length; i += 3) await Promise.all(batches.slice(i, i + 3).map(run));
  return out;
}

const overlaps = (a: Set<string>, b: Set<string>) => { for (const x of a) if (b.has(x)) return true; return false; };

/**
 * Proximité de nature entre la bonne réponse et un candidat :
 * 3 = une nature en commun, 2 = natures parentes communes,
 * 1 = descriptions proches, 0 = rien de commun, -1 = personne face à non-personne.
 */
function kindLevel(a: KindSets | undefined, b: KindSets | undefined, descSim: number): number {
  if (a && b && a.classes.size > 0 && b.classes.size > 0) {
    if (a.classes.has('Q5') !== b.classes.has('Q5')) return -1;
    if (overlaps(a.classes, b.classes)) return 3;
    if (overlaps(a.parents, b.parents) || overlaps(a.classes, b.parents) || overlaps(a.parents, b.classes)) return 2;
  }
  return descSim >= 0.2 ? 1 : 0;
}

/**
 * Leurres de toutes les images d'une partie, choisis en ligne parmi les
 * articles que Wikipédia juge proches (un western face à d'autres westerns,
 * un train face à d'autres trains), puis filtrés par nature Wikidata : jamais
 * une personne face à un lieu, et rien de nature différente qui pourrait aussi
 * correspondre à l'image (l'acteur d'un film, la compagnie d'un train).
 */
async function onlineDistractors(cards: GalleryCard[], lang: WikiLang): Promise<SubjectChoice[][]> {
  const db = await getDatabase();
  const stored = await Promise.all(cards.map((c) => db.getFirstAsync<{ description: string | null; qid: string | null }>(
    'SELECT description, qid FROM image_cards WHERE id = ?', [c.id],
  )));
  const [selves, lists] = await Promise.all([
    fetchArticleInfo(lang, cards.map((c) => c.subject)).catch(() => new Map<string, Similar>()),
    inPool(cards, 4, (c) => fetchSimilarArticles(lang, c.subject).catch(() => [] as Similar[])),
  ]);
  // Fiches anciennes sans identifiant Wikidata : on prend celui de l'article.
  const metas = cards.map((c, i) => {
    const live = selves.get(c.subject);
    const qid = stored[i]?.qid && /^Q\d+$/.test(stored[i]!.qid!) ? stored[i]!.qid! : live?.qid ?? '';
    return { qid, description: stored[i]?.description || live?.description || '' };
  });
  const qids = new Set<string>();
  lists.forEach((l) => l.forEach((r) => { if (r.qid) qids.add(r.qid); }));
  metas.forEach((m) => { if (m?.qid && /^Q\d+$/.test(m.qid)) qids.add(m.qid); });
  // Wikidata lent ou saturé : on garde les articles proches, triés sans leur nature.
  const kinds = await withTimeout(fetchKindSets([...qids]), 5000, new Map<string, KindSets>());

  return cards.map((card, i) => {
    const meta = metas[i];
    const mine = meta?.qid ? kinds.get(meta.qid) : undefined;
    const myTokens = tokens(meta?.description ?? '', lang);
    const [myLabel] = quizLabels([card.subject]);
    const me = normTitle(card.subject);
    const myWords = wordCount(myLabel, lang);
    // Intitulé sans nombres : les années sont masquées pendant le jeu.
    const bare = (s: string) => tokens(quizLabels([s])[0].replace(/\d+/g, ' '), lang);
    const myBare = bare(card.subject);
    // Mots « de catégorie » (bataille, cathédrale, symphonie) : dans la description de la
    // bonne réponse ou dans beaucoup d'articles proches. Les autres mots de son nom sont
    // distinctifs (« Joconde ») : un candidat qui les reprend (une copie de la Joconde) est écarté.
    // Comparaison sur le radical : « Église » / « Églises », « catholique » / « catholicisme ».
    const stem = (w: string) => (lang === 'zh' ? w : w.slice(0, 6));
    const descStems = new Set([...myTokens].map(stem));
    const freq = new Map<string, number>();
    lists[i].forEach((r) => new Set([...bare(r.title)].map(stem)).forEach((w) => freq.set(w, (freq.get(w) ?? 0) + 1)));
    const generic = (w: string) => descStems.has(stem(w)) || (freq.get(stem(w)) ?? 0) >= lists[i].length * 0.4;
    const myDistinct = [...myBare].filter((w) => (lang === 'zh' || w.length >= 4) && !generic(w)).map(stem);
    const myHasNumber = HAS_NUMBER.test(myLabel);
    const seen = new Set([me]);
    const scored: { subject: string; level: number; score: number }[] = [];
    lists[i].forEach((r, rank) => {
      const n = normTitle(r.title);
      if (!n || seen.has(n) || n.includes(me) || me.includes(n)) return;
      if (r.title.length > 90 || isDateLikeTitle(r.title) || LIST_TITLE_RE.test(r.title)) return;
      seen.add(n);
      const theirs = kinds.get(r.qid);
      const descSim = similarity(myTokens, tokens(r.description, lang));
      const level = mine ? kindLevel(mine, theirs, descSim) : (descSim >= 0.2 ? 1 : 0);
      // Rien de commun : seulement parmi les articles les plus proches, et en dernier
      // (sujets abstraits : « Drainage agricole » face à « Zone humide »).
      if (level < 0 || (level === 0 && rank >= 12)) return;
      // Presque le même intitulé une fois l'année masquée (« réforme des retraites de ???? »
      // contre « projet de réforme des retraites de ???? ») : impossible à départager, écarté.
      const theirBare = bare(r.title);
      if (similarity(myBare, theirBare) >= 0.7) return;
      const theirStems = new Set([...theirBare].map(stem));
      if (myDistinct.some((w) => theirStems.has(w))) return;
      // Personnes : pas de proche portant le même nom (Pierre Curie pour Marie Curie),
      // qui pourrait figurer sur la même image.
      if (mine?.classes.has('Q5')) {
        const theirWords = tokens(quizLabels([r.title])[0], lang);
        const myWordsSet = tokens(myLabel, lang);
        let shared = false;
        theirWords.forEach((w) => { if ((lang === 'zh' || w.length >= 4) && myWordsSet.has(w)) shared = true; });
        if (shared) return;
      }
      // Même auteur (deux œuvres de Mozart face à un portrait de Mozart) : impossible à départager.
      if (mine && theirs && overlaps(mine.creators, theirs.creators)) return;
      const sameOcc = !!mine && !!theirs && overlaps(mine.occ, theirs.occ);
      const [label] = quizLabels([r.title]);
      const shapeGap = Math.min(2, 0.5 * Math.abs(wordCount(label, lang) - myWords))
        + (HAS_NUMBER.test(label) !== myHasNumber ? 1.5 : 0);
      const score = (sameOcc ? 3 : 0) + 3 * descSim + 2 * (1 - rank / 30) - shapeGap + Math.random() * 0.5;
      scored.push({ subject: r.title, level, score });
    });
    scored.sort((a, b) => b.level - a.level || b.score - a.score);
    return scored.slice(0, 3).map((x) => ({ subject: x.subject, year: card.year }));
  });
}

/**
 * Propositions de toutes les images d'une partie. En ligne : leurres proches
 * pris dans tout Wikipédia ; complétés (ou remplacés hors connexion) par la
 * réserve de fiches du téléphone.
 */
export async function prepareQuizzes(cards: GalleryCard[], lang: WikiLang): Promise<QuizData[]> {
  const online = await withTimeout(onlineDistractors(cards, lang).catch(() => null), 9000, null);
  return Promise.all(cards.map(async (card, i) => {
    const near = online?.[i] ?? [];
    if (near.length >= 3) return assembleQuiz(card, near);
    const taken = new Set([card.subject, ...near.map((d) => d.subject)].map(normTitle));
    const local = (await pickDistractors(card, lang, 6)).filter((d) => !taken.has(normTitle(d.subject)));
    return assembleQuiz(card, [...near, ...local].slice(0, 3));
  }));
}
