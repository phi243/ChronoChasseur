import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';

/** Ligne d'information pendant une partie (dernier coup de l'adversaire, temps qui passe). */
export default function Notice({ text, ok, children }: {
  text: string;
  /** Coup réussi ou raté ; absent : simple information. */
  ok?: boolean;
  /** Bouton à droite. */
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: colors.card }]} accessibilityLiveRegion="polite">
      {ok !== undefined && <Glyph name={ok ? 'check' : 'close'} size={18} color={ok ? colors.success : colors.danger} />}
      <Text style={[styles.txt, { color: colors.text }]}>{text}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 9 },
  txt: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '600' },
});
