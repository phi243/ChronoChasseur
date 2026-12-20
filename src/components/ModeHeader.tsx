import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import AppIcon from './AppIcon';

/**
 * En-tête des modes Avant ou après / Construis ta frise : bouton quitter,
 * nom du mode, zone centrale (chrono, vies, progression) et score.
 * Même disposition que l'écran de jeu principal.
 */
export default function ModeHeader({
  color, label, onQuit, center, score,
}: {
  color: string;
  label: string;
  onQuit: () => void;
  center?: React.ReactNode;
  score: number;
}) {
  const { colors, accent: legible } = useTheme();
  const t = useT();
  return (
    <View style={[styles.header, { borderBottomColor: color }]}>
      <View style={styles.side}>
        <TouchableOpacity
          onPress={onQuit}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('common.quit')}
        >
          <AppIcon name="close" size={24} color={legible(color)} />
        </TouchableOpacity>
        <Text style={[styles.label, { color: legible(color) }]} numberOfLines={2}>{label.toUpperCase()}</Text>
      </View>
      <View style={styles.center}>{center}</View>
      <View style={[styles.side, { alignItems: 'flex-end' }]}>
        <Text style={[styles.scoreLbl, { color: colors.textDim }]}>{t('common.score').toUpperCase()}</Text>
        <Text style={[styles.scoreVal, { color: legible(color) }]}>{score.toLocaleString()}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10,
    borderBottomWidth: 2,
  },
  side: { flex: 1, gap: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, lineHeight: 14 },
  scoreLbl: { fontSize: 10, fontWeight: '600', letterSpacing: 0.6 },
  scoreVal: { fontSize: 18, fontWeight: '800' },
});
