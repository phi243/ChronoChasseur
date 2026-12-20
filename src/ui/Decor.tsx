import React, { useState } from 'react';
import { View, Image, StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { eraLook, type EraKey } from '../constants/eras';

/** Proportions du dessin d'une époque (600 × 240). */
const RATIO = 2.5;

/**
 * Paysage d'une époque, posé au bas de son cadre. Le ciel est un aplat : les
 * textes se placent AU-DESSUS du paysage, jamais dessus, pour rester lisibles.
 *
 * Quand le cadre est plus large que le dessin, il est prolongé de chaque côté
 * par son reflet : les collines et le sol se raccordent exactement.
 */
export default function Decor({ era, height, mini = false, style }: {
  era: EraKey;
  /** Hauteur du dessin. */
  height: number;
  mini?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const look = eraLook(era);
  const screen = useWindowDimensions().width;
  const [frame, setFrame] = useState(screen);
  const width = height * RATIO;
  const source = mini ? look.mini : look.scene;
  const at = (k: number): StyleProp<any> => ({
    position: 'absolute', bottom: 0, left: '50%', marginLeft: -width / 2 + k * width, width, height, transform: [{ scaleX: k === 0 ? 1 : -1 }],
  });
  return (
    <View
      style={[styles.frame, { backgroundColor: look.sky }, style]}
      onLayout={(e) => setFrame(e.nativeEvent.layout.width)}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {frame > width * 3 && <View style={[styles.ground, { height: height * 0.1, backgroundColor: look.ground }]} />}
      {frame > width + 1 && [-1, 1].map((k) => <Image key={k} source={source} style={at(k)} resizeMode="stretch" fadeDuration={0} />)}
      <Image source={source} style={at(0)} resizeMode="stretch" fadeDuration={0} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  ground: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
