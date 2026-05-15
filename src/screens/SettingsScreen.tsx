import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Switch, TouchableOpacity,
  SafeAreaView, StatusBar, Alert, Platform, ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme, ThemeMode, ThemeColorKey } from '../theme/ThemeContext';
import {
  getSettings, setHapticsEnabled, setSoundEnabled,
  setDailyReminderEnabled, setReminderTime, setOnboardingCompleted,
  setEraDistribution, setAnimationsReduced,
  resetStats, resetBadges, resetAllProgress,
  EraDistribution,
} from '../services/settingsService';
import {
  rescheduleDailyReminder, getNextNotificationInfo, cancelAllNotifications,
} from '../services/notificationService';
import { play as playSound } from '../services/soundService';
import { useT, useLanguage } from '../i18n/LanguageContext';
import type { LangCode } from '../i18n';
import {
  countAvailableEvents, ensureEnoughEventsForLang, forceFetchMoreForLang,
} from '../services/wikiEventsService';
import type { WikiLang } from '../services/wikiEventsService';
import Constants from 'expo-constants';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Reglages'>;

export default function SettingsScreen() {
  const { colors, theme, themeMode, themeColor, palettes, setThemeMode, setThemeColor } = useTheme();
  const navigation = useNavigation<Nav>();
  const t = useT();
  const { language, setLanguage, availableLanguages } = useLanguage();

  const [haptics, setHaptics] = useState(getSettings().hapticsEnabled);
  const [sound, setSound] = useState(getSettings().soundEnabled);
  const [dailyOn, setDailyOn] = useState(getSettings().dailyReminderEnabled);
  const [hour, setHour] = useState(getSettings().dailyReminderHour);
  const [minute, setMinute] = useState(getSettings().dailyReminderMinute);
  const [eraDist, setEraDist] = useState<EraDistribution>(getSettings().eraDistribution);
  const [animReduced, setAnimReduced] = useState<boolean>(getSettings().animationsReduced);
  const [nextNotif, setNextNotif] = useState<string | null>(null);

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
  useEffect(() => { refreshLangCount(); }, [language]);

  const onToggleHaptics = async (v: boolean) => { setHaptics(v); await setHapticsEnabled(v); };
  const onToggleSound = async (v: boolean) => {
    setSound(v); await setSoundEnabled(v); if (v) playSound('click');
  };
  const onToggleAnim = async (v: boolean) => {
    const reduced = !v;
    setAnimReduced(reduced);
    await setAnimationsReduced(reduced);
  };

  const onToggleDaily = async (v: boolean) => {
    setDailyOn(v); await setDailyReminderEnabled(v);
    await rescheduleDailyReminder(); await refreshNextNotif();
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

  /**
   * L8 — Sur changement de langue, on déclenche en arrière-plan le fetch
   * d'événements pour la nouvelle langue (s'il y en a moins de 400 en base).
   */
  const onChangeLanguage = async (code: LangCode) => {
    await setLanguage(code);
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

  /**
   * L8 — Bouton manuel « Recharger les événements dans cette langue ».
   * Force un fetch supplémentaire (~40 jours) pour la langue active.
   */
  const onReloadEventsForLang = async () => {
    if (reloading) return;
    setReloading(true);
    try {
      const r = await forceFetchMoreForLang(language as WikiLang, 40);
      Alert.alert(
        t('common.success'),
        t('encyclopedia.addedToast', { added: r.added, total: r.totalNow }),
      );
      setLangCount(r.totalNow);
    } catch {
      Alert.alert(t('common.error'), t('common.retry'));
    } finally {
      setReloading(false);
    }
  };

  const confirmAndRun = (
    title: string, message: string, action: () => Promise<void>, ctaLabel?: string
  ) => {
    Alert.alert(title, message, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: ctaLabel ?? t('common.confirm'),
        style: 'destructive',
        onPress: async () => {
          await action();
          Alert.alert(t('common.success'), t('settings.dataResetDone'));
        },
      },
    ]);
  };

  const handleReplayOnboarding = async () => {
    await setOnboardingCompleted(false);
    navigation.navigate('Onboarding');
  };

  const version = (Constants?.expoConfig?.version) ?? '1.0.0';
  const buildNum = (Constants?.expoConfig?.android?.versionCode) ?? '—';

  const MODE_OPTIONS: { key: ThemeMode; labelKey: string; icon: string }[] = [
    { key: 'system', labelKey: 'settings.themeSystem', icon: '📱' },
    { key: 'light',  labelKey: 'settings.themeLight',  icon: '☀️' },
    { key: 'dark',   labelKey: 'settings.themeDark',   icon: '🌙' },
  ];

  const ERA_DISTRIB_OPTIONS: { key: EraDistribution; labelKey: string; descKey: string }[] = [
    { key: 'equitable', labelKey: 'settings.eraDistribFair',    descKey: 'settings.eraDistribFairDesc' },
    { key: 'naturel',   labelKey: 'settings.eraDistribNatural', descKey: 'settings.eraDistribNaturalDesc' },
  ];

  const langLabelByCode: Record<string, string> = {};
  for (const lng of availableLanguages) langLabelByCode[lng.code] = lng.label;
  const activeLangLabel = langLabelByCode[language] ?? language.toUpperCase();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ScrollView contentContainerStyle={styles.scroll}>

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
                        backgroundColor: active ? colors.primary : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => onChangeLanguage(lng.code)}
                    activeOpacity={0.7}
                    disabled={!!langLoading}
                  >
                    <Text style={styles.langFlag}>{lng.flag}</Text>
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

            {/* L8 — Indicateur de chargement langue */}
            {langLoading && (
              <View style={[styles.langStatusRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
                <ActivityIndicator size="small" color={colors.primary} style={{ marginRight: 8 }} />
                <Text style={{ color: colors.text, fontSize: 12, flex: 1 }}>
                  {t('settings.langLoading', { lang: langLabelByCode[langLoading] ?? langLoading })}
                  {langProgress > 0 ? ` (${langProgress})` : ''}
                </Text>
              </View>
            )}

            {/* L8 — Statut events pour la langue active + bouton de rechargement */}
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
                        backgroundColor: active ? colors.primary : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setThemeMode(opt.key)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.segIcon}>{opt.icon}</Text>
                    <Text style={[styles.segLabel, { color: active ? '#fff' : colors.text }]}>{t(opt.labelKey)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={[styles.rowCol, { borderBottomWidth: 0 }]}>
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
                  >
                    <View style={[styles.swatchDot, { backgroundColor: palette.swatch }]} />
                    <Text style={[styles.swatchLabel, { color: active ? palette.swatch : colors.text, fontWeight: active ? '700' : '500' }]}>
                      {palette.label}
                    </Text>
                    {active && <Text style={[styles.swatchCheck, { color: palette.swatch }]}>✓</Text>}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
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
                        backgroundColor: active ? colors.primary : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => onChangeEraDist(opt.key)}
                    activeOpacity={0.7}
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
                  onMinus={() => onChangeHour(-1)} onPlus={() => onChangeHour(1)} colors={colors} />
                <Text style={[styles.timeColon, { color: colors.text }]}>:</Text>
                <TimePicker label={String(minute).padStart(2, '0')}
                  onMinus={() => onChangeMinute(-5)} onPlus={() => onChangeMinute(5)} colors={colors} />
              </View>
            </View>
          )}

          {nextNotif && (
            <Text style={[styles.timeInfo, { color: colors.textDim, borderTopColor: colors.border }]}>
              📅 {nextNotif}
            </Text>
          )}
        </View>

        {/* === Données === */}
        <Text style={[styles.section, { color: colors.textDim }]}>{t('settings.sectionData').toUpperCase()}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ActionRow
            label={t('onboarding.start')} icon="🎓"
            onPress={handleReplayOnboarding}
            colors={colors} />

          <ActionRow
            label={t('settings.dataReset')}
            desc={t('settings.dataResetConfirm')}
            icon="📊" danger
            onPress={() => confirmAndRun(
              t('settings.dataReset'),
              t('settings.dataResetConfirm'),
              resetStats,
            )}
            colors={colors} />

          <ActionRow
            label={t('badges.title')} icon="🏅" danger
            onPress={() => confirmAndRun(
              t('badges.title'),
              t('settings.dataResetConfirm'),
              resetBadges,
            )}
            colors={colors} />

          <ActionRow
            label={t('settings.dataReset')} desc="Stats + badges + notifications" icon="⚠️"
            danger last
            onPress={() => confirmAndRun(
              t('settings.dataReset'),
              t('settings.dataResetConfirm'),
              async () => {
                await resetAllProgress();
                await cancelAllNotifications();
                await refreshNextNotif();
              },
            )}
            colors={colors} />
        </View>

        {/* === À propos === */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 16 }]}>
          <Row label="Chrono-Chasseur" desc={t('settings.versionLabel', { v: `${version} (build ${buildNum})` })} colors={colors} />
          <Row label="Platform" desc={`${Platform.OS} ${Platform.Version}`} colors={colors} last />
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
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
      {rightExtra}
    </View>
  );
}

