import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, ActivityIndicator,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import {
  CATEGORIES, START_YEAR, END_YEAR, getCategoryLabel, formatYear,
} from '../constants/game';
import { getEncyclopediaSummary } from '../services/encyclopediaService';
import { getCountryLabelTranslated } from '../utils/country';
import { multiplayerErrorKey } from '../services/multiplayerService';
import PlayChoiceModal from '../components/PlayChoiceModal';
import { useDialog } from '../components/AppDialog';
import { MODE_INFO } from '../constants/modes';
import { launchSolo, launchLocal, launchOnline, onlineDescFor } from '../utils/playLauncher';
import { TutorialTarget } from '../tutorial/TutorialContext';
import type { RootStackParamList, GameFilters } from '../navigation/AppNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList, 'ModeSelect'>;
type RouteT = RouteProp<RootStackParamList, 'ModeSelect'>;

interface CenturyOption {
  key: string;
  label: string;
  yearMin: number;
  yearMax: number;
}

/** Nombre minimum d'événements pour proposer un pays. */
const MIN_EVENTS = 5;

function buildCenturies(t: (k: string, p?: any) => string): CenturyOption[] {
  const result: CenturyOption[] = [];
  for (let start = START_YEAR; start <= END_YEAR; start += 100) {
    const end = Math.min(start + 99, END_YEAR);
    // Siècles av. J.-C. : -3000…-2901 = XXXᵉ s. av. J.-C. ; siècles apr. : 1…100 = Iᵉʳ.
    const label = start < 0
      ? t('game.centuryBC', { n: Math.floor(Math.abs(start) / 100) })
      : t('game.century', { n: Math.floor(start / 100) + 1 });
    result.push({ key: String(start), label, yearMin: start, yearMax: end });
  }
  return result.reverse();
}

interface Choice {
  title: string;
  color: string;
  filters: GameFilters;
}

export default function ModeSelectScreen() {
  const { colors, theme } = useTheme();
  const t = useT();
  const dialog = useDialog();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteT>();
  const type = route.params?.type ?? 'thematique';
  // Jeu choisi à l'étape précédente (Marathon, Avant ou après…).
  const game = route.params?.game ?? 'libre';
  const gameName = t(MODE_INFO[game].labelKey);

  useEffect(() => { navigation.setOptions({ title: gameName }); }, [navigation, gameName]);

  const [loading, setLoading] = useState(type === 'pays');
  const [countries, setCountries] = useState<{ key: string; total: number }[]>([]);
  const [choice, setChoice] = useState<Choice | null>(null);

  useEffect(() => {
    if (type !== 'pays') return;
    (async () => {
      setLoading(true);
      try {
        const sum = await getEncyclopediaSummary();
        const list = Object.entries(sum.byCountry || {})
          .map(([key, v]) => ({ key, total: v.total ?? 0 }))
          .filter((c) => c.total >= MIN_EVENTS)
          .sort((a, b) => b.total - a.total);
        setCountries(list);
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

  const playSolo = () => {
    if (!choice) return;
    const filters = choice.filters;
    setChoice(null);
    launchSolo(navigation, game, filters);
  };

  const playLocal = () => {
    if (!choice) return;
    const filters = choice.filters;
    setChoice(null);
    launchLocal(navigation, game, filters);
  };

  const playOnline = async () => {
    if (!choice) return;
    try {
      await launchOnline(navigation, game, choice.filters);
      setChoice(null);
    } catch (err: any) {
      dialog.show({ title: t('common.error'), message: t(multiplayerErrorKey(err?.message)) });
    }
  };

  const Row = ({ title, sub, color, onPress }: { title: string; sub?: string; color: string; onPress: () => void }) => (
    <TouchableOpacity
      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border, borderLeftColor: color }]}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
        {sub ? <Text style={[styles.rowSub, { color: colors.textDim }]}>{sub}</Text> : null}
      </View>
      <Text style={[styles.arrow, { color }]}>›</Text>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />

      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>{headerTitle}</Text>
        <Text style={[styles.headerSub, { color: MODE_INFO[game].color }]}>{t('modeSelect.forGame', { game: gameName })}</Text>
        {type === 'pays' && (
          <Text style={[styles.headerSub, { color: colors.textDim }]}>
            {t('modeSelect.minEventsHint', { n: MIN_EVENTS })}
          </Text>
        )}
      </View>

      {loading ? (
        <View style={styles.loader}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.textDim, marginTop: 8 }}>{t('common.loading')}</Text>
        </View>
      ) : (
        <TutorialTarget id="modeSelect.list" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll}>
          {type === 'thematique' && CATEGORIES.map((c) => (
            <Row
              key={c.key}
              title={getCategoryLabel(c.key)}
              color={c.color}
              onPress={() => setChoice({ title: getCategoryLabel(c.key), color: c.color, filters: { category: c.key } })}
            />
          ))}

          {type === 'siecle' && centuries.map((c) => (
            <Row
              key={c.key}
              title={c.label}
              sub={`${formatYear(c.yearMin)} → ${formatYear(c.yearMax)}`}
              color={colors.primary}
              onPress={() => setChoice({
                title: c.label, color: colors.primary,
                filters: { yearMin: c.yearMin, yearMax: c.yearMax },
              })}
            />
          ))}

          {type === 'pays' && countries.length === 0 && (
            <View style={styles.emptyBox}>
              <Text style={{ color: colors.textDim, textAlign: 'center' }}>
                {t('countryPicker.noEventsForCountry')}
              </Text>
            </View>
          )}
          {type === 'pays' && countries.map((c) => {
            const label = getCountryLabelTranslated(c.key);
            return (
              <Row
                key={c.key}
                title={label}
                sub={t('countryPicker.eventsAvailable', { n: c.total })}
                color={colors.primary}
                onPress={() => setChoice({ title: label, color: colors.primary, filters: { countryKey: c.key } })}
              />
            );
          })}

          <View style={{ height: 24 }} />
        </ScrollView>
        </TutorialTarget>
      )}

      <PlayChoiceModal
        visible={!!choice}
        title={choice ? `${gameName} · ${choice.title}` : ''}
        color={choice?.color ?? colors.primary}
        onClose={() => setChoice(null)}
        onSolo={playSolo}
        onLocal={playLocal}
        onOnline={playOnline}
        onlineDesc={onlineDescFor(game, t)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  headerSub: { fontSize: 11, marginTop: 4 },
  scroll: { padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, borderWidth: 1, borderLeftWidth: 4, marginBottom: 8 },
  rowTitle: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  rowSub:   { fontSize: 12 },
  arrow:    { fontSize: 24, marginLeft: 8 },
  loader: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyBox: { padding: 32, alignItems: 'center', justifyContent: 'center' },
});
