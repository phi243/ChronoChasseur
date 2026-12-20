// src/theme/ThemeContext.tsx
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, ColorSchemeName } from 'react-native';
import {
  getThemeMode as readThemeMode,
  setThemeMode as persistThemeMode,
  getHomeDecor as readHomeDecor,
  setHomeDecor as persistHomeDecor,
  onSettingsReloaded,
  type HomeDecor,
} from '../services/settingsService';

/**
 * Couleurs de l'app. Les pages sont sobres (blanc ou encre) : la couleur vient
 * des affiches d'époque (constants/eras). Le violet du tampon est réservé à la
 * réponse du joueur.
 */
export type ThemeType = 'dark' | 'light';   // valeur résolue (jamais 'system')
export type ThemeMode = 'system' | 'light' | 'dark';

export interface ThemeColors {
  /** Page. */
  background: string;
  /** Pavé posé sur la page (tuile, ligne, champ). */
  surface: string;
  /** Fond des écrans de jeu, derrière les fiches. */
  desk: string;
  /** Papier d'une fiche, d'une fenêtre. */
  card: string;
  text: string;
  textDim: string;
  border: string;
  /** Liens, icônes, contours actifs : l'encre. */
  primary: string;
  /** Bouton principal, et le texte posé dessus. */
  primaryFill: string;
  onPrimary: string;
  /** Encre du tampon : la réponse du joueur, et le bouton qui la valide. */
  stamp: string;
  onStamp: string;
  success: string;
  danger: string;
  warn: string;
  /** Adversaire, alerte douce. */
  alert: string;
}

const LIGHT: ThemeColors = {
  background: '#FFFFFF', surface: '#F1EDE4', desk: '#F1EDE4', card: '#FFFFFF',
  text: '#16130F', textDim: '#625B50', border: '#D9D3C6',
  primary: '#16130F', primaryFill: '#16130F', onPrimary: '#FFFFFF',
  stamp: '#5B2BB0', onStamp: '#FFFFFF',
  success: '#1B7045', danger: '#B92C1C', warn: '#865000', alert: '#A8400F',
};

const DARK: ThemeColors = {
  background: '#15120D', surface: '#28231B', desk: '#1E1A14', card: '#2C261D',
  text: '#FBF7EE', textDim: '#BDB3A2', border: '#463E32',
  primary: '#FBF7EE', primaryFill: '#FBF7EE', onPrimary: '#15120D',
  stamp: '#BB9CFF', onStamp: '#15120D',
  success: '#6FD39C', danger: '#FF8F7E', warn: '#F2B441', alert: '#FFA274',
};

/** Couleurs d'un thème hors du contexte (écran de chargement). */
export function themeColors(theme: ThemeType): ThemeColors {
  return theme === 'dark' ? DARK : LIGHT;
}

interface ThemeContextValue {
  theme: ThemeType;
  themeMode: ThemeMode;
  colors: ThemeColors;
  /** Époque affichée sur l'accueil : choisie par le joueur, ou une par jour. */
  homeDecor: HomeDecor;
  setHomeDecor: (d: HomeDecor) => void;
  setThemeMode: (m: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  themeMode: 'system',
  colors: LIGHT,
  homeDecor: 'daily',
  setHomeDecor: () => {},
  setThemeMode: () => {},
});

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => readThemeMode());
  const [homeDecor, setHomeDecorState] = useState<HomeDecor>(() => readHomeDecor());

  // Réglages récupérés depuis le compte en ligne : appliqués tout de suite.
  useEffect(() => onSettingsReloaded(() => {
    setThemeModeState(readThemeMode());
    setHomeDecorState(readHomeDecor());
  }), []);

  const [systemScheme, setSystemScheme] = useState<ColorSchemeName>(Appearance.getColorScheme());
  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => setSystemScheme(colorScheme));
    return () => sub.remove();
  }, []);

  const theme: ThemeType = themeMode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : themeMode;
  const colors = themeColors(theme);

  const setThemeMode = useCallback((m: ThemeMode) => {
    setThemeModeState(m);
    persistThemeMode(m).catch(() => {});
  }, []);
  const setHomeDecor = useCallback((d: HomeDecor) => {
    setHomeDecorState(d);
    persistHomeDecor(d).catch(() => {});
  }, []);

  const value = useMemo(
    () => ({ theme, themeMode, colors, homeDecor, setHomeDecor, setThemeMode }),
    [theme, themeMode, colors, homeDecor, setHomeDecor, setThemeMode],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => useContext(ThemeContext);
