import React, { forwardRef, useImperativeHandle, useRef, useState, useEffect } from 'react';
import { View, Text, StyleSheet, NativeSyntheticEvent, NativeScrollEvent, Animated } from 'react-native';
import { PinchGestureHandler, State, ScrollView, PanGestureHandler } from 'react-native-gesture-handler';
import { START_YEAR, END_YEAR, EXTRA_PADDING, ERAS } from '../constants/game';
import { useT } from '../i18n/LanguageContext';

const PERIODS = ERAS;
const NUM_ERAS = PERIODS.length;

/**
 * Mapping ERAS.key -> clé i18n. Si l'ère n'a pas de clé connue, on retombe
 * sur le label hardcodé (sécurité).
 */
const ERA_KEY_TO_I18N: Record<string, string> = {
  antiquite:   'eras.antiquity',
  moyenage:    'eras.middleAges',
  renaissance: 'eras.renaissance',
  lumieres:    'eras.enlightenment',
  xix:         'eras.nineteenth',
  xx:          'eras.twentieth',
  xxi:         'eras.twentyFirst',
};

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

const TICK_LABEL_BOX_WIDTH = 70;          // largeur du conteneur de label (pour centrage)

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

    const eraLabel = (era: typeof PERIODS[0]): string => {
      const key = ERA_KEY_TO_I18N[era.key];
      if (!key) return era.label;
      const translated = t(key);
      // i18n-js renvoie `[missing "xxx" translation]` si la clé est introuvable.
      // Dans ce cas on retombe sur le label hardcodé.
      if (typeof translated === 'string' && translated.startsWith('[missing')) return era.label;
      return translated;
    };

    const trueLabel = t('end.bestStreak') ? t('common.success') : 'Vrai';
    // ↑ on n'utilise pas vraiment trueLabel ; "Vrai" reste affiché en mini badge.
    // Pour rester compatible avec les écrans existants, on garde le mot "Vrai"
    // (court, multi-langues, sans clé manquante). Si tu veux le traduire on
    // ajoutera `game.realLabel` plus tard.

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

    const onPinchStateChange = (event: any) => {
      if (event.nativeEvent.state === State.ACTIVE) {
        pinchActive.current = true;
        baseScale.current   = scale;
        baseScrollX.current = scrollXRef.current;
        pinchFocalX.current = event.nativeEvent.focalX;
      } else if (event.nativeEvent.state === State.END || event.nativeEvent.state === State.CANCELLED) {
        pinchActive.current = false;
      }
    };

    const onPinchEvent = (event: any) => {
      if (!pinchActive.current) return;
      const newScale = Math.max(1, Math.min(baseScale.current * event.nativeEvent.scale, 30));
      setScale(newScale);
      const ratio = newScale / baseScale.current;
      const focalX = pinchFocalX.current;
      let newScrollX = (baseScrollX.current + focalX) * ratio - focalX;
      const newPxPerEra = BASE_PIXELS_PER_ERA * newScale;
      const maxScroll = Math.max(0, NUM_ERAS * newPxPerEra + EXTRA_PADDING - containerWidth);
      newScrollX = Math.max(0, Math.min(newScrollX, maxScroll));
      scrollRef.current?.scrollTo({ x: newScrollX, animated: false });
    };

    const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollXRef.current = event.nativeEvent.contentOffset.x;
      setScrollX(event.nativeEvent.contentOffset.x);
    };

    useImperativeHandle(ref, () => ({
      getLayout: () =>
        new Promise((resolve) => {
          if (containerRef.current) {
            containerRef.current.measureInWindow((x, y, width, height) =>
              resolve({ x, y, width, height, contentWidth: CONTENT_WIDTH, scrollX: scrollXRef.current })
            );
          }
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
      let interval: number;
      if      (eraPxPerYear >= 80)   interval = 1;
      else if (eraPxPerYear >= 35)   interval = 2;
      else if (eraPxPerYear >= 14)   interval = 5;
      else if (eraPxPerYear >= 7)    interval = 10;
      else if (eraPxPerYear >= 3.5)  interval = 25;
      else if (eraPxPerYear >= 1.4)  interval = 50;
      else if (eraPxPerYear >= 0.7)  interval = 100;
      else if (eraPxPerYear >= 0.35) interval = 200;
      else if (eraPxPerYear >= 0.14) interval = 500;
      else                           interval = 1000;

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
          <Text style={styles.titleSection}>{t('game.timelineTitle').toUpperCase()}</Text>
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
                        alignItems: 'center',
                        overflow: 'hidden',
                      }}
                    >
                      <Text style={styles.eraBandLabel} numberOfLines={1} adjustsFontSizeToFit>
                        {eraLabel(p)}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* Ligne horizontale principale */}
                <View style={[styles.line, { width: NUM_ERAS * pixelsPerEra }]} />

                {/* ===== Ticks par-ère (label CENTRÉ sur le tick) ===== */}
                {PERIODS.flatMap((era) =>
                  buildEraTicks(era).map((year) => {
                    const posX = getXForYear(year);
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
                          {year < 0 ? `${Math.abs(year)} ${t('common.bc')}` : year}
                        </Text>
                      </View>
                    );
                  })
                )}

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
                          <Text style={styles.tooltipText}>~ {Math.round(playerYear!)} ?</Text>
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
  titleSection: { color: '#4A6B8C', fontSize: 12, fontWeight: '700', marginBottom: 8, letterSpacing: 1 },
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
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    position: 'absolute',
    top: 0,
    width: 70,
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
