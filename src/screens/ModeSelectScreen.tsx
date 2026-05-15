import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  SafeAreaView, StatusBar, ActivityIndicator,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { ERAS, CATEGORIES } from '../constants/game';
import { countAvailableEvents } from '../services/wikiEventsService';
import { getEncyclopediaSummary } from '../services/encyclopediaService';
import { getCountryLabelTranslated } from '../utils/country';
import type { RootStackParamList } from '../navigation/AppNavigator';

/**
 * ModeSelectScreen (L7) — sélecteur générique pour 3 sous-modes :
 *   - 'thematique' → choix de catégorie (CATEGORIES)
 *   - 'siecle'     → choix de siècle (-3500..2099 par tranche de 100)
 *   - 'pays'       → choix de pays (depuis l'encyclopédie)
 *
 * Toutes les chaînes passent par t() (i18n) et chaque mode a un seuil
 * minimum d'événements (5) pour démarrer une partie correcte.
 */

type Nav = NativeStackNavigationProp<RootStackParamList, 'ModeSelect'>;
type RouteT = RouteProp<RootStackParamList, 'ModeSelect'>;

const ERA_LABEL_KEY: Record<string, string> = {
  prehistoire: 'eras.prehistory',
  antiquite: 'eras.antiquity',
  moyen_age: 'eras.middleAges',
  renaissance: 'eras.renaissance',
  lumieres: 'eras.enlightenment',
  xix: 'eras.nineteenth',
  xx: 'eras.twentieth',
  xxi: 'eras.twentyFirst',
};

const MIN_EVENTS = 5;

interface CenturyOption {
  key: string;
  label: string;
  yearMin: number;
  yearMax: number;
}

function buildCenturies(t: (k: string, p?: any) => string): CenturyOption[] {
  // Génère une liste de siècles allant de -3500 à 2099 par tranche de 100.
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
  return result.reverse(); // du plus récent au plus ancien
}

export default function ModeSelectScreen() {
  const { colors, theme } = useTheme();
  const t = useT();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteT>();
  const type = route.params?.type ?? 'thematique';

  const [loading, setLoading] = useState(true);
  const [totalEvents, setTotalEvents] = useState(0);
  const [countries, setCountries] = useState<{ key: string; label: string; total: number }[]>([]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const total = await countAvailableEvents();
        setTotalEvents(total);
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

  const goPlay = (params: any) => {
    navigation.navigate('Jeu', params);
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

          {/* Mode THÉMATIQUE : catégories */}
          {type === 'thematique' && CATEGORIES.map((c: any) => (
            <TouchableOpacity
              key={c.key}
              style={[styles.row, {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderLeftColor: c.color,
                borderLeftWidth: 4,
              }]}
              onPress={() => goPlay({ mode: 'thematique', category: c.key })}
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
              onPress={() => goPlay({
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
                onPress={() => goPlay({ mode: 'pays', countryKey: c.key })}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  headerSub: { fontSize: 11, marginTop: 4 },

  scroll: { padding: 16, gap: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center',
    padding: 14, borderRadius: 12, borderWidth: 1, marginBottom: 8,
  },
  rowTitle: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  rowSub:   { fontSize: 12 },
  arrow:    { fontSize: 24, marginLeft: 8 },

  loader: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  emptyBox: { padding: 32, alignItems: 'center', justifyContent: 'center' },
});
