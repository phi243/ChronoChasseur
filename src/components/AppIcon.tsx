import React from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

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
    <View style={style} accessibilityElementsHidden importantForAccessibility="no">
      <Ionicons name={name} size={size} color={color} />
    </View>
  );
}

/**
 * Icône dans une pastille ronde teintée (en-têtes de fenêtres, badges,
 * écrans vides) : c'est l'élément graphique récurrent de l'app.
 */
export function IconBadge({
  name, color, size = 56, iconSize, filled = false, style,
}: {
  name: IconName;
  color: string;
  size?: number;
  iconSize?: number;
  /** true : pastille pleine (icône blanche) ; false : pastille claire (icône colorée). */
  filled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.badge,
        {
          width: size, height: size, borderRadius: size / 2,
          backgroundColor: filled ? color : color + '1F',
          borderColor: filled ? color : color + '55',
        },
        style,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Ionicons name={name} size={iconSize ?? Math.round(size * 0.5)} color={filled ? '#fff' : color} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
});
