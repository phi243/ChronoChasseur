import { getDatabase } from '../database/init';
import { END_YEAR } from '../constants/game';
import { extractCountry } from '../utils/country';
import { getLanguagePref } from './settingsService';
import { localDateString } from '../utils/date';

/**
 * Service Wikipedia "On this day" — L16 (Sécurité Anti-Spoiler Renforcée)
 * * Ce service s'occupe de télécharger les événements historiques, de les classer,
 * de filtrer les fiches de basse qualité, et surtout de censurer rigoureusement
 * toute mention d'année, de siècle ou de date proche pouvant trahir la solution.
 */

/**
 * Wikimedia demande un User-Agent identifiant l'application et un moyen de
 * contact : https://meta.wikimedia.org/wiki/User-Agent_policy
 */
export const USER_AGENT = 'ChronoChasseur/1.7 (https://expo.dev/@drexaxm/ChronoChasseur)';

export type WikiLang = 'fr' | 'en' | 'es' | 'zh' | 'tr';

/**
 * Nombre de jours d'un mois « calendaire » (pour l'API « Ce jour-là ») :
 * on prend une année bissextile de référence pour inclure le 29 février.
 * Ce n'est PAS une limite sur les années des événements.
 */
const LEAP_REFERENCE_YEAR = 2000;
function daysInMonthAnyYear(month: number): number {
  return new Date(LEAP_REFERENCE_YEAR, month, 0).getDate();
}

export function feedUrl(lang: WikiLang, month: number, day: number): string {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `https://api.wikimedia.org/feed/v1/wikipedia/${lang}/onthisday/all/${mm}/${dd}`;
}

/** Attend `p` au plus `ms` millisecondes (le travail continue ensuite en arrière-plan). */
export function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const tm = setTimeout(() => resolve(fallback), ms);
    p.then((v) => { clearTimeout(tm); resolve(v); }, () => { clearTimeout(tm); resolve(fallback); });
  });
}

/** Wikipédia répond-il ? (test léger, abandonné au bout de quelques secondes) */
export async function isWikipediaReachable(lang: WikiLang, ms = 3500): Promise<boolean> {
  const ctrl = new AbortController();
  const tm = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(`${queryUrl(lang)}?action=query&meta=siteinfo&format=json`, {
      headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT },
      signal: ctrl.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(tm);
  }
}

function queryUrl(lang: WikiLang): string {
  return `https://${lang}.wikipedia.org/w/api.php`;
}

export interface WikiEvent {
  id: string;
  title: string;
  desc: string;
  year: number;
  category: string;
  difficulty: number;
  source: string;
  lang: WikiLang;
}

/**
 * Mapping enrichi de catégorie (multilingue : FR + EN + ES + TR + ZH).
 */
