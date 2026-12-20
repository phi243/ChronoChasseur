import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import {
  Modal, View, Text, TouchableOpacity, StyleSheet, Animated, ScrollView,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { IconBadge, type IconName } from './AppIcon';

/**
 * Fenêtres de dialogue et notifications « toast » aux couleurs de l'app.
 *
 * Remplace `Alert.alert` (boîte grise du système) et `ToastAndroid` partout,
 * pour garder la même patte visuelle (carte arrondie, bandeau de couleur,
 * boutons du thème) dans toutes les demandes faites au joueur.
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
  /** Icône affichée au-dessus du titre, dans une pastille (facultatif). */
  icon?: IconName;
  /** Couleur du bandeau supérieur (par défaut : couleur principale du thème). */
  accent?: string;
  buttons?: DialogButton[];
  /** Fermeture par le bouton retour Android / appui à l'extérieur (défaut : true). */
  dismissable?: boolean;
}

interface ConfirmOptions {
  title: string;
  message?: string;
  icon?: IconName;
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

const DANGER = '#C5391E';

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
      icon: opts.icon,
      accent: opts.destructive ? DANGER : undefined,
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
  const stacked = buttons.length > 2;

  return (
    <DialogContext.Provider value={api}>
      {children}

      <Modal
        visible={!!current}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onDismiss}
      >
        <View style={styles.backdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onDismiss} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          {current && (
            <View
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              accessibilityViewIsModal
            >
              <View style={[styles.strip, { backgroundColor: current.accent ?? colors.primaryFill }]} />
              <ScrollView contentContainerStyle={styles.body} bounces={false}>
                {current.icon ? (
                  <IconBadge
                    name={current.icon}
                    color={current.accent ?? colors.primary}
                    size={52}
                    style={styles.icon}
                  />
                ) : null}
                <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
                  {current.title}
                </Text>
                {current.message ? (
                  <Text style={[styles.message, { color: colors.textDim }]}>{current.message}</Text>
                ) : null}
              </ScrollView>
              <View style={[styles.actions, stacked && styles.actionsStacked]}>
                {buttons.map((b, i) => {
                  const isCancel = b.style === 'cancel';
                  const isDanger = b.style === 'destructive';
                  const bg = isCancel ? colors.background : isDanger ? DANGER : (current.accent ?? colors.primaryFill);
                  return (
                    <TouchableOpacity
                      key={`${b.text}-${i}`}
                      style={[
                        styles.btn,
                        !stacked && styles.btnFlex,
                        { backgroundColor: bg, borderColor: isCancel ? colors.border : bg },
                      ]}
                      onPress={() => close(b)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.btnTxt, { color: isCancel ? colors.text : '#fff' }]}>{b.text}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}
        </View>
      </Modal>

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
  backdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center', alignItems: 'center', padding: 24,
  },
  card: {
    width: '100%', maxWidth: 380, maxHeight: '85%', borderRadius: 20, borderWidth: 1,
    overflow: 'hidden', elevation: 20,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  strip: { height: 6, width: '100%' },
  body: { paddingHorizontal: 22, paddingTop: 20, paddingBottom: 8, alignItems: 'center' },
  icon: { marginBottom: 10 },
  title: { fontSize: 19, fontWeight: '800', textAlign: 'center' },
  message: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 10 },
  actions: { flexDirection: 'row', gap: 10, padding: 18, paddingTop: 14 },
  actionsStacked: { flexDirection: 'column-reverse' },
  btn: { paddingVertical: 13, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  btnFlex: { flex: 1 },
  btnTxt: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  toast: {
    position: 'absolute', bottom: 64, alignSelf: 'center', maxWidth: '86%',
    borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10, elevation: 8,
  },
  toastTxt: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
