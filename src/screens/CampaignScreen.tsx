import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import AppIcon, { IconBadge } from '../components/AppIcon';
import { formatYear, getEraLabel } from '../constants/game';
import {
  CHAPTERS, chapterStages, getProgress, isStageUnlocked, isChapterSealed, chapterStars, sealsCount,
  totalStars, MAX_CAMPAIGN_STARS, weeklyExpedition, isExpeditionUnlocked, nextWeekStart,
  type StageProgress, type StageDef,
} from '../services/campaignService';
import { useStageLauncher, STAGE_ICONS } from '../components/useStageLauncher';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

/**
 * Carte de la campagne « La Grande Frise » : prologue, sceaux réunis,
 * expédition de la semaine, puis les sept chapitres (un par époque) et
 * leurs quatre étapes. Le chapitre en cours est déplié.
 */
export default function CampaignScreen() {
  const { colors } = useTheme();
  const t = useT();
  const { language } = useLanguage();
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

  const starRow = (n: number, size = 14, color = '#E0A800') => (
    <View style={styles.starRow}>
      {[0, 1, 2].map((i) => (
        <AppIcon key={i} name={i < n ? 'star' : 'star-outline'} size={size} color={i < n ? color : colors.border} />
      ))}
    </View>
  );

  const stageRow = (st: StageDef, accent: string) => {
    const unlocked = isStageUnlocked(st, progress);
    const got = progress.get(st.id)?.stars ?? 0;
    return (
      <TouchableOpacity
        key={st.id}
        disabled={!unlocked}
        onPress={() => launch(st, { showStory: st.index === 1 && got === 0 && !st.id.startsWith('w:') })}
        activeOpacity={0.75}
        style={[styles.stageRow, { borderColor: colors.border, backgroundColor: colors.background, opacity: unlocked ? 1 : 0.5 }]}
        accessibilityRole="button"
        accessibilityState={{ disabled: !unlocked }}
      >
        <IconBadge name={unlocked ? STAGE_ICONS[st.kind] : 'lock-closed'} color={unlocked ? accent : colors.textDim} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.stageName, { color: colors.text }]}>
            {st.index}. {t(`campaign.kinds.${st.kind}.name`)}
          </Text>
          <Text style={[styles.stageSub, { color: colors.textDim }]} numberOfLines={1}>
            {unlocked ? t(`campaign.kinds.${st.kind}.short`, { n: st.count }) : t('campaign.lockedStage')}
          </Text>
        </View>
        {unlocked && starRow(got)}
      </TouchableOpacity>
    );
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.scroll}>
      {/* Prologue + sceaux */}
      <View style={[styles.hero, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TouchableOpacity onPress={() => setShowPrologue((v) => !v)} activeOpacity={0.8} style={styles.heroHead} accessibilityRole="button">
          <IconBadge name="book" color={colors.primary} size={44} filled />
          <View style={{ flex: 1 }}>
            <Text style={[styles.heroTitle, { color: colors.text }]}>{t('campaign.prologueTitle')}</Text>
            <Text style={[styles.heroSub, { color: colors.textDim }]}>
              {t('campaign.sealsProgress', { n: seals, total: CHAPTERS.length })} · {t('campaign.starsProgress', { n: stars, total: MAX_CAMPAIGN_STARS })}
            </Text>
          </View>
          <AppIcon name={showPrologue ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textDim} />
        </TouchableOpacity>
        {showPrologue && (
          <Text style={[styles.story, { color: colors.text }]}>{seals === CHAPTERS.length ? t('campaign.epilogue') : t('campaign.prologue')}</Text>
        )}
        <View style={styles.sealsRow}>
          {CHAPTERS.map((c) => {
            const got = isChapterSealed(c.key, progress);
            return (
              <View key={c.key} accessible accessibilityLabel={`${getEraLabel(c.key)} : ${got ? t('campaign.sealGot') : t('campaign.sealMissing')}`}>
                <IconBadge name={c.icon} color={got ? c.color : colors.border} size={36} filled={got} />
              </View>
            );
          })}
        </View>
      </View>

      {/* Expédition de la semaine */}
      <View style={[styles.expedition, { backgroundColor: colors.surface, borderColor: expUnlocked ? expedition.chapter.color : colors.border }]}>
        <View style={styles.expHead}>
          <IconBadge name={expUnlocked ? 'compass' : 'lock-closed'} color={expUnlocked ? expedition.chapter.color : colors.textDim} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.expTitle, { color: colors.text }]}>{t('campaign.expeditionTitle')}</Text>
            <Text style={[styles.expSub, { color: colors.textDim }]}>
              {expUnlocked
                ? `${getEraLabel(expedition.chapter.key)} · ${formatYear(expedition.focusMin)} – ${formatYear(expedition.focusMax)}`
                : t('campaign.expeditionLocked')}
            </Text>
          </View>
          {expUnlocked && (
            <Text style={[styles.expDays, { color: expedition.chapter.color }]}>{t('campaign.daysLeft', { n: daysLeft })}</Text>
          )}
        </View>
        {expUnlocked && (
          <>
            <Text style={[styles.expBody, { color: colors.textDim }]}>{t('campaign.expeditionBody')}</Text>
            {expedition.stages.map((st) => stageRow(st, expedition.chapter.color))}
          </>
        )}
      </View>

      {/* Chapitres */}
      {CHAPTERS.map((ch, i) => {
        const first = chapterStages(ch)[0];
        const unlocked = isStageUnlocked(first, progress);
        const sealed = isChapterSealed(ch.key, progress);
        const isOpen = open === ch.key && unlocked;
        return (
          <View key={ch.key} style={[styles.chapter, { backgroundColor: colors.surface, borderColor: colors.border, borderLeftColor: unlocked ? ch.color : colors.border }]}>
            <TouchableOpacity
              style={styles.chapterHead}
              onPress={() => unlocked && setOpen(isOpen ? null : ch.key)}
              activeOpacity={unlocked ? 0.75 : 1}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen, disabled: !unlocked }}
            >
              <IconBadge name={unlocked ? ch.icon : 'lock-closed'} color={unlocked ? ch.color : colors.textDim} size={44} filled={sealed} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.chapterOver, { color: unlocked ? ch.color : colors.textDim }]}>
                  {t('campaign.chapter', { n: ROMAN[i] })} · {formatYear(ch.yearMin)} – {formatYear(ch.yearMax)}
                </Text>
                <Text style={[styles.chapterTitle, { color: unlocked ? colors.text : colors.textDim }]}>
                  {t(`campaign.chapters.${ch.key}.title`)}
                </Text>
                <Text style={[styles.chapterSub, { color: colors.textDim }]}>
                  {unlocked
                    ? (sealed ? t('campaign.sealedLine', { seal: t(`campaign.chapters.${ch.key}.seal`) }) : t('campaign.chapterStars', { n: chapterStars(ch.key, progress) }))
                    : t('campaign.lockedChapter')}
                </Text>
              </View>
              {unlocked && <AppIcon name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textDim} />}
            </TouchableOpacity>
            {isOpen && (
              <View style={styles.chapterBody}>
                <Text style={[styles.story, { color: colors.text }]}>{t(`campaign.chapters.${ch.key}.intro`)}</Text>
                {chapterStages(ch).map((st) => stageRow(st, ch.color))}
              </View>
            )}
          </View>
        );
      })}
      <Text style={[styles.footer, { color: colors.textDim }]}>{t('campaign.footer', { lang: language.toUpperCase() })}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 12, paddingBottom: 40, width: '100%', maxWidth: 680, alignSelf: 'center' },
  hero: { borderRadius: 18, borderWidth: 1, padding: 14, gap: 12 },
  heroHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroTitle: { fontSize: 18, fontWeight: '800' },
  heroSub: { fontSize: 12, marginTop: 2 },
  story: { fontSize: 14, lineHeight: 21, fontStyle: 'italic' },
  sealsRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  expedition: { borderRadius: 18, borderWidth: 1.5, padding: 14, gap: 10 },
  expHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  expTitle: { fontSize: 16, fontWeight: '800' },
  expSub: { fontSize: 12, marginTop: 2 },
  expDays: { fontSize: 12, fontWeight: '700' },
  expBody: { fontSize: 13, lineHeight: 19 },
  chapter: { borderRadius: 16, borderWidth: 1, borderLeftWidth: 5, overflow: 'hidden' },
  chapterHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  chapterOver: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  chapterTitle: { fontSize: 17, fontWeight: '800', marginTop: 2 },
  chapterSub: { fontSize: 12, marginTop: 2 },
  chapterBody: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  stageRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, borderWidth: 1, padding: 10 },
  stageName: { fontSize: 15, fontWeight: '700' },
  stageSub: { fontSize: 12, marginTop: 2 },
  starRow: { flexDirection: 'row', gap: 2 },
  footer: { fontSize: 11, textAlign: 'center', marginTop: 4, lineHeight: 16 },
});
