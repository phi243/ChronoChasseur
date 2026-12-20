import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { View, FlatList, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { formatYear, getCategoryLabel, getEraLabel } from '../constants/game';
import { ERA_LOOKS, INK, eraLook, type EraLook } from '../constants/eras';
import {
  filterEncyclopedia, listAvailableCountries, loadEncyclopedia, type EncyclopediaEvent, type EncyclopediaSummary,
} from '../services/encyclopediaService';
import { forceFetchMoreForLang, type WikiLang } from '../services/wikiEventsService';
import { chapterStars, getProgress, isChapterSealed, type StageProgress } from '../services/campaignService';
import { BADGE_ICONS, getBadgeDescription, getBadgeName, getUnlockedBadges, type Badge } from '../services/badgeService';
import { getCountryLabelTranslated } from '../utils/country';
import EventDetailModal from '../components/EventDetailModal';
import { IconBadge } from '../components/AppIcon';
import { useDialog } from '../components/AppDialog';
import { TutorialTarget } from '../tutorial/TutorialContext';
import { Text, FONT } from '../ui/Text';
import Glyph from '../ui/Glyph';
import Fiche from '../ui/Fiche';
import { Button, Chip, Seal, Segmented } from '../ui/kit';

type Section = 'cards' | 'seals' | 'badges';
/** Résultats de recherche affichés d'un coup. */
const RESULTS = 60;

/**
 * Collection : les fiches découvertes, rangées dans un tiroir par époque (ou
 * par pays), les sceaux de la campagne et les badges.
 */
export default function CollectionTab({ top, version, downloading, onCampaign }: {
  top: number;
  /** Change quand il faut relire la progression (retour sur l'accueil). */
  version: number;
  downloading: boolean;
  onCampaign: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const lang = language as WikiLang;
  const dialog = useDialog();

  const [section, setSection] = useState<Section>('cards');
  const [events, setEvents] = useState<EncyclopediaEvent[] | null>(null);
  const [summary, setSummary] = useState<EncyclopediaSummary | null>(null);
  const [by, setBy] = useState<'era' | 'country'>('era');
  const [open, setOpen] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const query = useDeferredValue(search.trim());
  const [selected, setSelected] = useState<EncyclopediaEvent | null>(null);
  const [more, setMore] = useState(false);
  const [progress, setProgress] = useState<Map<string, StageProgress>>(new Map());
  const [badges, setBadges] = useState<Badge[]>([]);

  const load = useCallback(async () => {
    const data = await loadEncyclopedia(lang);
    setEvents(data.events);
    setSummary(data.summary);
  }, [lang]);
  useEffect(() => {
    load().catch(() => setEvents((e) => e ?? []));
    getProgress().then(setProgress).catch(() => {});
    getUnlockedBadges().then(setBadges).catch(() => {});
  }, [load, version]);

  const loadMore = async () => {
    setMore(true);
    try {
      const r = await forceFetchMoreForLang(lang, 40);
      dialog.toast(t('encyclopedia.addedToast', { added: r.added, total: r.totalNow }));
      await load();
    } catch {
      dialog.show({ title: t('multiplayer.offlineTitle'), message: t('common.networkError') });
    } finally {
      setMore(false);
    }
  };

  const results = useMemo(() => (query && events ? filterEncyclopedia(events, { search: query }) : []), [events, query]);
  const countries = useMemo(() => (summary ? listAvailableCountries(summary.byCountry) : []), [summary]);
  const got = badges.filter((b) => b.unlocked).length;

  const drawers = by === 'era'
    ? ERA_LOOKS.map((look) => ({ key: look.key as string, look, label: getEraLabel(look.key), n: summary?.byEra[look.key] }))
    : countries.map((c, i) => ({
      key: c.key, look: ERA_LOOKS[i % ERA_LOOKS.length], label: getCountryLabelTranslated(c.key), n: { seen: c.seen, total: c.total },
    }));

  return (
    <View style={{ paddingTop: top + 12, paddingBottom: 24 }}>
      <View style={styles.inner}>
        <View style={styles.head}>
          <Text style={[styles.page, { color: colors.text }]} accessibilityRole="header">{t('tabs.collection')}</Text>
          {summary && section === 'cards' && (
            <Text style={[styles.count, { color: colors.text }]}>
              {t('collection.cards', { n: summary.seen.toLocaleString(), total: summary.total.toLocaleString() })}
            </Text>
          )}
          {section === 'badges' && badges.length > 0 && (
            <Text style={[styles.count, { color: colors.text }]}>{t('collection.of', { n: got, total: badges.length })}</Text>
          )}
        </View>
        <TutorialTarget id="collection.sections">
          <Segmented
            options={[
              { key: 'cards', label: t('collection.sectionCards') },
              { key: 'seals', label: t('collection.sectionSeals') },
              { key: 'badges', label: t('collection.sectionBadges') },
            ]}
            value={section}
            onChange={setSection}
          />
        </TutorialTarget>
      </View>

      {section === 'cards' && (
        <>
          <View style={[styles.inner, styles.tools]}>
            <View style={[styles.search, { backgroundColor: colors.surface }]}>
              <Glyph name="search" size={18} color={colors.textDim} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={t('encyclopedia.searchPlaceholder')}
                accessibilityLabel={t('encyclopedia.searchPlaceholder')}
                placeholderTextColor={colors.textDim}
                returnKeyType="search"
                style={[styles.input, { color: colors.text }]}
              />
              {search !== '' && (
                <TouchableOpacity onPress={() => setSearch('')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.clear')}>
                  <Glyph name="close" size={16} color={colors.text} />
                </TouchableOpacity>
              )}
            </View>
            {!query && (
              <View style={styles.by}>
                <Chip label={t('encyclopedia.toggleByEra')} on={by === 'era'} onPress={() => { setBy('era'); setOpen(null); }} />
                <Chip label={t('encyclopedia.toggleByCountry')} on={by === 'country'} onPress={() => { setBy('country'); setOpen(null); }} />
              </View>
            )}
          </View>

          {events === null ? (
            <ActivityIndicator color={colors.text} style={styles.wait} />
          ) : query ? (
            <View style={[styles.inner, styles.results]}>
              {results.length === 0 && (
                <Text style={[styles.body, { color: colors.text }]}>
                  {t('encyclopedia.noResultsFor', { q: query })} {t('encyclopedia.searchSeenOnly')}
                </Text>
              )}
              {results.slice(0, RESULTS).map((e) => <ResultRow key={e.key} event={e} onPress={() => setSelected(e)} />)}
            </View>
          ) : (
            <TutorialTarget id="collection.drawers">
              {drawers.map((d) => (
                <Drawer
                  key={d.key}
                  look={d.look}
                  label={d.label}
                  seen={d.n?.seen ?? 0}
                  total={d.n?.total ?? 0}
                  open={open === d.key}
                  onToggle={() => setOpen(open === d.key ? null : d.key)}
                  events={open === d.key ? filterEncyclopedia(events, by === 'era' ? { eraKey: d.key } : { countryKey: d.key }) : []}
                  onSelect={setSelected}
                />
              ))}
            </TutorialTarget>
          )}
          {events !== null && !query && (
            <View style={[styles.inner, styles.more]}>
              <Button
                kind="soft"
                label={downloading && !more ? t('common.loading') : t('encyclopedia.loadMore')}
                busy={more}
                disabled={downloading && !more}
                onPress={loadMore}
              />
            </View>
          )}
        </>
      )}

      {section === 'seals' && (
        <View style={styles.seals}>
          {ERA_LOOKS.map((look) => {
            const won = isChapterSealed(look.key, progress);
            return (
              <TouchableOpacity key={look.key} style={{ backgroundColor: look.sky }} onPress={onCampaign} activeOpacity={0.85} accessibilityRole="button">
                <View style={[styles.inner, styles.sealRow]}>
                  <View style={styles.flex}>
                    <Text style={styles.sealEra}>{getEraLabel(look.key)}</Text>
                    <Text style={styles.sealInfo}>{won ? t(`campaign.chapters.${look.key}.seal`) : t('campaign.sealMissing')}</Text>
                    <Text style={styles.sealInfo}>{t('campaign.chapterStars', { n: chapterStars(look.key, progress) })}</Text>
                  </View>
                  <Seal era={look.key} won={won} size={66} />
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {section === 'badges' && (
        <View style={[styles.inner, styles.badges]}>
          {[...badges].sort((a, b) => Number(b.unlocked) - Number(a.unlocked)).map((b) => (
            <View key={b.id} style={[styles.badge, { borderBottomColor: colors.border }]} accessible>
              <IconBadge name={BADGE_ICONS[b.id] ?? 'ribbon'} color="#F3BD52" filled={b.unlocked} size={50} />
              <View style={styles.flex}>
                <Text style={[styles.badgeName, { color: colors.text }]}>{getBadgeName(b)}</Text>
                <Text style={[styles.badgeDesc, { color: colors.textDim }]}>{getBadgeDescription(b)}</Text>
                {b.unlocked && b.unlockedAt && (
                  <Text style={[styles.badgeDate, { color: colors.text }]}>
                    {t('badges.unlockedOn', { date: new Date(b.unlockedAt).toLocaleDateString(language) })}
                  </Text>
                )}
              </View>
            </View>
          ))}
        </View>
      )}

      <EventDetailModal
        visible={selected !== null}
        event={selected ? { ...selected, source: selected.source_url, _source: selected.source } : null}
        ecart={selected?.bestEcart ?? null}
        note={selected ? t('encyclopedia.playedTimes', { n: selected.timesPlayed }) : undefined}
        onClose={() => setSelected(null)}
      />
    </View>
  );
}

/** Tiroir du meuble d'archives : on l'ouvre pour faire défiler ses fiches. */
function Drawer({ look, label, seen, total, open, onToggle, events, onSelect }: {
  look: EraLook; label: string; seen: number; total: number; open: boolean; onToggle: () => void;
  events: EncyclopediaEvent[]; onSelect: (e: EncyclopediaEvent) => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  // Les fiches découvertes, puis quelques-unes de celles qui restent à trouver.
  const shown = useMemo(() => {
    const known = events.filter((e) => e.seen);
    return [...known, ...events.filter((e) => !e.seen).slice(0, 6)];
  }, [events]);

  return (
    <View style={{ backgroundColor: look.sky }}>
      <TouchableOpacity style={styles.drawer} onPress={onToggle} activeOpacity={0.85} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={styles.inner}>
          <View style={styles.plate}>
            <Text style={styles.plateTxt} numberOfLines={1}>{label}</Text>
            <Text style={styles.plateNum}>{t('collection.of', { n: seen.toLocaleString(), total: total.toLocaleString() })}</Text>
          </View>
          <View style={styles.handle} />
        </View>
      </TouchableOpacity>
      {open && (
        <FlatList
          horizontal
          data={shown}
          keyExtractor={(e) => e.key}
          style={{ backgroundColor: look.deep }}
          contentContainerStyle={styles.cards}
          showsHorizontalScrollIndicator={false}
          initialNumToRender={5}
          renderItem={({ item }) => (
            <TouchableOpacity
              disabled={!item.seen}
              onPress={() => onSelect(item)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={item.seen ? `${formatYear(item.year)}, ${item.title}` : `${t('encyclopedia.lockedTitle')}, ${getCategoryLabel(item.category)}`}
              style={styles.cardSlot}
            >
              <Fiche tab={getCategoryLabel(item.category)} bodyStyle={styles.mini}>
                <Text style={[styles.miniYear, { color: item.seen ? colors.text : colors.textDim }]} numberOfLines={1} adjustsFontSizeToFit>
                  {item.seen ? formatYear(item.year) : '????'}
                </Text>
                <Text style={[styles.miniTitle, { color: item.seen ? colors.text : colors.textDim }]} numberOfLines={4}>
                  {item.seen ? item.title : t('encyclopedia.lockedTitle')}
                </Text>
              </Fiche>
            </TouchableOpacity>
          )}
        />
      )}
      <View style={styles.edge} />
    </View>
  );
}

function ResultRow({ event, onPress }: { event: EncyclopediaEvent; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity style={[styles.result, { borderBottomColor: colors.border }]} onPress={onPress} activeOpacity={0.7} accessibilityRole="button">
      <View style={[styles.resultYear, { backgroundColor: eraLook(event.era).sky }]}>
        <Text style={styles.resultYearTxt} numberOfLines={1} adjustsFontSizeToFit>{formatYear(event.year)}</Text>
      </View>
      <Text style={[styles.resultTitle, { color: colors.text }]} numberOfLines={2}>{event.title}</Text>
      <Glyph name="right" size={15} color={colors.textDim} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 12, flexWrap: 'wrap' },
  page: { fontSize: 34, lineHeight: 40, fontWeight: '900', letterSpacing: -0.5, flexShrink: 1 },
  count: { fontSize: 14.5, fontWeight: '700' },
  tools: { paddingTop: 10, paddingBottom: 12, gap: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 4, paddingHorizontal: 13, minHeight: 46 },
  input: { flex: 1, fontSize: 16, paddingVertical: 8, fontFamily: FONT.medium },
  by: { flexDirection: 'row', gap: 8 },
  wait: { marginTop: 40 },
  results: { paddingBottom: 12 },
  body: { fontSize: 15, lineHeight: 21 },
  more: { paddingTop: 16 },
  drawer: { paddingTop: 12, paddingBottom: 10, borderTopWidth: 2, borderTopColor: 'rgba(255,255,255,0.35)' },
  edge: { height: 4, backgroundColor: 'rgba(0,0,0,0.2)' },
  plate: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: '#FFFFFF',
    borderWidth: 2.5, borderColor: '#C6A24C', borderRadius: 2, paddingHorizontal: 12, minHeight: 42,
  },
  plateTxt: { color: INK, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  plateNum: { color: INK, fontSize: 14, fontWeight: '600' },
  handle: {
    width: 74, height: 15, backgroundColor: '#C6A24C', borderBottomWidth: 5, borderBottomColor: '#9A7A30',
    borderBottomLeftRadius: 14, borderBottomRightRadius: 14, alignSelf: 'center', marginTop: 8,
  },
  cards: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 12 },
  cardSlot: { width: 168 },
  mini: { minHeight: 138, padding: 12 },
  miniYear: { fontSize: 26, lineHeight: 31, fontWeight: '900' },
  miniTitle: { fontSize: 14, lineHeight: 18, fontWeight: '600', marginTop: 5 },
  seals: { marginTop: 14 },
  sealRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13 },
  sealEra: { color: INK, fontSize: 20, fontWeight: '800' },
  sealInfo: { color: INK, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  badges: { paddingTop: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 12, borderBottomWidth: 1 },
  badgeName: { fontSize: 16, fontWeight: '700' },
  badgeDesc: { fontSize: 14, lineHeight: 19 },
  badgeDate: { fontSize: 13, fontWeight: '600', marginTop: 1 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1 },
  resultYear: { width: 78, minHeight: 40, borderRadius: 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  resultYearTxt: { color: INK, fontSize: 16, fontWeight: '800' },
  resultTitle: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '600' },
});
