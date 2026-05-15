import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';

interface PauseModalProps {
  visible: boolean;
  onResume: () => void;
  onRestart: () => void;
  onHome: () => void;
}

/**
 * Modal de pause (L7 — Pack B Polish).
 *
 * Affichage :
 *   - Titre « Pause / Paused / 已暂停 / etc. »
 *   - 3 boutons : Reprendre / Recommencer / Accueil
 *   - Confirm dialogs natifs sur Recommencer + Accueil pour éviter les pertes de score accidentelles.
 *
 * Toutes les chaînes passent par `useT()` → traduction automatique selon la langue active.
 */
export default function PauseModal({ visible, onResume, onRestart, onHome }: PauseModalProps) {
  const { colors } = useTheme();
  const t = useT();

  const confirmRestart = () => {
    Alert.alert(t('pause.title'), t('pause.confirmRestart'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('pause.restart'), style: 'destructive', onPress: onRestart },
    ]);
  };

  const confirmHome = () => {
    Alert.alert(t('pause.title'), t('pause.confirmHome'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('pause.home'), style: 'destructive', onPress: onHome },
    ]);
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onResume}>
      <View style={[styles.backdrop, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text }]}>{t('pause.title')}</Text>

          <TouchableOpacity
            style={[styles.btn, { backgroundColor: colors.primary }]}
            onPress={onResume}
            activeOpacity={0.85}
          >
            <Text style={[styles.btnText, { color: '#fff' }]}>▶  {t('pause.resume')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.btn, { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1 }]}
            onPress={confirmRestart}
            activeOpacity={0.85}
          >
            <Text style={[styles.btnText, { color: colors.text }]}>↻  {t('pause.restart')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.btn, { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1 }]}
            onPress={confirmHome}
            activeOpacity={0.85}
          >
            <Text style={[styles.btnText, { color: colors.text }]}>⌂  {t('pause.home')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 18,
    padding: 22,
    borderWidth: 1,
    gap: 12,
  },
  title: { fontSize: 22, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  btn: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  btnText: { fontSize: 16, fontWeight: '700' },
});
