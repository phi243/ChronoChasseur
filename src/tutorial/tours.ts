/**
 * Contenu du tutoriel : chapitres (avec leur progression), visites guidées
 * sur les vrais écrans et conseils pendant les entraînements.
 *
 * Une étape montre un élément de l'écran (`target`, cf. TutorialTarget) et
 * l'explique. Elle avance :
 *   - 'next'   : bouton « Suivant » ;
 *   - 'tap'    : le joueur touche lui-même l'élément mis en évidence
 *                (l'action normale de l'élément a lieu : onglet, fenêtre…) ;
 *   - 'signal' : l'écran prévient quand le geste demandé est fait
 *                (carte posée, réponse donnée…).
 * `passive` : l'écran reste utilisable (entraînements) ; seule une bulle s'affiche.
 * `host`    : 'modal' pour un élément d'une fenêtre.
 */
export type HomeTab = 'home' | 'games' | 'collection' | 'me';

export interface TourStep {
  target?: string;
  textKey: string;
  advance?: 'next' | 'tap' | 'signal';
  signal?: string;
  host?: 'root' | 'modal';
  passive?: boolean;
  /** Bulle juste au-dessus des boutons du bas (l'élément montré laisse la fiche visible). */
  dock?: boolean;
  /** Onglet de l'accueil à afficher avant l'étape. */
  homeTab?: HomeTab;
}

export interface Tour {
  id: string;
  /** Chapitre validé à la fin de la visite (les entraînements le valident en fin de partie). */
  chapter?: ChapterId;
  steps: TourStep[];
}

export type ChapterId = 'basics' | 'home' | 'custom' | 'avantapres' | 'frise' | 'gallery' | 'friends' | 'learn';

export type PracticeKind = 'classic' | 'avantapres' | 'frise' | 'img_epoque';

export interface Chapter {
  id: ChapterId;
  /** Visite guidée de l'interface. */
  tour?: string;
  /** Entraînement sur une vraie partie courte. */
  practice?: PracticeKind;
}

/** Ordre conseillé : on joue d'abord, on découvre ensuite le reste de l'app. */
export const CHAPTERS: Chapter[] = [
  { id: 'basics', practice: 'classic' },
  { id: 'home', tour: 'home' },
  { id: 'avantapres', practice: 'avantapres' },
  { id: 'frise', practice: 'frise' },
  { id: 'custom', tour: 'custom' },
  { id: 'gallery', tour: 'gallery', practice: 'img_epoque' },
  { id: 'friends', tour: 'friends' },
  { id: 'learn', tour: 'learn' },
];

const k = (s: string) => `tour.${s}`;

export const TOURS: Record<string, Tour> = {
  // ----- Visites de l'interface -----
  home: {
    id: 'home',
    chapter: 'home',
    steps: [
      { target: 'home.daily', textKey: k('home.daily'), homeTab: 'home' },
      { target: 'home.campaign', textKey: k('home.campaign') },
      { target: 'home.review', textKey: k('home.review') },
      { target: 'home.tabbar', textKey: k('home.tabbar') },
    ],
  },
  custom: {
    id: 'custom',
    chapter: 'custom',
    steps: [
      { target: 'home.tab.games', textKey: k('custom.open'), advance: 'tap', homeTab: 'home' },
      { target: 'games.marathon', textKey: k('custom.game'), advance: 'tap' },
      { target: 'launch.who', textKey: k('custom.who') },
      { target: 'launch.cards', textKey: k('custom.cards') },
      { target: 'launch.play', textKey: k('custom.play') },
    ],
  },
  gallery: {
    id: 'gallery',
    chapter: 'gallery',
    steps: [
      { target: 'home.tab.games', textKey: k('custom.open'), advance: 'tap', homeTab: 'home' },
      { target: 'games.img_epoque', textKey: k('gallery.epoch') },
      { target: 'games.img_quiz', textKey: k('gallery.quiz') },
    ],
  },
  friends: {
    id: 'friends',
    chapter: 'friends',
    steps: [
      { target: 'home.tab.games', textKey: k('custom.open'), advance: 'tap', homeTab: 'home' },
      { target: 'games.join', textKey: k('friends.join') },
      { target: 'games.marathon', textKey: k('friends.game'), advance: 'tap' },
      { target: 'launch.who', textKey: k('friends.local') },
      { target: 'launch.who', textKey: k('friends.online') },
    ],
  },
  learn: {
    id: 'learn',
    chapter: 'learn',
    steps: [
      { target: 'home.review', textKey: k('learn.review'), homeTab: 'home' },
      { target: 'home.tab.collection', textKey: k('learn.openCollection'), advance: 'tap' },
      { target: 'collection.sections', textKey: k('learn.collection') },
      { target: 'home.tab.me', textKey: k('learn.openMe'), advance: 'tap' },
      { target: 'me.card', textKey: k('learn.level') },
      { target: 'me.account', textKey: k('learn.account') },
      { target: 'me.settings', textKey: k('learn.settings') },
    ],
  },

  // ----- Conseils pendant les entraînements -----
  'practice.classic': {
    id: 'practice.classic',
    steps: [
      { target: 'game.panorama', textKey: k('practice.classic.drag'), advance: 'signal', signal: 'game.placed', passive: true, dock: true },
      { target: 'game.confirm', textKey: k('practice.classic.adjust'), advance: 'signal', signal: 'game.confirmed', passive: true },
      { target: 'game.result', textKey: k('practice.classic.result'), advance: 'signal', signal: 'game.next', passive: true },
      { target: 'game.keyboard', textKey: k('practice.classic.keyboard'), passive: true, dock: true },
      { target: 'game.hints', textKey: k('practice.classic.hints'), passive: true },
      { target: 'game.pause', textKey: k('practice.classic.pause'), passive: true, dock: true },
    ],
  },
  'practice.avantapres': {
    id: 'practice.avantapres',
    steps: [
      { target: 'aa.pair', textKey: k('practice.aa.pick'), advance: 'signal', signal: 'aa.answered', passive: true },
      { target: 'aa.footer', textKey: k('practice.aa.reveal'), advance: 'signal', signal: 'aa.next', passive: true },
      { textKey: k('practice.aa.timer'), passive: true },
    ],
  },
  'practice.frise': {
    id: 'practice.frise',
    steps: [
      { target: 'frise.board', textKey: k('practice.frise.place'), advance: 'signal', signal: 'frise.placed', passive: true },
      { target: 'frise.board', textKey: k('practice.frise.reveal'), advance: 'signal', signal: 'frise.next', passive: true },
      { target: 'frise.lives', textKey: k('practice.frise.lives'), passive: true },
    ],
  },
  'practice.img_epoque': {
    id: 'practice.img_epoque',
    steps: [
      { target: 'img.round', textKey: k('practice.img.look'), advance: 'signal', signal: 'img.answered', passive: true },
      { textKey: k('practice.img.after'), passive: true },
    ],
  },
};

/** Nombre de manches d'un entraînement. */
export const PRACTICE_ROUNDS: Record<PracticeKind, number> = {
  classic: 3,
  avantapres: 6,
  frise: 5,
  img_epoque: 3,
};

/** Chapitre validé par un entraînement. */
export const PRACTICE_CHAPTER: Record<PracticeKind, ChapterId> = {
  classic: 'basics',
  avantapres: 'avantapres',
  frise: 'frise',
  img_epoque: 'gallery',
};
