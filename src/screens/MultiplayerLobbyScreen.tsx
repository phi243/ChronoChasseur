import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, Switch, ActivityIndicator, Share } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute, useFocusEffect, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import {
  subscribeRoom, leaveRoom, markGuestReady, displayPseudo, type RoomData,
} from '../services/multiplayerService';
import { useDialog } from '../components/AppDialog';
import { withFilterLabel } from '../utils/gameFilters';

const ROOM_MODE_KEYS: Record<string, string> = {
  classique:  'multiplayer.modeClassic',
  marathon:   'multiplayer.modeClassic',
  expert:     'modes.expert.name',
  course:     'multiplayer.modeRace',
  thematique: 'home.modeTheme',
  siecle:     'modes.centuryTargeted.name',
  pays:       'modes.countryTargeted.name',
  avantapres: 'modes.avantApres.name',
  frise:      'modes.frise.name',
  img_epoque: 'modes.imgEpoch.name',
  img_quiz:   'modes.imgQuiz.name',
};

/** Description lisible du mode et du filtre choisis par l'hôte (« Avant ou après ? · Sport »). */
function describeRoomMode(room: RoomData, t: (k: string, p?: any) => string): string {
  return withFilterLabel(t(ROOM_MODE_KEYS[room.gameMode] ?? 'multiplayer.modeClassic'), room.gameFilters ?? {}, t);
}
import { getCurrentUid } from '../services/firebaseClient';
import { startGame } from '../services/multiplayerGameService';

import EmptyState from '../components/EmptyState';
import { FAMILY, INK } from '../constants/eras';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';
import { Button, Heading } from '../ui/kit';
import { useOnlineError } from '../components/useOnlineError';
type Nav = NativeStackNavigationProp<RootStackParamList, 'MultijoueurLobby'>;
type Route = RouteProp<RootStackParamList, 'MultijoueurLobby'>;

