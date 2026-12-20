import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, TouchableOpacity, StyleSheet, ScrollView, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getStreakMultiplier, formatYearSpan, ERROR_ECART, STREAK_BONUS_1, eraTolerance, effectiveEcart, type HintType } from '../utils/scoring';
import { formatYear } from '../constants/game';
import { useT } from '../i18n/LanguageContext';
import { areAnimationsReduced } from '../services/settingsService';

import AppIcon, { IconBadge } from './AppIcon';
/**
 * Résultat d'un placement : points gagnés, écart, réponse du joueur et vraie
 * date, bonus / malus, et (Marathon / Expert) vies restantes.
 *
 * Affiché SOUS la frise (à la place de la carte), sans la recouvrir : le joueur
 * peut zoomer sur la frise pour comparer son placement et la bonne réponse.
 */
interface Props {
  score: number;
  ecart: number;
  label: string;
  streak: number;
  hintUsed: HintType | null;
  isLast: boolean;
  elapsedSec: number;
  speedBonus: boolean;
  perfectStreak?: number;
  trueYear: number;
  /** Année placée par le joueur. */
  guessYear?: number | null;
  lifeLost?: boolean;
  livesLeft?: number | null;
  expertBonus?: boolean;
  onNext: () => void;
  onShowDetails?: () => void;
}

