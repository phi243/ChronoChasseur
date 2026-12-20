import { FAMILY } from './eras';
import type { CustomGame, ImageMode } from './modes';

/** Les huit jeux : leur dessin, leur famille (donc leur couleur). */
export type PlayableGame = CustomGame | ImageMode;

export const GAME_ART: Record<PlayableGame, { art: number; color: string }> = {
  marathon:   { art: require('../../assets/art/jeu-marathon.webp'), color: FAMILY.date },
  sprint:     { art: require('../../assets/art/jeu-sprint.webp'), color: FAMILY.date },
  expert:     { art: require('../../assets/art/jeu-expert.webp'), color: FAMILY.date },
  libre:      { art: require('../../assets/art/jeu-libre.webp'), color: FAMILY.date },
  avantapres: { art: require('../../assets/art/jeu-avant.webp'), color: FAMILY.compare },
  frise:      { art: require('../../assets/art/jeu-frise.webp'), color: FAMILY.compare },
  img_epoque: { art: require('../../assets/art/jeu-epoque.webp'), color: FAMILY.look },
  img_quiz:   { art: require('../../assets/art/jeu-montre.webp'), color: FAMILY.look },
};

export function gameArt(mode: string): { art: number; color: string } {
  return GAME_ART[mode as PlayableGame] ?? GAME_ART.marathon;
}
