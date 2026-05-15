import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from './src/theme/ThemeContext';
import { LanguageProvider } from './src/i18n/LanguageContext';
import AppNavigator from './src/navigation/AppNavigator';
import { getDatabase } from './src/database/init';
import { seedDatabase } from './src/database/seed';
import { ensureEnoughEvents } from './src/services/wikiEventsService';
import { initSettings, isOnboardingCompleted } from './src/services/settingsService';
import {
  setupNotificationHandler,
  ensureAndroidChannel,
  rescheduleDailyReminder,
} from './src/services/notificationService';
import { initSounds } from './src/services/soundService';

/**
 * App.tsx (L7) — ajouts vs L6 :
 *   - <LanguageProvider> wrap → fournit i18n FR/EN/ES/ZH/TR à toute l'app.
 *     Doit être à l'intérieur de <SafeAreaProvider> mais à l'extérieur de
 *     <NavigationContainer> pour que les titres d'écrans (AppNavigator) soient
 *     re-rendus quand l'utilisateur change de langue dans Réglages.
 *
 *   - initSettings() est appelé AVANT que <LanguageProvider> ne lise la
 *     préférence utilisateur (ordre conservé : DB → settings → langue).
 */

setupNotificationHandler();

export default function App() {
  const [isReady, setIsReady] = useState(false);
  const [statusText, setStatusText] = useState('Initialisation...');
  const [initialRoute, setInitialRoute] =
    useState<'Onboarding' | 'Accueil'>('Accueil');

  useEffect(() => {
    async function init() {
      try {
        setStatusText('Création de la base de données...');
        await getDatabase();

        setStatusText('Chargement des préférences...');
        await initSettings();

        setStatusText('Préparation des sons...');
        initSounds().catch(() => {});

        setStatusText('Configuration des notifications...');
        await ensureAndroidChannel();
        rescheduleDailyReminder().catch(() => {});

        setStatusText('Import des événements...');
        await seedDatabase();

        ensureEnoughEvents(400).catch(() => {});

        setInitialRoute(isOnboardingCompleted() ? 'Accueil' : 'Onboarding');

        setIsReady(true);
      } catch (err) {
        console.error(err);
        setStatusText('Erreur');
      }
    }
    init();
  }, []);

  if (!isReady) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#1D9E75" />
        <Text style={styles.loadingText}>{statusText}</Text>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LanguageProvider>
          <ThemeProvider>
            <NavigationContainer>
              <AppNavigator initialRoute={initialRoute} />
            </NavigationContainer>
          </ThemeProvider>
        </LanguageProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: '#333',
  },
});
