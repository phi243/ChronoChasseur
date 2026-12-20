import React from 'react';
import { View, StyleSheet } from 'react-native';
import { INK } from '../constants/eras';
import { Text } from './Text';

export interface Side {
  name: string;
  score: number;
  /** C'est son tour. */
  active?: boolean;
  /** Précision sous le nom (« 4 sur 7 »). */
  info?: string;
}

/** Scores face à face. Celui dont c'est le tour est en plein. */
export default function Versus({ left, right, light = false }: { left: Side; right: Side; light?: boolean }) {
  const ink = light ? '#FFFFFF' : INK;
  const paper = light ? INK : '#FFFFFF';
  return (
    <View style={styles.row}>
      {[left, right].map((s, i) => {
        const fg = s.active ? paper : ink;
        return (
          <View
            key={i}
            style={[styles.side, { borderColor: ink }, s.active && { backgroundColor: ink }]}
            accessible
            accessibilityState={{ selected: !!s.active }}
          >
            <View style={styles.who}>
              <Text style={[styles.name, { color: fg }]} numberOfLines={1} maxFontSizeMultiplier={1.25}>{s.name}</Text>
              {s.info ? <Text style={[styles.info, { color: fg }]} numberOfLines={1} maxFontSizeMultiplier={1.25}>{s.info}</Text> : null}
            </View>
            <Text style={[styles.score, { color: fg }]} maxFontSizeMultiplier={1.25}>{s.score.toLocaleString()}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 10, width: '100%', maxWidth: 720, alignSelf: 'center' },
  side: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderWidth: 2, borderRadius: 4, paddingHorizontal: 10, minHeight: 40, paddingVertical: 4 },
  who: { flexShrink: 1 },
  name: { fontSize: 15, fontWeight: '700' },
  info: { fontSize: 13, fontWeight: '600' },
  score: { fontSize: 19, fontWeight: '800' },
});
