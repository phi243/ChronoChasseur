import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Path, G } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';

/**
 * ParchmentBackground (L12 — Visual F : texture parchemin + ornements coins)
 *
 * Composant absolu, plein écran, `pointerEvents="none"` — il se place AU-DESSUS
 * du contenu (z-index naturel) pour dessiner les 4 ornements de coin, sans
 * jamais bloquer les interactions tactiles.
 *
 * Architecture :
 *   - Rendu unique au niveau App.tsx (au-dessus du NavigationContainer), donc
 *     il "habille" automatiquement tous les écrans sans qu'on ait à modifier
 *     chaque écran.
 *   - La couleur du parchemin (beige clair en mode light, brun-noir en mode dark)
 *     est appliquée au niveau du ThemeContext via `colors.background`.
 *   - Ici on dessine uniquement les 4 fleurons de coin, dans la couleur
 *     `colors.ornament` (or doré en dark, sépia chaud en light).
 *   - Désactivable via Réglages → "Décor parchemin" (par défaut activé).
 *
 * L13 hotfix — on lit `parchmentEnabled` depuis `useTheme()` (state React)
 * au lieu de `isParchmentEnabled()` (cache synchrone). Sinon le toggle
 * dans Réglages ne déclenchait pas de re-render et le décor restait
 * affiché jusqu'au prochain redémarrage de l'app.
 *
 * Les ornements sont des fleurons stylisés (art nouveau / inspirations
 * manuscrits médiévaux), dessinés en SVG vectoriel — pas de PNG à embarquer.
 * Chaque coin partage le même path source, simplement transformé (rotate +
 * translate) pour s'orienter vers l'intérieur de l'écran.
 */
export default function ParchmentBackground() {
  const { colors, parchmentEnabled } = useTheme();

  // Si l'utilisateur a désactivé le décor dans Réglages, on rend rien.
  if (!parchmentEnabled) return null;

  const ornamentColor = colors.ornament ?? colors.primary;
  const ornamentOpacity = colors.ornamentOpacity ?? 0.18;

  return (
    <View style={styles.root} pointerEvents="none">
      {/* Top-left */}
      <View style={[styles.corner, styles.tl]}>
        <CornerFleuron color={ornamentColor} opacity={ornamentOpacity} />
      </View>

      {/* Top-right (mirror horizontal) */}
      <View style={[styles.corner, styles.tr]}>
        <CornerFleuron color={ornamentColor} opacity={ornamentOpacity} flipX />
      </View>

      {/* Bottom-left (mirror vertical) */}
      <View style={[styles.corner, styles.bl]}>
        <CornerFleuron color={ornamentColor} opacity={ornamentOpacity} flipY />
      </View>

      {/* Bottom-right (mirror both) */}
      <View style={[styles.corner, styles.br]}>
        <CornerFleuron color={ornamentColor} opacity={ornamentOpacity} flipX flipY />
      </View>
    </View>
  );
}

/**
 * Fleuron d'angle — dessiné dans un viewBox 100×100 qui pointe vers
 * l'intérieur. Pour les autres coins, on applique scaleX/scaleY via transform.
 *
 * Le motif :
 *   - Un arc principal qui longe le coin (border ornement)
 *   - Une volute centrale en spirale (fleuron)
 *   - 3 petits pétales / gouttes
 * Tracé à la main pour rester léger (< 400 chars de path data).
 */
function CornerFleuron({
  color,
  opacity,
  flipX = false,
  flipY = false,
}: {
  color: string;
  opacity: number;
  flipX?: boolean;
  flipY?: boolean;
}) {
  const sx = flipX ? -1 : 1;
  const sy = flipY ? -1 : 1;
  const tx = flipX ? 100 : 0;
  const ty = flipY ? 100 : 0;
  const transform = `translate(${tx} ${ty}) scale(${sx} ${sy})`;

  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100">
      <G transform={transform} fill="none" stroke={color} strokeWidth={1.4} opacity={opacity} strokeLinecap="round" strokeLinejoin="round">
        {/* Bordure d'angle (L extérieur, légèrement adouci) */}
        <Path d="M 6 60 L 6 14 Q 6 6 14 6 L 60 6" />

        {/* Volute principale (spirale en S inversé) */}
        <Path d="M 14 18 Q 28 14 38 24 Q 48 34 38 44 Q 28 54 14 50" />
        <Path d="M 30 30 Q 30 36 24 38 Q 18 40 18 34" />

        {/* Petite goutte / fleur centrale */}
        <Path d="M 50 14 Q 56 18 60 24 Q 62 30 58 30 Q 54 30 52 24 Q 50 18 50 14 Z" fill={color} fillOpacity={0.5} />

        {/* 3 petits points décoratifs */}
        <Path d="M 70 10 L 72 10" strokeWidth={2.4} />
        <Path d="M 80 8 L 82 8" strokeWidth={2.4} />
        <Path d="M 10 72 L 10 74" strokeWidth={2.4} />
      </G>
    </Svg>
  );
}

const ORN_SIZE = 80;

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
  },
  corner: {
    position: 'absolute',
    width: ORN_SIZE,
    height: ORN_SIZE,
  },
  tl: { top: 0,    left: 0 },
  tr: { top: 0,    right: 0 },
  bl: { bottom: 0, left: 0 },
  br: { bottom: 0, right: 0 },
});
