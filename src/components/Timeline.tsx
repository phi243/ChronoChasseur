import React, { forwardRef, useImperativeHandle, useRef, useState, useEffect } from 'react';
import { View, Text, StyleSheet, NativeSyntheticEvent, NativeScrollEvent, Animated } from 'react-native';
import { PinchGestureHandler, State, ScrollView, PanGestureHandler } from 'react-native-gesture-handler';
import { START_YEAR, END_YEAR, BASE_PIXELS_PER_YEAR, EXTRA_PADDING, ERAS } from '../constants/game';

const PERIODS = ERAS;
const TOTAL_YEARS = END_YEAR - START_YEAR;

export interface TimelineHandle {
  getLayout: () => Promise<{ x: number; y: number; width: number; height: number; contentWidth: number; scrollX: number; }>;
  scrollToYear: (year: number) => void;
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
    
    const scrollRef = useRef<ScrollView>(null);
    const pinchRef = useRef(null);
    const containerRef = useRef<View>(null);
    
    const [scrollX, setScrollX] = useState(0);
    const scrollXRef = useRef(0);
    const [containerWidth, setContainerWidth] = useState(0);
    const [isDraggingPin, setIsDraggingPin] = useState(false);

    const [scale, setScale] = useState(1);
    const baseScale = useRef(1);
    const baseScrollX = useRef(0);
    const pinchFocalX = useRef(0);
    const pinchActive = useRef(false);

    const currentPixelsPerYear = BASE_PIXELS_PER_YEAR * scale;
    const CONTENT_WIDTH = TOTAL_YEARS * currentPixelsPerYear + EXTRA_PADDING;

    const onPinchStateChange = (event: any) => {
      if (event.nativeEvent.state === State.ACTIVE) {
        pinchActive.current = true;
        baseScale.current = scale;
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
      const currentPx = BASE_PIXELS_PER_YEAR * newScale;
      const maxScroll = Math.max(0, TOTAL_YEARS * currentPx + EXTRA_PADDING - containerWidth);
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
        const x = (year - START_YEAR) * currentPixelsPerYear;
        const targetX = x - containerWidth / 2;
        scrollRef.current?.scrollTo({
          x: Math.max(0, Math.min(targetX, CONTENT_WIDTH - containerWidth)),
          animated: true,
        });
      },
    }), [CONTENT_WIDTH, currentPixelsPerYear, containerWidth]);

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
      const currentPx = BASE_PIXELS_PER_YEAR * scale;
      const deltaYears = event.nativeEvent.translationX / currentPx;
      const newYear = Math.round(markerBaseYear.current + deltaYears);
      if (onPlayerYearChange) {
        onPlayerYearChange(Math.max(START_YEAR, Math.min(END_YEAR, newYear)));
      }
    };

    const ticks: number[] = [];
    let interval = scale > 15 ? 10 : scale > 8 ? 50 : scale > 3 ? 100 : 500;
    for (let y = Math.ceil(START_YEAR / interval) * interval; y <= END_YEAR; y += interval) ticks.push(y);
    if (!ticks.includes(END_YEAR)) ticks.push(END_YEAR);

    const playerMarkerX = playerYear !== null ? (playerYear - START_YEAR) * currentPixelsPerYear : null;
    const trueMarkerX = trueYear !== null ? (trueYear - START_YEAR) * currentPixelsPerYear : null;
    const hasTrait = showResult && playerMarkerX !== null && trueMarkerX !== null;
    let traitLeft = 0, traitWidth = 0;
    if (hasTrait) {
      traitLeft = Math.min(playerMarkerX!, trueMarkerX!);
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
          <Text style={styles.titleSection}>FRISE CHRONOLOGIQUE</Text>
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
                <View style={styles.periodsContainer}>
                  {PERIODS.map((p) => {
                    const left = (p.yearMin - START_YEAR) * currentPixelsPerYear;
                    const w = (p.yearMax - p.yearMin) * currentPixelsPerYear;
                    return (
                      <View key={p.key} style={[styles.period, { left, width: Math.max(w, 25), backgroundColor: p.color }]}>
                        <Text style={styles.periodLabel} numberOfLines={1}>{p.label}</Text>
                      </View>
                    );
                  })}
                </View>

                <View style={[styles.line, { width: TOTAL_YEARS * currentPixelsPerYear }]} />

                {ticks.map((year, index) => {
                  const posX = (year - START_YEAR) * currentPixelsPerYear;
                  const prevTickYear = index > 0 ? ticks[index - 1] : null;
                  const distancePx = prevTickYear !== null ? (year - prevTickYear) * currentPixelsPerYear : 100;
                  const showLabel = distancePx > 40 || year !== END_YEAR;
                  return (
                    <View key={year} style={[styles.tick, { left: posX }]}>
                      <View style={styles.tickLine} />
                      {showLabel && <Text style={styles.tickLabel}>{year}</Text>}
                    </View>
                  );
                })}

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

                {hasTrait && (
                  <View style={[styles.linkLine, { left: traitLeft, width: traitWidth, backgroundColor: linkColor }]} />
                )}

                {showResult && trueMarkerX !== null && (
                  <View style={[styles.trueMarker, { left: trueMarkerX }]}>
                    <View style={styles.trueMarkerLine} />
                    <Text style={styles.trueMarkerLabel}>Vrai</Text>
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
  container: { paddingHorizontal: 20, marginTop: 10 },
  titleSection: { color: '#4A6B8C', fontSize: 12, fontWeight: '700', marginBottom: 8, letterSpacing: 1 },
  timelineBox: { height: 120, backgroundColor: '#131F33', borderRadius: 8, overflow: 'hidden' },
  timeline: { height: '100%', position: 'relative' },
  periodsContainer: { position: 'absolute', top: 0, left: 0, right: 0, height: 24, flexDirection: 'row' },
  period: { position: 'absolute', height: '100%', justifyContent: 'center', alignItems: 'center', overflow: 'visible' },
  periodLabel: { fontSize: 8, color: 'rgba(255,255,255,0.7)', fontWeight: '600', width: 50, textAlign: 'center' },
  line: { position: 'absolute', top: 60, left: 0, height: 2, backgroundColor: '#2C4463' },
  tick: { position: 'absolute', top: 52, alignItems: 'center' },
  tickLine: { width: 2, height: 16, backgroundColor: '#2C4463', marginBottom: 4 },
  tickLabel: { fontSize: 10, color: '#4A6B8C', fontWeight: '500' },
  playerMarkerContainer: { position: 'absolute', top: 20, bottom: 0, width: 40, alignItems: 'center', zIndex: 10 },
  playerMarkerLine: { width: 3, height: 100, backgroundColor: '#F2994A' },
  tooltip: { backgroundColor: '#F2994A', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, position: 'absolute', top: -20, width: 65, alignItems: 'center' },
  tooltipText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },
  trueMarker: { position: 'absolute', top: 30, bottom: 0, width: 2, alignItems: 'center', zIndex: 10 },
  trueMarkerLine: { width: 3, height: 90, backgroundColor: '#4CAF50' },
  trueMarkerLabel: { fontSize: 11, fontWeight: 'bold', color: '#4CAF50', marginTop: 2 },
  linkLine: { position: 'absolute', top: 60, height: 3, zIndex: 9 },
});

export default Timeline;