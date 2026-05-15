// src/theme/ThemeContext.tsx
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, ColorSchemeName } from 'react-native';
import {
  getThemeColor as readThemeColor,
  getThemeMode as readThemeMode,
  setThemeColor as persistThemeColor,
  setThemeMode as persistThemeMode,
} from '../services/settingsService';

// =================================================================
// Types
// =================================================================
export type ThemeType      = 'dark' | 'light';   // valeur résolue (jamais 'system')
export type ThemeMode      = 'system' | 'light' | 'dark';
export type ThemeColorKey  = 'green' | 'blue' | 'purple' | 'amber';

export interface ThemeColors {
  background: string;
  surface:    string;
  text:       string;
  textDim:    string;
  primary:    string;
  border:     string;
}

interface PaletteEntry {
  label: string;
  swatch: string;          // couleur visible dans le sélecteur
  light: ThemeColors;
  dark:  ThemeColors;
}

// =================================================================
// Palettes — chaque clé a ses 2 variantes (claire + sombre)
// =================================================================
export const PALETTES: Record<ThemeColorKey, PaletteEntry> = {
  green: {
    label: 'Vert sapin',
    swatch: '#1D9E75',
    light: { background: '#FAFAFA', surface: '#FFFFFF', text: '#1A1A2E', textDim: '#6B7280', primary: '#1D9E75', border: '#E5E7EB' },
    dark:  { background: '#0B1426', surface: '#131F33', text: '#FFFFFF', textDim: '#4A6B8C', primary: '#2EC692', border: '#1E2F4C' },
  },
  blue: {
    label: 'Bleu nuit',
    swatch: '#2563EB',
    light: { background: '#FAFAFA', surface: '#FFFFFF', text: '#0F172A', textDim: '#64748B', primary: '#2563EB', border: '#E2E8F0' },
    dark:  { background: '#0B1A2E', surface: '#13243F', text: '#FFFFFF', textDim: '#7B92B0', primary: '#60A5FA', border: '#1E2F4C' },
  },
  purple: {
    label: 'Pourpre',
    swatch: '#7C3AED',
    light: { background: '#FAFAFA', surface: '#FFFFFF', text: '#1F1334', textDim: '#6B6184', primary: '#7C3AED', border: '#E8E2F0' },
    dark:  { background: '#16101F', surface: '#221833', text: '#FFFFFF', textDim: '#8B7BA6', primary: '#A78BFA', border: '#2D2243' },
  },
  amber: {
    label: 'Ambre',
    swatch: '#D97706',
    light: { background: '#FAFAFA', surface: '#FFFFFF', text: '#231A0F', textDim: '#7A6A52', primary: '#D97706', border: '#EFE5D2' },
    dark:  { background: '#1F1408', surface: '#2C1F11', text: '#FFFFFF', textDim: '#A38B6F', primary: '#FBBF24', border: '#3F2C18' },
  },
};

export const DEFAULT_COLOR: ThemeColorKey = 'green';
export const DEFAULT_MODE:  ThemeMode      = 'system';

// =================================================================
// Compat héritage : ancien export `THEMES` (clair/sombre) basé sur la palette par défaut
// — ne pas supprimer pour ne pas casser d'éventuels imports `import { THEMES } from`.
// =================================================================
export const THEMES: Record<ThemeType, ThemeColors> = {
  light: PALETTES[DEFAULT_COLOR].light,
  dark:  PALETTES[DEFAULT_COLOR].dark,
};

// =================================================================
// Context
// =================================================================
interface ThemeContextValue {
  /** valeur résolue : light | dark (pour `theme === 'dark'`) */
  theme: ThemeType;
  /** mode choisi par l'utilisateur : system | light | dark */
  themeMode: ThemeMode;
  /** palette choisie par l'utilisateur */
  themeColor: ThemeColorKey;
  /** couleurs résolues (palette × variante) */
  colors: ThemeColors;
  /** liste des palettes pour l'écran Réglages */
  palettes: typeof PALETTES;

  /** Bascule simple light <-> dark (legacy). Force le mode à 'light' ou 'dark'. */
  toggleTheme: () => void;
  setThemeMode:  (m: ThemeMode) => void;
  setThemeColor: (c: ThemeColorKey) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  themeMode: DEFAULT_MODE,
  themeColor: DEFAULT_COLOR,
  colors: PALETTES[DEFAULT_COLOR].dark,
  palettes: PALETTES,
  toggleTheme:   () => {},
  setThemeMode:  () => {},
  setThemeColor: () => {},
});

// =================================================================
// Provider
// =================================================================
export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  // Au montage, lit les préférences enregistrées (settingsService doit être initialisé avant).
  const [themeMode,  setThemeModeState]  = useState<ThemeMode>(() => readThemeMode());
  const [themeColor, setThemeColorState] = useState<ThemeColorKey>(() => readThemeColor());

  // Suit la valeur système (uniquement utilisée si themeMode === 'system')
  const [systemScheme, setSystemScheme] = useState<ColorSchemeName>(Appearance.getColorScheme());
  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => setSystemScheme(colorScheme));
    return () => sub.remove();
  }, []);

  const resolvedTheme: ThemeType = useMemo(() => {
    if (themeMode === 'light') return 'light';
    if (themeMode === 'dark')  return 'dark';
    return systemScheme === 'dark' ? 'dark' : 'light';
  }, [themeMode, systemScheme]);

  const colors = PALETTES[themeColor][resolvedTheme];

  const setThemeMode = (m: ThemeMode) => {
    setThemeModeState(m);
    persistThemeMode(m).catch(() => {});
  };

  const setThemeColor = (c: ThemeColorKey) => {
    setThemeColorState(c);
    persistThemeColor(c).catch(() => {});
  };

  const toggleTheme = () => {
    // bascule explicite : on quitte le mode système et on alterne light/dark
    setThemeMode(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  return (
    <ThemeContext.Provider
      value={{
        theme: resolvedTheme,
        themeMode,
        themeColor,
        colors,
        palettes: PALETTES,
        toggleTheme,
        setThemeMode,
        setThemeColor,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
