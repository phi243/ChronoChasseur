import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import Slider from '@react-native-community/slider';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import Timeline, { type TimelineHandle } from './Timeline';
import DateInputModal from './DateInputModal';
import GalleryImage from './GalleryImage';
import AppIcon from './AppIcon';
import { START_YEAR, END_YEAR, formatYear } from '../constants/game';
import { calculateScore, getScoreColor, formatYearSpan } from '../utils/scoring';
import { maskYearHints } from '../utils/spoiler';
import { play as playSound } from '../services/soundService';
import { hapticResult, hapticTap } from '../utils/modeRuntime';
import type { GalleryCard } from '../services/imageService';

/** Malus de l'indice « légende ». */
export const LEGEND_HINT_FACTOR = 0.7;

export interface EpochResult { year: number; ecart: number; points: number; hint: boolean }

/**
 * Manche « Quelle époque ? » : une image seule, sans titre. Le joueur déplace
 * le repère sur la frise (ou utilise le curseur, les boutons −/+ ou la saisie
 * d'une date), puis valide. Indice facultatif : la légende masquée (−30 %).
 * Après la réponse : vraie date, écart, points, légende complète et crédits.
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
  const { colors } = useTheme();
  const t = useT();
  const { height, fontScale } = useWindowDimensions();
  const compact = height / Math.max(1, fontScale) < 720;
  const timelineRef = useRef<TimelineHandle>(null);
  const [year, setYear] = useState(1000);
  const [hint, setHint] = useState(false);
  const [result, setResult] = useState<EpochResult | null>(null);
  const [dateInput, setDateInput] = useState(false);

  useEffect(() => {
    const tm = setTimeout(() => timelineRef.current?.scrollToYear(1000), 250);
    return () => clearTimeout(tm);
  }, []);

  const setAndScroll = (y: number) => {
    const v = Math.min(END_YEAR, Math.max(START_YEAR, Math.round(y)));
    setYear(v);
    timelineRef.current?.scrollToYear(v);
  };

  const validate = () => {
    if (result || disabled) return;
    hapticTap();
    const ecart = Math.abs(year - card.year);
    const base = calculateScore(ecart);
    const points = Math.round(hint ? base * LEGEND_HINT_FACTOR : base);
    const r = { year, ecart, points, hint };
    setResult(r);
    hapticResult(ecart <= 20);
    playSound(ecart === 0 ? 'success' : ecart > 100 ? 'error' : 'click');
    setTimeout(() => timelineRef.current?.showYears(year, card.year), 120);
    onAnswered(r);
  };

  // ===== Après la réponse =====
  if (result) {
    const gapColor = getScoreColor(result.ecart);
    return (
      <ScrollView style={styles.flex} contentContainerStyle={styles.revealContent}>
        <GalleryImage card={card} revealed style={{ height: compact ? 170 : 230 }} />
        <Timeline playerYear={result.year} trueYear={card.year} showResult linkColor={gapColor} ref={timelineRef} />
        <View style={[styles.infoCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.subject, { color: colors.text }]}>{card.subject}</Text>
          <View style={styles.yearsRow}>
            <View style={[styles.yearBox, { borderColor: '#F2994A', backgroundColor: colors.background }]}>
              <Text style={[styles.yearLbl, { color: colors.textDim }]}>{t('game.yourAnswer').toUpperCase()}</Text>
              <Text style={[styles.yearVal, { color: '#D9782A' }]}>{formatYear(result.year)}</Text>
            </View>
            <View style={[styles.yearBox, { borderColor: '#2E8B3E', backgroundColor: colors.background }]}>
              <Text style={[styles.yearLbl, { color: colors.textDim }]}>{t('game.exactAnswer').toUpperCase()}</Text>
              <Text style={[styles.yearVal, { color: '#2E8B3E' }]}>{formatYear(card.year)}</Text>
            </View>
          </View>
          <Text style={[styles.points, { color }]}>
            +{result.points} · {result.ecart === 0 ? t('game.exactYear') : t('game.gap', { value: formatYearSpan(result.ecart) })}
          </Text>
          {result.hint && <Text style={[styles.small, { color: colors.textDim }]}>{t('gallery.hintUsedNote')}</Text>}
          {!!card.text && <Text style={[styles.text, { color: colors.textDim }]} numberOfLines={6}>{card.text}</Text>}
        </View>
        <TouchableOpacity style={[styles.primary, { backgroundColor: color }]} onPress={onNext} activeOpacity={0.85}>
          <Text style={styles.primaryTxt}>{nextLabel}</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  // ===== Pendant la réflexion =====
  return (
    <View style={styles.flex}>
      <GalleryImage card={card} revealed={false} style={styles.image} dim={disabled} />
      <View style={styles.hintRow}>
        <Text style={[styles.question, { color: colors.text }]}>{t('gallery.epochQuestion')}</Text>
        {!hint ? (
          <TouchableOpacity
            onPress={() => setHint(true)}
            disabled={disabled}
            style={[styles.hintBtn, { borderColor: color }]}
            accessibilityRole="button"
          >
            <AppIcon name="bulb-outline" size={14} color={color} />
            <Text style={[styles.hintTxt, { color }]}>{t('gallery.legendHint')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {hint && (
        <Text style={[styles.legend, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]} numberOfLines={2}>
          {maskYearHints(card.subject, card.year)}
        </Text>
      )}
      <Timeline
        ref={timelineRef}
        playerYear={year}
        allowDragMarker={!disabled}
        linkColor={color}
        onPlayerYearChange={(y) => setYear(y)}
      />
      <View style={[styles.controls, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.yearRow}>
          <TouchableOpacity style={[styles.adj, { backgroundColor: colors.background }]} onPress={() => setAndScroll(year - 10)} disabled={disabled} accessibilityLabel="-10">
            <Text style={[styles.adjTxt, { color: colors.text }]}>−</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setDateInput(true)} disabled={disabled} accessibilityRole="button" accessibilityHint={t('game.enterDate.button')}>
            <Text style={[styles.bigYear, { color }]}>{formatYear(year)}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.adj, { backgroundColor: colors.background }]} onPress={() => setAndScroll(year + 10)} disabled={disabled} accessibilityLabel="+10">
            <Text style={[styles.adjTxt, { color: colors.text }]}>+</Text>
          </TouchableOpacity>
        </View>
        <Slider
          style={{ width: '100%', height: 32 }}
          minimumValue={START_YEAR}
          maximumValue={END_YEAR}
          step={1}
          value={year}
          disabled={disabled}
          onValueChange={(v) => setAndScroll(v)}
          minimumTrackTintColor={color}
          maximumTrackTintColor={colors.border}
          thumbTintColor={color}
        />
        <TouchableOpacity
          style={[styles.primary, { backgroundColor: color, opacity: disabled ? 0.5 : 1 }]}
          onPress={validate}
          disabled={disabled}
          activeOpacity={0.85}
        >
          <Text style={styles.primaryTxt}>{t('gallery.validateYear', { year: formatYear(year) })}</Text>
        </TouchableOpacity>
      </View>
      <DateInputModal
        visible={dateInput}
        minYear={START_YEAR}
        maxYear={END_YEAR}
        accent={color}
        colors={colors}
        t={t}
        onConfirm={(y) => { setDateInput(false); setAndScroll(y); }}
        onClose={() => setDateInput(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  image: { flex: 1, marginBottom: 8 },
  hintRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 },
  question: { fontSize: 16, fontWeight: '800', flexShrink: 1 },
  hintBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  hintTxt: { fontSize: 12, fontWeight: '700' },
  legend: { fontSize: 13, fontWeight: '600', borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 4 },
  controls: { borderRadius: 14, borderWidth: 1, padding: 10, marginTop: 6, alignItems: 'center' },
  yearRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  adj: { width: 42, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  adjTxt: { fontSize: 22, fontWeight: '700' },
  bigYear: { fontSize: 26, fontWeight: '800', minWidth: 130, textAlign: 'center', textDecorationLine: 'underline' },
  primary: { borderRadius: 12, paddingVertical: 13, alignItems: 'center', alignSelf: 'stretch', marginTop: 4 },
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
