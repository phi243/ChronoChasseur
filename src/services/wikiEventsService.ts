import { InteractionManager } from 'react-native';
import { getDatabase } from '../database/init';
import { runInTransaction } from '../database/transaction';
import { END_YEAR } from '../constants/game';
import { extractCountry } from '../utils/country';
import { getLanguagePref, showsSensitiveImages } from './settingsService';
import { localDateString } from '../utils/date';
import { withTimeout } from '../utils/async';
import { isSensitiveEvent } from '../utils/sensitive';
import { eventTitle, headlineFrom } from '../utils/headline';
import { markDailyRanked } from './dailyOnlineService';
import { MONTHS } from '../utils/spoiler';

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

/** Rend la main à l'interface (touchers, animations) pendant un long traitement. */
const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));
/** Attend la fin des animations / gestes en cours avant un gros travail en arrière-plan. */
const afterInteractions = () => new Promise<void>((r) => { InteractionManager.runAfterInteractions(() => r()); });

/**
 * Mots-clés de catégorie (multilingue : FR + EN + ES + TR + ZH), comparés sur
 * un texte en minuscules, sans accents (« ş » → « s », « ı » reste « ı »).
 *
 * Convention :
 *   - par défaut, le mot-clé doit commencer un mot (« guerre » trouve
 *     « guerres », pas « aguerri ») : c'est un radical ;
 *   - suffixé par `$`, il doit être un mot entier (pluriel « s » toléré) :
 *     « war$ » (pas « Edward »), « sel$ » (pas « Selçuk »), « bombe$ »…
 *   - en chinois, simple recherche de sous-chaîne (pas d'espaces entre mots).
 *
 * L'ordre des catégories départage les égalités de score.
 */
