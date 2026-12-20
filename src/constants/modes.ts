/**
 * Référentiel des modes de jeu, partagé par tous les écrans. Le dessin et la
 * couleur des jeux sont dans constants/gameArt.
 */

export interface ModeInfo {
  /** Clé i18n du nom du mode. */
  labelKey: string;
}

export const MODE_INFO: Record<string, ModeInfo> = {
  marathon:   { labelKey: 'modes.marathon.name' },
  sprint:     { labelKey: 'modes.sprint.name' },
  quotidien:  { labelKey: 'modes.daily.name' },
  frise:      { labelKey: 'modes.frise.name' },
  avantapres: { labelKey: 'modes.avantApres.name' },
  campagne:   { labelKey: 'modes.campaign.name' },
  expert:     { labelKey: 'modes.expert.name' },
  libre:      { labelKey: 'modes.free.name' },
  thematique: { labelKey: 'home.modeTheme' },
  siecle:     { labelKey: 'modes.centuryTargeted.name' },
  pays:       { labelKey: 'modes.countryTargeted.name' },
  revision:   { labelKey: 'home.modeReview' },
  duel:       { labelKey: 'modes.duel.name' },
  // Jeux d'images
  img_epoque: { labelKey: 'modes.imgEpoch.name' },
  img_quiz:   { labelKey: 'modes.imgQuiz.name' },
};

/** Jeux d'images : statistiques et records à part. */
export const IMAGE_MODES = ['img_epoque', 'img_quiz'] as const;
export type ImageMode = (typeof IMAGE_MODES)[number];

export function isImageMode(mode: string): mode is ImageMode {
  return (IMAGE_MODES as readonly string[]).includes(mode);
}

/**
 * Jeux proposés « À la carte » : on choisit d'abord le jeu, puis les
 * événements (tous, un thème, un siècle ou un pays).
 */
const CUSTOM_GAMES = ['marathon', 'sprint', 'expert', 'avantapres', 'frise', 'libre'] as const;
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
