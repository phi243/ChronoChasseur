import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, SafeAreaView, StatusBar,
  ScrollView, Switch, ActivityIndicator, Alert, Share, Platform, ToastAndroid,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp, RouteProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { subscribeRoom, leaveRoom, markGuestReady, type RoomData } from '../services/multiplayerService';
import { getCurrentUid } from '../services/firebaseClient';
import { startGame } from '../services/multiplayerGameService';

type Nav = NativeStackNavigationProp<RootStackParamList, 'MultijoueurLobby'>;
type Route = RouteProp<RootStackParamList, 'MultijoueurLobby'>;

export default function MultiplayerLobbyScreen() {
  const { colors, theme } = useTheme();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const t = useT();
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
          Alert.alert(t('multiplayer.hostLeftTitle'), t('multiplayer.hostLeftBody'));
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
  }, [code, isHost, navigation, role, t]);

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

  const confirmLeave = (onConfirm: () => void) => {
    Alert.alert(
      isHost ? t('multiplayer.cancelRoomTitle') : t('multiplayer.leaveRoomTitle'),
      isHost ? t('multiplayer.cancelRoomBody') : t('multiplayer.leaveRoomBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: isHost ? t('multiplayer.cancelRoomCta') : t('multiplayer.leaveRoomCta'),
          style: 'destructive',
          onPress: async () => {
            setLeaving(true);
            try { await leaveRoom(code); } catch {}
            onConfirm();
          },
        },
      ],
    );
  };

  const onShareCode = async () => {
    try { await Share.share({ message: t('multiplayer.shareMsg', { code }) }); } catch {}
  };

  const onCopyCode = async () => {
    try {
      await Clipboard.setStringAsync(code);
      if (Platform.OS === 'android') {
        ToastAndroid.show(t('multiplayer.codeCopied'), ToastAndroid.SHORT);
      } else {
        Alert.alert(t('multiplayer.codeCopied'));
      }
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
      const msg = e?.message === 'no-events'
        ? t('multiplayer.game.errNoEvents')
        : t('multiplayer.errGeneric');
      Alert.alert(t('common.error'), msg);
    }
  };

  if (error) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <Text style={[styles.errTitle, { color: '#D85A30' }]}>{t('common.error')}</Text>
          <Text style={[styles.errBody, { color: colors.text }]}>{error}</Text>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 16 }]}
            onPress={() => navigation.replace('MultijoueurAccueil')}
          >
            <Text style={styles.primaryBtnTxt}>{t('common.back')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (!room) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingTxt, { color: colors.textDim }]}>{t('multiplayer.lobbyLoading')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const guestPresent = !!room.guestUid;
  const guestReady = !!room.guestReady;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text }]}>{t('multiplayer.lobbyTitle')}</Text>

        <Text style={[styles.section, { color: colors.textDim }]}>{t('multiplayer.codeLabel').toUpperCase()}</Text>
        <View style={[styles.codeBox, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
          <Text style={[styles.codeTxt, { color: colors.primary }]}>{code}</Text>
          <View style={styles.codeBtnRow}>
            <TouchableOpacity style={[styles.codeBtn, { borderColor: colors.border }]} onPress={onCopyCode} activeOpacity={0.7}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>📋 {t('multiplayer.copyCode')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.codeBtn, { borderColor: colors.border }]} onPress={onShareCode} activeOpacity={0.7}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>📤 {t('common.share')}</Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.codeHint, { color: colors.textDim }]}>{t('multiplayer.codeHint')}</Text>
        </View>

        <Text style={[styles.section, { color: colors.textDim }]}>{t('multiplayer.playersSection').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <PlayerRow colors={colors} label={t('multiplayer.roleHost')} pseudo={room.hostPseudo} isMe={getCurrentUid() === room.hostUid} status={t('multiplayer.statusJoined')} />
          <View style={[styles.sep, { backgroundColor: colors.border }]} />
          {guestPresent ? (
            <PlayerRow colors={colors} label={t('multiplayer.roleGuest')} pseudo={room.guestPseudo} isMe={getCurrentUid() === room.guestUid} status={guestReady ? t('multiplayer.statusReady') : t('multiplayer.statusWaiting')} ready={guestReady} />
          ) : (
            <View style={styles.playerRow}>
              <Text style={[styles.roleTxt, { color: colors.textDim }]}>{t('multiplayer.roleGuest')}</Text>
              <Text style={[styles.pseudoTxt, { color: colors.textDim, fontStyle: 'italic' }]}>{t('multiplayer.waitingGuest')}</Text>
            </View>
          )}
        </View>

        {!isHost && guestPresent && (
          <View style={[styles.readyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.readyLabel, { color: colors.text }]}>{t('multiplayer.readyLabel')}</Text>
              <Text style={[styles.readyDesc, { color: colors.textDim }]}>{t('multiplayer.readyDesc')}</Text>
            </View>
            <Switch value={ready} onValueChange={onToggleReady} />
          </View>
        )}

        {isHost && (
          <View style={styles.hostActions}>
            <TouchableOpacity
              style={[styles.bigBtn, { backgroundColor: (guestReady && !starting) ? colors.primary : colors.background, borderColor: colors.border, borderWidth: (guestReady && !starting) ? 0 : 1 }]}
              disabled={!guestReady || starting}
              onPress={onStartGame}
              activeOpacity={0.85}
            >
              {starting ? (
                <ActivityIndicator color={guestReady ? '#fff' : colors.textDim} />
              ) : (
                <Text style={[styles.bigBtnTitle, { color: guestReady ? '#fff' : colors.textDim }]}>{t('multiplayer.startBtn')}</Text>
              )}
            </TouchableOpacity>
            {!guestPresent ? (
              <Text style={[styles.hostHint, { color: colors.textDim }]}>{t('multiplayer.startWaitingGuest')}</Text>
            ) : !guestReady ? (
              <Text style={[styles.hostHint, { color: colors.textDim }]}>{t('multiplayer.startWaitingReady')}</Text>
            ) : (
              <Text style={[styles.hostHint, { color: colors.primary }]}>{t('multiplayer.startReadySub')}</Text>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function PlayerRow({ colors, label, pseudo, isMe, status, ready }: any) {
  return (
    <View style={styles.playerRow}>
      <Text style={[styles.roleTxt, { color: colors.textDim }]}>{label}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[styles.pseudoTxt, { color: colors.text }]} numberOfLines={1}>
          {pseudo} {isMe ? '(Toi)' : ''}
        </Text>
      </View>
      <Text style={[styles.statusBadge, { color: ready ? '#4CAF50' : colors.textDim, borderColor: ready ? '#4CAF50' : colors.textDim }]}>
        {status}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 26, fontWeight: '800', textAlign: 'center', marginBottom: 24 },
  section: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 10 },
  codeBox: { borderRadius: 14, borderWidth: 1, padding: 20, alignItems: 'center', marginBottom: 24 },
  codeTxt: { fontSize: 42, fontWeight: '800', letterSpacing: 6, marginBottom: 16 },
  codeBtnRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  codeBtn: { borderWidth: 1, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16 },
  codeHint: { fontSize: 11, textAlign: 'center', marginTop: 8 },
  card: { borderRadius: 14, borderWidth: 1, marginBottom: 24 },
  playerRow: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  sep: { height: 1 },
  roleTxt: { fontSize: 11, fontWeight: '700', width: 60 },
  pseudoTxt: { fontSize: 16, fontWeight: '700' },
  statusBadge: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase', borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  readyCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 14, borderWidth: 1, marginBottom: 24 },
  readyLabel: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  readyDesc: { fontSize: 11, marginRight: 16 },
  hostActions: { marginTop: 12, alignItems: 'center' },
  bigBtn: { width: '100%', borderRadius: 14, paddingVertical: 18, alignItems: 'center' },
  bigBtnTitle: { fontSize: 17, fontWeight: '800', letterSpacing: 0.4 },
  hostHint: { fontSize: 12, fontWeight: '600', marginTop: 12 },
  errTitle: { fontSize: 22, fontWeight: '800', marginBottom: 8 },
  errBody: { fontSize: 15, textAlign: 'center', marginBottom: 24 },
  primaryBtn: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 24 },
  primaryBtnTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
  loadingTxt: { marginTop: 16, fontSize: 15, fontWeight: '600' },
});
