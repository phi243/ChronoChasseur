/**
 * Pseudos : filtre des mots injurieux, haineux ou sexuels.
 *
 * Le pseudo est le seul texte libre qu'un joueur montre aux autres
 * (classement du jour, salons). Il est vérifié à la saisie, et de nouveau à
 * l'affichage : un pseudo envoyé par une version modifiée de l'app est masqué.
 */

/** Radicaux interdits partout dans le pseudo (assez longs pour ne pas toucher un vrai nom). */
const ANYWHERE = [
  // Français
  'connard', 'connasse', 'salaud', 'encule', 'putain', 'pouffiasse', 'bougnoul', 'youpin',
  'pedophil', 'niquetamere', 'niktamer', 'filsdepute', 'tagueule', 'couille', 'branleur', 'tarlouze',
  // Anglais
  'fuck', 'bitch', 'nigger', 'nigga', 'faggot', 'asshole', 'whore', 'cocksuck', 'motherf', 'rapist', 'pussy', 'vagina', 'porn',
  // Espagnol
  'mierda', 'cabron', 'gilipollas', 'maricon', 'hijodeputa', 'pendejo', 'chingad',
  // Turc
  'orospu', 'siktir', 'amcik', 'yarrak', 'pezevenk',
  // Haine, terreur
  'hitler', 'heilh', 'himmler', 'daesh', 'binladen',
  // Chinois
  '傻逼', '傻屄', '操你', '草泥马', '妈的', '媽的', '他妈', '他媽', '婊子', '强奸', '強姦', '鸡巴', '雞巴', '贱人', '賤人', '支那',
];

/** Mots interdits seulement s'ils sont isolés (« Pute », pas « Computer »). */
const WHOLE_WORD = [
  'pute', 'putes', 'salope', 'salopes', 'batard', 'bite', 'bites', 'cul', 'chatte', 'nique', 'pd', 'fdp', 'ntm', 'merde', 'viol', 'violeur',
  'tapette', 'negre', 'nazi', 'nazis', 'kkk',
  'shit', 'cunt', 'dick', 'cock', 'slut', 'fag', 'rape', 'sex', 'sexe', 'penis',
  'puta', 'puto', 'culo', 'polla', 'verga', 'amk', 'kahpe', 'gavat', 'ibne',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's' };

/** Minuscules, sans accents, chiffres-lettres remis en lettres. */
function fold(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[013457@$]/g, (c) => LEET[c] ?? c);
}

export function isOffensivePseudo(pseudo: string): boolean {
  const folded = fold(pseudo);
  // Sans séparateurs (« p.u.t.a.i.n ») ni lettres répétées (« fuuuck »).
  const joined = folded.replace(/[^\p{L}\p{N}]/gu, '');
  const squeezed = joined.replace(/(.)\1{2,}/gu, '$1');
  if (ANYWHERE.some((w) => joined.includes(w) || squeezed.includes(w))) return true;
  const words = folded.split(/[^\p{L}\p{N}]+/u);
  // Mot suivi de chiffres (« pute75 ») : comparé aussi sans les chiffres du pseudo d'origine.
  const bare = fold(pseudo.replace(/\d+$/, '')).split(/[^\p{L}]+/u);
  return [...words, ...bare].some((w) => WHOLE_WORD.includes(w));
}
