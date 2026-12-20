import React, { useEffect, useRef } from 'react';
import { View, Animated, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { areAnimationsReduced } from '../services/settingsService';
import { Text } from './Text';

/**
 * Fiche d'archives : la feuille de papier sur laquelle se présente un
 * événement, avec son onglet (le thème) et sa cote en machine à écrire.
 */
export default function Fiche({ tab, cote, children, hole, style, bodyStyle }: {
  /** Thème, sur l'onglet. Absent : fiche sans onglet. */
  tab?: string | null;
  /** Cote à droite (« 3 / 7 », « Sprint, 90 s »…). */
  cote?: string | null;
  children: React.ReactNode;
  /** Couleur vue à travers le trou de classement (celle du fond). */
  hole?: string;
  style?: StyleProp<ViewStyle>;
  bodyStyle?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.wrap, style]}>
      {(tab || cote) && (
        <View style={styles.top}>
          {tab ? (
            <View style={styles.tabWrap}>
              <View style={[styles.tab, { backgroundColor: colors.card }]}>
                <Text style={[styles.tabTxt, { color: colors.text }]} numberOfLines={1}>{tab}</Text>
              </View>
              <View style={[styles.tabSlope, { borderBottomColor: colors.card }]} />
            </View>
          ) : <View />}
          {cote ? <Text style={[styles.cote, { color: colors.text }]}>{cote}</Text> : null}
        </View>
      )}
      <View style={[styles.sheet, !tab && styles.sheetPlain, { backgroundColor: colors.card }, hole ? styles.withHole : null, bodyStyle]}>
        {children}
        {hole ? <View style={[styles.hole, { backgroundColor: hole }]} /> : null}
      </View>
    </View>
  );
}

/** Date tamponnée par le joueur : l'encre violette, légèrement de travers. */
export function Stamp({ label, value, size = 30, animate = false, color, style }: {
  label?: string; value: string; size?: number; animate?: boolean; color?: string; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const ink = color ?? colors.stamp;
  const moving = animate && !areAnimationsReduced();
  const k = useRef(new Animated.Value(moving ? 0 : 1)).current;
  useEffect(() => {
    if (moving) Animated.spring(k, { toValue: 1, friction: 6, tension: 190, useNativeDriver: true }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Animated.View
      style={[styles.stamp, { borderColor: ink, opacity: k, transform: [{ rotate: '-6deg' }, { scale: k.interpolate({ inputRange: [0, 1], outputRange: [2.3, 1] }) }] }, style]}
      accessible
      accessibilityLabel={label ? `${label} : ${value}` : value}
    >
      {label ? <Text style={[styles.stampLabel, { color: ink }]}>{label}</Text> : null}
      <Text style={[styles.stampValue, { color: ink, fontSize: size, lineHeight: size * 1.12 }]}>{value}</Text>
    </Animated.View>
  );
}

const TAB_H = 28;
const styles = StyleSheet.create({
  wrap: { width: '100%' },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', minHeight: TAB_H },
  tabWrap: { flexDirection: 'row', alignItems: 'flex-end', flexShrink: 1 },
  tab: { minHeight: TAB_H, justifyContent: 'center', paddingHorizontal: 14, borderTopLeftRadius: 5, borderTopRightRadius: 5, flexShrink: 1 },
  tabTxt: { fontSize: 13.5, fontWeight: '700' },
  tabSlope: { width: 0, height: 0, borderRightWidth: 12, borderBottomWidth: TAB_H, borderRightColor: 'transparent', marginLeft: -1 },
  cote: { fontFamily: 'cote', fontSize: 13, marginBottom: 7, marginRight: 4, opacity: 0.85 },
  sheet: {
    borderRadius: 4, borderTopLeftRadius: 0, padding: 16,
    elevation: 3, shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 10, shadowOffset: { width: 0, height: 5 },
  },
  sheetPlain: { borderTopLeftRadius: 4 },
  withHole: { paddingBottom: 26 },
  hole: { position: 'absolute', bottom: 7, left: '50%', marginLeft: -6, width: 13, height: 13, borderRadius: 7 },
  stamp: { alignSelf: 'flex-start', borderWidth: 3.5, borderRadius: 5, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 3 },
  stampLabel: { fontFamily: 'cote', fontSize: 12 },
  stampValue: { fontFamily: 'cote' },
});
