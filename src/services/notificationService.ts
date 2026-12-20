import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  isDailyReminderEnabled, getReminderTime,
} from './settingsService';
import { hasPlayedTodayChallenge } from './wikiEventsService';
import { i18n } from '../i18n';

/** Ancien rappel unique répété chaque jour (avant 1.13) : annulé s'il existe encore. */
const DAILY_NOTIF_ID = 'daily-challenge-reminder';
/** Rappels programmés d'avance, un par jour (re-remplis à chaque ouverture de l'app). */
const REMINDER_DAYS = 30;
const reminderId = (i: number) => `${DAILY_NOTIF_ID}-${i}`;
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
 * (Re)programme le rappel du défi du jour.
 *
 * Un rappel par jour, sur les 30 prochains jours, au lieu d'une
 * répétition sans fin : celui d'aujourd'hui n'est pas programmé si le défi est
 * déjà fait, et un joueur qui n'ouvre plus l'app finit par ne plus en recevoir.
 *
 * À appeler au démarrage, quand le réglage ou l'heure change, et après le défi.
 */
let rescheduling: Promise<void> = Promise.resolve();
let lastRequest = 0;
export function rescheduleDailyReminder(): Promise<void> {
  // L'un après l'autre (deux appels simultanés laisseraient des rappels en double),
  // et seulement le dernier demandé (l'heure change à chaque appui sur + ou −).
  const request = ++lastRequest;
  const run = () => (request === lastRequest ? reschedule() : Promise.resolve());
  rescheduling = rescheduling.then(run, run);
  return rescheduling;
}

async function reschedule(): Promise<void> {
  const pending = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  await Promise.all(pending
    .filter((n) => n.identifier.startsWith(DAILY_NOTIF_ID))
    .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));

  if (!isDailyReminderEnabled()) return;

  // Pas de demande ici : la permission est obtenue via l'écran explicatif.
  const { granted } = await getNotificationPermission();
  if (!granted) return;

  await ensureAndroidChannel();

  const { hour, minute } = getReminderTime();
  const doneToday = await hasPlayedTodayChallenge().catch(() => false);
  const now = new Date();
  for (let i = doneToday ? 1 : 0; i < REMINDER_DAYS; i++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour, minute, 0);
    if (date.getTime() <= now.getTime() + 30_000) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: reminderId(i),
      content: {
        title: i18n.t('notifications.title'),
        body: i18n.t('notifications.body'),
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date,
        channelId: ANDROID_CHANNEL,
      },
    });
  }
}

/**
 * Annule toute notif planifiée. Pratique pour le bouton « Réinitialiser
 * la progression » ou pour le mode dev.
 */
export async function cancelAllNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** Écran Réglages : résumé lisible du rappel programmé, ou null. */
export async function getNextNotificationInfo(): Promise<string | null> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  if (!all.some((n) => n.identifier.startsWith(DAILY_NOTIF_ID))) return null;
  const { hour, minute } = getReminderTime();
  const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return i18n.t('notifications.everyDayAt', { time });
}
