import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Image, ScrollView, StyleSheet, TextInput, ActivityIndicator, TouchableOpacity, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList, GameFilters } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { CATEGORIES, END_YEAR, START_YEAR, getCategoryLabel } from '../constants/game';
import { INK } from '../constants/eras';
import { gameArt, type PlayableGame } from '../constants/gameArt';
import { isImageMode, modeInfo } from '../constants/modes';
import { getBestScore } from '../database/sessions';
import { loadEncyclopedia } from '../services/encyclopediaService';
import { getLaunchMemory, type PlayWith } from '../services/settingsService';
import { getCountryLabelTranslated } from '../utils/country';
import { cleanFilters, filterKindOf, sessionModeKey } from '../utils/gameFilters';
import { onlineDescFor, startGame } from '../utils/playLauncher';
import { useOnlineError } from '../components/useOnlineError';
import { TutorialTarget, useTutorialScroller } from '../tutorial/TutorialContext';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';
import StatusBand from '../ui/StatusBand';
import { Button, Chip, Heading, Segmented } from '../ui/kit';

type Props = NativeStackScreenProps<RootStackParamList, 'Lancer'>;
type Pick = 'all' | 'theme' | 'century' | 'country';

/** Nombre minimum d'événements pour proposer un pays. */
const MIN_EVENTS = 5;

const RULE: Record<PlayableGame, string> = {
  marathon: 'modes.marathon.desc',
  sprint: 'modes.sprint.desc',
  expert: 'modes.expert.desc',
  libre: 'modes.free.desc',
  avantapres: 'modes.avantApres.desc',
  frise: 'modes.frise.desc',
  img_epoque: 'gallery.epochDesc',
  img_quiz: 'gallery.quizDesc',
};

/**
 * Lancer une partie : avec qui, et avec quelles fiches. Tout tient sur un
 * écran, et les derniers choix sont déjà cochés.
 */
