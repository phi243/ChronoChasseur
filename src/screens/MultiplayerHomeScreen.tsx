import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, TextInput, KeyboardAvoidingView, TouchableOpacity, Image, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDialog } from '../components/AppDialog';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import {
  getMultiplayerPseudo, setMultiplayerPseudo,
} from '../services/settingsService';
import {
  createRoom, joinRoom, normalizeCode, isValidCode,
  validatePseudo, generateDefaultPseudo, PSEUDO_ERROR_KEY,
} from '../services/multiplayerService';
import {
  initFirebase, ensureAnonymousAuth,
} from '../services/firebaseClient';
import { isFirebaseConfigured } from '../services/firebaseConfig';
import { useOnlineError } from '../components/useOnlineError';
import { gameArt } from '../constants/gameArt';
import { INK } from '../constants/eras';
import { Text, FONT } from '../ui/Text';
import { Button, Heading, TextLink } from '../ui/kit';

type Nav = NativeStackNavigationProp<RootStackParamList, 'MultijoueurAccueil'>;

/** Jeux proposés dans un salon : clé du mode en ligne, nom, règle, dessin. */
const ROOM_GAMES: { key: string; name: string; rule: string; art: string }[] = [
  { key: 'classique', name: 'duo.classic', rule: 'duo.classicOnlineDesc', art: 'marathon' },
  { key: 'course', name: 'multiplayer.modeRace', rule: 'duo.raceOnlineDesc', art: 'sprint' },
  { key: 'expert', name: 'modes.expert.name', rule: 'duo.expertOnlineDesc', art: 'expert' },
  { key: 'avantapres', name: 'modes.avantApres.name', rule: 'duo.avantApresDesc', art: 'avantapres' },
  { key: 'frise', name: 'modes.frise.name', rule: 'duo.friseDesc', art: 'frise' },
  { key: 'img_epoque', name: 'modes.imgEpoch.name', rule: 'gallery.onlineEpochDesc', art: 'img_epoque' },
  { key: 'img_quiz', name: 'modes.imgQuiz.name', rule: 'gallery.onlineQuizDesc', art: 'img_quiz' },
];

