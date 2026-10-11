import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, ScrollView,
  SafeAreaView, StatusBar, ActivityIndicator,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { ERAS, CATEGORIES } from '../constants/game';
import {
  listEncyclopediaEvents,
  getEncyclopediaSummary,
  listAvailableCountries,
  EncyclopediaEvent,
  EncyclopediaSummary,
} from '../services/encyclopediaService';
import { forceFetchMoreForLang } from '../services/wikiEventsService';
import EventDetailModal from '../components/EventDetailModal';
import EmptyState from '../components/EmptyState';
import { useDialog } from '../components/AppDialog';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { getCountryLabelTranslated } from '../utils/country';
import type { WikiLang } from '../services/wikiEventsService';

/**
 * Encyclopédie — L8 + L9 EmptyState.
 *
 * L9 ajoute :
 *   - composant EmptyState plein écran si l'encyclopédie est vide pour la langue
 *     active, avec un CTA "Charger plus" qui déclenche `forceFetchMoreForLang`.
 */

type FilterMode = 'era' | 'country';

const ERA_LABEL_KEY: Record<string, string> = {
  prehistoire: 'eras.prehistory',
  antiquite: 'eras.antiquity',
  moyenage: 'eras.middleAges',
  renaissance: 'eras.renaissance',
  lumieres: 'eras.enlightenment',
  xix: 'eras.nineteenth',
  xx: 'eras.twentieth',
  xxi: 'eras.twentyFirst',
};

function getCategoryColor(key: string): string {
  return CATEGORIES.find((c) => c.key === key)?.color ?? '#8A8A8A';
}

