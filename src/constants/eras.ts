import { ERAS } from './game';

/**
 * Les sept époques telles qu'on les voit : couleur du ciel (affiches, tiroirs,
 * cartes), teinte pâle (fond de jeu clair), teinte de nuit (fond de jeu
 * sombre), couleur du sol. Les textes posés sur `sky` sont toujours en encre.
 */
export type EraKey = 'antiquite' | 'moyenage' | 'renaissance' | 'lumieres' | 'xix' | 'xx' | 'xxi';

export interface EraLook {
  key: EraKey;
  sky: string;
  ground: string;
  pale: string;
  night: string;
  deep: string;
  /** Décor (600 × 240, ciel transparent) et sa petite version. */
  scene: number;
  mini: number;
  seal: number;
  sealEmpty: number;
}

/** Encre : textes et boutons sur les couleurs d'époque, en clair comme en sombre. */
export const INK = '#16130F';

export const ERA_LOOKS: EraLook[] = [
  { key: 'antiquite', sky: '#F0B13A', ground: '#B9782A', pale: '#FBE7B8', night: '#4A3110', deep: '#8A4F12', scene: require('../../assets/art/decor-ant.webp'), mini: require('../../assets/art/decor-ant-mini.webp'), seal: require('../../assets/art/sceau-ant.webp'), sealEmpty: require('../../assets/art/sceau-vide-ant.webp') },
  { key: 'moyenage', sky: '#74B58A', ground: '#23533B', pale: '#D3E8D6', night: '#1D4632', deep: '#1F5A3D', scene: require('../../assets/art/decor-moy.webp'), mini: require('../../assets/art/decor-moy-mini.webp'), seal: require('../../assets/art/sceau-moy.webp'), sealEmpty: require('../../assets/art/sceau-vide-moy.webp') },
  { key: 'renaissance', sky: '#EE7A57', ground: '#9C3519', pale: '#FBD5C6', night: '#5E2110', deep: '#A5351A', scene: require('../../assets/art/decor-ren.webp'), mini: require('../../assets/art/decor-ren-mini.webp'), seal: require('../../assets/art/sceau-ren.webp'), sealEmpty: require('../../assets/art/sceau-vide-ren.webp') },
  { key: 'lumieres', sky: '#8ACCDF', ground: '#3F8257', pale: '#D6EEF5', night: '#1B4757', deep: '#1C6680', scene: require('../../assets/art/decor-lum.webp'), mini: require('../../assets/art/decor-lum-mini.webp'), seal: require('../../assets/art/sceau-lum.webp'), sealEmpty: require('../../assets/art/sceau-vide-lum.webp') },
  { key: 'xix', sky: '#B3A6D1', ground: '#4A3D70', pale: '#E5DFF1', night: '#3A2F5C', deep: '#57448A', scene: require('../../assets/art/decor-xix.webp'), mini: require('../../assets/art/decor-xix-mini.webp'), seal: require('../../assets/art/sceau-xix.webp'), sealEmpty: require('../../assets/art/sceau-vide-xix.webp') },
  { key: 'xx', sky: '#6B93F2', ground: '#1B347F', pale: '#D5E0FC', night: '#1B3273', deep: '#1F47B8', scene: require('../../assets/art/decor-xxe.webp'), mini: require('../../assets/art/decor-xxe-mini.webp'), seal: require('../../assets/art/sceau-xxe.webp'), sealEmpty: require('../../assets/art/sceau-vide-xxe.webp') },
  { key: 'xxi', sky: '#F598BA', ground: '#8C2B55', pale: '#FCDCE7', night: '#60203D', deep: '#A82E62', scene: require('../../assets/art/decor-xxi.webp'), mini: require('../../assets/art/decor-xxi-mini.webp'), seal: require('../../assets/art/sceau-xxi.webp'), sealEmpty: require('../../assets/art/sceau-vide-xxi.webp') },
];

export function eraLook(key: string | null | undefined): EraLook {
  return ERA_LOOKS.find((e) => e.key === key) ?? ERA_LOOKS[3];
}

/** Époque d'une année (hors bornes : la plus proche). */
export function eraLookAt(year: number): EraLook {
  return eraLook((ERAS.find((e) => year <= e.yearMax) ?? ERAS[ERAS.length - 1]).key);
}

/** Les trois familles de jeux, chacune sa couleur. */
export const FAMILY = { date: '#F3BD52', compare: '#8ACCDF', look: '#F598BA' } as const;
/** Encre de chaque joueur, à deux : le tampon violet et le tampon brique. */
export const PLAYER_INK = ['#5B2BB0', '#A8400F'] as const;
/** Salle de musée des jeux d'images. */
export const MUSEUM = { wall: '#7C2C4B', floor: '#4E1A2E', rail: '#A24A6C' } as const;
