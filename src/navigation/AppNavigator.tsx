import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import HomeScreen from '../screens/HomeScreen';
import GameScreen from '../screens/GameScreen';
import EndScreen from '../screens/EndScreen';
import StatsScreen from '../screens/StatsScreen';
import ModeSelectScreen from '../screens/ModeSelectScreen';
import DuelScreen from '../screens/DuelScreen';
import BadgesScreen from '../screens/BadgesScreen';

export type RootStackParamList = {
  Accueil: undefined;
  ModeSelect: { type: 'thematique' | 'siecle' };
  Jeu: {
    mode: string;
    category?: string;
    yearMin?: number;
    yearMax?: number;
  };
  Duel: undefined;
  Resultat: {
    mode: string;
    totalScore: number;
    eventsPlayed: number;
    maxStreak: number;
    label?: string;
    newBadges?: string[];
  };
  Stats: undefined;
  Badges: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function AppNavigator() {
  return (
    <Stack.Navigator
      initialRouteName="Accueil"
      screenOptions={{
        headerStyle: { backgroundColor: '#1D9E75' },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '600' },
      }}
    >
      <Stack.Screen name="Accueil" component={HomeScreen} options={{ title: 'Chrono-Chasseur' }} />
      <Stack.Screen name="ModeSelect" component={ModeSelectScreen} options={{ title: 'Choisir un filtre' }} />
      <Stack.Screen name="Jeu" component={GameScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Duel" component={DuelScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Resultat" component={EndScreen} options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="Stats" component={StatsScreen} options={{ title: 'Statistiques' }} />
      <Stack.Screen name="Badges" component={BadgesScreen} options={{ title: 'Badges' }} />
    </Stack.Navigator>
  );
}