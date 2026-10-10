import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  SafeAreaView, StatusBar, ActivityIndicator, Modal, Alert,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { CATEGORIES } from '../constants/game';
import { countAvailableEvents } from '../services/wikiEventsService';
import { getEncyclopediaSummary } from '../services/encyclopediaService';
import { getCountryLabelTranslated } from '../utils/country';
import { getMultiplayerPseudo, getLanguagePref } from '../services/settingsService';
import { createRoom, generateDefaultPseudo } from '../services/multiplayerService';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList, 'ModeSelect'>;
type RouteT = RouteProp<RootStackParamList, 'ModeSelect'>;

interface CenturyOption {
  key: string;
  label: string;
  yearMin: number;
  yearMax: number;
}

const MIN_EVENTS = 5;

function buildCenturies(t: (k: string, p?: any) => string): CenturyOption[] {
  const result: CenturyOption[] = [];
  for (let start = -3500; start < 2100; start += 100) {
    const end = start + 99;
    const centuryNumber = start < 0
      ? Math.floor(Math.abs(start) / 100) + 1
      : Math.floor(start / 100) + 1;
    const label = start < 0
      ? t('game.centuryBC', { n: centuryNumber })
      : t('game.century',   { n: centuryNumber });
    result.push({ key: String(start), label, yearMin: start, yearMax: end });
  }
  return result.reverse();
}

