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
 * `host`    : 'modal' pour un élément d'une fenêtre (choix du jeu, Solo / En ligne).
 */
import type { IconName } from '../components/AppIcon';

export type HomeTab = 'play' | 'gallery' | 'learn' | 'progress' | 'profile';

export interface TourStep {
  target?: string;
  textKey: string;
  advance?: 'next' | 'tap' | 'signal';
  signal?: string;
  host?: 'root' | 'modal';
  passive?: boolean;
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
  icon: IconName;
  color: string;
  /** Visite guidée de l'interface. */
  tour?: string;
  /** Entraînement sur une vraie partie courte. */
  practice?: PracticeKind;
}

/** Ordre conseillé : on joue d'abord, on découvre ensuite le reste de l'app. */
export const CHAPTERS: Chapter[] = [
  { id: 'basics',     icon: 'locate-outline',      color: '#1D9E75', practice: 'classic' },
  { id: 'home',       icon: 'home-outline',        color: '#2F5D8A', tour: 'home' },
  { id: 'avantapres', icon: 'swap-vertical',       color: '#B03A6B', practice: 'avantapres' },
  { id: 'frise',      icon: 'git-commit-outline',  color: '#8A5A2B', practice: 'frise' },
  { id: 'custom',     icon: 'options-outline',     color: '#085041', tour: 'custom' },
  { id: 'gallery',    icon: 'images-outline',      color: '#1F7A8C', tour: 'gallery', practice: 'img_epoque' },
  { id: 'friends',    icon: 'people-outline',      color: '#633806', tour: 'friends' },
  { id: 'learn',      icon: 'library-outline',     color: '#0C447C', tour: 'learn' },
];

const k = (s: string) => `tour.${s}`;

export const TOURS: Record<string, Tour> = {
  // ----- Visites de l'interface -----
  home: {
    id: 'home',
    chapter: 'home',
    steps: [
      { textKey: k('home.welcome'), homeTab: 'play' },
      { target: 'home.daily', textKey: k('home.daily'), homeTab: 'play' },
      { target: 'home.campaign', textKey: k('home.campaign') },
      { target: 'home.quick', textKey: k('home.quick') },
      { target: 'home.custom', textKey: k('home.custom') },
      { target: 'home.friends', textKey: k('home.friends') },
      { target: 'home.tabbar', textKey: k('home.tabbar') },
    ],
  },
  custom: {
    id: 'custom',
    chapter: 'custom',
    steps: [
      { target: 'home.custom', textKey: k('custom.open'), advance: 'tap', homeTab: 'play' },
      { target: 'sheet.option.marathon', textKey: k('custom.game'), advance: 'tap', host: 'modal' },
      { target: 'sheet.option.thematique', textKey: k('custom.filter'), advance: 'tap', host: 'modal' },
      { target: 'modeSelect.list', textKey: k('custom.pick'), advance: 'tap' },
      { target: 'playChoice.buttons', textKey: k('custom.how'), host: 'modal' },
    ],
  },
  gallery: {
    id: 'gallery',
    chapter: 'gallery',
    steps: [
      { target: 'home.tab.gallery', textKey: k('gallery.open'), advance: 'tap', homeTab: 'play' },
      { target: 'gallery.img_epoque', textKey: k('gallery.epoch') },
      { target: 'gallery.img_quiz', textKey: k('gallery.quiz') },
      { textKey: k('gallery.how') },
    ],
  },
  friends: {
    id: 'friends',
    chapter: 'friends',
    steps: [
      { target: 'home.friends', textKey: k('friends.open'), advance: 'tap', homeTab: 'play' },
      { target: 'sheet.option.duel', textKey: k('friends.local'), host: 'modal' },
      { target: 'sheet.option.online', textKey: k('friends.online'), host: 'modal' },
    ],
  },
  learn: {
    id: 'learn',
    chapter: 'learn',
    steps: [
      { target: 'home.tab.learn', textKey: k('learn.openLearn'), advance: 'tap', homeTab: 'play' },
      { target: 'learn.review', textKey: k('learn.review') },
      { target: 'learn.encyclopedia', textKey: k('learn.encyclopedia') },
      { target: 'learn.tutorial', textKey: k('learn.tutorial') },
      { target: 'home.tab.progress', textKey: k('learn.openProgress'), advance: 'tap' },
      { target: 'progress.level', textKey: k('learn.level') },
      { target: 'progress.list', textKey: k('learn.progress') },
      { target: 'home.tab.profile', textKey: k('learn.openProfile'), advance: 'tap' },
      { target: 'profile.account', textKey: k('learn.account') },
      { target: 'profile.settings', textKey: k('learn.settings') },
    ],
  },

  // ----- Conseils pendant les entraînements -----
  'practice.classic': {
    id: 'practice.classic',
    steps: [
      { target: 'game.card', textKey: k('practice.classic.drag'), advance: 'signal', signal: 'game.placed', passive: true },
      { target: 'game.confirm', textKey: k('practice.classic.adjust'), advance: 'signal', signal: 'game.confirmed', passive: true },
      { target: 'game.result', textKey: k('practice.classic.result'), advance: 'signal', signal: 'game.next', passive: true },
      { target: 'game.hints', textKey: k('practice.classic.hints'), passive: true },
      { target: 'game.keyboard', textKey: k('practice.classic.keyboard'), passive: true },
      { target: 'game.pause', textKey: k('practice.classic.pause'), passive: true },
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
