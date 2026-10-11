import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, StatusBar,
  ScrollView, Switch, ActivityIndicator, Share,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute, useFocusEffect, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import {
  subscribeRoom, leaveRoom, markGuestReady, multiplayerErrorKey, type RoomData,
} from '../services/multiplayerService';
import { useDialog } from '../components/AppDialog';
import { getCategoryLabel, formatYear } from '../constants/game';
import { getCountryLabelTranslated } from '../utils/country';

const ROOM_MODE_KEYS: Record<string, string> = {
  classique:  'multiplayer.modeClassic',
  marathon:   'multiplayer.modeClassic',
  expert:     'modes.expert.name',
  thematique: 'home.modeTheme',
  siecle:     'modes.centuryTargeted.name',
  pays:       'modes.countryTargeted.name',
  avantapres: 'modes.avantApres.name',
  frise:      'modes.frise.name',
  img_epoque: 'modes.imgEpoch.name',
  img_quiz:   'modes.imgQuiz.name',
};

/** Description lisible du mode et du filtre choisis par l'hôte. */
function describeRoomMode(room: RoomData, t: (k: string, p?: any) => string): string {
  const base = t(ROOM_MODE_KEYS[room.gameMode] ?? 'multiplayer.modeClassic');
  const f = room.gameFilters ?? {};
  if (room.gameMode === 'thematique' && f.category) return `${base} · ${getCategoryLabel(f.category)}`;
  if (room.gameMode === 'siecle' && f.yearMin !== undefined) return `${base} · ${formatYear(f.yearMin)} → ${formatYear(f.yearMax)}`;
  if (room.gameMode === 'pays' && f.countryKey) return `${base} · ${getCountryLabelTranslated(f.countryKey)}`;
  return base;
}
import { getCurrentUid } from '../services/firebaseClient';
import { startGame } from '../services/multiplayerGameService';

import AppIcon from '../components/AppIcon';
type Nav = NativeStackNavigationProp<RootStackParamList, 'MultijoueurLobby'>;
type Route = RouteProp<RootStackParamList, 'MultijoueurLobby'>;

export default function MultiplayerLobbyScreen() {
  const { colors, theme } = useTheme();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const t = useT();
  const dialog = useDialog();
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
          dialog.show({ icon: 'exit', title: t('multiplayer.hostLeftTitle'), message: t('multiplayer.hostLeftBody') });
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
      dialog.show({ title: t('common.error'), message: t(multiplayerErrorKey(e?.message)) });
    }
  };

  if (error) {
    return (
      <View style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <Text style={[styles.errTitle, { color: '#D85A30' }]}>{t('common.error')}</Text>
          <Text style={[styles.errBody, { color: colors.text }]}>{t('multiplayer.lobbyError')}</Text>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 16 }]}
            onPress={() => navigation.replace('MultijoueurAccueil')}
          >
            <Text style={styles.primaryBtnTxt}>{t('common.back')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!room) {
    return (
      <View style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingTxt, { color: colors.textDim }]}>{t('multiplayer.lobbyLoading')}</Text>
        </View>
      </View>
    );
  }

  const guestPresent = !!room.guestUid;
  const guestReady = !!room.guestReady;

  return (
    <View style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.modeBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.modeLabel, { color: colors.textDim }]}>{t('multiplayer.lobbyMode').toUpperCase()}</Text>
          <Text style={[styles.modeValue, { color: colors.text }]}>{describeRoomMode(room, t)}</Text>
        </View>

        <Text style={[styles.section, { color: colors.textDim }]}>{t('multiplayer.codeLabel').toUpperCase()}</Text>
        <View style={[styles.codeBox, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
          <Text style={[styles.codeTxt, { color: colors.primary }]}>{code}</Text>
          <View style={styles.codeBtnRow}>
            <TouchableOpacity style={[styles.codeBtn, { borderColor: colors.border }]} onPress={onCopyCode} activeOpacity={0.7}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <AppIcon name="copy-outline" size={16} color={colors.primary} />
                <Text style={{ color: colors.text, fontWeight: '700' }}>{t('multiplayer.copyCode')}</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.codeBtn, { borderColor: colors.border }]} onPress={onShareCode} activeOpacity={0.7}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <AppIcon name="share-social-outline" size={16} color={colors.primary} />
                <Text style={{ color: colors.text, fontWeight: '700' }}>{t('common.share')}</Text>
              </View>
            </TouchableOpacity>
          </View>
          <Text style={[styles.codeHint, { color: colors.textDim }]}>{t('multiplayer.codeHint')}</Text>
        </View>

        <Text style={[styles.section, { color: colors.textDim }]}>{t('multiplayer.playersSection').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <PlayerRow colors={colors} youTag={t('multiplayer.youTag')} label={t('multiplayer.roleHost')} pseudo={room.hostPseudo} isMe={getCurrentUid() === room.hostUid} status={t('multiplayer.statusJoined')} />
          <View style={[styles.sep, { backgroundColor: colors.border }]} />
          {guestPresent ? (
            <PlayerRow colors={colors} youTag={t('multiplayer.youTag')} label={t('multiplayer.roleGuest')} pseudo={room.guestPseudo} isMe={getCurrentUid() === room.guestUid} status={guestReady ? t('multiplayer.statusReady') : t('multiplayer.statusWaiting')} ready={guestReady} />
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
    </View>
  );
}

function PlayerRow({ colors, label, pseudo, isMe, status, ready, youTag }: any) {
  return (
    <View style={styles.playerRow}>
      <Text style={[styles.roleTxt, { color: colors.textDim }]}>{label}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[styles.pseudoTxt, { color: colors.text }]} numberOfLines={1}>
          {pseudo}{isMe ? ` ${youTag}` : ''}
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
  modeBox: { borderRadius: 14, borderWidth: 1, padding: 14, alignItems: 'center', marginBottom: 20 },
  modeLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginBottom: 4 },
  modeValue: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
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
