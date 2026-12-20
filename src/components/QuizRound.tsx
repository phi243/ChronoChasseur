import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import GalleryImage from './GalleryImage';
import AppIcon from './AppIcon';
import ExpandableText from './ExpandableText';
import { ERAS, formatYear, getEraLabel } from '../constants/game';
import { maskYearHints } from '../utils/spoiler';
import { play as playSound } from '../services/soundService';
import { hapticResult, hapticTap } from '../utils/modeRuntime';
import { eraOfYear, quizLabels, type GalleryCard, type SubjectChoice } from '../services/imageService';

export const SUBJECT_POINTS = 100;
export const ERA_POINTS = 50;

export interface QuizResult { choice: number; era: number; subjectOk: boolean; eraOk: boolean; points: number }

/**
 * Manche « Que montre l'image ? » :
 *   1. quatre propositions, une seule correspond à l'image (+100) ;
 *   2. bonus : à quelle époque ? quatre époques proposées (+50) ;
 *   3. réponse : légende complète, date, crédits.
 * Les propositions ne contiennent aucune date (indices masqués).
 */
export default function QuizRound({
  card, choices, answer, eraChoices, color, onAnswered, onNext, nextLabel, disabled,
}: {
  card: GalleryCard;
  choices: SubjectChoice[];
  answer: number;
  eraChoices: string[];
  color: string;
  onAnswered: (r: QuizResult) => void;
  onNext: () => void;
  nextLabel: string;
  disabled?: boolean;
}) {
  const { colors, accent: legible } = useTheme();
  const t = useT();
  const { height, fontScale } = useWindowDimensions();
  const compact = height / Math.max(1, fontScale) < 720;
  const [choice, setChoice] = useState<number | null>(null);
  const [era, setEra] = useState<number | null>(null);
  const truthEra = eraOfYear(card.year);
  const labels = useMemo(() => quizLabels(choices.map((c) => c.subject)), [choices]);
  const done = choice !== null && era !== null;

  const pickSubject = (i: number) => {
    if (choice !== null || disabled) return;
    hapticTap();
    setChoice(i);
    const ok = i === answer;
    hapticResult(ok);
    playSound(ok ? 'success' : 'error');
  };

  const pickEra = (i: number) => {
    if (choice === null || era !== null || disabled) return;
    hapticTap();
    setEra(i);
    const subjectOk = choice === answer;
    const eraOk = eraChoices[i] === truthEra;
    playSound(eraOk ? 'success' : 'click');
    onAnswered({
      choice, era: i, subjectOk, eraOk,
      points: (subjectOk ? SUBJECT_POINTS : 0) + (eraOk ? ERA_POINTS : 0),
    });
  };

  const optionStyle = (i: number) => {
    if (choice === null) return { borderColor: colors.border, backgroundColor: colors.surface };
    if (i === answer) return { borderColor: '#2E8B3E', backgroundColor: '#2E8B3E1A' };
    if (i === choice) return { borderColor: '#C0392B', backgroundColor: '#C0392B14' };
    return { borderColor: colors.border, backgroundColor: colors.surface, opacity: 0.6 };
  };

  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.content} bounces={false}>
      <GalleryImage card={card} revealed={done} style={{ height: compact ? 190 : 260 }} dim={disabled} />

      {/* 1. Que montre l'image ? */}
      <Text style={[styles.question, { color: colors.text }]}>
        {choice === null ? t('gallery.quizQuestion') : choice === answer ? t('gallery.quizRight', { n: SUBJECT_POINTS }) : t('gallery.quizWrong')}
      </Text>
      {(choice === null || !done) && choices.map((c, i) => (
        <TouchableOpacity
          key={`${c.subject}-${i}`}
          style={[styles.option, optionStyle(i)]}
          onPress={() => pickSubject(i)}
          disabled={choice !== null || disabled}
          activeOpacity={0.8}
          accessibilityRole="button"
        >
          <Text style={[styles.optionLetter, { color: legible(color) }]}>{String.fromCharCode(65 + i)}</Text>
          <Text style={[styles.optionTxt, { color: colors.text }]} numberOfLines={2}>{maskYearHints(labels[i], c.year)}</Text>
          {choice !== null && i === answer && <AppIcon name="checkmark-circle" size={20} color="#2E8B3E" />}
          {choice !== null && i === choice && i !== answer && <AppIcon name="close-circle" size={20} color="#C0392B" />}
        </TouchableOpacity>
      ))}

      {/* 2. Bonus : l'époque */}
      {choice !== null && !done && (
        <View style={[styles.eraBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.eraQuestion, { color: colors.text }]}>{t('gallery.eraBonus', { n: ERA_POINTS })}</Text>
          <View style={styles.eraGrid}>
            {eraChoices.map((k, i) => {
              const eraColor = ERAS.find((e) => e.key === k)?.color ?? color;
              return (
                <TouchableOpacity
                  key={k}
                  style={[styles.eraBtn, { borderColor: eraColor, backgroundColor: eraColor + '1A' }]}
                  onPress={() => pickEra(i)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                >
                  <Text style={[styles.eraTxt, { color: colors.text }]} numberOfLines={1}>{getEraLabel(k)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* 3. Réponse complète */}
      {done && (
        <View style={[styles.infoCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.resultRow}>
            <AppIcon name={choice === answer ? 'checkmark-circle' : 'close-circle'} size={18} color={choice === answer ? colors.success : colors.danger} />
            <Text style={[styles.resultTxt, { color: colors.text }]}>{t('gallery.quizSubjectLine', { subject: card.subject })}</Text>
          </View>
          <View style={styles.resultRow}>
            <AppIcon name={eraChoices[era!] === truthEra ? 'checkmark-circle' : 'close-circle'} size={18} color={eraChoices[era!] === truthEra ? colors.success : colors.danger} />
            <Text style={[styles.resultTxt, { color: colors.text }]}>
              {t('gallery.quizEraLine', { era: getEraLabel(truthEra), year: formatYear(card.year) })}
            </Text>
          </View>
          <Text style={[styles.points, { color: legible(color) }]}>
            +{(choice === answer ? SUBJECT_POINTS : 0) + (eraChoices[era!] === truthEra ? ERA_POINTS : 0)}
          </Text>
          {!!card.text && (
            <ExpandableText text={card.text} title={card.subject} lines={5} style={[styles.text, { color: colors.textDim }]} accent={color} />
          )}
        </View>
      )}
      {done && (
        <TouchableOpacity style={[styles.primary, { backgroundColor: color }]} onPress={onNext} activeOpacity={0.85} accessibilityRole="button">
          <Text style={styles.primaryTxt}>{nextLabel}</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { gap: 8, paddingBottom: 16 },
  question: { fontSize: 16, fontWeight: '800', marginTop: 4 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11 },
  optionLetter: { fontSize: 15, fontWeight: '800', width: 18 },
  optionTxt: { flex: 1, fontSize: 14, fontWeight: '600' },
  eraBox: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  eraQuestion: { fontSize: 15, fontWeight: '800' },
  eraGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  eraBtn: { width: '48.5%', borderWidth: 1.5, borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  eraTxt: { fontSize: 13, fontWeight: '700' },
  infoCard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 8 },
  resultRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  resultTxt: { flex: 1, fontSize: 14, fontWeight: '600' },
  points: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  text: { fontSize: 13, lineHeight: 19 },
  primary: { borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  primaryTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
