import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import AppIcon from './AppIcon';
import ExpandableText from './ExpandableText';
import { maskYearHints } from '../utils/spoiler';
import { bodyWithoutTitle } from '../utils/headline';
import { formatYear, getCategoryColor, getCategoryLabel } from '../constants/game';
import type { PairEvent } from '../utils/pairs';

/**
 * Les deux cartes de « Avant ou après ? » (solo, duo local, en ligne).
 * Avant la réponse : textes masqués (aucun indice de date). Après : années
 * affichées, la plus ancienne en vert, le mauvais choix en rouge.
 */
export default function PairBoard({
  pair, chosen, onAnswer, disabled,
}: {
  pair: [PairEvent, PairEvent];
  /** Carte touchée (null = pas encore répondu). */
  chosen: 0 | 1 | null;
  onAnswer: (idx: 0 | 1) => void;
  disabled?: boolean;
}) {
  const { colors, accent } = useTheme();
  const t = useT();
  const { height, fontScale } = useWindowDimensions();
  const h = height / Math.max(1, fontScale);
  // Les cartes occupent la hauteur disponible : autant de lignes que l'écran le permet.
  const descLines = h < 700 ? 2 : h < 820 ? 4 : h < 950 ? 6 : 8;
  const firstIdx: 0 | 1 = pair[0].year < pair[1].year ? 0 : 1;
  const revealed = chosen !== null;

  return (
    <>
      {[0, 1].map((i) => {
        const ev = pair[i as 0 | 1];
        const isFirst = i === firstIdx;
        const picked = chosen === i;
        const border = !revealed ? colors.border : isFirst ? '#2E8B3E' : picked ? '#C0392B' : colors.border;
        const catColor = accent(getCategoryColor(ev.category));
        return (
          <TouchableOpacity
            key={`${ev._source}:${ev.id}-${i}`}
            style={[styles.card, {
              backgroundColor: colors.surface,
              borderColor: border,
              borderWidth: revealed && (isFirst || picked) ? 2.5 : 1,
              opacity: disabled && !revealed ? 0.6 : 1,
            }]}
            onPress={() => onAnswer(i as 0 | 1)}
            activeOpacity={0.85}
            disabled={revealed || disabled}
            accessibilityRole="button"
            accessibilityLabel={maskYearHints(ev.title, ev.year)}
          >
            <View style={styles.cardTop}>
              <View style={[styles.catPill, { backgroundColor: catColor + '22', borderColor: catColor }]}>
                <Text style={[styles.catTxt, { color: catColor }]}>{getCategoryLabel(ev.category).toUpperCase()}</Text>
              </View>
              {revealed && (
                <View style={[styles.yearBadge, { backgroundColor: isFirst ? '#2E8B3E' : colors.border }]}>
                  <Text style={[styles.yearTxt, { color: isFirst ? '#fff' : colors.text }]}>{formatYear(ev.year)}</Text>
                </View>
              )}
            </View>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={3}>
              {revealed ? ev.title : maskYearHints(ev.title, ev.year)}
            </Text>
            {/* Texte résumé + « Lire la suite » (masqué tant qu'on n'a pas répondu). */}
            {!!ev.desc && (
              <ExpandableText
                text={revealed ? bodyWithoutTitle(ev.title, ev.desc) : maskYearHints(bodyWithoutTitle(ev.title, ev.desc), ev.year)}
                title={revealed ? ev.title : maskYearHints(ev.title, ev.year)}
                lines={descLines}
                style={[styles.desc, { color: colors.textDim }]}
              />
            )}
            {revealed && isFirst && (
              <View style={styles.firstTag}>
                <AppIcon name="checkmark-circle" size={16} color="#2E8B3E" />
                <Text style={[styles.firstTagTxt, { color: colors.success }]}>{t('avantApres.cameFirst')}</Text>
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: 16, padding: 14, gap: 8, justifyContent: 'flex-start' },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  catPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  catTxt: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  yearBadge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  yearTxt: { fontSize: 15, fontWeight: '800' },
  title: { fontSize: 16, fontWeight: '700', lineHeight: 21 },
  desc: { fontSize: 13, lineHeight: 18 },
  firstTag: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 'auto' },
  firstTagTxt: { fontSize: 13, fontWeight: '700' },
});
