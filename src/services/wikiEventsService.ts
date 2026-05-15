import { getDatabase } from '../database/init';
import { END_YEAR } from '../constants/game';
import { extractCountry } from '../utils/country';
import { getLanguagePref } from './settingsService';

/**
 * Service Wikipedia "On this day" — L9 (qualité renforcée).
 *
 * L9 ajoute par-dessus L8 :
 *   - `isLowQuality()` plus strict :
 *      * desc min ≥ 150 chars (200 si non-ZH avec extract dispo)
 *      * filtre les events "Naissance de X" / "Décès de X" sans contexte
 *        historique (description = simplement le nom + métier générique).
 *      * filtre les events trop courts dans toutes les langues.
 *   - `MIN_DESC_LEN` exposé en constante.
 *
 * L8 (rappel) : support 5 langues, fetched_dates_lang, loadMoreEventsForCountry.
 */

const USER_AGENT = 'ChronoChasseur/1.0 (contact@example.com)';

export type WikiLang = 'fr' | 'en' | 'es' | 'zh' | 'tr';

function feedUrl(lang: WikiLang, month: number, day: number): string {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `https://api.wikimedia.org/feed/v1/wikipedia/${lang}/onthisday/all/${mm}/${dd}`;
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
function mapCategory(text: string): string {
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

function cleanText(raw: string): string {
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

/**
 * L9 — Détection des events "Naissance de X" / "Décès de X" sans contenu.
 * On rejette les events dont le titre commence par "Naissance/Mort/Birth/Death/etc."
 * et dont la description est très courte (< 250 chars hors ZH).
 */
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
    /^dogum$/, /^doğum/, /^olum/, /^ölüm/,
    /出生$/, /逝世$/, /去世$/, /诞生$/,
  ];
  for (const p of patterns) {
    if (p.test(t)) return true;
  }
  return false;
}

/**
 * L9 — Quality filter étendu.
 * Rejette :
 *   - titre/desc trop courts (selon langue)
 *   - titre identique à desc (ou desc commence par titre + < 30 chars différents)
 *   - events "Naissance/Mort de X" sans contexte (cf. isObscureBirthOrDeath)
 *   - desc < 150 chars (200 si non-ZH) — seuil L9 plus strict
 */
function isLowQuality(title: string, desc: string, lang: WikiLang): boolean {
  const minDesc  = lang === 'zh' ? 80 : 150;   // L9 : 150 chars min (vs 30 en L8)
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

function buildBasicEvent(
  evt: any,
  text: string,
  lang: WikiLang,
): { title: string; desc: string; pageTitle: string | null } | null {
  const pages = Array.isArray(evt?.pages) ? evt.pages : [];
  const mainPage = pages.length > 0 ? pages[0] : null;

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

      // L9 : si la desc reste courte ET qu'on a un pageTitle, on TENTE le
      // fetch secondaire systématiquement (au lieu de seulement < 800 chars).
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

      if (isLowQuality(title, truncated, lang)) continue;

      const mainPage = Array.isArray(evt?.pages) && evt.pages.length > 0 ? evt.pages[0] : null;
      const sourceUrl: string =
        (mainPage?.content_urls?.desktop?.page) ||
        (mainPage?.content_urls?.mobile?.page) ||
        `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(pageTitle ?? title)}`;

      const baseId =
        (mainPage?.title && typeof mainPage.title === 'string' ? mainPage.title : title) +
        '#' + year;
      const id = `${lang}-${baseId}`.substring(0, 200);

      out.push({
        id,
        title,
        desc: truncated,
        year,
        category: mapCategory(title + ' ' + desc),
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
  for (const ev of events) {
    await db.runAsync(
      `INSERT OR REPLACE INTO wiki_events
        (id, title, desc, year, category, difficulty, source, fetched_date, lang)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ev.id, ev.title, ev.desc, ev.year, ev.category, ev.difficulty,
        ev.source, new Date().toISOString().split('T')[0], ev.lang,
      ],
    );
  }
}

/**
 * Purge des events de mauvaise qualité (one-shot par session).
 * L9 : seuil < 250 chars (vs 250 en L8) reste mais isLowQuality plus strict.
 */
let _cleanupRun = false;
async function cleanupBadWikiEvents(): Promise<void> {
  if (_cleanupRun) return;
  _cleanupRun = true;
  try {
    const db = await getDatabase();
    await db.runAsync(`DELETE FROM wiki_events WHERE LENGTH(desc) < 250`);

    const r1 = await db.getAllAsync<{ id: string; title: string; desc: string; lang: string }>(
      `SELECT id, title, desc, lang FROM wiki_events`,
    );
    const toDelete: string[] = [];
    for (const row of r1) {
      const flag = isLowQuality(row.title, row.desc, (row.lang as WikiLang) || 'fr');
      if (flag) toDelete.push(row.id);
    }
    for (const id of toDelete) {
      await db.runAsync(`DELETE FROM wiki_events WHERE id = ?`, [id]);
    }
  } catch {}
}

// ============ COMPTEURS ============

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

export async function countAvailableEventsForLang(lang: WikiLang): Promise<number> {
  return countAvailableEvents(lang);
}

// ============ TÉLÉCHARGEMENT ============

export async function ensureEnoughEvents(
  targetCount = 2000,
  onProgress?: (count: number) => void,
  lang: WikiLang = getLanguagePref(),
): Promise<void> {
  return ensureEnoughEventsForLang(lang, targetCount, onProgress);
}

export async function ensureEnoughEventsForLang(
  lang: WikiLang,
  targetCount = 400,
  onProgress?: (count: number) => void,
): Promise<void> {
  const db = await getDatabase();
  await cleanupBadWikiEvents();

  const current = await countAvailableEvents(lang);
  if (current >= targetCount) return;

  const needed = targetCount - current;
  const daysToFetch = Math.max(1, Math.ceil(needed / 8));

  const fetchedRows = await db.getAllAsync<{ date: string }>(
    'SELECT date FROM fetched_dates_lang WHERE lang = ?',
    [lang],
  );
  const fetchedSet = new Set(fetchedRows.map((r) => r.date));

  if (lang === 'fr') {
    try {
      const legacy = await db.getAllAsync<{ date: string }>(
        'SELECT date FROM fetched_dates',
      );
      for (const row of legacy) fetchedSet.add(row.date);
    } catch {}
  }

  let attempts = 0;
  const maxAttempts = daysToFetch * 10;
  const dates = new Set<string>();
  while (dates.size < daysToFetch && attempts < maxAttempts) {
    const month = Math.floor(Math.random() * 12) + 1;
    const maxDay = new Date(2024, month, 0).getDate();
    const day = Math.floor(Math.random() * maxDay) + 1;
    const dateStr = `${month}-${day}`;
    if (!fetchedSet.has(dateStr)) {
      dates.add(dateStr);
    }
    attempts++;
  }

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
    const maxDay = new Date(2024, month, 0).getDate();
    const day = Math.floor(Math.random() * maxDay) + 1;
    const dateStr = `${month}-${day}`;
    if (!fetchedSet.has(dateStr)) dates.add(dateStr);
    attempts++;
  }

  if (dates.size === 0) {
    while (dates.size < Math.min(20, daysToFetch)) {
      const month = Math.floor(Math.random() * 12) + 1;
      const maxDay = new Date(2024, month, 0).getDate();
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

// ============ BONUS L8 — LOAD MORE FOR COUNTRY ============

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
      const maxDay = new Date(2024, month, 0).getDate();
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
      const maxDay = new Date(2024, month, 0).getDate();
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

// ============ DAILY CHALLENGE ============

function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

function dateSeed(year: number, month: number, day: number): number {
  return year * 10000 + month * 100 + day;
}

export async function fetchTodayChallenge(
  lang: WikiLang = getLanguagePref(),
): Promise<WikiEvent[]> {
  const db = await getDatabase();
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const today = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const cached = await db.getAllAsync<WikiEvent>(
    'SELECT * FROM daily_events WHERE date = ? AND lang = ?',
    [today, lang],
  );
  if (cached.length >= 7) return cached.slice(0, 7);

  const seed = dateSeed(year, month, day);
  const rand = seededRandom(seed);

  const localIds = await db.getAllAsync<{ id: number; year: number }>(
    'SELECT id, year FROM events',
  );
  const wikiIds = await db.getAllAsync<{ id: string; year: number }>(
    'SELECT id, year FROM wiki_events WHERE lang = ?',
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

  const selected = allEntries.slice(0, 7);
  const result: WikiEvent[] = [];

  for (const entry of selected) {
    let row: any = null;
    if (entry.source === 'local') {
      row = await db.getFirstAsync<any>(
        'SELECT id, title, desc, year, category, difficulty, source_url FROM events WHERE id = ?',
        [entry.id],
      );
      if (row) {
        result.push({
          id: `daily-${today}-${lang}-${result.length}`,
          title: row.title, desc: row.desc, year: row.year,
          category: row.category, difficulty: row.difficulty, source: row.source_url,
          lang,
        });
      }
    } else {
      row = await db.getFirstAsync<any>(
        'SELECT * FROM wiki_events WHERE id = ?',
        [entry.id],
      );
      if (row) {
        result.push({
          id: `daily-${today}-${lang}-${result.length}`,
          title: row.title, desc: row.desc, year: row.year,
          category: row.category, difficulty: row.difficulty, source: row.source,
          lang,
        });
      }
    }
    if (result.length === 7) break;
  }

  for (const ev of result) {
    await db.runAsync(
      `INSERT OR IGNORE INTO daily_events
        (id, title, desc, year, category, difficulty, source, date, lang)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [ev.id, ev.title, ev.desc, ev.year, ev.category, ev.difficulty, ev.source, today, lang],
    );
  }

  return result;
}

export async function hasPlayedTodayChallenge(): Promise<boolean> {
  const db = await getDatabase();
  const today = new Date().toISOString().split('T')[0];
  const row = await db.getFirstAsync<{ completed: number }>(
    'SELECT completed FROM daily_played WHERE date = ?',
    [today],
  );
  return (row?.completed ?? 0) === 1;
}

export async function markTodayChallengeCompleted(
  score: number,
  eventsCount: number,
): Promise<void> {
  const db = await getDatabase();
  const today = new Date().toISOString().split('T')[0];
  await db.runAsync(
    `INSERT OR REPLACE INTO daily_played (date, score, events_count, completed)
     VALUES (?, ?, ?, 1)`,
    [today, score, eventsCount],
  );
}
