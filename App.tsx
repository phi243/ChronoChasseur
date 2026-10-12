import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, AppState } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from './src/theme/ThemeContext';
import { LanguageProvider } from './src/i18n/LanguageContext';
import { i18n, setLanguage } from './src/i18n';
import AppNavigator from './src/navigation/AppNavigator';
import { getDatabase } from './src/database/init';
import { seedDatabase } from './src/database/seed';
import { ensureEnoughEvents } from './src/services/wikiEventsService';
import { initSettings, isOnboardingCompleted, getLanguagePref } from './src/services/settingsService';
import {
  setupNotificationHandler,
  ensureAndroidChannel,
  rescheduleDailyReminder,
} from './src/services/notificationService';
import { initSounds } from './src/services/soundService';
import ParchmentBackground from './src/components/ParchmentBackground';
import { DialogProvider } from './src/components/AppDialog';
import { TutorialProvider, TutorialOverlay } from './src/tutorial/TutorialContext';
import { initFirebase, ensureAnonymousAuth } from './src/services/firebaseClient';
import { isFirebaseConfigured } from './src/services/firebaseConfig';
import { syncNow, scheduleCloudBackup, flushCloudBackup } from './src/services/cloudSyncService';

/**
 * Point d'entrée : prépare la base SQLite, les réglages (dont la langue),
 * les sons, les notifications et les 200 événements de référence, puis
 * affiche la navigation. Le téléchargement Wikipédia et la connexion
 * Firebase continuent en arrière-plan sans bloquer le démarrage.
 */

setupNotificationHandler();

export default function App() {
  const [isReady, setIsReady] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [failed, setFailed] = useState(false);
  const [initialRoute, setInitialRoute] =
    useState<'Onboarding' | 'Accueil'>('Accueil');

  const init = useCallback(async () => {
    setFailed(false);
    try {
      await getDatabase();
      await initSettings();
      // La langue est connue à partir d'ici : les messages suivants sont traduits.
      setLanguage(getLanguagePref());

      setStatusText(i18n.t('app.loadingSettings'));
      initSounds().catch(() => {});
      await ensureAndroidChannel();
      rescheduleDailyReminder().catch(() => {});

      setStatusText(i18n.t('app.loadingEvents'));
      await seedDatabase();

      ensureEnoughEvents(400).catch(() => {});

      if (isFirebaseConfigured()) {
        initFirebase()
          .then(() => ensureAnonymousAuth())
          // Compte relié : on récupère / fusionne / sauvegarde la progression.
          .then(() => syncNow())
          .catch(() => {});
      }

      setInitialRoute(isOnboardingCompleted() ? 'Accueil' : 'Onboarding');
      setIsReady(true);
    } catch (err) {
      console.error(err);
      setFailed(true);
    }
  }, []);

  useEffect(() => { init(); }, [init]);

  // Sauvegarde automatique (compte relié) : l'appli passe en arrière-plan ou
  // est fermée → on sauvegarde tout de suite ce qui a changé.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') flushCloudBackup();
    });
    return () => sub.remove();
  }, []);

  if (!isReady) {
    return (
      <View style={styles.loading}>
        <Text style={styles.appName}>Chrono-Chasseur</Text>
        {failed ? (
          <>
            <Text style={styles.loadingText}>{i18n.t('app.startupError')}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={init} activeOpacity={0.8}>
              <Text style={styles.retryTxt}>{i18n.t('common.retry')}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color="#1D9E75" />
            <Text style={styles.loadingText}>{statusText}</Text>
          </>
        )}
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LanguageProvider>
          <ThemeProvider>
            <DialogProvider>
              <TutorialProvider>
                <View style={{ flex: 1 }}>
                  {/* Chaque changement d'écran (quitter une partie, finie ou non…) déclenche
                      une sauvegarde, regroupée et sans écriture si rien n'a changé. */}
                  <NavigationContainer onStateChange={() => scheduleCloudBackup(2500)}>
                    <AppNavigator initialRoute={initialRoute} />
                  </NavigationContainer>
                  {/* Ornements parchemin par-dessus toute la navigation (pointerEvents="none") */}
                  <ParchmentBackground />
                  {/* Tutoriel guidé : voile et bulle au-dessus de tous les écrans */}
                  <TutorialOverlay host="root" />
                </View>
              </TutorialProvider>
            </DialogProvider>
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
    padding: 24,
  },
  appName: {
    fontSize: 26,
    fontWeight: '800',
    color: '#1A1A2E',
    marginBottom: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 15,
    color: '#333',
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 20,
    backgroundColor: '#1D9E75',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 28,
  },
  retryTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
