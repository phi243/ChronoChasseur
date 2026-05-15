import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { i18n, setLanguage as applyLanguage, detectDeviceLanguage, LangCode, SUPPORTED_LANGUAGES } from './index';
import { getSettings, setLanguagePref } from '../services/settingsService';

interface LanguageContextValue {
  language: LangCode;
  setLanguage: (code: LangCode) => Promise<void>;
  availableLanguages: typeof SUPPORTED_LANGUAGES;
  /** Force un re-render des composants qui consomment t() après changement. */
  bumpKey: number;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LangCode>('fr');
  const [bumpKey, setBumpKey] = useState(0);

  // Au boot : on lit la pref persistée (settingsService) ; à défaut, langue OS.
  useEffect(() => {
    (async () => {
      try {
        const s = await getSettings();
        const stored = s.language as LangCode | undefined;
        if (stored && SUPPORTED_LANGUAGES.some((l) => l.code === stored)) {
          applyLanguage(stored);
          setLanguageState(stored);
        } else {
          const detected = detectDeviceLanguage();
          applyLanguage(detected);
          setLanguageState(detected);
        }
      } catch {
        applyLanguage('fr');
        setLanguageState('fr');
      } finally {
        setBumpKey((k) => k + 1);
      }
    })();
  }, []);

  const setLanguage = async (code: LangCode) => {
    applyLanguage(code);
    setLanguageState(code);
    setBumpKey((k) => k + 1);
    try {
      await setLanguagePref(code);
    } catch {}
  };

  const value = useMemo<LanguageContextValue>(
    () => ({ language, setLanguage, availableLanguages: SUPPORTED_LANGUAGES, bumpKey }),
    [language, bumpKey]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside <LanguageProvider>');
  return ctx;
}

/**
 * Hook utilitaire : raccourci pour `t(key, params)` qui forces un re-render
 * automatique quand la langue change (via `bumpKey`).
 */
export function useT(): (key: string, params?: Record<string, string | number>) => string {
  const { bumpKey } = useLanguage();
  // bumpKey est lu pour déclencher re-render ; pas besoin de l'utiliser dans la fct
  void bumpKey;
  return (key: string, params?: Record<string, string | number>) => i18n.t(key, params);
}