export function mapCategory(text: string): string {
  const t = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const has = (keywords: string[]) => keywords.some((k) => t.includes(k));

  if (has([
    'guerre', 'bataille', 'conflit', 'siege', 'invasion', 'revolution',
    "coup d'etat", 'massacre', 'genocide', 'attentat', 'bombarde',
    'armistice', 'traite de paix',
    'war', 'battle', 'conflict', 'siege', 'invasion', 'revolution',
    'coup', 'massacre', 'genocide', 'bomb', 'attack', 'armistice', 'peace treaty',
    'guerra', 'batalla', 'conflicto', 'asedio', 'invasion', 'revolucion',
    'golpe de estado', 'masacre', 'genocidio', 'atentado', 'bomba',
    'armisticio', 'tratado de paz',
    'savas', 'savaş', 'muharebe', 'kusatma', 'kuşatma', 'isgal', 'işgal',
    'devrim', 'darbe', 'katliam', 'soykirim', 'soykırım', 'saldiri', 'saldırı',
    'bombala', 'ateskes', 'ateşkes', 'baris antlasmasi', 'barış antlaşması',
    '战争', '战役', '冲突', '围攻', '入侵', '革命', '政变', '屠杀', '种族灭绝',
    '袭击', '轰炸', '停战', '和平条约',
  ])) return 'guerres';

  if (has([
    'seisme', 'tremblement de terre', 'tsunami', 'eruption', 'volcan',
    'ouragan', 'cyclone', 'inondation', 'incendie', 'naufrage',
    'catastrophe', 'epidemie', 'pandemie', 'famine',
    'earthquake', 'eruption', 'volcano', 'hurricane', 'flood',
    'fire', 'shipwreck', 'disaster', 'epidemic', 'pandemic',
    'terremoto', 'tsunami', 'erupcion', 'volcan', 'huracan', 'inundacion',
    'incendio', 'naufragio', 'catastrofe', 'epidemia', 'pandemia', 'hambruna',
    'deprem', 'tsunami', 'volkan', 'kasirga', 'kasırga', 'sel', 'yangin', 'yangın',
    'felaket', 'salgin', 'salgın', 'kitlik', 'kıtlık',
    '地震', '海啸', '火山', '飓风', '洪水', '火灾', '灾难', '瘟疫', '饥荒',
  ])) return 'desastre';

  if (has([
    'decouvert', 'invent', 'physicien', 'chimiste', 'mathemat',
    'astronom', 'biolog', 'medec', 'vaccin', 'theorie', 'brevet',
    'satellite', 'fusee', 'ordinateur', 'internet', 'science',
    'technologie', 'informatique',
    'discover', 'invent', 'physicist', 'chemist', 'mathemat',
    'astronom', 'biolog', 'medic', 'vaccine', 'theory', 'patent',
    'satellite', 'rocket', 'computer', 'technology',
    'descubri', 'invent', 'fisico', 'quimico', 'matematic',
    'astronom', 'biolog', 'medic', 'vacuna', 'teoria', 'patente',
    'satelite', 'cohete', 'ordenador', 'tecnologia',
    'kesif', 'keşif', 'icat', 'fizikci', 'fizikçi', 'kimyager',
    'matematik', 'astronom', 'biyolog', 'doktor', 'asi', 'aşı',
    'teori', 'patent', 'uydu', 'roket', 'bilgisayar', 'teknoloji',
    '发现', '发明', '物理', '化学', '数学', '天文', '生物', '医学', '疫苗',
    '理论', '专利', '卫星', '火箭', '电脑', '互联网', '科学', '技术',
  ])) return 'science';

  if (has([
    'eglise', 'pape', 'concile', 'religion', 'cathedrale',
    'monastere', 'islam', 'mahomet', 'mosquee', 'temple', 'bouddh',
    'protestant', 'catholique', 'reforme', 'inquisition', 'croisade',
    'church', 'pope', 'religion', 'cathedral', 'monastery',
    'islam', 'muhammad', 'mosque', 'temple', 'buddh',
    'protestant', 'catholic', 'reformation', 'inquisition', 'crusade',
    'iglesia', 'papa', 'religion', 'catedral', 'monasterio',
    'mezquita', 'templo', 'budis', 'protestante', 'catolic', 'cruzada',
    'kilise', 'papa', 'din', 'katedral', 'manastir', 'manastır',
    'cami', 'tapinak', 'tapınak', 'budist', 'protestan', 'katolik',
    'hacli', 'haçlı',
    '教堂', '教皇', '宗教', '大教堂', '修道院', '伊斯兰', '清真寺',
    '寺庙', '佛教', '新教', '天主教', '宗教改革', '十字军',
  ])) return 'religion';

  if (has([
    'peintre', 'peinture', 'tableau', 'sculpture', 'roman',
    'poesie', 'poete', 'compositeur', 'musique', 'opera',
    'symphonie', 'film', 'realisateur', 'cinema', 'theatre',
    'litterature', 'philosophe',
    'painter', 'painting', 'sculpture', 'novel', 'poetry', 'poet',
    'composer', 'music', 'opera', 'symphony', 'film', 'director',
    'cinema', 'theater', 'theatre', 'literature', 'philosopher',
    'pintor', 'pintura', 'escultura', 'novela', 'poesia', 'poeta',
    'compositor', 'musica', 'pelicula', 'cine', 'teatro', 'literatura',
    'filosofo',
    'ressam', 'resim', 'heykel', 'roman', 'siir', 'şiir',
    'sair', 'şair', 'besteci', 'muzik', 'müzik', 'sinema', 'tiyatro',
    'edebiyat', 'filozof',
    '画家', '绘画', '雕塑', '小说', '诗', '诗人', '作曲家', '音乐',
    '歌剧', '电影', '导演', '戏剧', '文学', '哲学',
  ])) return 'art';

  if (has([
    'olympi', 'jeux olympiques', 'champion', 'coupe du monde',
    'tournoi', 'football', 'rugby', 'tennis', 'cyclisme',
    "medaille d'or", 'finale', 'record du monde',
    'olympic', 'championship', 'world cup', 'tournament', 'football',
    'soccer', 'rugby', 'tennis', 'cycling', 'gold medal', 'world record',
    'olimpic', 'campeon', 'copa del mundo', 'torneo', 'futbol', 'medalla de oro',
    'olimpiyat', 'sampiyon', 'şampiyon', 'dunya kupasi', 'dünya kupası',
    'futbol', 'tenis', 'altin madalya', 'altın madalya',
    '奥运', '冠军', '世界杯', '锦标赛', '足球', '橄榄球', '网球', '金牌',
  ])) return 'sport';

  if (has([
    'explor', 'expedition', 'traversee', 'navigateur', 'circumnavig',
    'voyage', 'continent', 'pole nord', 'pole sud', 'mont everest',
    'lune', 'mars',
    'exploration', 'expedition', 'navigator', 'voyage', 'discoverer',
    'continent', 'north pole', 'south pole', 'everest', 'moon landing',
    'exploracion', 'expedicion', 'navegante', 'viaje', 'continente',
    'polo norte', 'polo sur', 'luna', 'marte',
    'kasif', 'keşif', 'sefer', 'denizci', 'yolculuk', 'kita', 'kıta',
    'kuzey kutbu', 'guney kutbu', 'güney kutbu', 'ay',
    '探险', '远征', '航海', '航行', '探险家', '大陆', '北极', '南极', '登月',
  ])) return 'exploration';

  if (has([
    'economie', 'commerce', 'marche', 'krach', 'monnaie',
    'banque', 'inflation', 'industriel', 'usine', 'syndicat',
    'greve', 'capital',
    'economy', 'trade', 'market', 'crash', 'currency', 'bank',
    'inflation', 'industrial', 'factory', 'union', 'strike',
    'economia', 'comercio', 'mercado', 'crack', 'moneda', 'banco',
    'inflacion', 'industrial', 'fabrica', 'sindicato', 'huelga',
    'ekonomi', 'ticaret', 'pazar', 'borsa', 'para birimi', 'banka',
    'enflasyon', 'fabrika', 'sendika', 'grev',
    '经济', '贸易', '市场', '崩盘', '货币', '银行', '通货膨胀',
    '工业', '工厂', '工会', '罢工',
  ])) return 'economie';

  return 'politique';
}

