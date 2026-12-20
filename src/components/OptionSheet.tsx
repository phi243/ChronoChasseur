import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import AppIcon, { IconBadge, type IconName } from './AppIcon';
import { TutorialTarget, TutorialOverlay } from '../tutorial/TutorialContext';

export interface SheetOption {
  key: string;
  icon: IconName;
  color: string;
  title: string;
  desc: string;
  badge?: string;
  /**
   * L'option mène à une autre étape de la MÊME fenêtre (le contenu change, la
   * fenêtre reste ouverte) : pas de fermeture puis réouverture, qui laissait
   * voir l'accueil un instant entre les deux.
   */
  step?: boolean;
  onPress: () => void;
}

/**
 * Liste de choix dans une fenêtre aux couleurs de l'app (parties à la carte,
 * jouer avec des amis…). Toutes les options ont le même style : aucune ne
 * paraît présélectionnée.
 */
export default function OptionSheet({
  visible, title, subtitle, options, onClose, onBack,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: SheetOption[];
  onClose: () => void;
  /** Étape suivante d'un choix en plusieurs temps : revient à l'étape précédente. */
  onBack?: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onBack ?? onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.strip, { backgroundColor: colors.primaryFill }]} />
          {onBack ? (
            <TouchableOpacity
              style={styles.backBtn}
              onPress={onBack}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
            >
              <AppIcon name="chevron-back" size={22} color={colors.textDim} />
            </TouchableOpacity>
          ) : null}
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          {subtitle ? <Text style={[styles.subtitle, { color: colors.textDim }]}>{subtitle}</Text> : null}
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {options.map((o) => (
              <TutorialTarget key={o.key} id={`sheet.option.${o.key}`}>
              <TouchableOpacity
                style={[styles.btn, { backgroundColor: colors.background, borderColor: colors.border }]}
                onPress={() => {
                  if (o.step) { o.onPress(); return; }
                  onClose();
                  setTimeout(o.onPress, 0);
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
              >
                <IconBadge name={o.icon} color={o.color} size={42} style={styles.icon} />
                <View style={styles.btnText}>
                  <Text style={[styles.btnTitle, { color: colors.text }]}>{o.title}</Text>
                  <Text style={[styles.btnDesc, { color: colors.textDim }]}>{o.desc}</Text>
                </View>
                {o.badge ? (
                  <View style={[styles.badge, { backgroundColor: o.color }]}>
                    <Text style={styles.badgeTxt}>{o.badge}</Text>
                  </View>
                ) : null}
                <AppIcon name="chevron-forward" size={18} color={colors.textDim} />
              </TouchableOpacity>
              </TutorialTarget>
            ))}
          </ScrollView>
          <TouchableOpacity style={[styles.closeBtn, { backgroundColor: colors.background, borderColor: colors.border }]} onPress={onClose} accessibilityRole="button">
            <Text style={[styles.closeTxt, { color: colors.text }]}>{t('common.cancel')}</Text>
          </TouchableOpacity>
        </View>
      </View>
      {/* Tutoriel : la fenêtre passe au-dessus de l'app, elle porte donc son propre calque. */}
      <TutorialOverlay host="modal" />
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  box: {
    width: '100%', maxWidth: 420, maxHeight: '86%', borderRadius: 20, borderWidth: 1, overflow: 'hidden', paddingBottom: 18,
    alignItems: 'center', elevation: 20,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  strip: { width: '100%', height: 6 },
  backBtn: { position: 'absolute', top: 18, left: 14, zIndex: 1, padding: 4 },
  title: { fontSize: 21, fontWeight: '800', marginTop: 18, textAlign: 'center', paddingHorizontal: 16 },
  subtitle: { fontSize: 13, marginTop: 4, textAlign: 'center', paddingHorizontal: 20 },
  list: { width: '100%', marginTop: 16, flexGrow: 0 },
  listContent: { paddingHorizontal: 16, gap: 10, paddingBottom: 16 },
  btn: { width: '100%', flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 14, borderWidth: 1, gap: 4 },
  icon: { marginRight: 10 },
  btnText: { flex: 1 },
  btnTitle: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  btnDesc: { fontSize: 12, lineHeight: 16 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6, marginRight: 4 },
  badgeTxt: { color: '#fff', fontSize: 11, fontWeight: '700' },
  closeBtn: { paddingVertical: 12, paddingHorizontal: 32, borderRadius: 12, borderWidth: 1, minWidth: 140, alignItems: 'center' },
  closeTxt: { fontSize: 14, fontWeight: '700' },
});
