import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import { getDatabase } from '../database/init';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { localDateString } from '../utils/date';

/**
 * Heatmap calendrier 12 mois (L9 Pack A + L11 navigation + L15-HF3 refresh) —
 * refonte type GitHub contribution graph. Affiche l'activité de l'utilisateur
 * sur une fenêtre **glissante** de 365 jours.
 *
 * L11 — Navigation :
 *   - Une barre de navigation au-dessus du grid : prev (←) | période | next (→)
 *   - Bouton « Aujourd'hui » qui ramène la fenêtre à today si tu as navigué vers le passé
 *   - prev/next décale la fenêtre de 365 jours en arrière ou en avant
 *   - next est désactivé quand la fenêtre se termine déjà aujourd'hui
 *   - Tu peux ainsi remonter sur des années d'historique sans limite
 *
 * L15-HF3 — Rafraîchissement à chaque focus :
 *   - `today` et `endDate` (si la fenêtre était sur « aujourd'hui ») sont
 *     recalculés à chaque retour sur l'écran Stats via `useFocusEffect`.
 *   - Garantit que la fenêtre reste « les 365 derniers jours » même si l'app
 *     est restée ouverte plusieurs jours, ou si tu reviens sur l'écran après
 *     avoir joué quelques parties (l'activité est aussi re-lue).
 *   - Si l'utilisateur a navigué dans le passé, on respecte sa position
 *     (on ne le ramène pas de force à today).
 *
 * Données :
 *   - Lit `event_history` (colonne `played_at` si présente, sinon `created_at`)
 *   - Agrège par jour (UTC local) sur toute l'historique
 *   - Couleur = nombre de placements ce jour-là (0 → 5+)
 *
 * Layout :
 *   - 7 lignes (lun → dim)
 *   - ~53 colonnes (semaines), scroll horizontal si nécessaire
 *   - Labels de mois en haut, labels jours à gauche
 *   - Stats résumé : parties cette semaine, ce mois, cette année (toujours
 *     relatives à aujourd'hui, indépendamment de la fenêtre affichée)
 */

const CELL = 11;       // px
const GAP = 2;         // px
const TOTAL_DAYS = 365;
const DAYS_IN_WEEK = 7;

interface DayCell {
  date: Date;
  count: number;
}

const LOCALE_FOR_LANG: Record<string, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  es: 'es-ES',
  zh: 'zh-CN',
  tr: 'tr-TR',
};

/**
 * Niveau de couleur (0 = vide, 1-4 = chaleur croissante)
 */
function getLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count <= 1) return 1;
  if (count <= 3) return 2;
  if (count <= 7) return 3;
  return 4;
}

function colorForLevel(level: 0 | 1 | 2 | 3 | 4, isDark: boolean, primary: string): string {
  const empty = isDark ? '#1F252D' : '#EEEFF1';
  if (level === 0) return empty;
  // Gradient bleu/vert par défaut (utilise `primary` du thème pour le niveau max)
  const map: Record<1 | 2 | 3 | 4, string> = {
    1: isDark ? '#1B4332' : '#C6F0D6',
    2: isDark ? '#2D6A4F' : '#7FD1A0',
    3: isDark ? '#40916C' : '#3BB378',
    4: primary,
  };
  return map[level];
}

function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

function isoDay(d: Date): string {
  return localDateString(d);
}

/**
 * Lit l'activité depuis SQLite. Compatible avec plusieurs schémas possibles :
 *   - colonne `played_at` (TEXT ISO ou INTEGER timestamp ms)
 *   - colonne `created_at`
 *   - sinon fallback : pas de date, tout sur aujourd'hui
 *
 * Renvoie une map { 'YYYY-MM-DD' -> count } pour TOUTE l'historique
 * (pas de filtrage par fenêtre — la nav L11 fait le découpage côté grid).
 */