const CATEGORY_KEYWORDS: [string, string[]][] = [
  ['guerres', [
    'guerre', 'bataille', 'conflit arme', 'siege de', "siege d'", 'assiege',
    'invasion', 'envahi', "coup d'etat", 'putsch', 'massacre', 'genocide',
    'bombardement', 'bombe atomique', 'armistice', 'traite de paix', 'capitul',
    'insurrection', 'revolution', 'armee', 'troupes', 'militaire', 'porte-avions',
    'offensive', 'reconque', 'revolte', 'soulevement', 'rebellion',
    'war$', 'warfare', 'wartime', 'battle', 'armed conflict', 'siege of', 'besieg',
    'invasion', 'invade', 'military coup', 'massacre', 'genocide', 'bombardment',
    'rebellion', 'revolt', 'uprising',
    'atomic bomb', 'armistice', 'peace treaty', 'surrender', 'revolution', 'troops',
    'military', 'aircraft carrier', 'army', 'armies',
    'guerra', 'batalla', 'conflicto armado', 'asedio', 'invasion', 'invad',
    'golpe de estado', 'masacre', 'genocidio', 'bombardeo', 'bomba atomica',
    'rebelion', 'revuelta', 'levantamiento', 'sublevacion',
    'armisticio', 'tratado de paz', 'revolucion', 'tropas', 'ejercito', 'militar',
    'savaş', 'muharebe', 'kuşatma', 'işgal', 'devrim', 'darbe', 'katliam',
    'soykırım', 'soykirim', 'ateşkes', 'barış antlaşması', 'atom bombası',
    'ordu$', 'ordusu', 'orduları', 'asker', 'isyan', 'ayaklanma',
    '战争', '战役', '武装冲突', '围攻', '入侵', '革命', '政变', '屠杀', '种族灭绝',
    '轰炸', '原子弹', '停战', '和平条约', '军队', '大战', '战斗', '作战', '二战',
    '攻占', '占领', '起义', '叛乱', '暴动',
    // Le flux chinois mélange caractères simplifiés et traditionnels.
    '戰爭', '戰役', '大戰', '戰鬥', '作戰', '二戰', '武裝衝突', '圍攻', '政變',
    '屠殺', '種族滅絕', '轟炸', '原子彈', '停戰', '和平條約', '軍隊', '攻佔', '佔領',
    '起義',
  ]],
  ['desastre', [
    // Catastrophes naturelles, accidents et attentats (pas des guerres).
    'seisme', 'tremblement de terre', 'tsunami', 'eruption', 'volcan',
    'ouragan', 'cyclone', 'inondation', 'incendie', 'naufrage', 'catastrophe',
    'epidemie', 'pandemie', 'famine', 'peste', 'accident', "s'ecrase", 'explos',
    'attentat', 'terroris', "prise d'otages", 'detournement', 'bombe$',
    'fusillade', 'tuerie', 'voiture-belier', 'bousculade', 'collision', 'grisou',
    'avalanche', 'eboulement', 'glissement de terrain', 'effondr',
    // « tempête » seule désigne aussi une opération militaire (« opération Tempête »).
    'grande tempete', 'pleine tempete', 'violente tempete', 'tempete tropicale',
    'tempete de neige', 'great storm', 'tropical storm', 'snowstorm',
    'earthquake', 'tsunami', 'volcano', 'hurricane', 'typhoon', 'flood',
    'fire$', 'wildfire', 'shipwreck', 'sinks', 'sank', 'disaster', 'epidemic',
    'pandemic', 'plague', 'famine', 'accident', 'crash$', 'crashed',
    'derail', 'explosion', 'explode', 'terroris', 'hijack', 'hostage', 'bomb$',
    'bombing$', 'suicide bomb', 'car bomb', 'shooting$', 'truck attack',
    'car attack', 'ramming', 'knife attack', 'stampede', 'collision', 'collide',
    'avalanche', 'landslide', 'rockslide', 'blizzard', 'collapse',
    'terremoto', 'sismo', 'huracan', 'inundacion', 'incendio', 'naufragio',
    'catastrofe', 'epidemia', 'pandemia', 'hambruna', 'accidente', 'se estrella',
    'atentado', 'secuestr', 'rehenes', 'bomba$', 'coche bomba', 'tiroteo',
    'colision', 'avalancha', 'derrumbe', 'estampida',
    'deprem', 'volkan', 'kasırga', 'sel$', 'sele$', 'seli$', 'selde$',
    'sel felaketi', 'su baskını', 'yangın', 'felaket', 'facia', 'çığ$', 'heyelan',
    'salgın', 'kıtlık', 'kaza$', 'kazası', 'kazasında', 'patlama', 'patladı',
    'terör', 'bombalı', 'intihar saldırı', 'silahlı saldırı', 'rehine', 'kaçırıl',
    'çarpış', 'izdiham', 'uçağı düştü', 'uçak düştü', 'saldırı',
    '地震', '海啸', '火山', '飓风', '台风', '洪水', '火灾', '灾难', '瘟疫', '饥荒',
    '空难', '事故', '爆炸', '沉没', '恐怖', '劫机', '人质', '炸弹', '坠毁', '枪击',
    '雪崩', '踩踏',
    '海嘯', '颶風', '颱風', '火災', '災難', '飢荒', '空難', '沉沒', '劫機', '人質',
    '炸彈', '墜毀', '槍擊',
  ]],
  ['science', [
    'decouv', 'invent', 'physicien', 'chimiste', 'mathemat', 'astronom',
    'biolog', 'medecin', 'medical', 'vaccin', 'theorie', 'brevet', 'satellite',
    'fusee', 'ordinateur', 'internet', 'science', 'scientifi', 'technolog',
    'informatique', 'telescope', 'premier vol', 'telephon', 'transplant', 'greffe',
    'avion', 'aviation',
    'discover', 'invent', 'physicist', 'chemist', 'mathemat', 'astronom',
    'biolog', 'medicine', 'medical', 'vaccin', 'theory', 'patent', 'satellite',
    'rocket', 'computer', 'technolog', 'scien', 'telescope', 'first flight',
    'telephon', 'transplant', 'airliner', 'aviation',
    'descubr', 'invent', 'fisico', 'quimico', 'matematic', 'astronom', 'biolog',
    'medicina', 'vacuna', 'teoria', 'patente', 'satelite', 'cohete', 'ordenador',
    'computadora', 'tecnolog', 'cientific', 'ciencia', 'primer vuelo', 'telefon',
    'trasplante',
    'icat', 'fizikçi', 'kimyager', 'matematik', 'astronom', 'biyolog', 'doktor',
    'aşı$', 'aşısı', 'teori', 'patent', 'uydu', 'roket', 'bilgisayar',
    'teknoloji', 'bilim', 'ilk uçuş', 'telefon', 'nakli', 'uçak',
    '发现', '发明', '物理', '化学', '数学', '天文', '生物', '医学', '疫苗',
    '理论', '专利', '卫星', '火箭', '电脑', '互联网', '科学', '技术', '首飞',
    '發現', '發明', '醫學', '理論', '專利', '衛星', '電腦', '網際網路', '技術',
    '飞机', '飛機',
  ]],
  ['religion', [
    'eglise', 'pape', 'pontif', 'concile', 'religi', 'cathedrale', 'eveque',
    'archeveque', 'eveche', 'diocese', 'abbaye', 'monastere', 'chartreuse',
    'prieure', 'couvent', 'moine', 'canonis', 'islam', 'mahomet', 'mosquee',
    'temple', 'bouddh', 'protestant', 'catholique', 'reforme protestante',
    'inquisition', 'croisade', 'jesuite', 'synagogue',
    'church', 'pope', 'papal', 'bishop', 'archbishop', 'diocese', 'abbey',
    'monaster', 'monk', 'priory', 'convent', 'canoniz', 'religio', 'cathedral',
    'islam', 'muhammad', 'mosque', 'temple', 'buddh', 'protestant', 'catholic',
    'reformation', 'inquisition', 'crusade', 'jesuit',
    'iglesia', 'papa$', 'obispo', 'arzobispo', 'diocesis', 'abadia',
    'monasterio', 'monje', 'convento', 'religio', 'catedral', 'mezquita',
    'templo', 'budis', 'protestante', 'catolic', 'cruzada', 'inquisicion',
    'concilio', 'sinagoga',
    'kilise', 'papa', 'piskopos', 'din$', 'dini$', 'katedral', 'manastır',
    'cami$', 'camii', 'tapınak', 'budist', 'protestan', 'katolik', 'haçlı',
    'sinagog',
    '教堂', '教皇', '教宗', '宗教', '主教', '修道院', '伊斯兰', '清真寺',
    '教會', '伊斯蘭', '寺廟', '十字軍',
    '寺庙', '佛教', '新教', '天主教', '十字军',
  ]],
  ['art', [
    'peintre', 'peinture', 'tableau', 'sculpt', 'roman$', 'romancier', 'poesie',
    'poete', 'poeme', 'compositeur', 'musique', 'musicien', 'opera', 'symphon',
    'film', 'realisat', 'cinema', 'theatre', 'litterat', 'philosophe', 'ecrivain',
    'chanson', 'album', 'television', 'serie televisee', 'jeu video', 'dessin anime',
    'manga', 'court-metrage', 'long-metrage', 'chanteu', 'concert', 'musee',
    'episode',
    'painter', 'painting', 'sculpt', 'novel', 'poet', 'poem', 'composer', 'music',
    'opera', 'symphon', 'film', 'cinema', 'theater', 'theatre', 'literat',
    'philosoph', 'writer', 'song$', 'album', 'video game', 'television series',
    'tv series', 'animated', 'singer', 'concert', 'museum',
    'pintor', 'pintura', 'escult', 'novela', 'poesia', 'poeta', 'poema',
    'compositor', 'musica', 'pelicula', 'cine$', 'teatro', 'literat', 'filosof',
    'escritor', 'cancion', 'cantante', 'concierto', 'museo',
    'ressam', 'resim', 'heykel', 'roman$', 'romanı', 'şiir', 'şair', 'besteci',
    'müzik', 'sinema', 'tiyatro', 'edebiyat', 'filozof', 'yazar', 'şarkıcı',
    'konser', 'müze',
    '画家', '绘画', '雕塑', '小说', '诗', '作曲家', '音乐',
    '歌剧', '电影', '导演', '戏剧', '文学', '哲学', '电视', '动画', '电子游戏',
    '畫家', '繪畫', '小說', '音樂', '歌劇', '電影', '導演', '戲劇', '文學', '名畫',
    '電視', '動畫', '電子遊戲', '歌手', '音乐会', '音樂會', '博物馆', '博物館',
  ]],
  ['sport', [
    'olympi', 'jeux olympiques', 'championnat', 'champion', 'coupe du monde',
    'tournoi', 'football', 'rugby', 'tennis', 'cyclisme', 'tour de france',
    "medaille d'or", 'finale$', 'record du monde', 'nba$', 'basket',
    'olympic', 'championship', 'world cup', 'tournament', 'football', 'soccer',
    'rugby', 'tennis', 'cycling', 'gold medal', 'world record', 'grand prix',
    'olimpi', 'campeon', 'copa del mundo', 'copa mundial', 'torneo', 'futbol',
    'medalla de oro', 'record mundial', 'baloncesto',
    'olimpiyat', 'şampiyon', 'dünya kupası', 'futbol', 'tenis', 'altın madalya',
    '奥运', '冠军', '世界杯', '锦标赛', '足球', '橄榄球', '网球', '金牌',
    '奧運', '冠軍', '世界盃', '錦標賽', '網球',
  ]],
  ['exploration', [
    'explor', 'expedition', 'traversee', 'navigateur', 'circumnavig', 'voyage$',
    'pole nord', 'pole sud', 'everest', 'lune$', 'alunissage', 'planete mars',
    'astronaute', 'cosmonaute', 'spationaute', 'navette spatiale', 'spatial',
    'premiere ascension',
    'exploration', 'expedition', 'navigator', 'voyage$', 'discoverer', 'space probe',
    'north pole', 'south pole', 'everest', 'moon$', 'moon landing', 'to mars',
    'on mars', 'astronaut', 'cosmonaut', 'spaceflight', 'space shuttle', 'spacecraft',
    'first ascent',
    'exploracion', 'expedicion', 'navegante', 'polo norte', 'polo sur', 'luna$',
    'marte$', 'astronauta', 'transbordador espacial', 'nave espacial', 'espacial',
    'kâşif', 'keşif', 'denizci', 'yolculuk', 'kuzey kutbu', 'güney kutbu',
    "ay'a", 'ay yüzey', 'astronot', 'kozmonot', 'uzay',
    '探险', '远征', '航海', '航行', '北极', '南极', '登月', '宇航员', '航天',
    '探测器', '阿波罗', '探險', '遠征', '北極', '南極', '太空', '探測器', '阿波羅',
    '航天飞机', '太空梭',
  ]],
  ['economie', [
    'economi', 'commerce', 'bourse', 'krach', 'monnaie', 'banque', 'inflation',
    'industri', 'usine', 'syndicat', 'greve', 'capitalis',
    'econom', 'trade$', 'stock market', 'stock exchange', 'currency', 'bank',
    'inflation', 'industri', 'factory', 'trade union', 'labor union',
    'general strike',
    'economi', 'comercio', 'mercado', 'bolsa', 'moneda', 'banco', 'inflacion',
    'industri', 'fabrica', 'sindicato', 'huelga',
    'ekonomi', 'ticaret', 'borsa', 'para birimi', 'banka', 'enflasyon',
    'fabrika', 'sendika', 'grev', 'sanayi',
    '经济', '贸易', '市场', '股市', '崩盘', '货币', '银行', '通货膨胀',
    '工业', '工厂', '工会', '罢工',
    '經濟', '貿易', '市場', '貨幣', '銀行', '通貨膨脹', '工業', '工廠', '工會', '罷工',
  ]],
  ['politique', [
    // Sans ces mots, « élu président » n'avait aucun indice et un détail du
    // texte (« ancien footballeur ») emportait la catégorie.
    'election', 'elu$', 'elue$', 'president', 'premier ministre', 'gouvernement',
    'parlement', 'assemblee nationale', 'senat', 'constitution', 'referendum',
    // Pas « roi », « empereur » : ces titres reviennent dans les récits de bataille.
    'independance', 'traite$', 'couronnement', 'sacre$', 'abdique', 'abdication',
    'proclame', 'republique',
    'annexion', 'annexe', 'dynastie', 'ministre', 'depute',
    'elected', 'election', 'president', 'prime minister', 'government', 'parliament',
    'senate', 'constitution', 'referendum', 'independence', 'treaty', 'crowned',
    'coronation', 'abdicate', 'republic', 'annex',
    'dynasty', 'minister',
    'eleccion', 'elegido', 'presidente', 'primer ministro', 'gobierno', 'parlamento',
    'senado', 'constitucion', 'independencia', 'tratado', 'coronado', 'abdica',
    'republica', 'dinastia', 'ministro',
    'seçim', 'seçildi', 'cumhurbaşkanı', 'başbakan', 'hükümet', 'meclis', 'anayasa',
    'referandum', 'bağımsızlık', 'antlaşma', 'cumhuriyet', 'hanedan', 'bakan',
    '选举', '当选', '总统', '首相', '总理', '政府', '议会', '宪法', '公投', '独立',
    '条约', '加冕', '退位', '共和国', '王朝',
    '選舉', '當選', '總統', '議會', '憲法', '條約', '獨立',
  ]],
];

