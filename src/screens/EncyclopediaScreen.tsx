import React, { useDeferredValue, useEffect, useMemo, useState, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, ScrollView,
  SafeAreaView, StatusBar, ActivityIndicator,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { ERAS, getCategoryColor, getCategoryLabel, getEraLabel } from '../constants/game';
import { formatYearSpan } from '../utils/scoring';
import AppIcon from '../components/AppIcon';
import {
  loadEncyclopedia,
  filterEncyclopedia,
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

export default function EncyclopediaScreen() {
  const { colors, theme, accent } = useTheme();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const lang = language as WikiLang;

  /** Toutes les fiches (null : première lecture en cours). */
  const [allEvents, setAllEvents] = useState<EncyclopediaEvent[] | null>(null);
  const [summary, setSummary] = useState<EncyclopediaSummary | null>(null);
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
      ...ERAS.map((e) => ({ key: e.key, label: getEraLabel(e.key) })),
    ],
    [language]
  );

  // Une seule lecture à l'ouverture (et après un téléchargement) ; les filtres
  // et la recherche s'appliquent ensuite en mémoire, sans attente.
  const refresh = useCallback(async () => {
    const data = await loadEncyclopedia(lang);
    setAllEvents(data.events);
    setSummary(data.summary);
  }, [lang]);
  useFocusEffect(useCallback(() => {
    refresh().catch(() => { setAllEvents((cur) => cur ?? []); });
  }, [refresh]));

  const loading = allEvents === null;
  const query = useDeferredValue(search);
  const events = useMemo(() => filterEncyclopedia(allEvents ?? [], {
    eraKey: filterMode === 'era' && eraFilter !== 'all' ? eraFilter : undefined,
    countryKey: filterMode === 'country' && countryFilter !== 'all' ? countryFilter : undefined,
    search: query,
    seenOnly,
  }), [allEvents, filterMode, eraFilter, countryFilter, query, seenOnly]);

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
    const catColor = accent(getCategoryColor(item.category));
    const category = getCategoryLabel(item.category);
    // Jamais jouée : rien qui donne la réponse (elle peut tomber dans une partie).
    if (!item.seen) {
      return (
        <View
          style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border, borderStyle: 'dashed' }]}
          accessible
          accessibilityLabel={`${t('encyclopedia.lockedTitle')}. ${category}. ${t('encyclopedia.lockedHint')}`}
        >
          <View style={[styles.yearPill, { borderColor: colors.border }]}>
            <AppIcon name="lock-closed" size={14} color={colors.textDim} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.textDim }]}>{t('encyclopedia.lockedTitle')}</Text>
            <Text style={[styles.sub, { color: colors.textDim }]} numberOfLines={1}>
              {item.era ? `${getEraLabel(item.era)} · ` : ''}{category}
            </Text>
          </View>
        </View>
      );
    }
    // Vue seulement en « Avant ou après » ou dans une frise : pas d'écart en années.
    const best = item.bestEcart === null
      ? ''
      : item.bestEcart === 0
        ? ` · ${t('eventDetail.exact')}`
        : ` · ${t('encyclopedia.bestGap', { value: formatYearSpan(item.bestEcart) })}`;
    return (
      <TouchableOpacity
        style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
        onPress={() => setSelected(item)}
        activeOpacity={0.75}
        accessibilityRole="button"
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
            {t('encyclopedia.playedTimes', { n: item.timesPlayed })}{best}
          </Text>
        </View>

        <AppIcon name="chevron-forward" size={18} color={colors.textDim} />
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
          {loading ? t('common.loading') : t('encyclopedia.counter', { seen: seenCount.toLocaleString(), total: totalCount.toLocaleString() })}
        </Text>
        <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
          <View style={[styles.progressFill, { backgroundColor: colors.primaryFill, width: `${progressPct}%` }]} />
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
          accessibilityLabel={t('encyclopedia.searchPlaceholder')}
          placeholderTextColor={colors.textDim}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
        />
        <TouchableOpacity
          style={[styles.toggleSeen, {
            backgroundColor: seenOnly ? colors.primaryFill : colors.surface,
            borderColor: seenOnly ? colors.primary : colors.border,
          }]}
          onPress={() => setSeenOnly((v) => !v)}
          activeOpacity={0.75}
          accessibilityRole="button"
        >
          <Text style={{ color: seenOnly ? '#fff' : colors.textDim, fontWeight: '700', fontSize: 11 }}>
            {seenOnly ? `✓ ${t('encyclopedia.seenLabel')}` : t('encyclopedia.chipsAll')}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[styles.toggleBtn, {
            backgroundColor: filterMode === 'era' ? colors.primaryFill : colors.surface,
            borderColor: filterMode === 'era' ? colors.primary : colors.border,
          }]}
          onPress={() => setFilterMode('era')}
          accessibilityRole="button"
        >
          <Text style={{ color: filterMode === 'era' ? '#fff' : colors.text, fontWeight: '700', fontSize: 12 }}>
            {t('encyclopedia.toggleByEra')}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggleBtn, {
            backgroundColor: filterMode === 'country' ? colors.primaryFill : colors.surface,
            borderColor: filterMode === 'country' ? colors.primary : colors.border,
          }]}
          onPress={() => setFilterMode('country')}
          accessibilityRole="button"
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
                  backgroundColor: active ? colors.primaryFill : colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                }]}
                onPress={() => setActiveKey(item.key)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: !!active }}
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
          accessibilityRole="button"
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
              ? `${t('encyclopedia.noResultsFor', { q: search })} ${t('encyclopedia.searchSeenOnly')}`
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
        ecart={selected?.bestEcart ?? null}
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

  loader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
