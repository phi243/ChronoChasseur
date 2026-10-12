/**
 * Masquage « anti-spoiler » des indices de date dans le texte d'un événement.
 *
 * Principe : on ne SUPPRIME rien (ce qui rendait certaines phrases
 * incompréhensibles), on REMPLACE les indices par `????` uniquement pendant
 * que le joueur cherche. Le texte d'origine reste intact en base et s'affiche
 * en entier dans le détail après la réponse.
 *
 * Sont masqués :
 *   - l'année exacte et toute année proche (± YEAR_WINDOW ans), y compris
 *     dans les plages « 1914-1918 », les décennies « 1780s », « 1789年 »…
 *     Un nombre de moins de 4 chiffres n'est masqué que s'il ressemble à une
 *     année (précédé de « en », « in », « año »… ou suivi de « av. J.-C. »,
 *     « BC », « 年 »…) pour ne pas cacher « 300 soldats » ;
 *   - les siècles proches (« XVIIIᵉ siècle », « 18th century », « siglo XVIII »,
 *     « 18. yüzyıl », « 18世纪 ») et les décennies (« années 1780 », « années 80 ») ;
 *   - les millénaires ;
 *   - une date complète dont l'année est masquée devient un seul masque
 *     (« Le 23 juin 1985, » → « Le ????, ») : ni jour ni mois isolés.
 */

export const MASK = '????';

/** Écart (en années) en deçà duquel une autre année du texte est considérée comme un indice. */
const YEAR_WINDOW = 100;
/** Écart (en siècles) en deçà duquel un siècle mentionné est masqué. */
const CENTURY_WINDOW = 2;

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };

function romanToInt(s: string): number | null {
  const up = s.toUpperCase();
  if (!/^[IVXLCDM]+$/.test(up)) return null;
  let total = 0;
  for (let i = 0; i < up.length; i++) {
    const v = ROMAN[up[i]];
    const next = ROMAN[up[i + 1]] ?? 0;
    total += v < next ? -v : v;
  }
  return total > 0 && total < 100 ? total : null;
}

/** Siècle « signé » d'une année : 1789 → 18, -500 → -5, 50 → 1. */
function centuryOf(year: number): number {
  if (year > 0) return Math.ceil(year / 100);
  return -Math.max(1, Math.ceil(Math.abs(year) / 100));
}

