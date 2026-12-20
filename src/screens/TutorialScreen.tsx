import React, { useCallback, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import { ERA_LOOKS, INK, eraLook } from '../constants/eras';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';
import Decor from '../ui/Decor';
import { Button, Chip, Gauge, TextLink } from '../ui/kit';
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
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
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
      title: t('tutorial.restartTitle'), message: t('tutorial.restartBody'),
      confirmText: t('tutorial.restartCta'),
    });
    if (!ok) return;
    await resetTutorialProgress();
    await setTutorialBannerHidden(false);
    setDone([]);
  };

  const look = eraLook('lumieres');
  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
        {firstRun && (
          <View style={{ backgroundColor: look.sky, paddingTop: insets.top + 22 }}>
            <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
            <View style={styles.inner}>
              <Text style={styles.welcome} accessibilityRole="header">{t('tutorial.welcomeTitle')}</Text>
              <Text style={styles.welcomeTxt}>{t('tutorial.welcomeBody')}</Text>
            </View>
            <Decor era={look.key} height={150} style={styles.decor} />
          </View>
        )}

        <View style={styles.inner}>
          <View style={styles.head}>
            <Text style={[styles.count, { color: colors.text }]}>
              {nextChapter ? t('tutorial.progressSub', { n: doneCount, total }) : t('tutorial.allDone')}
            </Text>
            <Gauge value={doneCount / total} style={styles.gauge} />
          </View>

          {CHAPTERS.map((c, i) => {
            const isDone = done.includes(c.id);
            return (
              <View key={c.id} style={[styles.chapter, { borderBottomColor: colors.border }]}>
                <TouchableOpacity
                  style={styles.row}
                  onPress={() => openChapter(c)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`${t(`tutorial.chapters.${c.id}.title`)}, ${t(isDone ? 'tutorial.statusDone' : 'tutorial.statusTodo')}`}
                >
                  <View style={[styles.num, { backgroundColor: isDone ? ERA_LOOKS[i % ERA_LOOKS.length].sky : colors.surface }]}>
                    {isDone ? <Glyph name="check" size={20} color={INK} /> : <Text style={[styles.numTxt, { color: colors.text }]} maxFontSizeMultiplier={1.2}>{i + 1}</Text>}
                  </View>
                  <Text style={[styles.title, { color: colors.text }]}>{t(`tutorial.chapters.${c.id}.title`)}</Text>
                </TouchableOpacity>
                {c.tour && <Chip label={t('tutorial.tourCta')} onPress={() => startTour(c.tour!)} />}
                {c.practice && <Chip label={t('tutorial.practiceCta')} onPress={() => startPractice(c.practice!)} />}
              </View>
            );
          })}
          {!firstRun && doneCount > 0 && <TextLink label={t('tutorial.restartCta')} onPress={restart} style={styles.restart} />}
        </View>
      </ScrollView>

      {(nextChapter || firstRun) && (
        <View style={[styles.inner, styles.foot, { paddingBottom: insets.bottom + 14 }]}>
          {firstRun && <Button big kind="soft" label={t('tutorial.later')} onPress={skip} style={styles.flex} />}
          {nextChapter && (
            <Button big label={t(doneCount === 0 ? 'tutorial.start' : 'tutorial.resume')} onPress={() => openChapter(nextChapter)} style={styles.flex} />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 },
  welcome: { color: INK, fontSize: 29, lineHeight: 35, fontWeight: '900', letterSpacing: -0.6 },
  welcomeTxt: { color: INK, fontSize: 16.5, lineHeight: 23, fontWeight: '600', marginTop: 10 },
  decor: { height: 150, marginTop: 8 },
  head: { paddingTop: 14, paddingBottom: 8 },
  count: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  gauge: { marginTop: 9 },
  chapter: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, borderBottomWidth: 1, paddingVertical: 11 },
  row: { flexGrow: 1, flexShrink: 1, flexBasis: 150, flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 44 },
  num: { width: 40, height: 40, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  numTxt: { fontSize: 18, fontWeight: '800' },
  title: { flex: 1, fontSize: 16.5, lineHeight: 21, fontWeight: '700' },
  restart: { marginTop: 18 },
  foot: { flexDirection: 'row', gap: 10, paddingTop: 10 },
});
