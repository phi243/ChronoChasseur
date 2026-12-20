import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import { getDatabase } from '../database/init';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { localDateString } from '../utils/date';
import AppIcon from './AppIcon';
import { modeFilterSql } from '../constants/modes';

/**
 * Calendrier d'activité (une case = un jour, une colonne = une semaine).
 *
 * - La grille tient TOUJOURS dans la largeur de l'écran : le nombre de semaines
 *   affichées s'adapte (≈ 4 mois sur un petit téléphone, ≈ 6 mois sur un grand,
 *   jusqu'à un an sur tablette). Plus de défilement horizontal qui cachait
 *   les jours les plus récents.
 * - Le jour courant est entouré.
 * - Filtré par mode de jeu comme le reste de l'écran Statistiques.
 * - ‹ / › décalent la fenêtre d'une période entière ; « Revenir à aujourd'hui »
 *   apparaît dès qu'on remonte dans le passé.
 * - Le récapitulatif (semaine / mois / année) est toujours relatif à aujourd'hui.
 */

const GAP = 3;
const DAYS_IN_WEEK = 7;
const DOW_WIDTH = 26;
const TARGET_STEP = 15; // taille visée d'une case + espace (dp)

const LOCALE_FOR_LANG: Record<string, string> = {
  fr: 'fr-FR', en: 'en-US', es: 'es-ES', zh: 'zh-CN', tr: 'tr-TR',
};

function getLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 10) return 3;
  return 4;
}

function colorForLevel(level: 0 | 1 | 2 | 3 | 4, isDark: boolean, primary: string): string {
  if (level === 0) return isDark ? '#232A33' : '#E8E1CF';
  const map: Record<1 | 2 | 3 | 4, string> = {
    1: isDark ? '#1B4332' : '#BFE6CF',
    2: isDark ? '#2D6A4F' : '#7FCBA2',
    3: isDark ? '#40916C' : '#3BAF7C',
    4: primary,
  };
  return map[level];
}

function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

