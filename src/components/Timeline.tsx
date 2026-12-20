import React, {
  forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState,
} from 'react';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  SharedValue, cancelAnimation, runOnJS, useAnimatedReaction, useAnimatedStyle,
  useSharedValue, withDecay, withTiming,
} from 'react-native-reanimated';
import { START_YEAR, END_YEAR, EXTRA_PADDING, ERAS, getEraLabel, formatYear } from '../constants/game';
import { useT } from '../i18n/LanguageContext';

/**
 * Frise chronologique interactive.
 *
 * Chaque ère occupe la MÊME largeur (les années sont réparties linéairement à
 * l'intérieur). Le zoom (pincement, boutons − / +) et le défilement (glisser,
 * avec élan) sont calculés sur le fil d'affichage (Reanimated) : graduations,
 * bandeaux d'ères et marqueurs se déplacent image par image, sans décalage
 * entre le défilement natif et le rendu React (cause des « sauts » de chiffres).
 *
 * React ne re-dessine que lorsque la densité des graduations change (palier de
 * zoom) ou quand on s'éloigne de plus d'un « tronçon » de l'écran.
 */

const NUM_ERAS = ERAS.length;
const ERA_MIN = ERAS.map((e) => e.yearMin);
const ERA_MAX = ERAS.map((e) => e.yearMax);

const WORLD_ERA = 700;                      // largeur d'une ère à l'échelle 1 (px)
const WORLD_WIDTH = NUM_ERAS * WORLD_ERA;
const TIMELINE_HEIGHT = 130;
const ERA_BAND_HEIGHT = 22;
const PIN_HEIGHT = TIMELINE_HEIGHT - ERA_BAND_HEIGHT - 10;
const TICK_LABEL_WIDTH = 92;
const MIN_TICK_SPACING = 96;
const TICK_INTERVALS = [1, 2, 5, 10, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
/** Largeur approximative (px) du libellé d'une année, pour éviter les chevauchements. */
const labelWidth = (year: number) => formatYear(year).length * 6.5 + 10;
const ERA_LABEL_WIDTH = 150;
const CHUNK = 300;                          // pas (px) de rafraîchissement des graduations visibles
const MAX_SCALE = 30;

/** Position « monde » (échelle 1) d'une année. */
function worldXForYear(year: number): number {
  'worklet';
  const y = Math.max(START_YEAR, Math.min(END_YEAR, year));
  for (let i = 0; i < NUM_ERAS; i++) {
    if (y >= ERA_MIN[i] && y <= ERA_MAX[i]) {
      const span = ERA_MAX[i] - ERA_MIN[i] || 1;
      return i * WORLD_ERA + ((y - ERA_MIN[i]) / span) * WORLD_ERA;
    }
  }
  return y < ERA_MIN[0] ? 0 : WORLD_WIDTH;
}

/** Année correspondant à une position « monde ». */
function yearForWorldX(wx: number): number {
  'worklet';
  const x = Math.max(0, Math.min(WORLD_WIDTH, wx));
  const i = Math.max(0, Math.min(NUM_ERAS - 1, Math.floor(x / WORLD_ERA)));
  const span = ERA_MAX[i] - ERA_MIN[i] || 1;
  return Math.round(ERA_MIN[i] + ((x - i * WORLD_ERA) / WORLD_ERA) * span);
}

/** Zoom minimal : toute la frise tient dans le cadre (vue d'ensemble). */
function minScaleFor(boxW: number): number {
  'worklet';
  return boxW > 0 ? Math.min(1, boxW / WORLD_WIDTH) : 1;
}

function maxOffsetFor(scale: number, boxW: number): number {
  'worklet';
  return Math.max(0, WORLD_WIDTH * scale + EXTRA_PADDING - boxW);
}

function clamp(v: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, v));
}

