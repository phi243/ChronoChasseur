import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import GalleryImage from './GalleryImage';
import AppIcon from './AppIcon';
import YearPicker from './YearPicker';
import { ERAS, formatYear, getEraLabel } from '../constants/game';
import ExpandableText from './ExpandableText';
import { calculateScore, formatYearSpan, effectiveEcart } from '../utils/scoring';
import { maskYearHints } from '../utils/spoiler';
import { play as playSound } from '../services/soundService';
import { hapticResult, hapticTap } from '../utils/modeRuntime';
import type { GalleryCard } from '../services/imageService';

/** Malus de l'indice « époque ». */
export const LEGEND_HINT_FACTOR = 0.7;

export interface EpochResult { year: number; ecart: number; points: number; hint: boolean }

/** Énoncé de l'événement (premier paragraphe du texte de la carte). */
const eventLine = (card: GalleryCard) => (card.text ?? '').split('\n\n')[0].trim();

/**
 * Manche « Quelle époque ? » : une image et l'énoncé de l'événement qu'elle
 * illustre (dates masquées) : un portrait seul ne dit pas s'il s'agit d'une
 * naissance, d'une mort ou d'une invention. Le joueur choisit l'année en
 * trois touchers (centaine, dizaine, année), puis valide. Indice facultatif :
 * l'époque (−30 %). Après la réponse : vraie date, écart, points, texte
 * complet et crédits.
 */
