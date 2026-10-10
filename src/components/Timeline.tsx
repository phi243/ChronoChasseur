import React, { forwardRef, useImperativeHandle, useRef, useState, useEffect } from 'react';
import { View, Text, StyleSheet, NativeSyntheticEvent, NativeScrollEvent, Animated, TouchableOpacity } from 'react-native';
import { PinchGestureHandler, State, ScrollView, PanGestureHandler } from 'react-native-gesture-handler';
import { START_YEAR, END_YEAR, EXTRA_PADDING, ERAS, getEraLabel, formatYear } from '../constants/game';
import { useT } from '../i18n/LanguageContext';

const PERIODS = ERAS;
const NUM_ERAS = PERIODS.length;

/**
 * Allocation visuelle :
 *   chaque ère (peu importe sa durée historique réelle) prend la MÊME largeur
 *   horizontale sur la frise. Les années à l'intérieur d'une ère sont réparties
 *   linéairement dans cette largeur. Les bandeaux d'ère sont DANS le scroll
 *   donc ils défilent et zooment AVEC la frise — pas un overlay fixe.
 */
const BASE_PIXELS_PER_ERA = 700;          // largeur d'une ère à scale = 1
const TIMELINE_HEIGHT      = 130;         // hauteur visible du composant
const ERA_BAND_HEIGHT      = 22;          // bande de couleur en haut
const PIN_HEIGHT           = TIMELINE_HEIGHT - ERA_BAND_HEIGHT - 10; // pin clipped

const TICK_LABEL_BOX_WIDTH = 92;          // largeur du conteneur de label (pour centrage)
const MIN_TICK_SPACING     = 96;          // écart minimal entre deux graduations (px)
const TICK_INTERVALS       = [1, 2, 5, 10, 25, 50, 100, 200, 250, 500, 1000];
const CONTAINER_PADDING    = 20;          // marge horizontale autour du cadre
const MIN_SCALE            = 1;
const MAX_SCALE            = 30;