/** Jouer en ligne : entrer un code reçu, ou ouvrir un salon pour un jeu. */
export default function MultiplayerHomeScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const showOnlineError = useOnlineError();
  const showError = (message: string) => dialog.show({ title: t('common.error'), message });

  const [pseudo, setPseudo] = useState<string>(getMultiplayerPseudo() || '');
  const [editing, setEditing] = useState<boolean>(!getMultiplayerPseudo());
  const [pseudoDraft, setPseudoDraft] = useState<string>(
    getMultiplayerPseudo() || generateDefaultPseudo(),
  );
  const [joinCode, setJoinCode] = useState<string>('');
  const [busy, setBusy] = useState<string | null>(null);
  const [fbConfigured] = useState<boolean>(isFirebaseConfigured());

  useEffect(() => {
    if (!fbConfigured) return;
    // Prépare la connexion ; sans réseau, le message vient au moment de jouer.
    initFirebase().then(() => ensureAnonymousAuth()).catch(() => {});
  }, [fbConfigured]);

  // Si le pseudo n'a jamais été défini, propose un pseudo par défaut.
  useFocusEffect(
    React.useCallback(() => {
      const current = getMultiplayerPseudo();
      if (!current) {
        setEditing(true);
        setPseudoDraft(generateDefaultPseudo());
      } else {
        setPseudo(current);
      }
    }, []),
  );

  const onSavePseudo = async () => {
    const err = validatePseudo(pseudoDraft);
    if (err) {
      showError(t(PSEUDO_ERROR_KEY[err]));
      return;
    }
    const trimmed = pseudoDraft.trim();
    await setMultiplayerPseudo(trimmed);
    setPseudo(trimmed);
    setEditing(false);
  };

  const createWithMode = async (mode: string) => {
    if (!pseudo) {
      showError(t('multiplayer.pseudoRequired'));
      setEditing(true);
      return;
    }
    setBusy(mode);
    try {
      const res = await createRoom(pseudo, language as any, mode);
      navigation.replace('MultijoueurLobby', { code: res.code, role: 'host' });
    } catch (err: any) {
      showOnlineError(err, () => navigation.popToTop());
    } finally {
      setBusy(null);
    }
  };

  const onJoin = async () => {
    if (!pseudo) {
      showError(t('multiplayer.pseudoRequired'));
      setEditing(true);
      return;
    }
    const code = normalizeCode(joinCode);
    if (!isValidCode(code)) {
      showError(t('multiplayer.codeInvalid'));
      return;
    }
    setBusy('join');
    try {
      await joinRoom(code, pseudo);
      navigation.replace('MultijoueurLobby', { code, role: 'guest' });
    } catch (err: any) {
      showOnlineError(err, () => navigation.popToTop());
    } finally {
      setBusy(null);
    }
  };

  const field = { backgroundColor: colors.surface, color: colors.text };
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={90} style={[styles.flex, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {!fbConfigured && (
          <View style={[styles.warn, { backgroundColor: colors.surface }]}>
            <Text style={[styles.warnTitle, { color: colors.text }]}>{t('multiplayer.notConfiguredTitle')}</Text>
            <Text style={[styles.body, { color: colors.text }]}>{t('multiplayer.notConfiguredBody')}</Text>
          </View>
        )}

        <Heading>{t('multiplayer.joinSection')}</Heading>
        <View style={styles.line}>
          <TextInput
            value={joinCode}
            onChangeText={(v) => setJoinCode(normalizeCode(v))}
            placeholder="ABCDEF"
            accessibilityLabel={t('multiplayer.codeLabel')}
            placeholderTextColor={colors.textDim}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
            returnKeyType="go"
            onSubmitEditing={() => { if (isValidCode(joinCode)) onJoin(); }}
            style={[styles.code, field]}
          />
          <Button label={t('multiplayer.joinBtn')} onPress={onJoin} busy={busy === 'join'} disabled={!!busy || !fbConfigured || !isValidCode(joinCode)} />
        </View>

        <Heading style={styles.gap}>{t('multiplayer.pseudoSection')}</Heading>
        {editing ? (
          <>
            <View style={styles.line}>
              <TextInput
                value={pseudoDraft}
                onChangeText={setPseudoDraft}
                placeholder={t('multiplayer.pseudoPlaceholder')}
                accessibilityLabel={t('multiplayer.pseudoSection')}
                placeholderTextColor={colors.textDim}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={16}
                style={[styles.input, field]}
              />
              <Button label={t('common.save')} onPress={onSavePseudo} />
            </View>
            <Text style={[styles.small, { color: colors.textDim }]}>{t('multiplayer.pseudoHelp')}</Text>
          </>
        ) : (
          <View style={styles.line}>
            <Text style={[styles.pseudo, { color: colors.text }]}>{pseudo}</Text>
            <TextLink label={t('multiplayer.editPseudo')} onPress={() => { setPseudoDraft(pseudo); setEditing(true); }} style={styles.center} />
          </View>
        )}

        <Heading style={styles.gap}>{t('multiplayer.createSection')}</Heading>
        <View style={styles.games}>
          {ROOM_GAMES.map((g) => {
            const { art, color } = gameArt(g.art);
            return (
              <TouchableOpacity
                key={g.key}
                style={[styles.game, { backgroundColor: color, opacity: (busy && busy !== g.key) || !fbConfigured ? 0.5 : 1 }]}
                onPress={() => createWithMode(g.key)}
                disabled={!!busy || !fbConfigured}
                activeOpacity={0.82}
                accessibilityRole="button"
              >
                <View style={styles.flex}>
                  <Text style={styles.gameName}>{t(g.name)}</Text>
                  <Text style={styles.gameRule}>{t(g.rule)}</Text>
                </View>
                {busy === g.key
                  ? <ActivityIndicator color={INK} style={styles.art} />
                  : <Image source={art} style={styles.art} resizeMode="contain" accessibilityElementsHidden importantForAccessibility="no" />}
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingTop: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  gap: { marginTop: 26 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  center: { alignSelf: 'center' },
  code: { flex: 1, minHeight: 52, borderRadius: 4, paddingHorizontal: 14, fontSize: 24, letterSpacing: 5, fontFamily: FONT.stamp },
  input: { flex: 1, minHeight: 48, borderRadius: 4, paddingHorizontal: 14, fontSize: 17, fontFamily: FONT.semibold },
  small: { fontSize: 14, lineHeight: 19, marginTop: 6 },
  body: { fontSize: 15, lineHeight: 21 },
  pseudo: { flex: 1, fontSize: 20, fontWeight: '700' },
  games: { gap: 8, marginTop: 10 },
  game: { borderRadius: 4, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingLeft: 14, paddingRight: 8, minHeight: 78 },
  gameName: { color: INK, fontSize: 18, lineHeight: 22, fontWeight: '800' },
  gameRule: { color: INK, fontSize: 14, lineHeight: 18, fontWeight: '600', marginTop: 3 },
  art: { width: 76, height: 57 },
  warn: { borderRadius: 4, padding: 14, gap: 4, marginBottom: 20 },
  warnTitle: { fontSize: 17, fontWeight: '800' },
});
