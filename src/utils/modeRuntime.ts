/**
 * Outils communs aux modes « Avant ou après ? » et « Construis ta frise » :
 * retours haptiques, fin de partie libre (records, badges, écran de fin) et
 * fin d'étape de campagne (étoiles, écran d'étape).
 */
import * as Haptics from 'expo-haptics';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, GameFilters } from '../navigation/AppNavigator';
import { sessionModeKey } from './gameFilters';
import { isHapticsEnabled } from '../services/settingsService';
import { saveSession, getBestScore } from '../database/sessions';
import { checkAndUnlockBadges } from '../services/badgeService';
import { scheduleCloudBackup } from '../services/cloudSyncService';
import { saveStageResult } from '../services/campaignService';
import { addExperience } from '../services/levelService';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function hapticResult(ok: boolean): void {
  if (!isHapticsEnabled()) return;
  try {
    if (ok) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  } catch {}
}

export function hapticTap(): void {
  if (!isHapticsEnabled()) return;
  try { Haptics.selectionAsync(); } catch {}
}

/** Fin d'une partie libre : session, badges, puis écran de fin commun. */
export async function finishFreeGame(
  navigation: Nav,
  data: {
    mode: string;
    score: number;
    played: number;
    maxStreak: number;
    friseCards?: number;
    /** « Que montre l'image ? » : toutes les images reconnues (partie complète). */
    quizPerfect?: boolean;
    /** Partie « À la carte » : enregistrée à part des records du mode. */
    filters?: GameFilters;
  },
): Promise<void> {
  const key = sessionModeKey(data.mode, data.filters);
  const previousBest = await getBestScore(key).catch(() => 0);
  let newBadges: string[] = [];
  if (data.played > 0) {
    try { await saveSession(key, data.score, data.played, data.maxStreak); } catch {}
    scheduleCloudBackup();
    try {
      newBadges = await checkAndUnlockBadges({
        perfectStreak: 0,
        perfectInSession: 0,
        streakInSession: 0,
        friseCards: data.friseCards,
        pairStreak: data.mode === 'avantapres' ? data.maxStreak : undefined,
        quizPerfect: data.quizPerfect,
      });
    } catch {}
  }
  navigation.replace('Resultat', {
    mode: data.mode,
    filters: data.filters,
    totalScore: data.score,
    eventsPlayed: data.played,
    maxStreak: data.maxStreak,
    newBadges: newBadges.length > 0 ? newBadges : undefined,
    isNewBest: data.played > 0 && data.score > previousBest,
  });
}

/** Fin d'une étape de campagne ou d'expédition. */
export async function finishStage(
  navigation: Nav,
  data: {
    stageId: string;
    stars: number;
    score: number;
    detail: string;
    friseCards?: number;
    pairStreak?: number;
    /** Badges déjà débloqués pendant l'étape (ex. par l'écran de jeu). */
    extraBadges?: string[];
  },
): Promise<void> {
  const { previousStars } = await saveStageResult(data.stageId, data.stars, data.score);
  // Bonus d'expérience à la première réussite (plus pour 3 étoiles).
  if (data.stars > previousStars) addExperience((data.stars - previousStars) * 15).catch(() => {});
  scheduleCloudBackup();
  let newBadges: string[] = [];
  try {
    newBadges = await checkAndUnlockBadges({
      perfectStreak: 0,
      perfectInSession: 0,
      friseCards: data.friseCards,
      pairStreak: data.pairStreak,
    });
  } catch {}
  newBadges = [...new Set([...(data.extraBadges ?? []), ...newBadges])];
  navigation.replace('EtapeResultat', {
    stageId: data.stageId,
    stars: data.stars,
    previousStars,
    score: Math.round(data.score),
    detail: data.detail,
    newBadges: newBadges.length > 0 ? newBadges : undefined,
  });
}
