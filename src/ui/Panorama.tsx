import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, TouchableOpacity, StyleSheet, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing, cancelAnimation, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDecay, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ERAS, START_YEAR, END_YEAR, formatYear, getEraLabel } from '../constants/game';
import { ERA_LOOKS, INK, eraLook } from '../constants/eras';
import { useT } from '../i18n/LanguageContext';
import DateInputModal from '../components/DateInputModal';
import { Text } from './Text';
import Glyph from './Glyph';
import Decor from './Decor';
import { Button } from './kit';
import { N, posOf, ticksBetween, yearAt } from './panoramaMath';

/**
 * Le panorama : l'histoire défile sous un repère fixe, époque après époque.
 *
 * Trois façons de donner une date :
 *   - faire glisser le paysage (avec élan), et pincer ou toucher la loupe pour
 *     étaler la règle quand on veut viser juste ;
 *   - les boutons + et − (une année) ;
 *   - toucher l'année ou « Saisir une date » pour la taper au clavier.
 *
 * Le défilement se fait sur le fil d'affichage (Reanimated) ; React n'est
 * prévenu que lorsque l'année change. Les textes sont sur le ciel, au-dessus
 * des paysages : ils restent toujours lisibles.
 */

export const RULER_H = 46;
const ZOOMS = [1, 4, 12];
/** Le violet du tampon, sur les affiches (identique dans les deux thèmes). */
export const MARK_GUESS = '#5B2BB0';
export const MARK_TRUTH = '#0F6B3E';

export interface Mark { year: number; label: string; color: string }

/** Hauteur du paysage selon l'écran (petit téléphone, grand texte). */
export function useSceneHeight(share = 0.17): number {
  const { height, fontScale } = useWindowDimensions();
  return Math.round(Math.max(56, Math.min(230, (height / Math.max(1, fontScale)) * share)));
}

const Ruler = memo(function Ruler({ index, width, unit }: { index: number; width: number; unit: number }) {
  const ticks = useMemo(() => ticksBetween(index * width, (index + 1) * width, unit), [index, width, unit]);
  return (
    <>
      {ticks.map((k) => (
        <React.Fragment key={k.year}>
          <View style={[styles.tick, { left: k.x - 1, height: k.major ? 17 : 8, opacity: k.major ? 1 : 0.55 }]} />
          {k.major && (
            <Text style={[styles.tickTxt, { left: k.x - 40 }]} maxFontSizeMultiplier={1.1} numberOfLines={1}>
              {k.year < 0 ? `−${-k.year}` : k.year}
            </Text>
          )}
        </React.Fragment>
      ))}
    </>
  );
});

interface Props {
  /** Année sous le repère. */
  year: number;
  onYear: (year: number) => void;
  /** En-tête de la partie (mode, vies, score), posé sur le ciel. */
  header?: React.ReactNode;
  /** Précise de qui est la date (« Au tour de Léa »). */
  caption?: string;
  enabled?: boolean;
  /** Fin du tour : les repères de chacun et la bonne date. */
  marks?: Mark[] | null;
  /** Cible du tutoriel autour de la saisie au clavier. */
  wrapTyping?: (node: React.ReactNode) => React.ReactNode;
  sceneShare?: number;
}

