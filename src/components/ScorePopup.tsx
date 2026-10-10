import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getStreakMultiplier, formatYearSpan, ERROR_ECART, STREAK_BONUS_1, type HintType } from '../utils/scoring';
import { formatYear } from '../constants/game';
import { useT } from '../i18n/LanguageContext';
import { areAnimationsReduced } from '../services/settingsService';

/**
 * Résultat d'un placement : points gagnés, écart, vraie date, bonus / malus,
 * et (Marathon / Expert) vies restantes.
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
  lifeLost?: boolean;
  livesLeft?: number | null;
  expertBonus?: boolean;
  onNext: () => void;
  onShowDetails?: () => void;
}

export default function ScorePopup({
  score, ecart, label, streak, hintUsed, isLast,
  elapsedSec, speedBonus, perfectStreak = 0, trueYear,
  lifeLost = false, livesLeft = null, expertBonus = false,
  onNext, onShowDetails,
}: Props) {
  const { colors } = useTheme();
  const t = useT();
  const animsReduced = areAnimationsReduced();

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

  let ecartColor = '#27500A';
  if (ecart > 10 && ecart <= 50) ecartColor = '#9A5A10';
  else if (ecart > 50) ecartColor = '#B03A1A';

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
    <Animated.View style={[styles.overlay, { opacity }]}>
      <Animated.View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, transform: [{ translateY: slide }] }]}>
        <ScrollView
          style={styles.cardScroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.label, { color: colors.textDim }]}>{label}</Text>

          {isPerfect && (
            <View style={styles.perfectBadge}>
              <Text style={styles.perfectBadgeTxt}>✨ {t('end.titlePerfect')}</Text>
            </View>
          )}

          <Animated.Text style={[styles.score, { color: colors.primary, transform: [{ scale: scoreScale }] }]}>
            +{score} {t('common.points')}
          </Animated.Text>

          <Text style={[styles.ecart, { color: ecartColor }]}>
            {isPerfect ? t('game.exactYear') : t('game.gap', { value: formatYearSpan(ecart) })}
          </Text>

          <View style={[styles.dateExactBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Text style={[styles.dateExactLabel, { color: colors.textDim }]}>{t('game.exactAnswer').toUpperCase()}</Text>
            <Text style={[styles.dateExactValue, { color: colors.primary }]}>{formatYear(trueYear)}</Text>
          </View>

          <View style={styles.details}>
            {lifeLost && (
              <View style={[styles.detailBadge, styles.detailBadgeMalus]}>
                <Text style={[styles.detailBadgeTxt, { color: '#712B13' }]}>
                  💔 {t('game.lifeLost', { n: ERROR_ECART })}
                  {livesLeft !== null ? ` · ${t('game.livesLeft', { n: livesLeft })}` : ''}
                </Text>
              </View>
            )}
            {expertBonus && (
              <View style={[styles.detailBadge, styles.detailBadgeBonus]}>
                <Text style={[styles.detailBadgeTxt, { color: '#1F6F4A' }]}>🎓 {t('game.expertBonus')}</Text>
              </View>
            )}
            {perfectComboTxt && (
              <View style={[styles.detailBadge, styles.detailBadgePerfect]}>
                <Text style={[styles.detailBadgeTxt, { color: '#1F6F4A' }]}>🎯 {perfectComboTxt}</Text>
              </View>
            )}
            {streakTxt && (
              <View style={styles.detailBadge}>
                <Text style={styles.detailBadgeTxt}>🔥 {streakTxt}</Text>
              </View>
            )}
            {speedTxt && (
              <View style={[styles.detailBadge, styles.detailBadgeBonus]}>
                <Text style={[styles.detailBadgeTxt, { color: '#1F6F4A' }]}>⚡ {speedTxt}</Text>
              </View>
            )}
            {hintTxt && (
              <View style={[styles.detailBadge, styles.detailBadgeMalus]}>
                <Text style={[styles.detailBadgeTxt, { color: '#712B13' }]}>💡 {hintTxt}</Text>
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
            >
              <Text style={[styles.detailsBtnTxt, { color: colors.primary }]}>📖 {t('game.viewDetails')}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity style={[styles.nextBtn, { backgroundColor: colors.primary }]} onPress={onNext} activeOpacity={0.85}>
            <Text style={styles.nextBtnTxt}>{ctaLabel}</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 30,
  },
  card: {
    borderRadius: 20, borderWidth: 1, padding: 20, width: '85%', maxHeight: '82%', alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2, shadowRadius: 16, elevation: 12,
  },
  cardScroll: { width: '100%', maxHeight: '72%' },
  scrollContent: { alignItems: 'center', paddingBottom: 12 },
  label: { fontSize: 14, fontWeight: '500', marginBottom: 8, textAlign: 'center' },
  perfectBadge: {
    backgroundColor: '#E5F4EC',
    paddingHorizontal: 12, paddingVertical: 5,
    borderRadius: 999, marginBottom: 10,
  },
  perfectBadgeTxt: { color: '#0E9F6E', fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  score: { fontSize: 40, fontWeight: '800', marginBottom: 4, textAlign: 'center' },
  ecart: { fontSize: 15, fontWeight: '600', marginBottom: 12, textAlign: 'center' },

  dateExactBox: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, alignItems: 'center', marginBottom: 14, minWidth: 160 },
  dateExactLabel: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  dateExactValue: { fontSize: 18, fontWeight: '800', marginTop: 2 },

  details: { gap: 6, marginBottom: 4, alignItems: 'center', width: '100%' },
  detailBadge: { backgroundColor: '#FAEEDA', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4 },
  detailBadgeBonus:   { backgroundColor: '#E5F4EC' },
  detailBadgePerfect: { backgroundColor: '#D8F0E2', borderWidth: 1, borderColor: '#0E9F6E' },
  detailBadgeMalus:   { backgroundColor: '#FAECE7' },
  detailBadgeTxt: { fontSize: 12, color: '#633806', fontWeight: '500', textAlign: 'center' },

  actionBlock: { width: '100%', marginTop: 10 },
  detailsBtn: {
    width: '100%', borderRadius: 10, borderWidth: 1, paddingVertical: 11,
    alignItems: 'center', marginBottom: 8,
  },
  detailsBtnTxt: { fontSize: 13, fontWeight: '600' },
  nextBtn: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 32, width: '100%', alignItems: 'center' },
  nextBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
