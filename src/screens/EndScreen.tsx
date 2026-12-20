import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import {
  getUnlockedBadges, Badge, BADGE_ICONS, getBadgeName, getBadgeDescription,
} from '../services/badgeService';
import { useT } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import { useReminderPermission } from '../hooks/useReminderPermission';

import AppIcon, { IconBadge } from '../components/AppIcon';
import { modeInfo } from '../constants/modes';
import { cleanFilters, withFilterLabel } from '../utils/gameFilters';
import { getTotalExperience, getLevel, getTitleKey, getXPForLevel } from '../services/levelService';
type Props = NativeStackScreenProps<RootStackParamList, 'Resultat'>;

// Libellés : référentiel commun des modes (constants/modes).

/**
 * Appréciation de la partie (0 à 3 étoiles, comme les étapes de la campagne),
 * avec des paliers propres à chaque famille de modes. Ce n'est PAS un rang :
 * le rang de chroniqueur (Apprenti Chroniqueur → Oracle Temporel) dépend du
 * niveau, gagné partie après partie (expérience).
 */
function getPartyStars(mode: string, score: number, events: number): number {
  if (events === 0) return 0;
  const ladder = (v: number, steps: [number, number, number]) => (v >= steps[0] ? 3 : v >= steps[1] ? 2 : v >= steps[2] ? 1 : 0);
  // Frise : cartes bien posées (la partie s'arrête à la 3e erreur).
  if (mode === 'frise') return ladder(Math.max(0, events - 3), [18, 10, 5]);
  // Avant ou après : score de la minute.
  if (mode === 'avantapres') return ladder(score, [600, 350, 150]);
  // Que montre l'image ? : 150 points au plus par image.
  if (mode === 'img_quiz') return ladder(score / events, [120, 90, 50]);
  return ladder(score / events, [750, 500, 300]);
}

