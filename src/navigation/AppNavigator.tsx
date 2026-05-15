import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import HomeScreen from '../screens/HomeScreen';
import GameScreen from '../screens/GameScreen';
import EndScreen from '../screens/EndScreen';
import StatsScreen from '../screens/StatsScreen';
import ModeSelectScreen from '../screens/ModeSelectScreen';
import DuelScreen from '../screens/DuelScreen';
import BadgesScreen from '../screens/BadgesScreen';
import SettingsScreen from '../screens/SettingsScreen';
import OnboardingScreen from '../screens/OnboardingScreen';
import EncyclopediaScreen from '../screens/EncyclopediaScreen';
import LeaderboardScreen from '../screens/LeaderboardScreen';
import { useT } from '../i18n/LanguageContext';

/**
 * AppNavigator (L7) — ajouts vs L5 :
 *   - Type 'pays' dans `ModeSelect` pour le sous-mode "Pays ciblé".
 *   - `countryKey` dans la route Jeu pour filtrer les événements par pays.
 *   - Titres des écrans dynamiques via i18n (ré-évalués à chaque changement
 *     de langue grâce au hook useT).
 */
export type RootStackParamList = {
  Onboarding: undefined;
  Accueil: undefined;
  ModeSelect: { type: 'thematique' | 'siecle' | 'pays' };
  Jeu: {
    mode: string;
    category?: string;
    yearMin?: number;
    yearMax?: number;
    countryKey?: string;
  };
  Duel: undefined;
  Resultat: {
    mode: string;
    totalScore: number;
    eventsPlayed: number;
    maxStreak: number;
    label?: string;
    newBadges?: string[];
    category?: string;
    yearMin?: number;
    yearMax?: number;
    countryKey?: string;
  };
  Stats: undefined;
  Badges: undefined;
  Reglages: undefined;
  Encyclopedie: undefined;
  Classement: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

interface Props {
  initialRoute: keyof RootStackParamList;
}

export default function AppNavigator({ initialRoute }: Props) {
  const t = useT();
  return (
    <Stack.Navigator
      initialRouteName={initialRoute}
      screenOptions={{
        headerStyle: { backgroundColor: '#1D9E75' },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '600' },
      }}
    >
      <Stack.Screen name="Onboarding"   component={OnboardingScreen}   options={{ headerShown: false }} />
      <Stack.Screen name="Accueil"       component={HomeScreen}         options={{ title: t('app.name') }} />
      <Stack.Screen name="ModeSelect"    component={ModeSelectScreen}   options={{ title: t('modeSelect.title') }} />
      <Stack.Screen name="Jeu"           component={GameScreen}         options={{ headerShown: false }} />
      <Stack.Screen name="Duel"          component={DuelScreen}         options={{ headerShown: false }} />
      <Stack.Screen name="Resultat"      component={EndScreen}          options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="Stats"         component={StatsScreen}        options={{ title: t('stats.title') }} />
      <Stack.Screen name="Badges"        component={BadgesScreen}       options={{ title: t('badges.title') }} />
      <Stack.Screen name="Reglages"      component={SettingsScreen}     options={{ title: t('settings.title') }} />
      <Stack.Screen name="Encyclopedie"  component={EncyclopediaScreen} options={{ title: t('encyclopedia.title') }} />
      <Stack.Screen name="Classement"    component={LeaderboardScreen}  options={{ title: t('leaderboard.title') }} />
    </Stack.Navigator>
  );
}
