import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import GalleryImage from './GalleryImage';
import { AnswerRow } from './ResultFiche';
import YearPicker from './YearPicker';
import { ERAS, formatYear, getCategoryLabel, getEraLabel } from '../constants/game';
import ExpandableText from './ExpandableText';
import { calculateScore, formatYearSpan, effectiveEcart } from '../utils/scoring';
import { maskYearHints } from '../utils/spoiler';
import { play as playSound } from '../services/soundService';
import { hapticResult, hapticTap } from '../utils/modeRuntime';
import type { GalleryCard } from '../services/imageService';
import { Text } from '../ui/Text';
import Fiche from '../ui/Fiche';
import { Button } from '../ui/kit';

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
  card, onAnswered, onNext, nextLabel, disabled,
}: {
  card: GalleryCard;
  onAnswered: (r: EpochResult) => void;
  onNext: () => void;
  nextLabel: string;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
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
      <View style={styles.flex}>
        <ScrollView style={styles.flex}>
          <GalleryImage card={card} revealed style={{ height: compact ? 190 : 250 }} />
          <View style={styles.pad}>
            <Fiche tab={getCategoryLabel(card.category)}>
              <Text style={[styles.subject, { color: colors.text }]}>{card.subject}</Text>
              <AnswerRow guess={result.year} truth={card.year} />
              <Text style={[styles.points, { color: result.points > 0 ? colors.success : colors.danger }]}>
                {result.points > 0 ? `+${result.points} ${t('common.points')}` : t('game.noPoints')}
              </Text>
              <Text style={[styles.gap, { color: colors.text }]}>
                {result.ecart === 0 ? t('game.exactYear') : t('game.gap', { value: formatYearSpan(result.ecart) })}
              </Text>
              {result.hint && <Text style={[styles.note, { color: colors.textDim }]}>{t('gallery.hintUsedNote')}</Text>}
              {!!card.text && <View style={styles.text}><ExpandableText text={card.text} title={card.subject} lines={5} /></View>}
            </Fiche>
          </View>
        </ScrollView>
        <View style={styles.foot}><Button big label={nextLabel} onPress={onNext} style={styles.flex} /></View>
      </View>
    );
  }

  // ===== Pendant la réflexion =====
  return (
    <View style={styles.flex}>
      {/* L'image prend la place libre ; sur un petit écran, la page défile et les boutons restent en bas. */}
      <ScrollView style={styles.flex} contentContainerStyle={styles.grow} bounces={false}>
        <GalleryImage card={card} revealed={false} style={styles.flex} dim={disabled} />
        <View style={styles.pad}>
          {!!event && (
            <Fiche tab={getCategoryLabel(card.category)} bodyStyle={styles.event}>
              <ExpandableText
                text={maskYearHints(card.text, card.year)}
                lines={compact ? 2 : 3}
                style={styles.eventTxt}
              />
            </Fiche>
          )}
          <YearPicker disabled={disabled} onChange={setYear} />
        </View>
      </ScrollView>
      <View style={styles.foot}>
        {hint ? (
          <View style={[styles.era, { backgroundColor: colors.card }]}>
            <Text style={[styles.eraTxt, { color: colors.text }]}>{era ? getEraLabel(era.key) : ''}</Text>
          </View>
        ) : (
          <Button big kind="paper" icon="hint" label={t('gallery.legendHint')} onPress={() => { hapticTap(); setHint(true); }} disabled={disabled} />
        )}
        <Button
          big
          kind="stamp"
          icon="stamp"
          label={year === null ? t('common.confirm') : t('game.stamp', { year: formatYear(year) })}
          onPress={validate}
          disabled={disabled || year === null}
          style={styles.flex}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  pad: { paddingHorizontal: 16, paddingTop: 6, gap: 8, width: '100%', maxWidth: 720, alignSelf: 'center' },
  event: { paddingVertical: 10, paddingHorizontal: 14 },
  eventTxt: { fontSize: 15.5, lineHeight: 21, fontWeight: '600' },
  subject: { fontSize: 19, lineHeight: 23, fontWeight: '800' },
  points: { fontSize: 20, fontWeight: '800' },
  gap: { fontSize: 15, fontWeight: '600' },
  note: { fontSize: 14 },
  text: { marginTop: 10 },
  foot: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  era: { minHeight: 56, borderRadius: 4, paddingHorizontal: 14, justifyContent: 'center', maxWidth: 150 },
  eraTxt: { fontSize: 15, fontWeight: '700' },
});
