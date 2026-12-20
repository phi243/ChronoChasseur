import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import AppIcon, { IconBadge } from '../components/AppIcon';
import {
  getTutorialDone, resetTutorialProgress, setOnboardingCompleted, setTutorialBannerHidden,
} from '../services/settingsService';
import { CHAPTERS, type Chapter, type PracticeKind } from '../tutorial/tours';
import { useTutorial } from '../tutorial/TutorialContext';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * Tutoriel : huit chapitres à faire dans l'ordre que l'on veut, et à
 * reprendre plus tard.
 *   - Visite guidée : l'app montre directement, sur les vrais écrans, où
 *     toucher pour obtenir quoi.
 *   - Entraînement : une partie courte du jeu, avec des conseils au bon moment.
 * La progression (« 3 / 8 ») est gardée sur le téléphone ; l'accueil la
 * rappelle tant que tout n'est pas terminé.
 *
 * Au premier lancement (route « Onboarding »), l'écran ajoute un mot
 * d'accueil et permet de passer directement au jeu.
 */
export default function TutorialScreen() {
  const { colors, theme } = useTheme();
  const t = useT();
  const dialog = useDialog();
  const navigation = useNavigation<Nav>();
  const route = useRoute();
  const tutorial = useTutorial();
  const firstRun = route.name === 'Onboarding';
  const [done, setDone] = useState<string[]>(getTutorialDone());

  useFocusEffect(useCallback(() => { setDone(getTutorialDone()); }, []));

  const total = CHAPTERS.length;
  const doneCount = CHAPTERS.filter((c) => done.includes(c.id)).length;
  const nextChapter = CHAPTERS.find((c) => !done.includes(c.id)) ?? null;
  const pct = total > 0 ? doneCount / total : 0;

  /** Au premier lancement, l'accueil passe sous le tutoriel (retour, fin de partie). */
  const leaveFirstRun = async () => {
    if (firstRun) await setOnboardingCompleted(true);
  };

  const startTour = async (tourId: string) => {
    await leaveFirstRun();
    if (firstRun) navigation.reset({ index: 0, routes: [{ name: 'Accueil' }] });
    else navigation.navigate('Accueil');
    // Laisse l'accueil s'afficher avant de montrer ses éléments.
    setTimeout(() => tutorial.start(tourId), 450);
  };

  const startPractice = async (kind: PracticeKind) => {
    await leaveFirstRun();
    const target = kind === 'classic'
      ? { name: 'Jeu' as const, params: { mode: 'libre', practice: true } }
      : kind === 'avantapres'
        ? { name: 'AvantApres' as const, params: { practice: true } }
        : kind === 'frise'
          ? { name: 'Frise' as const, params: { practice: true } }
          : { name: 'ImageJeu' as const, params: { mode: 'img_epoque' as const, players: 1 as const, practice: true } };
    // Fin de l'entraînement : retour au tutoriel (posé sur l'accueil au premier lancement).
    if (firstRun) navigation.reset({ index: 2, routes: [{ name: 'Accueil' }, { name: 'Tutoriel' }, target] });
    else navigation.navigate(target as any);
  };

  /** Action principale d'un chapitre : l'entraînement s'il y en a un, sinon la visite. */
  const openChapter = (c: Chapter) => {
    if (c.tour && (!c.practice || c.id === 'gallery')) startTour(c.tour);
    else if (c.practice) startPractice(c.practice);
  };

  const skip = async () => {
    await leaveFirstRun();
    navigation.reset({ index: 0, routes: [{ name: 'Accueil' }] });
  };

  const restart = async () => {
    const ok = await dialog.confirm({
      icon: 'refresh', title: t('tutorial.restartTitle'), message: t('tutorial.restartBody'),
      confirmText: t('tutorial.restartCta'),
    });
    if (!ok) return;
    await resetTutorialProgress();
    await setTutorialBannerHidden(false);
    setDone([]);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={firstRun ? ['top', 'bottom'] : ['bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ScrollView contentContainerStyle={styles.scroll}>
        {firstRun && (
          <View style={styles.welcome}>
            <View style={[styles.bubble, { backgroundColor: colors.primaryFill + '14', borderColor: colors.primary }]}>
              <AppIcon name="hourglass-outline" size={44} color={colors.primary} />
            </View>
            <Text style={[styles.welcomeTitle, { color: colors.text }]}>{t('tutorial.welcomeTitle')}</Text>
            <Text style={[styles.welcomeBody, { color: colors.textDim }]}>{t('tutorial.welcomeBody')}</Text>
          </View>
        )}

        {/* Progression */}
        <View style={[styles.progressCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.progressHead}>
            <Text style={[styles.progressTitle, { color: colors.text }]}>{t('tutorial.progressTitle')}</Text>
            <Text style={[styles.progressCount, { color: colors.primary }]}>{doneCount} / {total}</Text>
          </View>
          <View style={[styles.track, { backgroundColor: colors.border }]}>
            <View style={[styles.fill, { backgroundColor: colors.primaryFill, width: `${Math.round(pct * 100)}%` }]} />
          </View>
          {/* Jalons : un segment par chapitre */}
          <View style={styles.milestones}>
            {CHAPTERS.map((c) => (
              <View key={c.id} style={[styles.milestone, { backgroundColor: done.includes(c.id) ? c.color : colors.border }]} />
            ))}
          </View>
          <Text style={[styles.progressSub, { color: colors.textDim }]}>
            {nextChapter
              ? t('tutorial.remaining', { n: total - doneCount })
              : t('tutorial.allDone')}
          </Text>
          {nextChapter ? (
            <TouchableOpacity
              style={[styles.resumeBtn, { backgroundColor: colors.primaryFill }]}
              onPress={() => openChapter(nextChapter)}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Text style={styles.resumeTxt} numberOfLines={1}>
                {doneCount === 0
                  ? t('tutorial.startWith', { chapter: t(`tutorial.chapters.${nextChapter.id}.title`) })
                  : t('tutorial.resumeWith', { chapter: t(`tutorial.chapters.${nextChapter.id}.title`) })}
              </Text>
              <AppIcon name="arrow-forward" size={18} color="#fff" />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Chapitres */}
        {CHAPTERS.map((c, i) => {
          const isDone = done.includes(c.id);
          return (
            <View key={c.id} style={[styles.chapter, { backgroundColor: colors.surface, borderColor: isDone ? c.color : colors.border }]}>
              <TouchableOpacity style={styles.chapterHead} onPress={() => openChapter(c)} activeOpacity={0.8} accessibilityRole="button">
                <IconBadge name={isDone ? 'checkmark' : c.icon} color={c.color} size={44} filled={isDone} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.chapterOver, { color: isDone ? c.color : colors.textDim }]}>
                    {t('tutorial.chapterN', { n: i + 1 })} · {isDone ? t('tutorial.statusDone') : t('tutorial.statusTodo')}
                  </Text>
                  <Text style={[styles.chapterTitle, { color: colors.text }]}>{t(`tutorial.chapters.${c.id}.title`)}</Text>
                  <Text style={[styles.chapterDesc, { color: colors.textDim }]}>{t(`tutorial.chapters.${c.id}.desc`)}</Text>
                </View>
              </TouchableOpacity>
              <View style={styles.actions}>
                {c.tour && (
                  <TouchableOpacity
                    style={[styles.actionBtn, { borderColor: c.color }]}
                    onPress={() => startTour(c.tour!)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                  >
                    <AppIcon name="navigate-outline" size={15} color={c.color} />
                    <Text style={[styles.actionTxt, { color: c.color }]}>{t('tutorial.tourCta')}</Text>
                  </TouchableOpacity>
                )}
                {c.practice && (
                  <TouchableOpacity
                    style={[styles.actionBtn, { borderColor: c.color }]}
                    onPress={() => startPractice(c.practice!)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                  >
                    <AppIcon name="play-outline" size={15} color={c.color} />
                    <Text style={[styles.actionTxt, { color: c.color }]}>{t('tutorial.practiceCta')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })}

        {firstRun ? (
          <TouchableOpacity onPress={skip} style={styles.linkBtn} activeOpacity={0.7} accessibilityRole="button">
            <Text style={[styles.linkTxt, { color: colors.textDim }]}>{t('tutorial.later')}</Text>
          </TouchableOpacity>
        ) : doneCount > 0 ? (
          <TouchableOpacity onPress={restart} style={styles.linkBtn} activeOpacity={0.7} accessibilityRole="button">
            <Text style={[styles.linkTxt, { color: colors.textDim }]}>{t('tutorial.restartCta')}</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 720, alignSelf: 'center' },
  welcome: { alignItems: 'center', paddingTop: 8, paddingBottom: 4 },
  bubble: { width: 92, height: 92, borderRadius: 46, borderWidth: 1, justifyContent: 'center', alignItems: 'center', marginBottom: 14 },
  welcomeTitle: { fontSize: 23, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  welcomeBody: { fontSize: 14, lineHeight: 20, textAlign: 'center', paddingHorizontal: 8 },
  progressCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressTitle: { fontSize: 16, fontWeight: '800' },
  progressCount: { fontSize: 18, fontWeight: '800' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  milestones: { flexDirection: 'row', gap: 5 },
  milestone: { flex: 1, height: 5, borderRadius: 3 },
  progressSub: { fontSize: 13, lineHeight: 18 },
  resumeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 13, paddingHorizontal: 14 },
  resumeTxt: { color: '#fff', fontSize: 15, fontWeight: '800', flexShrink: 1 },
  chapter: { borderRadius: 16, borderWidth: 1.5, padding: 12, gap: 10 },
  chapterHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chapterOver: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  chapterTitle: { fontSize: 16, fontWeight: '800', marginTop: 2 },
  chapterDesc: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
  actionTxt: { fontSize: 13, fontWeight: '800' },
  linkBtn: { alignItems: 'center', padding: 14 },
  linkTxt: { fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
});
