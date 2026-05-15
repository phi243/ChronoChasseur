/**
 * Setup i18n pour Chrono-Chasseur (L7).
 *
 * 5 langues supportées : FR (default), EN, ES, ZH (chinois simplifié), TR (turc).
 *
 * - On utilise `i18n-js` pour la résolution des clés.
 * - On utilise `expo-localization` pour détecter la langue du téléphone à la
 *   première installation. Si la langue détectée n'est pas dans nos 5 langues,
 *   on retombe sur FR (langue de référence).
 * - L'utilisateur peut ensuite forcer une langue manuellement dans Réglages
 *   (cf. `LanguageContext` + `SettingsScreen`).
 *
 * Toutes les chaînes traduites passent par `t('key.path')`. Les clés sont
 * organisées par écran/feature (cf. fichiers `translations/*.ts`).
 */

import { I18n } from 'i18n-js';
import * as Localization from 'expo-localization';

import fr from './fr';
import en from './en';
import es from './es';
import zh from './zh';
import tr from './tr';

export type LangCode = 'fr' | 'en' | 'es' | 'zh' | 'tr';

export const SUPPORTED_LANGUAGES: { code: LangCode; label: string; flag: string }[] = [
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'es', label: 'Español', flag: '🇪🇸' },
  { code: 'zh', label: '中文', flag: '🇨🇳' },
  { code: 'tr', label: 'Türkçe', flag: '🇹🇷' },
];

export const i18n = new I18n({ fr, en, es, zh, tr });

i18n.enableFallback = true;
i18n.defaultLocale = 'fr';
i18n.locale = 'fr';

/**
 * Détecte la langue de l'OS et retourne le code supporté correspondant.
 * Fallback : 'fr'.
 */
export function detectDeviceLanguage(): LangCode {
  try {
    const locales = Localization.getLocales();
    if (Array.isArray(locales) && locales.length > 0) {
      const tag = (locales[0].languageCode ?? '').toLowerCase();
      if (tag.startsWith('fr')) return 'fr';
      if (tag.startsWith('en')) return 'en';
      if (tag.startsWith('es')) return 'es';
      if (tag.startsWith('zh')) return 'zh';
      if (tag.startsWith('tr')) return 'tr';
    }
  } catch {}
  return 'fr';
}

/**
 * Change la langue active. Appelé depuis le LanguageContext.
 */
export function setLanguage(code: LangCode): void {
  i18n.locale = code;
}

/**
 * Helper : raccourci de traduction. Utilise `i18n.t` mais expose une signature
 * propre pour TypeScript. Accepte des paramètres pour interpolation `{{var}}`.
 */
export function t(key: string, params?: Record<string, string | number>): string {
  return i18n.t(key, params);
}
