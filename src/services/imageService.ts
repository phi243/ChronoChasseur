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
 * 60 images jamais jouées (≈ 5 Mo), et on n'en conserve jamais plus de 160 par
 * langue (≈ 13 Mo) : les plus jouées sont supprimées en premier.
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
  USER_AGENT, feedUrl, mapCategory, pickMainPage, cleanText, isDateLikeTitle, type WikiLang,
} from './wikiEventsService';
import { showsSensitiveImages } from './settingsService';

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
    const category = mapCategory(`${subject} ${text}`);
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
  for (let i = 0; i < qids.length; i += 50) {
    const batch = qids.slice(i, i + 50);
    if (batch.length === 0) continue;
    const query = `SELECT ?item ?class ?occ WHERE { VALUES ?item { ${batch.map((q) => `wd:${q}`).join(' ')} }
      OPTIONAL { ?item wdt:P31 ?class } OPTIONAL { ?item wdt:P106 ?occ } }`;
    try {
      const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/sparql-results+json' },
      });
      if (!res.ok) continue;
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
  }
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
    seen.add(k);
    const sameKlass = !!myKlass && r.klass === myKlass;
    // Jamais une personne face à un lieu ou un objet (et inversement) : trop facile.
    const humanMismatch = !!myKlass && !!r.klass && ((myKlass === 'Q5') !== (r.klass === 'Q5'));
    const sameOcc = !!myOcc && r.occupation === myOcc;
    // Nature inconnue (fiche pas encore enrichie) : moins sûre, passe après les autres.
    const unknownKind = !!myKlass && !r.klass;
    const score = (humanMismatch ? -6 : 0) + (unknownKind ? -1.5 : 0)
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