export default function LaunchScreen({ route, navigation }: Props) {
  const { game } = route.params;
  const { colors } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const showOnlineError = useOnlineError();
  const images = isImageMode(game);
  const { art, color } = gameArt(game);

  const scroll = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  useTutorialScroller((dy) => scroll.current?.scrollTo({ y: Math.max(0, scrollY.current + dy), animated: true }));

  const memory = getLaunchMemory().games[game];
  const [who, setWho] = useState<PlayWith>(memory?.who ?? 'solo');
  const [filters, setFilters] = useState<GameFilters>(memory?.filters ?? {});
  const kind = filterKindOf(filters);
  const [pick, setPick] = useState<Pick>(kind === 'thematique' ? 'theme' : kind === 'siecle' ? 'century' : kind === 'pays' ? 'country' : 'all');
  const [busy, setBusy] = useState(false);
  const [best, setBest] = useState(0);
  const [countries, setCountries] = useState<{ key: string; label: string; total: number }[] | null>(null);
  const [search, setSearch] = useState('');

  const key = sessionModeKey(game, filters);
  useEffect(() => { getBestScore(key).then(setBest).catch(() => {}); }, [key]);

  useEffect(() => {
    if (pick !== 'country' || countries) return;
    loadEncyclopedia().then(({ summary }) => {
      setCountries(Object.entries(summary.byCountry)
        .filter(([, v]) => v.total >= MIN_EVENTS)
        .sort(([, a], [, b]) => b.total - a.total)
        .map(([k, v]) => ({ key: k, label: getCountryLabelTranslated(k), total: v.total })));
    }).catch(() => setCountries([]));
  }, [pick, countries]);

  const centuries = useMemo(() => {
    const out: { key: string; label: string; yearMin: number; yearMax: number }[] = [];
    for (let start = START_YEAR; start <= END_YEAR; start += 100) {
      out.push({
        key: String(start),
        label: start < 0
          ? t('game.centuryBC', { n: Math.floor(Math.abs(start) / 100) })
          : t('game.century', { n: Math.floor(start / 100) + 1 }),
        yearMin: start,
        yearMax: Math.min(start + 99, END_YEAR),
      });
    }
    return out.reverse();
  }, [t]);

  const choosePick = (p: Pick) => { setPick(p); if (p === 'all') setFilters({}); };
  // Un onglet ouvert sans choix : on joue avec toutes les fiches.
  const ready = cleanFilters(filters);

  const play = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await startGame(navigation, game, { who, filters: images ? undefined : ready });
    } catch (err) {
      showOnlineError(err, () => { startGame(navigation, game, { who: 'solo', filters: ready }).catch(() => {}); });
    } finally {
      setBusy(false);
    }
  };

  // À deux ou en ligne, les règles changent : la phrase suit le choix.
  const rule = who === 'solo' ? t(RULE[game])
    : images ? t(who === 'local' ? 'gallery.playDuoDesc' : 'gallery.playOnlineDesc')
      : who === 'online' ? onlineDescFor(game, t)
        : t(game === 'avantapres' ? 'duo.avantApresDesc' : game === 'frise' ? 'duo.friseDesc' : game === 'expert' ? 'duo.expertDesc' : 'duo.classicDesc');

  const shown = (countries ?? []).filter((c) => c.label.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={64}
      >
        <View style={{ backgroundColor: color, paddingTop: insets.top + 6 }}>
          <View style={styles.inner}>
            <View style={styles.bar}>
              <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12} style={styles.back} accessibilityRole="button" accessibilityLabel={t('common.back')}>
                <Glyph name="close" size={24} color={INK} />
              </TouchableOpacity>
              {best > 0 && <Text style={styles.best}>{t('home.bestScore', { n: best.toLocaleString() })}</Text>}
            </View>
            <Text style={styles.title} accessibilityRole="header">{t(modeInfo(game).labelKey)}</Text>
            <View style={styles.hero}>
              <Text style={[styles.rule, styles.flex]}>{rule}</Text>
              <Image source={art} style={styles.art} resizeMode="contain" accessibilityElementsHidden importantForAccessibility="no" />
            </View>
          </View>
        </View>

        <View style={[styles.inner, styles.body]}>
          <TutorialTarget id="launch.who">
            <Heading>{t('launch.who')}</Heading>
            <Segmented
              style={styles.gapTop}
              options={[
                { key: 'solo', label: t('launch.solo') },
                { key: 'local', label: t('launch.local') },
                { key: 'online', label: t('launch.online') },
              ]}
              value={who}
              onChange={setWho}
            />
          </TutorialTarget>

          {!images && (
            <TutorialTarget id="launch.cards">
              <Heading style={styles.gapBig}>{t('launch.cards')}</Heading>
              <View style={styles.tabs} accessibilityRole="tablist">
                {(['all', 'theme', 'century', 'country'] as const).map((p) => {
                  const on = pick === p;
                  return (
                    <TouchableOpacity
                      key={p}
                      onPress={() => choosePick(p)}
                      style={[styles.tab, { borderColor: on ? colors.surface : colors.border, backgroundColor: on ? colors.surface : colors.background }, on && styles.tabOn]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[styles.tabTxt, { color: colors.text }]}>{t(`launch.${p}`)}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={[styles.tray, pick === 'all' && styles.trayShut, { backgroundColor: colors.surface }]}>
                {pick === 'theme' && CATEGORIES.map((c) => (
                  <Chip key={c.key} style={styles.chip} label={getCategoryLabel(c.key)} on={filters.category === c.key} onPress={() => setFilters({ category: c.key })} />
                ))}
                {pick === 'century' && centuries.map((c) => (
                  <Chip key={c.key} style={styles.chip} label={c.label} on={filters.yearMin === c.yearMin && kind === 'siecle'} onPress={() => setFilters({ yearMin: c.yearMin, yearMax: c.yearMax })} />
                ))}
                {pick === 'country' && (countries === null
                  ? <ActivityIndicator color={colors.text} style={styles.flex} />
                  : countries.length === 0
                    ? <Text style={[styles.trayTxt, { color: colors.text }]}>{t('countryPicker.noEventsForCountry')}</Text>
                    : (
                      <>
                        {countries.length > 12 && (
                          <TextInput
                            value={search}
                            onChangeText={setSearch}
                            placeholder={t('launch.searchCountry')}
                            accessibilityLabel={t('launch.searchCountry')}
                            placeholderTextColor={colors.textDim}
                            style={[styles.search, { backgroundColor: colors.background, color: colors.text }]}
                          />
                        )}
                        {shown.map((c) => (
                          <Chip key={c.key} style={styles.chip} label={`${c.label} ${c.total}`} on={filters.countryKey === c.key} onPress={() => setFilters({ countryKey: c.key })} />
                        ))}
                      </>
                    ))}
              </View>
            </TutorialTarget>
          )}
        </View>
      </ScrollView>
      <StatusBand color={color} />

      <View style={[styles.foot, { paddingBottom: insets.bottom + 14, backgroundColor: colors.background }]}>
        <TutorialTarget id="launch.play" style={styles.main}>
          <Button big label={who === 'online' ? t('launch.createRoom') : t('launch.play')} onPress={play} busy={busy} />
        </TutorialTarget>
        {who === 'online' && (
          <Button big kind="soft" label={t('launch.haveCode')} onPress={() => navigation.navigate('MultijoueurAccueil')} style={styles.flex} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingBottom: 24 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  back: { width: 40, height: 44, justifyContent: 'center' },
  best: { color: INK, fontSize: 15, fontWeight: '700' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 4, paddingBottom: 14 },
  title: { color: INK, fontSize: 34, lineHeight: 39, fontWeight: '900', letterSpacing: -0.6, marginTop: 6 },
  rule: { color: INK, fontSize: 15.5, lineHeight: 21, fontWeight: '600' },
  art: { width: 128, height: 96 },
  body: { paddingTop: 20 },
  gapTop: { marginTop: 10 },
  gapBig: { marginTop: 24 },
  tabs: { flexDirection: 'row', gap: 3, marginTop: 12, alignItems: 'flex-end' },
  tab: { flex: 1, minHeight: 40, borderWidth: 2, borderBottomWidth: 0, borderTopLeftRadius: 5, borderTopRightRadius: 5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, paddingVertical: 6 },
  tabOn: { minHeight: 46 },
  tabTxt: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
  tray: { padding: 12, gap: 8, flexDirection: 'row', flexWrap: 'wrap', borderBottomLeftRadius: 4, borderBottomRightRadius: 4, minHeight: 64 },
  trayShut: { padding: 0, minHeight: 10 },
  trayTxt: { fontSize: 15, lineHeight: 21, flexShrink: 1 },
  main: { flex: 1.35 },
  chip: { flexGrow: 1, alignItems: 'center' },
  search: { width: '100%', minHeight: 44, borderRadius: 4, paddingHorizontal: 12, fontSize: 16, fontFamily: 'Archivo-Medium' },
  foot: { flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingTop: 10, width: '100%', maxWidth: 720, alignSelf: 'center' },
});
