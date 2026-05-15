import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, ScrollView, StatusBar, Share, Alert } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { getUnlockedBadges, Badge } from '../services/badgeService';
import { useT } from '../i18n/LanguageContext';

/**
 * EndScreen — L10
 *
 * L10 fix : tout le contenu est maintenant dans un ScrollView avec un
 * paddingBottom suffisant, pour eviter que le bouton "Accueil" soit coupe
 * en bas de l'ecran (cas des telephones avec barre de navigation gestuelle
 * ou notch important, ou parties avec plusieurs badges debloques + stats).
 */

type Props = NativeStackScreenProps<RootStackParamList, 'Resultat'>;

const MODE_TO_KEY: Record<string, string> = {
  marathon:   'modes.marathon.name',
  sprint:     'modes.sprint.name',
  quotidien:  'modes.daily.name',
  expert:     'modes.expert.name',
  thematique: 'home.modeTheme',
  siecle:     'modes.centuryTargeted.name',
  pays:       'modes.countryTargeted.name',
  revision:   'home.modeReview',
  duel:       'modes.duel.name',
};

const BADGE_ICONS: Record<string, string> = {
  maitre_antiquite: '🏛️', expert_moyen_age: '🏰', cartographe_renaissance: '🧭',
  chroniqueur_lumieres: '📜', erudit_xix: '🎩', temoin_xxe: '📻', temoin_xxie: '📱',
  premier_pas: '🌱', archiviste: '📚', historien: '📖', marathonien: '🏃',
  perfectionniste: '🎯', oracle: '👁️', chasseur_serie: '🔥',
};

function getRankKey(score: number, events: number): string {
  if (events === 0) return 'end.rankBeginner';
  const avg = score / events;
  if (avg >= 900) return 'end.rankOracle';
  if (avg >= 700) return 'end.rankGuardian';
  if (avg >= 500) return 'end.rankArchivist';
  if (avg >= 350) return 'end.rankCurious';
  return 'end.rankApprentice';
}

export default function EndScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const t = useT();
  const { mode, totalScore, eventsPlayed, maxStreak, newBadges } = route.params;
  const avg = eventsPlayed > 0 ? Math.round(totalScore / eventsPlayed) : 0;
  const rank = t(getRankKey(totalScore, eventsPlayed));
  const modeLabel = t(MODE_TO_KEY[mode] ?? 'modes.marathon.name');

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
    { label: t('end.eventsPlayed'),       value: String(eventsPlayed) },
    { label: t('end.avgScorePerEvent'),   value: t('end.pointsValue', { n: avg }) },
    { label: t('end.bestStreak'),         value: String(maxStreak) },
  ];

  const handleShare = async () => {
    try {
      const lines = [
        `🏆 ${t('app.name')} — ${modeLabel}`,
        t('end.shareSummary', { score: totalScore, n: eventsPlayed }),
        `${t('end.bestStreak')} : ${maxStreak} · ${t('end.rank')} : ${rank}`,
      ];
      if (unlockedDetails.length > 0) {
        lines.push(`${t('end.newBadgesShare')} : ${unlockedDetails.map(b => `${BADGE_ICONS[b.id] ?? '🏅'} ${b.label}`).join(', ')}`);
      }
      lines.push('', '#ChronoChasseur');
      await Share.share({ message: lines.join('\n') });
    } catch (e: any) {
      Alert.alert(t('common.share'), e?.message ?? t('common.error'));
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.primary} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.topBand, { backgroundColor: colors.primary }]}>
          <Text style={styles.topMode}>{modeLabel}</Text>
          <Text style={styles.topTitle}>{t('end.gameOver')}</Text>
          <Text style={styles.topScore}>{totalScore.toLocaleString()}</Text>
          <Text style={styles.topScoreLbl}>{t('end.totalPoints')}</Text>
        </View>

        {unlockedDetails.length > 0 && (
          <View style={[styles.badgeUnlockContainer, { backgroundColor: '#FFD700' + '20', borderColor: '#FFD700' }]}>
            <Text style={styles.badgeUnlockTitle}>🏆 {t('end.newBadgesUnlocked')}</Text>
            {unlockedDetails.map(b => (
              <View key={b.id} style={styles.badgeUnlockRow}>
                <Text style={styles.badgeUnlockIcon}>{BADGE_ICONS[b.id] || '⭐'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.badgeUnlockLabel, { color: colors.text }]}>{b.label}</Text>
                  <Text style={[styles.badgeUnlockDesc, { color: colors.textDim }]}>{b.description}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={[styles.rankBox, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: unlockedDetails.length > 0 ? 10 : 20 }]}>
          <Text style={[styles.rankLbl, { color: colors.textDim }]}>{t('end.rank').toUpperCase()}</Text>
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
          <TouchableOpacity style={[styles.shareBtn, { borderColor: colors.primary }]} onPress={handleShare}>
            <Text style={[styles.shareBtnTxt, { color: colors.primary }]}>📤  {t('end.share')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.replayBtn, { backgroundColor: colors.primary }]} onPress={() => navigation.replace('Jeu', { mode })}>
            <Text style={styles.replayBtnTxt}>↻  {t('end.replay')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.homeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={() => navigation.popToTop()}>
            <Text style={[styles.homeBtnTxt, { color: colors.textDim }]}>{t('pause.home')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  // L10 — paddingBottom genereux pour ne jamais couper le bouton "Accueil"
  scrollContent: { paddingBottom: 48, flexGrow: 1 },
  topBand: { alignItems: 'center', paddingTop: 32, paddingBottom: 36, paddingHorizontal: 20 },
  topMode: { fontSize: 12, color: 'rgba(255,255,255,0.7)', fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 },
  topTitle: { fontSize: 18, color: '#fff', fontWeight: '500', marginBottom: 16 },
  topScore: { fontSize: 56, color: '#fff', fontWeight: '800', lineHeight: 60 },
  topScoreLbl: { fontSize: 14, color: 'rgba(255,255,255,0.7)', marginTop: 4 },

  badgeUnlockContainer: { marginHorizontal: 20, marginTop: 20, borderRadius: 14, padding: 16, borderWidth: 1 },
  badgeUnlockTitle: { fontSize: 14, fontWeight: '800', color: '#B8860B', marginBottom: 12, textAlign: 'center' },
  badgeUnlockRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  badgeUnlockIcon: { fontSize: 24, marginRight: 12 },
  badgeUnlockLabel: { fontSize: 15, fontWeight: '700' },
  badgeUnlockDesc: { fontSize: 11 },

  rankBox: { marginHorizontal: 20, borderRadius: 14, padding: 18, alignItems: 'center', borderWidth: 1 },
  rankLbl: { fontSize: 11, fontWeight: '600', letterSpacing: 0.6, marginBottom: 6 },
  rankVal: { fontSize: 22, fontWeight: '700' },
  statsCard: { marginHorizontal: 20, marginTop: 16, borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  statRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1,
  },
  statLabel: { fontSize: 14 },
  statValue: { fontSize: 14, fontWeight: '600' },
  btns: { marginTop: 24, paddingHorizontal: 20, gap: 10 },
  shareBtn: { borderRadius: 12, borderWidth: 1.5, paddingVertical: 13, alignItems: 'center' },
  shareBtnTxt: { fontSize: 14, fontWeight: '700' },
  replayBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  replayBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  homeBtn: { borderRadius: 12, borderWidth: 1, paddingVertical: 14, alignItems: 'center' },
  homeBtnTxt: { fontSize: 15, fontWeight: '600' },
});
