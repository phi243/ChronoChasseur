import React from 'react';
import { View, StatusBar, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';

/** Écran de jeu : bandeau de la couleur du jeu en haut, bureau en dessous. */
export default function GameFrame({ tint, header, light = false, children }: {
  tint: string;
  header: React.ReactNode;
  /** Textes blancs sur le bandeau (salle de musée). */
  light?: boolean;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.flex, { backgroundColor: colors.desk, paddingBottom: insets.bottom }]}>
      <StatusBar barStyle={light ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />
      <View style={{ backgroundColor: tint, paddingTop: insets.top }}>{header}</View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
