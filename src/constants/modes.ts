/**
 * Référentiel des modes de jeu : libellé, couleur et icône, partagés par
 * l'accueil, l'écran de fin, les records et les statistiques (une seule
 * source de vérité = une app cohérente).
 */
import type { IconName } from '../components/AppIcon';

export interface ModeInfo {
  /** Clé i18n du nom du mode. */
  labelKey: string;
  color: string;
  icon: IconName;
}

export const MODE_INFO: Record<string, ModeInfo> = {
  marathon:   { labelKey: 'modes.marathon.name',        color: '#1D9E75', icon: 'infinite' },
  sprint:     { labelKey: 'modes.sprint.name',          color: '#D85A30', icon: 'timer-outline' },
  quotidien:  { labelKey: 'modes.daily.name',           color: '#534AB7', icon: 'calendar-outline' },
  frise:      { labelKey: 'modes.frise.name',           color: '#8A5A2B', icon: 'git-commit-outline' },
  avantapres: { labelKey: 'modes.avantApres.name',      color: '#B03A6B', icon: 'swap-vertical' },
  campagne:   { labelKey: 'modes.campaign.name',        color: '#2F5D8A', icon: 'map-outline' },
  expert:     { labelKey: 'modes.expert.name',          color: '#712B13', icon: 'school-outline' },
  libre:      { labelKey: 'modes.free.name',            color: '#085041', icon: 'book-outline' },
  thematique: { labelKey: 'home.modeTheme',             color: '#085041', icon: 'pricetags-outline' },
  siecle:     { labelKey: 'modes.centuryTargeted.name', color: '#1B5E50', icon: 'hourglass-outline' },
  pays:       { labelKey: 'modes.countryTargeted.name', color: '#A04D1F', icon: 'flag-outline' },
  revision:   { labelKey: 'home.modeReview',            color: '#0C447C', icon: 'refresh-circle-outline' },
  duel:       { labelKey: 'modes.duel.name',            color: '#633806', icon: 'people-outline' },
  // Galerie (jeux d'images)
  img_epoque: { labelKey: 'modes.imgEpoch.name',        color: '#1F7A8C', icon: 'hourglass-outline' },
  img_quiz:   { labelKey: 'modes.imgQuiz.name',         color: '#9A4F96', icon: 'help-circle-outline' },
};

/** Modes de la Galerie (jeux d'images) : statistiques et records à part. */
export const IMAGE_MODES = ['img_epoque', 'img_quiz'] as const;
export type ImageMode = (typeof IMAGE_MODES)[number];
export const GALLERY_COLOR = '#1F7A8C';

export function isImageMode(mode: string): mode is ImageMode {
  return (IMAGE_MODES as readonly string[]).includes(mode);
}

/**
 * Jeux proposés « À la carte » : on choisit d'abord le jeu, puis les
 * événements (tous, un thème, un siècle ou un pays).
 */
export const CUSTOM_GAMES = ['marathon', 'sprint', 'expert', 'avantapres', 'frise', 'libre'] as const;
export type CustomGame = (typeof CUSTOM_GAMES)[number];

/**
 * Filtre SQL sur la colonne `mode` (statistiques, calendrier d'activité) :
 *   - 'all'        : tous les jeux de frise (hors Galerie) ;
 *   - 'all_images' : tous les jeux de la Galerie ;
 *   - 'libre'      : l'Entraînement libre, y compris les anciens modes
 *                    « Thématique », « Siècle ciblé » et « Pays ciblé » ;
 *   - sinon        : un mode précis, parties filtrées comprises (« marathon:siecle »).
 */
export function modeFilterSql(mode: string, alias = ''): { sql: string; params: string[] } {
  const col = alias ? `${alias}.mode` : 'mode';
  const list = IMAGE_MODES.map((m) => `'${m}'`).join(', ');
  if (mode === 'all') return { sql: `(${col} IS NULL OR ${col} NOT IN (${list}))`, params: [] };
  if (mode === 'all_images') return { sql: `${col} IN (${list})`, params: [] };
  if (mode === 'libre') {
    return { sql: `(${col} IN ('libre', 'thematique', 'siecle', 'pays') OR ${col} LIKE ?)`, params: ['libre:%'] };
  }
  return { sql: `(${col} = ? OR ${col} LIKE ?)`, params: [mode, `${mode}:%`] };
}

export function modeInfo(key: string): ModeInfo {
  return MODE_INFO[key] ?? MODE_INFO.marathon;
}

/**
 * Modes « relatifs » : on y compare des événements entre eux (avant / après,
 * place dans la frise) au lieu de deviner une année. Leurs placements ne
 * mesurent pas un écart en années : ils sont exclus des calculs de précision
 * (statistiques, badges d'époque, révision, encyclopédie). Les jeux d'images
 * (Galerie) ont aussi leurs propres statistiques et en sont exclus.
 */
export const RELATIVE_MODES = ['frise', 'avantapres'] as const;

/** Condition SQL « placement mesurant une vraie précision » (alias de table optionnel). */
export function precisionOnlySql(alias = ''): string {
  const col = alias ? `${alias}.mode` : 'mode';
  return `(${col} IS NULL OR ${col} NOT IN ('frise', 'avantapres', 'img_epoque', 'img_quiz'))`;
}
