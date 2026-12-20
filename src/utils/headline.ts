/**
 * Titre et texte d'une fiche tirée de « Ce jour-là » (Wikipédia).
 *
 * Le nom de la page liée n'est pas toujours un titre (« Macau », « Elizabeth
 * II », « Guerre civile ») : on préfère dire ce qui s'est passé, avec le début
 * de la phrase de l'événement, coupé à un endroit naturel. Jamais de phrase
 * interrompue par « … » : à défaut de coupe propre, on garde le nom de la page.
 */

const CJK_RE = /[\u3400-\u9fff]/;

/** Pages dont le nom EST l'événement : « Bataille de Marignan », « Traité de Paris »… */
const EVENT_PAGE_RE = new RegExp([
  '^(?:premi[eè]re |deuxi[eè]me |seconde )?(?:bataille|si[eè]ge|combat|trait[ée]|[ée]lections?|naufrage|couronnement|sacre|proclamation)\\b',
  '\\b(?:battle|siege|treaty|coronation|sinking) of\\b', '\\belections?$', '\\belection,',
  '^(?:batalla|sitio|asedio|tratado|elecciones|coronaci[oó]n|hundimiento)\\b',
  '(?:muharebesi|ku[şs]atmas[ıi]|antla[şs]mas[ıi]|se[çc]imleri)$',
  '(?:之战|之戰|战役|戰役|条约|條約|选举|選舉)$',
].join('|'), 'iu');

/** Début de phrase qui ne tient pas tout seul (« Après la bataille… », « In the… »). */
const DEPENDENT_START_RE = /^(?:après|avant|lors|pendant|suite|depuis|durant|alors|quand|bien|selon|à|au|aux|en|dans|sur|par|pour|during|after|before|following|in|at|on|as|while|when|with|by|for|from|under|tras|durante|después|antes|al|en|con|por|para|según|mientras|a (?:\d+|orillas|bordo|causa|partir|las|los|la|unos|unas))\s/iu;
/** Mots devant lesquels on peut couper une longue phrase sans virgule. */
/** Après une virgule : suite normale de la phrase (et non une apposition). */
const CONTINUES_RE = /^(?:who|which|whose|where|when|while|with|and|but|\p{L}+ing|qui|dont|où|lors|alors|ce|après|avec|et|mais|\p{L}+ant|que|donde|cuando|con|y|pero|\p{L}+ndo)\s/iu;
const SOFT_BREAK_RE = /\s(?=(?:who|which|while|when|after|before|during|since|killing|leaving|causing|becoming|making|following|qui|alors que|lorsque|lors d|après|avant|dont|pendant|depuis|tuant|faisant|causant|devenant|cuando|tras|mientras|durante|desde|donde|dejando|convirtiéndose)\s?)/giu;

function firstSentence(text: string): string {
  const t = (text ?? '').split('\n\n')[0].replace(/\s+/g, ' ').trim();
  // Fin de phrase : un point après un mot d'au moins 4 lettres (pas « St. » ni « J. »).
  const m = /^(.*?[\p{L}\p{N})»"”]{4,})[.!?](?=\s+[\p{Lu}«"“])/u.exec(t);
  return (m ? m[1] : t).replace(/[.。;,:\s]+$/u, '');
}

/** Début de la phrase qui se comprend seul, ou '' si aucune coupe n'est propre. */
export function headlineFrom(text: string): string {
  const s = firstSentence(text);
  const cjk = CJK_RE.test(s);
  const [min, max] = cjk ? [8, 30] : [24, 96];
  if (!s) return '';
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  if (s.length <= max) return cap(s);

  const comma = s.search(cjk ? /[，；、]/u : /[,;]\s|\s[–—(]/u);
  // Une virgule trop tôt sépare le sujet de son apposition : « Constance, commandant… ».
  if (comma >= 0 && comma < min) return '';
  let cut = comma >= min && comma <= max ? comma : -1;
  if (cut < 0 && !cjk) {
    for (const m of s.matchAll(SOFT_BREAK_RE)) {
      if (m.index >= min && m.index <= max) cut = m.index;
    }
  }
  if (cut < 0) return '';
  const head = s.slice(0, cut).trim();
  // Guillemets ou parenthèse restés ouverts : coupe refusée.
  const open = (a: string, b: string) => head.split(a).length !== head.split(b).length;
  // « X, ville de Y, fait… » : la première virgule ouvre une apposition, le verbe vient après.
  if (cut === comma && !cjk) {
    const next = s.slice(cut).replace(/^[\s,;–—(]+/, '');
    if (/[,)]\s/.test(next) && !CONTINUES_RE.test(next)) return '';
  }
  if (DEPENDENT_START_RE.test(head) || open('(', ')') || open('«', '»') || open('“', '”') || head.split('"').length % 2 === 0) return '';
  return cap(head);
}

/** Titre d'une fiche, à partir du nom de la page liée et du texte de l'événement. */
export function eventTitle(pageTitle: string, text: string): string {
  const page = pageTitle.trim().replace(/\s*\((?:\d{1,4}|.*\d{3,4}.*)\)$/u, '');
  if (EVENT_PAGE_RE.test(page)) return page;
  return headlineFrom(text) || page || pageTitle;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/[\s.,;:!?…]+$/u, '').trim();

/**
 * Texte à afficher sous le titre, sans répéter celui-ci : la suite de la
 * phrase, puis le contexte de l'article.
 */
export function bodyWithoutTitle(title: string, desc: string): string {
  const text = (desc ?? '').trim();
  const cut = text.indexOf('\n\n');
  const sentence = cut < 0 ? text : text.slice(0, cut);
  const context = cut < 0 ? '' : text.slice(cut + 2);
  const t = norm(title);
  if (!t || !norm(sentence).startsWith(t)) return text;
  // Un simple nom (« Louis XIV ») n'est pas une répétition : la phrase reste entière.
  if (t.length < (CJK_RE.test(t) ? 8 : 24) && norm(sentence) !== t) return text;
  const rest = sentence.trim().slice(title.trim().length).replace(/^[\s.,;:。，；]+/u, '');
  if (norm(rest).length < 3) return context;
  return context ? `… ${rest}\n\n${context}` : `… ${rest}`;
}
