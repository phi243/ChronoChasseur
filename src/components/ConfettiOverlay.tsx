import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Dimensions } from 'react-native';
import ConfettiCannon from 'react-native-confetti-cannon';
import { areAnimationsReduced } from '../services/settingsService';

/**
 * ConfettiOverlay (L9 Pack A)
 *
 * Overlay plein écran qui déclenche un canon de confettis quand `trigger`
 * passe à true. Respecte le réglage "Animations réduites" : si l'utilisateur
 * a activé ce mode dans les Réglages, on n'affiche rien (pas d'animation).
 *
 * Usage typique : à monter dans le rendu de GameScreen et déclencher quand
 *   ecart === 0 (placement parfait) ou perfectStreak >= 3.
 */
interface Props {
  trigger: boolean;
  /**
   * Intensité : nombre de particules. `medium` (60) par défaut,
   * `high` (140) pour les sans-faute, `low` (30) pour les streaks.
   */
  intensity?: 'low' | 'medium' | 'high';
}

const COUNTS: Record<NonNullable<Props['intensity']>, number> = {
  low: 30,
  medium: 60,
  high: 140,
};

const COLORS = [
  '#F0B13A', '#74B58A', '#EE7A57', '#8ACCDF',
  '#B3A6D1', '#6B93F2', '#F598BA', '#5B2BB0',
];

export default function ConfettiOverlay({ trigger, intensity = 'medium' }: Props) {
  const cannonRef = useRef<ConfettiCannon | null>(null);
  const lastTriggerRef = useRef<boolean>(false);
  const { width, height } = Dimensions.get('window');

  useEffect(() => {
    if (trigger && !lastTriggerRef.current) {
      // Front edge : on appelle start() sur le canon pour relancer l'anim.
      cannonRef.current?.start();
    }
    lastTriggerRef.current = trigger;
  }, [trigger]);

  // Accessibilité : pas d'animations si l'utilisateur a coché « Animations réduites »
  if (areAnimationsReduced()) return null;
  if (!trigger) return null;

  return (
    <View style={styles.overlay} pointerEvents="none">
      <ConfettiCannon
        ref={(r) => { cannonRef.current = r; }}
        count={COUNTS[intensity]}
        origin={{ x: width / 2, y: -10 }}
        fadeOut
        explosionSpeed={350}
        fallSpeed={2800}
        colors={COLORS}
        autoStart={true}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
    elevation: 100,
  },
});
