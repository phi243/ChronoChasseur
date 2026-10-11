import { useCallback } from 'react';
import { Linking } from 'react-native';
import { useDialog } from '../components/AppDialog';
import { useT } from '../i18n/LanguageContext';
import {
  getNotificationPermission, requestNotificationPermission, rescheduleDailyReminder,
} from '../services/notificationService';
import {
  setDailyReminderEnabled, isDailyReminderEnabled, wasReminderOffered, setReminderOffered,
  getReminderTime,
} from '../services/settingsService';

/**
 * Parcours d'activation du rappel quotidien, entièrement dans le style de l'app :
 *
 *   1. écran explicatif (pourquoi, à quelle heure, désactivable) ;
 *   2. seulement si le joueur accepte : demande système Android/iOS ;
 *   3. refus définitif : explication + bouton vers les réglages du téléphone.
 *
 * Aucune demande d'autorisation n'est faite « à froid » ailleurs dans l'app.
 */
export function useReminderPermission() {
  const dialog = useDialog();
  const t = useT();

  const formatTime = () => {
    const { hour, minute } = getReminderTime();
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  };

  /** Explique que l'autorisation a été refusée et propose d'ouvrir les réglages. */
  const showBlocked = useCallback(() => {
    dialog.show({
      icon: 'notifications-off',
      title: t('notifications.blockedTitle'),
      message: t('notifications.blockedBody'),
      buttons: [
        { text: t('common.close'), style: 'cancel' },
        { text: t('notifications.openSettings'), onPress: () => { Linking.openSettings().catch(() => {}); } },
      ],
    });
  }, [dialog, t]);

  /** Demande système + activation. Renvoie true si le rappel est actif. */
  const grantAndEnable = useCallback(async (): Promise<boolean> => {
    const res = await requestNotificationPermission();
    if (!res.granted) {
      await setDailyReminderEnabled(false);
      if (!res.canAskAgain) showBlocked();
      return false;
    }
    await setDailyReminderEnabled(true);
    await rescheduleDailyReminder();
    dialog.toast(t('notifications.enabledToast', { time: formatTime() }));
    return true;
  }, [dialog, t, showBlocked]);

  /**
   * Active le rappel (depuis Réglages). Affiche d'abord l'écran explicatif si
   * l'autorisation n'est pas encore accordée. Renvoie l'état final du rappel.
   */
  const enableReminder = useCallback(async (): Promise<boolean> => {
    await setReminderOffered(true);
    const perm = await getNotificationPermission();
    if (perm.granted) {
      await setDailyReminderEnabled(true);
      await rescheduleDailyReminder();
      return true;
    }
    if (!perm.canAskAgain) {
      showBlocked();
      return false;
    }
    const accepted = await dialog.confirm({
      icon: 'notifications',
      title: t('notifications.askTitle'),
      message: t('notifications.askBody', { time: formatTime() }),
      confirmText: t('notifications.allow'),
      cancelText: t('notifications.later'),
    });
    if (!accepted) return false;
    return grantAndEnable();
  }, [dialog, t, grantAndEnable, showBlocked]);

  /**
   * Propose le rappel UNE seule fois (ex. après le premier défi du jour),
   * sans insister si le joueur refuse.
   */
  const offerReminderOnce = useCallback(async () => {
    if (isDailyReminderEnabled() || wasReminderOffered()) return;
    await setReminderOffered(true);
    const accepted = await dialog.confirm({
      icon: 'calendar',
      title: t('notifications.offerTitle'),
      message: t('notifications.askBody', { time: formatTime() }),
      confirmText: t('notifications.allow'),
      cancelText: t('notifications.later'),
    });
    if (accepted) await grantAndEnable();
  }, [dialog, t, grantAndEnable]);

  return { enableReminder, offerReminderOnce };
}