export interface TimelineHandle {
  getLayout: () => Promise<{
    x: number; y: number; width: number; height: number;
    contentWidth: number; scrollX: number;
  }>;
  scrollToYear: (year: number) => void;
  /** Convertit une coordonnée x (relative au content) en année. */
  getYearForX: (x: number) => number;
  /** Convertit une année en coordonnée x (relative au content). */
  getXForYear: (year: number) => number;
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

const Timeline = forwardRef<TimelineHandle, Props>(
  ({ highlight = false, playerYear = null, trueYear = null, linkColor = '#F2994A', showResult = false, allowDragMarker = false, onPlayerYearChange }, ref) => {

    const t = useT();

    const eraLabel = (era: typeof PERIODS[0]): string => getEraLabel(era.key);

    const scrollRef    = useRef<ScrollView>(null);
    const pinchRef     = useRef(null);
    const containerRef = useRef<View>(null);

    const [scrollX, setScrollX] = useState(0);
    const scrollXRef = useRef(0);
    const [containerWidth, setContainerWidth] = useState(0);
    const [isDraggingPin, setIsDraggingPin] = useState(false);

    const [scale, setScale] = useState(1);
    const baseScale    = useRef(1);
    const baseScrollX  = useRef(0);
    const pinchFocalX  = useRef(0);
    const pinchActive  = useRef(false);

    const pixelsPerEra = BASE_PIXELS_PER_ERA * scale;
    const CONTENT_WIDTH = NUM_ERAS * pixelsPerEra + EXTRA_PADDING;

    // ===== Conversion année <-> x (par-ère, non linéaire au global) =====
    const getXForYear = (year: number): number => {
      const y = Math.max(START_YEAR, Math.min(END_YEAR, year));
      for (let i = 0; i < PERIODS.length; i++) {
        const era = PERIODS[i];
        if (y >= era.yearMin && y <= era.yearMax) {
          const eraStartX = i * pixelsPerEra;
          const eraSpan   = era.yearMax - era.yearMin || 1;
          return eraStartX + ((y - era.yearMin) / eraSpan) * pixelsPerEra;
        }
      }
      return y < PERIODS[0].yearMin ? 0 : NUM_ERAS * pixelsPerEra;
    };

    const getYearForX = (x: number): number => {
      const clampedX = Math.max(0, Math.min(NUM_ERAS * pixelsPerEra, x));
      const eraIdx   = Math.max(0, Math.min(NUM_ERAS - 1, Math.floor(clampedX / pixelsPerEra)));
      const era      = PERIODS[eraIdx];
      const eraStartX = eraIdx * pixelsPerEra;
      const eraSpan   = era.yearMax - era.yearMin || 1;
      const yearOffset = ((clampedX - eraStartX) / pixelsPerEra) * eraSpan;
      return Math.round(era.yearMin + yearOffset);
    };

    /** Position de défilement à appliquer dès que la nouvelle largeur est rendue. */
    const pendingScrollX = useRef<number | null>(null);

    /** Applique un zoom en gardant fixe le point `anchorX` (relatif au cadre visible). */
    const applyZoom = (fromScale: number, fromScrollX: number, toScale: number, anchorX: number) => {
      const newScale = Math.max(MIN_SCALE, Math.min(toScale, MAX_SCALE));
      const ratio = newScale / fromScale;
      const maxScroll = Math.max(0, NUM_ERAS * BASE_PIXELS_PER_ERA * newScale + EXTRA_PADDING - containerWidth);
      const target = Math.max(0, Math.min((fromScrollX + anchorX) * ratio - anchorX, maxScroll));
      pendingScrollX.current = target;
      setScale(newScale);
      scrollRef.current?.scrollTo({ x: target, animated: false });
    };

    const onPinchStateChange = (event: any) => {
      if (event.nativeEvent.state === State.ACTIVE) {
        pinchActive.current = true;
        baseScale.current   = scale;
        baseScrollX.current = scrollXRef.current;
        // focalX est relatif au conteneur (qui a une marge intérieure) : on le
        // ramène au repère du cadre de la frise.
        pinchFocalX.current = Math.max(0, Math.min(containerWidth, event.nativeEvent.focalX - CONTAINER_PADDING));
      } else if (event.nativeEvent.state === State.END || event.nativeEvent.state === State.CANCELLED) {
        pinchActive.current = false;
      }
    };

    const onPinchEvent = (event: any) => {
      if (!pinchActive.current) return;
      applyZoom(baseScale.current, baseScrollX.current, baseScale.current * event.nativeEvent.scale, pinchFocalX.current);
    };

    /** Boutons − / + : zoom centré sur le milieu de la frise visible. */
    const zoomBy = (factor: number) => {
      applyZoom(scale, scrollXRef.current, scale * factor, containerWidth / 2);
    };

    const onContentSizeChange = () => {
      if (pendingScrollX.current !== null) {
        scrollRef.current?.scrollTo({ x: pendingScrollX.current, animated: false });
        if (!pinchActive.current) pendingScrollX.current = null;
      }
    };

    const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollXRef.current = event.nativeEvent.contentOffset.x;
      setScrollX(event.nativeEvent.contentOffset.x);
    };

    useImperativeHandle(ref, () => ({
      getLayout: () =>
        new Promise((resolve) => {
          if (!containerRef.current) {
            resolve({ x: 0, y: -10000, width: 0, height: 0, contentWidth: CONTENT_WIDTH, scrollX: scrollXRef.current });
            return;
          }
          containerRef.current.measureInWindow((x, y, width, height) =>
            resolve({ x, y, width, height, contentWidth: CONTENT_WIDTH, scrollX: scrollXRef.current })
          );
        }),
      scrollToYear: (year: number) => {
        const x = getXForYear(year);
        const targetX = x - containerWidth / 2;
        scrollRef.current?.scrollTo({
          x: Math.max(0, Math.min(targetX, CONTENT_WIDTH - containerWidth)),
          animated: true,
        });
      },
      getYearForX,
      getXForYear,
    }), [CONTENT_WIDTH, pixelsPerEra, containerWidth]);

    const playerYearRef = useRef(playerYear);
    useEffect(() => { playerYearRef.current = playerYear; }, [playerYear]);
    const markerBaseYear = useRef(0);

    const onMarkerStateChange = (event: any) => {
      if (event.nativeEvent.state === State.BEGAN) {
        setIsDraggingPin(true);
        markerBaseYear.current = playerYearRef.current || 0;
      } else if (event.nativeEvent.state === State.END || event.nativeEvent.state === State.CANCELLED) {
        setIsDraggingPin(false);
      }
    };

    const onMarkerGestureEvent = (event: any) => {
      if (!isDraggingPin) return;
      const baseX = getXForYear(markerBaseYear.current);
      const newX = baseX + event.nativeEvent.translationX;
      const newYear = getYearForX(newX);
      if (onPlayerYearChange) {
        onPlayerYearChange(Math.max(START_YEAR, Math.min(END_YEAR, newYear)));
      }
    };

    // ===== Génération des ticks par-ère =====
    // Chaque ère a sa propre densité (pixelsPerEra / yearSpan).
    // On choisit un intervalle (en années) tel que la distance ENTRE 2 ticks
    // soit toujours >= ~70 px (pour que les labels ne se chevauchent jamais).
    const buildEraTicks = (era: typeof PERIODS[0]) => {
      const eraSpan      = era.yearMax - era.yearMin || 1;
      const eraPxPerYear = pixelsPerEra / eraSpan;

      // Cible : ~70-100 px entre 2 ticks (label 4-5 chars + marge)
      // interval (en années) = ~80 / eraPxPerYear, arrondi à une "belle" valeur
      // Plus petit intervalle « rond » laissant au moins MIN_TICK_SPACING px entre
      // deux graduations (les libellés « 2500 av. J.-C. » ne se chevauchent pas).
      const interval = TICK_INTERVALS.find((i) => i * eraPxPerYear >= MIN_TICK_SPACING) ?? 1000;

      const ticks: number[] = [];
      const start = Math.ceil(era.yearMin / interval) * interval;
      // On exclut le tout dernier tick s'il est trop proche du bord droit de l'ère
      // (sinon il chevauche le 1er tick de l'ère suivante).
      const endLimit = era.yearMax - Math.max(0, interval * 0.25);
      for (let y = start; y <= endLimit; y += interval) ticks.push(y);
      return ticks;
    };

    const playerMarkerX = playerYear !== null ? getXForYear(playerYear) : null;
    const trueMarkerX   = trueYear   !== null ? getXForYear(trueYear)   : null;
    const hasTrait = showResult && playerMarkerX !== null && trueMarkerX !== null;
    let traitLeft = 0, traitWidth = 0;
    if (hasTrait) {
      traitLeft  = Math.min(playerMarkerX!, trueMarkerX!);
      traitWidth = Math.abs(playerMarkerX! - trueMarkerX!);
    }

    return (
      <PinchGestureHandler
        ref={pinchRef}
        simultaneousHandlers={scrollRef}
        onGestureEvent={onPinchEvent}
        onHandlerStateChange={onPinchStateChange}
      >
        <View style={styles.container}>
          <View style={styles.titleRow}>
            <Text style={styles.titleSection}>{t('game.timelineTitle').toUpperCase()}</Text>
            <Text style={styles.zoomHint} numberOfLines={1}>{t('game.pinchHint')}</Text>
            <TouchableOpacity
              style={[styles.zoomBtn, scale <= MIN_SCALE && styles.zoomBtnDisabled]}
              onPress={() => zoomBy(0.5)}
              disabled={scale <= MIN_SCALE}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('game.zoomOut')}
            >
              <Text style={styles.zoomBtnTxt}>−</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.zoomBtn, scale >= MAX_SCALE && styles.zoomBtnDisabled]}
              onPress={() => zoomBy(2)}
              disabled={scale >= MAX_SCALE}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('game.zoomIn')}
            >
              <Text style={styles.zoomBtnTxt}>+</Text>
            </TouchableOpacity>
          </View>
          <View
            ref={containerRef}
            style={styles.timelineBox}
            onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
          >
            <ScrollView
              ref={scrollRef}
              simultaneousHandlers={pinchRef}
              horizontal
              scrollEnabled={!isDraggingPin}
              showsHorizontalScrollIndicator={false}
              onScroll={handleScroll}
              onContentSizeChange={onContentSizeChange}
              scrollEventThrottle={16}
            >
              <View style={[styles.timeline, { width: CONTENT_WIDTH }]}>

                {/* ===== Bandeaux d'ères (DANS le scroll, alignés sur la frise) ===== */}
                <View style={styles.eraStrip}>
                  {PERIODS.map((p, i) => (
                    <View
                      key={p.key}
                      style={{
                        position: 'absolute',
                        left: i * pixelsPerEra,
                        top: 0,
                        width: pixelsPerEra,
                        height: ERA_BAND_HEIGHT,
                        backgroundColor: p.color,
                        borderRightWidth: i < NUM_ERAS - 1 ? 1 : 0,
                        borderColor: 'rgba(0,0,0,0.18)',
                        justifyContent: 'center',
                        overflow: 'hidden',
                      }}
                    >
                      {/* Libellé « collant » : reste visible même quand l'ère est très zoomée. */}
                      <Text
                        style={[styles.eraBandLabel, {
                          marginLeft: pixelsPerEra <= containerWidth
                            ? 0
                            : Math.max(6, Math.min(scrollX - i * pixelsPerEra + 6, pixelsPerEra - 140)),
                          textAlign: pixelsPerEra <= containerWidth ? 'center' : 'left',
                        }]}
                        numberOfLines={1}
                      >
                        {eraLabel(p)}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* Ligne horizontale principale */}
                <View style={[styles.line, { width: NUM_ERAS * pixelsPerEra }]} />

                {/* ===== Ticks par-ère (label CENTRÉ sur le tick) ===== */}
                {PERIODS.flatMap((era, eraIdx) => {
                  // Ne dessine que les ères visibles (± un écran) : zoom fluide même à ×30.
                  const eraLeft = eraIdx * pixelsPerEra;
                  const margin = Math.max(containerWidth, 300);
                  if (eraLeft + pixelsPerEra < scrollX - margin || eraLeft > scrollX + containerWidth + margin) return [];
                  return buildEraTicks(era).map((year) => {
                    const posX = getXForYear(year);
                    if (posX < scrollX - margin || posX > scrollX + containerWidth + margin) return null;
                    return (
                      <View
                        key={`${era.key}-${year}`}
                        style={[
                          styles.tick,
                          { left: posX - TICK_LABEL_BOX_WIDTH / 2, width: TICK_LABEL_BOX_WIDTH },
                        ]}
                      >
                        <View style={styles.tickLine} />
                        <Text style={styles.tickLabel} numberOfLines={1}>
                          {formatYear(year)}
                        </Text>
                      </View>
                    );
                  });
                })}

                {/* ===== Marqueur joueur (orange) ===== */}
                {playerMarkerX !== null && (
                  <PanGestureHandler
                    enabled={allowDragMarker}
                    onGestureEvent={onMarkerGestureEvent}
                    onHandlerStateChange={onMarkerStateChange}
                    activeOffsetX={[-5, 5]}
                  >
                    <Animated.View style={[styles.playerMarkerContainer, { left: playerMarkerX - 20 }]}>
                      {!showResult && (
                        <View style={styles.tooltip}>
                          <Text style={styles.tooltipText} numberOfLines={1}>~ {formatYear(Math.round(playerYear!))}</Text>
                        </View>
                      )}
                      <View style={styles.playerMarkerLine} />
                    </Animated.View>
                  </PanGestureHandler>
                )}

                {/* Trait reliant marqueur joueur ↔ vraie année (en mode résultat) */}
                {hasTrait && (
                  <View style={[styles.linkLine, { left: traitLeft, width: traitWidth, backgroundColor: linkColor }]} />
                )}

                {/* ===== Marqueur "vraie année" (vert) ===== */}
                {showResult && trueMarkerX !== null && (
                  <View style={[styles.trueMarker, { left: trueMarkerX - 20 }]}>
                    <View style={styles.trueMarkerLine} />
                    <Text style={styles.trueMarkerLabel}>✓</Text>
                  </View>
                )}
              </View>
            </ScrollView>
          </View>
        </View>
      </PinchGestureHandler>
    );
  }
);

