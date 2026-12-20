/**
 * Briques de l'interface : boutons, sélecteurs, puces, jauges, titres, lignes.
 * Angles francs, aplats, pas d'ombre : la couleur vient des affiches d'époque.
 */
import React from 'react';
import {
  View, TouchableOpacity, StyleSheet, ActivityIndicator, Image,
  type StyleProp, type ViewStyle, type AccessibilityState,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Text } from './Text';
import Glyph, { type GlyphName } from './Glyph';
import { INK, eraLook, type EraKey } from '../constants/eras';

export const RADIUS = 4;

type ButtonKind = 'main' | 'soft' | 'paper' | 'stamp' | 'danger' | 'ink' | 'white';

/**
 * Bouton. `ink` et `white` gardent leurs couleurs dans les deux thèmes : ils se
 * posent sur une affiche d'époque.
 */
export function Button({
  label, onPress, kind = 'main', icon, big = false, disabled = false, busy = false, style, hint, accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: GlyphName;
  big?: boolean;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  hint?: string;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  // Désactivé : couleurs neutres mais toujours lisibles (pas de transparence).
  const [bg, fg] = disabled ? [colors.border, colors.textDim] : {
    main: [colors.primaryFill, colors.onPrimary],
    soft: [colors.surface, colors.text],
    paper: [colors.card, colors.text],
    stamp: [colors.stamp, colors.onStamp],
    danger: ['#B92C1C', '#FFFFFF'],
    ink: [INK, '#FFFFFF'],
    white: ['#FFFFFF', INK],
  }[kind];
  return (
    <TouchableOpacity
      style={[styles.btn, big && styles.btnBig, { backgroundColor: bg }, style]}
      onPress={onPress}
      disabled={disabled || busy}
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={hint}
    >
      {busy ? <ActivityIndicator color={fg} /> : (
        <>
          {icon && <Glyph name={icon} size={big ? 21 : 18} color={fg} />}
          <Text style={[styles.btnTxt, big && styles.btnTxtBig, { color: fg }]} maxFontSizeMultiplier={1.2}>{label}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

/** Lien souligné. */
export function TextLink({ label, onPress, color, style }: {
  label: string; onPress: () => void; color?: string; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} style={[styles.link, style]} hitSlop={10} activeOpacity={0.6} accessibilityRole="link">
      <Text style={[styles.linkTxt, { color: color ?? colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Choix exclusif parmi deux à quatre valeurs. */
export function Segmented<T extends string>({ options, value, onChange, style }: {
  options: { key: T; label: string }[]; value: T; onChange: (v: T) => void; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.seg, { borderColor: colors.text }, style]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <TouchableOpacity
            key={o.key}
            style={[styles.segItem, on && { backgroundColor: colors.text }]}
            onPress={() => onChange(o.key)}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.segTxt, { color: on ? colors.background : colors.text }]} maxFontSizeMultiplier={1.25}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Puce de filtre. */
export function Chip({ label, on = false, onPress, style, accessibilityState }: {
  label: string; on?: boolean; onPress: () => void; style?: StyleProp<ViewStyle>; accessibilityState?: AccessibilityState;
}) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      style={[styles.chip, { borderColor: on ? colors.text : colors.border, backgroundColor: on ? colors.text : colors.background }, style]}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected: on, ...accessibilityState }}
    >
      <Text style={[styles.chipTxt, { color: on ? colors.background : colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Titre de partie d'une page, avec une précision facultative à droite. */
export function Heading({ children, right, style }: {
  children: string; right?: string | null; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.heading, style]}>
      <Text style={[styles.headingTxt, { color: colors.text }]} accessibilityRole="header">{children}</Text>
      {right ? <Text style={[styles.headingRight, { color: colors.textDim }]}>{right}</Text> : null}
    </View>
  );
}

/** Jauge de progression (0 à 1). */
export function Gauge({ value, color, track, height = 9, style }: {
  value: number; color?: string; track?: string; height?: number; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      style={[{ height, backgroundColor: track ?? colors.border, overflow: 'hidden', borderRadius: 1 }, style]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
    >
      <View style={{ height: '100%', width: `${pct}%`, backgroundColor: color ?? colors.text }} />
    </View>
  );
}

/** Ligne de menu : pictogramme, titre, information utile, flèche. */
export function MenuRow({ icon, title, info, onPress, badge, last = false }: {
  icon: GlyphName; title: string; info?: string | null; onPress: () => void; badge?: string; last?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      style={[styles.row, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : 1 }]}
      onPress={onPress}
      activeOpacity={0.65}
      accessibilityRole="button"
    >
      <View style={[styles.rowIcon, { backgroundColor: colors.surface }]}><Glyph name={icon} size={22} color={colors.text} /></View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
        {info ? <Text style={[styles.rowInfo, { color: colors.textDim }]}>{info}</Text> : null}
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: colors.danger }]}>
          <Text style={[styles.badgeTxt, { color: colors.background }]}>{badge}</Text>
        </View>
      ) : null}
      <Glyph name="right" size={16} color={colors.textDim} />
    </TouchableOpacity>
  );
}

/** Vies restantes. */
export function Lives({ left, total, color = INK, label }: { left: number; total: number; color?: string; label: string }) {
  return (
    <View style={styles.lives} accessible accessibilityLabel={label}>
      {Array.from({ length: total }, (_, i) => (
        <Glyph key={i} name="heart" size={19} color={i < left ? '#7D1410' : `${color}33`} />
      ))}
    </View>
  );
}

/** Étoiles gagnées. */
export function Stars({ n, total = 3, size = 18, color = '#B07C10', empty, label }: {
  n: number; total?: number; size?: number; color?: string; empty?: string; label?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.lives} accessible={!!label} accessibilityLabel={label}>
      {Array.from({ length: total }, (_, i) => (
        <Glyph key={i} name="star" size={size} color={i < n ? color : empty ?? colors.border} />
      ))}
    </View>
  );
}

/** Sceau de cire d'une époque (empreinte vide tant qu'il n'est pas gagné). */
export function Seal({ era, won, size = 48, tint = INK }: { era: EraKey; won: boolean; size?: number; tint?: string }) {
  const look = eraLook(era);
  return (
    <Image
      source={won ? look.seal : look.sealEmpty}
      style={[{ width: size, height: size }, !won && { tintColor: tint }]}
      accessibilityElementsHidden
      importantForAccessibility="no"
      fadeDuration={0}
    />
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: 48, borderRadius: RADIUS, paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  btnBig: { minHeight: 56 },
  btnTxt: { fontSize: 16, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  btnTxtBig: { fontSize: 18 },
  link: { alignSelf: 'flex-start', paddingVertical: 4 },
  linkTxt: { fontSize: 15, fontWeight: '700', textDecorationLine: 'underline' },
  seg: { flexDirection: 'row', borderWidth: 2, borderRadius: RADIUS, overflow: 'hidden' },
  segItem: { flex: 1, minHeight: 42, paddingHorizontal: 6, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  segTxt: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
  chip: { borderWidth: 2, borderRadius: RADIUS, paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' },
  chipTxt: { fontSize: 14, fontWeight: '600' },
  heading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  headingTxt: { fontSize: 19, fontWeight: '800', flexShrink: 1 },
  headingRight: { fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 12, minHeight: 68 },
  rowIcon: { width: 44, height: 44, borderRadius: RADIUS, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 16, fontWeight: '700' },
  rowInfo: { fontSize: 13.5, lineHeight: 18, marginTop: 1 },
  badge: { borderRadius: RADIUS, paddingHorizontal: 8, paddingVertical: 4 },
  badgeTxt: { fontSize: 13, fontWeight: '700' },
  lives: { flexDirection: 'row', gap: 4, alignItems: 'center' },
});
