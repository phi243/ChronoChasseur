/**
 * Contenu sensible dans les textes venus de Wikipédia.
 *
 * Les sujets de guerre ou de politique restent dans le jeu (c'est de
 * l'histoire) ; sont écartés par défaut les récits de massacres, d'attentats,
 * d'exécutions, de tortures, de meurtres, et les bilans de victimes. Le joueur
 * peut les réactiver dans les Réglages (« Contenu sensible »), avec les images.
 *
 * Les fiches livrées avec l'app sont écrites sobrement : elles ne passent pas
 * par ce filtre.
 */

const WORDS_RE = new RegExp([
  // Français
  'massacr', 'g[ée]nocid', 'shoah', 'holocaust', 'attentat', 'terroris', 'tuerie', 'fusillade', 'prises? d.otages?',
  'ex[ée]cut(?:ion|[ée]e?s?\\b)', 'pendaison', '\\bpendue?s?\\b', 'd[ée]capit', 'guillotin', 'lynch', 'tortur', '\\bviols?\\b',
  '[ée]gorg', 'poignard', '\\bmeurtr', 'tueur', 'p[ée]dophil', 'charnier', 'suicid', 'kamikaze',
  'camps? (?:de concentration|d.extermination|de la mort)', 'br[ûu]l[ée]e?s? vi(?:f|ve)',
  // Anglais
  'execut(?:ed|es|ion)', '\\bhanged\\b', 'behead', '\\brap(?:e|ed|es|ist)\\b', 'shootings?\\b', 'gunm[ae]n', 'stabb(?:ed|ing)',
  'murder', 'serial killer', 'hostage', 'kidnap', 'bombings?\\b', 'suicide bomb', '(?:concentration|extermination|death) camps?', 'mass graves?',
  // Espagnol
  'masacr', 'matanza', 'atentado', 'ejecuci[oó]n', 'ejecutad[oa]s?', 'ahorcad', 'lincha', 'tiroteo', 'apu[ñn]al', 'asesino en serie',
  'rehenes', 'secuestr', 'campos? de (?:concentraci[oó]n|exterminio)', 'fosas? com[úu]n', 'violaciones? sexual',
  // Turc
  'katliam', 'soyk[ıi]r[ıi]m', 'ter[öo]r', 'intihar', '\\bidam', 'giyotin', 'lin[çc]\\b', 'i[şs]kence', 'tecav[üu]z', 'cinayet',
  'silahl[ıi] sald[ıi]r', 'bombal[ıi]', 'rehin', 'toplama kamp', 'toplu mezar',
  // Chinois (simplifié et traditionnel)
  '屠杀', '屠殺', '种族灭绝', '種族滅絕', '恐怖(?:袭击|襲擊|攻击|攻擊|分子|主义|主義)', '处决', '處決', '绞刑', '絞刑', '斩首', '斬首', '酷刑',
  '强奸', '強姦', '枪击', '槍擊', '自杀', '自殺', '人质', '人質', '绑架', '綁架', '集中营', '集中營', '凶杀', '兇殺', '谋杀', '謀殺', '惨案', '慘案',
].join('|'), 'iu');

/** Bilan de victimes (« 230 morts », « killing 12 », « 45 kişi öldü », « 30人死亡 »). */
const TOLL_RE = new RegExp([
  '\\d[\\d\\s.,]*\\s*(?:personnes\\s+)?(?:morts|tu[ée]e?s|victimes|bless[ée]s)\\b',
  '\\b(?:tuant|tue|tuent)\\b[^.]{0,24}\\d',
  '\\bkill(?:s|ed|ing)\\b[^.]{0,24}\\d', '\\d[\\d,]*\\s+(?:people\\s+)?(?:are\\s+|were\\s+)?(?:killed|dead|deaths|injured|wounded)\\b',
  '\\d[\\d\\s.]*\\s*(?:personas\\s+)?(?:muertos|fallecidos|heridos|v[ií]ctimas)\\b', '\\bmueren\\b[^.]{0,24}\\d', '\\bmatando\\b[^.]{0,24}\\d',
  '\\d[\\d.]*\\s*(?:ki[şs]i|insan)[^.]{0,40}(?:[öo]ld[üu]|hayat[ıi]n[ıi] kaybet|yaraland)', '\\d[\\d.]*\\s*(?:[öo]l[üu]|yaral[ıi])\\b',
  '\\d+\\s*(?:余|多|餘)?(?:人|名)[^。，]{0,10}(?:死亡|遇难|罹難|遇難|丧生|喪生|身亡|受伤|受傷)',
].join('|'), 'iu');

/** L'événement raconte-t-il une violence ? (titre et phrase de l'événement, pas l'article entier) */
export function isSensitiveEvent(title: string, desc: string): boolean {
  const sentence = (desc ?? '').split('\n\n')[0].slice(0, 500);
  const text = `${title ?? ''} ${sentence}`;
  return WORDS_RE.test(text) || TOLL_RE.test(text);
}
