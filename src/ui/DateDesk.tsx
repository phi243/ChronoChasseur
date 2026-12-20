import React from 'react';
import { View, ScrollView, StatusBar, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { eraLookAt } from '../constants/eras';
import { useTheme } from '../theme/ThemeContext';
import Panorama, { type Mark } from './Panorama';

/** Teinte du bureau : celle de l'époque sous le repère. */
export function useDeskColor(year: number): string {
  const { theme } = useTheme();
  const look = eraLookAt(year);
  return theme === 'dark' ? look.night : look.pale;
}

/**
 * Écran où l'on donne une date : le panorama en haut, la fiche au milieu, les
 * boutons en bas. Sert au duel et aux parties en ligne.
 */
export default function DateDesk({ year, onYear, header, caption, enabled = true, marks, deskYear, actions, children }: {
  year: number;
  onYear: (y: number) => void;
  header?: React.ReactNode;
  caption?: string;
  enabled?: boolean;
  marks?: Mark[] | null;
  /** Année dont le bureau prend la teinte (par défaut : celle du repère). */
  deskYear?: number;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const desk = useDeskColor(deskYear ?? year);
  return (
    <View style={[styles.flex, { backgroundColor: desk }]}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      {/* Deux lignes d'en-tête (les deux scores) : paysage un peu plus bas, pour laisser voir la fiche. */}
      <Panorama year={year} onYear={onYear} header={header} caption={caption} enabled={enabled} marks={marks} sceneShare={0.13} />
      <ScrollView style={styles.flex} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>{children}</ScrollView>
      {actions ? <View style={[styles.actions, { paddingBottom: insets.bottom + 14 }]}>{actions}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 10, width: '100%', maxWidth: 720, alignSelf: 'center' },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 8, width: '100%', maxWidth: 720, alignSelf: 'center' },
});
