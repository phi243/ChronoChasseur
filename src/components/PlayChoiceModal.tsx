import React, { useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';

import AppIcon, { IconBadge } from './AppIcon';
import { TutorialTarget, TutorialOverlay } from '../tutorial/TutorialContext';
interface Props {
  visible: boolean;
  title: string;
  color: string;
  onClose: () => void;
  onSolo: () => void;
  /** À deux sur ce téléphone (option masquée si absent). */
  onLocal?: () => void;
  /** Crée le salon en ligne ; l'erreur éventuelle est gérée par l'appelant. */
  onOnline: () => Promise<void>;
  /** Précision sur la partie en ligne (ex. « Duel classique, chacun son tour »). */
  onlineDesc?: string;
}

/**
 * Choix « Solo » / « À deux sur ce téléphone » / « Salon en ligne » avant de lancer un mode.
 * Partagé par l'accueil et l'écran de choix (catégorie, siècle, pays).
 *
 * Les deux options ont EXACTEMENT le même style : aucune ne doit sembler
 * présélectionnée. La couleur du mode n'apparaît que dans les icônes.
 */
export default function PlayChoiceModal({ visible, title, color, onClose, onSolo, onLocal, onOnline, onlineDesc }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const [busy, setBusy] = useState(false);

  const handleOnline = async () => {
    if (busy) return;
    setBusy(true);
    try { await onOnline(); } finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.strip, { backgroundColor: color }]} />
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          <Text style={[styles.subtitle, { color: colors.textDim }]}>{t('playChoice.subtitle')}</Text>

          <TutorialTarget id="playChoice.buttons" style={styles.buttons}>
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: colors.background, borderColor: colors.border }]}
              onPress={onSolo}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <IconBadge name="person" color={color} size={42} style={styles.icon} />
              <View style={styles.btnText}>
                <Text style={[styles.btnTitle, { color: colors.text }]}>{t('playChoice.solo')}</Text>
                <Text style={[styles.btnDesc, { color: colors.textDim }]}>{t('playChoice.soloDesc')}</Text>
              </View>
              <AppIcon name="chevron-forward" size={18} color={colors.textDim} />
            </TouchableOpacity>

            {onLocal && (
              <TouchableOpacity
                style={[styles.btn, { backgroundColor: colors.background, borderColor: colors.border }]}
                onPress={onLocal}
                activeOpacity={0.8}
                accessibilityRole="button"
              >
                <IconBadge name="phone-portrait-outline" color={color} size={42} style={styles.icon} />
                <View style={styles.btnText}>
                  <Text style={[styles.btnTitle, { color: colors.text }]}>{t('playChoice.local')}</Text>
                  <Text style={[styles.btnDesc, { color: colors.textDim }]}>{t('playChoice.localDesc')}</Text>
                </View>
                <AppIcon name="chevron-forward" size={18} color={colors.textDim} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.btn, { backgroundColor: colors.background, borderColor: colors.border }]}
              onPress={handleOnline}
              disabled={busy}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              {busy
                ? <ActivityIndicator color={color} style={styles.spinner} />
                : <IconBadge name="people" color={color} size={42} style={styles.icon} />}
              <View style={styles.btnText}>
                <Text style={[styles.btnTitle, { color: colors.text }]}>{t('playChoice.online')}</Text>
                <Text style={[styles.btnDesc, { color: colors.textDim }]}>{onlineDesc ?? t('playChoice.onlineDesc')}</Text>
              </View>
              <AppIcon name="chevron-forward" size={18} color={colors.textDim} />
            </TouchableOpacity>
          </TutorialTarget>

          <TouchableOpacity style={[styles.closeBtn, { backgroundColor: colors.background, borderColor: colors.border }]} onPress={onClose} accessibilityRole="button">
            <Text style={[styles.closeTxt, { color: colors.text }]}>{t('common.cancel')}</Text>
          </TouchableOpacity>
        </View>
      </View>
      <TutorialOverlay host="modal" />
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  box: {
    width: '100%', maxWidth: 380, borderRadius: 20, borderWidth: 1, overflow: 'hidden', paddingBottom: 20,
    alignItems: 'center', elevation: 20,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  strip: { width: '100%', height: 6 },
  title: { fontSize: 22, fontWeight: '800', marginTop: 20, textAlign: 'center', paddingHorizontal: 16 },
  subtitle: { fontSize: 13, marginTop: 4, marginBottom: 20, textAlign: 'center', paddingHorizontal: 20 },
  buttons: { width: '100%', paddingHorizontal: 16, gap: 12, marginBottom: 20 },
  btn: { width: '100%', flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 14, borderWidth: 1 },
  icon: { marginRight: 12 },
  spinner: { width: 42, marginRight: 12 },
  btnText: { flex: 1 },
  btnTitle: { fontSize: 16, fontWeight: '700', marginBottom: 2 },
  btnDesc: { fontSize: 12, lineHeight: 16 },
  closeBtn: { paddingVertical: 12, paddingHorizontal: 32, borderRadius: 12, borderWidth: 1, minWidth: 140, alignItems: 'center' },
  closeTxt: { fontSize: 14, fontWeight: '700' },
});
