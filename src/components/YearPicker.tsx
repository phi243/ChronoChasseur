import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, type LayoutChangeEvent } from 'react-native';
import { START_YEAR, END_YEAR, ERAS, formatYear } from '../constants/game';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { hapticTap } from '../utils/modeRuntime';
import DateInputModal from './DateInputModal';
import AppIcon from './AppIcon';

const CHIP_W = 64;
const GAP = 6;
/** Centaine affichée au départ (le gros des images d'archives). */
const START_FOCUS = 1500;

const FIRST_HUNDRED = Math.floor(START_YEAR / 100) * 100;
const LAST_HUNDRED = Math.floor(END_YEAR / 100) * 100;
const HUNDREDS = Array.from({ length: (LAST_HUNDRED - FIRST_HUNDRED) / 100 + 1 }, (_, i) => FIRST_HUNDRED + i * 100);

/** Année courte pour les cases : « 1810 », « −500 ». */
const short = (y: number) => (y < 0 ? `−${-y}` : String(y));
const eraColor = (y: number) => ERAS.find((e) => y >= e.yearMin && y <= e.yearMax)?.color ?? '#8895A7';
const inRange = (from: number, to: number) => to >= START_YEAR && from <= END_YEAR;

/**
 * Choix d'une année en trois touchers, sans frise ni clavier :
 * la centaine (rangée défilante, couleur de l'époque), puis la dizaine,
 * puis l'année. On peut valider dès la centaine ou la dizaine : l'année
 * retenue est alors le milieu (1850, 1885). Toucher l'année affichée
 * permet de la saisir au clavier.
 */
export default function YearPicker({
  accent, disabled, onChange,
}: {
  accent: string;
  disabled?: boolean;
  onChange: (year: number | null) => void;
}) {
  const { colors, accent: legible } = useTheme();
  const t = useT();
  const [hundred, setHundred] = useState<number | null>(null);
  const [decade, setDecade] = useState<number | null>(null);
  const [unit, setUnit] = useState<number | null>(null);
  const [tab, setTab] = useState<'decade' | 'unit'>('decade');
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const widthRef = useRef(0);

  const year = hundred === null ? null
    : Math.min(END_YEAR, Math.max(START_YEAR, hundred + (decade === null ? 50 : decade * 10 + (unit === null ? 5 : unit))));
  const precise = unit !== null;

  useEffect(() => { onChange(year); }, [year]); // eslint-disable-line react-hooks/exhaustive-deps

  const centerOn = (h: number, animated = true) => {
    const idx = HUNDREDS.indexOf(h);
    if (idx < 0 || widthRef.current === 0) return;
    const x = idx * (CHIP_W + GAP) - (widthRef.current - CHIP_W) / 2;
    scrollRef.current?.scrollTo({ x: Math.max(0, x), animated });
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const first = widthRef.current === 0;
    widthRef.current = e.nativeEvent.layout.width;
    if (first) centerOn(hundred ?? START_FOCUS, false);
  };

  const pickHundred = (h: number) => {
    hapticTap();
    setHundred(h); setDecade(null); setUnit(null); setTab('decade');
    centerOn(h);
  };
  const pickDecade = (d: number) => { hapticTap(); setDecade(d); setUnit(null); setTab('unit'); };
  const pickUnit = (u: number) => { hapticTap(); setUnit(u); };

  const setFromYear = (y: number) => {
    const h = Math.floor(y / 100) * 100;
    const rest = y - h;
    setHundred(h); setDecade(Math.floor(rest / 10)); setUnit(rest % 10); setTab('unit');
    centerOn(h);
  };

  const cells = Array.from({ length: 10 }, (_, i) => i);

  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <TouchableOpacity
        style={styles.display}
        onPress={() => setTyping(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityHint={t('game.enterDate.button')}
      >
        <Text style={[styles.year, { color: year === null ? colors.textDim : legible(accent) }]}>
          {year === null ? '– – – –' : `${precise ? '' : '≈ '}${formatYear(year)}`}
        </Text>
        <AppIcon name="keypad-outline" size={16} color={colors.textDim} />
      </TouchableOpacity>

      {/* Centaines */}
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        onLayout={onLayout}
        contentContainerStyle={styles.hundreds}
        style={styles.hundredsScroll}
      >
        {HUNDREDS.map((h) => {
          const active = h === hundred;
          const c = eraColor(h + 50);
          return (
            <TouchableOpacity
              key={h}
              onPress={() => pickHundred(h)}
              disabled={disabled}
              style={[styles.hChip, { borderColor: c, backgroundColor: active ? c : c + '1A' }]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.hTxt, { color: active ? '#fff' : colors.text }]}>{short(h)}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {hundred === null ? (
        <Text style={[styles.help, { color: colors.textDim }]}>{t('gallery.pickStart')}</Text>
      ) : (
        <>
          <View style={styles.tabs}>
            {(['decade', 'unit'] as const).map((k) => {
              const on = tab === k;
              const off = k === 'unit' && decade === null;
              return (
                <TouchableOpacity
                  key={k}
                  onPress={() => setTab(k)}
                  disabled={off || disabled}
                  style={[styles.tab, { borderColor: on ? accent : colors.border, backgroundColor: on ? accent + '22' : 'transparent', opacity: off ? 0.4 : 1 }]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on, disabled: off }}
                >
                  <Text style={[styles.tabTxt, { color: on ? legible(accent) : colors.textDim }]}>
                    {t(k === 'decade' ? 'gallery.pickDecade' : 'gallery.pickYear')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.grid}>
            {cells.map((i) => {
              const from = tab === 'decade' ? hundred + i * 10 : hundred + (decade ?? 0) * 10 + i;
              const to = tab === 'decade' ? from + 9 : from;
              const ok = inRange(from, to);
              const active = tab === 'decade' ? decade === i : unit === i;
              return (
                <TouchableOpacity
                  key={i}
                  onPress={() => (tab === 'decade' ? pickDecade(i) : pickUnit(i))}
                  disabled={!ok || disabled}
                  style={[styles.cell, {
                    borderColor: active ? accent : colors.border,
                    backgroundColor: active ? accent : colors.background,
                    opacity: ok ? 1 : 0.3,
                  }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active, disabled: !ok }}
                >
                  <Text style={[styles.cellTxt, { color: active ? '#fff' : colors.text }]}>{short(from)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}

      <DateInputModal
        visible={typing}
        minYear={START_YEAR}
        maxYear={END_YEAR}
        accent={accent}
        colors={colors}
        t={t}
        onConfirm={(y) => { setTyping(false); setFromYear(y); }}
        onClose={() => setTyping(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 14, borderWidth: 1, padding: 10, gap: 8 },
  display: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  year: { fontSize: 24, fontWeight: '800', textAlign: 'center' },
  hundredsScroll: { flexGrow: 0 },
  hundreds: { gap: GAP, paddingVertical: 2 },
  hChip: { width: CHIP_W, borderWidth: 1.5, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  hTxt: { fontSize: 13, fontWeight: '800' },
  help: { fontSize: 13, fontWeight: '600', textAlign: 'center', paddingVertical: 6 },
  tabs: { flexDirection: 'row', gap: 6 },
  tab: { flex: 1, borderWidth: 1.5, borderRadius: 999, paddingVertical: 5, alignItems: 'center' },
  tabTxt: { fontSize: 12, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { width: '17%', flexGrow: 1, borderWidth: 1.5, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  cellTxt: { fontSize: 13, fontWeight: '800' },
});