/**
 * Nature de l'article principal dans Wikidata (propriété « nature de
 * l'élément », P31) → catégorie. Identifiants vérifiés un à un ; un indice
 * Wikidata pèse plus que quelques mots-clés.
 */
const WIKIDATA_TYPE_CATEGORY: Record<string, string> = {
  // Guerres
  Q178561: 'guerres', Q198: 'guerres', Q188055: 'guerres', Q645883: 'guerres',
  Q1261499: 'guerres', Q8465: 'guerres', Q350604: 'guerres', Q124734: 'guerres',
  Q10931: 'guerres', Q45382: 'guerres', Q3199915: 'guerres', Q831663: 'guerres',
  Q2001676: 'guerres',
  // Catastrophes, accidents, attentats
  Q2223653: 'desastre', Q217327: 'desastre', Q7944: 'desastre', Q8065: 'desastre',
  Q3839081: 'desastre', Q744913: 'desastre', Q168983: 'desastre', Q8068: 'desastre',
  Q8070: 'desastre', Q7692360: 'desastre', Q12184: 'desastre', Q44512: 'desastre',
  Q1078765: 'desastre', Q21480300: 'desastre', Q179057: 'desastre', Q852190: 'desastre',
  Q19354904: 'desastre', // attentat contre un avion de ligne
  // Politique
  Q40231: 'politique', Q131569: 'politique', Q43109: 'politique', Q3882219: 'politique',
  // Exploration
  Q2133344: 'exploration', Q5916: 'exploration', Q2401485: 'exploration',
  // Art et culture
  Q11424: 'art', Q7725634: 'art', Q482994: 'art', Q105543609: 'art', Q1004: 'art',
  Q24856: 'art', Q3305213: 'art', Q838948: 'art', Q47461344: 'art', Q860861: 'art',
  Q8261: 'art', Q1344: 'art', Q17537576: 'art',
  // Sport
  Q27020041: 'sport', Q16510064: 'sport', Q13406554: 'sport', Q5389: 'sport',
  Q1478437: 'sport', Q1344963: 'sport', Q1079023: 'sport',
  // Religion
  Q16970: 'religion', Q2977: 'religion', Q44613: 'religion', Q51645: 'religion',
  Q2061186: 'religion',
};

