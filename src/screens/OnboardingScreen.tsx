import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, StatusBar,
  TouchableOpacity, Animated, ScrollView,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { setOnboardingCompleted } from '../services/settingsService';
import { calculateScore, formatYearSpan } from '../utils/scoring';
import { END_YEAR } from '../constants/game';

import AppIcon, { IconBadge, type IconName } from '../components/AppIcon';
/**
 * OnboardingScreen interactif (L9 Pack C)
 *
 * Mini-tutoriel actif où l'utilisateur joue une vraie carte ("Napoléon
 * Bonaparte", né en 1769) en choisissant un siècle puis une décennie sur
 * une frise simplifiée à boutons. Le but est d'expliquer le scoring (écart,
 * indices, streak) en faisant plutôt qu'en lisant.
 *
 * Étapes :
 *   0. Welcome (présentation rapide)
 *   1. Choisir un siècle parmi 8 (Antiquité → XXIᵉ)
 *   2. Choisir une décennie dans le siècle choisi
 *   3. Révélation du score + explication
 *   4. Choisir son 1ᵉʳ mode → navigation vers Jeu / Accueil
 *
 * Toutes les chaînes passent par useT() pour rester multi-langues.
 */

type Nav = NativeStackNavigationProp<RootStackParamList, 'Onboarding'>;

// Carte tutorielle : Napoléon Bonaparte (né le 15 août 1769)
const TUTORIAL_EVENT = {
  title: 'Napoléon Bonaparte',
  year: 1769,
  category: 'tutorial.categoryLeader',
  fact: 'tutorial.napoleonFact',
};

const CENTURY_OPTIONS = [
  // Tranches contiguës : aucune année entre -3000 et aujourd'hui n'est oubliée.
  { yearStart: -3000, yearEnd: 400,  labelKey: 'tutorial.centuryAntiquity' },
  { yearStart: 400,   yearEnd: 1100, labelKey: 'tutorial.centuryMedieval'  },
  { yearStart: 1100,  yearEnd: 1500, labelKey: 'tutorial.centuryLateMed'   },
  { yearStart: 1500, yearEnd: 1700, labelKey: 'tutorial.centuryRenaissance' },
  { yearStart: 1700, yearEnd: 1800, labelKey: 'tutorial.century18' },
  { yearStart: 1800, yearEnd: 1900, labelKey: 'tutorial.century19' },
  { yearStart: 1900, yearEnd: 2000, labelKey: 'tutorial.century20' },
  { yearStart: 2000, yearEnd: END_YEAR + 1, labelKey: 'tutorial.century21' },
];

function decadesIn(century: { yearStart: number; yearEnd: number }) {
  const out: number[] = [];
  // On affiche 10 décennies max pour ne pas surcharger.
  const span = century.yearEnd - century.yearStart;
  const step = span > 100 ? Math.ceil(span / 10) : 10;
  for (let y = century.yearStart; y < century.yearEnd; y += step) out.push(y);
  return out;
}

const FIRST_MODES = [
  { mode: 'marathon', color: '#1D9E75', icon: 'infinite' as IconName, titleKey: 'modes.marathon.name', descKey: 'home.modeMarathonSub' },
  { mode: 'sprint',   color: '#D85A30', icon: 'timer-outline' as IconName, titleKey: 'modes.sprint.name',   descKey: 'home.modeSprintSub'   },
  { mode: 'quotidien',color: '#534AB7', icon: 'calendar-outline' as IconName, titleKey: 'modes.daily.name',    descKey: 'home.modeDailySub'    },
];

