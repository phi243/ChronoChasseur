import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { i18n, setLanguage as applyLanguage, LangCode, SUPPORTED_LANGUAGES } from './index';
import { getLanguagePref, setLanguagePref, onSettingsReloaded } from '../services/settingsService';
import { seedDatabase } from '../database/seed';

interface LanguageContextValue {
  language: LangCode;
  setLanguage: (code: LangCode) => Promise<void>;
  availableLanguages: typeof SUPPORTED_LANGUAGES;
  /** Force un re-render des composants qui consomment t() après changement. */
  bumpKey: number;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

/**
 * Fournit la langue active. Les réglages sont déjà chargés par App.tsx avant
 * le montage (et la langue du téléphone détectée au premier lancement), donc
 * on initialise l'état de façon synchrone — pas de flash en français.
 */
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LangCode>(() => {
    const initial = getLanguagePref();
    applyLanguage(initial);
    return initial;
  });
  const [bumpKey, setBumpKey] = useState(0);

  const setLanguage = useCallback(async (code: LangCode) => {
    applyLanguage(code);
    setLanguageState(code);
    setBumpKey((k) => k + 1);
    try {
      await setLanguagePref(code);
    } catch {}
  }, []);

  // Langue récupérée depuis le compte en ligne : appliquée sans redémarrer.
  useEffect(() => onSettingsReloaded(() => {
    const code = getLanguagePref();
    applyLanguage(code);
    setLanguageState(code);
    setBumpKey((k) => k + 1);
  }), []);

  // Les fiches livrées avec l'app suivent la langue (sans effet si elles y sont déjà).
  useEffect(() => { seedDatabase(language).catch(() => {}); }, [language]);

  const value = useMemo<LanguageContextValue>(
    () => ({ language, setLanguage, availableLanguages: SUPPORTED_LANGUAGES, bumpKey }),
    [language, bumpKey, setLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside <LanguageProvider>');
  return ctx;
}

type TFunction = (key: string, params?: Record<string, string | number>) => string;

/**
 * Hook de traduction. La fonction renvoyée change d'identité quand la langue
 * change, ce qui suffit à re-rendre (et à recalculer les `useMemo([t])`).
 */
export function useT(): TFunction {
  const { bumpKey } = useLanguage();
  return useMemo<TFunction>(
    () => (key, params) => i18n.t(key, params),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bumpKey],
  );
}
