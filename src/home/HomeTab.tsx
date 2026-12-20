import React from 'react';
import { View, Image, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { getEraLabel } from '../constants/game';
import { ERA_LOOKS, INK, eraLook } from '../constants/eras';
import { gameArt } from '../constants/gameArt';
import { modeInfo } from '../constants/modes';
import { CHAPTERS, weeklyExpedition, type StageDef } from '../services/campaignService';
import { DAILY_CHALLENGE_SIZE } from '../services/wikiEventsService';
import type { HomeDecor, LaunchMemory } from '../services/settingsService';
import { describeFilters } from '../utils/gameFilters';
import { TutorialTarget } from '../tutorial/TutorialContext';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';
import Decor from '../ui/Decor';
import { Button, Gauge, Heading, Seal } from '../ui/kit';

/** Époque à l'affiche : celle du joueur, ou une nouvelle chaque jour. */
export function posterEra(choice: HomeDecor, now: Date = new Date()) {
  if (choice !== 'daily') return eraLook(choice);
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
  return ERA_LOOKS[((day % ERA_LOOKS.length) + ERA_LOOKS.length) % ERA_LOOKS.length];
}

export interface HomeData {
  dailyDone: boolean;
  dailyPlayed: number;
  next: StageDef | null;
  seals: number;
  stars: number;
  expedition: boolean;
  due: number;
  launches: LaunchMemory;
  tutorialDone: number;
  tutorialTotal: number;
  showTutorial: boolean;
}

/** Accueil : le défi du jour à l'affiche, la campagne, et de quoi reprendre. */
export default function HomeTab({ data, decor, top, onDaily, onRanking, onCampaign, onContinue, onReview, onReplay, onTutorial, onHideTutorial }: {
  data: HomeData;
  decor: HomeDecor;
  top: number;
  onDaily: () => void;
  onRanking: () => void;
  onCampaign: () => void;
  onContinue: () => void;
  onReview: () => void;
  onReplay: () => void;
  onTutorial: () => void;
  onHideTutorial: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const { height, fontScale } = useWindowDimensions();
  const look = posterEra(decor);
  const scene = Math.round(Math.max(110, Math.min(240, (height / Math.max(1, fontScale)) * 0.2)));
  const date = new Date().toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'long' });

  const daily = data.dailyDone
    ? { line: t('home.dailyDoneLine'), cta: null }
    : data.dailyPlayed > 0
      ? { line: t('play.dailyResumeSub', { n: Math.min(data.dailyPlayed + 1, DAILY_CHALLENGE_SIZE), total: DAILY_CHALLENGE_SIZE }), cta: t('pause.resume') }
      : { line: t('home.modeDailySub'), cta: t('launch.play') };

  const nextLook = data.next ? eraLook(data.next.chapter) : null;
  const last = data.launches.last;
  const lastChoice = last ? data.launches.games[last] : null;
  const lastInfo = last && lastChoice
    ? [
      t(modeInfo(last).labelKey),
      describeFilters(lastChoice.filters, t),
      lastChoice.who === 'solo' ? '' : t(`launch.${lastChoice.who}`),
    ].filter(Boolean).join(', ')
    : null;

  return (
    <>
      {/* Défi du jour : les textes sont sur le ciel, le paysage est en dessous. */}
      <TutorialTarget id="home.daily">
        <View style={{ backgroundColor: look.sky, paddingTop: top + 14 }}>
          <View style={styles.inner}>
            <Text style={styles.date}>{date.charAt(0).toUpperCase() + date.slice(1)}</Text>
            <Text style={styles.title} accessibilityRole="header">{t('home.dailyTitle')}</Text>
            <Text style={styles.line}>{daily.line}</Text>
          </View>
          <Decor era={look.key} height={scene} style={{ height: scene, marginTop: 6 }} />
          <View style={{ backgroundColor: look.ground }}>
            <View style={[styles.inner, styles.heroBtns]}>
              {daily.cta && <Button big kind="ink" label={daily.cta} onPress={onDaily} style={styles.grow} />}
              <Button big kind="white" label={t('home.ranking')} onPress={onRanking} style={styles.grow} />
            </View>
          </View>
        </View>
      </TutorialTarget>

      {data.showTutorial && (
        <View style={[styles.tutorial, { backgroundColor: colors.surface }]}>
          <TouchableOpacity style={[styles.inner, styles.tutorialMain]} onPress={onTutorial} activeOpacity={0.7} accessibilityRole="button">
            <View style={styles.grow}>
              <Text style={[styles.strong, { color: colors.text }]}>{t('tutorial.bannerTitle', { n: data.tutorialDone, total: data.tutorialTotal })}</Text>
              <Gauge value={data.tutorialDone / data.tutorialTotal} height={7} style={styles.gauge} />
            </View>
            <TouchableOpacity onPress={onHideTutorial} hitSlop={12} style={styles.hide} accessibilityRole="button" accessibilityLabel={t('tutorial.bannerHide')}>
              <Glyph name="close" size={18} color={colors.text} />
            </TouchableOpacity>
          </TouchableOpacity>
        </View>
      )}

      {/* Campagne : où l'on en est dans la Grande Frise. */}
      <TutorialTarget id="home.campaign">
        <View style={[styles.inner, styles.block]}>
          <Heading right={t('campaign.sealsProgress', { n: data.seals, total: CHAPTERS.length })}>{t('campaign.title')}</Heading>
        </View>
        <TouchableOpacity onPress={onCampaign} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={t('campaign.openMap')} style={styles.bands}>
          {ERA_LOOKS.map((e, i) => {
            const won = i < data.seals;
            const here = e.key === nextLook?.key;
            return (
              <View key={e.key} style={{ flex: here ? 2.4 : 1 }}>
                <Decor era={e.key} mini height={here ? 60 : 56} style={[styles.band, !won && !here && styles.later]} />
                {won && <View style={styles.bandSeal}><Seal era={e.key} won size={36} /></View>}
              </View>
            );
          })}
        </TouchableOpacity>
        <View style={[styles.inner, styles.next]}>
          <View style={styles.grow}>
            <Text style={[styles.strong, { color: colors.text }]}>
              {data.next
                ? t('campaign.stageOf', { era: getEraLabel(data.next.chapter), n: data.next.index, total: 4 })
                : t('campaign.finished')}
            </Text>
            {data.next && <Text style={[styles.small, { color: colors.textDim }]}>{t(`campaign.kinds.${data.next.kind}.name`)}</Text>}
            {data.expedition && (
              <Text style={[styles.small, { color: colors.textDim }]}>
                {t('campaign.expeditionHint', { era: getEraLabel(weeklyExpedition().chapter.key) })}
              </Text>
            )}
          </View>
          <Button label={data.next ? t(data.stars === 0 ? 'campaign.begin' : 'common.continue') : t('campaign.openMap')} onPress={onContinue} />
        </View>
      </TutorialTarget>

      <View style={[styles.inner, styles.tiles]}>
        <TutorialTarget id="home.review" style={styles.grow}>
          <Tile title={t('home.modeReview')} info={data.due > 0 ? t('learn.reviewDue', { n: data.due }) : t('learn.reviewNone')} art={gameArt('marathon').art} onPress={onReview} />
        </TutorialTarget>
        {lastInfo && last && (
          <View style={styles.grow}>
            <Tile title={t('end.replay')} info={lastInfo} art={gameArt(last).art} onPress={onReplay} />
          </View>
        )}
      </View>
    </>
  );
}

