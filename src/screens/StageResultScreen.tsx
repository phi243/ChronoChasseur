import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, StatusBar, Animated, BackHandler } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { IconBadge } from '../components/AppIcon';
import EmptyState from '../components/EmptyState';
import { INK, eraLook } from '../constants/eras';
import { Text } from '../ui/Text';
import StatusBand from '../ui/StatusBand';
import Glyph from '../ui/Glyph';
import Decor from '../ui/Decor';
import { Button, Heading, Seal } from '../ui/kit';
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
 * Résultat d'une étape de campagne ou d'expédition : étoiles, détail et, à
 * la première victoire contre un Gardien, le sceau gagné avec la suite de
 * l'histoire. Propose l'étape suivante pour garder le fil.
 */
export default function StageResultScreen({ route, navigation }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const t = useT();
  const { launch } = useStageLauncher();
  const { stageId, stars, previousStars, score, detail, newBadges } = route.params;
  const stage = getStage(stageId);
  const chapter = CHAPTERS.find((c) => c.key === stage?.chapter);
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
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState title={t('common.error')} ctaLabel={t('campaign.backToMap')} onCtaPress={backToMap} />
      </View>
    );
  }

  const success = stars > 0;
  const messageKey = !success ? 'campaign.result.fail' : stars === 3 ? 'campaign.result.perfect' : stars === 2 ? 'campaign.result.good' : 'campaign.result.ok';

  const look = eraLook(stage.chapter);
  const again = () => launch(stage, { replace: true });

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={{ backgroundColor: look.sky, paddingTop: insets.top + 18 }}>
          <View style={styles.inner}>
            <Text style={styles.over}>{isWeek ? t('campaign.expedition') : getEraLabel(stage.chapter)}, {t(`campaign.kinds.${stage.kind}.name`)}</Text>
            <Text style={styles.title} accessibilityRole="header">{t(messageKey)}</Text>
            <View style={styles.stars} accessible accessibilityLabel={t('campaign.starsA11y', { n: stars })}>
              {scales.map((v, i) => (
                <Animated.View key={i} style={{ transform: [{ scale: v }] }}>
                  <Glyph name="star" size={46} color={i < stars ? INK : 'rgba(22,19,15,0.2)'} />
                </Animated.View>
              ))}
            </View>
          </View>
          <Decor era={look.key} height={120} style={styles.decor} />
        </View>

        <View style={styles.inner}>
          <Text style={[styles.detail, { color: colors.text }]}>{detail}</Text>
          <Text style={[styles.score, { color: colors.text }]}>{t('campaign.scoreLine', { n: score.toLocaleString() })}</Text>
          {stars > previousStars && previousStars > 0 && (
            <Text style={[styles.score, { color: colors.success }]}>{t('campaign.improved')}</Text>
          )}

          {sealWon && (
            <View style={[styles.seal, { backgroundColor: colors.surface }]}>
              <View style={styles.sealHead}>
                <Seal era={look.key} won size={92} />
                <Text style={[styles.sealName, { color: colors.text }]}>{t(`campaign.chapters.${stage.chapter}.seal`)}</Text>
              </View>
              <Text style={[styles.story, { color: colors.text }]}>{t(`campaign.chapters.${stage.chapter}.outro`)}</Text>
              {allSeals && <Text style={[styles.story, { color: colors.text }]}>{t('campaign.epilogue')}</Text>}
            </View>
          )}

          {badges.length > 0 && <Heading style={styles.gap}>{t('end.newBadgesUnlocked')}</Heading>}
          {badges.map((b) => (
            <View key={b.id} style={styles.badge}>
              <IconBadge name={BADGE_ICONS[b.id] ?? 'ribbon'} color="#F3BD52" filled size={46} />
              <Text style={[styles.badgeName, { color: colors.text }]}>{getBadgeName(b)}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
      <StatusBand color={look.sky} />

      <View style={[styles.inner, styles.foot, { paddingBottom: insets.bottom + 14 }]}>
        {next && success ? (
          <>
            <Button big label={t('campaign.nextStage')} onPress={() => launch(next, { replace: true, showStory: next.index === 1 })} />
            <View style={styles.row}>
              <Button kind="soft" label={t('campaign.backToMap')} onPress={backToMap} style={styles.flex} />
              <Button kind="soft" label={stars === 3 ? t('campaign.replay') : t('campaign.retryForStars')} onPress={again} style={styles.flex} />
            </View>
          </>
        ) : (
          <View style={styles.row}>
            <Button big kind="soft" label={t('campaign.backToMap')} onPress={backToMap} style={styles.flex} />
            <Button big label={stars === 3 ? t('campaign.replay') : t('campaign.retryForStars')} onPress={again} style={styles.flex} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingBottom: 20 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 },
  over: { color: INK, fontSize: 16.5, lineHeight: 22, fontWeight: '700' },
  title: { color: INK, fontSize: 31, lineHeight: 36, fontWeight: '900', letterSpacing: -0.5, marginTop: 8 },
  stars: { flexDirection: 'row', gap: 10, marginTop: 14, marginBottom: 6 },
  decor: { height: 120 },
  detail: { fontSize: 18, lineHeight: 24, fontWeight: '700', marginTop: 18 },
  score: { fontSize: 16, lineHeight: 22, fontWeight: '600', marginTop: 2 },
  seal: { borderRadius: 4, padding: 16, marginTop: 18, gap: 12 },
  sealHead: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  sealName: { flex: 1, fontSize: 24, lineHeight: 29, fontWeight: '900' },
  story: { fontSize: 16, lineHeight: 24 },
  gap: { marginTop: 22 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingTop: 10 },
  badgeName: { flex: 1, fontSize: 16.5, fontWeight: '700' },
  foot: { paddingTop: 10, gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
});