/** Poids d'un indice Wikidata (une phrase avec deux mots-clés en vaut 6). */
const WIKIDATA_WEIGHT = 7;

/**
 * Catégories Wikidata d'un lot d'articles (une seule requête SPARQL par jour
 * téléchargé). Hors connexion, lente ou en erreur : carte vide, on garde les
 * mots-clés.
 */
async function fetchWikidataCategories(qids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const valid = [...new Set(qids.filter((q) => /^Q\d+$/.test(q)))];
  if (valid.length === 0) return out;
  const query = `SELECT ?item ?type WHERE { VALUES ?item { ${valid.map((q) => `wd:${q}`).join(' ')} } ?item wdt:P31 ?type . }`;
  try {
    const res = await withTimeout(fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
      headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT, Accept: 'application/sparql-results+json' },
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null), 6000, null);
    const rows: any[] = res?.results?.bindings ?? [];
    for (const row of rows) {
      const item = String(row?.item?.value ?? '').split('/').pop() ?? '';
      const type = String(row?.type?.value ?? '').split('/').pop() ?? '';
      const cat = WIKIDATA_TYPE_CATEGORY[type];
      if (item && cat && !out.has(item)) out.set(item, cat);
    }
  } catch {}
  return out;
}

/** Minuscules sans accents, apostrophes unifiées. */
function foldForCategory(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’ʼ´`]/g, "'");
}

const CJK_RE = /[\u3400-\u9fff]/;
const NON_WORD_RE = /[^\p{L}\p{N}]/u;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Index des mots-clés, construit une seule fois. Chaque mot-clé a un numéro
 * (pour ne le compter qu'une fois) et sa catégorie :
 *   - radical d'un seul mot → PREFIX_INDEX ; mot entier → EXACT_INDEX ;
 *   - plusieurs mots (« coup d'etat ») → expression régulière ;
 *   - chinois → simple sous-chaîne.
 * Le nettoyage repasse sur toute la base : on parcourt les mots du texte
 * (quelques dizaines) plutôt que les mots-clés (près d'un millier).
 */
type KeywordRef = { id: number; cat: number };
const CATEGORY_KEYS = CATEGORY_KEYWORDS.map(([key]) => key);
const PREFIX_INDEX = new Map<string, KeywordRef[]>();
const EXACT_INDEX = new Map<string, KeywordRef[]>();
const PHRASE_KEYWORDS: (KeywordRef & { word: string; re: RegExp })[] = [];
const CJK_KEYWORDS: (KeywordRef & { word: string })[] = [];
let PREFIX_MIN = Infinity;
let PREFIX_MAX = 0;
{
  let id = 0;
  CATEGORY_KEYWORDS.forEach(([, list], cat) => {
    const unique = new Set(list.map((w) => {
      const exact = w.endsWith('$');
      return (exact ? '$' : '') + foldForCategory(exact ? w.slice(0, -1) : w);
    }));
    for (const w of unique) {
      const ref = { id: id++, cat };
      const exact = w.startsWith('$');
      const word = exact ? w.slice(1) : w;
      if (CJK_RE.test(word)) {
        CJK_KEYWORDS.push({ ...ref, word });
      } else if (NON_WORD_RE.test(word)) {
        const tail = exact ? '(?:s|es)?(?![\\p{L}\\p{N}])' : '';
        PHRASE_KEYWORDS.push({ ...ref, word, re: new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRe(word)}${tail}`, 'u') });
      } else {
        const index = exact ? EXACT_INDEX : PREFIX_INDEX;
        index.set(word, [...(index.get(word) ?? []), ref]);
        if (!exact) {
          PREFIX_MIN = Math.min(PREFIX_MIN, word.length);
          PREFIX_MAX = Math.max(PREFIX_MAX, word.length);
        }
      }
    }
  });
}