async function fetchActivityByDay(): Promise<Map<string, number>> {
  const db = await getDatabase();
  // PRAGMA pour découvrir les colonnes
  const info = await db.getAllAsync<{ name: string }>("PRAGMA table_info(event_history)");
  const cols = new Set(info.map((c) => c.name));
  let timeCol: string | null = null;
  if (cols.has('played_at')) timeCol = 'played_at';
  else if (cols.has('created_at')) timeCol = 'created_at';
  else if (cols.has('timestamp')) timeCol = 'timestamp';

  const map = new Map<string, number>();
  if (!timeCol) {
    // Fallback : on agrège tout sur aujourd'hui
    const rows = await db.getAllAsync<{ n: number }>('SELECT COUNT(*) AS n FROM event_history');
    const today = isoDay(startOfDay(new Date()));
    if (rows.length > 0) map.set(today, rows[0].n ?? 0);
    return map;
  }

  const rows = await db.getAllAsync<{ t: string | number }>(`SELECT ${timeCol} AS t FROM event_history`);
  for (const r of rows) {
    let d: Date | null = null;
    if (typeof r.t === 'number') d = new Date(r.t);
    else if (typeof r.t === 'string') d = new Date(r.t);
    if (!d || Number.isNaN(d.getTime())) continue;
    const key = isoDay(startOfDay(d));
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
}

export default function Heatmap() {
  const { colors, theme } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const locale = LOCALE_FOR_LANG[language] ?? 'fr-FR';
  const isDark = theme === 'dark';

  const [activity, setActivity] = useState<Map<string, number>>(new Map());
  // L11 — date de fin de la fenêtre affichée (par défaut = aujourd'hui)
  const [endDate, setEndDate] = useState<Date>(() => startOfDay(new Date()));
  // L15-HF3 — « aujourd'hui » recalculé à chaque focus (cf. useFocusEffect).
  const [today, setToday] = useState<Date>(() => startOfDay(new Date()));

  const reload = useCallback(async () => {
    try {
      const m = await fetchActivityByDay();
      setActivity(m);
    } catch {
      setActivity(new Map());
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const m = await fetchActivityByDay();
        if (mounted) setActivity(m);
      } catch {
        if (mounted) setActivity(new Map());
      }
    })();
    return () => { mounted = false; };
  }, []);

  // L15-HF3 — à chaque retour sur l'écran : on resync « today » sur la date
  // réelle, on recharge l'activité (au cas où de nouvelles parties ont été
  // jouées), et si la fenêtre était positionnée sur l'ancien « today », on la
  // re-glisse pour rester sur le nouveau « today ». Si l'utilisateur avait
  // navigué dans le passé (endDate < today), on respecte sa position.
  useFocusEffect(
    useCallback(() => {
      const fresh = startOfDay(new Date());
      setToday((prev) => {
        if (isoDay(prev) !== isoDay(fresh)) {
          setEndDate((cur) => (isoDay(cur) === isoDay(prev) ? fresh : cur));
          return fresh;
        }
        return prev;
      });
      void reload();
      return undefined;
    }, [reload]),
  );

  // Borne maximale = aujourd'hui (on n'autorise pas next au-delà)
  const isAtToday = useMemo(
    () => isoDay(endDate) === isoDay(today),
    [endDate, today],
  );

  const grid = useMemo<DayCell[][]>(() => {
    const winEnd = startOfDay(endDate);
    const winStart = new Date(winEnd);
    winStart.setDate(winStart.getDate() - (TOTAL_DAYS - 1));

    // Aligner sur lundi : recule jusqu'au lundi qui précède (ou égal)
    while (winStart.getDay() !== 1) winStart.setDate(winStart.getDate() - 1);

    const cols: DayCell[][] = [];
    const cursor = new Date(winStart);
    while (cursor <= winEnd) {
      const col: DayCell[] = [];
      for (let d = 0; d < DAYS_IN_WEEK; d++) {
        const dayDate = new Date(cursor);
        const count = activity.get(isoDay(dayDate)) ?? 0;
        col.push({ date: dayDate, count });
        cursor.setDate(cursor.getDate() + 1);
      }
      cols.push(col);
    }
    return cols;
  }, [activity, endDate]);

  // Stats sommaires — toujours relatives à aujourd'hui (utile quel que soit la fenêtre affichée)
  const stats = useMemo(() => {
    const ref = startOfDay(new Date());
    const weekAgo = new Date(ref); weekAgo.setDate(weekAgo.getDate() - 7);
    const monthAgo = new Date(ref); monthAgo.setMonth(monthAgo.getMonth() - 1);
    const yearAgo = new Date(ref); yearAgo.setFullYear(yearAgo.getFullYear() - 1);
    let week = 0, month = 0, year = 0;
    for (const [key, n] of activity) {
      const d = new Date(key);
      if (Number.isNaN(d.getTime())) continue;
      if (d >= yearAgo) year += n;
      if (d >= monthAgo) month += n;
      if (d >= weekAgo) week += n;
    }
    return { week, month, year };
  }, [activity]);

  // L11 — Statistique de la fenêtre affichée (utile quand on remonte dans le temps)
  const windowStats = useMemo(() => {
    const winEnd = startOfDay(endDate);
    const winStart = new Date(winEnd);
    winStart.setDate(winStart.getDate() - (TOTAL_DAYS - 1));
    let total = 0;
    for (const [key, n] of activity) {
      const d = new Date(key);
      if (Number.isNaN(d.getTime())) continue;
      if (d >= winStart && d <= winEnd) total += n;
    }
    return total;
  }, [activity, endDate]);

  // L11 — Label de la fenêtre : "Mois Année — Mois Année"
  const periodLabel = useMemo(() => {
    const winEnd = startOfDay(endDate);
    const winStart = new Date(winEnd);
    winStart.setDate(winStart.getDate() - (TOTAL_DAYS - 1));
    const fmt = (d: Date) =>
      d.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
    return `${fmt(winStart)} — ${fmt(winEnd)}`;
  }, [endDate, locale]);

  // Labels mois positionnés sur la 1ère colonne où le mois change
  const monthLabels = useMemo(() => {
    const labels: { col: number; name: string }[] = [];
    let lastMonth = -1;
    for (let i = 0; i < grid.length; i++) {
      const firstDay = grid[i][0]?.date;
      if (!firstDay) continue;
      const m = firstDay.getMonth();
      if (m !== lastMonth) {
        labels.push({ col: i, name: firstDay.toLocaleDateString(locale, { month: 'short' }) });
        lastMonth = m;
      }
    }
    return labels;
  }, [grid, locale]);

  // L11 — Handlers de navigation
  const goPrev = () => {
    const d = new Date(endDate);
    d.setDate(d.getDate() - TOTAL_DAYS);
    setEndDate(startOfDay(d));
  };
  const goNext = () => {
    const d = new Date(endDate);
    d.setDate(d.getDate() + TOTAL_DAYS);
    const clamped = d > today ? today : d;
    setEndDate(startOfDay(clamped));
  };
  const goToday = () => setEndDate(today);

  return (
    <View style={styles.container}>
      <Text style={[styles.title, { color: colors.textDim }]}>{t('stats.heatmapTitle')}</Text>

      {/* L11 — Barre de navigation prev / période / next */}
      <View style={styles.navBar}>
        <TouchableOpacity
          onPress={goPrev}
          activeOpacity={0.7}
          style={[styles.navBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          accessibilityLabel={t('stats.heatmapPrev')}
        >
          <Text style={[styles.navArrow, { color: colors.text }]}>‹</Text>
        </TouchableOpacity>

        <View style={styles.navCenter}>
          <Text style={[styles.periodLabel, { color: colors.text }]} numberOfLines={1}>
            {periodLabel}
          </Text>
          {!isAtToday && (
            <TouchableOpacity onPress={goToday} activeOpacity={0.7}>
              <Text style={[styles.todayLink, { color: colors.primary }]}>
                {t('stats.heatmapToday')}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          onPress={goNext}
          activeOpacity={0.7}
          disabled={isAtToday}
          style={[
            styles.navBtn,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: isAtToday ? 0.3 : 1,
            },
          ]}
          accessibilityLabel={t('stats.heatmapNext')}
        >
          <Text style={[styles.navArrow, { color: colors.text }]}>›</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          {/* Labels mois */}
          <View style={[styles.row, { marginBottom: 4, marginLeft: 18 }]}>
            {monthLabels.map((l) => (
              <Text
                key={`${l.col}-${l.name}`}
                style={[
                  styles.monthLabel,
                  {
                    color: colors.textDim,
                    position: 'absolute',
                    left: l.col * (CELL + GAP),
                  },
                ]}
              >
                {l.name}
              </Text>
            ))}
            {/* spacer pour la rangée de mois */}
            <View style={{ height: 12, width: grid.length * (CELL + GAP) }} />
          </View>

          {/* Grid avec labels jours à gauche */}
          <View style={{ flexDirection: 'row' }}>
            <View style={{ marginRight: 4, justifyContent: 'space-between' }}>
              <Text style={[styles.dowLabel, { color: colors.textDim, height: CELL + GAP }]}> </Text>
              <Text style={[styles.dowLabel, { color: colors.textDim, height: CELL + GAP }]}>
                {t('stats.dowMon')}
              </Text>
              <Text style={[styles.dowLabel, { color: colors.textDim, height: CELL + GAP }]}> </Text>
              <Text style={[styles.dowLabel, { color: colors.textDim, height: CELL + GAP }]}>
                {t('stats.dowWed')}
              </Text>
              <Text style={[styles.dowLabel, { color: colors.textDim, height: CELL + GAP }]}> </Text>
              <Text style={[styles.dowLabel, { color: colors.textDim, height: CELL + GAP }]}>
                {t('stats.dowFri')}
              </Text>
              <Text style={[styles.dowLabel, { color: colors.textDim, height: CELL + GAP }]}> </Text>
            </View>

            <View style={{ flexDirection: 'row' }}>
              {grid.map((col, ci) => (
                <View key={ci} style={{ marginRight: GAP }}>
                  {col.map((cell, ri) => {
                    const isFuture = cell.date > new Date();
                    const lvl = isFuture ? 0 : getLevel(cell.count);
                    return (
                      <View
                        key={ri}
                        style={[
                          styles.cell,
                          {
                            backgroundColor: colorForLevel(lvl, isDark, colors.primary),
                            opacity: isFuture ? 0.25 : 1,
                          },
                        ]}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          </View>

          {/* Légende */}
          <View style={[styles.legend, { marginTop: 8 }]}>
            <Text style={[styles.legendTxt, { color: colors.textDim }]}>{t('stats.heatmapLess')}</Text>
            {[0, 1, 2, 3, 4].map((l) => (
              <View
                key={l}
                style={[
                  styles.cell,
                  { backgroundColor: colorForLevel(l as 0 | 1 | 2 | 3 | 4, isDark, colors.primary), marginHorizontal: 1.5 },
                ]}
              />
            ))}
            <Text style={[styles.legendTxt, { color: colors.textDim }]}>{t('stats.heatmapMore')}</Text>
          </View>
        </View>
      </ScrollView>

      {/* L11 — Total placements dans la fenêtre affichée */}
      <Text style={[styles.windowTotal, { color: colors.textDim }]}>
        {t('stats.heatmapWindowTotal', { count: windowStats })}
      </Text>

      {/* Récap rapide en bas — toujours relatif à aujourd'hui */}
      <View style={[styles.recap, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.recapCol}>
          <Text style={[styles.recapVal, { color: colors.text }]}>{stats.week}</Text>
          <Text style={[styles.recapLbl, { color: colors.textDim }]}>{t('stats.thisWeek')}</Text>
        </View>
        <View style={[styles.recapSep, { backgroundColor: colors.border }]} />
        <View style={styles.recapCol}>
          <Text style={[styles.recapVal, { color: colors.text }]}>{stats.month}</Text>
          <Text style={[styles.recapLbl, { color: colors.textDim }]}>{t('stats.thisMonth')}</Text>
        </View>
        <View style={[styles.recapSep, { backgroundColor: colors.border }]} />
        <View style={styles.recapCol}>
          <Text style={[styles.recapVal, { color: colors.text }]}>{stats.year}</Text>
          <Text style={[styles.recapLbl, { color: colors.textDim }]}>{t('stats.thisYear')}</Text>
        </View>
      </View>

      {stats.year === 0 && isAtToday && (
        <Text style={[styles.empty, { color: colors.textDim }]}>{t('stats.heatmapHint')}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginHorizontal: 16, marginTop: 16, marginBottom: 10 },
  title: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginBottom: 10, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center' },
  monthLabel: { fontSize: 9, fontWeight: '600' },
  dowLabel: { fontSize: 9, fontWeight: '500', textAlign: 'right' },
  cell: { width: CELL, height: CELL, borderRadius: 2, marginBottom: GAP },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  legendTxt: { fontSize: 9, marginHorizontal: 4 },

  // L11 — barre de navigation prev / période / next
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  navBtn: {
    width: 32, height: 32, borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  navArrow: { fontSize: 22, fontWeight: '700', lineHeight: 24 },
  navCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  periodLabel: { fontSize: 13, fontWeight: '600', textTransform: 'capitalize' },
  todayLink: { fontSize: 11, fontWeight: '600', marginTop: 2 },

  // L11 — total fenêtre affichée
  windowTotal: { fontSize: 11, fontStyle: 'italic', textAlign: 'right', marginTop: 6 },

  recap: {
    flexDirection: 'row', marginTop: 14,
    borderRadius: 12, borderWidth: 1, paddingVertical: 10,
  },
  recapCol: { flex: 1, alignItems: 'center' },
  recapVal: { fontSize: 16, fontWeight: '700' },
  recapLbl: { fontSize: 9, fontWeight: '600', marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.6 },
  recapSep: { width: 1, height: 32, alignSelf: 'center' },
  empty: { fontSize: 11, fontStyle: 'italic', textAlign: 'center', marginTop: 12 },
});
