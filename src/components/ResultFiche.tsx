import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import {
  getStreakMultiplier, formatYearSpan, STREAK_BONUS_1, eraTolerance, type HintType,
} from '../utils/scoring';
import { formatYear, getCategoryLabel } from '../constants/game';
import { useT } from '../i18n/LanguageContext';
import { Text } from '../ui/Text';
import Fiche, { Stamp } from '../ui/Fiche';
import { TextLink } from '../ui/kit';

/** La date tamponnée par le joueur, et la bonne date. */
export function AnswerRow({ guess, truth }: { guess: number; truth: number }) {
  const { colors } = useTheme();
  const t = useT();
  return (
    <View style={styles.dates}>
      <Stamp label={t('game.yourAnswer')} value={formatYear(guess)} size={guess < 0 ? 20 : 28} animate />
      <View style={styles.truth}>
        <Text style={[styles.truthLbl, { color: colors.textDim }]}>{t('game.exactAnswer')}</Text>
        <Text style={[styles.truthYear, truth < 0 && styles.truthBc, { color: colors.success }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>
          {formatYear(truth)}
        </Text>
      </View>
    </View>
  );
}

/**
 * Résultat d'un placement, sur la fiche elle-même : la date tamponnée, la
 * bonne date, l'écart, les points, et ce qui les a fait varier.
 */
export default function ResultFiche({
  title, category, cote, score, ecart, label, streak, hintUsed, elapsedSec, speedBonus, perfectStreak = 0,
  trueYear, guessYear, margin, missed, lifeLost = false, livesLeft = null, timeLost = 0, nextMargin = null, expertBonus = false, hole, onShowDetails,
}: {
  title: string;
  category: string;
  cote?: string;
  score: number;
  ecart: number;
  /** Appréciation (« Excellent »…). */
  label: string;
  streak: number;
  hintUsed: HintType | null;
  elapsedSec: number;
  speedBonus: boolean;
  perfectStreak?: number;
  trueYear: number;
  guessYear: number;
  /** Marge d'erreur de cette fiche, en années ; `missed` : réponse au-delà, donc sans points. */
  margin: number;
  missed: boolean;
  lifeLost?: boolean;
  livesLeft?: number | null;
  /** Secondes retirées du chrono (Sprint). */
  timeLost?: number;
  /** Marge à partir de la fiche suivante, quand elle se resserre (Marathon, Expert). */
  nextMargin?: number | null;
  expertBonus?: boolean;
  hole?: string;
  onShowDetails: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const tolerance = eraTolerance(trueYear);

  // Seulement ce qui explique ce score-là.
  const notes = [
    lifeLost
      ? `${t('game.lifeLost', { n: margin })}${livesLeft !== null ? `, ${livesLeft > 0 ? t('game.livesLeft', { n: livesLeft }) : t('game.noLivesLeft')}` : ''}`
      : missed ? (timeLost > 0 ? t('game.timeLost', { n: margin, s: timeLost }) : t('game.missedHint', { n: margin })) : null,
    nextMargin !== null ? t('game.nextMargin', { n: nextMargin }) : null,
    tolerance > 1 && ecart > 0 && !missed ? t('game.eraTolerance', { n: tolerance.toLocaleString() }) : null,
    expertBonus && score > 0 ? t('game.expertBonus') : null,
    streak >= STREAK_BONUS_1 ? t('game.streakMultiplier', { n: streak, m: getStreakMultiplier(streak).toFixed(1) }) : null,
    perfectStreak >= 3 ? t('game.perfectCombo', { n: perfectStreak }) : null,
    speedBonus ? t(elapsedSec < 8 ? 'game.speedBonus20' : 'game.speedBonus10') : null,
    hintUsed && score > 0 ? t(hintUsed === 'century' ? 'game.hintCenturyPenalty' : 'game.hintDecadePenalty') : null,
  ].filter((n): n is string => !!n);

  return (
    <Fiche tab={getCategoryLabel(category)} cote={cote} hole={hole}>
      <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{title}</Text>
      <AnswerRow guess={guessYear} truth={trueYear} />
      <View style={[styles.verdict, { borderTopColor: colors.border }]}>
        <Text style={[styles.points, { color: score > 0 ? colors.success : colors.danger }]}>
          {score > 0 ? `+${score} ${t('common.points')}` : t('game.noPoints')}
        </Text>
        <Text style={[styles.gap, { color: colors.text }]}>
          {ecart === 0 ? t('game.exactYear') : `${t('game.gap', { value: formatYearSpan(ecart) })}. ${label}`}
        </Text>
        {notes.map((n) => <Text key={n} style={[styles.note, { color: colors.textDim }]}>{n}</Text>)}
      </View>
      <TextLink label={t('game.viewDetails')} onPress={onShowDetails} style={styles.link} />
    </Fiche>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 19, lineHeight: 23, fontWeight: '800' },
  dates: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, marginTop: 14, marginBottom: 12 },
  truth: { alignItems: 'flex-end', flexShrink: 1 },
  truthLbl: { fontSize: 14, fontWeight: '600' },
  truthYear: { fontSize: 44, lineHeight: 50, fontWeight: '900', letterSpacing: -1 },
  truthBc: { fontSize: 26, lineHeight: 34 },
  verdict: { borderTopWidth: 1, paddingTop: 10, gap: 2 },
  points: { fontSize: 20, fontWeight: '800' },
  gap: { fontSize: 15, fontWeight: '600' },
  note: { fontSize: 14, lineHeight: 19 },
  link: { marginTop: 8 },
});
