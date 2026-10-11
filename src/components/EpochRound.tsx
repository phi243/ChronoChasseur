import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import Timeline, { type TimelineHandle } from './Timeline';
import DateInputModal from './DateInputModal';
import GalleryImage from './GalleryImage';
import AppIcon from './AppIcon';
import { START_YEAR, END_YEAR, ERAS, formatYear, getEraLabel } from '../constants/game';
import ExpandableText from './ExpandableText';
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
  // Pas de repère au départ (aucun biais) : on touche la frise ou on choisit une époque.
  const [year, setYear] = useState<number | null>(null);
  const [hint, setHint] = useState(false);
  const [result, setResult] = useState<EpochResult | null>(null);
  const [dateInput, setDateInput] = useState(false);

  // La frise s'ouvre en vue d'ensemble : toutes les époques sont visibles.
  useEffect(() => {
    const tm = setTimeout(() => timelineRef.current?.showYears(START_YEAR, END_YEAR), 250);
    return () => clearTimeout(tm);
  }, []);

  /** Bouton d'époque : cadre la frise sur l'époque et y pose le repère. */
  const pickEra = (min: number, max: number) => {
    hapticTap();
    setYear(Math.round((min + max) / 2));
    timelineRef.current?.showYears(min, max);
  };

  const setAndScroll = (y: number) => {
    const v = Math.min(END_YEAR, Math.max(START_YEAR, Math.round(y)));
    setYear(v);
    timelineRef.current?.scrollToYear(v);
  };

  const validate = () => {
    if (result || disabled || year === null) return;
    hapticTap();
    const ecart = Math.abs(year - card.year);
    const base = calculateScore(ecart);
    const points = Math.round(hint ? base * LEGEND_HINT_FACTOR : base);
    const r = { year, ecart, points, hint };
    setResult(r);
    hapticResult(ecart <= 20);
    playSound(ecart === 0 ? 'success' : ecart > 100 ? 'error' : 'click');
    onAnswered(r);
  };

  // Réponse : la frise (nouvelle) cadre la réponse donnée et la vraie date, une fois en place.
  useEffect(() => {
    if (!result) return;
    const tm = setTimeout(() => timelineRef.current?.showYears(result.year, card.year), 350);
    return () => clearTimeout(tm);
  }, [result, card.year]);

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
          {!!card.text && (
            <ExpandableText text={card.text} title={card.subject} lines={5} style={[styles.text, { color: colors.textDim }]} accent={color} />
          )}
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
      {/* Époques : un toucher cadre la frise sur la période choisie */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.eras} style={styles.erasScroll}>
        {ERAS.map((e) => {
          const active = year !== null && year >= e.yearMin && year <= e.yearMax;
          return (
            <TouchableOpacity
              key={e.key}
              onPress={() => pickEra(e.yearMin, e.yearMax)}
              disabled={disabled}
              style={[styles.eraChip, { borderColor: e.color, backgroundColor: active ? e.color : e.color + '1A' }]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.eraTxt, { color: active ? '#fff' : colors.text }]}>{getEraLabel(e.key)}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <Timeline
        ref={timelineRef}
        playerYear={year}
        allowDragMarker={!disabled}
        linkColor={color}
        onPlayerYearChange={(y) => setYear(Math.round(y))}
      />
      <View style={[styles.controls, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {year === null ? (
          <Text style={[styles.tapHint, { color: colors.textDim }]}>{t('gallery.tapTimelineHint')}</Text>
        ) : (
          <View style={styles.yearRow}>
            {[-10, -1].map((d) => (
              <TouchableOpacity key={d} style={[styles.adj, { backgroundColor: colors.background }]} onPress={() => setAndScroll(year + d)} disabled={disabled} accessibilityLabel={String(d)}>
                <Text style={[styles.adjTxt, { color: colors.text }]}>{d === -10 ? '−10' : '−1'}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity onPress={() => setDateInput(true)} disabled={disabled} accessibilityRole="button" accessibilityHint={t('game.enterDate.button')}>
              <Text style={[styles.bigYear, { color }]}>{formatYear(year)}</Text>
            </TouchableOpacity>
            {[1, 10].map((d) => (
              <TouchableOpacity key={d} style={[styles.adj, { backgroundColor: colors.background }]} onPress={() => setAndScroll(year + d)} disabled={disabled} accessibilityLabel={`+${d}`}>
                <Text style={[styles.adjTxt, { color: colors.text }]}>+{d}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.typeBtn, { borderColor: color }]}
            onPress={() => setDateInput(true)}
            disabled={disabled}
            accessibilityRole="button"
          >
            <AppIcon name="keypad-outline" size={16} color={color} />
            <Text style={[styles.typeTxt, { color }]}>{t('game.enterDate.button')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.primary, styles.validate, { backgroundColor: color, opacity: disabled || year === null ? 0.45 : 1 }]}
            onPress={validate}
            disabled={disabled || year === null}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryTxt}>{year === null ? t('common.confirm') : t('gallery.validateYear', { year: formatYear(year) })}</Text>
          </TouchableOpacity>
        </View>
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
  erasScroll: { flexGrow: 0, marginBottom: 2 },
  eras: { gap: 6, paddingVertical: 2 },
  eraChip: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  eraTxt: { fontSize: 12, fontWeight: '700' },
  controls: { borderRadius: 14, borderWidth: 1, padding: 10, marginTop: 6, alignItems: 'center', gap: 8 },
  tapHint: { fontSize: 13, fontWeight: '600', textAlign: 'center', paddingVertical: 8 },
  yearRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  adj: { minWidth: 46, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  adjTxt: { fontSize: 15, fontWeight: '800' },
  bigYear: { fontSize: 24, fontWeight: '800', minWidth: 110, textAlign: 'center', textDecorationLine: 'underline' },
  actions: { flexDirection: 'row', gap: 8, alignSelf: 'stretch' },
  typeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, justifyContent: 'center' },
  typeTxt: { fontSize: 13, fontWeight: '700' },
  validate: { flex: 1, marginTop: 0 },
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