export interface TimelineHandle {
  getLayout: () => Promise<{
    x: number; y: number; width: number; height: number;
    contentWidth: number; scrollX: number;
  }>;
  scrollToYear: (year: number) => void;
  /** Convertit une coordonnée x (relative au contenu défilé) en année. */
  getYearForX: (x: number) => number;
  /** Convertit une année en coordonnée x (relative au contenu défilé). */
  getXForYear: (year: number) => number;
  /** Cadre la frise pour que toutes ces années soient visibles (dézoome si besoin). */
  showYears: (...years: number[]) => void;
}

interface Props {
  highlight?: boolean;
  playerYear?: number | null;
  trueYear?: number | null;
  linkColor?: string;
  showResult?: boolean;
  allowDragMarker?: boolean;
  onPlayerYearChange?: (year: number) => void;
}

// ===== Éléments animés =====

function Tick({ year, scale, offset }: { year: number; scale: SharedValue<number>; offset: SharedValue<number> }) {
  const wx = worldXForYear(year);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: wx * scale.value - offset.value - TICK_LABEL_WIDTH / 2 }],
  }));
  return (
    <Animated.View style={[styles.tick, style]}>
      <View style={styles.tickLine} />
      <Text style={styles.tickLabel} numberOfLines={1}>{formatYear(year)}</Text>
    </Animated.View>
  );
}

function EraBand({
  index, color, label, scale, offset, boxW,
}: {
  index: number; color: string; label: string;
  scale: SharedValue<number>; offset: SharedValue<number>; boxW: SharedValue<number>;
}) {
  const bandStyle = useAnimatedStyle(() => ({
    width: WORLD_ERA * scale.value,
    transform: [{ translateX: index * WORLD_ERA * scale.value - offset.value }],
  }));
  // Libellé centré sur la partie VISIBLE de la bande (jamais coupé par le bord
  // de la frise) ; masqué quand cette partie est trop étroite pour être lisible.
  const labelStyle = useAnimatedStyle(() => {
    const bandW = WORLD_ERA * scale.value;
    const bandLeft = index * WORLD_ERA * scale.value - offset.value;
    const visLeft = Math.max(bandLeft, 0);
    const visRight = Math.min(bandLeft + bandW, boxW.value);
    const visW = visRight - visLeft;
    const w = Math.max(0, Math.min(ERA_LABEL_WIDTH, visW - 8));
    const x = visLeft - bandLeft + (visW - w) / 2;
    return { width: w, opacity: w < 34 ? 0 : 1, transform: [{ translateX: x }] };
  });
  return (
    <Animated.View
      style={[styles.eraBand, { backgroundColor: color, borderRightWidth: index < NUM_ERAS - 1 ? 1 : 0 }, bandStyle]}
    >
      <Animated.Text style={[styles.eraBandLabel, labelStyle]} numberOfLines={1}>
        {label}
      </Animated.Text>
    </Animated.View>
  );
}