export default function OnboardingScreen() {
  const { colors, theme } = useTheme();
  const t = useT();
  const navigation = useNavigation<Nav>();

  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [pickedCentury, setPickedCentury] = useState<typeof CENTURY_OPTIONS[0] | null>(null);
  const [pickedYear, setPickedYear] = useState<number | null>(null);
  const [revealScore, setRevealScore] = useState(0);
  const [revealEcart, setRevealEcart] = useState(0);

  const scoreAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (step === 3) {
      Animated.spring(scoreAnim, { toValue: 1, friction: 5, useNativeDriver: true }).start();
    } else {
      scoreAnim.setValue(0);
    }
  }, [step]);

  const onPickCentury = (c: typeof CENTURY_OPTIONS[0]) => {
    setPickedCentury(c);
    setStep(2);
  };

  const onPickYear = (y: number) => {
    setPickedYear(y);
    const ecart = Math.abs(y - TUTORIAL_EVENT.year);
    // Même barème que dans les vraies parties.
    const score = calculateScore(ecart);
    setRevealEcart(ecart);
    setRevealScore(score);
    setStep(3);
  };

  const finishOnboarding = async (chosenMode: string | null) => {
    await setOnboardingCompleted(true);
    // On repart d'une pile propre avec l'accueil en dessous : le bouton
    // « Accueil » de fin de partie et le retour Android y ramènent bien.
    navigation.reset({
      index: chosenMode ? 1 : 0,
      routes: chosenMode
        ? [{ name: 'Accueil' }, { name: 'Jeu', params: { mode: chosenMode } }]
        : [{ name: 'Accueil' }],
    });
  };

  // === Étape 0 : Welcome ===
  if (step === 0) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
        <View style={styles.welcomeWrap}>
          <View style={[styles.welcomeBubble, { backgroundColor: colors.primary + '14', borderColor: colors.primary }]}>
            <AppIcon name="hourglass-outline" size={56} color={colors.primary} />
          </View>
          <Text style={[styles.welcomeTitle, { color: colors.text }]}>{t('tutorial.welcomeTitle')}</Text>
          <Text style={[styles.welcomeBody, { color: colors.textDim }]}>{t('tutorial.welcomeBody')}</Text>
        </View>
        <View style={styles.footer}>
          <TouchableOpacity
            onPress={() => setStep(1)}
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnTxt}>{t('tutorial.startCta')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => finishOnboarding(null)}
            style={styles.skipBtn}
            activeOpacity={0.7}
          >
            <Text style={[styles.skipTxt, { color: colors.textDim }]}>{t('common.skip')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // === Étape 1 : Choisir un siècle ===
  if (step === 1) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <Text style={[styles.stepLabel, { color: colors.textDim }]}>{t('tutorial.step1Label')}</Text>
          <Text style={[styles.stepTitle, { color: colors.text }]}>{t('tutorial.step1Title')}</Text>

          {/* Carte évènement */}
          <View style={[styles.eventCard, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
            <Text style={[styles.eventCardCat, { color: colors.textDim }]}>{t(TUTORIAL_EVENT.category)}</Text>
            <Text style={[styles.eventCardTitle, { color: colors.text }]}>{TUTORIAL_EVENT.title}</Text>
            <Text style={[styles.eventCardHint, { color: colors.textDim }]}>{t('tutorial.eventHint')}</Text>
          </View>

          <Text style={[styles.subInstr, { color: colors.textDim }]}>{t('tutorial.pickCentury')}</Text>

          <View style={styles.gridButtons}>
            {CENTURY_OPTIONS.map((c) => (
              <TouchableOpacity
                key={`${c.yearStart}-${c.yearEnd}`}
                onPress={() => onPickCentury(c)}
                style={[styles.optBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                activeOpacity={0.85}
              >
                <Text style={[styles.optBtnTxt, { color: colors.text }]}>{t(c.labelKey)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // === Étape 2 : Choisir une décennie dans le siècle choisi ===
  if (step === 2 && pickedCentury) {
    const decs = decadesIn(pickedCentury);
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <Text style={[styles.stepLabel, { color: colors.textDim }]}>{t('tutorial.step2Label')}</Text>
          <Text style={[styles.stepTitle, { color: colors.text }]}>{t('tutorial.step2Title')}</Text>

          <View style={[styles.recapCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.recapCardCat, { color: colors.textDim }]}>{TUTORIAL_EVENT.title}</Text>
            <Text style={[styles.recapCardVal, { color: colors.text }]}>{t(pickedCentury.labelKey)}</Text>
          </View>

          <Text style={[styles.subInstr, { color: colors.textDim }]}>{t('tutorial.pickDecade')}</Text>

          <View style={styles.gridButtons}>
            {decs.map((y) => (
              <TouchableOpacity
                key={y}
                onPress={() => onPickYear(y)}
                style={[styles.optBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                activeOpacity={0.85}
              >
                <Text style={[styles.optBtnTxt, { color: colors.text }]}>
                  {y < 0 ? `${Math.abs(y)} ${t('common.bc')}` : y}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity onPress={() => setStep(1)} style={styles.backBtn} activeOpacity={0.7}>
            <Text style={[styles.backTxt, { color: colors.textDim }]}>← {t('common.back')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // === Étape 3 : Révélation du score ===
  if (step === 3) {
    const scoreScale = scoreAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0.3, 1],
    });
    let resultColorKey = '#0E9F6E';
    if (revealEcart > 50) resultColorKey = '#D85A30';
    else if (revealEcart > 20) resultColorKey = '#EAB308';

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
        <ScrollView contentContainerStyle={{ padding: 24, alignItems: 'center' }}>
          <Text style={[styles.stepLabel, { color: colors.textDim }]}>{t('tutorial.step3Label')}</Text>
          <Text style={[styles.stepTitle, { color: colors.text, textAlign: 'center', marginBottom: 24 }]}>
            {t('tutorial.step3Title')}
          </Text>

          <Animated.View
            style={[
              styles.scoreReveal,
              {
                backgroundColor: colors.surface,
                borderColor: resultColorKey,
                transform: [{ scale: scoreScale }],
              },
            ]}
          >
            <Text style={[styles.scoreRevealScore, { color: resultColorKey }]}>
              +{revealScore} {t('common.points')}
            </Text>
            <Text style={[styles.scoreRevealEcart, { color: colors.text }]}>
              {revealEcart === 0
                ? t('end.titlePerfect')
                : t('game.gap', { value: formatYearSpan(revealEcart) })}
            </Text>
            <Text style={[styles.scoreRevealReal, { color: colors.textDim }]}>
              {t('tutorial.realDate', { year: TUTORIAL_EVENT.year, fact: t(TUTORIAL_EVENT.fact) })}
            </Text>
          </Animated.View>

          <View style={[styles.explainBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {([
              ['locate', 'tutorial.explainAccuracy'],
              ['flame', 'tutorial.explainStreak'],
              ['flash', 'tutorial.explainSpeed'],
              ['bulb', 'tutorial.explainHint'],
            ] as [IconName, string][]).map(([icon, key]) => (
              <View key={key} style={styles.explainRow}>
                <AppIcon name={icon} size={18} color={colors.primary} />
                <Text style={[styles.explainLine, { color: colors.text }]}>{t(key)}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity
            onPress={() => setStep(4)}
            style={[styles.primaryBtn, styles.fullWidth, { backgroundColor: colors.primary, marginTop: 8 }]}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnTxt}>{t('tutorial.continueCta')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // === Étape 4 : Choisir un premier mode ===
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Text style={[styles.stepLabel, { color: colors.textDim }]}>{t('tutorial.step4Label')}</Text>
        <Text style={[styles.stepTitle, { color: colors.text }]}>{t('tutorial.step4Title')}</Text>

        {FIRST_MODES.map((m) => (
          <TouchableOpacity
            key={m.mode}
            onPress={() => finishOnboarding(m.mode)}
            style={[
              styles.modeCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderLeftColor: m.color,
              },
            ]}
            activeOpacity={0.85}
          >
            <IconBadge name={m.icon} color={m.color} size={46} style={styles.modeIcon} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.modeTitle, { color: m.color }]}>{t(m.titleKey)}</Text>
              <Text style={[styles.modeDesc, { color: colors.textDim }]}>{t(m.descKey)}</Text>
            </View>
            <Text style={[styles.arrow, { color: m.color }]}>›</Text>
          </TouchableOpacity>
        ))}

        <TouchableOpacity
          onPress={() => finishOnboarding(null)}
          style={styles.homeBtn}
          activeOpacity={0.75}
        >
          <Text style={[styles.homeBtnTxt, { color: colors.textDim }]}>{t('tutorial.exploreHome')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },

  welcomeWrap: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 24,
  },
  welcomeBubble: {
    width: 130, height: 130, borderRadius: 70, borderWidth: 1,
    justifyContent: 'center', alignItems: 'center', marginBottom: 28,
  },

  welcomeTitle: {
    fontSize: 24, fontWeight: '800',
    textAlign: 'center', marginBottom: 16,
  },
  welcomeBody: {
    fontSize: 15, lineHeight: 22, textAlign: 'center',
  },

  footer: { padding: 24, paddingBottom: 32 },
  primaryBtn: {
    paddingVertical: 16, borderRadius: 14,
    alignItems: 'center',
  },
  primaryBtnTxt: { color: '#fff', fontSize: 16, fontWeight: '700' },
  fullWidth: { alignSelf: 'stretch', paddingHorizontal: 24 },
  skipBtn: { alignItems: 'center', marginTop: 12, padding: 12 },
  skipTxt: { fontSize: 14, fontWeight: '500' },

  stepLabel: {
    fontSize: 11, fontWeight: '700',
    letterSpacing: 0.8, textTransform: 'uppercase',
    marginBottom: 4,
  },
  stepTitle: { fontSize: 20, fontWeight: '800', marginBottom: 16 },

  eventCard: {
    borderRadius: 14, borderWidth: 2, padding: 18,
    marginBottom: 18, alignItems: 'center',
  },
  eventCardCat: {
    fontSize: 10, fontWeight: '700',
    letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 6,
  },
  eventCardTitle: { fontSize: 18, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  eventCardHint: { fontSize: 12, fontStyle: 'italic', textAlign: 'center' },

  recapCard: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 18 },
  recapCardCat: { fontSize: 11, fontWeight: '600', marginBottom: 4 },
  recapCardVal: { fontSize: 15, fontWeight: '700' },

  subInstr: { fontSize: 13, fontWeight: '500', marginBottom: 12 },

  gridButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  optBtn: {
    width: '47%', paddingVertical: 14, paddingHorizontal: 8,
    borderRadius: 10, borderWidth: 1, alignItems: 'center',
  },
  optBtnTxt: { fontSize: 13, fontWeight: '600', textAlign: 'center' },

  backBtn: { marginTop: 18, alignSelf: 'flex-start', padding: 10 },
  backTxt: { fontSize: 14, fontWeight: '500' },

  scoreReveal: {
    width: '100%', borderRadius: 16, borderWidth: 2,
    padding: 24, alignItems: 'center', marginBottom: 20,
  },
  scoreRevealScore: { fontSize: 42, fontWeight: '800', marginBottom: 8 },
  scoreRevealEcart: { fontSize: 18, fontWeight: '700', marginBottom: 10 },
  scoreRevealReal: { fontSize: 13, textAlign: 'center', lineHeight: 18 },

  explainBox: {
    width: '100%', borderRadius: 12, borderWidth: 1,
    padding: 16, marginBottom: 18, gap: 8,
  },
  explainLine: { fontSize: 13, lineHeight: 19, flex: 1 },
  explainRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },

  modeCard: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: 12, borderWidth: 1, borderLeftWidth: 4,
    padding: 16, marginBottom: 10, gap: 12,
  },
  modeIcon: { marginRight: 4 },
  modeTitle: { fontSize: 16, fontWeight: '700', marginBottom: 2 },
  modeDesc: { fontSize: 12 },
  arrow: { fontSize: 26 },

  homeBtn: { alignItems: 'center', padding: 14, marginTop: 8 },
  homeBtnTxt: { fontSize: 14, fontWeight: '600' },
});
