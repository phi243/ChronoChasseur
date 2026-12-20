import React, { useMemo, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import GalleryImage from './GalleryImage';
import ExpandableText from './ExpandableText';
import { formatYear, getCategoryLabel, getEraLabel } from '../constants/game';
import { INK, eraLook } from '../constants/eras';
import { Text } from '../ui/Text';
import Fiche from '../ui/Fiche';
import Glyph from '../ui/Glyph';
import { Button } from '../ui/kit';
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
  card, choices, answer, eraChoices, onAnswered, onNext, nextLabel, disabled,
}: {
  card: GalleryCard;
  choices: SubjectChoice[];
  answer: number;
  eraChoices: string[];
  onAnswered: (r: QuizResult) => void;
  onNext: () => void;
  nextLabel: string;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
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

  const right = choice === answer;
  const eraRight = era !== null && eraChoices[era] === truthEra;
  const points = (right ? SUBJECT_POINTS : 0) + (eraRight ? ERA_POINTS : 0);

  return (
    <View style={styles.flex}>
      <ScrollView style={styles.flex} bounces={false}>
        <GalleryImage card={card} revealed={done} style={{ height: compact ? 200 : 270 }} dim={disabled} />

        <View style={styles.pad}>
          {!done && (
            <Text style={[styles.question, { color: choice === null ? colors.text : right ? colors.success : colors.danger }]} accessibilityLiveRegion="polite">
              {choice === null ? t('gallery.quizQuestion') : right ? t('gallery.quizRight', { n: SUBJECT_POINTS }) : t('gallery.quizWrong')}
            </Text>
          )}

          {/* 1. Quatre propositions. Une fois répondu : la bonne, et la mienne si elle est fausse. */}
          {!done && choices.map((c, i) => {
            const good = choice !== null && i === answer;
            const bad = choice === i && !right;
            if (choice !== null && !good && !bad) return null;
            const block = good ? colors.success : bad ? colors.danger : colors.text;
            return (
              <TouchableOpacity
                key={`${c.subject}-${i}`}
                style={[styles.option, { backgroundColor: colors.card }]}
                onPress={() => pickSubject(i)}
                disabled={choice !== null || disabled}
                activeOpacity={0.8}
                accessibilityRole="button"
              >
                <View style={[styles.letter, { backgroundColor: block }]}>
                  {good || bad
                    ? <Glyph name={good ? 'check' : 'close'} size={20} color={colors.card} />
                    : <Text style={[styles.letterTxt, { color: colors.card }]} maxFontSizeMultiplier={1.2}>{String.fromCharCode(65 + i)}</Text>}
                </View>
                <Text style={[styles.optionTxt, { color: colors.text }]} numberOfLines={2}>{maskYearHints(labels[i], c.year)}</Text>
              </TouchableOpacity>
            );
          })}

          {/* 2. Bonus : l'époque. */}
          {choice !== null && !done && (
            <>
              <Text style={[styles.question, styles.bonus, { color: colors.text }]}>{t('gallery.eraBonus', { n: ERA_POINTS })}</Text>
              <View style={styles.eras}>
                {eraChoices.map((k, i) => (
                  <TouchableOpacity
                    key={k}
                    style={[styles.era, { backgroundColor: eraLook(k).sky }]}
                    onPress={() => pickEra(i)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                  >
                    <Text style={styles.eraTxt}>{getEraLabel(k)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          {/* 3. Réponse complète. */}
          {done && (
            <Fiche tab={getCategoryLabel(card.category)}>
              <Line ok={right} title={card.subject} />
              <Line ok={eraRight} title={`${getEraLabel(truthEra)}, ${formatYear(card.year)}`} />
              <Text style={[styles.points, { color: points > 0 ? colors.success : colors.danger }]}>
                {points > 0 ? `+${points} ${t('common.points')}` : t('game.noPoints')}
              </Text>
              {!!card.text && <View style={styles.text}><ExpandableText text={card.text} title={card.subject} lines={5} /></View>}
            </Fiche>
          )}
        </View>
      </ScrollView>
      {done && <View style={styles.foot}><Button big label={nextLabel} onPress={onNext} /></View>}
    </View>
  );
}

function Line({ ok, title }: { ok: boolean; title: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.line}>
      <Glyph name={ok ? 'check' : 'close'} size={20} color={ok ? colors.success : colors.danger} />
      <Text style={[styles.lineTxt, { color: colors.text }]}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14, gap: 8, width: '100%', maxWidth: 720, alignSelf: 'center' },
  question: { fontSize: 19, lineHeight: 24, fontWeight: '800', marginBottom: 2 },
  bonus: { marginTop: 8 },
  option: { borderRadius: 4, flexDirection: 'row', alignItems: 'stretch', minHeight: 56, overflow: 'hidden', elevation: 1 },
  letter: { width: 48, alignItems: 'center', justifyContent: 'center' },
  letterTxt: { fontSize: 18, fontWeight: '800' },
  optionTxt: { flex: 1, fontSize: 16, lineHeight: 20, fontWeight: '700', paddingHorizontal: 13, paddingVertical: 10, alignSelf: 'center' },
  eras: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  era: { width: '48%', flexGrow: 1, minHeight: 52, borderRadius: 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 6 },
  eraTxt: { color: INK, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  lineTxt: { flex: 1, fontSize: 17, lineHeight: 22, fontWeight: '800' },
  points: { fontSize: 20, fontWeight: '800', marginTop: 2 },
  text: { marginTop: 10 },
  foot: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
});
