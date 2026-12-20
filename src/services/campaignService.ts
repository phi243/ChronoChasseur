/**
 * Campagne « La Grande Frise » et expéditions hebdomadaires.
 *
 * Histoire : la Grande Frise des Chroniqueurs s'est brisée ; ses sept sceaux
 * (un par époque) sont éparpillés. Chaque chapitre = une époque, quatre étapes
 * qui mélangent les mécaniques du jeu, et un sceau à récupérer face au Gardien.
 *
 *   1. Reconnaissance  — placer 5 événements de l'époque sur la frise
 *   2. Avant ou après ? — 10 paires, de plus en plus serrées
 *   3. Le fil du temps — reconstruire la frise (8 cartes, 2 erreurs permises)
 *   4. Le Gardien      — 5 placements sans indice, notés plus sévèrement
 *
 * Les étoiles (0 à 3) dépendent de la performance ; 1 étoile débloque la suite.
 * Les cartes sont tirées au hasard à chaque essai : une étape se rejoue pour
 * viser 3 étoiles, et le contenu grandit avec les événements téléchargés.
 *
 * Durabilité : le chapitre du XXIe siècle s'arrête toujours à l'année en cours
 * (END_YEAR), et une **expédition** différente est générée chaque semaine
 * (graine = numéro de semaine) dès le premier sceau obtenu.
 */
import { getDatabase } from '../database/init';
import { ERAS, END_YEAR } from '../constants/game';
import type { IconName } from '../components/AppIcon';

export type StageKind = 'placement' | 'avantapres' | 'frise' | 'gardien';

export interface ChapterDef {
  key: string;          // clé de l'ère (antiquite, moyenage…)
  yearMin: number;
  yearMax: number;
  color: string;
  icon: IconName;       // emblème du sceau
}

export interface StageDef {
  id: string;           // « c:<ère>:<n> » ou « w:<semaine>:<n> »
  chapter: string;      // clé de l'ère
  index: number;        // 1..4 (campagne) ou 1..3 (expédition)
  kind: StageKind;
  /** Nombre de cartes / paires de l'étape. */
  count: number;
  yearMin: number;
  yearMax: number;
}

const SEAL_ICONS: Record<string, IconName> = {
  antiquite: 'triangle-outline',
  moyenage: 'shield-outline',
  renaissance: 'color-palette-outline',
  lumieres: 'bulb-outline',
  xix: 'train-outline',
  xx: 'radio-outline',
  xxi: 'globe-outline',
};

export const CHAPTERS: ChapterDef[] = ERAS.map((e) => ({
  key: e.key,
  yearMin: e.yearMin,
  yearMax: e.key === 'xxi' ? END_YEAR : e.yearMax,
  color: e.color,
  icon: SEAL_ICONS[e.key] ?? 'ellipse-outline',
}));

/** Ordre et taille des étapes d'un chapitre. */
const CHAPTER_STAGES: { kind: StageKind; count: number }[] = [
  { kind: 'placement', count: 5 },
  { kind: 'avantapres', count: 10 },
  { kind: 'frise', count: 8 },
  { kind: 'gardien', count: 5 },
];

/** Nombre d'erreurs permises dans une étape « fil du temps » (la suivante termine l'étape). */
export const FRISE_STAGE_MISTAKES = 2;

export function chapterStages(chapter: ChapterDef): StageDef[] {
  return CHAPTER_STAGES.map((s, i) => ({
    id: `c:${chapter.key}:${i + 1}`,
    chapter: chapter.key,
    index: i + 1,
    kind: s.kind,
    count: s.count,
    yearMin: chapter.yearMin,
    yearMax: chapter.yearMax,
  }));
}

/** Retrouve une étape (campagne ou expédition de la semaine en cours) par son identifiant. */
export function getStage(id: string): StageDef | null {
  const [type, a, n] = id.split(':');
  if (type === 'c') {
    const ch = CHAPTERS.find((c) => c.key === a);
    return ch ? chapterStages(ch)[Number(n) - 1] ?? null : null;
  }
  if (type === 'w') return weeklyExpedition(a).stages[Number(n) - 1] ?? null;
  return null;
}

// ===== Étoiles =====

