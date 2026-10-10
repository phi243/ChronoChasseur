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
import ParchmentBackground from './src/components/ParchmentBackground';
import { initFirebase, ensureAnonymousAuth } from './src/services/firebaseClient';
import { isFirebaseConfigured } from './src/services/firebaseConfig';

/**
 * App.tsx
 *
 * L7  — wrap <LanguageProvider> autour de <ThemeProvider> pour que i18n soit
 *       disponible partout (et qu'un changement de langue re-render les titres
 *       d'écrans via AppNavigator).
 *
 * L12 — <ParchmentBackground /> ajouté APRÈS <NavigationContainer> dans le
 *       même View parent. Position absolue + pointerEvents="none" pour
 *       n'intercepter aucun geste.
 *
 * L13 — Initialisation Firebase au démarrage (ne fait rien si la config
 *       n'est pas renseignée → multijoueur affiche "Configuration manquante"
 *       sans planter). On lance aussi `ensureAnonymousAuth` en arrière-plan
 *       (catch silencieux) pour que `MultijoueurAccueil` soit prêt
 *       immédiatement.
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

        // L13 — Firebase init en arrière-plan. Ne bloque pas le démarrage.
        // Si la config est vide, initFirebase() retourne null immédiatement.
        if (isFirebaseConfigured()) {
          initFirebase()
            .then(() => ensureAnonymousAuth())
            .catch(() => {});
        }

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
            <View style={{ flex: 1 }}>
              <NavigationContainer>
                <AppNavigator initialRoute={initialRoute} />
              </NavigationContainer>
              {/* L12 — ornements parchemin par-dessus toute la navigation */}
              <ParchmentBackground />
            </View>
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
    backgroundColor: '#F5EAD2',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: '#333',
  },
});