export default function ScorePopup({
  score, ecart, label, streak, hintUsed, isLast,
  elapsedSec, speedBonus, perfectStreak = 0, trueYear, guessYear = null,
  lifeLost = false, livesLeft = null, expertBonus = false,
  onNext, onShowDetails,
}: Props) {
  const { colors } = useTheme();
  const t = useT();
  const animsReduced = areAnimationsReduced();
  // Écran court : textes un peu plus petits pour que tout tienne sans défiler.
  const { height: winH, fontScale } = useWindowDimensions();
  const compact = winH / Math.max(1, fontScale) < 700;

  const opacity = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(40)).current;
  const scoreScale = useRef(new Animated.Value(animsReduced ? 1 : 0)).current;

  useEffect(() => {
    if (animsReduced) {
      Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver: true }).start();
      slide.setValue(0);
      scoreScale.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(slide, { toValue: 0, friction: 7, useNativeDriver: true }),
    ]).start();

    Animated.sequence([
      Animated.delay(120),
      Animated.spring(scoreScale, { toValue: 1.18, friction: 4, useNativeDriver: true }),
      Animated.spring(scoreScale, { toValue: 1.0,  friction: 5, useNativeDriver: true }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Même lecture que les points : l'écart est rapporté à l'époque.
  const graded = effectiveEcart(ecart, trueYear);
  const missed = graded > ERROR_ECART;
  const ecartColor = missed ? colors.danger : graded > 10 ? colors.warn : colors.success;

  const isPerfect = ecart === 0;

  const speedTxt = speedBonus
    ? (elapsedSec < 8 ? t('game.speedBonus20') : t('game.speedBonus10'))
    : null;

  const hintTxt = hintUsed === 'century'
    ? t('game.hintCenturyPenalty')
    : hintUsed === 'decade'
      ? t('game.hintDecadePenalty')
      : null;

  const streakTxt = streak >= STREAK_BONUS_1
    ? t('game.streakMultiplier', { n: streak, m: getStreakMultiplier(streak).toFixed(1) })
    : null;

  const perfectComboTxt = perfectStreak >= 3
    ? t('game.perfectCombo', { n: perfectStreak })
    : null;

  const ctaLabel = isLast ? t('game.seeResults') : t('game.nextCard');

  return (
    <Animated.View style={[styles.wrap, { opacity }]}>
      <Animated.View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, transform: [{ translateY: slide }] }]}>
        <ScrollView
          style={styles.cardScroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.label, { color: colors.textDim }]}>{label}</Text>

          {isPerfect && (
            <View style={styles.perfectBadge}>
              <View style={styles.pillRow}>
                <AppIcon name="sparkles" size={14} color="#0E9F6E" />
                <Text style={styles.perfectBadgeTxt}>{t('end.titlePerfect')}</Text>
              </View>
            </View>
          )}

          <Animated.Text style={[styles.score, compact && styles.scoreCompact, { color: score > 0 ? colors.primary : colors.textDim, transform: [{ scale: scoreScale }] }]}>
            {score > 0 ? `+${score} ${t('common.points')}` : t('game.noPoints')}
          </Animated.Text>

          <Text style={[styles.ecart, { color: ecartColor }]}>
            {isPerfect ? t('game.exactYear') : t('game.gap', { value: formatYearSpan(ecart) })}
          </Text>

          <View style={styles.yearsRow}>
            {guessYear !== null && (
              <View style={[styles.dateExactBox, { backgroundColor: colors.background, borderColor: '#F2994A' }]}>
                <Text style={[styles.dateExactLabel, { color: colors.textDim }]}>{t('game.yourAnswer').toUpperCase()}</Text>
                <Text style={[styles.dateExactValue, { color: colors.warn }]}>{formatYear(guessYear)}</Text>
              </View>
            )}
            <View style={[styles.dateExactBox, { backgroundColor: colors.background, borderColor: '#4CAF50' }]}>
              <Text style={[styles.dateExactLabel, { color: colors.textDim }]}>{t('game.exactAnswer').toUpperCase()}</Text>
              <Text style={[styles.dateExactValue, { color: colors.success }]}>{formatYear(trueYear)}</Text>
            </View>
          </View>
          {!compact && <Text style={[styles.compareHint, { color: colors.textDim }]}>{t('game.compareHint')}</Text>}
          {missed && !lifeLost && (
            <Text style={[styles.compareHint, { color: colors.textDim }]}>
              {t('game.missedHint', { n: Math.round(ERROR_ECART * eraTolerance(trueYear)) })}
            </Text>
          )}
          {eraTolerance(trueYear) > 1 && ecart > 0 && !missed && (
            <Text style={[styles.compareHint, { color: colors.textDim }]}>
              {t('game.eraTolerance', { n: eraTolerance(trueYear).toLocaleString() })}
            </Text>
          )}

          <View style={styles.details}>
            {lifeLost && (
              <View style={[styles.detailBadge, styles.detailBadgeMalus, styles.pillRow]}>
                <AppIcon name="heart-dislike" size={14} color="#712B13" />
                <Text style={[styles.detailBadgeTxt, { color: '#712B13', flexShrink: 1 }]}>
                  {t('game.lifeLost', { n: Math.round(ERROR_ECART * eraTolerance(trueYear)) })}
                  {livesLeft !== null ? ` · ${livesLeft > 0 ? t('game.livesLeft', { n: livesLeft }) : t('game.noLivesLeft')}` : ''}
                </Text>
              </View>
            )}
            {expertBonus && (
              <View style={[styles.detailBadge, styles.detailBadgeBonus, styles.pillRow]}>
                <AppIcon name="school" size={14} color="#1F6F4A" />
                <Text style={[styles.detailBadgeTxt, { color: '#1F6F4A' }]}>{t('game.expertBonus')}</Text>
              </View>
            )}
            {perfectComboTxt && (
              <View style={[styles.detailBadge, styles.detailBadgePerfect, styles.pillRow]}>
                <AppIcon name="locate" size={14} color="#1F6F4A" />
                <Text style={[styles.detailBadgeTxt, { color: '#1F6F4A' }]}>{perfectComboTxt}</Text>
              </View>
            )}
            {streakTxt && (
              <View style={[styles.detailBadge, styles.pillRow]}>
                <AppIcon name="flame" size={14} color="#633806" />
                <Text style={styles.detailBadgeTxt}>{streakTxt}</Text>
              </View>
            )}
            {speedTxt && (
              <View style={[styles.detailBadge, styles.detailBadgeBonus, styles.pillRow]}>
                <AppIcon name="flash" size={14} color="#1F6F4A" />
                <Text style={[styles.detailBadgeTxt, { color: '#1F6F4A' }]}>{speedTxt}</Text>
              </View>
            )}
            {hintTxt && (
              <View style={[styles.detailBadge, styles.detailBadgeMalus, styles.pillRow]}>
                <AppIcon name="bulb" size={14} color="#712B13" />
                <Text style={[styles.detailBadgeTxt, { color: '#712B13' }]}>{hintTxt}</Text>
              </View>
            )}
          </View>
        </ScrollView>

        <View style={styles.actionBlock}>
          {onShowDetails && (
            <TouchableOpacity
              style={[styles.detailsBtn, { borderColor: colors.border, backgroundColor: colors.background }]}
              onPress={onShowDetails}
              activeOpacity={0.7}
              accessibilityRole="button"
            >
              <View style={styles.pillRow}>
                <AppIcon name="book-outline" size={16} color={colors.primary} />
                <Text style={[styles.detailsBtnTxt, styles.shrink, { color: colors.primary }]}>{t('game.viewDetails')}</Text>
              </View>
            </TouchableOpacity>
          )}

          <TouchableOpacity style={[styles.nextBtn, { backgroundColor: colors.primaryFill }]} onPress={onNext} activeOpacity={0.85} accessibilityRole="button">
            <Text style={styles.nextBtnTxt}>{ctaLabel}</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Hauteur ajustée au contenu ; sur petit écran, la zone de détails défile.
  wrap: { width: '100%', maxWidth: 620, alignSelf: 'center', flexShrink: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  card: {
    flexShrink: 1, borderRadius: 20, borderWidth: 1, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16,
    alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12, shadowRadius: 10, elevation: 6,
  },
  cardScroll: { width: '100%', flexGrow: 0, flexShrink: 1 },
  scrollContent: { alignItems: 'center', paddingBottom: 8 },
  yearsRow: { flexDirection: 'row', gap: 10, justifyContent: 'center', marginBottom: 4 },
  compareHint: { fontSize: 11, textAlign: 'center', marginBottom: 10 },
  label: { fontSize: 14, fontWeight: '500', marginBottom: 4, textAlign: 'center' },
  perfectBadge: {
    backgroundColor: '#E5F4EC',
    paddingHorizontal: 12, paddingVertical: 5,
    borderRadius: 999, marginBottom: 10,
  },
  perfectBadgeTxt: { color: '#0E9F6E', fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  score: { fontSize: 34, fontWeight: '800', marginBottom: 2, textAlign: 'center' },
  scoreCompact: { fontSize: 26 },
  ecart: { fontSize: 15, fontWeight: '600', marginBottom: 10, textAlign: 'center' },

  dateExactBox: { flex: 1, maxWidth: 170, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', marginBottom: 6 },
  dateExactLabel: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  dateExactValue: { fontSize: 18, fontWeight: '800', marginTop: 2 },

  pillRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  details: { gap: 6, marginBottom: 4, alignItems: 'center', width: '100%' },
  detailBadge: { backgroundColor: '#FAEEDA', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4 },
  detailBadgeBonus:   { backgroundColor: '#E5F4EC' },
  detailBadgePerfect: { backgroundColor: '#D8F0E2', borderWidth: 1, borderColor: '#0E9F6E' },
  detailBadgeMalus:   { backgroundColor: '#FAECE7' },
  detailBadgeTxt: { fontSize: 12, color: '#633806', fontWeight: '500', textAlign: 'center' },

  shrink: { flexShrink: 1, textAlign: 'center' },
  actionBlock: { width: '100%', marginTop: 8, flexDirection: 'row', gap: 10 },
  detailsBtn: {
    flex: 1, borderRadius: 12, borderWidth: 1, paddingVertical: 13, paddingHorizontal: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  detailsBtnTxt: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  nextBtn: { flex: 1.4, borderRadius: 12, paddingVertical: 13, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  nextBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