/** Nombre de mots-clés distincts de chaque catégorie présents dans le texte. */
function categoryHits(text: string): number[] {
  const t = foldForCategory(text);
  const hits = CATEGORY_KEYS.map(() => 0);
  const seen = new Set<number>();
  const mark = (refs: KeywordRef[] | undefined) => {
    if (!refs) return;
    for (const r of refs) {
      if (!seen.has(r.id)) { seen.add(r.id); hits[r.cat]++; }
    }
  };
  for (const tok of new Set(t.split(/[^\p{L}\p{N}]+/u))) {
    if (!tok) continue;
    // Mot entier, pluriel « s » / « es » toléré.
    mark(EXACT_INDEX.get(tok));
    if (tok.endsWith('s')) mark(EXACT_INDEX.get(tok.slice(0, -1)));
    if (tok.endsWith('es')) mark(EXACT_INDEX.get(tok.slice(0, -2)));
    // Radical : chaque début du mot.
    const max = Math.min(tok.length, PREFIX_MAX);
    for (let len = PREFIX_MIN; len <= max; len++) mark(PREFIX_INDEX.get(tok.slice(0, len)));
  }
  for (const k of PHRASE_KEYWORDS) {
    if (!seen.has(k.id) && t.includes(k.word) && k.re.test(t)) { seen.add(k.id); hits[k.cat]++; }
  }
  if (CJK_RE.test(t)) {
    for (const k of CJK_KEYWORDS) {
      if (!seen.has(k.id) && t.includes(k.word)) { seen.add(k.id); hits[k.cat]++; }
    }
  }
  return hits;
}

/** Part de l'extrait d'article prise en compte (un long extrait dérive du sujet). */
const CATEGORY_CONTEXT_CHARS = 500;
/**
 * Score minimal : un mot-clé de la phrase (poids 3) suffit ; l'extrait seul
 * doit en réunir trois (une page de pays ou de ville parle de tout).
 */
const CATEGORY_MIN_SCORE = 3;

/**
 * Catégorie d'un événement. `main` = titre + phrase de l'événement (poids 3),
 * `context` = extrait d'article ajouté (poids 1, début seulement) : un mot de
 * l'extrait (« siège du diocèse », « attaque terroriste »…) ne l'emporte plus
 * sur la phrase elle-même. Indice trop faible : « politique ».
 */
export function mapCategory(main: string, context = '', wikidataCategory?: string): string {
  const mainHits = categoryHits(main);
  const ctxHits = context ? categoryHits(context.substring(0, CATEGORY_CONTEXT_CHARS)) : [];
  let best = 'politique';
  let bestScore = CATEGORY_MIN_SCORE - 1;
  CATEGORY_KEYS.forEach((key, i) => {
    const score = mainHits[i] * 3 + (ctxHits[i] ?? 0) + (key === wikidataCategory ? WIKIDATA_WEIGHT : 0);
    if (score > bestScore) { best = key; bestScore = score; }
  });
  return best;
}