const Timeline = forwardRef<TimelineHandle, Props>(({
  highlight = false, playerYear = null, trueYear = null, linkColor = '#F2994A',
  showResult = false, allowDragMarker = false, onPlayerYearChange,
}, ref) => {
  const t = useT();
  // Écran étroit : les boutons − / + suffisent, l'astuce « pince » prendrait la place du titre.
  const { width: winW, fontScale } = useWindowDimensions();
  const showPinchHint = winW / Math.max(1, fontScale) >= 380;
  const boxRef = useRef<View>(null);

  const scale = useSharedValue(1);
  const offset = useSharedValue(0);
  const boxW = useSharedValue(0);
  const [boxWidth, setBoxWidth] = useState(0);

  // Palier de zoom (quart de puissance de 2 : l'échelle réelle reste à moins de
  // 19 % du palier, donc les graduations restent denses) et tronçon visible :
  // seuls déclencheurs de rendu React.
  const [view, setView] = useState({ level: 0, chunk: 0, scale: 1 });
  useAnimatedReaction(
    () => ({
      level: Math.floor(Math.log2(scale.value) * 4),
      chunk: Math.floor(offset.value / CHUNK),
    }),
    (cur, prev) => {
      if (!prev || cur.level !== prev.level || cur.chunk !== prev.chunk) {
        runOnJS(setView)({ level: cur.level, chunk: cur.chunk, scale: scale.value });
      }
    },
  );

  // ===== Gestes : glisser (avec élan) + pincer (zoom ancré sous les doigts) =====
  //
  // Les deux gestes sont simultanés. Quand on relâche un pincement, le doigt
  // restant est repris par le glisser : il doit repartir de la position
  // atteinte APRÈS le zoom (sinon la frise « saute » vers sa position d'avant).
  const panStart = useSharedValue(0);
  const pinching = useSharedValue(0);       // 1 pendant un pincement
  const panRebase = useSharedValue(0);      // 1 → recaler le glisser au prochain mouvement
  const pinchedDuringPan = useSharedValue(0);
  // Gestes mémorisés : les recréer à chaque rendu pourrait interrompre un pincement en cours.
  const pan = useMemo(() => Gesture.Pan()
    .activeOffsetX([-6, 6])
    .failOffsetY([-24, 24])
    .onStart(() => {
      cancelAnimation(offset);
      panStart.value = offset.value;
      panRebase.value = 0;
      pinchedDuringPan.value = pinching.value;
    })
    .onUpdate((e) => {
      if (pinching.value === 1 || e.numberOfPointers > 1) {
        // Le pincement gère le déplacement à deux doigts.
        panRebase.value = 1;
        pinchedDuringPan.value = 1;
        return;
      }
      if (panRebase.value === 1) {
        panStart.value = offset.value + e.translationX;
        panRebase.value = 0;
      }
      offset.value = clamp(panStart.value - e.translationX, 0, maxOffsetFor(scale.value, boxW.value));
    })
    .onEnd((e) => {
      // Pas d'élan après un pincement : la vitesse mesurée n'a pas de sens.
      if (pinchedDuringPan.value === 1) return;
      offset.value = withDecay({
        velocity: -e.velocityX,
        clamp: [0, maxOffsetFor(scale.value, boxW.value)],
      });
    }), [offset, scale, boxW, panStart, pinching, panRebase, pinchedDuringPan]);

  const pinchStartScale = useSharedValue(1);
  const pinchStartRaw = useSharedValue(1);
  const pinchStartOffset = useSharedValue(0);
  const pinchStartFocal = useSharedValue(0);
  const pinch = useMemo(() => Gesture.Pinch()
    .onStart((e) => {
      cancelAnimation(offset);
      pinching.value = 1;
      pinchStartScale.value = scale.value;
      // e.scale n'est pas exactement 1 à l'activation : on part de sa valeur actuelle.
      pinchStartRaw.value = e.scale || 1;
      pinchStartOffset.value = offset.value;
      pinchStartFocal.value = e.focalX;
    })
    .onUpdate((e) => {
      const next = clamp(
        pinchStartScale.value * (e.scale / pinchStartRaw.value),
        minScaleFor(boxW.value), MAX_SCALE,
      );
      const ratio = next / pinchStartScale.value;
      scale.value = next;
      // Le point du monde qui était sous les doigts au départ reste sous les doigts.
      offset.value = clamp(
        (pinchStartOffset.value + pinchStartFocal.value) * ratio - e.focalX,
        0, maxOffsetFor(next, boxW.value),
      );
    })
    .onFinalize(() => {
      pinching.value = 0;
      panRebase.value = 1;
    }), [offset, scale, boxW, pinching, panRebase, pinchStartScale, pinchStartRaw, pinchStartOffset, pinchStartFocal]);

  // ===== Marqueur du joueur (déplaçable en phase d'ajustement) =====
  const playerWX = useSharedValue(playerYear !== null ? worldXForYear(playerYear) : 0);
  const trueWX = useSharedValue(trueYear !== null ? worldXForYear(trueYear) : 0);
  useEffect(() => { if (playerYear !== null) playerWX.value = worldXForYear(playerYear); }, [playerYear, playerWX]);
  useEffect(() => { if (trueYear !== null) trueWX.value = worldXForYear(trueYear); }, [trueYear, trueWX]);

  const notifyYear = useCallback((y: number) => { onPlayerYearChange?.(y); }, [onPlayerYearChange]);
  const markerStart = useSharedValue(0);
  const markerPan = useMemo(() => Gesture.Pan()
    .enabled(allowDragMarker)
    .activeOffsetX([-3, 3])
    .onStart(() => { markerStart.value = playerWX.value; })
    .onUpdate((e) => {
      const wx = clamp(markerStart.value + e.translationX / scale.value, 0, WORLD_WIDTH);
      playerWX.value = wx;
      runOnJS(notifyYear)(Math.round(yearForWorldX(wx)));
    })
    .blocksExternalGesture(pan), [allowDragMarker, notifyYear, pan, markerStart, playerWX, scale]);

  // Toucher la frise (sans glisser) place directement le repère à cet endroit :
  // bien plus rapide que de faire glisser le repère depuis l'autre bout.
  const tap = useMemo(() => Gesture.Tap()
    .enabled(allowDragMarker)
    .maxDistance(12)
    .onEnd((e, success) => {
      if (!success) return;
      const wx = clamp((e.x + offset.value) / scale.value, 0, WORLD_WIDTH);
      playerWX.value = wx;
      runOnJS(notifyYear)(Math.round(yearForWorldX(wx)));
    }), [allowDragMarker, notifyYear, offset, scale, playerWX]);

  const timelineGesture = useMemo(() => Gesture.Simultaneous(pan, pinch, tap), [pan, pinch, tap]);

  const playerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: playerWX.value * scale.value - offset.value - 20 }],
  }));
  const trueStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: trueWX.value * scale.value - offset.value - 20 }],
  }));
  const linkStyle = useAnimatedStyle(() => {
    const a = playerWX.value * scale.value - offset.value;
    const b = trueWX.value * scale.value - offset.value;
    return { width: Math.abs(a - b), transform: [{ translateX: Math.min(a, b) }] };
  });
  const lineStyle = useAnimatedStyle(() => ({
    width: WORLD_WIDTH * scale.value,
    transform: [{ translateX: -offset.value }],
  }));

  // ===== Graduations visibles (calculées pour le palier de zoom courant) =====
  const ticks = useMemo(() => {
    if (boxWidth <= 0) return [] as number[];
    const levelScale = Math.pow(2, view.level / 4);      // ≤ échelle réelle → écart ≥ palier choisi
    const s = view.scale;
    const margin = boxWidth * 2;
    const fromWX = Math.max(0, (view.chunk * CHUNK - margin) / s);
    const toWX = Math.min(WORLD_WIDTH, (view.chunk * CHUNK + boxWidth + CHUNK + margin) / s);
    const out: number[] = [];
    for (let i = 0; i < NUM_ERAS; i++) {
      const eraStart = i * WORLD_ERA;
      if (eraStart + WORLD_ERA < fromWX || eraStart > toWX) continue;
      const span = ERA_MAX[i] - ERA_MIN[i] || 1;
      const pxPerYear = (WORLD_ERA * levelScale) / span;
      // Écart minimal : la largeur du plus long libellé de l'ère (« 2000 av. J.-C. »
      // est plus large que « 1950 ») + une marge, sans descendre sous 64 px.
      const widest = Math.max(labelWidth(ERA_MIN[i]), labelWidth(ERA_MAX[i]));
      const minSpacing = Math.max(64, Math.min(MIN_TICK_SPACING, widest + 16));
      const interval = TICK_INTERVALS.find((v) => v * pxPerYear >= minSpacing);
      let eraTicks = 0;
      if (interval !== undefined) {
        const first = Math.ceil(ERA_MIN[i] / interval) * interval;
        const last = ERA_MAX[i] - interval * 0.25;          // évite le chevauchement avec l'ère suivante
        for (let y = first; y <= last; y += interval) {
          eraTicks++;
          const wx = worldXForYear(y);
          if (wx >= fromWX && wx <= toWX) out.push(y);
        }
      }
      if (eraTicks === 0) {
        // Vue d'ensemble : aucune graduation régulière ne tombe dans l'ère → on
        // affiche au moins son année de début, si le libellé tient dans la bande.
        const wx = worldXForYear(ERA_MIN[i]);
        if (WORLD_ERA * levelScale >= labelWidth(ERA_MIN[i]) && wx >= fromWX && wx <= toWX) out.push(ERA_MIN[i]);
      }
    }
    return out;
  }, [view, boxWidth]);

  // ===== API impérative (utilisée par les écrans de jeu) =====
  useImperativeHandle(ref, () => ({
    getLayout: () => new Promise((resolve) => {
      const node = boxRef.current;
      const base = { contentWidth: WORLD_WIDTH * scale.value + EXTRA_PADDING, scrollX: offset.value };
      if (!node) { resolve({ x: 0, y: -10000, width: 0, height: 0, ...base }); return; }
      node.measureInWindow((x, y, width, height) => resolve({ x, y, width, height, ...base }));
    }),
    scrollToYear: (year: number) => {
      const target = clamp(
        worldXForYear(year) * scale.value - boxW.value / 2,
        0, maxOffsetFor(scale.value, boxW.value),
      );
      offset.value = withTiming(target, { duration: 260 });
    },
    getYearForX: (x: number) => yearForWorldX(x / scale.value),
    getXForYear: (year: number) => worldXForYear(year) * scale.value,
    showYears: (...years: number[]) => {
      if (years.length === 0 || boxW.value <= 0) return;
      const xs = years.map((y) => worldXForYear(y));
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const usable = boxW.value * 0.7;
      // On ne fait que dézoomer : si tout tient déjà, on garde le zoom du joueur.
      const fit = maxX > minX ? usable / (maxX - minX) : scale.value;
      const nextScale = clamp(Math.min(scale.value, fit), minScaleFor(boxW.value), MAX_SCALE);
      const center = (minX + maxX) / 2;
      const target = clamp(center * nextScale - boxW.value / 2, 0, maxOffsetFor(nextScale, boxW.value));
      cancelAnimation(offset);
      scale.value = withTiming(nextScale, { duration: 320 });
      offset.value = withTiming(target, { duration: 320 });
    },
  }), [scale, offset, boxW]);

  /** Boutons − / + : zoom centré sur le milieu de la frise visible. */
  const zoomBy = (factor: number) => {
    const from = scale.value;
    const next = clamp(from * factor, minScaleFor(boxW.value), MAX_SCALE);
    const anchor = boxW.value / 2;
    cancelAnimation(offset);
    const target = clamp((offset.value + anchor) * (next / from) - anchor, 0, maxOffsetFor(next, boxW.value));
    scale.value = next;
    offset.value = target;
  };

  const showTrue = showResult && trueYear !== null;
  const showLink = showResult && playerYear !== null && trueYear !== null;

  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <Text style={styles.titleSection}>{t('game.timelineTitle').toUpperCase()}</Text>
        {showPinchHint && <Text style={styles.zoomHint} numberOfLines={1}>{t('game.pinchHint')}</Text>}
        <TouchableOpacity
          style={styles.zoomBtn}
          onPress={() => zoomBy(0.5)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('game.zoomOut')}
        >
          <Text style={styles.zoomBtnTxt}>−</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.zoomBtn}
          onPress={() => zoomBy(2)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('game.zoomIn')}
        >
          <Text style={styles.zoomBtnTxt}>+</Text>
        </TouchableOpacity>
      </View>

      <GestureDetector gesture={timelineGesture}>
        <View
          ref={boxRef}
          style={[styles.timelineBox, highlight && styles.timelineBoxHighlight]}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            boxW.value = w;
            setBoxWidth(w);
          }}
          collapsable={false}
        >
          {ERAS.map((era, i) => (
            <EraBand
              key={era.key}
              index={i}
              color={era.color}
              label={getEraLabel(era.key)}
              scale={scale}
              offset={offset}
              boxW={boxW}
            />
          ))}

          <Animated.View style={[styles.line, lineStyle]} />

          {ticks.map((year) => (
            <Tick key={year} year={year} scale={scale} offset={offset} />
          ))}

          {showLink && (
            <Animated.View style={[styles.linkLine, { backgroundColor: linkColor }, linkStyle]} />
          )}

          {playerYear !== null && (
            <GestureDetector gesture={markerPan}>
              <Animated.View style={[styles.playerMarker, playerStyle]} hitSlop={{ left: 10, right: 10 }}>
                {!showResult && (
                  <View style={styles.tooltip}>
                    <Text style={styles.tooltipText} numberOfLines={1}>~ {formatYear(playerYear)}</Text>
                  </View>
                )}
                <View style={styles.playerMarkerLine} />
              </Animated.View>
            </GestureDetector>
          )}

          {showTrue && (
            <Animated.View style={[styles.trueMarker, trueStyle]} pointerEvents="none">
              <View style={styles.trueMarkerLine} />
              <Text style={styles.trueMarkerLabel}>✓</Text>
            </Animated.View>
          )}
        </View>
      </GestureDetector>
    </View>
  );
});