export default function EndScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const t = useT();
  const dialog = useDialog();
  const { offerReminderOnce } = useReminderPermission();
  const { mode, filters, totalScore, eventsPlayed, maxStreak, newBadges, isNewBest } = route.params;
  const avg = eventsPlayed > 0 ? Math.round(totalScore / eventsPlayed) : 0;
  const stars = getPartyStars(mode, totalScore, eventsPlayed);
  const mention = t(`end.mention${stars}`);
  // Rang de chroniqueur : progression durable (niveau gagné grâce à l'expérience).
  const [xp, setXp] = useState<number | null>(null);
  useEffect(() => { getTotalExperience().then(setXp).catch(() => {}); }, []);
  const level = xp !== null ? getLevel(xp) : null;
  const rankTitle = level !== null ? t(getTitleKey(level)) : '';
  const modeLabel = withFilterLabel(t(modeInfo(mode).labelKey), filters, t);
  const canReplay = mode !== 'quotidien';

  const [unlockedDetails, setUnlockedDetails] = useState<Badge[]>([]);

  useEffect(() => {
    if (newBadges && newBadges.length > 0) {
      getUnlockedBadges().then((allBadges) => {
        setUnlockedDetails(allBadges.filter((b) => newBadges.includes(b.id)));
      });
    }
  }, [newBadges]);

  // Après le défi du jour, on propose (une seule fois) le rappel quotidien.
  useEffect(() => {
    if (mode !== 'quotidien' || eventsPlayed === 0) return;
    const tm = setTimeout(() => { offerReminderOnce().catch(() => {}); }, 900);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Modes relatifs : pas de « score moyen par événement », mais des cartes / paires.
  const STATS = mode === 'frise'
    ? [
        { label: t('end.cardsAttempted'), value: String(eventsPlayed) },
        { label: t('end.bestStreak'),     value: String(maxStreak) },
      ]
    : mode === 'img_epoque' || mode === 'img_quiz'
      ? [
          { label: t('end.imagesPlayed'),       value: String(eventsPlayed) },
          { label: t('end.avgScorePerImage'),   value: t('end.pointsValue', { n: avg }) },
          { label: t('end.bestStreak'),         value: String(maxStreak) },
        ]
    : mode === 'avantapres'
      ? [
          { label: t('end.pairsPlayed'),  value: String(eventsPlayed) },
          { label: t('end.bestStreak'),   value: String(maxStreak) },
        ]
      : [
          { label: t('end.eventsPlayed'),       value: String(eventsPlayed) },
          { label: t('end.avgScorePerEvent'),   value: t('end.pointsValue', { n: avg }) },
          { label: t('end.bestStreak'),         value: String(maxStreak) },
        ];

  const replay = () => {
    if (mode === 'frise') navigation.replace('Frise', { filters: cleanFilters(filters) });
    else if (mode === 'avantapres') navigation.replace('AvantApres', { filters: cleanFilters(filters) });
    else if (mode === 'img_epoque' || mode === 'img_quiz') navigation.replace('ImageJeu', { mode, players: 1 });
    else navigation.replace('Jeu', { mode, ...(filters ?? {}) });
  };

  const handleShare = async () => {
    try {
      const lines = [
        `${t('app.name')} — ${modeLabel}`,
        t('end.shareSummary', { score: totalScore, n: eventsPlayed }),
        `${t('end.bestStreak')} : ${maxStreak} · ${mention}`,
      ];
      if (unlockedDetails.length > 0) {
        lines.push(`${t('end.newBadgesShare')} : ${unlockedDetails.map((b) => getBadgeName(b)).join(', ')}`);
      }
      lines.push('', '#ChronoChasseur');
      await Share.share({ message: lines.join('\n') });
    } catch (e: any) {
      dialog.show({ title: t('common.share'), message: e?.message ?? t('common.error') });
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={[styles.topBand, { backgroundColor: modeInfo(mode).color }]}>
          <Text style={styles.topMode}>{modeLabel}</Text>
          <Text style={styles.topTitle}>{t('end.gameOver')}</Text>
          <Text style={styles.topScore}>{totalScore.toLocaleString()}</Text>
          <Text style={styles.topScoreLbl}>{t('end.totalPoints')}</Text>
          {isNewBest && (
            <View style={styles.newBestPill}>
              <View style={styles.rowCenter}>
                <AppIcon name="star" size={14} color="#fff" />
                <Text style={styles.newBestTxt}>{t('end.bestScoreNew')}</Text>
              </View>
            </View>
          )}
        </View>

        {unlockedDetails.length > 0 && (
          <View style={[styles.badgeUnlockContainer, { backgroundColor: '#FFD70020', borderColor: '#FFD700' }]}>
            <View style={[styles.rowCenter, { marginBottom: 12 }]}>
              <AppIcon name="trophy" size={16} color="#B8860B" />
              <Text style={[styles.badgeUnlockTitle, { marginBottom: 0 }]}>{t('end.newBadgesUnlocked')}</Text>
            </View>
            {unlockedDetails.map((b) => (
              <View key={b.id} style={styles.badgeUnlockRow}>
                <IconBadge name={BADGE_ICONS[b.id] ?? 'ribbon'} color="#B8860B" size={44} style={styles.badgeUnlockIcon} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.badgeUnlockLabel, { color: colors.text }]}>{getBadgeName(b)}</Text>
                  <Text style={[styles.badgeUnlockDesc, { color: colors.textDim }]}>{getBadgeDescription(b)}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Appréciation de la partie */}
        <View style={[styles.rankBox, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: unlockedDetails.length > 0 ? 10 : 20 }]}>
          <View style={styles.starsRow} accessible accessibilityLabel={t('campaign.starsA11y', { n: stars })}>
            {[0, 1, 2].map((i) => (
              <AppIcon key={i} name={i < stars ? 'star' : 'star-outline'} size={30} color={i < stars ? '#E0A800' : colors.border} />
            ))}
          </View>
          <Text style={[styles.rankVal, { color: colors.text }]}>{mention}</Text>
          {/* Rang de chroniqueur (niveau) */}
          {level !== null && xp !== null && (
            <View style={[styles.guild, { borderTopColor: colors.border }]}>
              <Text style={[styles.rankLbl, { color: colors.textDim }]}>{t('end.guildRank').toUpperCase()}</Text>
              <Text style={[styles.guildTitle, { color: colors.primary }]}>{t('home.levelTitle', { level, title: rankTitle })}</Text>
              <View style={[styles.track, { backgroundColor: colors.border }]}>
                <View style={[styles.fill, {
                  backgroundColor: colors.primaryFill,
                  width: `${Math.round(Math.min(1, (xp - getXPForLevel(level)) / Math.max(1, getXPForLevel(level + 1) - getXPForLevel(level))) * 100)}%`,
                }]} />
              </View>
              <Text style={[styles.guildSub, { color: colors.textDim }]}>
                {t('home.xpToNext', { n: Math.max(0, getXPForLevel(level + 1) - xp), level: level + 1 })}
              </Text>
            </View>
          )}
        </View>

        <View style={[styles.statsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {STATS.map((s, i) => (
            <View
              key={s.label}
              style={[styles.statRow, { borderBottomColor: colors.border, borderBottomWidth: i < STATS.length - 1 ? 1 : 0 }]}
            >
              <Text style={[styles.statLabel, { color: colors.textDim }]}>{s.label}</Text>
              <Text style={[styles.statValue, { color: colors.text }]}>{s.value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.btns}>
          <TouchableOpacity style={[styles.shareBtn, { borderColor: colors.primary }]} onPress={handleShare} accessibilityRole="button">
            <View style={styles.rowCenter}>
              <AppIcon name="share-social-outline" size={18} color={colors.primary} />
              <Text style={[styles.shareBtnTxt, { color: colors.primary }]}>{t('end.share')}</Text>
            </View>
          </TouchableOpacity>
          {canReplay && (
            <TouchableOpacity
              style={[styles.replayBtn, { backgroundColor: colors.primaryFill }]}
              onPress={replay}
              accessibilityRole="button"
            >
              <View style={styles.rowCenter}>
                <AppIcon name="refresh" size={18} color="#fff" />
                <Text style={styles.replayBtnTxt}>{t('end.replay')}</Text>
              </View>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.homeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => navigation.popToTop()}
            accessibilityRole="button"
          >
            <Text style={[styles.homeBtnTxt, { color: colors.text }]}>{t('pause.home')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: { paddingBottom: 48, flexGrow: 1 },
  topBand: { alignItems: 'center', paddingTop: 32, paddingBottom: 36, paddingHorizontal: 20, marginHorizontal: 16, marginTop: 12, borderRadius: 20 },
  topMode: { fontSize: 12, color: 'rgba(255,255,255,0.8)', fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 },
  topTitle: { fontSize: 18, color: '#fff', fontWeight: '500', marginBottom: 16 },
  topScore: { fontSize: 56, color: '#fff', fontWeight: '800', lineHeight: 60 },
  topScoreLbl: { fontSize: 14, color: 'rgba(255,255,255,0.8)', marginTop: 4 },
  newBestPill: { marginTop: 14, backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  newBestTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },

  badgeUnlockContainer: { marginHorizontal: 20, marginTop: 20, borderRadius: 14, padding: 16, borderWidth: 1 },
  badgeUnlockTitle: { fontSize: 14, fontWeight: '800', color: '#B8860B', marginBottom: 12, textAlign: 'center' },
  badgeUnlockRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  badgeUnlockIcon: { marginRight: 12 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  badgeUnlockLabel: { fontSize: 15, fontWeight: '700' },
  badgeUnlockDesc: { fontSize: 11 },

  rankBox: { marginHorizontal: 20, borderRadius: 14, padding: 18, alignItems: 'center', borderWidth: 1 },
  rankLbl: { fontSize: 11, fontWeight: '600', letterSpacing: 0.6, marginBottom: 6 },
  rankVal: { fontSize: 20, fontWeight: '800', textAlign: 'center' },
  starsRow: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  guild: { alignSelf: 'stretch', alignItems: 'center', borderTopWidth: 1, marginTop: 14, paddingTop: 12, gap: 6 },
  guildTitle: { fontSize: 15, fontWeight: '800', textAlign: 'center' },
  guildSub: { fontSize: 12 },
  track: { alignSelf: 'stretch', height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  statsCard: { marginHorizontal: 20, marginTop: 16, borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  statRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 18, paddingVertical: 14,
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
