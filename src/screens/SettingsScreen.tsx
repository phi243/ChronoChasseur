import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Switch, TouchableOpacity,
  StatusBar, Platform, ActivityIndicator, TextInput, Linking,
} from 'react-native';
import { useDialog } from '../components/AppDialog';
import { useReminderPermission } from '../hooks/useReminderPermission';
import { getCurrentUid, initFirebase, ensureAnonymousAuth } from '../services/firebaseClient';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { describeAccount } from '../services/accountService';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme, ThemeMode, ThemeColorKey } from '../theme/ThemeContext';
import {
  getSettings, setHapticsEnabled, setSoundEnabled,
  setDailyReminderEnabled, setReminderTime, setOnboardingCompleted,
  setEraDistribution, setAnimationsReduced,
  // L13 hotfix : la persistance du décor parchemin est maintenant gérée via
  // ThemeContext.setParchmentEnabled (qui appelle le service en interne).
  // On n'importe plus setParchmentEnabled ici.
  setMultiplayerPseudo,
  resetStats, resetBadges, resetAllProgress,
  EraDistribution,
} from '../services/settingsService';
import {
  rescheduleDailyReminder, getNextNotificationInfo, ensureAndroidChannel,
} from '../services/notificationService';
import { play as playSound } from '../services/soundService';
import { useT, useLanguage } from '../i18n/LanguageContext';
import type { LangCode } from '../i18n';
import {
  countAvailableEvents, ensureEnoughEventsForLang, forceFetchMoreForLang,
} from '../services/wikiEventsService';
import type { WikiLang } from '../services/wikiEventsService';
import { validatePseudo, generateDefaultPseudo, PSEUDO_ERROR_KEY } from '../services/multiplayerService';
import { syncNow, replaceCloudAfterReset, hasLinkedAccount } from '../services/cloudSyncService';
import { withTimeout } from '../utils/async';
import { isFirebaseConfigured } from '../services/firebaseConfig';
import { WIKI_LICENSE_URL, PRIVACY_POLICY_URL } from '../constants/links';
import { showsSensitiveImages, setShowSensitiveImages } from '../services/settingsService';
import { getImageStorage, clearImageStorage } from '../services/imageService';
import Constants from 'expo-constants';

import AppIcon, { type IconName } from '../components/AppIcon';
type Nav = NativeStackNavigationProp<RootStackParamList, 'Reglages'>;

const PALETTE_LABEL_KEYS: Record<ThemeColorKey, string> = {
  green: 'settings.themeColorGreen',
  blue: 'settings.themeColorBlue',
  purple: 'settings.themeColorPurple',
  amber: 'settings.themeColorAmber',
};