/** 'YYYY-MM-DD' → date locale à minuit (et non UTC). */
function parseDay(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Nombre de placements par jour (toute l'historique), filtré par mode si besoin. */
async function fetchActivityByDay(mode: string): Promise<Map<string, number>> {
  const db = await getDatabase();
  // 'all' = jeux de frise, 'all_images' = Galerie, sinon un mode précis.
  const f = modeFilterSql(mode);
  const rows = await db.getAllAsync<{ t: string | number }>(
    `SELECT played_at AS t FROM event_history WHERE ${f.sql}`,
    f.params,
  );
  const map = new Map<string, number>();
  for (const r of rows) {
    const d = new Date(r.t as any);
    if (Number.isNaN(d.getTime())) continue;
    const key = localDateString(d);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
}

export default function Heatmap({ mode = 'all' }: { mode?: string }) {
  const { colors, theme } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const locale = LOCALE_FOR_LANG[language] ?? 'fr-FR';
  const isDark = theme === 'dark';
  const { width: windowWidth } = useWindowDimensions();

  // Géométrie : autant de semaines que la largeur le permet (13 à 53).
  // Largeur utile : écran − marges (16×2) − bordures − marges internes (8×2) − jours.
  const available = Math.min(windowWidth, 720) - 32 - 2 - 16 - DOW_WIDTH;
  const weeks = Math.max(13, Math.min(53, Math.floor(available / TARGET_STEP)));
  const step = available / weeks;
  const cell = Math.max(6, step - GAP);

  const [activity, setActivity] = useState<Map<string, number>>(new Map());
  const [today, setToday] = useState<Date>(() => startOfDay(new Date()));
  // Décalage de la fenêtre, en périodes (0 = jusqu'à aujourd'hui).
  const [pageBack, setPageBack] = useState(0);

  const reload = useCallback(async () => {
    try {
      setActivity(await fetchActivityByDay(mode));
    } catch {
      setActivity(new Map());
    }
  }, [mode]);

  useEffect(() => { void reload(); }, [reload]);

  // Retour sur l'écran : « aujourd'hui » et l'activité sont relus.
  useFocusEffect(
    useCallback(() => {
      setToday(startOfDay(new Date()));
      void reload();
      return undefined;
    }, [reload]),
  );

  // Colonnes : la dernière contient la semaine (lundi → dimanche) de la date de fin.
  const { grid, winStart, winEnd } = useMemo(() => {
    const end = new Date(today);
    end.setDate(end.getDate() - pageBack * weeks * DAYS_IN_WEEK);
    // Lundi de la semaine de fin.
    const lastMonday = new Date(end);
    lastMonday.setDate(lastMonday.getDate() - ((lastMonday.getDay() + 6) % 7));
    const start = new Date(lastMonday);
    start.setDate(start.getDate() - (weeks - 1) * DAYS_IN_WEEK);

    const cols: { date: Date; count: number }[][] = [];
    const cursor = new Date(start);
    for (let w = 0; w < weeks; w++) {
      const col: { date: Date; count: number }[] = [];
      for (let d = 0; d < DAYS_IN_WEEK; d++) {
        const day = new Date(cursor);
        col.push({ date: day, count: activity.get(localDateString(day)) ?? 0 });
        cursor.setDate(cursor.getDate() + 1);
      }
      cols.push(col);
    }
    return { grid: cols, winStart: start, winEnd: end };
  }, [activity, today, pageBack, weeks]);

  const todayKey = localDateString(today);

  const recap = useMemo(() => {
    const weekAgo = new Date(today); weekAgo.setDate(weekAgo.getDate() - 6);
    const monthAgo = new Date(today); monthAgo.setMonth(monthAgo.getMonth() - 1);
    const yearAgo = new Date(today); yearAgo.setFullYear(yearAgo.getFullYear() - 1);
    let week = 0, month = 0, year = 0;
    for (const [key, n] of activity) {
      const d = parseDay(key);
      if (d >= yearAgo) year += n;
      if (d >= monthAgo) month += n;
      if (d >= weekAgo) week += n;
    }
    return { week, month, year };
  }, [activity, today]);

  const windowTotal = useMemo(() => {
    let total = 0;
    for (const [key, n] of activity) {
      const d = parseDay(key);
      if (d >= winStart && d <= winEnd) total += n;
    }
    return total;
  }, [activity, winStart, winEnd]);

  const periodLabel = useMemo(() => {
    const fmt = (d: Date) => d.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
    return `${fmt(winStart)} — ${fmt(winEnd)}`;
  }, [winStart, winEnd, locale]);

  // Nom du mois au-dessus de la première semaine qui le contient (si la place le permet).
  const monthLabels = useMemo(() => {
    const labels: { col: number; name: string }[] = [];
    let lastMonth = -1;
    let lastCol = -99;
    grid.forEach((col, i) => {
      const firstOfMonth = col.find((c) => c.date.getDate() === 1);
      const m = (firstOfMonth ?? col[0]).date.getMonth();
      if (m !== lastMonth && (i === 0 || firstOfMonth)) {
        // Pas d'étiquette sur la dernière colonne (elle déborderait du cadre).
        if (i - lastCol >= 3 && i <= grid.length - 2) {
          labels.push({ col: i, name: (firstOfMonth ?? col[0]).date.toLocaleDateString(locale, { month: 'short' }) });
          lastCol = i;
        }
        lastMonth = m;
      }
    });
    return labels;
  }, [grid, locale]);

  const isAtToday = pageBack === 0;
  const dows: (string | null)[] = [t('stats.dowMon'), null, t('stats.dowWed'), null, t('stats.dowFri'), null, null];

  return (
    <View style={styles.container}>
      <Text style={[styles.title, { color: colors.textDim }]}>{t('stats.heatmapTitle')}</Text>

      <View style={styles.navBar}>
        <TouchableOpacity
          onPress={() => setPageBack((p) => p + 1)}
          activeOpacity={0.7}
          style={[styles.navBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          accessibilityLabel={t('stats.heatmapPrev')}
          hitSlop={6}
          accessibilityRole="button"
        >
          <AppIcon name="chevron-back" size={18} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.navCenter}>
          <Text style={[styles.periodLabel, { color: colors.text }]} numberOfLines={1}>{periodLabel}</Text>
          {!isAtToday && (
            <TouchableOpacity onPress={() => setPageBack(0)} activeOpacity={0.7} hitSlop={6} accessibilityRole="button">
              <Text style={[styles.todayLink, { color: colors.primary }]}>{t('stats.heatmapToday')}</Text>
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity
          onPress={() => setPageBack((p) => Math.max(0, p - 1))}
          activeOpacity={0.7}
          disabled={isAtToday}
          style={[styles.navBtn, { backgroundColor: colors.surface, borderColor: colors.border, opacity: isAtToday ? 0.3 : 1 }]}
          accessibilityLabel={t('stats.heatmapNext')}
          hitSlop={6}
          accessibilityRole="button"
        >
          <AppIcon name="chevron-forward" size={18} color={colors.text} />
        </TouchableOpacity>
      </View>

      <View style={[styles.board, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {/* Mois */}
        <View style={{ height: 14, width: DOW_WIDTH + weeks * step }}>
          {monthLabels.map((l) => (
            <Text
              key={`${l.col}-${l.name}`}
              numberOfLines={1}
              style={[styles.monthLabel, { color: colors.textDim, left: DOW_WIDTH + l.col * step }]}
            >
              {l.name}
            </Text>
          ))}
        </View>

        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: DOW_WIDTH }}>
            {dows.map((d, i) => (
              <Text key={i} style={[styles.dowLabel, { color: colors.textDim, height: step, lineHeight: step }]}>
                {d ?? ''}
              </Text>
            ))}
          </View>
          {grid.map((col, ci) => (
            <View key={ci} style={{ width: step }}>
              {col.map((c, ri) => {
                const future = c.date > today;
                const isToday = localDateString(c.date) === todayKey;
                return (
                  <View
                    key={ri}
                    style={{
                      width: cell, height: cell, marginBottom: step - cell, borderRadius: 3,
                      backgroundColor: future ? 'transparent' : colorForLevel(getLevel(c.count), isDark, colors.primary),
                      borderWidth: isToday ? 1.5 : 0,
                      borderColor: colors.text,
                    }}
                  />
                );
              })}
            </View>
          ))}
        </View>

        <View style={styles.legendRow}>
          <Text style={[styles.windowTotal, { color: colors.textDim }]} numberOfLines={2}>
            {t('stats.heatmapWindowTotal', { count: windowTotal })}
          </Text>
          <View style={styles.legend}>
            <Text style={[styles.legendTxt, { color: colors.textDim }]}>{t('stats.heatmapLess')}</Text>
            {[0, 1, 2, 3, 4].map((l) => (
              <View
                key={l}
                style={{ width: 10, height: 10, borderRadius: 2, marginHorizontal: 1.5, backgroundColor: colorForLevel(l as 0 | 1 | 2 | 3 | 4, isDark, colors.primary) }}
              />
            ))}
            <Text style={[styles.legendTxt, { color: colors.textDim }]}>{t('stats.heatmapMore')}</Text>
          </View>
        </View>
      </View>

      <View style={[styles.recap, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {([
          [recap.week, 'stats.thisWeek'],
          [recap.month, 'stats.thisMonth'],
          [recap.year, 'stats.thisYear'],
        ] as const).map(([v, k], i) => (
          <React.Fragment key={k}>
            {i > 0 && <View style={[styles.recapSep, { backgroundColor: colors.border }]} />}
            <View style={styles.recapCol}>
              <Text style={[styles.recapVal, { color: colors.text }]}>{v.toLocaleString(locale)}</Text>
              <Text style={[styles.recapLbl, { color: colors.textDim }]} numberOfLines={1}>{t(k)}</Text>
            </View>
          </React.Fragment>
        ))}
      </View>

      {recap.year === 0 && isAtToday && (
        <Text style={[styles.empty, { color: colors.textDim }]}>{t('stats.heatmapHint')}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginHorizontal: 16, marginTop: 20 },
  title: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, marginBottom: 10, textTransform: 'uppercase' },
  navBar: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  navBtn: { width: 34, height: 34, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  navCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  periodLabel: { fontSize: 13, fontWeight: '600', textTransform: 'capitalize' },
  todayLink: { fontSize: 11, fontWeight: '700', marginTop: 2 },

  board: { borderRadius: 14, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 8, overflow: 'hidden', alignItems: 'center' },
  monthLabel: { position: 'absolute', top: 0, fontSize: 9, fontWeight: '600', textTransform: 'capitalize', width: 40 },
  dowLabel: { fontSize: 9, fontWeight: '500', textAlign: 'left', paddingLeft: 2 },
  legendRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    alignSelf: 'stretch', marginTop: 8, paddingHorizontal: 4, gap: 8,
  },
  legend: { flexDirection: 'row', alignItems: 'center' },
  legendTxt: { fontSize: 9, marginHorizontal: 4 },
  windowTotal: { fontSize: 10, flexShrink: 1 },

  recap: { flexDirection: 'row', marginTop: 10, borderRadius: 14, borderWidth: 1, paddingVertical: 10 },
  recapCol: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  recapVal: { fontSize: 17, fontWeight: '800' },
  recapLbl: { fontSize: 9, fontWeight: '600', marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.6 },
  recapSep: { width: 1, height: 32, alignSelf: 'center' },
  empty: { fontSize: 11, fontStyle: 'italic', textAlign: 'center', marginTop: 12 },
});
