import React from 'react';
import { StatusBar } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import TutorialScreen from '../screens/TutorialScreen';
import HomeScreen from '../screens/HomeScreen';
import LaunchScreen from '../screens/LaunchScreen';
import GameScreen from '../screens/GameScreen';
import DuelScreen from '../screens/DuelScreen';
import EndScreen from '../screens/EndScreen';
import StatsScreen from '../screens/StatsScreen';
import SettingsScreen from '../screens/SettingsScreen';
import LeaderboardScreen from '../screens/LeaderboardScreen';
import MultiplayerHomeScreen from '../screens/MultiplayerHomeScreen';
import MultiplayerLobbyScreen from '../screens/MultiplayerLobbyScreen';
import MultiplayerGameScreen from '../screens/MultiplayerGameScreen';
import AccountScreen from '../screens/AccountScreen';
import AvantApresScreen from '../screens/AvantApresScreen';
import FriseScreen from '../screens/FriseScreen';
import CampaignScreen from '../screens/CampaignScreen';
import StageResultScreen from '../screens/StageResultScreen';
import DuoLocalScreen from '../screens/DuoLocalScreen';
import ImageGameScreen from '../screens/ImageGameScreen';
import { useLanguage, useT } from '../i18n/LanguageContext';
import { useTheme } from '../theme/ThemeContext';
import type { PlayableGame } from '../constants/gameArt';
import { FONT } from '../ui/Text';

/** Filtres optionnels d'une partie « À la carte » : un thème, un siècle ou un pays. */
export interface GameFilters {
  category?: string;
  yearMin?: number;
  yearMax?: number;
  countryKey?: string;
}

/**
 * `stageId` : étape de campagne / expédition (mode « campagne »).
 * `practice` : entraînement du tutoriel (partie courte, sans record).
 */
export type GameParams = { mode: string; stageId?: string; practice?: boolean } & GameFilters;

export type RootStackParamList = {
  /** Premier lancement : le tutoriel, avec un mot d'accueil. */
  Onboarding: undefined;
  /** Tutoriel : chapitres, visites guidées et entraînements. */
  Tutoriel: undefined;
  Accueil: undefined;
  /** Lancer une partie : avec qui, et avec quelles fiches. */
  Lancer: { game: PlayableGame };
  Jeu: GameParams;
  /** Duel classique sur un seul téléphone ; `expert` : sans catégorie. */
  Duel: { filters?: GameFilters; expert?: boolean } | undefined;
  Resultat: {
    mode: string;
    filters?: GameFilters;
    totalScore: number;
    eventsPlayed: number;
    maxStreak: number;
    newBadges?: string[];
    isNewBest?: boolean;
  };
  /** `family` : statistiques des jeux de frise (défaut) ou de la Galerie. */
  Stats: { family?: 'events' | 'images' } | undefined;
  Reglages: undefined;
  /** `daily` : ouvre directement le classement du défi du jour. */
  Classement: { daily?: boolean } | undefined;
  MultijoueurAccueil: undefined;
  MultijoueurLobby: { code: string; role: 'host' | 'guest' };
  MultijoueurGame: { code: string; role: 'host' | 'guest' };
  Compte: undefined;
  /** Modes « relatifs » : partie libre (éventuellement filtrée), ou étape de campagne si `stageId`. */
  AvantApres: { stageId?: string; filters?: GameFilters; practice?: boolean } | undefined;
  Frise: { stageId?: string; filters?: GameFilters; practice?: boolean } | undefined;
  Campagne: undefined;
  /** Duel sur un seul téléphone, modes relatifs. */
  DuoLocal: { mode: 'avantapres' | 'frise'; filters?: GameFilters };
  /** Galerie : jeux d'images, seul (1) ou à deux sur ce téléphone (2). */
  ImageJeu: { mode: 'img_epoque' | 'img_quiz'; players: 1 | 2; practice?: boolean };
  EtapeResultat: {
    stageId: string;
    stars: number;
    previousStars: number;
    score: number;
    /** Ligne de détail déjà traduite (ex. « 8 bonnes réponses sur 10 »). */
    detail: string;
    newBadges?: string[];
  };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

interface Props {
  initialRoute: keyof RootStackParamList;
}

export default function AppNavigator({ initialRoute }: Props) {
  const t = useT();
  const { colors, theme } = useTheme();
  const { language } = useLanguage();

  return (
    <>
    <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />
    <Stack.Navigator
      initialRouteName={initialRoute}
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerTintColor: colors.text,
        // Archivo n'a pas de caractères chinois : police du téléphone dans cette langue.
        headerTitleStyle: language === 'zh' ? { fontWeight: '800', fontSize: 20 } : { fontFamily: FONT.wide, fontSize: 20 },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="Onboarding" component={TutorialScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Tutoriel" component={TutorialScreen} options={{ title: t('tutorial.title') }} />
      <Stack.Screen name="Accueil" component={HomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Lancer" component={LaunchScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Jeu" component={GameScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Duel" component={DuelScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Resultat" component={EndScreen} options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="Stats" component={StatsScreen} options={{ title: t('stats.title') }} />
      <Stack.Screen name="Reglages" component={SettingsScreen} options={{ title: t('settings.title') }} />
      <Stack.Screen name="Classement" component={LeaderboardScreen} options={{ title: t('leaderboard.title') }} />
      <Stack.Screen name="MultijoueurAccueil" component={MultiplayerHomeScreen} options={{ title: t('multiplayer.title') }} />
      <Stack.Screen name="MultijoueurLobby" component={MultiplayerLobbyScreen} options={{ title: t('multiplayer.lobbyTitle') }} />
      <Stack.Screen name="MultijoueurGame" component={MultiplayerGameScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Compte" component={AccountScreen} options={{ title: t('account.title') }} />
      <Stack.Screen name="AvantApres" component={AvantApresScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Frise" component={FriseScreen} options={{ headerShown: false }} />
      <Stack.Screen name="DuoLocal" component={DuoLocalScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ImageJeu" component={ImageGameScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Campagne" component={CampaignScreen} options={{ title: t('campaign.title') }} />
      <Stack.Screen name="EtapeResultat" component={StageResultScreen} options={{ headerShown: false, gestureEnabled: false }} />
    </Stack.Navigator>
    </>
  );
}
