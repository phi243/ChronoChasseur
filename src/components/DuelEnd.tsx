import React from 'react';
import { View, ScrollView, StatusBar, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { INK } from '../constants/eras';
import { Text } from '../ui/Text';
import { Button } from '../ui/kit';

/** Fin d'un duel sur le même téléphone. */
export default function DuelEnd({ tint, label, scores, details, onReplay, onHome }: {
  tint: string;
  /** Jeu (et filtre). */
  label: string;
  scores: [number, number];
  /** Détail de chaque joueur (« Bonnes réponses : 5 / 8 »). */
  details?: [string, string];
  onReplay: () => void;
  onHome: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const winner = scores[0] > scores[1] ? 1 : scores[1] > scores[0] ? 2 : null;
  const name = (n: number) => t(n === 1 ? 'duel.player1' : 'duel.player2');
  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      <View style={{ backgroundColor: tint, paddingTop: insets.top + 24 }}>
        <View style={[styles.inner, styles.head]}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.title} accessibilityRole="header">{winner ? t('duel.wins', { player: name(winner) }) : t('duel.tie')}</Text>
        </View>
      </View>
      <ScrollView style={styles.flex} contentContainerStyle={[styles.inner, styles.body]}>
        {[1, 2].map((n) => {
          const won = winner === n;
          const fg = won ? colors.background : colors.text;
          return (
            <View key={n} style={[styles.row, { backgroundColor: won ? colors.text : colors.surface }]}>
              <View style={styles.flex}>
                <Text style={[styles.name, { color: fg }]}>{name(n)}</Text>
                {details && <Text style={[styles.detail, { color: fg }]}>{details[n - 1]}</Text>}
              </View>
              <Text style={[styles.score, { color: fg }]}>{scores[n - 1].toLocaleString()}</Text>
            </View>
          );
        })}
      </ScrollView>
      <View style={[styles.inner, styles.foot, { paddingBottom: insets.bottom + 14 }]}>
        <Button big kind="soft" label={t('pause.home')} onPress={onHome} style={styles.flex} />
        <Button big label={t('duel.replay')} onPress={onReplay} style={styles.flex} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 },
  head: { paddingBottom: 24 },
  label: { color: INK, fontSize: 16, fontWeight: '700' },
  title: { color: INK, fontSize: 38, lineHeight: 43, fontWeight: '900', letterSpacing: -0.6, marginTop: 8 },
  body: { paddingTop: 18, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 4, padding: 16 },
  name: { fontSize: 17, fontWeight: '700' },
  detail: { fontSize: 14, lineHeight: 19, marginTop: 2 },
  score: { fontSize: 26, fontWeight: '800' },
  foot: { flexDirection: 'row', gap: 10, paddingTop: 10 },
});
