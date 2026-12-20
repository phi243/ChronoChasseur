import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Text } from '../ui/Text';
import { Button } from '../ui/kit';

/** Rien à afficher : pourquoi, et quoi faire. */
export default function EmptyState({ title, description, ctaLabel, onCtaPress }: {
  title: string;
  description?: string;
  ctaLabel?: string;
  onCtaPress?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{title}</Text>
      {description ? <Text style={[styles.desc, { color: colors.text }]}>{description}</Text> : null}
      {ctaLabel && <Button label={ctaLabel} onPress={onCtaPress ?? (() => {})} busy={!onCtaPress} style={styles.cta} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 28, gap: 12, maxWidth: 460, width: '100%', alignSelf: 'center' },
  title: { fontSize: 26, lineHeight: 31, fontWeight: '900' },
  desc: { fontSize: 16, lineHeight: 23 },
  cta: { marginTop: 10 },
});
