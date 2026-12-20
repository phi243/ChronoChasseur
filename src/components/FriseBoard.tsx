import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import AppIcon from './AppIcon';
import ExpandableText from './ExpandableText';
import { maskYearHints } from '../utils/spoiler';
import { bodyWithoutTitle } from '../utils/headline';
import { formatYear, getCategoryColor, getCategoryLabel } from '../constants/game';

/**
 * Plateau de « Construis ta frise » (solo, campagne, duo local, en ligne) :
 * en haut la carte à placer (ou le résultat du dernier coup), en dessous la
 * frise — emplacements « avant / entre / après » et cartes déjà posées.
 */

export interface FriseEvent {
  id: string | number;
  title: string;
  desc: string;
  year: number;
  category: string;
  _source?: 'local' | 'wiki';
}

export interface FriseCard {
  ev: FriseEvent;
  anchor?: boolean;
  /** Couleur du joueur qui l'a posée (duo) ; absente en solo. */
  ownerColor?: string;
}

export interface FriseReveal {
  ok: boolean;
  /** Position de la carte posée dans `placed`. */
  index: number;
  /** Ligne principale (ex. « Bien placé ! +30 » ou « Raté : c'était en 1492 »). */
  headline: string;
  /** Bouton pour continuer (absent : la suite arrive toute seule, ex. en ligne). */
  action?: { label: string; onPress: () => void };
}

const SLOT_H = 46;
const ROW_H = 66;
export const friseKey = (e: FriseEvent) => `${e._source ?? ''}:${e.id}`;

/** Première phrase utile de la description (les titres Wikipédia seuls, « Prusse », sont trop vagues). */
export function friseSummary(ev: FriseEvent): string {
  const first = bodyWithoutTitle(ev.title, ev.desc ?? '').split(/\n+/).map((l) => l.trim()).find((l) => l.length > 0) ?? '';
  return first.replace(/^[a-zà-ÿ]/, (c) => c.toUpperCase());
}

export default function FriseBoard({
  placed, current, reveal, color, disabled, onPlace, waitingLabel,
}: {
  placed: FriseCard[];
  current: FriseEvent | null;
  reveal: FriseReveal | null;
  color: string;
  /** Pas son tour (duo) : les emplacements ne sont pas cliquables. */
  disabled?: boolean;
  onPlace: (slot: number) => void;
  /** Texte affiché à la place de la consigne quand ce n'est pas son tour. */
  waitingLabel?: string;
}) {
  const { colors, accent } = useTheme();
  const t = useT();
  const { height, fontScale } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const descLines = height / Math.max(1, fontScale) < 700 ? 2 : 3;
  const locked = !!reveal || !!disabled;

  // Carte posée : on fait défiler jusqu'à elle.
  useEffect(() => {
    if (!reveal) return;
    const tm = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, reveal.index * (SLOT_H + ROW_H) - 120), animated: true });
    }, 60);
    return () => clearTimeout(tm);
  }, [reveal]);

  const yearText = (y: number) => formatYear(y);

  return (
    <View style={styles.wrap}>
      {reveal ? (
        <View style={[styles.feedbackCard, { backgroundColor: colors.surface, borderColor: reveal.ok ? '#2E8B3E' : '#C0392B' }]}>
          <View style={styles.feedbackRow}>
            <AppIcon name={reveal.ok ? 'checkmark-circle' : 'close-circle'} size={22} color={reveal.ok ? colors.success : colors.danger} />
            <Text style={[styles.feedbackTitle, { color: reveal.ok ? colors.success : colors.danger }]}>{reveal.headline}</Text>
          </View>
          {placed[reveal.index] && (
            <>
              <Text style={[styles.feedbackSub, { color: colors.text, fontWeight: '700' }]} numberOfLines={2}>
                {placed[reveal.index].ev.title}
              </Text>
              {!!placed[reveal.index].ev.desc && (
                <ExpandableText
                  text={bodyWithoutTitle(placed[reveal.index].ev.title, placed[reveal.index].ev.desc)}
                  title={placed[reveal.index].ev.title}
                  lines={3}
                  style={[styles.feedbackSub, { color: colors.textDim }]}
                  accent={color}
                />
              )}
            </>
          )}
          {reveal.action && (
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: color }]} onPress={reveal.action.onPress} accessibilityRole="button">
              <Text style={styles.primaryTxt}>{reveal.action.label}</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : current ? (
        <View style={[styles.currentCard, { backgroundColor: colors.surface, borderColor: color, opacity: disabled ? 0.7 : 1 }]}>
          <View style={styles.cardTop}>
            <View style={[styles.catPill, { backgroundColor: accent(getCategoryColor(current.category)) + '22', borderColor: accent(getCategoryColor(current.category)) }]}>
              <Text style={[styles.catTxt, { color: accent(getCategoryColor(current.category)) }]}>{getCategoryLabel(current.category).toUpperCase()}</Text>
            </View>
            <Text style={[styles.instruction, { color: disabled ? colors.textDim : color }]}>
              {disabled && waitingLabel ? waitingLabel : t('frise.instruction')}
            </Text>
          </View>
          <Text style={[styles.currentTitle, { color: colors.text }]} numberOfLines={3}>
            {maskYearHints(current.title, current.year)}
          </Text>
          {/* Résumé + « Lire la suite » : texte complet, dates masquées. */}
          {!!current.desc && (
            <ExpandableText
              text={maskYearHints(bodyWithoutTitle(current.title, current.desc), current.year)}
              title={maskYearHints(current.title, current.year)}
              lines={descLines}
              style={[styles.currentDesc, { color: colors.textDim }]}
              accent={color}
            />
          )}
        </View>
      ) : null}

      <ScrollView ref={scrollRef} style={styles.frise} contentContainerStyle={styles.friseContent}>
        {placed.map((p, i) => (
          <React.Fragment key={friseKey(p.ev)}>
            <Slot
              disabled={locked}
              color={color}
              label={i === 0 ? t('frise.slotBefore', { year: yearText(p.ev.year) }) : t('frise.slotBetween', { a: yearText(placed[i - 1].ev.year), b: yearText(p.ev.year) })}
              onPress={() => onPlace(i)}
            />
            <PlacedRow
              card={p}
              highlight={reveal && reveal.index === i ? (reveal.ok ? 'ok' : 'ko') : null}
              anchorLabel={t('frise.anchor')}
            />
          </React.Fragment>
        ))}
        <Slot
          disabled={locked}
          color={color}
          label={t('frise.slotAfter', { year: yearText(placed[placed.length - 1]?.ev.year ?? 0) })}
          onPress={() => onPlace(placed.length)}
        />
      </ScrollView>
    </View>
  );
}

