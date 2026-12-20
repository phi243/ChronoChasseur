import React, { useEffect, useState } from 'react';
import { View, Image, StyleSheet, ScrollView, Switch, TouchableOpacity, ActivityIndicator, TextInput, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDialog } from '../components/AppDialog';
import { useReminderPermission } from '../hooks/useReminderPermission';
import { getCurrentUid, initFirebase, ensureAnonymousAuth } from '../services/firebaseClient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme, type ThemeMode } from '../theme/ThemeContext';
import {
  getSettings, setHapticsEnabled, setSoundEnabled,
  setDailyReminderEnabled, setReminderTime,
  setEraDistribution, setAnimationsReduced,
  setMultiplayerPseudo,
  resetStats, resetBadges, resetAllProgress,
  type EraDistribution, type HomeDecor,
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

import { APP_ICONS, canChooseAppIcon, chooseAppIcon, currentAppIcon, type AppIconName } from '../services/appIconService';
import { getEraLabel } from '../constants/game';
import { ERA_LOOKS } from '../constants/eras';
import { posterEra } from '../home/HomeTab';
import { Text, FONT } from '../ui/Text';
import Glyph from '../ui/Glyph';
import Decor from '../ui/Decor';
import { Button, Chip, Heading, Segmented, TextLink } from '../ui/kit';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Reglages'>;

export default function SettingsScreen() {
  const { colors, themeMode, setThemeMode, homeDecor, setHomeDecor } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const t = useT();
  const dialog = useDialog();
  const { enableReminder } = useReminderPermission();
  const { language, setLanguage, availableLanguages } = useLanguage();
  const [fbState, setFbState] = useState<'connecting' | 'ok' | 'error'>(getCurrentUid() ? 'ok' : 'connecting');

  const [haptics, setHaptics] = useState(getSettings().hapticsEnabled);
  const [sound, setSound] = useState(getSettings().soundEnabled);
  const [dailyOn, setDailyOn] = useState(getSettings().dailyReminderEnabled);
  const [hour, setHour] = useState(getSettings().dailyReminderHour);
  const [minute, setMinute] = useState(getSettings().dailyReminderMinute);
  const [eraDist, setEraDist] = useState<EraDistribution>(getSettings().eraDistribution);
  const [animReduced, setAnimReduced] = useState<boolean>(getSettings().animationsReduced);
  const [icon, setIcon] = useState<AppIconName>(currentAppIcon());
  const [nextNotif, setNextNotif] = useState<string | null>(null);

  // Pseudo en ligne (modifié sur place).
  const [mpPseudo, setMpPseudo] = useState<string>(getSettings().multiplayerPseudo);
  const [mpEditing, setMpEditing] = useState<boolean>(false);
  const [mpDraft, setMpDraft] = useState<string>(getSettings().multiplayerPseudo);

  // Téléchargement des événements de la langue active.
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
      title: t('settings.galleryClear'), message: t('settings.galleryClearBody'),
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

  const onChangeIcon = (name: AppIconName) => {
    setIcon(name);
    chooseAppIcon(name);
    dialog.toast(t('settings.iconLater'));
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

  const version = (Constants?.expoConfig?.version) ?? '1.0.0';
  const buildNum = (Constants?.expoConfig?.android?.versionCode) ?? '—';

  const activeLangLabel = availableLanguages.find((l) => l.code === language)?.label ?? language;
  const online = !isFirebaseConfigured()
    ? t('settings.firebaseStatusMissing')
    : fbState === 'ok' ? t('settings.firebaseStatusOK') : fbState === 'connecting' ? t('settings.firebaseStatusConnecting') : t('settings.firebaseStatusError');

  const toggle = (label: string, value: boolean, onChange: (v: boolean) => void, info?: string) => (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <View style={styles.flex}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        {info ? <Text style={[styles.info, { color: colors.textDim }]}>{info}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ false: colors.border, true: colors.text }}
        thumbColor={value ? colors.background : '#FFFFFF'}
      />
    </View>
  );
  const action = (label: string, onPress: () => void, opts: { info?: string; danger?: boolean } = {}) => (
    <TouchableOpacity style={[styles.row, { borderBottomColor: colors.border }]} onPress={onPress} activeOpacity={0.65} accessibilityRole="button">
      <View style={styles.flex}>
        <Text style={[styles.label, { color: opts.danger ? colors.danger : colors.text }]}>{label}</Text>
        {opts.info ? <Text style={[styles.info, { color: colors.textDim }]}>{opts.info}</Text> : null}
      </View>
      <Glyph name="right" size={16} color={colors.textDim} />
    </TouchableOpacity>
  );
  const stepper = (value: number, minus: () => void, plus: () => void, minusLabel: string, plusLabel: string) => (
    <View style={styles.stepper}>
      <TouchableOpacity onPress={minus} style={[styles.step, { backgroundColor: colors.surface }]} accessibilityRole="button" accessibilityLabel={minusLabel}>
        <Text style={[styles.stepTxt, { color: colors.text }]} maxFontSizeMultiplier={1.2}>−</Text>
      </TouchableOpacity>
      <Text style={[styles.time, { color: colors.text }]} maxFontSizeMultiplier={1.2}>{String(value).padStart(2, '0')}</Text>
      <TouchableOpacity onPress={plus} style={[styles.step, { backgroundColor: colors.surface }]} accessibilityRole="button" accessibilityLabel={plusLabel}>
        <Text style={[styles.stepTxt, { color: colors.text }]} maxFontSizeMultiplier={1.2}>+</Text>
      </TouchableOpacity>
    </View>
  );

  const decors: { key: HomeDecor; era: (typeof ERA_LOOKS)[number]['key']; label: string }[] = [
    { key: 'daily', era: posterEra('daily').key, label: t('settings.decorDaily') },
    ...ERA_LOOKS.map((e) => ({ key: e.key as HomeDecor, era: e.key, label: getEraLabel(e.key) })),
  ];

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 28 }]} keyboardShouldPersistTaps="handled">
      {/* ===== Apparence ===== */}
      <Heading>{t('settings.sectionAppearance')}</Heading>
      <Segmented
        style={styles.block}
        options={[
          { key: 'system', label: t('settings.themeSystem') },
          { key: 'light', label: t('settings.themeLight') },
          { key: 'dark', label: t('settings.themeDark') },
        ] as { key: ThemeMode; label: string }[]}
        value={themeMode}
        onChange={setThemeMode}
      />

      <Text style={[styles.sub, { color: colors.text }]}>{t('settings.homeDecor')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.tiles}>
        {decors.map((d) => {
          const on = homeDecor === d.key;
          return (
            <TouchableOpacity key={d.key} onPress={() => setHomeDecor(d.key)} activeOpacity={0.8} style={styles.tile} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <View style={[styles.frame, { borderColor: on ? colors.text : 'transparent' }]}>
                <Decor era={d.era} mini height={58} style={styles.thumb} />
              </View>
              <Text style={[styles.tileTxt, { color: colors.text, fontWeight: on ? '700' : '500' }]} numberOfLines={2}>{d.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {canChooseAppIcon && (
        <>
          <Text style={[styles.sub, { color: colors.text }]}>{t('settings.appIcon')}</Text>
          <View style={styles.icons}>
            {APP_ICONS.map((i) => {
              const on = icon === i.name;
              const label = t(`settings.icons.${i.name}`);
              return (
                <TouchableOpacity key={i.name} onPress={() => onChangeIcon(i.name)} activeOpacity={0.8} style={styles.icon} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }}>
                  <View style={[styles.frame, styles.iconFrame, { borderColor: on ? colors.text : 'transparent' }]}>
                    <Image source={i.image} style={styles.iconImg} fadeDuration={0} />
                  </View>
                  <Text style={[styles.tileTxt, { color: colors.text, fontWeight: on ? '700' : '500' }]} numberOfLines={1}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}

      {/* ===== Langue ===== */}
      <Heading style={styles.section}>{t('settings.sectionLanguage')}</Heading>
      <View style={styles.chips}>
        {availableLanguages.map((l) => (
          <Chip key={l.code} label={l.label} on={language === l.code} onPress={() => { if (!langLoading) onChangeLanguage(l.code); }} />
        ))}
      </View>
      <View style={styles.line}>
        {langLoading
          ? <Text style={[styles.info, styles.flex, { color: colors.text }]}>{t('settings.langLoading', { lang: activeLangLabel })}{langProgress > 0 ? ` (${langProgress})` : ''}</Text>
          : <Text style={[styles.info, styles.flex, { color: colors.text }]}>{t('settings.langEventsCount', { lang: activeLangLabel, n: langCount.toLocaleString() })}</Text>}
        {langLoading || reloading
          ? <ActivityIndicator color={colors.text} />
          : <TextLink label={t('encyclopedia.loadMore')} onPress={onReloadEventsForLang} style={styles.center} />}
      </View>

      {/* ===== Jeu ===== */}
      <Heading style={styles.section}>{t('settings.sectionGame')}</Heading>
      <Text style={[styles.sub, styles.first, { color: colors.text }]}>{t('settings.eraDistribution')}</Text>
      <Segmented
        options={[{ key: 'equitable', label: t('settings.eraDistribFair') }, { key: 'naturel', label: t('settings.eraDistribNatural') }] as { key: EraDistribution; label: string }[]}
        value={eraDist}
        onChange={onChangeEraDist}
      />
      <Text style={[styles.info, styles.note, { color: colors.textDim }]}>{t(eraDist === 'equitable' ? 'settings.eraDistribFairDesc' : 'settings.eraDistribNaturalDesc')}</Text>
      {toggle(t('settings.soundsHaptics'), haptics, onToggleHaptics)}
      {toggle(t('settings.soundsUI'), sound, onToggleSound)}
      {toggle(t('settings.animationsLabel'), !animReduced, onToggleAnim)}
      {toggle(t('settings.gallerySensitive'), sensitiveOn, onToggleSensitive, t('settings.gallerySensitiveDesc'))}

      {/* ===== Rappel ===== */}
      <Heading style={styles.section}>{t('settings.sectionNotifications')}</Heading>
      {toggle(t('settings.notifDaily'), dailyOn, onToggleDaily, dailyOn && nextNotif ? nextNotif : undefined)}
      {dailyOn && (
        <View style={[styles.row, { borderBottomColor: colors.border }]}>
          <Text style={[styles.label, styles.flex, { color: colors.text }]}>{t('settings.notifDailyTime')}</Text>
          {stepper(hour, () => onChangeHour(-1), () => onChangeHour(1), t('settings.hourMinus'), t('settings.hourPlus'))}
          {stepper(minute, () => onChangeMinute(-5), () => onChangeMinute(5), t('settings.minuteMinus'), t('settings.minutePlus'))}
        </View>
      )}

      {/* ===== En ligne ===== */}
      <Heading style={styles.section}>{t('settings.sectionMultiplayer')}</Heading>
      {mpEditing ? (
        <View style={styles.line}>
          <TextInput
            value={mpDraft}
            onChangeText={setMpDraft}
            placeholder={t('multiplayer.pseudoPlaceholder')}
            accessibilityLabel={t('settings.multiplayerPseudoLabel')}
            placeholderTextColor={colors.textDim}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            maxLength={16}
            style={[styles.input, { color: colors.text, backgroundColor: colors.surface }]}
          />
          <Button label={t('common.save')} onPress={onSaveMpPseudo} />
        </View>
      ) : (
        action(mpPseudo || t('multiplayer.pseudoNotSet'), () => { setMpDraft(mpPseudo || generateDefaultPseudo()); setMpEditing(true); }, { info: t('settings.multiplayerPseudoLabel') })
      )}
      <View style={[styles.row, { borderBottomColor: colors.border }]}>
        <Text style={[styles.label, styles.flex, { color: colors.text }]}>{t('settings.firebaseStatusLabel')}</Text>
        <Text style={[styles.state, { color: fbState === 'ok' ? colors.success : fbState === 'error' ? colors.danger : colors.textDim }]}>{online}</Text>
      </View>

      {/* ===== Données ===== */}
      <Heading style={styles.section}>{t('settings.sectionData')}</Heading>
      {action(t('settings.galleryClear'), onClearImages, { info: t('settings.galleryStorage', { n: imgStore.count, mb: (imgStore.bytes / 1048576).toFixed(1) }) })}
      {action(t('settings.replayTutorial'), () => navigation.navigate('Tutoriel'))}
      {action(t('settings.resetStats'), () => confirmAndRun(t('settings.resetStats'), t('settings.resetStatsConfirm'), resetStats), { danger: true })}
      {action(t('settings.resetBadges'), () => confirmAndRun(t('settings.resetBadges'), t('settings.resetBadgesConfirm'), resetBadges), { danger: true })}
      {action(t('settings.resetAll'), () => confirmAndRun(t('settings.resetAll'), t('settings.resetAllConfirm'), resetAllProgress), { danger: true })}

      {/* ===== À propos ===== */}
      <Heading style={styles.section}>{t('settings.sectionAbout')}</Heading>
      {action(t('settings.contentCredits'), () => { Linking.openURL(WIKI_LICENSE_URL).catch(() => {}); }, { info: t('settings.contentCreditsDesc') })}
      {PRIVACY_POLICY_URL ? action(t('settings.privacyPolicy'), () => { Linking.openURL(PRIVACY_POLICY_URL).catch(() => {}); }) : null}
      <Text style={[styles.version, { color: colors.textDim }]}>{t('app.name')} {version} ({buildNum})</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignSelf: 'center' },
  scroll: { paddingHorizontal: 18, paddingTop: 8, width: '100%', maxWidth: 720, alignSelf: 'center' },
  section: { marginTop: 32 },
  block: { marginTop: 12 },
  sub: { fontSize: 16, fontWeight: '700', marginTop: 20, marginBottom: 10 },
  first: { marginTop: 12 },
  bleed: { marginHorizontal: -18 },
  tiles: { gap: 8, paddingHorizontal: 16 },
  tile: { width: 108 },
  frame: { borderWidth: 3, borderRadius: 6, padding: 2 },
  thumb: { height: 66, borderRadius: 3 },
  tileTxt: { fontSize: 14, lineHeight: 18, marginTop: 5, textAlign: 'center' },
  icons: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  icon: { flex: 1, alignItems: 'center' },
  iconFrame: { borderRadius: 18 },
  iconImg: { width: 62, height: 62, borderRadius: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, minHeight: 56, paddingVertical: 9 },
  label: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
  info: { fontSize: 14, lineHeight: 19 },
  note: { marginTop: 8 },
  state: { fontSize: 15, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  step: { width: 40, height: 40, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { fontSize: 20, fontWeight: '700' },
  time: { fontSize: 18, fontWeight: '700', minWidth: 26, textAlign: 'center' },
  input: { flex: 1, minHeight: 48, borderRadius: 4, paddingHorizontal: 14, fontSize: 17, fontFamily: FONT.semibold },
  version: { fontSize: 14, textAlign: 'center', marginTop: 20 },
});