export default function MultiplayerLobbyScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const t = useT();
  const dialog = useDialog();
  const showOnlineError = useOnlineError();
  const { code, role } = route.params;

  const isHost = role === 'host';
  const [room, setRoom] = useState<RoomData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [starting, setStarting] = useState(false);
  // L15-HOTFIX1 : flag synchrone pour ne pas déclencher le popup
  // « Annuler ce salon ? » quand la navigation est automatique
  // (status devient «playing» / host a quitté).
  const transitioningRef = useRef(false);

  useEffect(() => {
    const unsub = subscribeRoom(code, (r, err) => {
      if (err) {
        setError(err);
        return;
      }
      if (!r) {
        if (!isHost) {
          // L15-HOTFIX1 : on bypasse le confirmLeave puisque c'est
          // l'hôte qui a quitté — le guest n'a rien à confirmer.
          transitioningRef.current = true;
          dialog.show({ title: t('multiplayer.hostLeftTitle'), message: t('multiplayer.hostLeftBody') });
          navigation.replace('MultijoueurAccueil');
        }
        return;
      }

      setRoom(r);
      setReady(!!r.guestReady);

      if (r.status === 'playing') {
        // L15-HOTFIX1 : on bypasse le confirmLeave puisque la partie
        // démarre normalement — ce n'est pas un abandon.
        transitioningRef.current = true;
        navigation.replace('MultijoueurGame', { code, role });
      }
    });
    return () => unsub();
  }, [code, isHost, navigation, role, t, dialog]);

  useFocusEffect(
    React.useCallback(() => {
      const sub = navigation.addListener('beforeRemove', (e) => {
        // L15-HOTFIX1 : ne pas afficher le popup d'annulation quand
        // la sortie est due au démarrage de la partie (status='playing')
        // ou à un abandon de l'hôte détecté côté guest.
        if (leaving || transitioningRef.current) return;
        e.preventDefault();
        confirmLeave(() => {
          navigation.dispatch(e.data.action);
        });
      });
      return sub;
    }, [navigation, leaving])
  );

  const confirmLeave = async (onConfirm: () => void) => {
    const ok = await dialog.confirm({
      title: isHost ? t('multiplayer.cancelRoomTitle') : t('multiplayer.leaveRoomTitle'),
      message: isHost ? t('multiplayer.cancelRoomBody') : t('multiplayer.leaveRoomBody'),
      confirmText: isHost ? t('multiplayer.cancelRoomCta') : t('multiplayer.leaveRoomCta'),
      cancelText: t('multiplayer.stay'),
      destructive: true,
    });
    if (!ok) return;
    setLeaving(true);
    transitioningRef.current = true;
    try { await leaveRoom(code); } catch {}
    onConfirm();
  };

  const onShareCode = async () => {
    try { await Share.share({ message: t('multiplayer.shareMsg', { code }) }); } catch {}
  };

  const onCopyCode = async () => {
    try {
      await Clipboard.setStringAsync(code);
      dialog.toast(t('multiplayer.codeCopied'));
    } catch {}
  };

  const onToggleReady = async (v: boolean) => {
    setReady(v);
    try { await markGuestReady(code, v); } catch {}
  };

  const onStartGame = async () => {
    if (!room || starting) return;
    setStarting(true);
    try {
      // L15-HOTFIX1 : on flagge l'écran comme « en transition »
      // AVANT l'appel à startGame() pour qu'au tout premier snapshot
      // « status=playing » le useFocusEffect ne déclenche pas le popup.
      transitioningRef.current = true;
      await startGame(code, room.language);
    } catch (e: any) {
      transitioningRef.current = false;
      setStarting(false);
      showOnlineError(e);
    }
  };

  if (error) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState
          title={t('common.error')}
          description={t('multiplayer.lobbyError')}
          ctaLabel={t('common.back')}
          onCtaPress={() => navigation.replace('MultijoueurAccueil')}
        />
      </View>
    );
  }
  if (!room) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.text} />
        <Text style={[styles.body, { color: colors.text }]}>{t('multiplayer.lobbyLoading')}</Text>
      </View>
    );
  }

  const guestPresent = !!room.guestUid;
  const guestReady = !!room.guestReady;
  const uid = getCurrentUid();
  const player = (pseudo: string, me: boolean, status: string, ok: boolean) => (
    <View style={[styles.player, { borderBottomColor: colors.border }]}>
      <Text style={[styles.pseudo, { color: colors.text }]} numberOfLines={1}>{pseudo}{me ? ` ${t('multiplayer.youTag')}` : ''}</Text>
      {ok && <Glyph name="check" size={18} color={colors.success} />}
      <Text style={[styles.status, { color: ok ? colors.success : colors.textDim }]}>{status}</Text>
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Le code à partager, en grand sur sa fiche. */}
        <View style={[styles.ticket, { backgroundColor: FAMILY.date }]}>
          <Text style={styles.mode}>{describeRoomMode(room, t)}</Text>
          <Text style={styles.code} selectable adjustsFontSizeToFit numberOfLines={1} accessibilityLabel={`${t('multiplayer.codeLabel')} : ${code.split('').join(' ')}`}>{code}</Text>
          <View style={styles.row}>
            <Button kind="white" label={t('multiplayer.copyCode')} onPress={onCopyCode} style={styles.flex} />
            <Button kind="ink" icon="share" label={t('common.share')} onPress={onShareCode} style={styles.flex} />
          </View>
        </View>

        <Heading style={styles.gap}>{t('multiplayer.playersSection')}</Heading>
        {player(displayPseudo(room.hostPseudo), uid === room.hostUid, t('multiplayer.roleHost'), true)}
        {guestPresent
          ? player(displayPseudo(room.guestPseudo), uid === room.guestUid, guestReady ? t('multiplayer.statusReady') : t('multiplayer.statusWaiting'), guestReady)
          : (
            <View style={[styles.player, { borderBottomColor: colors.border }]}>
              <Text style={[styles.body, styles.flex, { color: colors.textDim }]}>{t('multiplayer.waitingGuest')}</Text>
              <ActivityIndicator color={colors.text} />
            </View>
          )}

        {!isHost && guestPresent && (
          <View style={[styles.ready, { backgroundColor: colors.surface }]}>
            <Text style={[styles.pseudo, { color: colors.text }]}>{t('multiplayer.readyLabel')}</Text>
            <Switch
              value={ready}
              onValueChange={onToggleReady}
              accessibilityLabel={t('multiplayer.readyLabel')}
              trackColor={{ false: colors.border, true: colors.text }}
              thumbColor={ready ? colors.background : '#FFFFFF'}
            />
          </View>
        )}
      </ScrollView>

      {isHost && (
        <View style={[styles.foot, { paddingBottom: insets.bottom + 14 }]}>
          {guestPresent && !guestReady && <Text style={[styles.body, { color: colors.text }]}>{t('multiplayer.startWaitingReady')}</Text>}
          <Button big label={t('multiplayer.startBtn')} onPress={onStartGame} disabled={!guestReady} busy={starting} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  scroll: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 24, width: '100%', maxWidth: 720, alignSelf: 'center' },
  ticket: { borderRadius: 4, padding: 18 },
  mode: { color: INK, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  code: { color: INK, fontFamily: 'cote', fontSize: 52, lineHeight: 64, letterSpacing: 6, marginTop: 8, marginBottom: 8 },
  row: { flexDirection: 'row', gap: 10 },
  gap: { marginTop: 24 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, minHeight: 56 },
  pseudo: { flex: 1, fontSize: 17, fontWeight: '700' },
  status: { fontSize: 15, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  ready: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 4, paddingHorizontal: 16, minHeight: 64, marginTop: 20 },
  foot: { paddingHorizontal: 18, paddingTop: 10, gap: 10, width: '100%', maxWidth: 720, alignSelf: 'center' },
});