function Slot({ label, onPress, disabled, color }: { label: string; onPress: () => void; disabled: boolean; color: string }) {
  const { colors, accent } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
      style={[styles.slot, { borderColor: disabled ? colors.border : color, opacity: disabled ? 0.35 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <AppIcon name="add-circle-outline" size={16} color={disabled ? colors.textDim : color} />
      <Text style={[styles.slotTxt, { color: disabled ? colors.textDim : color }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

function PlacedRow({ card, highlight, anchorLabel }: {
  card: FriseCard; highlight: 'ok' | 'ko' | null; anchorLabel: string;
}) {
  const { colors, accent } = useTheme();
  const { ev } = card;
  const border = highlight === 'ok' ? '#2E8B3E' : highlight === 'ko' ? '#C0392B' : colors.border;
  const sum = friseSummary(ev);
  return (
    <View style={[styles.row, { backgroundColor: colors.surface, borderColor: border, borderWidth: highlight ? 2 : 1 }]}>
      {card.ownerColor && <View style={[styles.owner, { backgroundColor: card.ownerColor }]} />}
      <View style={[styles.yearPill, { backgroundColor: highlight === 'ko' ? '#C0392B' : highlight === 'ok' ? '#2E8B3E' : '#1B2A44' }]}>
        <Text style={styles.yearPillTxt}>{formatYear(ev.year)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={2}>{ev.title}</Text>
        {!!sum && sum.toLowerCase() !== ev.title.toLowerCase() && (
          <ExpandableText text={bodyWithoutTitle(ev.title, ev.desc)} title={ev.title} lines={2} style={[styles.rowDesc, { color: colors.textDim }]} />
        )}
        {card.anchor && <Text style={[styles.anchorTxt, { color: colors.textDim }]}>{anchorLabel}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: 10 },
  currentCard: { borderRadius: 16, borderWidth: 2, padding: 14, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  catPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  catTxt: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  instruction: { fontSize: 11, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  currentTitle: { fontSize: 16, fontWeight: '700', lineHeight: 21 },
  currentDesc: { fontSize: 13, lineHeight: 18 },
  feedbackCard: { borderRadius: 16, borderWidth: 2, padding: 14, gap: 8 },
  feedbackRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  feedbackTitle: { fontSize: 16, fontWeight: '800', flexShrink: 1 },
  feedbackSub: { fontSize: 13 },
  frise: { flex: 1 },
  friseContent: { paddingBottom: 24 },
  slot: {
    height: SLOT_H - 8, marginVertical: 4, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 10,
  },
  slotTxt: { fontSize: 12, fontWeight: '700' },
  row: {
    minHeight: ROW_H, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 10, paddingVertical: 8, overflow: 'hidden',
  },
  owner: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  yearPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, minWidth: 64, alignItems: 'center' },
  yearPillTxt: { color: '#fff', fontSize: 13, fontWeight: '800' },
  rowTitle: { fontSize: 14, fontWeight: '700', lineHeight: 19 },
  rowDesc: { fontSize: 12, lineHeight: 16, marginTop: 2 },
  anchorTxt: { fontSize: 11, marginTop: 2, fontStyle: 'italic' },
  primaryBtn: { borderRadius: 12, paddingVertical: 13, alignItems: 'center', alignSelf: 'stretch' },
  primaryTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