export default function EncyclopediaScreen() {
  const { colors, theme } = useTheme();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const lang = language as WikiLang;

  const [events, setEvents] = useState<EncyclopediaEvent[]>([]);
  const [summary, setSummary] = useState<EncyclopediaSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('era');
  const [eraFilter, setEraFilter] = useState<string>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [seenOnly, setSeenOnly] = useState(false);

  const [selected, setSelected] = useState<EncyclopediaEvent | null>(null);

  const formatYear = useCallback((year: number): string => {
    if (year === 0) return '0';
    if (year < 0) return `${Math.abs(year)} ${t('common.bc')}`;
    return String(year);
  }, [language]);

  const ERA_FILTERS = useMemo(
    () => [
      { key: 'all', label: t('encyclopedia.chipsAll') },
      ...ERAS.map((e) => ({ key: e.key, label: t(ERA_LABEL_KEY[e.key] ?? '') || e.label })),
    ],
    [language]
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [evts, sum] = await Promise.all([
        listEncyclopediaEvents({
          eraKey: filterMode === 'era' && eraFilter !== 'all' ? eraFilter : undefined,
          countryKey: filterMode === 'country' && countryFilter !== 'all' ? countryFilter : undefined,
          search: search || undefined,
          seenOnly,
          lang,
        }),
        getEncyclopediaSummary(lang),
      ]);
      setEvents(evts);
      setSummary(sum);
    } finally {
      setLoading(false);
    }
  }, [filterMode, eraFilter, countryFilter, search, seenOnly, lang]);

  useEffect(() => { refresh(); }, [filterMode, eraFilter, countryFilter, seenOnly, lang]);

  // Recherche : debounce 300 ms
  useEffect(() => {
    const dt = setTimeout(() => { refresh(); }, 300);
    return () => clearTimeout(dt);
  }, [search]);

  const handleLoadMore = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await forceFetchMoreForLang(lang, 40);
      dialog.toast(t('encyclopedia.addedToast', { added: r.added, total: r.totalNow }));
      await refresh();
    } catch {
      dialog.show({ title: t('common.error'), message: t('common.networkError') });
    } finally {
      setLoadingMore(false);
    }
  };

  const seenCount = summary?.seen ?? 0;
  const totalCount = summary?.total ?? 0;
  const progressPct = totalCount > 0 ? Math.min(100, Math.round((seenCount / totalCount) * 100)) : 0;

  // === L9 EmptyState : aucune donnée pour la langue active ===
  if (!loading && totalCount === 0) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
        <EmptyState
          icon="library-outline"
          title={t('encyclopedia.emptyTitle')}
          description={t('encyclopedia.emptyDesc')}
          ctaLabel={loadingMore ? t('common.loading') : t('encyclopedia.loadMore')}
          onCtaPress={loadingMore ? undefined : handleLoadMore}
        />
      </SafeAreaView>
    );
  }

  const eraSummary = (() => {
    if (!summary) return null;
    if (filterMode !== 'era' || eraFilter === 'all') return null;
    return summary.byEra[eraFilter] ?? null;
  })();

  const countryFilters = (() => {
    if (!summary) return [{ key: 'all', label: t('encyclopedia.chipsAll') }];
    const list = listAvailableCountries(summary.byCountry);
    return [
      { key: 'all', label: t('encyclopedia.chipsAll') },
      ...list.map((c) => {
        const translated = getCountryLabelTranslated(c.key) || c.label;
        return { key: c.key, label: `${translated} (${c.total})` };
      }),
    ];
  })();

  const countrySummary = (() => {
    if (!summary) return null;
    if (filterMode !== 'country' || countryFilter === 'all') return null;
    return summary.byCountry[countryFilter] ?? null;
  })();

  const renderItem = ({ item }: { item: EncyclopediaEvent }) => {
    const catColor = getCategoryColor(item.category);
    const yearsText = item.bestEcart === 1
      ? `1 ${t('common.yearShort')}`
      : `${item.bestEcart} ${t('common.yearShortPlural')}`;
    return (
      <TouchableOpacity
        style={[styles.row, {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: item.seen ? 1 : 0.55,
        }]}
        onPress={() => setSelected(item)}
        activeOpacity={0.75}
      >
        <View style={[styles.yearPill, { backgroundColor: catColor + '22', borderColor: catColor }]}>
          <Text style={[styles.yearTxt, { color: catColor }]} numberOfLines={1}>
            {formatYear(item.year)}
          </Text>
        </View>

        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={[styles.sub, { color: colors.textDim }]} numberOfLines={1}>
            {item.seen
              ? `${t('encyclopedia.seenLabel')} · ${item.timesPlayed}× · ${yearsText}`
              : t('badges.locked')}
          </Text>
        </View>

        <Text style={[styles.chev, { color: colors.textDim }]}>›</Text>
      </TouchableOpacity>
    );
  };

  const activeChips = filterMode === 'era' ? ERA_FILTERS : countryFilters;
  const activeKey = filterMode === 'era' ? eraFilter : countryFilter;
  const setActiveKey = filterMode === 'era' ? setEraFilter : setCountryFilter;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />

      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Text style={[styles.headerCount, { color: colors.text }]}>
          {t('encyclopedia.counter', { seen: seenCount.toLocaleString(), total: totalCount.toLocaleString() })}
        </Text>
        <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
          <View style={[styles.progressFill, { backgroundColor: colors.primary, width: `${progressPct}%` }]} />
        </View>
        <Text style={[styles.headerSub, { color: colors.textDim }]}>
          {t('encyclopedia.growthHint')}
        </Text>
        {eraSummary && (
          <Text style={[styles.headerSub, { color: colors.textDim }]}>
            {t('common.era')} : {eraSummary.seen} / {eraSummary.total}
          </Text>
        )}
        {countrySummary && (
          <Text style={[styles.headerSub, { color: colors.textDim }]}>
            {t('common.country')} : {countrySummary.seen} / {countrySummary.total}
          </Text>
        )}
      </View>

      <View style={styles.searchRow}>
        <TextInput
          style={[styles.searchInput, {
            backgroundColor: colors.surface,
            color: colors.text,
            borderColor: colors.border,
          }]}
          placeholder={t('encyclopedia.searchPlaceholder')}
          placeholderTextColor={colors.textDim}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
        />
        <TouchableOpacity
          style={[styles.toggleSeen, {
            backgroundColor: seenOnly ? colors.primary : colors.surface,
            borderColor: seenOnly ? colors.primary : colors.border,
          }]}
          onPress={() => setSeenOnly((v) => !v)}
          activeOpacity={0.75}
        >
          <Text style={{ color: seenOnly ? '#fff' : colors.textDim, fontWeight: '700', fontSize: 11 }}>
            {seenOnly ? `✓ ${t('encyclopedia.seenLabel')}` : t('encyclopedia.chipsAll')}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[styles.toggleBtn, {
            backgroundColor: filterMode === 'era' ? colors.primary : colors.surface,
            borderColor: filterMode === 'era' ? colors.primary : colors.border,
          }]}
          onPress={() => setFilterMode('era')}
        >
          <Text style={{ color: filterMode === 'era' ? '#fff' : colors.text, fontWeight: '700', fontSize: 12 }}>
            {t('encyclopedia.toggleByEra')}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggleBtn, {
            backgroundColor: filterMode === 'country' ? colors.primary : colors.surface,
            borderColor: filterMode === 'country' ? colors.primary : colors.border,
          }]}
          onPress={() => setFilterMode('country')}
        >
          <Text style={{ color: filterMode === 'country' ? '#fff' : colors.text, fontWeight: '700', fontSize: 12 }}>
            {t('encyclopedia.toggleByCountry')}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.chipsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsContent}
        >
          {activeChips.map((item) => {
            const active = activeKey === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                style={[styles.chip, {
                  backgroundColor: active ? colors.primary : colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                }]}
                onPress={() => setActiveKey(item.key)}
                activeOpacity={0.75}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: active ? '#fff' : colors.text,
                    fontWeight: active ? '700' : '500',
                    fontSize: 12,
                  }}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.loadMoreWrap}>
        <TouchableOpacity
          style={[styles.loadMoreBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={handleLoadMore}
          disabled={loadingMore}
          activeOpacity={0.75}
        >
          {loadingMore ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
              {t('encyclopedia.loadMore')}
            </Text>
          )}
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loader}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.textDim, marginTop: 8 }}>{t('common.loading')}</Text>
        </View>
      ) : events.length === 0 ? (
        <View style={styles.loader}>
          <Text style={{ color: colors.textDim, textAlign: 'center', paddingHorizontal: 32 }}>
            {search
              ? t('encyclopedia.noResultsFor', { q: search })
              : t('encyclopedia.noResults')}
          </Text>
        </View>
      ) : (
        <FlatList
          data={events}
          keyExtractor={(e) => e.key}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          initialNumToRender={20}
          maxToRenderPerBatch={20}
          windowSize={11}
        />
      )}

      <EventDetailModal
        visible={selected !== null}
        event={selected ? {
          title: selected.title,
          desc: selected.desc,
          year: selected.year,
          category: selected.category,
          source: selected.source_url,
          _source: selected.source,
        } : null}
        ecart={selected?.bestEcart ?? 0}
        onClose={() => setSelected(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderBottomWidth: 1 },
  headerCount: { fontSize: 18, fontWeight: '800', marginBottom: 6 },
  headerSub: { fontSize: 11, marginTop: 4 },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },

  searchRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  searchInput: {
    flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12,
    paddingVertical: 8, fontSize: 14, height: 38,
  },
  toggleSeen: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, height: 38, justifyContent: 'center' },

  toggleRow: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 10, gap: 8 },
  toggleBtn: { flex: 1, borderWidth: 1, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },

  chipsWrap: { height: 48, paddingTop: 8, paddingBottom: 4 },
  chipsContent: { paddingHorizontal: 16, alignItems: 'center', gap: 8 },
  chip: {
    height: 32, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1,
    justifyContent: 'center', alignItems: 'center', marginRight: 8,
  },

  loadMoreWrap: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 8 },
  loadMoreBtn: { height: 38, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },

  list: { paddingHorizontal: 16, paddingBottom: 24 },
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, paddingHorizontal: 12,
    borderRadius: 12, borderWidth: 1, gap: 12,
  },
  yearPill: {
    minWidth: 64, paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 8, borderWidth: 1, alignItems: 'center',
  },
  yearTxt: { fontSize: 11, fontWeight: '700' },
  title: { fontSize: 14, fontWeight: '600', marginBottom: 2 },
  sub: { fontSize: 11 },
  chev: { fontSize: 22, marginLeft: 4 },

  loader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