const styles = StyleSheet.create({
  container: { paddingHorizontal: 20, marginTop: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 8 },
  titleSection: { color: '#4A6B8C', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  zoomHint: { flex: 1, color: '#7A8CA3', fontSize: 10, textAlign: 'right' },
  zoomBtn: { width: 34, height: 28, borderRadius: 6, backgroundColor: '#131F33', alignItems: 'center', justifyContent: 'center' },
  zoomBtnTxt: { color: '#fff', fontSize: 17, fontWeight: '800', lineHeight: 20 },

  timelineBox: {
    height: TIMELINE_HEIGHT, backgroundColor: '#131F33', borderRadius: 8, overflow: 'hidden',
    borderWidth: 2, borderColor: 'transparent',
  },
  timelineBoxHighlight: { borderColor: '#F2994A' },

  eraBand: {
    position: 'absolute', left: 0, top: 0, height: ERA_BAND_HEIGHT,
    borderColor: 'rgba(0,0,0,0.18)', justifyContent: 'center', overflow: 'hidden',
  },
  eraBandLabel: {
    position: 'absolute', left: 0, width: ERA_LABEL_WIDTH,
    fontSize: 10, color: 'rgba(255,255,255,0.95)', fontWeight: '700', textAlign: 'center',
  },

  line: { position: 'absolute', left: 0, top: ERA_BAND_HEIGHT + 38, height: 2, backgroundColor: '#2C4463' },

  tick: { position: 'absolute', left: 0, top: ERA_BAND_HEIGHT + 28, width: TICK_LABEL_WIDTH, alignItems: 'center' },
  tickLine: { width: 2, height: 14, backgroundColor: '#2C4463', marginBottom: 4 },
  tickLabel: { fontSize: 10, color: '#7F9BB8', fontWeight: '500', textAlign: 'center' },

  playerMarker: {
    position: 'absolute', left: 0, top: ERA_BAND_HEIGHT + 8,
    width: 40, height: PIN_HEIGHT, alignItems: 'center', zIndex: 10,
  },
  playerMarkerLine: { width: 3, height: PIN_HEIGHT - 22, backgroundColor: '#F2994A', marginTop: 22 },
  tooltip: {
    position: 'absolute', top: 0, minWidth: 70,
    backgroundColor: '#F2994A', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, alignItems: 'center',
  },
  tooltipText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },

  trueMarker: {
    position: 'absolute', left: 0, top: ERA_BAND_HEIGHT + 12,
    height: PIN_HEIGHT - 4, width: 40, alignItems: 'center', zIndex: 10,
  },
  trueMarkerLine: { width: 3, height: PIN_HEIGHT - 28, backgroundColor: '#4CAF50', marginTop: 16 },
  trueMarkerLabel: { fontSize: 14, fontWeight: 'bold', color: '#7BD88F', marginTop: 2 },

  linkLine: { position: 'absolute', left: 0, top: ERA_BAND_HEIGHT + 38, height: 3, zIndex: 9 },
});

export default Timeline;