export default function EpochRound({
  card, color, onAnswered, onNext, nextLabel, disabled,
}: {
  card: GalleryCard;
  color: string;
  onAnswered: (r: EpochResult) => void;
  onNext: () => void;
  nextLabel: string;
  disabled?: boolean;
}) {
  const { colors, accent: legible } = useTheme();
  const t = useT();
  const { height, fontScale } = useWindowDimensions();
  const compact = height / Math.max(1, fontScale) < 720;
  const [year, setYear] = useState<number | null>(null);
  const [hint, setHint] = useState(false);
  const [result, setResult] = useState<EpochResult | null>(null);
  const event = eventLine(card);
  const era = ERAS.find((e) => card.year >= e.yearMin && card.year <= e.yearMax);

  const validate = () => {
    if (result || disabled || year === null) return;
    hapticTap();
    const ecart = Math.abs(year - card.year);
    const base = calculateScore(effectiveEcart(ecart, card.year));
    const points = Math.round(hint ? base * LEGEND_HINT_FACTOR : base);
    const r = { year, ecart, points, hint };
    setResult(r);
    hapticResult(ecart <= 20);
    playSound(ecart === 0 ? 'success' : ecart > 100 ? 'error' : 'click');
    onAnswered(r);
  };

  // ===== Après la réponse =====
  if (result) {
    return (
      <ScrollView style={styles.flex} contentContainerStyle={styles.revealContent}>
        <GalleryImage card={card} revealed style={{ height: compact ? 190 : 250 }} />
        <View style={[styles.infoCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.subject, { color: colors.text }]}>{card.subject}</Text>
          <View style={styles.yearsRow}>
            <View style={[styles.yearBox, { borderColor: '#F2994A', backgroundColor: colors.background }]}>
              <Text style={[styles.yearLbl, { color: colors.textDim }]}>{t('game.yourAnswer').toUpperCase()}</Text>
              <Text style={[styles.yearVal, { color: colors.warn }]}>{formatYear(result.year)}</Text>
            </View>
            <View style={[styles.yearBox, { borderColor: '#2E8B3E', backgroundColor: colors.background }]}>
              <Text style={[styles.yearLbl, { color: colors.textDim }]}>{t('game.exactAnswer').toUpperCase()}</Text>
              <Text style={[styles.yearVal, { color: colors.success }]}>{formatYear(card.year)}</Text>
            </View>
          </View>
          <Text style={[styles.points, { color: legible(color) }]}>
            +{result.points} · {result.ecart === 0 ? t('game.exactYear') : t('game.gap', { value: formatYearSpan(result.ecart) })}
          </Text>
          {result.hint && <Text style={[styles.small, { color: colors.textDim }]}>{t('gallery.hintUsedNote')}</Text>}
          {!!card.text && (
            <ExpandableText text={card.text} title={card.subject} lines={5} style={[styles.text, { color: colors.textDim }]} accent={color} />
          )}
        </View>
        <TouchableOpacity style={[styles.primary, { backgroundColor: color }]} onPress={onNext} activeOpacity={0.85} accessibilityRole="button">
          <Text style={styles.primaryTxt}>{nextLabel}</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  // ===== Pendant la réflexion =====
  return (
    <View style={styles.flex}>
      <GalleryImage card={card} revealed={false} style={styles.image} dim={disabled} />
      {!!event && (
        <View style={[styles.eventCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.eventLbl, { color: legible(color) }]}>{t('gallery.eventLabel').toUpperCase()}</Text>
          <ExpandableText
            text={maskYearHints(card.text, card.year)}
            title={t('gallery.eventLabel')}
            lines={compact ? 2 : 3}
            style={[styles.eventTxt, { color: colors.text }]}
            accent={color}
          />
        </View>
      )}
      <View style={styles.hintRow}>
        <Text style={[styles.question, { color: colors.text }]}>{t('gallery.epochQuestion')}</Text>
        {!hint ? (
          <TouchableOpacity
            onPress={() => { hapticTap(); setHint(true); }}
            disabled={disabled}
            style={[styles.hintBtn, { borderColor: color }]}
            accessibilityRole="button"
          >
            <AppIcon name="bulb-outline" size={14} color={legible(color)} />
            <Text style={[styles.hintTxt, { color: legible(color) }]}>{t('gallery.legendHint')}</Text>
          </TouchableOpacity>
        ) : (
          <View style={[styles.eraPill, { borderColor: era?.color ?? color, backgroundColor: (era?.color ?? color) + '22' }]}>
            <Text style={[styles.hintTxt, { color: colors.text }]}>
              {t('gallery.eraHintValue', { era: era ? getEraLabel(era.key) : '' })}
            </Text>
          </View>
        )}
      </View>
      <YearPicker accent={color} disabled={disabled} onChange={setYear} />
      <TouchableOpacity
        style={[styles.primary, { backgroundColor: color, opacity: disabled || year === null ? 0.45 : 1 }]}
        onPress={validate}
        disabled={disabled || year === null}
        activeOpacity={0.85}
        accessibilityRole="button"
      >
        <Text style={styles.primaryTxt}>{year === null ? t('common.confirm') : t('gallery.validateYear', { year: formatYear(year) })}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  image: { flex: 1, marginBottom: 8, minHeight: 120 },
  eventCard: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8, gap: 2 },
  eventLbl: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  eventTxt: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  hintRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  question: { fontSize: 16, fontWeight: '800', flexShrink: 1 },
  hintBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  hintTxt: { fontSize: 12, fontWeight: '700' },
  eraPill: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  primary: { borderRadius: 12, paddingVertical: 13, alignItems: 'center', alignSelf: 'stretch', marginTop: 8 },
  primaryTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  revealContent: { gap: 10, paddingBottom: 16 },
  infoCard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 8 },
  subject: { fontSize: 17, fontWeight: '800' },
  yearsRow: { flexDirection: 'row', gap: 10 },
  yearBox: { flex: 1, borderRadius: 10, borderWidth: 1.5, paddingVertical: 8, alignItems: 'center' },
  yearLbl: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  yearVal: { fontSize: 18, fontWeight: '800', marginTop: 2 },
  points: { fontSize: 15, fontWeight: '800', textAlign: 'center' },
  small: { fontSize: 11, textAlign: 'center' },
  text: { fontSize: 13, lineHeight: 19 },
});
