import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import { View, StyleSheet, Animated, ScrollView } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import Sheet from '../ui/Modal';
import { Text } from '../ui/Text';
import { Button } from '../ui/kit';

/**
 * Fenêtres de dialogue et notifications « toast » aux couleurs de l'app.
 *
 * Remplace `Alert.alert` (boîte grise du système) et `ToastAndroid` partout,
 * pour garder la même patte visuelle dans toutes les demandes faites au joueur.
 *
 * Usage :
 *   const dialog = useDialog();
 *   dialog.show({ title, message, buttons: [{ text, style, onPress }] });
 *   const ok = await dialog.confirm({ title, message, confirmText, destructive });
 *   dialog.toast('Code copié');
 */

export type DialogButtonStyle = 'default' | 'cancel' | 'destructive';

export interface DialogButton {
  text: string;
  style?: DialogButtonStyle;
  onPress?: () => void | Promise<void>;
}

export interface DialogOptions {
  title: string;
  message?: string;
  buttons?: DialogButton[];
  /** Fermeture par le bouton retour Android / appui à l'extérieur (défaut : true). */
  dismissable?: boolean;
}

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}

interface DialogApi {
  show: (opts: DialogOptions) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  toast: (message: string) => void;
}

const DialogContext = createContext<DialogApi | null>(null);

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const t = useT();
  const [queue, setQueue] = useState<DialogOptions[]>([]);
  const current = queue[0] ?? null;

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((opts: DialogOptions) => {
    setQueue((q) => [...q, opts]);
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => {
    show({
      title: opts.title,
      message: opts.message,
      buttons: [
        { text: opts.cancelText ?? t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
        {
          text: opts.confirmText ?? t('common.confirm'),
          style: opts.destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      dismissable: true,
    });
  }), [show, t]);

  const toast = useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMsg(message);
    Animated.timing(toastOpacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    toastTimer.current = setTimeout(() => {
      Animated.timing(toastOpacity, { toValue: 0, duration: 220, useNativeDriver: true })
        .start(() => setToastMsg(null));
    }, 2200);
  }, [toastOpacity]);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const close = useCallback((button?: DialogButton) => {
    setQueue((q) => q.slice(1));
    if (button?.onPress) {
      // Laisse la fenêtre se fermer avant d'exécuter l'action (navigation, autre dialogue…).
      setTimeout(() => { void button.onPress?.(); }, 0);
    }
  }, []);

  const buttons: DialogButton[] = current?.buttons?.length
    ? current.buttons
    : [{ text: t('common.ok'), style: 'default' }];
  const cancelButton = buttons.find((b) => b.style === 'cancel');
  const dismissable = current?.dismissable ?? true;
  const onDismiss = () => { if (dismissable) close(cancelButton); };

  const api = useMemo<DialogApi>(() => ({ show, confirm, toast }), [show, confirm, toast]);
  const stacked = buttons.length > 2 || buttons.some((b) => b.text.length > 15);

  return (
    <DialogContext.Provider value={api}>
      {children}

      <Sheet visible={!!current} onClose={onDismiss} dismissable={dismissable}>
        {current && (
          <>
            <ScrollView contentContainerStyle={styles.body} bounces={false}>
              <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{current.title}</Text>
              {current.message ? <Text style={[styles.message, { color: colors.text }]}>{current.message}</Text> : null}
            </ScrollView>
            <View style={[styles.actions, stacked && styles.actionsStacked]}>
              {buttons.map((b, i) => (
                <Button
                  key={`${b.text}-${i}`}
                  label={b.text}
                  kind={b.style === 'cancel' ? 'soft' : b.style === 'destructive' ? 'danger' : 'main'}
                  onPress={() => close(b)}
                  style={stacked ? undefined : styles.btnFlex}
                />
              ))}
            </View>
          </>
        )}
      </Sheet>

      {toastMsg && (
        <Animated.View
          pointerEvents="none"
          style={[styles.toast, { backgroundColor: colors.text, opacity: toastOpacity }]}
          accessibilityLiveRegion="polite"
        >
          <Text style={[styles.toastTxt, { color: colors.background }]}>{toastMsg}</Text>
        </Animated.View>
      )}
    </DialogContext.Provider>
  );
}

export function useDialog(): DialogApi {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('useDialog must be used inside <DialogProvider>');
  return ctx;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 6, gap: 10 },
  title: { fontSize: 22, lineHeight: 27, fontWeight: '800' },
  message: { fontSize: 15.5, lineHeight: 22 },
  actions: { flexDirection: 'row', gap: 10, padding: 20, paddingTop: 14 },
  actionsStacked: { flexDirection: 'column-reverse' },
  btnFlex: { flex: 1 },
  toast: {
    position: 'absolute', bottom: 108, alignSelf: 'center', maxWidth: '88%',
    borderRadius: 4, paddingHorizontal: 18, paddingVertical: 12, elevation: 8,
  },
  toastTxt: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
});