function Tile({ title, info, art, onPress }: { title: string; info: string; art: number; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity style={[styles.tile, { backgroundColor: colors.surface }]} onPress={onPress} activeOpacity={0.75} accessibilityRole="button">
      <Text style={[styles.tileTitle, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.small, { color: colors.textDim }]}>{info}</Text>
      <Image source={art} style={styles.tileArt} resizeMode="contain" accessibilityElementsHidden importantForAccessibility="no" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 },
  grow: { flex: 1 },
  date: { color: INK, fontSize: 15, fontWeight: '700' },
  title: { color: INK, fontSize: 42, lineHeight: 44, fontWeight: '900', letterSpacing: -0.8, marginTop: 8, maxWidth: 340 },
  line: { color: INK, fontSize: 15.5, lineHeight: 21, fontWeight: '600', marginTop: 8 },
  heroBtns: { flexDirection: 'row', gap: 10, paddingBottom: 16, paddingTop: 2 },
  tutorial: { paddingVertical: 12 },
  tutorialMain: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  gauge: { marginTop: 7 },
  hide: { padding: 6 },
  strong: { fontSize: 16, lineHeight: 21, fontWeight: '700' },
  small: { fontSize: 14, lineHeight: 19 },
  block: { paddingTop: 20, paddingBottom: 10 },
  bands: { flexDirection: 'row', height: 88 },
  band: { height: 88 },
  later: { opacity: 0.45 },
  bandSeal: { position: 'absolute', left: 0, right: 0, bottom: 6, alignItems: 'center' },
  next: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 12 },
  tiles: { flexDirection: 'row', gap: 10, paddingTop: 20, paddingBottom: 24 },
  tile: { flex: 1, borderRadius: 4, padding: 13, minHeight: 142 },
  tileTitle: { fontSize: 16, fontWeight: '800' },
  tileArt: { width: 92, height: 69, alignSelf: 'flex-end', marginTop: 'auto', marginRight: -4, marginBottom: -4 },
});
