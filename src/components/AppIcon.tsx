import React from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../theme/ThemeContext';
import { inkOn } from '../theme/contrast';

/**
 * Icônes de l'application (jeu vectoriel Ionicons), à utiliser à la place des
 * émojis : même trait, couleur du thème, rendu identique sur tous les téléphones.
 */
export type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface Props {
  name: IconName;
  size?: number;
  color: string;
  style?: StyleProp<ViewStyle>;
}

export default function AppIcon({ name, size = 20, color, style }: Props) {
  return (
    // « no-hide-descendants » : sinon le lecteur d'écran lit le caractère de la police d'icônes.
    <View style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Ionicons name={name} size={size} color={color} />
    </View>
  );
}

/** Icône dans un carré de papier : repère des lignes et des listes. */
export function IconBadge({
  name, color, size = 48, iconSize, filled = false, style,
}: {
  name: IconName;
  /** Couleur du carré plein ; sinon l'icône est à l'encre. */
  color: string;
  size?: number;
  iconSize?: number;
  filled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.badge, { width: size, height: size, backgroundColor: filled ? color : colors.surface }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Ionicons name={name} size={iconSize ?? Math.round(size * 0.52)} color={filled ? inkOn(color) : colors.text} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', justifyContent: 'center', borderRadius: 4 },
});