export default function SettingsScreen() {
  const {
    colors, theme, themeMode, themeColor, palettes,
    setThemeMode, setThemeColor,
    // L13 hotfix : on lit l'état parchemin depuis le context (pour que le
    // Switch et `<ParchmentBackground/>` se re-render ensemble).
    parchmentEnabled,
    setParchmentEnabled: setThemeParchment,
  } = useTheme();
  const navigation = useNavigation<Nav>();
  const t = useT();
  const dialog = useDialog();
  const { enableReminder } = useReminderPermission();
  const { language, setLanguage, availableLanguages } = useLanguage();
  const [fbState, setFbState] = useState<'connecting' | 'ok' | 'error'>(getCurrentUid() ? 'ok' : 'connecting');
  const [accountInfo, setAccountInfo] = useState(describeAccount());
  useFocusEffect(React.useCallback(() => { setAccountInfo(describeAccount()); }, []));

  const [haptics, setHaptics] = useState(getSettings().hapticsEnabled);
  const [sound, setSound] = useState(getSettings().soundEnabled);
  const [dailyOn, setDailyOn] = useState(getSettings().dailyReminderEnabled);
  const [hour, setHour] = useState(getSettings().dailyReminderHour);
  const [minute, setMinute] = useState(getSettings().dailyReminderMinute);
  const [eraDist, setEraDist] = useState<EraDistribution>(getSettings().eraDistribution);
  const [animReduced, setAnimReduced] = useState<boolean>(getSettings().animationsReduced);
  // L13 hotfix : plus de state local pour le parchemin — on utilise `parchmentEnabled` du context.
  const [nextNotif, setNextNotif] = useState<string | null>(null);

  // L13 — Pseudo multijoueur (édition inline)
  const [mpPseudo, setMpPseudo] = useState<string>(getSettings().multiplayerPseudo);
  const [mpEditing, setMpEditing] = useState<boolean>(false);
  const [mpDraft, setMpDraft] = useState<string>(getSettings().multiplayerPseudo);

  // L8 — état du chargement des events de la langue active
  const [langLoading, setLangLoading] = useState<LangCode | null>(null);
  const [langProgress, setLangProgress] = useState<number>(0);
  const [langCount, setLangCount] = useState<number>(0);
  const [reloading, setReloading] = useState(false);

  const refreshNextNotif = async () => { setNextNotif(await getNextNotificationInfo()); };

  const refreshLangCount = async () => {
    try {
      setLangCount(await countAvailableEvents(language as WikiLang));
    } catch {}
  };

  useEffect(() => { refreshNextNotif(); }, []);

  // État réel de la connexion au multijoueur (et non la simple présence de la config).
  useEffect(() => {
    if (!isFirebaseConfigured()) { setFbState('error'); return; }
    let alive = true;
    (async () => {
      await initFirebase();
      const uid = await ensureAnonymousAuth();
      if (alive) setFbState(uid ? 'ok' : 'error');
    })();
    return () => { alive = false; };
  }, []);
  useEffect(() => { refreshLangCount(); }, [language]);

  // Galerie : images sensibles (masquées par défaut) et espace occupé hors connexion.
  const [sensitiveOn, setSensitiveOn] = useState(showsSensitiveImages());
  const [imgStore, setImgStore] = useState<{ count: number; bytes: number }>({ count: 0, bytes: 0 });
  const refreshImgStore = () => { getImageStorage().then(setImgStore).catch(() => {}); };
  useEffect(() => { refreshImgStore(); }, []);
  const onToggleSensitive = async (v: boolean) => { setSensitiveOn(v); await setShowSensitiveImages(v); };
  const onClearImages = async () => {
    const ok = await dialog.confirm({
      icon: 'trash', title: t('settings.galleryClear'), message: t('settings.galleryClearBody'),
      confirmText: t('common.delete'), destructive: true,
    });
    if (!ok) return;
    await clearImageStorage();
    refreshImgStore();
    dialog.toast(t('settings.galleryCleared'));
  };

  const onToggleHaptics = async (v: boolean) => { setHaptics(v); await setHapticsEnabled(v); };
  const onToggleSound = async (v: boolean) => {
    setSound(v); await setSoundEnabled(v); if (v) playSound('click');
  };
  const onToggleAnim = async (v: boolean) => {
    const reduced = !v;
    setAnimReduced(reduced);
    await setAnimationsReduced(reduced);
  };

  // L13 hotfix : un seul appel au setter du ThemeContext, qui met à jour
  // le state React (re-render immédiat de <ParchmentBackground/>) et
  // persiste en DB en arrière-plan.
  const onToggleParchment = (v: boolean) => {
    setThemeParchment(v);
  };

  // Activation : écran explicatif de l'app, puis demande système si besoin.
  const onToggleDaily = async (v: boolean) => {
    if (v) {
      const enabled = await enableReminder();
      setDailyOn(enabled);
    } else {
      setDailyOn(false);
      await setDailyReminderEnabled(false);
      await rescheduleDailyReminder();
    }
    await refreshNextNotif();
  };

  const onChangeHour = async (delta: number) => {
    const next = (hour + delta + 24) % 24;
    setHour(next); await setReminderTime(next, minute);
    if (dailyOn) await rescheduleDailyReminder(); await refreshNextNotif();
  };

  const onChangeMinute = async (delta: number) => {
    let next = minute + delta;
    if (next < 0) next = 60 + next;
    if (next >= 60) next = next - 60;
    next = Math.floor(next / 5) * 5;
    setMinute(next); await setReminderTime(hour, next);
    if (dailyOn) await rescheduleDailyReminder(); await refreshNextNotif();
  };

  const onChangeEraDist = async (d: EraDistribution) => {
    setEraDist(d); await setEraDistribution(d);
  };

  const onChangeLanguage = async (code: LangCode) => {
    await setLanguage(code);
    // Le canal et le texte de la notification suivent la nouvelle langue.
    ensureAndroidChannel().then(rescheduleDailyReminder).then(refreshNextNotif).catch(() => {});
    const lang = code as WikiLang;
    const current = await countAvailableEvents(lang);
    setLangCount(current);
    if (current >= 400) return;
    setLangLoading(code);
    setLangProgress(current);
    try {
      await ensureEnoughEventsForLang(lang, 400, (n) => setLangProgress(n));
    } catch {}
    finally {
      setLangLoading(null);
      await refreshLangCount();
    }
  };

  const onReloadEventsForLang = async () => {
    if (reloading) return;
    setReloading(true);
    try {
      const r = await forceFetchMoreForLang(language as WikiLang, 40);
      dialog.toast(t('encyclopedia.addedToast', { added: r.added, total: r.totalNow }));
      setLangCount(r.totalNow);
    } catch {
      dialog.show({ title: t('common.error'), message: t('common.networkError') });
    } finally {
      setReloading(false);
    }
  };

  // L13 — Sauver le pseudo multijoueur après validation
  const onSaveMpPseudo = async () => {
    const err = validatePseudo(mpDraft);
    if (err) {
      dialog.show({ title: t('settings.multiplayerPseudoLabel'), message: t(PSEUDO_ERROR_KEY[err]) });
      return;
    }
    const trimmed = mpDraft.trim();
    await setMultiplayerPseudo(trimmed);
    setMpPseudo(trimmed);
    setMpEditing(false);
  };

  /**
   * Réinitialisation : dit exactement ce qui sera effacé, et où. Avec un compte,
   * la sauvegarde en ligne est remplacée elle aussi (sinon elle remettrait tout
   * au lancement suivant).
   */
  const confirmAndRun = async (title: string, message: string, action: () => Promise<void>) => {
    const linked = hasLinkedAccount();
    const ok = await dialog.confirm({
      icon: 'trash',
      title,
      message: `${message}\n\n${t(linked ? 'settings.resetScopeAccount' : 'settings.resetScopePhone')}`,
      confirmText: t(linked ? 'settings.resetEverywhere' : 'common.delete'),
      destructive: true,
    });
    if (!ok) return;
    // Récupère d'abord ce qui a été joué sur un autre téléphone : seul ce que le
    // joueur a choisi d'effacer doit disparaître de son compte.
    if (linked) await withTimeout(syncNow(), 15000, false);
    await action();
    const online = !linked || await withTimeout(replaceCloudAfterReset(), 15000, false);
    dialog.toast(t(online ? 'settings.dataResetDone' : 'settings.dataResetLater'));
  };

  const handleReplayOnboarding = () => {
    navigation.navigate('Tutoriel');
  };

  const version = (Constants?.expoConfig?.version) ?? '1.0.0';
  const buildNum = (Constants?.expoConfig?.android?.versionCode) ?? '—';

  const MODE_OPTIONS: { key: ThemeMode; labelKey: string; icon: IconName }[] = [
    { key: 'system', labelKey: 'settings.themeSystem', icon: 'phone-portrait-outline' },
    { key: 'light',  labelKey: 'settings.themeLight',  icon: 'sunny-outline' },
    { key: 'dark',   labelKey: 'settings.themeDark',   icon: 'moon-outline' },
  ];

  const ERA_DISTRIB_OPTIONS: { key: EraDistribution; labelKey: string; descKey: string }[] = [
    { key: 'equitable', labelKey: 'settings.eraDistribFair',    descKey: 'settings.eraDistribFairDesc' },
    { key: 'naturel',   labelKey: 'settings.eraDistribNatural', descKey: 'settings.eraDistribNaturalDesc' },
  ];

  const langLabelByCode: Record<string, string> = {};
  for (const lng of availableLanguages) langLabelByCode[lng.code] = lng.label;
  const activeLangLabel = langLabelByCode[language] ?? language.toUpperCase();

  const fbConfigured = isFirebaseConfigured();

  return (
    <View style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primaryFill} />
      <ScrollView contentContainerStyle={styles.scroll}>

        {/* === COMPTE === */}
        <Text style={[styles.section, { color: colors.textDim }]}>{t('account.title').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ActionRow
            label={accountInfo.isGuest ? t('account.guestTitle') : (accountInfo.email ?? t('account.linkedTitle'))}
            desc={accountInfo.isGuest ? t('account.guestShort') : t('account.linkedShort')}
            icon={accountInfo.isGuest ? 'phone-portrait-outline' : 'cloud-done-outline'}
            onPress={() => navigation.navigate('Compte')}
            colors={colors}
            last
          />
        </View>

        {/* === LANGUE === */}
        <Text style={[styles.section, { color: colors.textDim }]}>{t('settings.sectionLanguage').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.rowCol, { borderBottomWidth: 0 }]}>
            <View style={{ marginBottom: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>{t('settings.languageLabel')}</Text>
            </View>
            <View style={styles.langGrid}>
              {availableLanguages.map((lng) => {
                const active = language === lng.code;
                const isLoadingThis = langLoading === lng.code;
                return (
                  <TouchableOpacity
                    key={lng.code}
                    style={[
                      styles.langBtn,
                      {
                        backgroundColor: active ? colors.primaryFill : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => onChangeLanguage(lng.code)}
                    activeOpacity={0.7}
                    disabled={!!langLoading}
                    accessibilityRole="button"
                    accessibilityState={{ selected: !!active }}
                  >
                    <View style={[styles.langCode, { borderColor: active ? '#fff' : colors.border }]}>
                      <Text style={[styles.langCodeTxt, { color: active ? '#fff' : colors.textDim }]}>{lng.code.toUpperCase()}</Text>
                    </View>
                    <Text style={[styles.langLabel, { color: active ? '#fff' : colors.text }]}>
                      {lng.label}
                    </Text>
                    {isLoadingThis ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : active ? (
                      <Text style={[styles.langCheck, { color: '#fff' }]}>✓</Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            {langLoading && (
              <View style={[styles.langStatusRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
                <ActivityIndicator size="small" color={colors.primary} style={{ marginRight: 8 }} />
                <Text style={{ color: colors.text, fontSize: 12, flex: 1 }}>
                  {t('settings.langLoading', { lang: langLabelByCode[langLoading] ?? langLoading })}
                  {langProgress > 0 ? ` (${langProgress})` : ''}
                </Text>
              </View>
            )}

            <View style={[styles.langStatusRow, { backgroundColor: colors.background, borderColor: colors.border, marginTop: 8 }]}>
              <Text style={{ color: colors.textDim, fontSize: 12, flex: 1 }}>
                {t('settings.langEventsCount', { lang: activeLangLabel, n: langCount })}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.langReloadBtn, {
                backgroundColor: colors.background,
                borderColor: colors.border,
                marginTop: 8,
              }]}
              onPress={onReloadEventsForLang}
              disabled={reloading || !!langLoading}
              activeOpacity={0.7}
              accessibilityRole="button"
            >
              {reloading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '700' }}>
                  {t('settings.langReload')}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* === Apparence === */}
        <Text style={[styles.section, { color: colors.textDim }]}>{t('settings.sectionAppearance').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.rowCol, { borderBottomColor: colors.border, borderBottomWidth: 1 }]}>
            <View style={{ marginBottom: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>{t('settings.themeMode')}</Text>
            </View>
            <View style={styles.segGroup}>
              {MODE_OPTIONS.map((opt) => {
                const active = themeMode === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[
                      styles.segBtn,
                      {
                        backgroundColor: active ? colors.primaryFill : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setThemeMode(opt.key)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ selected: !!active }}
                  >
                    <AppIcon name={opt.icon} size={16} color={active ? '#fff' : colors.textDim} />
                    <Text style={[styles.segLabel, { color: active ? '#fff' : colors.text }]}>{t(opt.labelKey)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={[styles.rowCol, { borderBottomColor: colors.border, borderBottomWidth: 1 }]}>
            <View style={{ marginBottom: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>{t('settings.themeColor')}</Text>
            </View>
            <View style={styles.swatchGrid}>
              {(Object.keys(palettes) as ThemeColorKey[]).map((key) => {
                const palette = palettes[key];
                const active  = themeColor === key;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[
                      styles.swatchBtn,
                      {
                        backgroundColor: colors.background,
                        borderColor: active ? palette.swatch : colors.border,
                        borderWidth: active ? 2 : 1,
                      },
                    ]}
                    onPress={() => setThemeColor(key)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ selected: !!active }}
                  >
                    <View style={[styles.swatchDot, { backgroundColor: palette.swatch }]} />
                    <Text style={[styles.swatchLabel, { color: active ? palette.swatch : colors.text, fontWeight: active ? '700' : '500' }]}>
                      {t(PALETTE_LABEL_KEYS[key])}
                    </Text>
                    {active && <Text style={[styles.swatchCheck, { color: palette.swatch }]}>✓</Text>}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <Row
            label={t('settings.parchmentLabel')}
            desc={t('settings.parchmentDesc')}
            rightExtra={<Switch value={parchmentEnabled} onValueChange={onToggleParchment} />}
            colors={colors}
            last
          />
        </View>

        {/* === Jeu === */}
        <Text style={[styles.section, { color: colors.textDim }]}>{t('settings.sectionGame').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.rowCol, { borderBottomWidth: 0 }]}>
            <View style={{ marginBottom: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>{t('settings.eraDistribution')}</Text>
            </View>
            <View style={styles.distGroup}>
              {ERA_DISTRIB_OPTIONS.map((opt) => {
                const active = eraDist === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[
                      styles.distBtn,
                      {
                        backgroundColor: active ? colors.primaryFill : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => onChangeEraDist(opt.key)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ selected: !!active }}
                  >
                    <View style={styles.distHeader}>
                      <Text style={[styles.distLabel, { color: active ? '#fff' : colors.text }]}>{t(opt.labelKey)}</Text>
                      {active && <Text style={[styles.distCheck, { color: '#fff' }]}>✓</Text>}
                    </View>
                    <Text style={[styles.distDesc, { color: active ? '#fff' : colors.textDim }]}>{t(opt.descKey)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        {/* L13 === Multijoueur === */}
        <Text style={[styles.section, { color: colors.textDim }]}>{t('settings.sectionMultiplayer').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.rowCol}>
            <View style={{ marginBottom: 8 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>{t('settings.multiplayerPseudoLabel')}</Text>
              <Text style={[styles.rowDesc, { color: colors.textDim }]}>{t('settings.multiplayerPseudoDesc')}</Text>
            </View>
            {mpEditing ? (
              <>
                <TextInput
                  value={mpDraft}
                  onChangeText={setMpDraft}
                  placeholder={t('multiplayer.pseudoPlaceholder')}
                  accessibilityLabel={t('settings.multiplayerPseudoLabel')}
                  placeholderTextColor={colors.textDim}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={16}
                  style={[styles.mpInput, {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.background,
                  }]}
                />
                <View style={styles.mpBtnRow}>
                  <TouchableOpacity
                    style={[styles.mpBtnGhost, { borderColor: colors.border }]}
                    onPress={() => { setMpDraft(mpPseudo); setMpEditing(false); }}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                  >
                    <Text style={{ color: colors.textDim, fontWeight: '700' }}>{t('common.cancel')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.mpBtnPrimary, { backgroundColor: colors.primaryFill }]}
                    onPress={onSaveMpPseudo}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>{t('common.save')}</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <View style={styles.mpDisplayRow}>
                <Text style={[styles.mpValue, { color: colors.text }]}>
                  {mpPseudo || t('multiplayer.pseudoNotSet')}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setMpDraft(mpPseudo || generateDefaultPseudo());
                    setMpEditing(true);
                  }}
                  style={[styles.mpEditBtn, { borderColor: colors.border }]}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                >
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>
                    {mpPseudo ? t('multiplayer.editPseudo') : t('multiplayer.setPseudo')}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View style={[styles.row, { borderBottomColor: 'transparent', borderTopColor: colors.border, borderTopWidth: 1 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>
                {t('settings.firebaseStatusLabel')}
              </Text>
              <Text style={[styles.rowDesc, { color: fbState === 'ok' ? colors.primary : fbState === 'error' ? colors.alert : colors.textDim }]}>
                {!fbConfigured
                  ? t('settings.firebaseStatusMissing')
                  : fbState === 'ok'
                    ? t('settings.firebaseStatusOK')
                    : fbState === 'connecting'
                      ? t('settings.firebaseStatusConnecting')
                      : t('settings.firebaseStatusError')}
              </Text>
            </View>
          </View>
        </View>

        {/* === Sons & retours === */}
        <Text style={[styles.section, { color: colors.textDim }]}>{t('settings.sectionSounds').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Row label={t('settings.soundsHaptics')}
            rightExtra={<Switch value={haptics} onValueChange={onToggleHaptics} />}
            colors={colors} />
          <Row label={t('settings.soundsUI')}
            rightExtra={<Switch value={sound} onValueChange={onToggleSound} />}
            colors={colors} />
          <Row label={t('settings.animationsLabel')}
            desc={animReduced ? t('settings.animationsReduced') : t('settings.animationsOn')}
            rightExtra={<Switch value={!animReduced} onValueChange={onToggleAnim} />}
            colors={colors} last />
        </View>

        {/* === Notifications === */}
        <Text style={[styles.section, { color: colors.textDim }]}>{t('settings.sectionNotifications').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Row label={t('settings.notifDaily')}
            rightExtra={<Switch value={dailyOn} onValueChange={onToggleDaily} />}
            colors={colors} />

          {dailyOn && (
            <View style={[styles.timeRow, { borderTopColor: colors.border }]}>
              <Text style={[styles.timeLabel, { color: colors.textDim }]}>{t('settings.notifDailyTime')}</Text>
              <View style={styles.timeControls}>
                <TimePicker label={String(hour).padStart(2, '0')}
                  onMinus={() => onChangeHour(-1)} onPlus={() => onChangeHour(1)} colors={colors}
                  minusLabel={t('settings.hourMinus')} plusLabel={t('settings.hourPlus')} />
                <Text style={[styles.timeColon, { color: colors.text }]}>:</Text>
                <TimePicker label={String(minute).padStart(2, '0')}
                  onMinus={() => onChangeMinute(-5)} onPlus={() => onChangeMinute(5)} colors={colors}
                  minusLabel={t('settings.minuteMinus')} plusLabel={t('settings.minutePlus')} />
              </View>
            </View>
          )}

          {nextNotif && (
            <Text style={[styles.timeInfo, { color: colors.textDim, borderTopColor: colors.border }]}>
              {nextNotif}
            </Text>
          )}
        </View>

        {/* === Contenu : textes et images sensibles, images hors connexion === */}
        <Text style={[styles.section, { color: colors.textDim }]}>{t('settings.sectionContent').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Row label={t('settings.gallerySensitive')} desc={t('settings.gallerySensitiveDesc')}
            rightExtra={<Switch value={sensitiveOn} onValueChange={onToggleSensitive} />}
            colors={colors} />
          <ActionRow
            label={t('settings.galleryClear')}
            desc={t('settings.galleryStorage', { n: imgStore.count, mb: (imgStore.bytes / 1048576).toFixed(1) })}
            icon="images-outline"
            onPress={onClearImages}
            colors={colors} last />
        </View>

        {/* === Données === */}
        <Text style={[styles.section, { color: colors.textDim }]}>{t('settings.sectionData').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ActionRow
            label={t('settings.replayTutorial')} icon="school-outline"
            onPress={handleReplayOnboarding}
            colors={colors} />

          <ActionRow
            label={t('settings.resetStats')}
            desc={t('settings.resetStatsDesc')}
            icon="stats-chart-outline" danger
            onPress={() => confirmAndRun(t('settings.resetStats'), t('settings.resetStatsConfirm'), resetStats)}
            colors={colors} />

          <ActionRow
            label={t('settings.resetBadges')} icon="ribbon-outline" danger
            onPress={() => confirmAndRun(t('settings.resetBadges'), t('settings.resetBadgesConfirm'), resetBadges)}
            colors={colors} />

          <ActionRow
            label={t('settings.resetAll')} desc={t('settings.resetAllDesc')} icon="trash-outline"
            danger last
            onPress={() => confirmAndRun(t('settings.resetAll'), t('settings.resetAllConfirm'), resetAllProgress)}
            colors={colors} />
        </View>

        {/* === À propos === */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 16 }]}>
          <Row label="Chrono-Chasseur" desc={t('settings.versionLabel', { v: `${version} (build ${buildNum})` })} colors={colors} />
          <Row label={t('settings.platform')} desc={`${Platform.OS} ${Platform.Version}`} colors={colors} />
          <ActionRow
            label={t('settings.contentCredits')} desc={t('settings.contentCreditsDesc')} icon="library-outline"
            onPress={() => { Linking.openURL(WIKI_LICENSE_URL).catch(() => {}); }}
            colors={colors} last={!PRIVACY_POLICY_URL}
          />
          {PRIVACY_POLICY_URL ? (
            <ActionRow
              label={t('settings.privacyPolicy')} desc={t('settings.privacyPolicyDesc')} icon="shield-checkmark-outline"
              onPress={() => { Linking.openURL(PRIVACY_POLICY_URL).catch(() => {}); }}
              colors={colors} last
            />
          ) : null}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

interface RowProps { label: string; desc?: string; rightExtra?: React.ReactNode; colors: any; last?: boolean; }
function Row({ label, desc, rightExtra, colors, last }: RowProps) {
  return (
    <View style={[styles.row, { borderBottomColor: last ? 'transparent' : colors.border }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
        {desc ? <Text style={[styles.rowDesc, { color: colors.textDim }]}>{desc}</Text> : null}
      </View>
      {/* L'interrupteur porte le nom du réglage pour le lecteur d'écran. */}
      {React.isValidElement<{ accessibilityLabel?: string }>(rightExtra)
        ? React.cloneElement(rightExtra, { accessibilityLabel: label })
        : rightExtra}
    </View>
  );
}

interface ActionRowProps { label: string; desc?: string; icon: IconName; onPress: () => void; danger?: boolean; colors: any; last?: boolean; }
function ActionRow({ label, desc, icon, onPress, danger, colors, last }: ActionRowProps) {
  return (
    <TouchableOpacity
      style={[styles.row, { borderBottomColor: last ? 'transparent' : colors.border }]}
      onPress={onPress} activeOpacity={0.6}
      accessibilityRole="button"
    >
      <AppIcon name={icon} size={22} color={danger ? colors.danger : colors.primary} style={styles.actionIcon} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: danger ? colors.danger : colors.text }]}>{label}</Text>
        {desc ? <Text style={[styles.rowDesc, { color: colors.textDim }]}>{desc}</Text> : null}
      </View>
      <Text style={[styles.actionChevron, { color: colors.textDim }]}>›</Text>
    </TouchableOpacity>
  );
}

interface TimePickerProps { label: string; onMinus: () => void; onPlus: () => void; minusLabel: string; plusLabel: string; colors: any; }
function TimePicker({ label, onMinus, onPlus, minusLabel, plusLabel, colors }: TimePickerProps) {
  return (
    <View style={styles.timeBox}>
      <TouchableOpacity onPress={onMinus} accessibilityLabel={minusLabel} style={[styles.timeBtn, { backgroundColor: colors.background }]} accessibilityRole="button">
        <Text style={[styles.timeBtnTxt, { color: colors.text }]}>−</Text>
      </TouchableOpacity>
      <Text style={[styles.timeValue, { color: colors.text }]}>{label}</Text>
      <TouchableOpacity onPress={onPlus} accessibilityLabel={plusLabel} style={[styles.timeBtn, { backgroundColor: colors.background }]} accessibilityRole="button">
        <Text style={[styles.timeBtnTxt, { color: colors.text }]}>+</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 12 },
  section: {
    fontSize: 11, fontWeight: '700', letterSpacing: 0.8,
    marginBottom: 8, marginTop: 16, marginLeft: 4,
  },
  card: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 14, paddingHorizontal: 14, borderBottomWidth: 1,
  },
  rowCol: { paddingVertical: 14, paddingHorizontal: 14 },
  rowLabel: { fontSize: 15, fontWeight: '600' },
  rowDesc: { fontSize: 12, marginTop: 2 },
  actionIcon: { marginRight: 14 },
  actionChevron: { fontSize: 22, marginLeft: 8 },

  segGroup: { flexDirection: 'row', gap: 8 },
  segBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 10, borderRadius: 10, borderWidth: 1, gap: 6,
  },
  segIcon: { fontSize: 14 },
  segLabel: { fontSize: 13, fontWeight: '600' },

  swatchGrid: { gap: 8 },
  swatchBtn: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10,
  },
  swatchDot: { width: 24, height: 24, borderRadius: 12, marginRight: 12 },
  swatchLabel: { fontSize: 14, flex: 1 },
  swatchCheck: { fontSize: 18, fontWeight: '800' },

  distGroup: { gap: 8, flexDirection: 'column' },
  distBtn: {
    width: '100%',
    paddingVertical: 12, paddingHorizontal: 14,
    borderRadius: 10, borderWidth: 1,
  },
  distHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  distLabel: { fontSize: 15, fontWeight: '700' },
  distCheck: { fontSize: 16, fontWeight: '800' },
  distDesc: { fontSize: 12, lineHeight: 17 },

  langGrid: { gap: 8, flexDirection: 'column' },
  langBtn: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 14,
    borderRadius: 10, borderWidth: 1, gap: 12,
  },
  langCode: { borderWidth: 1.5, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, minWidth: 36, alignItems: 'center' },
  langCodeTxt: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  langLabel: { fontSize: 15, fontWeight: '600', flex: 1 },
  langCheck: { fontSize: 16, fontWeight: '800' },

  langStatusRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 8, paddingHorizontal: 10,
    borderRadius: 8, borderWidth: 1,
  },
  langReloadBtn: {
    paddingVertical: 10, paddingHorizontal: 12,
    borderRadius: 8, borderWidth: 1, alignItems: 'center',
  },

  // L13 — pseudo multijoueur
  mpInput: {
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 12,
    paddingVertical: 10, fontSize: 16,
  },
  mpBtnRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  mpBtnGhost: {
    flex: 1, borderWidth: 1, borderRadius: 10,
    paddingVertical: 10, alignItems: 'center',
  },
  mpBtnPrimary: {
    flex: 1, borderRadius: 10,
    paddingVertical: 10, alignItems: 'center',
  },
  mpDisplayRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mpValue:      { fontSize: 16, fontWeight: '700', flex: 1 },
  mpEditBtn: {
    borderWidth: 1, borderRadius: 10,
    paddingVertical: 8, paddingHorizontal: 14,
  },

  timeRow: {
    paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  timeLabel: { fontSize: 13, fontWeight: '600' },
  timeControls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timeBox: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timeBtn: { width: 30, height: 30, borderRadius: 6, justifyContent: 'center', alignItems: 'center' },
  timeBtnTxt: { fontSize: 18, fontWeight: '700' },
  timeValue: { fontSize: 17, fontWeight: '700', minWidth: 28, textAlign: 'center' },
  timeColon: { fontSize: 17, fontWeight: '700' },
  timeInfo: {
    paddingHorizontal: 14, paddingVertical: 10, fontSize: 12, borderTopWidth: 1,
  },
});
