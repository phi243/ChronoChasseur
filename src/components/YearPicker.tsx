import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, type LayoutChangeEvent } from 'react-native';
import { START_YEAR, END_YEAR, formatYear } from '../constants/game';
import { INK, eraLookAt } from '../constants/eras';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { hapticTap } from '../utils/modeRuntime';
import DateInputModal from './DateInputModal';
import { Text } from '../ui/Text';
import { Button } from '../ui/kit';

const CHIP_W = 64;
const GAP = 6;
/** Centaine affichée au départ (le gros des images d'archives). */
const START_FOCUS = 1500;

const FIRST_HUNDRED = Math.floor(START_YEAR / 100) * 100;
const LAST_HUNDRED = Math.floor(END_YEAR / 100) * 100;
const HUNDREDS = Array.from({ length: (LAST_HUNDRED - FIRST_HUNDRED) / 100 + 1 }, (_, i) => FIRST_HUNDRED + i * 100);

/** Année courte pour les cases : « 1810 », « −500 ». */
const short = (y: number) => (y < 0 ? `−${-y}` : String(y));
const inRange = (from: number, to: number) => to >= START_YEAR && from <= END_YEAR;

/**
 * Choix d'une année en trois touchers, sans frise ni clavier :
 * la centaine (rangée défilante, couleur de l'époque), puis la dizaine,
 * puis l'année. On peut valider dès la centaine ou la dizaine : l'année
 * retenue est alors le milieu (1850, 1885). Une date connue se tape
 * directement au clavier (« Saisir une date »).
 */
export default function YearPicker({
  disabled, onChange,
}: {
  disabled?: boolean;
  onChange: (year: number | null) => void;
}) {
  const { colors } = useTheme();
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
    <View style={styles.box}>
      <View style={styles.display}>
        <Text
          style={[styles.year, year !== null && year < 0 && styles.yearBc, { color: year === null ? colors.textDim : colors.stamp }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.1}
        >
          {year === null ? '????' : `${precise ? '' : '≈ '}${formatYear(year)}`}
        </Text>
        <Button kind="paper" icon="keypad" label={t('game.enterDate.button')} onPress={() => setTyping(true)} disabled={disabled} style={styles.type} />
      </View>

      {/* Centaines, à la couleur de leur époque. */}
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
          return (
            <TouchableOpacity
              key={h}
              onPress={() => pickHundred(h)}
              disabled={disabled}
              style={[styles.hChip, { backgroundColor: active ? INK : eraLookAt(h + 50).sky }]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.hTxt, { color: active ? '#FFFFFF' : INK }]} maxFontSizeMultiplier={1.2}>{short(h)}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {hundred !== null && (
        <>
          <View style={styles.tabs} accessibilityRole="tablist">
            {(['decade', 'unit'] as const).map((k) => {
              const on = tab === k;
              const off = k === 'unit' && decade === null;
              return (
                <TouchableOpacity
                  key={k}
                  onPress={() => setTab(k)}
                  disabled={off || disabled}
                  style={[styles.tab, { borderBottomColor: on ? colors.text : colors.border }]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on, disabled: off }}
                >
                  <Text style={[styles.tabTxt, { color: on ? colors.text : colors.textDim }]}>
                    {t(k === 'decade' ? 'gallery.pickDecade' : 'gallery.pickYear')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.grid}>
            {cells.map((i) => {
              const from = tab === 'decade' ? hundred + i * 10 : hundred + (decade ?? 0) * 10 + i;
              const ok = inRange(from, tab === 'decade' ? from + 9 : from);
              const active = tab === 'decade' ? decade === i : unit === i;
              return (
                <TouchableOpacity
                  key={i}
                  onPress={() => (tab === 'decade' ? pickDecade(i) : pickUnit(i))}
                  disabled={!ok || disabled}
                  style={[styles.cell, { backgroundColor: active ? colors.text : colors.card, opacity: ok ? 1 : 0.3 }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active, disabled: !ok }}
                >
                  <Text style={[styles.cellTxt, { color: active ? colors.background : colors.text }]} maxFontSizeMultiplier={1.2}>{short(from)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}

      <DateInputModal
        visible={typing}
        initialYear={year ?? undefined}
        onConfirm={(y) => { setTyping(false); setFromYear(y); }}
        onClose={() => setTyping(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  display: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  year: { flex: 1, fontSize: 34, lineHeight: 40, fontWeight: '900', letterSpacing: -0.5 },
  yearBc: { fontSize: 26 },
  type: { minHeight: 44, paddingHorizontal: 12 },
  // Déborde des marges : la rangée va d'un bord à l'autre de l'écran.
  hundredsScroll: { flexGrow: 0, marginHorizontal: -16 },
  hundreds: { gap: GAP, paddingHorizontal: 16 },
  hChip: { width: CHIP_W, minHeight: 44, borderRadius: 4, justifyContent: 'center', alignItems: 'center' },
  hTxt: { fontSize: 15.5, fontWeight: '800' },
  tabs: { flexDirection: 'row', gap: 6 },
  tab: { flex: 1, borderBottomWidth: 3, minHeight: 36, justifyContent: 'center', alignItems: 'center' },
  tabTxt: { fontSize: 15, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { width: '17%', flexGrow: 1, minHeight: 42, borderRadius: 4, justifyContent: 'center', alignItems: 'center' },
  cellTxt: { fontSize: 15.5, fontWeight: '700' },
});
