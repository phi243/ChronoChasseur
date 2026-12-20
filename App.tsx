import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ActivityIndicator, AppState, StatusBar } from 'react-native';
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
import { flushPendingDailyScore } from './src/services/dailyOnlineService';
import {
  setupNotificationHandler,
  ensureAndroidChannel,
  rescheduleDailyReminder,
} from './src/services/notificationService';
import { initSounds } from './src/services/soundService';
import { ERA_LOOKS, INK } from './src/constants/eras';
import { Text } from './src/ui/Text';
import { Button } from './src/ui/kit';
import Decor from './src/ui/Decor';
import { DialogProvider } from './src/components/AppDialog';
import { TutorialProvider, TutorialOverlay } from './src/tutorial/TutorialContext';
import { initFirebase, ensureAnonymousAuth } from './src/services/firebaseClient';
import { isFirebaseConfigured } from './src/services/firebaseConfig';
import { syncNow, scheduleCloudBackup, flushCloudBackup } from './src/services/cloudSyncService';

/**
 * Point d'entrée : prépare la base SQLite, les réglages (dont la langue),
 * les sons, les notifications et les fiches livrées avec l'app, puis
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
      await seedDatabase(getLanguagePref());

      ensureEnoughEvents(400).catch(() => {});

      if (isFirebaseConfigured()) {
        initFirebase()
          .then(() => ensureAnonymousAuth())
          // Compte relié : on récupère / fusionne / sauvegarde la progression.
          .then(() => syncNow())
          // Score du défi du jour resté en attente faute de réseau.
          .then(() => flushPendingDailyScore())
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
    return <LoadingScreen failed={failed} status={statusText} onRetry={init} />;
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

/**
 * Chargement : les sept époques en bandes de couleur, et le nom de l'app sur
 * un bandeau d'encre. Les textes ne touchent jamais les couleurs vives.
 */
function LoadingScreen({ failed, status, onRetry }: { failed: boolean; status: string; onRetry: () => void }) {
  return (
    <View style={styles.loading}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      {ERA_LOOKS.map((e) => (
        <Decor key={e.key} era={e.key} height={88} style={styles.band} />
      ))}
      <View style={styles.plate}>
        <Text style={styles.appName}>{i18n.t('app.name')}</Text>
        {failed ? (
          <>
            <Text style={styles.loadingText}>{i18n.t('app.startupError')}</Text>
            <Button kind="white" label={i18n.t('common.retry')} onPress={onRetry} style={styles.retry} />
          </>
        ) : (
          <View style={styles.loadingRow}>
            <ActivityIndicator color="#FFFFFF" />
            <Text style={styles.loadingText}>{status}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: INK },
  band: { flex: 1 },
  plate: { backgroundColor: INK, paddingHorizontal: 24, paddingTop: 26, paddingBottom: 48, minHeight: 190 },
  appName: { color: '#FFFFFF', fontSize: 28, lineHeight: 34, fontWeight: '900', letterSpacing: -0.4 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, minHeight: 24 },
  loadingText: { color: '#FFFFFF', fontSize: 15.5, lineHeight: 21, fontWeight: '600', flexShrink: 1 },
  retry: { marginTop: 16, alignSelf: 'flex-start' },
});
