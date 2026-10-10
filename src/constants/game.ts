import { i18n } from '../i18n';

export const START_YEAR = -3000;
export const END_YEAR = new Date().getFullYear();
export const BASE_PIXELS_PER_YEAR = 0.5;
export const EXTRA_PADDING = 100;

export const ERAS = [
  { key: 'antiquite',   label: 'Antiquité',     yearMin: -3000, yearMax: 499,      color: '#B4783A' },
  { key: 'moyenage',    label: 'Moyen Âge',     yearMin: 500,   yearMax: 1499,     color: '#888A21' },
  { key: 'renaissance', label: 'Renaissance',   yearMin: 1500,  yearMax: 1699,     color: '#1D7C4D' },
  { key: 'lumieres',    label: 'Lumières',      yearMin: 1700,  yearMax: 1799,     color: '#A66B2E' },
  { key: 'xix',         label: 'XIXe siècle',   yearMin: 1800,  yearMax: 1899,     color: '#2C5A8A' },
  { key: 'xx',          label: 'XXe siècle',    yearMin: 1900,  yearMax: 1999,     color: '#3A3A7C' },
  { key: 'xxi',         label: 'XXIe siècle',   yearMin: 2000,  yearMax: END_YEAR, color: '#1B5E50' },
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
  { key: 'science',     label: 'Science & Tech', color: '#0D7C66' },
  { key: 'politique',   label: 'Politique',       color: '#3C3489' },
  { key: 'guerres',     label: 'Guerres',          color: '#993C1D' },
  { key: 'art',         label: 'Art & Culture',    color: '#534AB7' },
  { key: 'exploration', label: 'Exploration',      color: '#185FA5' },
  { key: 'sport',       label: 'Sport',            color: '#633806' },
  { key: 'religion',    label: 'Religion',         color: '#7A5C28' },
  { key: 'economie',    label: 'Économie',         color: '#1F6F4A' },
  { key: 'desastre',    label: 'Désastres',        color: '#712B13' },
];

/** Libellé traduit d'une catégorie (repli : libellé FR, puis la clé brute). */
export function getCategoryLabel(key: string): string {
  const cat = CATEGORIES.find((c) => c.key === key);
  if (!cat) return key;
  return i18n.t(`categories.${key}`, { defaultValue: cat.label });
}

export function getCategoryColor(key: string): string {
  return CATEGORIES.find((c) => c.key === key)?.color ?? '#8A8A8A';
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
