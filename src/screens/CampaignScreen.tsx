import React, { useCallback, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import AppIcon from '../components/AppIcon';
import { useStageLauncher } from '../components/useStageLauncher';
import { formatYear, getEraLabel } from '../constants/game';
import { INK, eraLook } from '../constants/eras';
import {
  CHAPTERS, MAX_CAMPAIGN_STARS, chapterStages, chapterStars, getProgress, isChapterSealed, isExpeditionUnlocked,
  isStageUnlocked, nextWeekStart, sealsCount, totalStars, weeklyExpedition, type StageDef, type StageProgress,
} from '../services/campaignService';
import { Text } from '../ui/Text';
import Decor from '../ui/Decor';
import { Seal, Stars, TextLink } from '../ui/kit';

/**
 * Carte de la campagne « La Grande Frise » : prologue, sceaux réunis,
 * expédition de la semaine, puis les sept chapitres (un par époque) et
 * leurs quatre étapes. Le chapitre en cours est déplié.
 */
export default function CampaignScreen() {
  const { colors } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { launch } = useStageLauncher();
  const [progress, setProgress] = useState<Map<string, StageProgress>>(new Map());
  const [open, setOpen] = useState<string | null>(null);
  const [showPrologue, setShowPrologue] = useState(false);

  useFocusEffect(useCallback(() => {
    getProgress().then((p) => {
      setProgress(p);
      // Chapitre ouvert par défaut : le premier non scellé (ou le dernier).
      setOpen((cur) => cur ?? (CHAPTERS.find((c) => !isChapterSealed(c.key, p))?.key ?? CHAPTERS[CHAPTERS.length - 1].key));
      setShowPrologue((cur) => cur || p.size === 0);
    }).catch(() => {});
  }, []));

  const seals = sealsCount(progress);
  const stars = totalStars(progress);
  const expedition = weeklyExpedition();
  const expUnlocked = isExpeditionUnlocked(progress);
  const daysLeft = Math.max(1, Math.ceil((nextWeekStart().getTime() - Date.now()) / 86400000));

  const stageRow = (st: StageDef) => {
    const unlocked = isStageUnlocked(st, progress);
    const got = progress.get(st.id)?.stars ?? 0;
    return (
      <TouchableOpacity
        key={st.id}
        disabled={!unlocked}
        onPress={() => launch(st, { showStory: st.index === 1 && got === 0 && !st.id.startsWith('w:') })}
        activeOpacity={0.7}
        style={[styles.stage, { borderTopColor: colors.border }]}
        accessibilityRole="button"
        accessibilityState={{ disabled: !unlocked }}
      >
        <View style={[styles.num, { backgroundColor: unlocked ? colors.text : colors.surface }]}>
          {unlocked
            ? <Text style={[styles.numTxt, { color: colors.background }]} maxFontSizeMultiplier={1.2}>{st.index}</Text>
            : <AppIcon name="lock-closed" size={16} color={colors.textDim} />}
        </View>
        <View style={styles.flex}>
          <Text style={[styles.stageName, { color: unlocked ? colors.text : colors.textDim }]}>{t(`campaign.kinds.${st.kind}.name`)}</Text>
          <Text style={[styles.small, { color: colors.textDim }]}>{t(`campaign.kinds.${st.kind}.short`, { n: st.count })}</Text>
        </View>
        {unlocked && <Stars n={got} label={t('campaign.starsA11y', { n: got })} />}
      </TouchableOpacity>
    );
  };

  const weekLook = eraLook(expedition.chapter.key);
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
      <View style={[styles.inner, styles.intro]}>
        <Text style={[styles.count, { color: colors.text }]}>
          {t('campaign.sealsProgress', { n: seals, total: CHAPTERS.length })}, {t('campaign.starsProgress', { n: stars, total: MAX_CAMPAIGN_STARS })}
        </Text>
        {showPrologue
          ? <Text style={[styles.story, { color: colors.text }]}>{seals === CHAPTERS.length ? t('campaign.epilogue') : t('campaign.prologue')}</Text>
          : <TextLink label={t('campaign.prologueTitle')} onPress={() => setShowPrologue(true)} />}
      </View>

      {/* Expédition de la semaine. */}
      {expUnlocked ? (
        <View>
          <View style={{ backgroundColor: weekLook.sky }}>
            <View style={[styles.inner, styles.band]}>
              <View style={styles.flex}>
                <Text style={styles.over}>{t('campaign.expeditionTitle')}, {t('campaign.daysLeft', { n: daysLeft })}</Text>
                <Text style={styles.title}>{getEraLabel(expedition.chapter.key)}</Text>
                <Text style={styles.over}>{formatYear(expedition.focusMin)} – {formatYear(expedition.focusMax)}</Text>
              </View>
            </View>
          </View>
          <View style={styles.inner}>{expedition.stages.map(stageRow)}</View>
        </View>
      ) : (
        <View style={[styles.inner, styles.lockedWeek]}>
          <AppIcon name="lock-closed" size={17} color={colors.textDim} />
          <Text style={[styles.small, styles.flex, { color: colors.textDim }]}>{t('campaign.expeditionTitle')}. {t('campaign.expeditionLocked')}</Text>
        </View>
      )}

      {/* Les sept chapitres, aux couleurs de leur époque. */}
      {CHAPTERS.map((ch, i) => {
        // Seul le prochain chapitre fermé dit comment l'ouvrir.
        const isNext = i > 0 && isStageUnlocked(chapterStages(CHAPTERS[i - 1])[0], progress);
        const unlocked = isStageUnlocked(chapterStages(ch)[0], progress);
        const sealed = isChapterSealed(ch.key, progress);
        const isOpen = open === ch.key && unlocked;
        const look = eraLook(ch.key);
        return (
          <View key={ch.key}>
            <TouchableOpacity
              style={{ backgroundColor: unlocked ? look.sky : colors.surface }}
              onPress={() => setOpen(isOpen ? null : ch.key)}
              disabled={!unlocked}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen, disabled: !unlocked }}
            >
              <View style={[styles.inner, styles.band]}>
                <View style={styles.flex}>
                  <Text style={[styles.over, !unlocked && { color: colors.textDim }]}>{getEraLabel(ch.key)}</Text>
                  <Text style={[styles.title, !unlocked && { color: colors.textDim }]}>{t(`campaign.chapters.${ch.key}.title`)}</Text>
                  {(unlocked || isNext) && (
                    <Text style={[styles.over, !unlocked && { color: colors.textDim }]}>
                      {sealed
                        ? t('campaign.sealedLine', { seal: t(`campaign.chapters.${ch.key}.seal`) })
                        : unlocked ? t('campaign.chapterStars', { n: chapterStars(ch.key, progress) }) : t('campaign.lockedChapter')}
                    </Text>
                  )}
                </View>
                {unlocked
                  ? <Seal era={look.key} won={sealed} size={62} />
                  : <AppIcon name="lock-closed" size={22} color={colors.textDim} />}
              </View>
              {isOpen && <Decor era={look.key} height={96} style={styles.decor} />}
            </TouchableOpacity>
            {isOpen && (
              <View style={[styles.inner, styles.chapter]}>
                <Text style={[styles.story, styles.chapterIntro, { color: colors.text }]}>{t(`campaign.chapters.${ch.key}.intro`)}</Text>
                {chapterStages(ch).map(stageRow)}
              </View>
            )}
            <View style={{ height: 3, backgroundColor: colors.background }} />
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 },
  intro: { paddingTop: 4, paddingBottom: 16, gap: 8 },
  count: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  story: { fontSize: 16, lineHeight: 24 },
  chapterIntro: { marginBottom: 12 },
  band: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  over: { color: INK, fontSize: 14.5, lineHeight: 19, fontWeight: '600' },
  title: { color: INK, fontSize: 22, lineHeight: 27, fontWeight: '800', marginVertical: 2 },
  decor: { height: 96 },
  chapter: { paddingTop: 14, paddingBottom: 12 },
  lockedWeek: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 16 },
  stage: { flexDirection: 'row', alignItems: 'center', gap: 13, borderTopWidth: 1, minHeight: 66, paddingVertical: 8 },
  num: { width: 38, height: 38, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  numTxt: { fontSize: 18, fontWeight: '800' },
  stageName: { fontSize: 16.5, fontWeight: '700' },
  small: { fontSize: 14, lineHeight: 19 },
});
