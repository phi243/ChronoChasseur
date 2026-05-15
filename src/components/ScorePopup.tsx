import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import type { HintType } from '../utils/scoring';
import { useT } from '../i18n/LanguageContext';
import { areAnimationsReduced } from '../services/settingsService';

/**
 * ScorePopup (L9 Pack A) — refonte avec :
 *   - i18n (toutes les chaînes via useT())
 *   - animation de scale "bouncy" sur le score (+xx pts) à l'apparition
 *   - badge "PARFAIT !" mis en avant à 0 an d'écart
 *   - badge "Combo parfait ×N" à partir de 3 placements à ≤ 5 ans
 *
 * Respecte le réglage "Animations réduites" (apparition simple sans bounce).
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
  onNext: () => void;
  onShowDetails?: () => void;
}

export default function ScorePopup({
  score, ecart, label, streak, hintUsed, isLast,
  elapsedSec, speedBonus, perfectStreak = 0, onNext, onShowDetails,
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

    // Score pop : 0 → 1.18 → 1 (effet "stamp")
    Animated.sequence([
      Animated.delay(120),
      Animated.spring(scoreScale, { toValue: 1.18, friction: 4, useNativeDriver: true }),
      Animated.spring(scoreScale, { toValue: 1.0,  friction: 5, useNativeDriver: true }),
    ]).start();
  }, []);

  let ecartColor = '#27500A';
  if (ecart > 10 && ecart <= 50) ecartColor = '#633806';
  else if (ecart > 50) ecartColor = '#712B13';

  const isPerfect = ecart === 0;

  const formatEcart = (e: number) => {
    if (e === 0) return t('end.titlePerfect');
    return e > 1
      ? `${t('end.eventsPlayed')}: ${e} ${t('common.yearShortPlural')}`
      : `${t('end.eventsPlayed')}: ${e} ${t('common.yearShort')}`;
  };

  const speedTxt = speedBonus
    ? (elapsedSec < 8 ? t('game.speedBonus20') : t('game.speedBonus10'))
    : null;

  const hintTxt = hintUsed === 'century'
    ? t('game.hintCenturyPenalty')
    : hintUsed === 'decade'
      ? t('game.hintDecadePenalty')
      : null;

  const streakTxt = streak >= 5
    ? t('game.streakMultiplier', { n: streak, m: streak >= 10 ? '2.0' : '1.5' })
    : null;

  const perfectComboTxt = perfectStreak >= 3
    ? t('game.perfectCombo', { n: perfectStreak })
    : null;

  const ctaLabel = isLast ? t('end.title') : t('game.nextCard');

  return (
    <Animated.View style={[styles.overlay, { opacity }]}>
      <Animated.View style={[styles.card, { backgroundColor: colors.surface, transform: [{ translateY: slide }] }]}>
        <Text style={[styles.label, { color: colors.textDim }]}>{label}</Text>

        {isPerfect && (
          <View style={styles.perfectBadge}>
            <Text style={styles.perfectBadgeTxt}>✨ {t('end.titlePerfect')}</Text>
          </View>
        )}

        <Animated.Text style={[styles.score, { transform: [{ scale: scoreScale }] }]}>
          +{score} {t('common.points')}
        </Animated.Text>
        <Text style={[styles.ecart, { color: ecartColor }]}>{formatEcart(ecart)}</Text>

        <View style={styles.details}>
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
    borderRadius: 20, padding: 28, width: '85%', alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2, shadowRadius: 16, elevation: 12,
  },
  label: { fontSize: 14, fontWeight: '500', marginBottom: 8 },
  perfectBadge: {
    backgroundColor: '#E5F4EC',
    paddingHorizontal: 12, paddingVertical: 5,
    borderRadius: 999, marginBottom: 10,
  },
  perfectBadgeTxt: { color: '#0E9F6E', fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  score: { fontSize: 44, fontWeight: '800', color: '#1D9E75', marginBottom: 6 },
  ecart: { fontSize: 16, fontWeight: '600', marginBottom: 14 },
  details: { gap: 6, marginBottom: 14, alignItems: 'center' },
  detailBadge: { backgroundColor: '#FAEEDA', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4 },
  detailBadgeBonus:   { backgroundColor: '#E5F4EC' },
  detailBadgePerfect: { backgroundColor: '#D8F0E2', borderWidth: 1, borderColor: '#0E9F6E' },
  detailBadgeMalus:   { backgroundColor: '#FAECE7' },
  detailBadgeTxt: { fontSize: 12, color: '#633806', fontWeight: '500' },
  detailsBtn: {
    width: '100%', borderRadius: 10, borderWidth: 1, paddingVertical: 11,
    alignItems: 'center', marginBottom: 10,
  },
  detailsBtnTxt: { fontSize: 13, fontWeight: '600' },
  nextBtn: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 32, width: '100%', alignItems: 'center' },
  nextBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