export default function Panorama({
  year, onYear, header, caption, enabled = true, marks, wrapTyping, sceneShare,
}: Props) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const scene = useSceneHeight(sceneShare);
  const [typing, setTyping] = useState(false);
  const [zoomIdx, setZoomIdx] = useState(0);
  const zoom = ZOOMS[zoomIdx];

  // Position en « époques » (0 à 7) : indépendante de la largeur et du zoom.
  const pos = useSharedValue(posOf(year));
  const z = useSharedValue(zoom);
  const w = useSharedValue(width);
  const start = useSharedValue(0);
  const pinched = useSharedValue(false);
  const [chunk, setChunk] = useState(Math.floor(posOf(year) * zoom));

  useEffect(() => { z.value = zoom; setChunk(Math.floor(pos.value * zoom)); }, [zoom, z, pos]);

  // Deux sources possibles pour l'année : le doigt (le paysage commande), ou un
  // bouton, le clavier, une nouvelle carte (l'année commande, et le paysage la
  // rejoint). Dans ce second cas, les années traversées en chemin ne comptent pas.
  const byHand = useRef(false);
  const sent = useRef(new Set<number>());
  const lastSent = useRef(year);
  const send = useCallback((y: number) => {
    lastSent.current = y;
    sent.current.add(y);
    onYear(y);
  }, [onYear]);
  const fromLandscape = useCallback((y: number) => { if (byHand.current) send(y); }, [send]);
  const grab = useCallback((y: number) => { byHand.current = true; send(y); }, [send]);

  const goTo = useCallback((y: number) => {
    byHand.current = false;
    const clamped = Math.max(START_YEAR, Math.min(END_YEAR, y));
    cancelAnimation(pos);
    const target = posOf(clamped);
    if (Math.abs(target - pos.value) < 2.5) {
      pos.value = withTiming(target, { duration: 260, easing: Easing.out(Easing.cubic) });
    } else pos.value = target;
  }, [pos]);

  // L'année a été changée par l'écran (nouvelle carte) : le paysage la rejoint.
  useEffect(() => {
    const ours = sent.current.has(year);
    if (year === lastSent.current) sent.current.clear();
    if (ours || year === lastSent.current) return;
    lastSent.current = year;
    goTo(year);
  }, [year, goTo]);

  useAnimatedReaction(
    () => yearAt(pos.value),
    (y, before) => {
      if (before !== null && y !== before) runOnJS(fromLandscape)(y);
    },
    [fromLandscape],
  );
  useAnimatedReaction(
    () => Math.floor(pos.value * z.value),
    (c, before) => { if (c !== before) runOnJS(setChunk)(c); },
  );

  const stepZoom = useCallback((delta: number) => {
    setZoomIdx((i) => Math.max(0, Math.min(ZOOMS.length - 1, i + delta)));
  }, []);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(enabled)
      .activeOffsetX([-6, 6])
      .failOffsetY([-18, 18])
      .onStart(() => { cancelAnimation(pos); start.value = pos.value; runOnJS(grab)(yearAt(pos.value)); })
      .onUpdate((e) => {
        pos.value = Math.max(0.0001, Math.min(N - 0.0001, start.value - e.translationX / (w.value * z.value)));
      })
      .onEnd((e) => {
        pos.value = withDecay({
          velocity: -e.velocityX / (w.value * z.value), deceleration: 0.994, clamp: [0.0001, N - 0.0001],
        });
      });
    // Pincer : un cran de loupe en plus ou en moins.
    const pinch = Gesture.Pinch()
      .enabled(enabled)
      .onStart(() => { pinched.value = false; })
      .onUpdate((e) => {
        if (pinched.value) return;
        if (e.scale > 1.35) { pinched.value = true; runOnJS(stepZoom)(1); }
        else if (e.scale < 0.74) { pinched.value = true; runOnJS(stepZoom)(-1); }
      });
    return Gesture.Simultaneous(pan, pinch);
  }, [enabled, pos, start, w, z, pinched, stepZoom, grab]);

  const landscape = useAnimatedStyle(() => ({ transform: [{ translateX: w.value / 2 - pos.value * w.value }] }));
  const ruler = useAnimatedStyle(() => ({ transform: [{ translateX: w.value / 2 - pos.value * w.value * z.value }] }));

  const onLayout = (e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.width);
    if (next > 0 && next !== width) { setWidth(next); w.value = next; }
  };

  const era = ERAS.find((e) => year <= e.yearMax) ?? ERAS[ERAS.length - 1];
  const here = ERAS.indexOf(era);
  const bc = year < 0;
  const set = (y: number) => {
    const next = Math.max(START_YEAR, Math.min(END_YEAR, y));
    goTo(next);
    send(next);
  };

  return (
    <View style={[styles.frame, { backgroundColor: eraLook(era.key).sky }]} onLayout={onLayout}>
      {marks ? (
        <MarksView marks={marks} width={width} scene={scene} top={insets.top}>{header}</MarksView>
      ) : (
        <>
          {/* Paysages : l'époque en cours et ses voisines. */}
          <Animated.View style={[styles.strip, { width: width * N }, landscape]} pointerEvents="none">
            {ERA_LOOKS.map((look, i) => (
              <View key={look.key} style={{ position: 'absolute', left: i * width, width, top: 0, bottom: 0, backgroundColor: look.sky }}>
                {Math.abs(i - here) <= 1 && <Decor era={look.key} height={scene} style={[styles.scene, { height: scene }]} />}
              </View>
            ))}
          </Animated.View>

          <GestureDetector gesture={gesture}>
            <View style={{ paddingTop: insets.top }}>
              {header}
              <View style={styles.read}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.era} numberOfLines={1} maxFontSizeMultiplier={1.3}>{caption ?? getEraLabel(era.key)}</Text>
                  <TouchableOpacity
                    onPress={() => setTyping(true)}
                    disabled={!enabled}
                    activeOpacity={0.7}
                    accessibilityRole="adjustable"
                    accessibilityLabel={t('game.enterDate.button')}
                    accessibilityValue={{ text: formatYear(year) }}
                    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
                    onAccessibilityAction={(e) => {
                      if (e.nativeEvent.actionName === 'increment') set(year + 1);
                      else if (e.nativeEvent.actionName === 'decrement') set(year - 1);
                      else setTyping(true);
                    }}
                  >
                    <View style={styles.yearRow}>
                      <Text style={[styles.year, bc && styles.yearBc]} numberOfLines={1} maxFontSizeMultiplier={1} adjustsFontSizeToFit>
                        {Math.abs(year)}
                      </Text>
                      {bc && <Text style={styles.bc} maxFontSizeMultiplier={1.1}>{t('common.bc')}</Text>}
                    </View>
                  </TouchableOpacity>
                  {(wrapTyping ?? ((n) => n))(
                    <Button kind="ink" icon="keypad" label={t('game.enterDate.button')} onPress={() => setTyping(true)} disabled={!enabled} style={styles.type} />,
                  )}
                </View>
                <View style={styles.side}>
                  <Square label="+" a11y={t('game.yearPlus')} onPress={() => set(year + 1)} disabled={!enabled} />
                  <Square label="−" a11y={t('game.yearMinus')} onPress={() => set(year - 1)} disabled={!enabled} />
                  <TouchableOpacity
                    style={[styles.square, zoomIdx > 0 && styles.squareOn]}
                    onPress={() => setZoomIdx((i) => (i + 1) % ZOOMS.length)}
                    accessibilityRole="button"
                    accessibilityLabel={t('panorama.zoom', { n: zoom })}
                  >
                    {zoomIdx === 0
                      ? <Glyph name="zoom" size={21} color="#FFFFFF" />
                      : <Text style={[styles.squareTxt, styles.zoomTxt]} maxFontSizeMultiplier={1}>×{zoom}</Text>}
                  </TouchableOpacity>
                </View>
              </View>
              <View style={{ height: scene + RULER_H }} />
            </View>
          </GestureDetector>

          <View style={styles.ruler} pointerEvents="none">
            <Animated.View style={[StyleSheet.absoluteFill, ruler]}>
              {[chunk - 1, chunk, chunk + 1].filter((c) => c >= 0 && c < N * zoom).map((c) => (
                <Ruler key={`${zoom}:${c}`} index={c} width={width} unit={width * zoom} />
              ))}
            </Animated.View>
          </View>
          <View style={[styles.needle, { height: RULER_H + scene * 0.55 }]} pointerEvents="none">
            <View style={styles.needleHead} />
          </View>
        </>
      )}

      <DateInputModal
        visible={typing}
        initialYear={year}
        onConfirm={(y) => { setTyping(false); set(y); }}
        onClose={() => setTyping(false)}
      />
    </View>
  );
}

