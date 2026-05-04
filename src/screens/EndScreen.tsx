import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, StatusBar } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { getUnlockedBadges, Badge } from '../services/badgeService';

type Props = NativeStackScreenProps<RootStackParamList, 'Resultat'>;

const MODE_LABELS: Record<string, string> = {
  marathon: 'Marathon',
  sprint: 'Sprint',
  quotidien: 'Défi quotidien',
  expert: 'Expert',
  thematique: 'Thématique',
  siecle: 'Siècle ciblé',
  revision: 'Révision',
  duel: 'Duel',
};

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

function getRank(score: number, events: number): string {
  if (events === 0) return 'Débutant';
  const avg = score / events;
  if (avg >= 900) return 'Oracle Temporel';
  if (avg >= 700) return 'Gardien des Ages';
  if (avg >= 500) return 'Archiviste Accompl';
  if (avg >= 350) return 'Historien Curieux';
  return 'Apprenti Chroniqueur';
}

export default function EndScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const { mode, totalScore, eventsPlayed, maxStreak, newBadges } = route.params;
  const avg = eventsPlayed > 0 ? Math.round(totalScore / eventsPlayed) : 0;
  const rank = getRank(totalScore, eventsPlayed);

  const [unlockedDetails, setUnlockedDetails] = useState<Badge[]>([]);

  useEffect(() => {
    if (newBadges && newBadges.length > 0) {
      getUnlockedBadges().then((allBadges) => {
        const details = allBadges.filter(b => newBadges.includes(b.id));
        setUnlockedDetails(details);
      });
    }
  }, [newBadges]);

  const STATS = [
    { label: 'Événements joués', value: String(eventsPlayed) },
    { label: 'Score moyen / événement', value: `${avg.toLocaleString('fr-FR')} pts` },
    { label: 'Meilleur streak', value: String(maxStreak) },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.primary} />
      <View style={styles.container}>
        <View style={[styles.topBand, { backgroundColor: colors.primary }]}>
          <Text style={styles.topMode}>{MODE_LABELS[mode] ?? mode}</Text>
          <Text style={styles.topTitle}>Partie terminée</Text>
          <Text style={styles.topScore}>{totalScore.toLocaleString('fr-FR')}</Text>
          <Text style={styles.topScoreLbl}>points au total</Text>
        </View>

        {/* Nouveaux badges débloqués */}
        {unlockedDetails.length > 0 && (
          <View style={[styles.badgeUnlockContainer, { backgroundColor: '#FFD700' + '20', borderColor: '#FFD700' }]}>
            <Text style={styles.badgeUnlockTitle}>🏆 Nouveaux Badges Débloqués !</Text>
            {unlockedDetails.map(b => (
              <View key={b.id} style={styles.badgeUnlockRow}>
                <Text style={styles.badgeUnlockIcon}>{BADGE_ICONS[b.id] || '⭐'}</Text>
                <View>
                  <Text style={[styles.badgeUnlockLabel, { color: colors.text }]}>{b.label}</Text>
                  <Text style={[styles.badgeUnlockDesc, { color: colors.textDim }]}>{b.description}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={[styles.rankBox, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: unlockedDetails.length > 0 ? 10 : 20 }]}>
          <Text style={[styles.rankLbl, { color: colors.textDim }]}>Votre rang</Text>
          <Text style={[styles.rankVal, { color: colors.text }]}>{rank}</Text>
        </View>

        <View style={[styles.statsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {STATS.map((s) => (
            <View key={s.label} style={[styles.statRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.statLabel, { color: colors.textDim }]}>{s.label}</Text>
              <Text style={[styles.statValue, { color: colors.text }]}>{s.value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.btns}>
          <TouchableOpacity style={[styles.replayBtn, { backgroundColor: colors.primary }]} onPress={() => navigation.replace('Jeu', { mode })}>
            <Text style={styles.replayBtnTxt}>Rejouer ce mode</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.homeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={() => navigation.popToTop()}>
            <Text style={[styles.homeBtnTxt, { color: colors.textDim }]}>Accueil</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1 },
  topBand: {
    alignItems: 'center',
    paddingTop: 32,
    paddingBottom: 36,
    paddingHorizontal: 20,
  },
  topMode: { fontSize: 12, color: 'rgba(255,255,255,0.7)', fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 },
  topTitle: { fontSize: 18, color: '#fff', fontWeight: '500', marginBottom: 16 },
  topScore: { fontSize: 56, color: '#fff', fontWeight: '800', lineHeight: 60 },
  topScoreLbl: { fontSize: 14, color: 'rgba(255,255,255,0.7)', marginTop: 4 },
  
  badgeUnlockContainer: { marginHorizontal: 20, marginTop: 20, borderRadius: 14, padding: 16, borderWidth: 1 },
  badgeUnlockTitle: { fontSize: 14, fontWeight: '800', color: '#B8860B', marginBottom: 12, textAlign: 'center' },
  badgeUnlockRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  badgeUnlockIcon: { fontSize: 24, marginRight: 12 },
  badgeUnlockLabel: { fontSize: 15, fontWeight: '700' },
  badgeUnlockDesc: { fontSize: 11, maxWidth: '90%' },

  rankBox: {
    marginHorizontal: 20,
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
  },
  rankLbl: { fontSize: 11, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 6 },
  rankVal: { fontSize: 22, fontWeight: '700' },
  statsCard: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  statLabel: { fontSize: 14 },
  statValue: { fontSize: 14, fontWeight: '600' },
  btns: { marginTop: 24, paddingHorizontal: 20, gap: 10 },
  replayBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  replayBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  homeBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
  },
  homeBtnTxt: { fontSize: 15, fontWeight: '600' },
});