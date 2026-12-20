import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { useT } from '../i18n/LanguageContext';
import { INK } from '../constants/eras';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';

/**
 * Bandeau de jeu : quitter (ou pause), nom du jeu, au centre ce qui compte
 * (vies, temps, progression), et le score. Posé sur la couleur du jeu.
 */
export default function ModeHeader({
  label, onQuit, pause = false, center, score, light = false, wrapQuit,
}: {
  label: string;
  onQuit: () => void;
  /** Symbole pause au lieu de la croix. */
  pause?: boolean;
  center?: React.ReactNode;
  score?: number | null;
  /** Texte blanc (salle de musée). */
  light?: boolean;
  wrapQuit?: (node: React.ReactNode) => React.ReactNode;
}) {
  const t = useT();
  const ink = light ? '#FFFFFF' : INK;
  const quit = (
    <TouchableOpacity
      onPress={onQuit}
      hitSlop={10}
      style={styles.quit}
      accessibilityRole="button"
      accessibilityLabel={pause ? t('pause.title') : t('common.quit')}
    >
      <Glyph name={pause ? 'pause' : 'close'} size={23} color={ink} />
    </TouchableOpacity>
  );
  return (
    <View style={styles.header}>
      {wrapQuit ? wrapQuit(quit) : quit}
      <Text style={[styles.label, { color: ink }]} numberOfLines={2} maxFontSizeMultiplier={1.25}>{label}</Text>
      <View style={styles.center}>{center}</View>
      {score !== null && score !== undefined && (
        <Text
          style={[styles.score, { color: ink }]}
          maxFontSizeMultiplier={1.25}
          accessibilityLabel={`${t('common.score')} ${score}`}
        >
          {score.toLocaleString()}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 6, minHeight: 48 },
  quit: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 16, lineHeight: 19, fontWeight: '700', flexShrink: 1 },
  center: { flexGrow: 1, flexShrink: 0, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  score: { fontSize: 20, fontWeight: '800', minWidth: 34, textAlign: 'right' },
});