// Mots qui, juste avant un nombre, indiquent qu'il s'agit d'une année.
// (Volontairement sans « de », « et », « of »… trop fréquents devant une quantité.)
const YEAR_PREFIX = [
  'en', 'vers', 'dès', 'depuis', 'jusqu\'en', 'an', 'l\'an', 'année', 'courant',
  'in', 'since', 'until', 'till', 'around', 'circa', 'c.', 'ca.', 'year',
  'ad', 'a.d.', 'anno', 'bc', 'bce', 'ce',
  'año', 'hacia', 'desde', 'hasta',
];
// Unité juste après le nombre (« en 300 ans », « 200 soldats ») → ce n'est pas une date.
const DURATION_RE = /^\s*(?:ans|années|years|años|jours|days|mois|months|km|kg|hommes|soldats|men|soldiers|morts|victimes|dead|personnes|people)\b/i;
// Marqueurs qui, juste après un nombre, indiquent une année.
const YEAR_SUFFIX_RE = /^\s*(?:av\.?\s*J\.?-?C\.?|apr\.?\s*J\.?-?C\.?|avant\s+J\.?-?C\.?|BCE?|CE|AD|a\.\s*C\.|d\.\s*C\.|a\.C\.|d\.C\.|年|yılı|yılında|yılları|['’]?(?:da|de|ta|te|den|dan|ten|tan|nde|nda)\b)/i;

const NUMBER_RE = /(\d{1,4})(s|'s|’s|er|e|ᵉ|th)?(?![\d])/g;

/** Masque les indices de date d'un texte, pour un événement de l'année `year`. */
export function maskYearHints(text: string, year: number): string {
  if (!text) return text;
  const absYear = Math.abs(year);
  const trueCentury = centuryOf(year);
  let out = text;

  // 1) Siècles (avant les nombres, car « 18th century » contient « 18 »).
  const centuryPatterns: { re: RegExp; num: (m: RegExpExecArray) => number | null; bc: (m: RegExpExecArray) => boolean }[] = [
    {
      // XVIIIᵉ siècle, 18e siècle, 18th century, 18. yüzyıl (+ av. J.-C. / BC éventuel)
      re: /\b([IVXLC]+|\d{1,2})(?:e|er|ère|ème|ᵉ|ᵉʳ|th|st|nd|rd|\.)?\s*(siècles?|century|centuries|yüzyıl\w*)(\s*(?:av\.?\s*J\.?-?C\.?|avant\s+J\.?-?C\.?|BCE?|MÖ))?/giu,
      num: (m) => (/^\d+$/.test(m[1]) ? Number(m[1]) : romanToInt(m[1])),
      bc: (m) => !!m[3],
    },
    {
      // siglo XVIII, siglo 18 (+ a. C.)
      re: /\b(siglos?)\s+([IVXLC]+|\d{1,2})\b(\s*(?:a\.\s*C\.|a\.C\.|antes de Cristo))?/giu,
      num: (m) => (/^\d+$/.test(m[2]) ? Number(m[2]) : romanToInt(m[2])),
      bc: (m) => !!m[3],
    },
    {
      // 18世纪 / 公元前5世纪
      re: /(公元前)?(\d{1,2})\s*世纪/gu,
      num: (m) => Number(m[2]),
      bc: (m) => !!m[1],
    },
  ];
  for (const p of centuryPatterns) {
    out = out.replace(p.re, (...args) => {
      const m = args.slice(0, -2) as unknown as RegExpExecArray;
      const n = p.num(m);
      if (n === null) return m[0];
      const signed = p.bc(m) ? -n : n;
      return Math.abs(signed - trueCentury) <= CENTURY_WINDOW ? MASK : m[0];
    });
  }

  // 2) Millénaires : toujours masqués (indice trop fort pour l'Antiquité).
  out = out.replace(/\b([IVX]+|\d)(?:e|er|ᵉ|th|st|nd|rd|\.)?\s*(millénaires?|millennium|millennia|milenio|binyıl)\b/giu, MASK);

  // 3) Décennies abrégées : « années 80 », « the '80s ».
  const shortDecade = Math.floor((absYear % 100) / 10) * 10;
  out = out.replace(/\b(années|anni|años)\s+(\d{2})\b/giu, (all, w, d) =>
    Math.abs(Number(d) - shortDecade) <= 20 ? `${w} ${MASK}` : all);
  out = out.replace(/['’](\d{2})s\b/g, (all, d) =>
    Math.abs(Number(d) - shortDecade) <= 20 ? MASK : all);

  // 4) Nombres ressemblant à une année proche.
  out = out.replace(NUMBER_RE, (all: string, digits: string, suffix: string | undefined, offset: number, str: string) => {
    const n = Number(digits);
    // Partie d'un nombre plus grand (« 12 500 », « 3,5 », « 1.200 »).
    const before = str.slice(Math.max(0, offset - 2), offset);
    if (/\d[\s.,]$/.test(before) || /[\d\p{L}]$/u.test(before)) return all;
    const after = str.slice(offset + all.length, offset + all.length + 2);
    if (/^[.,]\d/.test(after) || /^\s?%/.test(after)) return all;

    // Décennie notée « 1780s », « 0s », « 1910's » : masquée si proche de la bonne décennie.
    if (suffix && /^['’]?s$/.test(suffix)) {
      const decade = Math.floor(absYear / 10) * 10;
      return Math.abs(n - decade) <= 20 ? MASK : all;
    }

    const near = n === absYear || Math.abs(n - absYear) <= YEAR_WINDOW;
    if (!near) return all;
    if (digits.length === 4 || n === absYear && n >= 100) return MASK;

    // Nombre court : il faut un contexte d'année avant ou après.
    const prevWord = str.slice(Math.max(0, offset - 16), offset).trim().split(/\s+/).pop()?.toLowerCase() ?? '';
    const tail = str.slice(offset + all.length, offset + all.length + 16);
    if (DURATION_RE.test(tail)) return all;
    if (YEAR_PREFIX.includes(prevWord) || YEAR_SUFFIX_RE.test(tail)) return MASK;
    // Après un mois (« 27 janvier 98 », « mai 973 ») : c'est une année,
    // sauf le jour d'une date anglaise (« March 15, 44 BC »).
    const prevWords = str.slice(Math.max(0, offset - 30), offset).trim().toLowerCase().split(/\s+/);
    const afterMonth = isMonthName(prevWord)
      || (/^del?$/.test(prevWord) && isMonthName(prevWords[prevWords.length - 2] ?? '')); // « enero de 98 »
    if (afterMonth && !(digits.length <= 2 && /^(?:st|nd|rd|th)?,?\s+\d/.test(tail))) return MASK;
    if (/[-–—]\s*$/.test(str.slice(Math.max(0, offset - 3), offset))) return MASK; // fin de plage « 1914-18 »
    return all;
  });

  // 5) Nettoyage : « ????-???? » → « ???? », masques répétés.
  out = out.replace(new RegExp(`\\?{4}(?:\\s*[-–—/]\\s*\\?{4})+`, 'g'), MASK);

  // 6) Date complète dont l'année est masquée : tout le groupe devient un seul
  //    masque (« Le 23 juin ????, » → « Le ????, »), sans jour ni mois isolés.
  out = out.replace(FULL_DATE_DMY_RE, (_all, lead: string) => lead + MASK);
  out = out.replace(FULL_DATE_MDY_RE, (_all, lead: string) => lead + MASK);
  out = out.replace(FULL_DATE_ZH_RE, MASK);
  return out;
}

// Mois (fr / en / es / tr), pour reconnaître une date complète.
export const MONTHS =
  'janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre|' +
  'january|february|march|april|may|june|july|august|september|october|november|december|' +
  'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|' +
  'ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık';
let monthSet: Set<string> | null = null;
function isMonthName(word: string): boolean {
  if (!monthSet) monthSet = new Set(MONTHS.split('|'));
  return monthSet.has(word.replace(/[,.;:]+$/, ''));
}
// « 23 juin ???? », « 1er mai ???? », « 23 de junio de ???? », « 23 Haziran ???? », « 4 July ???? »
const FULL_DATE_DMY_RE = new RegExp(
  `(^|[^\\p{L}\\p{N}])(?:(?:\\d{1,2}|\\?{4})(?:er|ᵉʳ|st|nd|rd|th)?\\s+(?:de\\s+|of\\s+)?)?(?:${MONTHS})\\s+(?:de\\s+|del\\s+)?\\?{4}`,
  'giu');
// « June 23, ???? »
const FULL_DATE_MDY_RE = new RegExp(
  `(^|[^\\p{L}\\p{N}])(?:${MONTHS})\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\?{4}`,
  'giu');
// « ????年6月23日 »
const FULL_DATE_ZH_RE = /\?{4}\s*年\s*\d{1,2}\s*月(?:\s*\d{1,2}\s*日)?/gu;
