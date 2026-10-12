/**
 * Lancement d'un jeu « À la carte » (jeu + filtre éventuel), en solo, à deux
 * sur ce téléphone ou dans un salon en ligne. Partagé par l'accueil et
 * l'écran de choix du thème / siècle / pays.
 */
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, GameFilters } from '../navigation/AppNavigator';
import type { CustomGame } from '../constants/modes';
import { createRoom, getOrCreatePseudo } from '../services/multiplayerService';
import { getLanguagePref } from '../services/settingsService';
import { cleanFilters } from './gameFilters';

// Seul `navigate` sert : tout écran de la pile convient.
type Nav = Pick<NativeStackNavigationProp<RootStackParamList>, 'navigate'>;

export function launchSolo(navigation: Nav, game: CustomGame, filters?: GameFilters): void {
  const f = cleanFilters(filters);
  if (game === 'avantapres') navigation.navigate('AvantApres', { filters: f });
  else if (game === 'frise') navigation.navigate('Frise', { filters: f });
  else navigation.navigate('Jeu', { mode: game, ...f });
}

/** À deux sur ce téléphone : duel classique (Expert : sans catégorie) ou duel relatif. */
export function launchLocal(navigation: Nav, game: CustomGame, filters?: GameFilters): void {
  const f = cleanFilters(filters);
  if (game === 'avantapres' || game === 'frise') navigation.navigate('DuoLocal', { mode: game, filters: f });
  else navigation.navigate('Duel', { filters: f, expert: game === 'expert' });
}

/**
 * Salon en ligne. Sprint devient la Course (les deux joueurs en même temps,
 * 90 s) ; Marathon et Entraînement libre deviennent le duel « Classique »
 * (au tour par tour). L'erreur éventuelle est gérée par l'appelant.
 */
export async function launchOnline(navigation: Nav, game: CustomGame, filters?: GameFilters): Promise<void> {
  const roomMode = game === 'avantapres' || game === 'frise' || game === 'expert'
    ? game
    : game === 'sprint' ? 'course' : 'classique';
  const pseudo = await getOrCreatePseudo();
  const res = await createRoom(pseudo, getLanguagePref(), roomMode, cleanFilters(filters));
  navigation.navigate('MultijoueurLobby', { code: res.code, role: 'host' });
}

/** Ce que devient le jeu en ligne (tour par tour), pour le choix Solo / À deux / En ligne. */
export function onlineDescFor(game: string, t: (k: string, p?: any) => string): string {
  if (game === 'avantapres') return t('duo.avantApresDesc');
  if (game === 'frise') return t('duo.friseDesc');
  if (game === 'expert') return t('duo.expertOnlineDesc');
  if (game === 'sprint') return t('duo.raceOnlineDesc');
  return t('duo.classicOnlineDesc');
}