/** Sépare une description stockée en phrase de l'événement / extrait d'article. */
function splitEventDesc(desc: string): { sentence: string; extract: string } {
  const idx = desc.indexOf('\n\n');
  if (idx < 0) return { sentence: desc, extract: '' };
  return { sentence: desc.substring(0, idx), extract: desc.substring(idx + 2) };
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

/**
 * Article ou préposition qui introduisait une date en tête de phrase
 * (« Le 23 juin 1985, », « En mai 1968, », « On June 23, », « El 23 de junio… »).
 */
const ORPHAN_DATE_LEAD =
  "le|la|les|en|au|aux|du|dès le|dès|vers|depuis le|depuis|durant|courant|début|fin|" +
  "jusqu'en|jusqu'au|à partir du|à partir de|" +
  'on|in|by|since|during|from|until|as of|' +
  'el|desde el|desde|hacia|hasta el|a partir del';

const ORPHAN_LEAD_RE = new RegExp(
  `(^|[.!?…]\\s+|\\n\\s*)(?:(?:${ORPHAN_DATE_LEAD})\\s*)?[,;:]\\s*(\\S)`, 'giu');
const ORPHAN_INNER_RE = /\s+(?:le|du|au|el|del)(?=\s*[,;.])/giu;
// Préposition suivie directement d'un verbe (« Le siège d'Algésiras de a été… »,
// reste de « de 1342 à 1344 »). « en » et « et » sont exclus : « il en a », « et a été ».
const ORPHAN_BEFORE_VERB_RE =
  /\s+(?:de|du|dès|depuis|vers|from|since|in|desde)(?=\s+(?:a|ont|est|sont|fut|furent|était|avait|was|were|is|has|had|fue|fueron|es)\s)/gu;
// Mois suivi d'une conjonction orpheline (« en mai et, est… », reste de
// « en mai et juin 1358, »). « et, » seul peut être correct : on exige le mois.
const ORPHAN_MONTH_CONJ_RE = new RegExp(`(^|[^\\p{L}])(${MONTHS})\\s+(?:et|and|y)(?=\\s*[,;.])`, 'giu');

/**
 * Répare un texte dont la date a été retirée sans son introducteur : l'ancien
 * filtre anti-spoiler (avant 1.7.0) transformait « Le 23 juin 1985, une
 * bombe… » en « Le, une bombe… ». Ces textes sont encore en base : on retire
 * le mot orphelin et la virgule (« Une bombe… »).
 */
export function repairOrphanDateWords(text: string): string {
  if (!text) return text;
  return text
    .replace(ORPHAN_LEAD_RE, (_all, lead: string, next: string) => lead + next.toUpperCase())
    .replace(ORPHAN_INNER_RE, '')
    .replace(ORPHAN_BEFORE_VERB_RE, '')
    .replace(ORPHAN_MONTH_CONJ_RE, '$1$2');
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

/** Titre complété par une version précédente : « Constance III — Constance, commandant suprême des… ». */
const OLD_ENRICHED_RE = /^(.{1,40}?) — .+$/u;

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

/**
 * Page de liste ou de chronologie (« Liste des évêques d'Uzès », « List of
 * …», « Lista de … », « … listesi », « …列表 », « Chronologie de … »). Elle
 * ne décrit pas l'événement : ni son titre ni son résumé ne font une carte.
 */
export function isListTitle(title: string | null | undefined): boolean {
  if (!title) return false;
  const t = title.replace(/_/g, ' ').trim();
  return /^(?:listes?|chronologie)\s+(?:des?\s|du\s|d['’])/iu.test(t)
    || /^(?:lists?|timeline)\s+of\s/i.test(t)
    || /^(?:listas?|cronolog[ií]a)\s+(?:de|del)\s/iu.test(t)
    || /^anexo\s*:/i.test(t)
    || /\b(?:listesi|zaman çizelgesi)$/iu.test(t)
    || /(?:列表|一覽|一览|年表)$/u.test(t);
}

/** Description Wikidata d'une page de liste (« page de liste de Wikimédia »…). */
const LIST_DESCRIPTION_RE = /page de liste|list article|art[ií]culo de lista|liste maddesi|列表条目|列表條目/i;

function isListPage(p: any): boolean {
  return isListTitle(p?.normalizedtitle ?? p?.title)
    || (typeof p?.description === 'string' && LIST_DESCRIPTION_RE.test(p.description));
}

/**
 * Page principale d'un événement : le premier lien qui n'est ni une date
 * ni une page de liste. Aucun → null (le titre est alors tiré du texte).
 */
export function pickMainPage(evt: any): any | null {
  const pages = Array.isArray(evt?.pages) ? evt.pages : [];
  return pages.find((p: any) =>
    !isDateLikeTitle(p?.normalizedtitle ?? p?.title) && !isListPage(p)) ?? null;
}

/**
 * Titre tiré du texte de l'événement, quand aucune page liée ne convient
 * (absente, date ou liste) : partie avant « – », sinon début du texte.
 */
function titleFromText(text: string, lang: WikiLang): string {
  const sepIdx = text.indexOf(' – ');
  if (sepIdx > 8 && sepIdx < text.length - 20) return cleanText(text.substring(0, sepIdx));
  return headlineFrom(text) || makeShortTitle(text, lang);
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

  title = titleFromText(text, lang);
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
    // Nature des articles principaux (bataille, séisme, élection…) : un seul appel.
    const wikidataCats = await fetchWikidataCategories(
      allEvents.map((e: any) => String(pickMainPage(e)?.wikibase_item ?? '')),
    );

    for (let i = 0; i < allEvents.length; i++) {
      // Plus de cent événements par jour : l'app reste fluide pendant le tri.
      if (i % 8 === 7) await yieldToUi();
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

      const qid = String(pickMainPage(evt)?.wikibase_item ?? '');
      const category = mapCategory(`${title} ${text}`, splitEventDesc(truncated).extract, wikidataCats.get(qid));
      const finalTitle = pageTitle ? eventTitle(pageTitle, text) : title;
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
  const today = localDateString();
  await runInTransaction(async (db) => {
    for (const ev of events) {
      await db.runAsync(
        `INSERT OR REPLACE INTO wiki_events
          (id, title, desc, year, category, difficulty, source, fetched_date, lang, sensitive)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          ev.id, ev.title, ev.desc, ev.year, ev.category, ev.difficulty,
          ev.source, today, ev.lang, isSensitiveEvent(ev.title, ev.desc) ? 1 : 0,
        ],
      );
    }
  });
}

/**
 * Version de l'algorithme de nettoyage (eventTitle / isLowQuality /
 * mapCategory / isListTitle / repairOrphanDateWords).
 * Incrémenter quand ces fonctions changent : le nettoyage complet de la base
 * est alors rejoué une seule fois au lancement suivant, puis plus jamais.
 * v4 : titres « Liste de… » remplacés, catégories recalculées, « Le, » réparé.
 * v5 : « tempête » ne fait plus une catastrophe, « de a été » réparé.
 * v6 : « en mai et, » réparé, révoltes rangées en Guerres.
 * v7 : mots-clés « Politique » (élection, traité, couronnement…).
 * v8 : titres refaits (ce qui s'est passé plutôt que le nom de la page), textes violents repérés.
 */
const CLEANUP_VERSION = '8';
/** Dernière version ayant changé le calcul des catégories (celles de Wikidata sont conservées ensuite). */
const CATEGORY_RULES_VERSION = 7;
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
  const redoCategories = Number(done?.value ?? 0) < CATEGORY_RULES_VERSION;

  const rows = await db.getAllAsync<{
    id: string; title: string; desc: string; year: number; lang: string; category: string; sensitive: number;
  }>(
    `SELECT id, title, desc, year, lang, category, sensitive FROM wiki_events`,
  );
  const toDelete: string[] = [];
  const toUpdate: Array<{ id: string; title: string; desc: string; category: string; sensitive: number }> = [];
  for (let i = 0; i < rows.length; i++) {
    // Rend la main régulièrement : l'écran d'accueil reste fluide pendant le
    // nettoyage de plusieurs milliers de lignes.
    if (i > 0 && i % 200 === 0) await new Promise((r) => setTimeout(r, 0));
    const row = rows[i];
    const lang = (row.lang as WikiLang) || 'fr';
    const baseTitle = (row.title ?? '').split(' — ')[0];
    // Événements rattachés à une page « année / décennie » (titre « 0s — … ») :
    // leur titre et leur texte révèlent la date → supprimés.
    if (isDateLikeTitle(baseTitle)) { toDelete.push(row.id); continue; }

    // Descriptions abîmées par l'ancien filtre de dates (« Le, une bombe… »).
    // Ces anciennes lignes n'ont plus le séparateur « \n\n » : la phrase de
    // l'événement est alors la première phrase.
    let desc = repairOrphanDateWords(row.desc ?? '');
    let { sentence, extract } = splitEventDesc(desc);
    if (!extract) {
      const end = desc.search(/[.!?]\s+(?=\p{Lu})|。(?=.)/u);
      const minEnd = lang === 'zh' ? 8 : 20;
      if (end > minEnd) { sentence = desc.substring(0, end + 1); extract = desc.substring(end + 1).trim(); }
    }

    // Carte titrée d'après une page de liste (« Liste des évêques d'Uzès ») :
    // titre tiré du texte, résumé de la liste retiré.
    let title = OLD_ENRICHED_RE.test(row.title) ? baseTitle : row.title;
    if (isListTitle(baseTitle)) {
      title = titleFromText(sentence, lang);
      desc = sentence;
      extract = '';
    }

    const enrichedTitle = eventTitle(title, sentence);
    if (isLowQuality(enrichedTitle, desc, lang)) { toDelete.push(row.id); continue; }
    const category = redoCategories ? mapCategory(`${title} ${sentence}`, extract) : row.category;
    const sensitive = isSensitiveEvent(enrichedTitle, sentence) ? 1 : 0;
    if (enrichedTitle !== row.title || desc !== row.desc || category !== row.category || sensitive !== row.sensitive) {
      toUpdate.push({ id: row.id, title: enrichedTitle, desc, category, sensitive });
    }
  }
  await runInTransaction(async () => {
    for (const id of toDelete) {
      await db.runAsync(`DELETE FROM wiki_events WHERE id = ?`, [id]);
    }
    for (const u of toUpdate) {
      await db.runAsync(
        `UPDATE wiki_events SET title = ?, desc = ?, category = ?, sensitive = ? WHERE id = ?`,
        [u.title, u.desc, u.category, u.sensitive, u.id],
      );
    }
    await db.runAsync(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [CLEANUP_SETTING_KEY, CLEANUP_VERSION],
    );
  });
}

/** Condition SQL écartant les textes violents, sauf si le joueur a choisi de les voir. */
export function safeTextSql(alias = ''): string {
  return showsSensitiveImages() ? '' : ` AND ${alias ? `${alias}.` : ''}sensitive = 0`;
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
    await afterInteractions();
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
    await afterInteractions();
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
    await afterInteractions();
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

    await afterInteractions();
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

/** Ordre de tirage du jour : propre à chaque événement, identique sur tous les téléphones. */
function dailyRank(date: string, id: string): number {
  const key = `${date}|${id}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}

/**
 * Choisit `count` événements dans l'ordre du jour, en variant les époques :
 * jamais deux fois la même année, et trois cartes au plus par siècle tant que
 * la liste le permet.
 */
function pickForDay<T extends { id: string; year: number }>(list: T[], date: string, count: number): T[] {
  const order = [...list].sort((x, y) => dailyRank(date, x.id) - dailyRank(date, y.id) || (x.id < y.id ? -1 : 1));
  const years = new Set<number>();
  const centuries = new Map<number, number>();
  const picked: T[] = [];
  for (const e of order) {
    if (picked.length === count) return picked;
    const century = Math.floor(e.year / 100);
    if (years.has(e.year) || (centuries.get(century) ?? 0) >= 3) continue;
    years.add(e.year);
    centuries.set(century, (centuries.get(century) ?? 0) + 1);
    picked.push(e);
  }
  for (const e of order) {
    if (picked.length === count) break;
    if (!years.has(e.year)) { years.add(e.year); picked.push(e); }
  }
  return picked;
}

/**
 * Événements de Wikipédia arrivés un même jour de l'année que `date`, prêts
 * pour le défi : fiches complètes, sans récit violent. Une seule requête, et
 * la même liste pour tout le monde. null si Wikipédia ne répond pas.
 */
async function fetchDailyCandidates(lang: WikiLang, date: Date): Promise<WikiEvent[] | null> {
  try {
    const url = feedUrl(lang, date.getMonth() + 1, date.getDate()).replace('/all/', '/events/');
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const data = await response.json();
    const out = new Map<string, WikiEvent>();
    for (const evt of (data?.events ?? []) as any[]) {
      const year = typeof evt?.year === 'number' ? evt.year : NaN;
      const text = typeof evt?.text === 'string' ? evt.text.trim() : '';
      const page = pickMainPage(evt);
      if (!Number.isFinite(year) || year > END_YEAR || text.length < 8 || !page?.title) continue;
      const built = buildBasicEvent(evt, text, lang);
      if (!built?.pageTitle) continue;
      const desc = built.desc.length > 3000 ? `${built.desc.substring(0, 3000)}…` : built.desc;
      const title = eventTitle(built.pageTitle, text);
      if (isLowQuality(title, desc, lang) || isSensitiveEvent(title, desc)) continue;
      const id = `${lang}-${page.title}#${year}`.substring(0, 200);
      if (out.has(id)) continue;
      out.set(id, {
        id, title, desc, year, lang,
        category: mapCategory(`${built.title} ${text}`, splitEventDesc(desc).extract),
        difficulty: estimateDifficulty(year),
        source: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title)}`,
      });
    }
    return [...out.values()];
  } catch {
    return null;
  }
}

/**
 * Les 7 événements du défi du jour : des faits arrivés un même jour de
 * l'année (« un 20 décembre »), pris dans la page « Ce jour-là » de Wikipédia.
 *
 * Tout le monde a le même défi sans que personne ne l'envoie : chaque
 * téléphone lit la même source et applique le même tirage. Rien de ce qui
 * s'affiche ne vient donc d'un autre joueur, et le classement compare des
 * parties comparables. S'il manque des cartes, on complète avec les fiches
 * livrées avec l'app (même tirage). Hors connexion, le défi n'utilise que
 * ces fiches et reste hors classement.
 *
 * Le défi est mémorisé dans `daily_events` : il ne change plus de la journée.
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

  const candidates = await withTimeout(fetchDailyCandidates(lang, now), 12000, null);
  const fromWiki = pickForDay(candidates ?? [], today, DAILY_CHALLENGE_SIZE);
  const result: DailyEvent[] = fromWiki.map((e) => ({
    id: e.id, _source: 'wiki', title: e.title, desc: e.desc, year: e.year,
    category: e.category, difficulty: e.difficulty, source: e.source,
  }));
  if (result.length < DAILY_CHALLENGE_SIZE) {
    const rows = await db.getAllAsync<any>(
      'SELECT CAST(id AS TEXT) AS id, title, desc, year, category, difficulty, source_url FROM events',
    );
    const used = new Set(result.map((e) => e.year));
    const extra = pickForDay(rows.filter((r) => !used.has(r.year)), today, DAILY_CHALLENGE_SIZE - result.length);
    for (const r of extra) {
      result.push({
        id: r.id, _source: 'local', title: r.title, desc: r.desc ?? '', year: r.year,
        category: r.category, difficulty: r.difficulty, source: r.source_url ?? '',
      });
    }
  }

  await runInTransaction(async () => {
    // Fiches Wikipédia gardées sur le téléphone : Encyclopédie et Révision les retrouvent.
    for (const e of fromWiki) {
      await db.runAsync(
        `INSERT OR IGNORE INTO wiki_events
          (id, title, desc, year, category, difficulty, source, fetched_date, lang, sensitive)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [e.id, e.title, e.desc, e.year, e.category, e.difficulty, e.source, today, lang],
      );
    }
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
    await db.runAsync('DELETE FROM daily_events WHERE date < ?', [localDateString(new Date(now.getTime() - 7 * 86400000))]);
  });
  if (candidates) await markDailyRanked(today, lang);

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
  date: string = localDateString(),
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO daily_played (date, score, events_count, completed)
     VALUES (?, ?, ?, 1)`,
    [date, score, eventsCount],
  );
}
