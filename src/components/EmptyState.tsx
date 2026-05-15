import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

/**
 * EmptyState (L9 Pack A)
 *
 * Composant générique d'état vide, à utiliser sur Encyclopédie / Classement /
 * Badges / Stats quand il n'y a aucune donnée. Affiche :
 *   - une grosse icône emoji
 *   - un titre
 *   - une description
 *   - un bouton CTA optionnel
 *
 * Styles thématisés (s'adapte au mode clair/sombre et à la couleur du thème).
 */
interface Props {
  emoji: string;
  title: string;
  description?: string;
  ctaLabel?: string;
  onCtaPress?: () => void;
  accent?: string;
}

export default function EmptyState({
  emoji, title, description, ctaLabel, onCtaPress, accent,
}: Props) {
  const { colors } = useTheme();
  const accentColor = accent ?? colors.primary;

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.bubble,
          { backgroundColor: accentColor + '14', borderColor: accentColor + '55' },
        ]}
      >
        <Text style={styles.emoji}>{emoji}</Text>
      </View>

      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>

      {description ? (
        <Text style={[styles.desc, { color: colors.textDim }]}>{description}</Text>
      ) : null}

      {ctaLabel && onCtaPress ? (
        <TouchableOpacity
          onPress={onCtaPress}
          activeOpacity={0.85}
          style={[styles.cta, { backgroundColor: accentColor }]}
        >
          <Text style={styles.ctaTxt}>{ctaLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 48,
  },
  bubble: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  emoji: { fontSize: 48 },
  title: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  desc: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 22,
  },
  cta: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  ctaTxt: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
});