const styles = StyleSheet.create({
  container:    { paddingHorizontal: 20, marginTop: 10 },
  titleRow:     { flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 8 },
  titleSection: { color: '#4A6B8C', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  zoomHint:     { flex: 1, color: '#7A8CA3', fontSize: 10, textAlign: 'right' },
  zoomBtn:      { width: 30, height: 26, borderRadius: 6, backgroundColor: '#131F33', alignItems: 'center', justifyContent: 'center' },
  zoomBtnDisabled: { opacity: 0.35 },
  zoomBtnTxt:   { color: '#fff', fontSize: 16, fontWeight: '800', lineHeight: 18 },
  timelineBox:  { height: TIMELINE_HEIGHT, backgroundColor: '#131F33', borderRadius: 8, overflow: 'hidden' },
  timeline:     { height: '100%', position: 'relative', paddingTop: ERA_BAND_HEIGHT + 4 },

  eraStrip:     { position: 'absolute', top: 0, left: 0, right: 0, height: ERA_BAND_HEIGHT },
  eraBandLabel: { fontSize: 10, color: 'rgba(255,255,255,0.95)', fontWeight: '700', textAlign: 'center', paddingHorizontal: 2 },

  line: {
    position: 'absolute',
    top: ERA_BAND_HEIGHT + 38,
    left: 0,
    height: 2,
    backgroundColor: '#2C4463',
  },

  // Conteneur de tick : largeur fixe, centré sur la position de l'année
  tick: {
    position: 'absolute',
    top: ERA_BAND_HEIGHT + 28,
    alignItems: 'center',
  },
  tickLine:  { width: 2, height: 14, backgroundColor: '#2C4463', marginBottom: 4 },
  tickLabel: { fontSize: 10, color: '#4A6B8C', fontWeight: '500', textAlign: 'center' },

  // Pin du joueur — hauteur strictement contenue dans le cadre
  playerMarkerContainer: {
    position: 'absolute',
    top: ERA_BAND_HEIGHT + 8,
    width: 40,
    height: PIN_HEIGHT,
    alignItems: 'center',
    zIndex: 10,
  },
  playerMarkerLine: { width: 3, height: PIN_HEIGHT - 22, backgroundColor: '#F2994A', marginTop: 22 },
  tooltip: {
    backgroundColor: '#F2994A',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    position: 'absolute',
    top: 0,
    minWidth: 70,
    alignItems: 'center',
  },
  tooltipText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },

  // Marqueur "vraie année"
  trueMarker: {
    position: 'absolute',
    top: ERA_BAND_HEIGHT + 12,
    height: PIN_HEIGHT - 4,
    width: 40,
    alignItems: 'center',
    zIndex: 10,
  },
  trueMarkerLine:  { width: 3, height: PIN_HEIGHT - 28, backgroundColor: '#4CAF50', marginTop: 16 },
  trueMarkerLabel: { fontSize: 14, fontWeight: 'bold', color: '#4CAF50', marginTop: 2 },

  linkLine: { position: 'absolute', top: ERA_BAND_HEIGHT + 38, height: 3, zIndex: 9 },
});

export default Timeline;