export default function ModeSelectScreen() {
  const { colors, theme } = useTheme();
  const t = useT();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteT>();
  const type = route.params?.type ?? 'thematique';

  const [loading, setLoading] = useState(true);
  const [countries, setCountries] = useState<{ key: string; label: string; total: number }[]>([]);

  // États pour le modal personnalisé
  const [choiceModalVisible, setChoiceModalVisible] = useState(false);
  const [selectedModeConfig, setSelectedModeConfig] = useState<any>(null);
  const [creatingLobby, setCreatingLobby] = useState(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        await countAvailableEvents();
        if (type === 'pays') {
          const sum = await getEncyclopediaSummary();
          const list = Object.entries(sum.byCountry || {})
            .map(([key, v]: any) => ({ key, label: key, total: v.total ?? 0 }))
            .filter((c) => c.total >= MIN_EVENTS)
            .sort((a, b) => b.total - a.total);
          setCountries(list);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [type]);

  const centuries = useMemo(() => buildCenturies(t), [t]);

  const headerTitle = type === 'thematique'
    ? t('modeSelect.pickCategory')
    : type === 'siecle'
      ? t('modeSelect.pickCentury')
      : t('modeSelect.pickCountry');

  const openChoiceModal = (title: string, color: string, params: any) => {
    setSelectedModeConfig({ title, color, params });
    setChoiceModalVisible(true);
  };

  const handlePlaySolo = () => {
    setChoiceModalVisible(false);
    if (selectedModeConfig) {
      navigation.navigate('Jeu', selectedModeConfig.params);
    }
  };

  const handlePlayMultiplayer = async () => {
    if (!selectedModeConfig) return;
    setCreatingLobby(true);
    try {
      const currentPseudo = getMultiplayerPseudo() || generateDefaultPseudo();
      const langPref = getLanguagePref();
      const res = await createRoom(
        currentPseudo, 
        langPref, 
        selectedModeConfig.params.mode, 
        selectedModeConfig.params
      );
      setChoiceModalVisible(false);
      navigation.navigate('MultijoueurLobby', { code: res.code, role: 'host' });
    } catch (err) {
      Alert.alert(t('common.error'), t('multiplayer.errGeneric'));
    } finally {
      setCreatingLobby(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />

      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>{headerTitle}</Text>
        <Text style={[styles.headerSub, { color: colors.textDim }]}>
          {t('modeSelect.minEventsHint', { n: MIN_EVENTS })}
        </Text>
      </View>

      {loading ? (
        <View style={styles.loader}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.textDim, marginTop: 8 }}>{t('common.loading')}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>

          {/* Mode THÉMATIQUE */}
          {type === 'thematique' && CATEGORIES.map((c: any) => (
            <TouchableOpacity
              key={c.key}
              style={[styles.row, {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderLeftColor: c.color,
                borderLeftWidth: 4,
              }]}
              onPress={() => openChoiceModal(c.label, c.color, { mode: 'thematique', category: c.key })}
              activeOpacity={0.75}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>{c.label}</Text>
              </View>
              <Text style={[styles.arrow, { color: c.color }]}>›</Text>
            </TouchableOpacity>
          ))}

          {/* Mode SIÈCLE */}
          {type === 'siecle' && centuries.map((c) => (
            <TouchableOpacity
              key={c.key}
              style={[styles.row, {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderLeftColor: colors.primary,
                borderLeftWidth: 4,
              }]}
              onPress={() => openChoiceModal(c.label, colors.primary, {
                mode: 'siecle',
                yearMin: c.yearMin,
                yearMax: c.yearMax,
              })}
              activeOpacity={0.75}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>{c.label}</Text>
                <Text style={[styles.rowSub, { color: colors.textDim }]}>
                  {c.yearMin} → {c.yearMax}
                </Text>
              </View>
              <Text style={[styles.arrow, { color: colors.primary }]}>›</Text>
            </TouchableOpacity>
          ))}

          {/* Mode PAYS */}
          {type === 'pays' && countries.length === 0 && (
            <View style={styles.emptyBox}>
              <Text style={{ color: colors.textDim, textAlign: 'center' }}>
                {t('countryPicker.noEventsForCountry')}
              </Text>
            </View>
          )}
          {type === 'pays' && countries.map((c) => {
            const translated = getCountryLabelTranslated(c.key, t) || c.label;
            return (
              <TouchableOpacity
                key={c.key}
                style={[styles.row, {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderLeftColor: colors.primary,
                  borderLeftWidth: 4,
                }]}
                onPress={() => openChoiceModal(translated, colors.primary, { mode: 'pays', countryKey: c.key })}
                activeOpacity={0.75}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>{translated}</Text>
                  <Text style={[styles.rowSub, { color: colors.textDim }]}>
                    {t('countryPicker.eventsAvailable', { n: c.total })}
                  </Text>
                </View>
                <Text style={[styles.arrow, { color: colors.primary }]}>›</Text>
              </TouchableOpacity>
            );
          })}

          <View style={{ height: 24 }} />
        </ScrollView>
      )}

      {/* COMPOSANT MODAL PERSONNALISÉ UNIQUE */}
      <Modal
        visible={choiceModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setChoiceModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {selectedModeConfig && (
              <>
                <View style={[styles.modalHeaderStrip, { backgroundColor: selectedModeConfig.color }]} />
                <Text style={[styles.modalTitle, { color: colors.text }]}>{selectedModeConfig.title}</Text>
                <Text style={[styles.modalSubtitle, { color: colors.textDim }]}>
                  {t('multiplayer.subtitle')}
                </Text>

                <View style={styles.modalButtonContainer}>
                  <TouchableOpacity 
                    style={[styles.modalBtn, { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1 }]} 
                    onPress={handlePlaySolo}
                  >
                    <Text style={[styles.modalBtnIcon, { color: selectedModeConfig.color }]}>👤</Text>
                    <View style={styles.modalBtnTextContainer}>
                      <Text style={[styles.modalBtnTitle, { color: colors.text }]}>Mode Solo</Text>
                      <Text style={[styles.modalBtnDesc, { color: colors.textDim }]}>Joue à ton rythme et perfectionne tes connaissances</Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    style={[styles.modalBtn, { backgroundColor: colors.background, borderColor: selectedModeConfig.color, borderWidth: 1.5 }]} 
                    onPress={handlePlayMultiplayer}
                    disabled={creatingLobby}
                  >
                    {creatingLobby ? (
                      <ActivityIndicator color={selectedModeConfig.color} style={{ marginHorizontal: 12 }} />
                    ) : (
                      <Text style={styles.modalBtnIcon}>⚔️</Text>
                    )}
                    <View style={styles.modalBtnTextContainer}>
                      <Text style={[styles.modalBtnTitle, { color: selectedModeConfig.color }]}>Salon en Ligne</Text>
                      <Text style={[styles.modalBtnDesc, { color: colors.textDim }]}>Lance un salon de duel et défie un joueur avec ce thème</Text>
                    </View>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity 
                  style={[styles.modalCloseBtn, { backgroundColor: colors.border }]} 
                  onPress={() => setChoiceModalVisible(false)}
                >
                  <Text style={[styles.modalCloseBtnTxt, { color: colors.text }]}>{t('common.cancel')}</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  headerSub: { fontSize: 11, marginTop: 4 },
  scroll: { padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, borderWidth: 1, marginBottom: 8 },
  rowTitle: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  rowSub:   { fontSize: 12 },
  arrow:    { fontSize: 24, marginLeft: 8 },
  loader: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyBox: { padding: 32, alignItems: 'center', justifyContent: 'center' },

  // Styles du Modal de choix
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.56)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalBox: { width: '100%', maxWidth: 360, borderRadius: 20, borderWidth: 1, overflow: 'hidden', paddingBottom: 20, alignItems: 'center', elevation: 20, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  modalHeaderStrip: { width: '100%', height: 6 },
  modalTitle: { fontSize: 22, fontWeight: '800', marginTop: 20, textAlign: 'center' },
  modalSubtitle: { fontSize: 13, marginTop: 4, marginBottom: 20, textAlign: 'center', paddingHorizontal: 20 },
  modalButtonContainer: { width: '100%', paddingHorizontal: 16, gap: 12, marginBottom: 20 },
  modalBtn: { width: '100%', flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 14 },
  modalBtnIcon: { fontSize: 24, marginHorizontal: 10 },
  modalBtnTextContainer: { flex: 1 },
  modalBtnTitle: { fontSize: 16, fontWeight: '700', marginBottom: 2 },
  modalBtnDesc: { fontSize: 11, lineHeight: 15 },
  modalCloseBtn: { paddingVertical: 12, paddingHorizontal: 32, borderRadius: 12, minWidth: 120, alignItems: 'center' },
  modalCloseBtnTxt: { fontSize: 14, fontWeight: '700' },
});