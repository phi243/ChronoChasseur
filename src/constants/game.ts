import { i18n } from '../i18n';

export const START_YEAR = -3000;
export const END_YEAR = new Date().getFullYear();
export const BASE_PIXELS_PER_YEAR = 0.5;
export const EXTRA_PADDING = 100;

/*
 * Toutes les couleurs d'identité (époques, catégories, modes) ont la même
 * luminosité : assez foncées pour porter du texte blanc, assez claires pour se
 * voir sur le thème sombre. Pour un petit texte : `accent(couleur)` (useTheme).
 */
export const ERAS = [
  { key: 'antiquite',   label: 'Antiquité',     yearMin: -3000, yearMax: 499,      color: '#9D6933' },
  { key: 'moyenage',    label: 'Moyen Âge',     yearMin: 500,   yearMax: 1499,     color: '#76781D' },
  { key: 'renaissance', label: 'Renaissance',   yearMin: 1500,  yearMax: 1699,     color: '#1D7C4D' },
  { key: 'lumieres',    label: 'Lumières',      yearMin: 1700,  yearMax: 1799,     color: '#A0672C' },
  { key: 'xix',         label: 'XIXe siècle',   yearMin: 1800,  yearMax: 1899,     color: '#356DA7' },
  { key: 'xx',          label: 'XXe siècle',    yearMin: 1900,  yearMax: 1999,     color: '#6161B5' },
  { key: 'xxi',         label: 'XXIe siècle',   yearMin: 2000,  yearMax: END_YEAR, color: '#227766' },
];

/** Clé i18n du libellé de chaque ère (`eras.*`). */
export const ERA_I18N_KEY: Record<string, string> = {
  antiquite:   'eras.antiquity',
  moyenage:    'eras.middleAges',
  renaissance: 'eras.renaissance',
  lumieres:    'eras.enlightenment',
  xix:         'eras.nineteenth',
  xx:          'eras.twentieth',
  xxi:         'eras.twentyFirst',
};

export const CATEGORIES = [
  { key: 'science',     label: 'Science & Tech', color: '#137864' },
  { key: 'politique',   label: 'Politique',       color: '#675DC2' },
  { key: 'guerres',     label: 'Guerres',          color: '#B44722' },
  { key: 'art',         label: 'Art & Culture',    color: '#A04C8A' },
  { key: 'exploration', label: 'Exploration',      color: '#1E6CB9' },
  { key: 'sport',       label: 'Sport',            color: '#985D19' },
  { key: 'religion',    label: 'Religion',         color: '#86652C' },
  { key: 'economie',    label: 'Économie',         color: '#227950' },
  { key: 'desastre',    label: 'Désastres',        color: '#5F6B7C' },
];

/** Libellé traduit d'une catégorie (repli : libellé FR, puis la clé brute). */
export function getCategoryLabel(key: string): string {
  const cat = CATEGORIES.find((c) => c.key === key);
  if (!cat) return key;
  return i18n.t(`categories.${key}`, { defaultValue: cat.label });
}

/**
 * Siècle n (« 21e siècle », « 21st century », « 1er s. av. J.-C. »), avec
 * l'ordinal propre au français et à l'anglais.
 */
export function centuryLabel(n: number, bc: boolean): string {
  const ordinal = i18n.locale === 'fr' ? (n === 1 ? '1er' : `${n}e`)
    : i18n.locale === 'en' ? `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
      : String(n);
  return i18n.t(bc ? 'game.centuryBC' : 'game.century', { n: ordinal });
}

/** Libellé traduit d'une ère (repli : libellé FR). */
export function getEraLabel(key: string): string {
  const era = ERAS.find((e) => e.key === key);
  const i18nKey = ERA_I18N_KEY[key];
  if (!era) return key;
  return i18nKey ? i18n.t(i18nKey, { defaultValue: era.label }) : era.label;
}

/** Formate une année pour l'affichage (« 500 av. J.-C. » pour les années négatives). */
export function formatYear(year: number): string {
  if (year < 0) return `${Math.abs(year)} ${i18n.t('common.bc')}`;
  return String(year);
}
