import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getUnlockedBadges, Badge } from '../services/badgeService';

const BADGE_ICONS: Record<string, string> = {
  maitre_antiquite: '🏛️',
  expert_moyen_age: '🏰',
  cartographe_renaissance: '🧭',
  chroniqueur_lumieres: '📜',
  temoin_xxe: '📻',
  perfectionniste: '🎯',
  marathonien: '🏃',
  oracle: '👁️',
};

export default function BadgesScreen() {
  const { colors } = useTheme();
  const [badges, setBadges] = useState<Badge[]>([]);

  useEffect(() => {
    (async () => {
      setBadges(await getUnlockedBadges());
    })();
  }, []);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text }]}>Mes badges</Text>
        <View style={styles.grid}>
          {badges.map((badge) => (
            <View
              key={badge.id}
              style={[
                styles.badgeCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: badge.unlocked ? colors.primary : colors.border,
                  opacity: badge.unlocked ? 1 : 0.5,
                },
              ]}
            >
              <Text style={styles.badgeIcon}>
                {BADGE_ICONS[badge.id] || '🏅'}
              </Text>
              <Text
                style={[
                  styles.badgeLabel,
                  { color: badge.unlocked ? colors.primary : colors.textDim },
                ]}
              >
                {badge.label}
              </Text>
              <Text style={[styles.badgeDesc, { color: colors.textDim }]}>
                {badge.description}
              </Text>
              {badge.unlocked && badge.unlockedAt && (
                <Text style={[styles.badgeDate, { color: colors.textDim }]}>
                  Débloqué le {new Date(badge.unlockedAt).toLocaleDateString('fr-FR')}
                </Text>
              )}
              {!badge.unlocked && (
                <Text style={[styles.lockedText, { color: colors.textDim }]}>🔒 Verrouillé</Text>
              )}
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16 },
  title: { fontSize: 22, fontWeight: '700', marginBottom: 20 },
  grid: { gap: 12 },
  badgeCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    alignItems: 'center',
  },
  badgeIcon: { fontSize: 32, marginBottom: 8 },
  badgeLabel: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  badgeDesc: { fontSize: 13, marginBottom: 8, textAlign: 'center' },
  badgeDate: { fontSize: 11 },
  lockedText: { fontSize: 13, fontStyle: 'italic' },
});