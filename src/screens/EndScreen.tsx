import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, StatusBar, Share } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import {
  getUnlockedBadges, Badge, BADGE_ICONS, getBadgeName, getBadgeDescription,
} from '../services/badgeService';
import { useT } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import { useReminderPermission } from '../hooks/useReminderPermission';

import { IconBadge } from '../components/AppIcon';
import { INK } from '../constants/eras';
import { gameArt } from '../constants/gameArt';
import { Text } from '../ui/Text';
import StatusBand from '../ui/StatusBand';
import { Button, Gauge, Heading, Stars } from '../ui/kit';
import { modeInfo } from '../constants/modes';
import { cleanFilters, withFilterLabel } from '../utils/gameFilters';
import { getTotalExperience, getLevel, getTitleKey, getXPForLevel } from '../services/levelService';
type Props = NativeStackScreenProps<RootStackParamList, 'Resultat'>;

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
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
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
        `${t('app.name')}, ${modeLabel}`,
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

  const art = gameArt(mode);
  const from = level !== null ? getXPForLevel(level) : 0;
  const to = level !== null ? getXPForLevel(level + 1) : 1;

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={{ backgroundColor: art.color, paddingTop: insets.top + 18 }}>
          <View style={[styles.inner, styles.poster]}>
            <Text style={styles.mode}>{modeLabel}</Text>
            <Text
              style={styles.score}
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.1}
              accessibilityLabel={`${totalScore.toLocaleString()} ${t('end.totalPoints')}`}
            >
              {totalScore.toLocaleString()}
            </Text>
            <View style={styles.between}>
              <Text style={styles.mention} accessibilityRole="header">{mention}</Text>
              <Stars n={stars} size={26} color={INK} empty="rgba(22,19,15,0.22)" label={t('campaign.starsA11y', { n: stars })} />
            </View>
            {isNewBest && <View style={styles.best}><Text style={styles.bestTxt}>{t('end.bestScoreNew')}</Text></View>}
          </View>
        </View>

        <View style={styles.inner}>
          {unlockedDetails.length > 0 && (
            <>
              <Heading style={styles.gap}>{t('end.newBadgesUnlocked')}</Heading>
              {unlockedDetails.map((b) => (
                <View key={b.id} style={styles.badge}>
                  <IconBadge name={BADGE_ICONS[b.id] ?? 'ribbon'} color="#F3BD52" filled size={48} />
                  <View style={styles.flex}>
                    <Text style={[styles.badgeName, { color: colors.text }]}>{getBadgeName(b)}</Text>
                    <Text style={[styles.small, { color: colors.textDim }]}>{getBadgeDescription(b)}</Text>
                  </View>
                </View>
              ))}
            </>
          )}

          <View style={styles.gap}>
            {STATS.map((s) => (
              <View key={s.label} style={[styles.stat, { borderBottomColor: colors.border }]}>
                <Text style={[styles.statLbl, { color: colors.text }]}>{s.label}</Text>
                <Text style={[styles.statVal, { color: colors.text }]}>{s.value}</Text>
              </View>
            ))}
          </View>

          {/* Rang d'archiviste (niveau, partie après partie). */}
          {level !== null && xp !== null && (
            <View style={[styles.rank, { backgroundColor: colors.surface }]}>
              <Text style={[styles.rankName, { color: colors.text }]}>{t('home.levelTitle', { level, title: rankTitle })}</Text>
              <Gauge value={(xp - from) / Math.max(1, to - from)} track={colors.border} style={styles.gauge} />
              <Text style={[styles.small, { color: colors.textDim }]}>{t('home.xpToNext', { n: Math.max(0, to - xp).toLocaleString(), level: level + 1 })}</Text>
            </View>
          )}

          <Button kind="soft" icon="share" label={t('end.share')} onPress={handleShare} style={styles.share} />
        </View>
      </ScrollView>
      <StatusBand color={art.color} />

      <View style={[styles.inner, styles.foot, { paddingBottom: insets.bottom + 14 }]}>
        <Button big kind="soft" label={t('pause.home')} onPress={() => navigation.popToTop()} style={styles.flex} />
        {canReplay
          ? <Button big label={t('campaign.replay')} onPress={replay} style={styles.flex} />
          : <Button big label={t('home.ranking')} onPress={() => navigation.navigate('Classement', { daily: true })} style={styles.flex} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingBottom: 20 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 },
  poster: { paddingBottom: 20 },
  mode: { color: INK, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  score: { color: INK, fontSize: 78, lineHeight: 88, fontWeight: '900', letterSpacing: -2, marginTop: 4 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  mention: { color: INK, fontSize: 20, fontWeight: '800', flexShrink: 1 },
  best: { alignSelf: 'flex-start', backgroundColor: INK, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 7, marginTop: 14 },
  bestTxt: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '700' },
  gap: { marginTop: 18 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingTop: 12 },
  badgeName: { fontSize: 16.5, fontWeight: '700' },
  small: { fontSize: 14, lineHeight: 19 },
  stat: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: 1, minHeight: 50 },
  statLbl: { fontSize: 16, flexShrink: 1 },
  statVal: { fontSize: 18, fontWeight: '800' },
  rank: { borderRadius: 4, padding: 14, marginTop: 18 },
  rankName: { fontSize: 16.5, fontWeight: '700' },
  gauge: { marginTop: 9, marginBottom: 6 },
  share: { marginTop: 14 },
  foot: { flexDirection: 'row', gap: 10, paddingTop: 10 },
});
