import React from 'react';
import { View, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import ExpandableText from './ExpandableText';
import { maskYearHints } from '../utils/spoiler';
import { bodyWithoutTitle } from '../utils/headline';
import { formatYear, getCategoryLabel } from '../constants/game';
import { eraLookAt } from '../constants/eras';
import type { PairEvent } from '../utils/pairs';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';
import Decor from '../ui/Decor';

/**
 * Les deux fiches de « Avant ou après ? » (solo, duo local, en ligne).
 * Avant la réponse : textes masqués (aucun indice de date). Après : les années
 * et leur époque, la plus ancienne encadrée en vert, le mauvais choix en rouge.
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
  const { colors } = useTheme();
  const t = useT();
  const { height, fontScale } = useWindowDimensions();
  const h = height / Math.max(1, fontScale);
  // Les fiches occupent la hauteur disponible : autant de lignes que l'écran le permet.
  const lines = h < 700 ? 2 : h < 800 ? 4 : h < 950 ? 6 : 8;
  const firstIdx: 0 | 1 = pair[0].year < pair[1].year ? 0 : 1;
  const revealed = chosen !== null;

  return (
    <View style={styles.board}>
      {([0, 1] as const).map((i) => {
        const ev = pair[i];
        const isFirst = i === firstIdx;
        const wrong = revealed && chosen === i && !isFirst;
        const title = revealed ? ev.title : maskYearHints(ev.title, ev.year);
        const body = bodyWithoutTitle(ev.title, ev.desc ?? '');
        const look = eraLookAt(ev.year);
        return (
          <TouchableOpacity
            key={`${ev._source}:${ev.id}-${i}`}
            style={[styles.card, { backgroundColor: colors.card, borderColor: revealed && isFirst ? colors.success : wrong ? colors.danger : colors.card }]}
            onPress={() => onAnswer(i)}
            activeOpacity={0.85}
            disabled={revealed || disabled}
            accessibilityRole="button"
            accessibilityLabel={title}
          >
            {revealed && (
              <View style={[styles.side, { backgroundColor: look.sky }]}>
                <Decor era={look.key} mini height={96} style={styles.decor} />
              </View>
            )}
            <View style={styles.body}>
              <Text style={[styles.cat, { color: colors.textDim }]}>{getCategoryLabel(ev.category)}</Text>
              {revealed && (
                <View style={styles.yearRow}>
                  <Text style={[styles.year, { color: isFirst ? colors.success : colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>
                    {formatYear(ev.year)}
                  </Text>
                  {(isFirst || wrong) && (
                    <View style={[styles.tag, { backgroundColor: isFirst ? colors.success : colors.danger }]}>
                      <Glyph name={isFirst ? 'check' : 'close'} size={14} color={colors.card} />
                      {isFirst && <Text style={[styles.tagTxt, { color: colors.card }]}>{t('avantApres.cameFirst')}</Text>}
                    </View>
                  )}
                </View>
              )}
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={3}>{title}</Text>
              {/* Début du texte et « Lire la suite » (dates masquées tant qu'on n'a pas répondu). */}
              {body !== '' && (
                <ExpandableText
                  text={revealed ? body : maskYearHints(body, ev.year)}
                  title={title}
                  lines={revealed ? Math.max(2, lines - 1) : lines}
                />
              )}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  board: { flex: 1, gap: 10 },
  card: {
    flex: 1, borderRadius: 4, borderWidth: 4, flexDirection: 'row', overflow: 'hidden',
    elevation: 2, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 3 },
  },
  side: { width: 74, justifyContent: 'flex-end' },
  decor: { height: 96 },
  body: { flex: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  cat: { fontSize: 13.5, fontWeight: '700' },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  year: { fontSize: 30, lineHeight: 35, fontWeight: '900', flexShrink: 1 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4 },
  tagTxt: { fontSize: 13.5, fontWeight: '700' },
  title: { fontSize: 18, lineHeight: 22, fontWeight: '800' },
});
