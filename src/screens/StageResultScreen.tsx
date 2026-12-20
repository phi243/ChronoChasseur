import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, Animated, BackHandler } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import AppIcon, { IconBadge } from '../components/AppIcon';
import { getEraLabel } from '../constants/game';
import {
  getStage, getProgress, chapterStages, CHAPTERS, isStageUnlocked, sealsCount, weeklyExpedition,
  type StageDef,
} from '../services/campaignService';
import { getUnlockedBadges, getBadgeName, BADGE_ICONS, type Badge } from '../services/badgeService';
import { areAnimationsReduced } from '../services/settingsService';
import { useStageLauncher } from '../components/useStageLauncher';

type Props = NativeStackScreenProps<RootStackParamList, 'EtapeResultat'>;

/**
 * Résultat d'une étape de campagne ou d'expédition : étoiles, détail, et —
 * à la première victoire contre un Gardien — le sceau gagné avec la suite
 * de l'histoire. Propose l'étape suivante pour garder le fil.
 */
export default function StageResultScreen({ route, navigation }: Props) {
  const { colors, theme } = useTheme();
  const t = useT();
  const { launch } = useStageLauncher();
  const { stageId, stars, previousStars, score, detail, newBadges } = route.params;
  const stage = getStage(stageId);
  const chapter = CHAPTERS.find((c) => c.key === stage?.chapter);
  const color = chapter?.color ?? colors.primary;
  const isWeek = stageId.startsWith('w:');

  const [next, setNext] = useState<StageDef | null>(null);
  const [allSeals, setAllSeals] = useState(false);
  const [badges, setBadges] = useState<Badge[]>([]);
  const scales = useRef([0, 1, 2].map(() => new Animated.Value(areAnimationsReduced() ? 1 : 0))).current;

  const sealWon = !!stage && !isWeek && stage.kind === 'gardien' && stars > 0 && previousStars === 0;

  useEffect(() => {
    (async () => {
      const progress = await getProgress();
      if (!stage) return;
      const list = isWeek ? weeklyExpedition(stageId.split(':')[1]).stages : chapterStages(chapter!);
      let candidate: StageDef | null = list[stage.index] ?? null;
      // Fin de chapitre : première étape du chapitre suivant.
      if (!candidate && !isWeek) {
        const idx = CHAPTERS.findIndex((c) => c.key === stage.chapter);
        const nextCh = CHAPTERS[idx + 1];
        candidate = nextCh ? chapterStages(nextCh)[0] : null;
      }
      setNext(candidate && isStageUnlocked(candidate, progress) ? candidate : null);
      setAllSeals(sealsCount(progress) === CHAPTERS.length);
    })().catch(() => {});
    if (newBadges?.length) {
      getUnlockedBadges().then((all) => setBadges(all.filter((b) => newBadges.includes(b.id)))).catch(() => {});
    }
    if (!areAnimationsReduced()) {
      Animated.stagger(180, scales.slice(0, Math.max(0, stars)).map((v) =>
        Animated.spring(v, { toValue: 1, friction: 4, useNativeDriver: true }),
      )).start();
      scales.slice(stars).forEach((v) => v.setValue(1));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Revient à la carte existante (ou l'ouvre si on venait directement de l'accueil).
  const backToMap = () => navigation.popTo('Campagne');
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { backToMap(); return true; });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!stage || !chapter) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: colors.primaryFill }]} onPress={backToMap} accessibilityRole="button">
          <Text style={styles.primaryTxt}>{t('campaign.backToMap')}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const success = stars > 0;
  const messageKey = !success ? 'campaign.result.fail' : stars === 3 ? 'campaign.result.perfect' : stars === 2 ? 'campaign.result.good' : 'campaign.result.ok';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.band, { backgroundColor: color }]}>
          <Text style={styles.bandOver}>
            {(isWeek ? t('campaign.expedition') : getEraLabel(stage.chapter)).toUpperCase()}
          </Text>
          <Text style={styles.bandTitle}>{t(`campaign.kinds.${stage.kind}.name`)}</Text>
          <View style={styles.starsRow} accessible accessibilityLabel={t('campaign.starsA11y', { n: stars })}>
            {scales.map((v, i) => (
              <Animated.View key={i} style={{ transform: [{ scale: v }] }}>
                <AppIcon name={i < stars ? 'star' : 'star-outline'} size={44} color={i < stars ? '#FFD45E' : 'rgba(255,255,255,0.55)'} />
              </Animated.View>
            ))}
          </View>
          <Text style={styles.bandMsg}>{t(messageKey)}</Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.detail, { color: colors.text }]}>{detail}</Text>
          <Text style={[styles.score, { color: colors.textDim }]}>{t('campaign.scoreLine', { n: score.toLocaleString() })}</Text>
          {stars > previousStars && previousStars > 0 && (
            <Text style={[styles.improved, { color }]}>{t('campaign.improved')}</Text>
          )}
        </View>

        {sealWon && (
          <View style={[styles.sealCard, { backgroundColor: colors.surface, borderColor: color }]}>
            <IconBadge name={chapter.icon} color={color} size={64} filled />
            <Text style={[styles.sealTitle, { color }]}>{t(`campaign.chapters.${stage.chapter}.seal`)}</Text>
            <Text style={[styles.sealStory, { color: colors.text }]}>{t(`campaign.chapters.${stage.chapter}.outro`)}</Text>
            {allSeals && (
              <Text style={[styles.sealStory, { color: colors.textDim, marginTop: 6 }]}>{t('campaign.epilogue')}</Text>
            )}
          </View>
        )}

        {badges.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: '#E0B43A' }]}>
            {badges.map((b) => (
              <View key={b.id} style={styles.badgeRow}>
                <IconBadge name={BADGE_ICONS[b.id] ?? 'ribbon'} color="#B8860B" size={36} />
                <Text style={[styles.badgeTxt, { color: colors.text }]}>{getBadgeName(b)}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.actions}>
          {next && success ? (
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: color }]} onPress={() => launch(next, { replace: true, showStory: next.index === 1 })} accessibilityRole="button">
              <View style={styles.btnRow}>
                <Text style={styles.primaryTxt}>{t('campaign.nextStage')}</Text>
                <AppIcon name="arrow-forward" size={18} color="#fff" />
              </View>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={[styles.secondaryBtn, { borderColor: color, backgroundColor: success && next ? colors.surface : color }]}
            onPress={() => launch(stage, { replace: true })}
            accessibilityRole="button"
          >
            <View style={styles.btnRow}>
              <AppIcon name="refresh" size={18} color={success && next ? color : '#fff'} />
              <Text style={[styles.secondaryTxt, { color: success && next ? color : '#fff' }]}>
                {stars === 3 ? t('campaign.replay') : t('campaign.retryForStars')}
              </Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.ghostBtn, { borderColor: colors.border }]} onPress={backToMap} accessibilityRole="button">
            <Text style={[styles.ghostTxt, { color: colors.text }]}>{t('campaign.backToMap')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 32, width: '100%', maxWidth: 620, alignSelf: 'center' },
  band: { borderRadius: 22, paddingVertical: 24, paddingHorizontal: 16, alignItems: 'center' },
  bandOver: { color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  bandTitle: { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 4, textAlign: 'center' },
  starsRow: { flexDirection: 'row', gap: 8, marginVertical: 14 },
  bandMsg: { color: '#fff', fontSize: 15, fontWeight: '600', textAlign: 'center' },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 6, alignItems: 'center' },
  detail: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  score: { fontSize: 13 },
  improved: { fontSize: 13, fontWeight: '700' },
  sealCard: { borderRadius: 18, borderWidth: 2, padding: 18, alignItems: 'center', gap: 10 },
  sealTitle: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  sealStory: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  badgeTxt: { fontSize: 15, fontWeight: '700' },
  actions: { gap: 10 },
  btnRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryBtn: { borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  primaryTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
  secondaryBtn: { borderRadius: 14, paddingVertical: 14, alignItems: 'center', borderWidth: 1.5 },
  secondaryTxt: { fontSize: 15, fontWeight: '700' },
  ghostBtn: { borderRadius: 14, paddingVertical: 13, alignItems: 'center', borderWidth: 1 },
  ghostTxt: { fontSize: 15, fontWeight: '600' },
});
