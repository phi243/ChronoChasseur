/**
 * src/screens/MultiplayerHomeScreen.tsx — L13 + L15-HF3
 *
 * Hub multijoueur en ligne :
 *   - Affiche le pseudo courant + bouton « Modifier »
 *   - Bouton « Créer un salon » → crée un room, navigue vers Lobby (hôte)
 *   - Bouton « Rejoindre » → input code 6 char → navigue vers Lobby (invité)
 *
 * Si Firebase n'est pas configuré, affiche un encart "Configuration manquante"
 * avec instructions courtes (le détail est dans le fichier `firebaseConfig.ts`).
 *
 * L15-HF3 — Fix « clavier qui cache le champ Code salon » sur Android :
 *   - `KeyboardAvoidingView` : `behavior='padding'` sur les deux plateformes
 *     (avant : `undefined` sur Android → le composant ne faisait rien).
 *   - `keyboardVerticalOffset` ajusté pour compenser la status bar Android.
 *   - `ScrollView` : `keyboardShouldPersistTaps='handled'` (les boutons restent
 *     cliquables clavier ouvert) + `keyboardDismissMode='interactive'`.
 *   - Quand le `TextInput` code reçoit le focus, on scrolle automatiquement
 *     pour positionner le champ sous le clavier (via `measureLayout` + ref).
 *   - Padding bas augmenté pour laisser de la place au clavier.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  StatusBar, ScrollView, TextInput, ActivityIndicator,
  KeyboardAvoidingView, Platform, findNodeHandle,
} from 'react-native';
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
  validatePseudo, generateDefaultPseudo, multiplayerErrorKey,
} from '../services/multiplayerService';
import {
  initFirebase, isFirebaseReady, ensureAnonymousAuth,
} from '../services/firebaseClient';
import { isFirebaseConfigured } from '../services/firebaseConfig';
import OptionSheet, { type SheetOption } from '../components/OptionSheet';
import { MODE_INFO } from '../constants/modes';

type Nav = NativeStackNavigationProp<RootStackParamList, 'MultijoueurAccueil'>;

export default function MultiplayerHomeScreen() {
  const { colors, theme } = useTheme();
  const navigation = useNavigation<Nav>();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const showError = (message: string) => dialog.show({ title: t('common.error'), message });

  const [pseudo, setPseudo] = useState<string>(getMultiplayerPseudo() || '');
  const [editing, setEditing] = useState<boolean>(!getMultiplayerPseudo());
  const [pseudoDraft, setPseudoDraft] = useState<string>(
    getMultiplayerPseudo() || generateDefaultPseudo(),
  );
  const [joinCode, setJoinCode] = useState<string>('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [modeSheet, setModeSheet] = useState(false);
  const [fbReady, setFbReady] = useState<boolean>(isFirebaseReady());
  const [fbConfigured] = useState<boolean>(isFirebaseConfigured());

  // L15-HF3 — refs pour scroller jusqu'au champ « code salon » au focus.
  const scrollRef = useRef<ScrollView | null>(null);
  const codeInputRef = useRef<TextInput | null>(null);

  /**
   * L15-HF3 — scrolle automatiquement pour que le champ code salon soit
   * visible au-dessus du clavier quand l'utilisateur le tape. Marche même
   * si le clavier prend ~40 % de l'écran sur Android.
   */
  const scrollToCodeInput = () => {
    const input = codeInputRef.current;
    const scroller = scrollRef.current;
    if (!input || !scroller) return;
    const scrollNode = findNodeHandle(scroller);
    if (scrollNode == null) return;
    setTimeout(() => {
      try {
        (input as unknown as { measureLayout?: (
          ref: number,
          ok: (x: number, y: number, w: number, h: number) => void,
          ko?: () => void,
        ) => void }).measureLayout?.(
          scrollNode,
          (_x, y) => {
            // On retire ~110 px pour laisser de l'air au-dessus du champ.
            const target = Math.max(0, y - 110);
            scroller.scrollTo({ y: target, animated: true });
          },
          () => {},
        );
      } catch {
        // Si measureLayout n'est pas dispo (rare), on scrolle en bout de page.
        scroller.scrollToEnd({ animated: true });
      }
    }, 50);
  };

  useEffect(() => {
    if (!fbConfigured) return;
    (async () => {
      await initFirebase();
      const uid = await ensureAnonymousAuth();
      setFbReady(!!uid);
    })();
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
    if (err === 'too-short') {
      showError(t('multiplayer.pseudoTooShort'));
      return;
    }
    if (err === 'too-long') {
      showError(t('multiplayer.pseudoTooLong'));
      return;
    }
    if (err === 'invalid-chars') {
      showError(t('multiplayer.pseudoInvalidChars'));
      return;
    }
    const trimmed = pseudoDraft.trim();
    await setMultiplayerPseudo(trimmed);
    setPseudo(trimmed);
    setEditing(false);
  };

  /** Bouton « Créer » : vérifications, puis choix du mode de jeu du salon. */
  const onCreate = () => {
    if (!pseudo) {
      showError(t('multiplayer.pseudoRequired'));
      setEditing(true);
      return;
    }
    if (!fbReady) {
      showError(t('multiplayer.firebaseNotReady'));
      return;
    }
    setModeSheet(true);
  };

  const createWithMode = async (mode: string) => {
    if (!pseudo) {
      showError(t('multiplayer.pseudoRequired'));
      setEditing(true);
      return;
    }
    if (!fbReady) {
      showError(t('multiplayer.firebaseNotReady'));
      return;
    }
    setBusy('create');
    try {
      const res = await createRoom(pseudo, language as any, mode);
      navigation.replace('MultijoueurLobby', { code: res.code, role: 'host' });
    } catch (err: any) {
      showError(t(multiplayerErrorKey(err?.message)));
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
    if (!fbReady) {
      showError(t('multiplayer.firebaseNotReady'));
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
      showError(t(multiplayerErrorKey(err?.message)));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'padding'}
        keyboardVerticalOffset={Platform.OS === 'android' ? 24 : 0}
        style={{ flex: 1 }}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.title, { color: colors.text }]}>{t('multiplayer.title')}</Text>
          <Text style={[styles.subtitle, { color: colors.textDim }]}>{t('multiplayer.subtitle')}</Text>

          {!fbConfigured && (
            <View style={[styles.warnBox, { backgroundColor: colors.surface, borderColor: '#D85A30' }]}>
              <Text style={[styles.warnTitle, { color: '#D85A30' }]}>
                {t('multiplayer.notConfiguredTitle')}
              </Text>
              <Text style={[styles.warnBody, { color: colors.text }]}>
                {t('multiplayer.notConfiguredBody')}
              </Text>
            </View>
          )}

          {/* === PSEUDO === */}
          <Text style={[styles.section, { color: colors.textDim }]}>
            {t('multiplayer.pseudoSection').toUpperCase()}
          </Text>
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {editing ? (
              <>
                <TextInput
                  value={pseudoDraft}
                  onChangeText={setPseudoDraft}
                  placeholder={t('multiplayer.pseudoPlaceholder')}
                  placeholderTextColor={colors.textDim}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={16}
                  style={[styles.input, {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.background,
                  }]}
                />
                <Text style={[styles.help, { color: colors.textDim }]}>
                  {t('multiplayer.pseudoHelp')}
                </Text>
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  onPress={onSavePseudo}
                  activeOpacity={0.8}
                >
                  <Text style={styles.primaryBtnTxt}>{t('common.save')}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <View style={styles.pseudoRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.pseudoVal, { color: colors.text }]}>{pseudo}</Text>
                  <Text style={[styles.help, { color: colors.textDim }]}>
                    {t('multiplayer.pseudoCurrent')}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => { setPseudoDraft(pseudo); setEditing(true); }}
                  style={[styles.editBtn, { borderColor: colors.border }]}
                  activeOpacity={0.7}
                >
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>
                    {t('multiplayer.editPseudo')}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* === CRÉER === */}
          <Text style={[styles.section, { color: colors.textDim }]}>
            {t('multiplayer.createSection').toUpperCase()}
          </Text>
          <TouchableOpacity
            style={[styles.bigBtn, {
              backgroundColor: colors.primary,
              opacity: busy || !fbReady ? 0.6 : 1,
            }]}
            onPress={onCreate}
            disabled={!!busy || !fbReady}
            activeOpacity={0.85}
          >
            {busy === 'create' ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Text style={styles.bigBtnTitle}>{t('multiplayer.createBtn')}</Text>
                <Text style={styles.bigBtnSub}>{t('multiplayer.createBtnSub')}</Text>
              </>
            )}
          </TouchableOpacity>

          {/* === REJOINDRE === */}
          <Text style={[styles.section, { color: colors.textDim }]}>
            {t('multiplayer.joinSection').toUpperCase()}
          </Text>
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.label, { color: colors.text }]}>
              {t('multiplayer.codeLabel')}
            </Text>
            <TextInput
              ref={codeInputRef}
              value={joinCode}
              onChangeText={(t) => setJoinCode(normalizeCode(t))}
              onFocus={scrollToCodeInput}
              placeholder="ABCDEF"
              placeholderTextColor={colors.textDim}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={6}
              returnKeyType="go"
              onSubmitEditing={() => { if (isValidCode(joinCode)) onJoin(); }}
              style={[styles.codeInput, {
                color: colors.text,
                borderColor: colors.border,
                backgroundColor: colors.background,
              }]}
            />
            <TouchableOpacity
              style={[styles.primaryBtn, {
                backgroundColor: colors.primary,
                opacity: busy || !fbReady || !isValidCode(joinCode) ? 0.6 : 1,
              }]}
              onPress={onJoin}
              disabled={!!busy || !fbReady || !isValidCode(joinCode)}
              activeOpacity={0.85}
            >
              {busy === 'join' ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnTxt}>{t('multiplayer.joinBtn')}</Text>
              )}
            </TouchableOpacity>
          </View>

          <Text style={[styles.footer, { color: colors.textDim }]}>
            {t('multiplayer.footer')}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>

      <OptionSheet
        visible={modeSheet}
        title={t('multiplayer.createBtn')}
        subtitle={t('duo.chooseMode')}
        onClose={() => setModeSheet(false)}
        options={([
          { key: 'classique', icon: 'locate-outline', color: MODE_INFO.marathon.color, title: t('duo.classic'), desc: t('duo.classicOnlineDesc'), onPress: () => createWithMode('classique') },
          { key: 'course', icon: 'speedometer-outline', color: MODE_INFO.sprint.color, title: t('multiplayer.modeRace'), desc: t('duo.raceOnlineDesc'), onPress: () => createWithMode('course') },
          { key: 'avantapres', icon: MODE_INFO.avantapres.icon, color: MODE_INFO.avantapres.color, title: t('modes.avantApres.name'), desc: t('duo.avantApresDesc'), onPress: () => createWithMode('avantapres') },
          { key: 'frise', icon: MODE_INFO.frise.icon, color: MODE_INFO.frise.color, title: t('modes.frise.name'), desc: t('duo.friseDesc'), onPress: () => createWithMode('frise') },
          { key: 'img_epoque', icon: MODE_INFO.img_epoque.icon, color: MODE_INFO.img_epoque.color, title: t('modes.imgEpoch.name'), desc: t('gallery.onlineEpochDesc'), onPress: () => createWithMode('img_epoque') },
          { key: 'img_quiz', icon: MODE_INFO.img_quiz.icon, color: MODE_INFO.img_quiz.color, title: t('modes.imgQuiz.name'), desc: t('gallery.onlineQuizDesc'), onPress: () => createWithMode('img_quiz') },
          { key: 'expert', icon: MODE_INFO.expert.icon, color: MODE_INFO.expert.color, title: t('modes.expert.name'), desc: t('duo.expertOnlineDesc'), onPress: () => createWithMode('expert') },
        ] as SheetOption[])}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe:    { flex: 1 },
  // L15-HF3 — paddingBottom augmenté pour laisser de l'espace au clavier
  // quand on tape le code salon (le champ est en bas de l'écran).
  scroll:  { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 320 },
  title:   { fontSize: 26, fontWeight: '800', textAlign: 'center', letterSpacing: -0.5 },
  subtitle:{ fontSize: 14, textAlign: 'center', marginTop: 4, marginBottom: 8 },
  section: {
    fontSize: 10, fontWeight: '700', textTransform: 'uppercase',
    letterSpacing: 0.8, marginTop: 22, marginBottom: 10,
  },
  card:    { borderRadius: 14, borderWidth: 1, padding: 16 },
  label:   { fontSize: 13, fontWeight: '600', marginBottom: 8 },
  help:    { fontSize: 11, marginTop: 6 },
  input: {
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 12,
    paddingVertical: 10, fontSize: 16,
  },
  codeInput: {
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 12,
    paddingVertical: 12, fontSize: 22, fontWeight: '700',
    letterSpacing: 4, textAlign: 'center', marginBottom: 12,
  },
  primaryBtn: {
    marginTop: 12, paddingVertical: 14, borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 15, letterSpacing: 0.4 },
  bigBtn: {
    borderRadius: 14, paddingVertical: 18, paddingHorizontal: 16,
    alignItems: 'center',
  },
  bigBtnTitle: { color: '#fff', fontSize: 17, fontWeight: '800', letterSpacing: 0.4 },
  bigBtnSub:   { color: '#fff', fontSize: 12, marginTop: 4, opacity: 0.9 },
  pseudoRow:   { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pseudoVal:   { fontSize: 18, fontWeight: '700' },
  editBtn: {
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8,
  },
  warnBox: {
    borderRadius: 12, borderWidth: 1.5, padding: 12, marginTop: 12,
  },
  warnTitle: { fontSize: 14, fontWeight: '800', marginBottom: 4 },
  warnBody:  { fontSize: 12, lineHeight: 17 },
  footer: {
    fontSize: 11, textAlign: 'center', marginTop: 24, lineHeight: 16,
  },
});
