import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  isDailyReminderEnabled, getReminderTime,
} from './settingsService';
import { hasPlayedTodayChallenge } from './wikiEventsService';

const DAILY_NOTIF_ID = 'daily-challenge-reminder';
const ANDROID_CHANNEL = 'daily-challenge';

/**
 * Configure le handler global. À appeler UNE FOIS au démarrage de l'app
 * (avant tout `scheduleNotificationAsync`).
 */
export function setupNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      // RN/Expo SDK 51+ — ces deux clés remplacent shouldShowAlert dans certaines versions
      shouldShowBanner: true,
      shouldShowList: true,
    } as any),
  });
}

/**
 * Crée le canal Android requis depuis Android 8.
 * Idempotent — peut être appelé à chaque lancement.
 */
export async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
    name: 'Défi quotidien',
    description: 'Rappel pour le défi du jour',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 200, 100, 200],
    lightColor: '#1D9E75',
  });
}

/**
 * Demande la permission de notif (Android 13+ et iOS).
 * Renvoie true si accordée.
 */
export async function requestNotificationPermission(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: false, allowBadge: false },
  });
  return status === 'granted';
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

  const granted = await requestNotificationPermission();
  if (!granted) return;

  await ensureAndroidChannel();

  const { hour, minute } = getReminderTime();

  // Évite de notifier si défi déjà joué aujourd'hui ET que l'heure est déjà passée :
  // dans ce cas la prochaine occurrence sera demain naturellement (trigger répété),
  // donc rien de spécial à faire.
  await Notifications.scheduleNotificationAsync({
    identifier: DAILY_NOTIF_ID,
    content: {
      title: '⏳ Défi quotidien Chrono-Chasseur',
      body: 'Les événements du jour t\'attendent — gagne ton XP avant minuit !',
      sound: 'default',
    },
    trigger: {
      hour,
      minute,
      repeats: true,
      channelId: ANDROID_CHANNEL,
    } as any,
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
    return `Tous les jours à ${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
  }
  return 'Programmée';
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
