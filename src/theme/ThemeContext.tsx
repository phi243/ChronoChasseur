// src/theme/ThemeContext.tsx
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, ColorSchemeName } from 'react-native';
import {
  getThemeColor as readThemeColor,
  getThemeMode as readThemeMode,
  setThemeColor as persistThemeColor,
  setThemeMode as persistThemeMode,
  isParchmentEnabled as readParchmentEnabled,
  setParchmentEnabled as persistParchmentEnabled,
  onSettingsReloaded,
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

  /**
   * L12 — Couleur des ornements de coin (parchment).
   * En light : sépia chaud (assorti au beige parchemin).
   * En dark  : brass / or pâle.
   */
  ornament:        string;
  /**
   * L12 — Opacité des ornements (0..1). En light on a un fond clair, donc
   * on peut se permettre une opacité plus marquée. En dark on baisse.
   */
  ornamentOpacity: number;
}

interface PaletteEntry {
  label: string;
  swatch: string;          // couleur visible dans le sélecteur
  light: ThemeColors;
  dark:  ThemeColors;
}

// =================================================================
// Palettes — chaque clé a ses 2 variantes (claire + sombre)
//
// L12 — En light, les `background` adoptent des tons parchemin (beige
// crème, légèrement teinté selon la palette). En dark, les fonds restent
// sombres mais on ajoute les champs `ornament` + `ornamentOpacity`.
//
// L15-HF4 — En dark, les fonds des thèmes Vert / Pourpre / Ambre étaient
// trop teintés (bleuté pour Vert et Pourpre, orangé pour Ambre). On passe
// sur une base de gris sombre **neutre** commune à ces 3 palettes ; seule
// la couleur `primary` (accent) garde sa teinte. Le thème Bleu conserve
// son fond bleu nuit (c'est sa nature même). Les bordures, surfaces et
// textDim sont aussi neutralisés pour les 3 palettes non-bleues.
// =================================================================
export const PALETTES: Record<ThemeColorKey, PaletteEntry> = {
  green: {
    label: 'Vert sapin',
    swatch: '#1D9E75',
    light: {
      background: '#F5EAD2',  // parchemin beige chaud
      surface:    '#FFFCF2',  // crème pour les cartes (contraste léger avec parchemin)
      text:       '#1A1A2E',
      textDim:    '#6B7280',
      primary:    '#1D9E75',
      border:     '#E0D2B0',
      ornament:        '#8B6B3F',
      ornamentOpacity: 0.22,
    },
    // L15-HF4 — fonds neutres gris sombre (au lieu de bleu nuit).
    dark:  {
      background: '#0E1116',
      surface:    '#1A1E25',
      text:       '#FFFFFF',
      textDim:    '#8A94A3',
      primary:    '#2EC692',
      border:     '#262B33',
      ornament:        '#D4B97A',
      ornamentOpacity: 0.14,
    },
  },
  blue: {
    label: 'Bleu nuit',
    swatch: '#2563EB',
    light: {
      background: '#EFE6CE',
      surface:    '#FFFCF2',
      text:       '#0F172A',
      textDim:    '#64748B',
      primary:    '#2563EB',
      border:     '#DAC9A8',
      ornament:        '#806A3A',
      ornamentOpacity: 0.22,
    },
    dark:  {
      background: '#0B1A2E',
      surface:    '#13243F',
      text:       '#FFFFFF',
      textDim:    '#7B92B0',
      primary:    '#60A5FA',
      border:     '#1E2F4C',
      ornament:        '#C9B07A',
      ornamentOpacity: 0.14,
    },
  },
  purple: {
    label: 'Pourpre',
    swatch: '#7C3AED',
    light: {
      background: '#F2E4D0',
      surface:    '#FFFCF2',
      text:       '#1F1334',
      textDim:    '#6B6184',
      primary:    '#7C3AED',
      border:     '#DECDB3',
      ornament:        '#7A5832',
      ornamentOpacity: 0.22,
    },
    // L15-HF4 — fonds neutres gris sombre (au lieu de pourpre sombre).
    dark:  {
      background: '#0E1116',
      surface:    '#1A1E25',
      text:       '#FFFFFF',
      textDim:    '#8A94A3',
      primary:    '#A78BFA',
      border:     '#262B33',
      ornament:        '#CDB07A',
      ornamentOpacity: 0.14,
    },
  },
  amber: {
    label: 'Ambre',
    swatch: '#D97706',
    light: {
      background: '#F7E8C9',  // parchemin ambré (le plus marqué)
      surface:    '#FFFCF2',
      text:       '#231A0F',
      textDim:    '#7A6A52',
      primary:    '#D97706',
      border:     '#E5D2A8',
      ornament:        '#8C6020',
      ornamentOpacity: 0.24,
    },
    // L15-HF4 — fonds neutres gris sombre (au lieu de brun orangé).
    dark:  {
      background: '#0E1116',
      surface:    '#1A1E25',
      text:       '#FFFFFF',
      textDim:    '#8A94A3',
      primary:    '#FBBF24',
      border:     '#262B33',
      ornament:        '#F4CE7A',
      ornamentOpacity: 0.16,
    },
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

  /**
   * L13 hotfix — état du décor parchemin. Lifté dans le context (au lieu du
   * cache settingsService) pour que `<ParchmentBackground />` se re-render
   * automatiquement quand on toggle l'option dans Réglages.
   */
  parchmentEnabled: boolean;

  /** Bascule simple light <-> dark (legacy). Force le mode à 'light' ou 'dark'. */
  toggleTheme: () => void;
  setThemeMode:  (m: ThemeMode) => void;
  setThemeColor: (c: ThemeColorKey) => void;
  /** L13 hotfix — toggle décor parchemin (met à jour le state + persiste en DB). */
  setParchmentEnabled: (v: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  themeMode: DEFAULT_MODE,
  themeColor: DEFAULT_COLOR,
  colors: PALETTES[DEFAULT_COLOR].dark,
  palettes: PALETTES,
  parchmentEnabled: true,
  toggleTheme:   () => {},
  setThemeMode:  () => {},
  setThemeColor: () => {},
  setParchmentEnabled: () => {},
});

// =================================================================
// Provider
// =================================================================
export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  // Au montage, lit les préférences enregistrées (settingsService doit être initialisé avant).
  const [themeMode,  setThemeModeState]  = useState<ThemeMode>(() => readThemeMode());
  const [themeColor, setThemeColorState] = useState<ThemeColorKey>(() => readThemeColor());
  // L13 hotfix — état parchemin lifté ici (init = lecture cache settings déjà chargé par App.tsx).
  const [parchmentEnabled, setParchmentEnabledState] = useState<boolean>(() => readParchmentEnabled());

  // Réglages récupérés depuis le compte en ligne : on les applique tout de suite.
  useEffect(() => onSettingsReloaded(() => {
    setThemeModeState(readThemeMode());
    setThemeColorState(readThemeColor());
    setParchmentEnabledState(readParchmentEnabled());
  }), []);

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

  /**
   * L13 hotfix — toggle décor parchemin. Met à jour l'état React immédiatement
   * (re-render de tous les consommateurs, dont <ParchmentBackground/>) puis
   * persiste en DB en arrière-plan.
   */
  const setParchmentEnabled = (v: boolean) => {
    setParchmentEnabledState(v);
    persistParchmentEnabled(v).catch(() => {});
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
        parchmentEnabled,
        toggleTheme,
        setThemeMode,
        setThemeColor,
        setParchmentEnabled,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