function estimateDifficulty(year: number): number {
  if (year < 0) return 5;
  if (year < 1500) return 4;
  if (year < 1800) return 3;
  if (year < 1950) return 2;
  return 2;
}

export function cleanText(raw: string): string {
  let t = raw.trim();
  if (!t) return t;
  t = t.replace(/\s+/g, ' ');
  t = t.replace(/[.,;:\s]+$/, '');
  if (t.length > 0) t = t.charAt(0).toUpperCase() + t.slice(1);
  return t;
}

function makeShortTitle(text: string, lang: WikiLang): string {
  const cleaned = cleanText(text);
  if (lang === 'zh') {
    if (cleaned.length <= 35) return cleaned;
    return cleaned.substring(0, 35) + '…';
  }
  if (cleaned.length <= 70) return cleaned;
  const truncated = cleaned.substring(0, 70);
  const lastSpace = truncated.lastIndexOf(' ');
  if (lastSpace > 30) return cleaned.substring(0, lastSpace) + '…';
  return truncated + '…';
}

function normalize(s: string): string {
  return s.trim().toLowerCase()
    .replace(/[.,;:!?…\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/*
 * Masquage des dates : le texte est stocké INTACT. Les indices de date sont
 * remplacés par « ???? » uniquement à l'affichage de la carte pendant la
 * partie (cf. utils/spoiler.ts → maskYearHints), puis le texte complet est
 * visible dans le détail après la réponse.
 */

/**
 * L15-HF2 — Enrichit les titres trop courts.
 */
export function enrichTitle(title: string, desc: string): string {
  const t = (title || '').trim();
  if (!t) return t;
  const words = t.split(/\s+/).filter(Boolean);
  if (t.length >= 22 || words.length >= 4) return t;
  if (!desc) return t;

  const cleanDesc = desc.trim().replace(/^[«"'“‘\s]+/, '');
  if (cleanDesc.length < 8) return t;

  const TARGET = 38;
  const SLICE  = TARGET + 14;
  let head = cleanDesc.substring(0, SLICE);

  const earlyEnd = head.search(/[.!?](?:\s|$)/);
  if (earlyEnd >= 12 && earlyEnd <= TARGET + 4) {
    head = head.substring(0, earlyEnd);
  } else if (head.length > TARGET) {
    const lastSpace = head.lastIndexOf(' ', TARGET);
    if (lastSpace > 10) {
      head = head.substring(0, lastSpace);
    } else {
      head = head.substring(0, TARGET);
    }
    head += '…';
  }

  head = head.replace(/[,;:–—\-]+\s*$/, '').trim();
  if (head.length < 6) return t;

  if (head.toLowerCase().includes(t.toLowerCase())) return t;

  const cap = head.charAt(0).toUpperCase() + head.slice(1);
  return `${t} — ${cap}`;
}

function isObscureBirthOrDeath(title: string, desc: string, lang: WikiLang): boolean {
  const t = normalize(title);
  const d = desc.trim();
  const minLong = lang === 'zh' ? 100 : 250;
  if (d.length >= minLong) return false;

  const patterns = [
    /^naissance de /, /^naissance d'/,
    /^mort de /, /^mort d'/, /^deces de /, /^deces d'/,
    /^birth of /, /^death of /,
    /^nacimiento de /, /^nacimiento d'/,
    /^muerte de /, /^muerte d'/, /^fallecimiento /,
    /^dogum$/, /^doğum/, /^olum$/, /^ölüm/,
    /出生$/, /逝世$/, /去世$/, /诞生$/,
  ];
  for (const p of patterns) {
    if (p.test(t)) return true;
  }
  return false;
}

function isLowQuality(title: string, desc: string, lang: WikiLang): boolean {
  const minDesc  = lang === 'zh' ? 80 : 150;
  const minTitle = lang === 'zh' ? 2  : 4;
  if (!title || title.trim().length < minTitle) return true;
  if (!desc || desc.trim().length < minDesc) return true;
  const t = normalize(title);
  const d = normalize(desc);
  if (!t || !d) return true;
  if (t === d) return true;
  if (d.startsWith(t) && d.length - t.length < 30) return true;
  if (isObscureBirthOrDeath(title, desc, lang)) return true;
  return false;
}

async function fetchFullArticleExtract(
  lang: WikiLang,
  pageTitle: string,
): Promise<string | null> {
  try {
    const url =
      `${queryUrl(lang)}?action=query&format=json` +
      `&prop=extracts&explaintext=1&exsentences=20` +
      `&redirects=1` +
      `&titles=${encodeURIComponent(pageTitle)}` +
      `&origin=*`;
    const r = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Api-User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!r.ok) return null;
    const data = await r.json();
    const pages = data?.query?.pages;
    if (!pages || typeof pages !== 'object') return null;
    const keys = Object.keys(pages);
    if (keys.length === 0) return null;
    const first = pages[keys[0]];
    if (!first || typeof first.extract !== 'string') return null;
    const extract = first.extract.trim();
    const minLen = lang === 'zh' ? 80 : 200;
    if (extract.length < minLen) return null;
    return extract;
  } catch {
    return null;
  }
}

/**
 * Titre de page Wikipédia qui n'est qu'une date (« 1789 », « 0s », « AD 9 »,
 * « 44 av. J.-C. », « 1789 en France », « 1780年 »…). Ces pages ne décrivent pas
 * l'événement et leur titre / résumé donnent la réponse : on les ignore.
 */
export function isDateLikeTitle(title: string | null | undefined): boolean {
  if (!title) return false;
  const t = title.replace(/_/g, ' ').trim();
  return /^(?:(?:AD|BC|BCE|CE)\s*)?\d{1,4}\s*(?:s|'s|’s|年代?|av\.?\s*J\.?-?C\.?|BC|BCE|AD|a\.\s*C\.|d\.\s*C\.)?(?:\s+(?:en|in|na|em|im)\b.*)?$/iu.test(t)
    || /^(?:années|anni|años|decade of the)\s+\d/i.test(t)
    || /^\d{1,2}(?:e|er|ème|ᵉ|th|st|nd|rd|\.)?\s*(?:siècle|century|siglo|yüzyıl)/iu.test(t)
    || /^siglo\s+[IVXLC]+$/i.test(t);
}

export function pickMainPage(evt: any): any | null {
  const pages = Array.isArray(evt?.pages) ? evt.pages : [];
  return pages.find((p: any) => !isDateLikeTitle(p?.normalizedtitle ?? p?.title)) ?? null;
}

function buildBasicEvent(
  evt: any,
  text: string,
  lang: WikiLang,
): { title: string; desc: string; pageTitle: string | null } | null {
  const mainPage = pickMainPage(evt);

  const rawPageTitle: string | null =
    (typeof mainPage?.normalizedtitle === 'string' && mainPage.normalizedtitle) ||
    (typeof mainPage?.title === 'string' && mainPage.title.replace(/_/g, ' ')) ||
    null;
  const pageTitle = rawPageTitle ? cleanText(rawPageTitle) : null;

  const rawExtract: string | null =
    (typeof mainPage?.extract === 'string' && mainPage.extract.trim().length > 0)
      ? mainPage.extract.trim()
      : null;

  let title: string;
  let desc: string;

  if (pageTitle && pageTitle.length >= 2 && pageTitle.length <= 100) {
    title = pageTitle;
    desc = text;
    if (rawExtract && normalize(rawExtract) !== normalize(text)) {
      desc = `${text}\n\n${rawExtract}`;
    }
    return { title, desc, pageTitle };
  }

  const sepIdx = text.indexOf(' – ');
  if (sepIdx > 8 && sepIdx < text.length - 20) {
    title = cleanText(text.substring(0, sepIdx));
    desc = text;
    if (rawExtract && normalize(rawExtract) !== normalize(text)) {
      desc = `${text}\n\n${rawExtract}`;
    }
    return { title, desc, pageTitle: null };
  }

  title = makeShortTitle(text, lang);
  desc = text;
  if (rawExtract && normalize(rawExtract) !== normalize(text)) {
    desc = `${text}\n\n${rawExtract}`;
  }
  return { title, desc, pageTitle: null };
}

async function fetchEventsForDateAndLang(
  month: number,
  day: number,
  lang: WikiLang,
): Promise<WikiEvent[]> {
  try {
    const response = await fetch(feedUrl(lang, month, day), {
      headers: {
        'User-Agent': USER_AGENT,
        'Api-User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!response.ok) return [];
    const data = await response.json();
    const allEvents = data?.events ?? [];

    const out: WikiEvent[] = [];
    let secondaryFetches = 0;

    for (let i = 0; i < allEvents.length; i++) {
      const evt = allEvents[i];
      const year: number | undefined = typeof evt?.year === 'number' ? evt.year : undefined;
      if (year === undefined) continue;
      if (year > END_YEAR) continue;

      const text: string = typeof evt?.text === 'string' ? evt.text.trim() : '';
      if (!text || text.length < 8) continue;

      const built = buildBasicEvent(evt, text, lang);
      if (!built) continue;

      let { title, desc, pageTitle } = built;

      const shortDesc = desc.length < (lang === 'zh' ? 100 : 250);
      if (pageTitle && shortDesc && secondaryFetches < 8) {
        secondaryFetches++;
        const fullExtract = await fetchFullArticleExtract(lang, pageTitle);
        if (fullExtract && fullExtract.length > desc.length) {
          desc = `${text}\n\n${fullExtract}`;
        }
        await new Promise((r) => setTimeout(r, 150));
      }

      let truncated = desc;
      if (truncated.length > 3000) truncated = truncated.substring(0, 3000) + '…';

      const category = mapCategory(title + ' ' + truncated);
      const finalTitle = enrichTitle(title, truncated);
      const finalDesc = truncated;

      if (isLowQuality(finalTitle, finalDesc, lang)) continue;

      const mainPage = pickMainPage(evt);
      const sourceUrl: string =
        (mainPage?.content_urls?.desktop?.page) ||
        (mainPage?.content_urls?.mobile?.page) ||
        `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(pageTitle ?? finalTitle)}`;

      const baseId =
        (mainPage?.title && typeof mainPage.title === 'string' ? mainPage.title : finalTitle) +
        '#' + year;
      const id = `${lang}-${baseId}`.substring(0, 200);

      out.push({
        id,
        title: finalTitle,
        desc: finalDesc,
        year,
        category,
        difficulty: estimateDifficulty(year),
        source: sourceUrl,
        lang,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function storeWikiEvents(events: WikiEvent[]): Promise<void> {
  if (events.length === 0) return;
  const db = await getDatabase();
  const today = localDateString();
  await db.withTransactionAsync(async () => {
    for (const ev of events) {
      await db.runAsync(
        `INSERT OR REPLACE INTO wiki_events
          (id, title, desc, year, category, difficulty, source, fetched_date, lang)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          ev.id, ev.title, ev.desc, ev.year, ev.category, ev.difficulty,
          ev.source, today, ev.lang,
        ],
      );
    }
  });
}

/**
 * Version de l'algorithme de nettoyage (enrichTitle / isLowQuality).
 * Incrémenter quand ces fonctions changent : le nettoyage complet de la base
 * est alors rejoué une seule fois au lancement suivant, puis plus jamais.
 */
const CLEANUP_VERSION = '3';
const CLEANUP_SETTING_KEY = 'wiki_cleanup_version';

let _cleanupPromise: Promise<void> | null = null;
function cleanupBadWikiEvents(): Promise<void> {
  if (!_cleanupPromise) _cleanupPromise = runCleanup().catch(() => {});
  return _cleanupPromise;
}

async function runCleanup(): Promise<void> {
  const db = await getDatabase();
  const done = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?', [CLEANUP_SETTING_KEY],
  );
  if (done?.value === CLEANUP_VERSION) return;

  const rows = await db.getAllAsync<{ id: string; title: string; desc: string; year: number; lang: string }>(
    `SELECT id, title, desc, year, lang FROM wiki_events`,
  );
  const toDelete: string[] = [];
  const toUpdate: Array<{ id: string; title: string; desc: string }> = [];
  for (const row of rows) {
    const desc = row.desc ?? '';
    const enrichedTitle = enrichTitle(row.title, desc);
    // Événements rattachés à une page « année / décennie » (titre « 0s — … ») :
    // leur titre et leur texte révèlent la date → supprimés.
    if (isDateLikeTitle(row.title.split(' — ')[0])) { toDelete.push(row.id); continue; }
    if (isLowQuality(enrichedTitle, desc, (row.lang as WikiLang) || 'fr')) {
      toDelete.push(row.id);
    } else if (enrichedTitle !== row.title) {
      toUpdate.push({ id: row.id, title: enrichedTitle, desc });
    }
  }
  await db.withTransactionAsync(async () => {
    for (const id of toDelete) {
      await db.runAsync(`DELETE FROM wiki_events WHERE id = ?`, [id]);
    }
    for (const u of toUpdate) {
      await db.runAsync(
        `UPDATE wiki_events SET title = ?, desc = ? WHERE id = ?`,
        [u.title, u.desc, u.id],
      );
    }
    await db.runAsync(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [CLEANUP_SETTING_KEY, CLEANUP_VERSION],
    );
  });
}

export async function countAvailableEvents(
  lang: WikiLang | 'all' = getLanguagePref(),
): Promise<number> {
  const db = await getDatabase();
  if (lang === 'all') {
    const r = await db.getFirstAsync<{ c: number }>(
      'SELECT COUNT(*) as c FROM wiki_events',
    );
    return r?.c ?? 0;
  }
  const r = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM wiki_events WHERE lang = ?',
    [lang],
  );
  return r?.c ?? 0;
}

/** Nombre total d'événements jouables : base intégrée + Wikipédia dans cette langue. */
export async function countPlayableEvents(lang: WikiLang = getLanguagePref()): Promise<number> {
  const db = await getDatabase();
  const local = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) as c FROM events');
  return (local?.c ?? 0) + (await countAvailableEvents(lang));
}

export async function countAvailableEventsForLang(lang: WikiLang): Promise<number> {
  return countAvailableEvents(lang);
}

export async function ensureEnoughEvents(
  targetCount = 2000,
  onProgress?: (count: number) => void,
  lang: WikiLang = getLanguagePref(),
): Promise<void> {
  return ensureEnoughEventsForLang(lang, targetCount, onProgress);
}

/**
 * Téléchargements en cours, par langue. Évite que l'accueil, les réglages et
 * le démarrage lancent en parallèle le même téléchargement (requêtes en double).
 */
const _inFlight = new Map<WikiLang, Promise<void>>();

export function ensureEnoughEventsForLang(
  lang: WikiLang,
  targetCount = 400,
  onProgress?: (count: number) => void,
): Promise<void> {
  const running = _inFlight.get(lang);
  if (running) return running;
  const p = fillEventsForLang(lang, targetCount, onProgress)
    .finally(() => { _inFlight.delete(lang); });
  _inFlight.set(lang, p);
  return p;
}

async function fillEventsForLang(
  lang: WikiLang,
  targetCount: number,
  onProgress?: (count: number) => void,
): Promise<void> {
  const db = await getDatabase();
  await cleanupBadWikiEvents();

  const current = await countAvailableEvents(lang);
  if (current >= targetCount) return;

  const needed = targetCount - current;
  const daysToFetch = Math.max(1, Math.ceil(needed / 8));
  const dates = await pickUnfetchedDates(lang, daysToFetch);

  let fetched = 0;
  for (const dateStr of dates) {
    const [month, day] = dateStr.split('-').map(Number);
    const events = await fetchEventsForDateAndLang(month, day, lang);
    await storeWikiEvents(events);
    await db.runAsync(
      'INSERT OR IGNORE INTO fetched_dates_lang (date, lang) VALUES (?, ?)',
      [dateStr, lang],
    );
    fetched += events.length;
    onProgress?.(current + fetched);
    await new Promise((r) => setTimeout(r, 300));
  }
}

/** Jours de l'année (« M-J ») jamais explorés dans cette langue, au hasard. */
async function pickUnfetchedDates(lang: WikiLang, n: number): Promise<Set<string>> {
  const db = await getDatabase();
  const fetchedRows = await db.getAllAsync<{ date: string }>(
    'SELECT date FROM fetched_dates_lang WHERE lang = ?',
    [lang],
  );
  const fetchedSet = new Set(fetchedRows.map((r) => r.date));
  if (lang === 'fr') {
    try {
      const legacy = await db.getAllAsync<{ date: string }>('SELECT date FROM fetched_dates');
      for (const row of legacy) fetchedSet.add(row.date);
    } catch {}
  }
  const free: string[] = [];
  for (let month = 1; month <= 12; month++) {
    for (let day = 1; day <= daysInMonthAnyYear(month); day++) {
      const key = `${month}-${day}`;
      if (!fetchedSet.has(key)) free.push(key);
    }
  }
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [free[i], free[j]] = [free[j], free[i]];
  }
  return new Set(free.slice(0, n));
}

/**
 * Événements Wikipédia jamais joués gardés en réserve, par langue. Ils servent
 * hors connexion ; en ligne, chaque partie en ajoute de nouveaux (voir
 * `freshenEvents`). Les événements déjà joués restent (Encyclopédie, Révision).
 */
const UNPLAYED_RESERVE = 2500;

export async function countUnplayedEvents(lang: WikiLang): Promise<number> {
  const db = await getDatabase();
  const r = await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) AS c FROM wiki_events w
      WHERE w.lang = ?
        AND NOT EXISTS (SELECT 1 FROM event_history h WHERE h.event_source = 'wiki' AND h.event_id = w.id)`,
    [lang],
  );
  return r?.c ?? 0;
}

/**
 * Va chercher sur Wikipédia quelques jours de l'année encore jamais explorés,
 * pour que les parties en ligne puisent dans tout le contenu « Ce jour-là »
 * et pas seulement dans ce qui est déjà sur le téléphone.
 */
async function topUpEvents(lang: WikiLang, maxDates: number): Promise<number> {
  if ((await countUnplayedEvents(lang)) >= UNPLAYED_RESERVE) return 0;
  const db = await getDatabase();
  let added = 0;
  for (const dateStr of await pickUnfetchedDates(lang, maxDates)) {
    const [month, day] = dateStr.split('-').map(Number);
    const events = await fetchEventsForDateAndLang(month, day, lang);
    if (events.length === 0) continue; // hors connexion ou réponse vide : on réessaiera
    await storeWikiEvents(events);
    await db.runAsync('INSERT OR IGNORE INTO fetched_dates_lang (date, lang) VALUES (?, ?)', [dateStr, lang]);
    added += events.length;
  }
  return added;
}

let lastFreshen = 0;

/**
 * À chaque partie (au plus une fois par minute), en arrière-plan : de nouveaux
 * événements arrivent de Wikipédia si le téléphone est en ligne. Sans effet
 * hors connexion.
 */
export function freshenEvents(lang: WikiLang = getLanguagePref() as WikiLang, maxDates = 2): void {
  const now = Date.now();
  if (now - lastFreshen < 60_000 || _inFlight.has(lang)) return;
  lastFreshen = now;
  const p = topUpEvents(lang, maxDates).then(() => {}).catch(() => {})
    .finally(() => { _inFlight.delete(lang); });
  _inFlight.set(lang, p);
}

export async function forceFetchMore(
  daysToFetch = 50,
  onProgress?: (count: number) => void,
  lang: WikiLang = getLanguagePref(),
): Promise<{ added: number; totalNow: number }> {
  return forceFetchMoreForLang(lang, daysToFetch, onProgress);
}

export async function forceFetchMoreForLang(
  lang: WikiLang,
  daysToFetch = 50,
  onProgress?: (count: number) => void,
): Promise<{ added: number; totalNow: number }> {
  const db = await getDatabase();
  await cleanupBadWikiEvents();

  const fetchedRows = await db.getAllAsync<{ date: string }>(
    'SELECT date FROM fetched_dates_lang WHERE lang = ?',
    [lang],
  );
  const fetchedSet = new Set(fetchedRows.map((r) => r.date));

  let attempts = 0;
  const maxAttempts = daysToFetch * 12;
  const dates = new Set<string>();
  while (dates.size < daysToFetch && attempts < maxAttempts) {
    const month = Math.floor(Math.random() * 12) + 1;
    const maxDay = daysInMonthAnyYear(month);
    const day = Math.floor(Math.random() * maxDay) + 1;
    const dateStr = `${month}-${day}`;
    if (!fetchedSet.has(dateStr)) dates.add(dateStr);
    attempts++;
  }

  if (dates.size === 0) {
    while (dates.size < Math.min(20, daysToFetch)) {
      const month = Math.floor(Math.random() * 12) + 1;
      const maxDay = daysInMonthAnyYear(month);
      const day = Math.floor(Math.random() * maxDay) + 1;
      dates.add(`${month}-${day}`);
    }
  }

  let added = 0;
  for (const dateStr of dates) {
    const [month, day] = dateStr.split('-').map(Number);
    const events = await fetchEventsForDateAndLang(month, day, lang);
    await storeWikiEvents(events);
    await db.runAsync(
      'INSERT OR IGNORE INTO fetched_dates_lang (date, lang) VALUES (?, ?)',
      [dateStr, lang],
    );
    added += events.length;
    onProgress?.(added);
    await new Promise((r) => setTimeout(r, 250));
  }

  const totalNow = await countAvailableEvents(lang);
  return { added, totalNow };
}

export async function loadMoreEventsForCountry(
  lang: WikiLang,
  countryKey: string,
  minMatches = 8,
  maxDaysTried = 80,
  onProgress?: (info: { daysTried: number; matched: number }) => void,
): Promise<{ added: number; matched: number; daysTried: number; totalNow: number }> {
  const db = await getDatabase();
  await cleanupBadWikiEvents();

  const fetchedRows = await db.getAllAsync<{ date: string }>(
    'SELECT date FROM fetched_dates_lang WHERE lang = ?',
    [lang],
  );
  const fetchedSet = new Set(fetchedRows.map((r) => r.date));

  let matched = await countEventsForCountry(lang, countryKey);
  let added = 0;
  let daysTried = 0;

  while (matched < minMatches && daysTried < maxDaysTried) {
    let dateStr: string | null = null;
    for (let i = 0; i < 20; i++) {
      const month = Math.floor(Math.random() * 12) + 1;
      const maxDay = daysInMonthAnyYear(month);
      const day = Math.floor(Math.random() * maxDay) + 1;
      const candidate = `${month}-${day}`;
      if (!fetchedSet.has(candidate)) {
        dateStr = candidate;
        fetchedSet.add(candidate);
        break;
      }
    }
    if (!dateStr) {
      const month = Math.floor(Math.random() * 12) + 1;
      const maxDay = daysInMonthAnyYear(month);
      const day = Math.floor(Math.random() * maxDay) + 1;
      dateStr = `${month}-${day}`;
    }

    const [month, day] = dateStr.split('-').map(Number);
    const events = await fetchEventsForDateAndLang(month, day, lang);
    await storeWikiEvents(events);
    await db.runAsync(
      'INSERT OR IGNORE INTO fetched_dates_lang (date, lang) VALUES (?, ?)',
      [dateStr, lang],
    );
    added += events.length;
    daysTried += 1;

    for (const ev of events) {
      const ck = extractCountry(`${ev.title} ${ev.desc}`);
      if (ck === countryKey) matched += 1;
    }
    onProgress?.({ daysTried, matched });

    await new Promise((r) => setTimeout(r, 250));
  }

  const totalNow = await countAvailableEvents(lang);
  return { added, matched, daysTried, totalNow };
}

async function countEventsForCountry(
  lang: WikiLang,
  countryKey: string,
): Promise<number> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ title: string; desc: string }>(
    'SELECT title, desc FROM wiki_events WHERE lang = ?',
    [lang],
  );
  let n = 0;
  for (const r of rows) {
    if (extractCountry(`${r.title ?? ''} ${r.desc ?? ''}`) === countryKey) n++;
  }
  return n;
}

function seededRandom(sourceSeed: number): () => number {
  let s = sourceSeed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

function dateSeed(year: number, month: number, day: number): number {
  return year * 10000 + month * 100 + day;
}

export const DAILY_CHALLENGE_SIZE = 7;

/** Événement du défi quotidien (garde la référence vers l'événement d'origine). */
export interface DailyEvent {
  id: string;
  title: string;
  desc: string;
  year: number;
  category: string;
  difficulty: number;
  source: string;
  _source: 'local' | 'wiki';
}

/**
 * Identifiant d'une ligne `daily_events` : `jour|langue|position|source:id`.
 * La position garantit l'unicité dans la journée ; la référence d'origine
 * permet d'enregistrer l'historique / la révision sur le bon événement.
 */
function dailyRowId(today: string, lang: WikiLang, index: number, source: 'local' | 'wiki', id: string): string {
  return `${today}|${lang}|${index}|${source}:${id}`;
}

function parseDailyRowId(rowId: string): { source: 'local' | 'wiki'; id: string } | null {
  const parts = rowId.split('|');
  if (parts.length < 4) return null;
  const ref = parts.slice(3).join('|');
  const sep = ref.indexOf(':');
  if (sep <= 0) return null;
  const source = ref.substring(0, sep);
  if (source !== 'local' && source !== 'wiki') return null;
  return { source, id: ref.substring(sep + 1) };
}

/**
 * Les 7 événements du défi du jour. Tirés au sort avec une graine basée sur
 * la date, puis mémorisés dans `daily_events` : le défi ne change plus de la
 * journée, même si de nouveaux événements sont téléchargés entre-temps.
 */
export async function fetchTodayChallenge(
  lang: WikiLang = getLanguagePref(),
): Promise<DailyEvent[]> {
  const db = await getDatabase();
  const now = new Date();
  const today = localDateString(now);
  const prefix = `${today}|${lang}|`;

  const cached = await db.getAllAsync<{
    id: string; title: string; desc: string; year: number;
    category: string; difficulty: number; source: string;
  }>(
    `SELECT id, title, desc, year, category, difficulty, source
     FROM daily_events WHERE date = ? AND lang = ? AND id LIKE ?
     ORDER BY id`,
    [today, lang, `${prefix}%`],
  );
  if (cached.length >= DAILY_CHALLENGE_SIZE) {
    return cached.slice(0, DAILY_CHALLENGE_SIZE).map((r) => {
      const ref = parseDailyRowId(r.id);
      return {
        id: ref?.id ?? r.id,
        _source: ref?.source ?? 'local',
        title: r.title, desc: r.desc, year: r.year,
        category: r.category, difficulty: r.difficulty, source: r.source ?? '',
      };
    });
  }

  const rand = seededRandom(dateSeed(now.getFullYear(), now.getMonth() + 1, now.getDate()));

  const localIds = await db.getAllAsync<{ id: number }>('SELECT id FROM events ORDER BY id');
  const wikiIds = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM wiki_events WHERE lang = ? ORDER BY id',
    [lang],
  );

  const allEntries: { id: string; source: 'local' | 'wiki' }[] = [
    ...localIds.map((e) => ({ id: String(e.id), source: 'local' as const })),
    ...wikiIds.map((e) => ({ id: e.id, source: 'wiki' as const })),
  ];

  for (let i = allEntries.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [allEntries[i], allEntries[j]] = [allEntries[j], allEntries[i]];
  }

  const result: DailyEvent[] = [];
  for (const entry of allEntries) {
    if (result.length === DAILY_CHALLENGE_SIZE) break;
    if (entry.source === 'local') {
      const row = await db.getFirstAsync<any>(
        'SELECT id, title, desc, year, category, difficulty, source_url FROM events WHERE id = ?',
        [Number(entry.id)],
      );
      if (row) {
        result.push({
          id: String(row.id), _source: 'local',
          title: row.title, desc: row.desc ?? '', year: row.year,
          category: row.category, difficulty: row.difficulty, source: row.source_url ?? '',
        });
      }
    } else {
      const row = await db.getFirstAsync<any>(
        'SELECT id, title, desc, year, category, difficulty, source FROM wiki_events WHERE id = ?',
        [entry.id],
      );
      if (row) {
        result.push({
          id: row.id, _source: 'wiki',
          title: row.title, desc: row.desc ?? '', year: row.year,
          category: row.category, difficulty: row.difficulty, source: row.source ?? '',
        });
      }
    }
  }

  await db.withTransactionAsync(async () => {
    for (let i = 0; i < result.length; i++) {
      const ev = result[i];
      await db.runAsync(
        `INSERT OR REPLACE INTO daily_events
          (id, title, desc, year, category, difficulty, source, date, lang)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [dailyRowId(today, lang, i, ev._source, ev.id), ev.title, ev.desc, ev.year,
          ev.category, ev.difficulty, ev.source, today, lang],
      );
    }
  });

  return result;
}

export async function hasPlayedTodayChallenge(): Promise<boolean> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ completed: number }>(
    'SELECT completed FROM daily_played WHERE date = ?',
    [localDateString()],
  );
  return (row?.completed ?? 0) === 1;
}

export async function markTodayChallengeCompleted(
  score: number,
  eventsCount: number,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO daily_played (date, score, events_count, completed)
     VALUES (?, ?, ?, 1)`,
    [localDateString(), score, eventsCount],
  );
}
