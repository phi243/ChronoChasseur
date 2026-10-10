import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  isDailyReminderEnabled, getReminderTime,
} from './settingsService';
import { hasPlayedTodayChallenge } from './wikiEventsService';
import { i18n } from '../i18n';

const DAILY_NOTIF_ID = 'daily-challenge-reminder';
const ANDROID_CHANNEL = 'daily-challenge';

/**
 * Configure le handler global. À appeler UNE FOIS au démarrage de l'app
 * (avant tout `scheduleNotificationAsync`).
 */
export function setupNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

/**
 * Crée le canal Android requis depuis Android 8.
 * Idempotent — peut être appelé à chaque lancement.
 */
export async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
    name: i18n.t('notifications.channelName'),
    description: i18n.t('notifications.channelDesc'),
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 200, 100, 200],
    lightColor: '#1D9E75',
  });
}

export interface NotificationPermissionState {
  granted: boolean;
  /** false quand le système ne réaffichera plus sa demande (refus définitif). */
  canAskAgain: boolean;
}

/** État actuel de l'autorisation, SANS afficher de demande. */
export async function getNotificationPermission(): Promise<NotificationPermissionState> {
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  return { granted: status === 'granted', canAskAgain: canAskAgain !== false };
}

/**
 * Affiche la demande système (Android 13+ / iOS). À n'appeler QU'APRÈS
 * l'écran explicatif de l'app (cf. hooks/useReminderPermission), jamais
 * « à froid » au démarrage.
 */
export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  const current = await getNotificationPermission();
  if (current.granted || !current.canAskAgain) return current;
  const { status, canAskAgain } = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return { granted: status === 'granted', canAskAgain: canAskAgain !== false };
}

/**
 * (Re)planifie la notification quotidienne en fonction des paramètres utilisateur.
 * - Annule l'éventuelle ancienne planification
 * - Si rappel désactivé → ne replanifie rien
 * - Si rappel activé → planifie une notif quotidienne à l'heure choisie
 *
 * À appeler :
 *  1. au démarrage de l'app
 *  2. à chaque changement de paramètre (toggle rappel ou heure)
 *  3. après que l'utilisateur a joué le défi du jour (rafraîchissement de la prochaine occurrence)
 */
export async function rescheduleDailyReminder(): Promise<void> {
  // Toujours annuler l'éventuelle ancienne planification
  try {
    await Notifications.cancelScheduledNotificationAsync(DAILY_NOTIF_ID);
  } catch {
    // ID inexistant : OK
  }

  if (!isDailyReminderEnabled()) return;

  // Pas de demande ici : la permission est obtenue via l'écran explicatif.
  const { granted } = await getNotificationPermission();
  if (!granted) return;

  await ensureAndroidChannel();

  const { hour, minute } = getReminderTime();

  // Déclencheur « DAILY » : seul type de répétition quotidienne accepté sur
  // Android (l'ancien format { hour, minute, repeats } y est refusé).
  await Notifications.scheduleNotificationAsync({
    identifier: DAILY_NOTIF_ID,
    content: {
      title: i18n.t('notifications.title'),
      body: i18n.t('notifications.body'),
      sound: 'default',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: ANDROID_CHANNEL,
    },
  });
}

/**
 * Annule toute notif planifiée. Pratique pour le bouton « Réinitialiser
 * la progression » ou pour le mode dev.
 */
export async function cancelAllNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/**
 * Pour debug / écran Réglages : renvoie un résumé lisible de la prochaine notif.
 */
export async function getNextNotificationInfo(): Promise<string | null> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  const ours = all.find(n => n.identifier === DAILY_NOTIF_ID);
  if (!ours) return null;
  const t: any = ours.trigger;
  if (typeof t?.hour === 'number' && typeof t?.minute === 'number') {
    const time = `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
    return i18n.t('notifications.everyDayAt', { time });
  }
  return i18n.t('notifications.scheduled');
}

/**
 * Helper : si l'utilisateur vient de jouer le défi du jour, on peut éviter
 * une notif redondante quelques heures plus tard. Comme `repeats: true` ne
 * permet pas un skip d'occurrence sur RN/Expo, on se contente de masquer la
 * notif si le défi est déjà fait au moment où elle est délivrée — pas
 * faisable de manière fiable côté JS, donc on laisse passer. Cette fonction
 * est conservée pour usage futur (Sprint D ou +).
 */
export async function isTodaysChallengeAlreadyPlayed(): Promise<boolean> {
  return hasPlayedTodayChallenge();
}
