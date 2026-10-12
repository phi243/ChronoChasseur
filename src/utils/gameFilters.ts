/**
 * Filtres des parties « À la carte » (thème, siècle, pays) : type de filtre,
 * libellé lisible et clé d'enregistrement des parties.
 *
 * Une partie filtrée n'entre pas dans les records du mode normal (un Marathon
 * limité à un siècle donne des écarts bien plus faibles) : elle est
 * enregistrée sous `mode:filtre:valeur` (« marathon:thematique:sport »,
 * « sprint:siecle:1700 »), soit un record par jeu et par filtre exact. Les
 * statistiques d'un mode la comptent quand même (cf. constants/modes →
 * modeFilterSql).
 */
import type { GameFilters } from '../navigation/AppNavigator';
import { getCategoryLabel, formatYear, END_YEAR } from '../constants/game';
import { getCountryLabelTranslated } from './country';

export type FilterKind = 'thematique' | 'siecle' | 'pays';
export const FILTER_KINDS: readonly FilterKind[] = ['thematique', 'siecle', 'pays'];

/** Anciens modes « à la carte » (sans vies ni chrono), devenus l'Entraînement libre. */
export const LEGACY_FILTER_MODES: readonly string[] = FILTER_KINDS;

/** Type du filtre appliqué, ou null pour une partie sur tous les événements. */
export function filterKindOf(f?: GameFilters | null): FilterKind | null {
  if (!f) return null;
  if (f.countryKey) return 'pays';
  if (f.category) return 'thematique';
  if (f.yearMin !== undefined || f.yearMax !== undefined) return 'siecle';
  return null;
}

/** Ne garde que les filtres renseignés (Firestore refuse les valeurs `undefined`). */
export function cleanFilters(f?: GameFilters | null): GameFilters {
  const out: GameFilters = {};
  if (!f) return out;
  if (f.category) out.category = f.category;
  if (f.countryKey) out.countryKey = f.countryKey;
  if (f.yearMin !== undefined) out.yearMin = f.yearMin;
  if (f.yearMax !== undefined) out.yearMax = f.yearMax;
  return out;
}

/** Clé d'enregistrement de la partie : le mode seul, ou `mode:filtre:valeur`. */
export function sessionModeKey(mode: string, f?: GameFilters | null): string {
  const kind = filterKindOf(f);
  if (!kind || !f) return mode;
  const value = kind === 'pays' ? f.countryKey : kind === 'thematique' ? f.category : String(f.yearMin ?? f.yearMax ?? '');
  return `${mode}:${kind}:${value}`;
}

/** Relit une clé d'enregistrement : mode de base et filtre (clés anciennes comprises). */
export function parseSessionKey(key: string): { mode: string; filters: GameFilters } {
  const [mode, kind, value] = key.split(':');
  const filters: GameFilters = {};
  if (kind === 'pays' && value) filters.countryKey = value;
  else if (kind === 'thematique' && value) filters.category = value;
  else if (kind === 'siecle' && value && /^-?\d+$/.test(value)) {
    filters.yearMin = Number(value);
    filters.yearMax = Math.min(END_YEAR, Number(value) + 99);
  }
  return { mode, filters };
}

/** Mode de base d'une clé enregistrée (« marathon:siecle » → « marathon »). */
export function baseModeOf(key: string): string {
  return key.split(':')[0];
}

/** Libellé du filtre (« Sport », « XVIIIᵉ siècle », « Japon »), ou chaîne vide. */
export function describeFilters(f: GameFilters | null | undefined, t: (k: string, p?: any) => string): string {
  const kind = filterKindOf(f);
  if (!kind || !f) return '';
  if (kind === 'pays') return getCountryLabelTranslated(f.countryKey!);
  if (kind === 'thematique') return getCategoryLabel(f.category!);
  const min = f.yearMin;
  const max = f.yearMax;
  // Un siècle exact (tel que proposé par l'écran de choix) : son nom.
  if (min !== undefined && max !== undefined && (max - min === 99 || max === END_YEAR) && Math.abs(min) % 100 === 0) {
    return min < 0
      ? t('game.centuryBC', { n: Math.floor(Math.abs(min) / 100) })
      : t('game.century', { n: Math.floor(min / 100) + 1 });
  }
  return `${min !== undefined ? formatYear(min) : '…'} → ${max !== undefined ? formatYear(max) : '…'}`;
}

/** Libellé « Mode · filtre » (ou le mode seul). */
export function withFilterLabel(modeLabel: string, f: GameFilters | null | undefined, t: (k: string, p?: any) => string): string {
  const fl = describeFilters(f, t);
  return fl ? `${modeLabel} · ${fl}` : modeLabel;
}
