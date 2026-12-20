import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import ExpandableText from './ExpandableText';
import { bodyWithoutTitle } from '../utils/headline';
import { formatYear } from '../constants/game';
import { INK, eraLookAt } from '../constants/eras';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';
import Decor from '../ui/Decor';
import EventFiche from '../ui/EventFiche';
import { Button } from '../ui/kit';

/**
 * Plateau de « Construis ta frise » (solo, campagne, duo local, en ligne) :
 * en haut la fiche à ranger (ou le résultat du dernier coup), en dessous la
 * frise : emplacements « avant, entre, après » et cartes déjà posées.
 */

export interface FriseEvent {
  id: string | number;
  title: string;
  desc: string;
  year: number;
  category: string;
  _source?: 'local' | 'wiki';
}

export interface FriseCard {
  ev: FriseEvent;
  anchor?: boolean;
  /** Couleur du joueur qui l'a posée (duo) ; absente en solo. */
  ownerColor?: string;
}

export interface FriseReveal {
  ok: boolean;
  /** Position de la carte posée dans `placed`. */
  index: number;
  /** Ligne principale (ex. « Bien placé ! +30 » ou « Raté : c'était en 1492 »). */
  headline: string;
  /** Bouton pour continuer (absent : la suite arrive toute seule, ex. en ligne). */
  action?: { label: string; onPress: () => void };
}

export const friseKey = (e: FriseEvent) => `${e._source ?? ''}:${e.id}`;

export default function FriseBoard({
  placed, current, reveal, disabled, onPlace, waitingLabel,
}: {
  placed: FriseCard[];
  current: FriseEvent | null;
  reveal: FriseReveal | null;
  /** Pas son tour (duo) : les emplacements ne sont pas cliquables. */
  disabled?: boolean;
  onPlace: (slot: number) => void;
  /** Texte affiché à la place de la consigne quand ce n'est pas son tour. */
  waitingLabel?: string;
}) {
  const { colors } = useTheme();
  const t = useT();
  const { height, fontScale } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  /** Position de chaque carte dans la liste, pour défiler jusqu'à celle qu'on vient de poser. */
  const tops = useRef<Record<string, number>>({}).current;
  const room = height / Math.max(1, fontScale);
  const locked = !!reveal || !!disabled;
  const last = reveal ? placed[reveal.index] : null;

  useEffect(() => {
    if (!last) return;
    const tm = setTimeout(() => {
      scroll.current?.scrollTo({ y: Math.max(0, (tops[friseKey(last.ev)] ?? 0) - 60), animated: true });
    }, 90);
    return () => clearTimeout(tm);
  }, [last, tops]);

  return (
    <View style={styles.wrap}>
      {reveal && last ? (
        <View style={[styles.result, { backgroundColor: colors.card, borderColor: reveal.ok ? colors.success : colors.danger }]} accessibilityLiveRegion="polite">
          <Text style={[styles.headline, { color: reveal.ok ? colors.success : colors.danger }]}>{reveal.headline}</Text>
          <Text style={[styles.resultTitle, { color: colors.text }]} numberOfLines={2}>{last.ev.title}</Text>
          <ExpandableText text={bodyWithoutTitle(last.ev.title, last.ev.desc ?? '')} title={last.ev.title} lines={room < 720 ? 1 : 2} />
          {reveal.action && <Button label={reveal.action.label} onPress={reveal.action.onPress} style={styles.action} />}
        </View>
      ) : current ? (
        <EventFiche event={current} lines={room < 720 ? 2 : 3} />
      ) : null}

      {!reveal && (
        <Text style={[styles.ask, { color: colors.text }]}>{disabled && waitingLabel ? waitingLabel : t('frise.instruction')}</Text>
      )}

      <ScrollView ref={scroll} style={styles.flex} contentContainerStyle={styles.list}>
        {placed.map((p, i) => (
          <View key={friseKey(p.ev)} onLayout={(e) => { tops[friseKey(p.ev)] = e.nativeEvent.layout.y; }}>
            <Slot
              disabled={locked}
              label={i === 0
                ? t('frise.slotBefore', { year: formatYear(p.ev.year) })
                : t('frise.slotBetween', { a: formatYear(placed[i - 1].ev.year), b: formatYear(p.ev.year) })}
              onPress={() => onPlace(i)}
            />
            <Placed card={p} mark={reveal && reveal.index === i ? (reveal.ok ? 'ok' : 'ko') : null} anchorLabel={t('frise.anchor')} />
          </View>
        ))}
        <Slot
          disabled={locked}
          label={t('frise.slotAfter', { year: formatYear(placed[placed.length - 1]?.ev.year ?? 0) })}
          onPress={() => onPlace(placed.length)}
        />
      </ScrollView>
    </View>
  );
}

