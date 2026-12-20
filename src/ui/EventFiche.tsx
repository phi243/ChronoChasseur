import React from 'react';
import { View, StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getCategoryLabel } from '../constants/game';
import { maskYearHints } from '../utils/spoiler';
import { bodyWithoutTitle } from '../utils/headline';
import ExpandableText from '../components/ExpandableText';
import { Text } from './Text';
import Fiche from './Fiche';

export interface FicheEvent { title: string; desc: string; year: number; category: string }

/**
 * Fiche d'un événement à dater. Les indices de date (année, siècle…) sont
 * masqués par « ???? » tant que le joueur cherche.
 */
export default function EventFiche({ event, cote, showCategory = true, hole, lines, style }: {
  event: FicheEvent;
  cote?: string;
  showCategory?: boolean;
  hole?: string;
  /** Lignes de texte visibles (selon l'écran par défaut). */
  lines?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const { height, fontScale } = useWindowDimensions();
  const room = height / Math.max(1, fontScale);
  const visible = lines ?? (room < 660 ? 2 : room < 780 ? 3 : room < 880 ? 4 : 5);
  const title = maskYearHints(event.title, event.year);
  return (
    <Fiche tab={showCategory ? getCategoryLabel(event.category) : undefined} cote={cote} hole={hole} style={style}>
      <View style={styles.body}>
        <Text style={[styles.title, room < 700 && styles.titleSmall, { color: colors.text }]} accessibilityRole="header">{title}</Text>
        <ExpandableText
          text={maskYearHints(bodyWithoutTitle(event.title, event.desc ?? ''), event.year)}
          title={title}
          lines={visible}
        />
      </View>
    </Fiche>
  );
}

const styles = StyleSheet.create({
  body: { gap: 8 },
  title: { fontSize: 21, lineHeight: 26, fontWeight: '800' },
  titleSmall: { fontSize: 18, lineHeight: 22 },
});