/**
 * Étoiles d'une étape de placement d'après l'écart moyen. Les seuils
 * s'adaptent à la durée de l'époque (l'Antiquité couvre 3 500 ans, le
 * XXe siècle 100) avec un plancher en années pour les époques courtes.
 */
export function starsForPlacement(stage: StageDef, avgEcart: number): number {
  const span = Math.max(1, stage.yearMax - stage.yearMin);
  const strict = stage.kind === 'gardien';
  const ratios = strict ? [0.02, 0.05, 0.12] : [0.03, 0.08, 0.2];
  const floors = strict ? [2, 5, 12] : [3, 8, 20];
  const limits = ratios.map((r, i) => Math.max(floors[i], Math.round(r * span)));
  if (avgEcart <= limits[0]) return 3;
  if (avgEcart <= limits[1]) return 2;
  if (avgEcart <= limits[2]) return 1;
  return 0;
}

/** Limites d'écart moyen (années) pour 3, 2 et 1 étoile — affichées avant l'étape. */
export function placementLimits(stage: StageDef): [number, number, number] {
  const span = Math.max(1, stage.yearMax - stage.yearMin);
  const strict = stage.kind === 'gardien';
  const ratios = strict ? [0.02, 0.05, 0.12] : [0.03, 0.08, 0.2];
  const floors = strict ? [2, 5, 12] : [3, 8, 20];
  return ratios.map((r, i) => Math.max(floors[i], Math.round(r * span))) as [number, number, number];
}

/**
 * Avant ou après : bonnes réponses à donner pour 3, 2 et 1 étoile. Il en faut
 * 7 sur 10 pour réussir : avec 5, répondre au hasard passait deux fois sur trois.
 */
export function pairGoals(count: number): [number, number, number] {
  return [0.9, 0.8, 0.7].map((r) => Math.round(count * r)) as [number, number, number];
}
export function starsForPairs(correct: number, count: number): number {
  const reached = pairGoals(count).findIndex((n) => correct >= n);
  return reached < 0 ? 0 : 3 - reached;
}

/** Fil du temps : étoiles selon les erreurs (frise complète obligatoire). */
export function starsForFrise(completed: boolean, mistakes: number): number {
  if (!completed) return 0;
  return Math.max(0, 3 - mistakes);
}

// ===== Progression =====

export interface StageProgress { stars: number; bestScore: number }

export async function getProgress(): Promise<Map<string, StageProgress>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ stage_id: string; stars: number; best_score: number }>(
    'SELECT stage_id, stars, best_score FROM campaign_progress',
  );
  return new Map(rows.map((r) => [r.stage_id, { stars: r.stars, bestScore: r.best_score }]));
}

/**
 * Enregistre un essai : garde les meilleures étoiles et le meilleur score.
 * Renvoie l'état avant l'essai (pour savoir si c'est une première réussite).
 */
export async function saveStageResult(
  stageId: string, stars: number, score: number,
): Promise<{ previousStars: number }> {
  const db = await getDatabase();
  const prev = await db.getFirstAsync<{ stars: number }>(
    'SELECT stars FROM campaign_progress WHERE stage_id = ?', [stageId],
  );
  await db.runAsync(
    `INSERT INTO campaign_progress (stage_id, stars, best_score, completed_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(stage_id) DO UPDATE SET
       stars = MAX(stars, excluded.stars),
       best_score = MAX(best_score, excluded.best_score),
       completed_at = COALESCE(completed_at, excluded.completed_at)`,
    [stageId, stars, Math.round(score), stars > 0 ? new Date().toISOString() : null],
  );
  return { previousStars: prev?.stars ?? 0 };
}

/** Une étape est jouable si la précédente a au moins une étoile. */
export function isStageUnlocked(stage: StageDef, progress: Map<string, StageProgress>): boolean {
  if (stage.id.startsWith('w:')) return isExpeditionUnlocked(progress);
  const chIdx = CHAPTERS.findIndex((c) => c.key === stage.chapter);
  if (stage.index > 1) {
    return (progress.get(`c:${stage.chapter}:${stage.index - 1}`)?.stars ?? 0) > 0;
  }
  if (chIdx <= 0) return true;
  return isChapterSealed(CHAPTERS[chIdx - 1].key, progress);
}

