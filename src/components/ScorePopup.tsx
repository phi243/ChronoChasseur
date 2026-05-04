import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, TouchableOpacity, StyleSheet } from 'react-native';

interface Props {
  score: number;
  ecart: number;
  label: string;
  streak: number;
  hintUsed: boolean;
  isLast: boolean;
  onNext: () => void;
}

export default function ScorePopup({ score, ecart, label, streak, hintUsed, isLast, onNext }: Props) {
  const opacity = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(40)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 250, useNativeDriver: true }),
      Animated.spring(slide, { toValue: 0, friction: 7, useNativeDriver: true }),
    ]).start();
  }, []);

  let ecartColor = '#27500A';
  if (ecart > 10 && ecart <= 50) ecartColor = '#633806';
  else if (ecart > 50) ecartColor = '#712B13';

  const formatEcart = (e: number) =>
    e === 0 ? 'Date exacte !' : `Écart : ${e} an${e > 1 ? 's' : ''}`;

  return (
    <Animated.View style={[styles.overlay, { opacity }]}>
      <Animated.View style={[styles.card, { transform: [{ translateY: slide }] }]}>
        {/* Label qualitatif */}
        <Text style={styles.label}>{label}</Text>

        {/* Score */}
        <Text style={styles.score}>+{score} pts</Text>

        {/* Écart */}
        <Text style={[styles.ecart, { color: ecartColor }]}>{formatEcart(ecart)}</Text>

        {/* Détails bonus/malus */}
        <View style={styles.details}>
          {streak >= 5 && (
            <View style={styles.detailBadge}>
              <Text style={styles.detailBadgeTxt}>
                Streak {streak} — ×{streak >= 10 ? '2.0' : '1.5'}
              </Text>
            </View>
          )}
          {hintUsed && (
            <View style={[styles.detailBadge, styles.detailBadgeMalus]}>
              <Text style={[styles.detailBadgeTxt, { color: '#712B13' }]}>Indice utilisé −35%</Text>
            </View>
          )}
        </View>

        {/* Bouton suivant */}
        <TouchableOpacity style={styles.nextBtn} onPress={onNext}>
          <Text style={styles.nextBtnTxt}>{isLast ? 'Voir les résultats' : 'Événement suivant'}</Text>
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
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 28,
    width: '80%',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 12,
  },
  label: { fontSize: 14, color: '#aaa', fontWeight: '500', marginBottom: 8 },
  score: { fontSize: 44, fontWeight: '800', color: '#1D9E75', marginBottom: 6 },
  ecart: { fontSize: 16, fontWeight: '600', marginBottom: 14 },
  details: { gap: 6, marginBottom: 20, alignItems: 'center' },
  detailBadge: {
    backgroundColor: '#FAEEDA',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  detailBadgeMalus: { backgroundColor: '#FAECE7' },
  detailBadgeTxt: { fontSize: 12, color: '#633806', fontWeight: '500' },
  nextBtn: {
    backgroundColor: '#1D9E75',
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 32,
    width: '100%',
    alignItems: 'center',
  },
  nextBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
});