import { useCallback } from 'react';
import { useDialog } from './AppDialog';
import { useT } from '../i18n/LanguageContext';
import { isNetworkError, multiplayerErrorKey } from '../services/multiplayerService';

/**
 * Message d'erreur d'une partie en ligne. Sans connexion, on le dit clairement
 * et, quand le jeu existe hors connexion, on propose d'y jouer tout de suite.
 */
export function useOnlineError(): (err: unknown, playOffline?: () => void) => void {
  const dialog = useDialog();
  const t = useT();
  return useCallback((err: unknown, playOffline?: () => void) => {
    if (!isNetworkError(err)) {
      dialog.show({ icon: 'alert-circle', title: t('common.error'), message: t(multiplayerErrorKey(err)) });
      return;
    }
    dialog.show({
      icon: 'cloud-offline-outline',
      title: t('multiplayer.offlineTitle'),
      message: playOffline ? t('multiplayer.offlineBodyPlay') : t('multiplayer.errOffline'),
      buttons: playOffline
        ? [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('multiplayer.playOffline'), onPress: playOffline },
        ]
        : undefined,
    });
  }, [dialog, t]);
}