/** Sceau obtenu = Gardien vaincu (au moins une étoile à l'étape 4). */
export function isChapterSealed(chapterKey: string, progress: Map<string, StageProgress>): boolean {
  return (progress.get(`c:${chapterKey}:4`)?.stars ?? 0) > 0;
}

export function chapterStars(chapterKey: string, progress: Map<string, StageProgress>): number {
  let total = 0;
  for (let i = 1; i <= CHAPTER_STAGES.length; i++) total += progress.get(`c:${chapterKey}:${i}`)?.stars ?? 0;
  return total;
}

export function sealsCount(progress: Map<string, StageProgress>): number {
  return CHAPTERS.filter((c) => isChapterSealed(c.key, progress)).length;
}

export function totalStars(progress: Map<string, StageProgress>): number {
  return CHAPTERS.reduce((sum, c) => sum + chapterStars(c.key, progress), 0);
}

export const MAX_CAMPAIGN_STARS = CHAPTERS.length * CHAPTER_STAGES.length * 3;

/** Prochaine étape à jouer (première non réussie et débloquée), ou null si tout est fini. */
export function nextStage(progress: Map<string, StageProgress>): StageDef | null {
  for (const ch of CHAPTERS) {
    for (const st of chapterStages(ch)) {
      if ((progress.get(st.id)?.stars ?? 0) === 0) return isStageUnlocked(st, progress) ? st : null;
    }
  }
  return null;
}

// ===== Expédition de la semaine =====

/** Identifiant ISO de la semaine locale, ex. « 2026-W41 ». */
export function currentWeekId(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Lundi (local) suivant : fin de l'expédition en cours. */
export function nextWeekStart(date: Date = new Date()): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay() || 7;
  d.setDate(d.getDate() + (8 - day));
  return d;
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export interface Expedition {
  weekId: string;
  chapter: ChapterDef;
  /** Siècle mis en avant (sous-période de l'époque), pour varier d'une semaine à l'autre. */
  focusMin: number;
  focusMax: number;
  stages: StageDef[];
}

/**
 * Expédition de la semaine : une époque et, dedans, une fenêtre d'années
 * tirées de la graine de la semaine — chaque semaine est différente, pour
 * toujours, sans rien à mettre à jour.
 */
export function weeklyExpedition(weekId: string = currentWeekId()): Expedition {
  const h = hashString(weekId);
  const chapter = CHAPTERS[h % CHAPTERS.length];
  const span = chapter.yearMax - chapter.yearMin;
  // Fenêtre : la moitié de l'époque (au moins 40 ans), placée selon la graine.
  const width = Math.max(Math.min(span, 40), Math.round(span / 2));
  const start = chapter.yearMin + ((h >>> 8) % Math.max(1, span - width + 1));
  const focusMin = start;
  const focusMax = Math.min(chapter.yearMax, start + width);
  const kinds: { kind: StageKind; count: number }[] = [
    { kind: 'avantapres', count: 10 },
    { kind: 'frise', count: 10 },
    { kind: 'gardien', count: 5 },
  ];
  return {
    weekId,
    chapter,
    focusMin,
    focusMax,
    stages: kinds.map((k, i) => ({
      id: `w:${weekId}:${i + 1}`,
      chapter: chapter.key,
      index: i + 1,
      kind: k.kind,
      count: k.count,
      yearMin: focusMin,
      yearMax: focusMax,
    })),
  };
}

/** Les expéditions s'ouvrent avec le premier sceau. */
export function isExpeditionUnlocked(progress: Map<string, StageProgress>): boolean {
  return sealsCount(progress) > 0;
}

/** Nombre d'expéditions terminées (les 3 étapes réussies), toutes semaines confondues. */
export function expeditionsCompleted(progress: Map<string, StageProgress>): number {
  const weeks = new Map<string, number>();
  for (const [id, p] of progress) {
    if (!id.startsWith('w:') || p.stars <= 0) continue;
    const week = id.split(':')[1];
    weeks.set(week, (weeks.get(week) ?? 0) + 1);
  }
  return [...weeks.values()].filter((n) => n >= 3).length;
}