interface ActionRowProps { label: string; desc?: string; icon: string; onPress: () => void; danger?: boolean; colors: any; last?: boolean; }
function ActionRow({ label, desc, icon, onPress, danger, colors, last }: ActionRowProps) {
  return (
    <TouchableOpacity
      style={[styles.row, { borderBottomColor: last ? 'transparent' : colors.border }]}
      onPress={onPress} activeOpacity={0.6}
    >
      <Text style={styles.actionIcon}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: danger ? '#C5391E' : colors.text }]}>{label}</Text>
        {desc ? <Text style={[styles.rowDesc, { color: colors.textDim }]}>{desc}</Text> : null}
      </View>
      <Text style={[styles.actionChevron, { color: colors.textDim }]}>›</Text>
    </TouchableOpacity>
  );
}

interface TimePickerProps { label: string; onMinus: () => void; onPlus: () => void; colors: any; }
function TimePicker({ label, onMinus, onPlus, colors }: TimePickerProps) {
  return (
    <View style={styles.timeBox}>
      <TouchableOpacity onPress={onMinus} style={[styles.timeBtn, { backgroundColor: colors.background }]}>
        <Text style={[styles.timeBtnTxt, { color: colors.text }]}>−</Text>
      </TouchableOpacity>
      <Text style={[styles.timeValue, { color: colors.text }]}>{label}</Text>
      <TouchableOpacity onPress={onPlus} style={[styles.timeBtn, { backgroundColor: colors.background }]}>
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
  actionIcon: { fontSize: 22, marginRight: 12 },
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

  // Sélecteur de langue
  langGrid: { gap: 8, flexDirection: 'column' },
  langBtn: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 14,
    borderRadius: 10, borderWidth: 1, gap: 12,
  },
  langFlag: { fontSize: 22 },
  langLabel: { fontSize: 15, fontWeight: '600', flex: 1 },
  langCheck: { fontSize: 16, fontWeight: '800' },

  // L8 — bandeau de chargement langue
  langStatusRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 8, paddingHorizontal: 10,
    borderRadius: 8, borderWidth: 1,
  },
  langReloadBtn: {
    paddingVertical: 10, paddingHorizontal: 12,
    borderRadius: 8, borderWidth: 1, alignItems: 'center',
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
