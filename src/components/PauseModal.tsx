import React, { useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';

import AppIcon from './AppIcon';
interface PauseModalProps {
  visible: boolean;
  /** true dès qu'au moins un événement a été joué (« Terminer » a alors un sens). */
  canFinish?: boolean;
  /** Défi du jour : pas de nouvelle partie, mais on pourra le reprendre là où on l'a laissé. */
  resumable?: boolean;
  onResume: () => void;
  onRestart: () => void;
  onHome: () => void;
  onFinish?: () => void;
}

type PendingAction = 'restart' | 'home' | null;

/**
 * Menu pause : Reprendre / Terminer et voir le score / Recommencer / Accueil.
 *
 * Les confirmations s'affichent DANS la carte (pas de boîte système grise),
 * pour garder la même apparence que le reste de l'app.
 */
export default function PauseModal({
  visible, canFinish = false, resumable = false, onResume, onRestart, onHome, onFinish,
}: PauseModalProps) {
  const { colors } = useTheme();
  const t = useT();
  const [pending, setPending] = useState<PendingAction>(null);

  const close = () => { setPending(null); onResume(); };
  const run = (fn: () => void) => { setPending(null); fn(); };

  return (
    <Modal transparent visible={visible} animationType="fade" statusBarTranslucent onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.strip, { backgroundColor: colors.primaryFill }]} />
          {pending ? (
            <View style={styles.inner}>
              <Text style={[styles.title, { color: colors.text }]}>
                {pending === 'restart' ? t('pause.restart') : t('pause.home')}
              </Text>
              <Text style={[styles.message, { color: colors.textDim }]}>
                {pending === 'restart' ? t('pause.confirmRestart') : t(resumable ? 'pause.confirmHomeDaily' : 'pause.confirmHome')}
              </Text>
              <View style={styles.row}>
                <TouchableOpacity
                  style={[styles.btn, styles.flex, { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1 }]}
                  onPress={() => setPending(null)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                >
                  <Text style={[styles.btnText, { color: colors.text }]}>{t('common.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, styles.flex, { backgroundColor: colors.primaryFill }]}
                  onPress={() => run(pending === 'restart' ? onRestart : onHome)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                >
                  <Text style={[styles.btnText, { color: '#fff' }]}>{t('common.confirm')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.inner}>
              <Text style={[styles.title, { color: colors.text }]}>{t('pause.title')}</Text>

              <TouchableOpacity
                style={[styles.btn, { backgroundColor: colors.primaryFill }]}
                onPress={close}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                <View style={styles.btnRow}>
                  <AppIcon name="play" size={18} color="#fff" />
                  <Text style={[styles.btnText, { color: '#fff' }]}>{t('pause.resume')}</Text>
                </View>
              </TouchableOpacity>

              {canFinish && onFinish && (
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: colors.background, borderColor: colors.primary, borderWidth: 1.5 }]}
                  onPress={() => run(onFinish)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                >
                  <View style={styles.btnRow}>
                    <AppIcon name="flag" size={18} color={colors.primary} />
                    <Text style={[styles.btnText, { color: colors.primary }]}>{t('pause.finish')}</Text>
                  </View>
                </TouchableOpacity>
              )}

              {!resumable && (
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1 }]}
                  onPress={() => setPending('restart')}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                >
                  <View style={styles.btnRow}>
                    <AppIcon name="refresh" size={18} color={colors.text} />
                    <Text style={[styles.btnText, { color: colors.text }]}>{t('pause.restart')}</Text>
                  </View>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.btn, { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1 }]}
                onPress={() => setPending('home')}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                <View style={styles.btnRow}>
                  <AppIcon name="home-outline" size={18} color={colors.text} />
                  <Text style={[styles.btnText, { color: colors.text }]}>{t('pause.home')}</Text>
                </View>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.55)' },
  card: { width: '100%', maxWidth: 360, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  strip: { height: 6, width: '100%' },
  inner: { padding: 22, gap: 12 },
  title: { fontSize: 22, fontWeight: '800', textAlign: 'center', marginBottom: 4 },
  message: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 4 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  btn: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center' },
  btnText: { fontSize: 16, fontWeight: '700' },
  btnRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
});