function Square({ label, a11y, onPress, disabled }: { label: string; a11y: string; onPress: () => void; disabled: boolean }) {
  return (
    <TouchableOpacity style={styles.square} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y} activeOpacity={0.75}>
      <Text style={styles.squareTxt} maxFontSizeMultiplier={1}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Après la réponse : tout l'intervalle entre les repères tient dans l'écran. */
function MarksView({ marks, width, scene, top, children }: {
  marks: Mark[]; width: number; scene: number; top: number; children?: React.ReactNode;
}) {
  const spots = marks.map((m) => posOf(m.year));
  const lo = Math.min(...spots), hi = Math.max(...spots);
  const scale = Math.min(8, (width - 150) / (Math.max(hi - lo, 0.01) * width));
  const unit = width * scale;
  const center = (lo + hi) / 2;
  const xOf = (p: number) => width / 2 + (p - center) * unit;
  const origin = center * unit - width / 2;
  const ticks = useMemo(() => ticksBetween(origin, origin + width, unit), [origin, width, unit]);
  // Chaque étiquette a sa ligne : elles ne se recouvrent jamais.
  const order = marks.map((_, i) => i);
  return (
    <>
      {ERA_LOOKS.map((look, i) => {
        const left = Math.max(0, xOf(i)), right = Math.min(width, xOf(i + 1));
        if (right - left < 1) return null;
        return (
          <View key={look.key} style={{ position: 'absolute', left, width: right - left + 1, top: 0, bottom: 0, backgroundColor: look.sky }} pointerEvents="none">
            <Decor era={look.key} height={scene} style={[styles.scene, { height: scene }]} />
          </View>
        );
      })}
      <View style={{ paddingTop: top }}>
        {children}
        <View style={{ height: marks.length * 38 + 26 }} />
        <View style={{ height: scene + RULER_H }} />
      </View>
      <View style={styles.ruler} pointerEvents="none">
        {ticks.map((k) => (
          <React.Fragment key={k.year}>
            <View style={[styles.tick, { left: k.x - origin - 1, height: k.major ? 17 : 8, opacity: k.major ? 1 : 0.55 }]} />
            {k.major && <Text style={[styles.tickTxt, { left: k.x - origin - 40 }]} maxFontSizeMultiplier={1.1}>{k.year < 0 ? `−${-k.year}` : k.year}</Text>}
          </React.Fragment>
        ))}
      </View>
      {order.map((i) => {
        const m = marks[i];
        const x = xOf(spots[i]);
        const right = x > width / 2;
        const height = RULER_H + scene + 18 + (marks.length - i) * 38;
        return (
          <React.Fragment key={i}>
            <View style={[styles.mark, { left: x - 2, height, backgroundColor: m.color }]} pointerEvents="none" />
            {/* L'étiquette part du mât vers le côté où il y a de la place. */}
            <View
              style={[styles.flag, { backgroundColor: m.color, bottom: height - 32 }, right ? { right: width - x - 2 } : { left: x - 2 }]}
              pointerEvents="none"
            >
              <Text style={styles.flagTxt} maxFontSizeMultiplier={1.15} numberOfLines={1}>{m.label}</Text>
            </View>
          </React.Fragment>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', width: '100%' },
  strip: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  scene: { position: 'absolute', left: 0, right: 0, bottom: RULER_H, backgroundColor: 'transparent' },
  read: { flexDirection: 'row', paddingHorizontal: 18, paddingTop: 6, paddingBottom: 6, gap: 12 },
  era: { color: INK, fontSize: 16, fontWeight: '700' },
  yearRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  year: { color: INK, fontSize: 68, lineHeight: 74, fontWeight: '900', letterSpacing: -1.5 },
  yearBc: { fontSize: 56 },
  bc: { color: INK, fontSize: 17, fontWeight: '700' },
  type: { alignSelf: 'flex-start', minHeight: 42, paddingHorizontal: 14, paddingVertical: 6 },
  side: { gap: 6, alignItems: 'flex-end' },
  square: { width: 46, height: 42, backgroundColor: INK, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  squareOn: { backgroundColor: MARK_GUESS },
  squareTxt: { color: '#FFFFFF', fontSize: 23, lineHeight: 27, fontWeight: '800' },
  zoomTxt: { fontSize: 15, lineHeight: 19 },
  ruler: { position: 'absolute', left: 0, right: 0, bottom: 0, height: RULER_H, backgroundColor: INK, overflow: 'hidden' },
  tick: { position: 'absolute', top: 0, width: 2, backgroundColor: '#FFFFFF' },
  tickTxt: { position: 'absolute', top: 20, width: 80, textAlign: 'center', color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  needle: { position: 'absolute', bottom: 0, left: '50%', marginLeft: -2, width: 4, backgroundColor: MARK_GUESS },
  needleHead: {
    position: 'absolute', top: -4, left: -8, width: 0, height: 0,
    borderLeftWidth: 10, borderRightWidth: 10, borderTopWidth: 14,
    borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: MARK_GUESS,
  },
  mark: { position: 'absolute', bottom: 0, width: 4 },
  flag: { position: 'absolute', height: 32, paddingHorizontal: 10, justifyContent: 'center' },
  flagTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