function Slot({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  const { colors } = useTheme();
  const ink = disabled ? colors.textDim : colors.text;
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} activeOpacity={0.6} style={styles.slot} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[styles.plus, { backgroundColor: disabled ? colors.border : colors.text }]}>
        <Text style={[styles.plusTxt, { color: disabled ? colors.textDim : colors.background }]} maxFontSizeMultiplier={1}>+</Text>
      </View>
      <Text style={[styles.slotTxt, { color: ink }]} numberOfLines={1}>{label}</Text>
      <View style={[styles.dash, { borderColor: colors.textDim }]} />
    </TouchableOpacity>
  );
}

/** Carte posée : la date et le titre sur le ciel de son époque, le paysage à côté. */
function Placed({ card, mark, anchorLabel }: { card: FriseCard; mark: 'ok' | 'ko' | null; anchorLabel: string }) {
  const { ev } = card;
  const color = mark === 'ok' ? '#0F6B3E' : '#B92C1C';
  const look = eraLookAt(ev.year);
  const body = bodyWithoutTitle(ev.title, ev.desc ?? '');
  return (
    <View style={[styles.placed, { backgroundColor: look.sky, borderColor: mark ? color : look.sky }]}>
      {card.ownerColor && <View style={[styles.owner, { backgroundColor: card.ownerColor }]} />}
      <View style={styles.placedBody}>
        <View style={styles.placedTop}>
          <Text style={styles.year} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>{formatYear(ev.year)}</Text>
          {card.anchor && <Text style={styles.anchor} numberOfLines={1}>{anchorLabel}</Text>}
        </View>
        <Text style={styles.placedTitle} numberOfLines={2}>{ev.title}</Text>
        {body !== '' && <ExpandableText text={body} title={ev.title} lines={1} style={styles.placedDesc} linkColor={INK} />}
      </View>
      <Decor era={look.key} mini height={72} style={styles.decor} />
      {mark && <View style={[styles.check, { backgroundColor: color }]}><Glyph name={mark === 'ok' ? 'check' : 'close'} size={14} color="#FFFFFF" /></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { flex: 1, gap: 8 },
  result: { borderRadius: 4, borderWidth: 4, padding: 13, gap: 5 },
  headline: { fontSize: 18, fontWeight: '800' },
  resultTitle: { fontSize: 16, lineHeight: 20, fontWeight: '700' },
  action: { marginTop: 6 },
  ask: { fontSize: 18, fontWeight: '800', marginTop: 4 },
  list: { paddingBottom: 24 },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 46 },
  plus: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  plusTxt: { fontSize: 20, lineHeight: 24, fontWeight: '800' },
  slotTxt: { fontSize: 15, fontWeight: '700' },
  dash: { flex: 1, borderTopWidth: 2, borderStyle: 'dashed', opacity: 0.6 },
  placed: { borderRadius: 4, borderWidth: 4, flexDirection: 'row', overflow: 'hidden', minHeight: 80 },
  owner: { width: 8 },
  placedBody: { flex: 1, paddingLeft: 10, paddingRight: 8, paddingVertical: 7 },
  placedTop: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  year: { color: INK, fontSize: 25, lineHeight: 30, fontWeight: '900', flexShrink: 1 },
  anchor: { color: INK, fontFamily: 'cote', fontSize: 13 },
  placedTitle: { color: INK, fontSize: 15, lineHeight: 19, fontWeight: '700', marginTop: 1 },
  placedDesc: { color: INK, fontSize: 14, lineHeight: 19 },
  decor: { width: 92, alignSelf: 'stretch' },
  check: { position: 'absolute', right: 0, top: 0, width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderBottomLeftRadius: 4 },
});
