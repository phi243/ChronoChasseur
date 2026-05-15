import React, { useRef, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, PanResponder, ScrollView,
  GestureResponderEvent, PanResponderGestureState,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { CATEGORIES } from '../constants/game';

/**
 * Carte d'événement glissable sur la frise (Hotfix L6).
 *
 * Corrections vs version L6 initiale :
 * - BUG : après avoir glissé la 1re carte, on ne pouvait plus glisser les
 *   suivantes. Cause = stale closure du PanResponder.
 *   Le PanResponder est créé une seule fois (useRef) avec les valeurs des
 *   props CAPTURÉES À LA 1RE MONTÉE. Quand le card remonte avec gameState
 *   = 'result' puis 'playing', `disabled` était bloqué à TRUE.
 *   Fix : on stocke `disabled`, `onDrop`, `onDragMove` dans des refs
 *   mises à jour à chaque render, et le PanResponder lit la valeur
 *   COURANTE via `*Ref.current`.
 * - Le titre est maintenant numberOfLines={4} (au lieu de 3) pour limiter
 *   les coupures. La hauteur max de la card est aussi un peu plus généreuse.
 *
 * Architecture inchangée :
 * - Zone HAUT (handle + catégorie + titre) = drag.
 * - Zone BAS (description scrollable) = scroll, NON draggable.
 */

interface EventLike {
  title: string;
  desc: string;
  year: number;
  category: string;
}

interface Props {
  event: EventLike;
  onDrop: (absX: number, absY: number) => void;
  onDragMove: (absX: number, absY: number) => void;
  disabled?: boolean;
  showCategory?: boolean;
}

function getCatLabel(key: string): string {
  return CATEGORIES.find(c => c.key === key)?.label ?? key;
}
function getCatColor(key: string): string {
  return CATEGORIES.find(c => c.key === key)?.color ?? '#8A8A8A';
}

export default function DraggableEventCard({
  event, onDrop, onDragMove, disabled, showCategory = true,
}: Props) {
  const { colors, theme } = useTheme();
  const isDark = theme === 'dark';
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const [isDragging, setIsDragging] = useState(false);

  // ===== Refs synchronisées sur les props (FIX stale closure) =====
  const disabledRef = useRef<boolean>(!!disabled);
  const onDropRef = useRef(onDrop);
  const onDragMoveRef = useRef(onDragMove);
  useEffect(() => { disabledRef.current = !!disabled; }, [disabled]);
  useEffect(() => { onDropRef.current = onDrop; }, [onDrop]);
  useEffect(() => { onDragMoveRef.current = onDragMove; }, [onDragMove]);

  // Reset translation quand l'événement change
  useEffect(() => {
    pan.stopAnimation();
    pan.setValue({ x: 0, y: 0 });
    setIsDragging(false);
  }, [event.title, event.year]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: (_, gesture) => {
        if (disabledRef.current) return false;
        // Seuil minimal pour éviter les captures accidentelles
        return Math.abs(gesture.dx) > 5 || Math.abs(gesture.dy) > 5;
      },
      onPanResponderGrant: () => {
        setIsDragging(true);
      },
      onPanResponderMove: (e: GestureResponderEvent, gesture: PanResponderGestureState) => {
        pan.setValue({ x: gesture.dx, y: gesture.dy });
        onDragMoveRef.current(e.nativeEvent.pageX, e.nativeEvent.pageY);
      },
      onPanResponderRelease: (e: GestureResponderEvent) => {
        onDropRef.current(e.nativeEvent.pageX, e.nativeEvent.pageY);
        Animated.spring(pan, {
          toValue: { x: 0, y: 0 },
          useNativeDriver: false,
          friction: 7,
        }).start();
        setIsDragging(false);
      },
      onPanResponderTerminate: () => {
        Animated.spring(pan, {
          toValue: { x: 0, y: 0 },
          useNativeDriver: false,
          friction: 7,
        }).start();
        setIsDragging(false);
      },
    })
  ).current;

  const catLabel = getCatLabel(event.category);
  const catColor = getCatColor(event.category);

  const cardBg = isDark ? '#1A2233' : '#FFFFFF';

  return (
    <Animated.View
      style={[
        styles.card,
        {
          backgroundColor: cardBg,
          borderColor: isDragging ? colors.primary : colors.border,
          borderWidth: isDragging ? 2 : 1,
          transform: pan.getTranslateTransform(),
          elevation: isDragging ? 12 : 4,
          shadowOpacity: isDragging ? 0.25 : 0.1,
        },
      ]}
    >
      {/* ===== Zone DRAG (handle + catégorie + titre) ===== */}
      <View {...panResponder.panHandlers} style={styles.dragZone}>
        <View style={[styles.handleBar, { backgroundColor: colors.border }]} />
        <Text style={[styles.dragHint, { color: colors.textDim }]}>
          {isDragging ? 'Relâchez sur la frise' : 'Glissez vers la frise'}
        </Text>

        {showCategory && (
          <View style={[styles.catPill, { backgroundColor: catColor + '22', borderColor: catColor }]}>
            <Text style={[styles.catTxt, { color: catColor }]}>{catLabel.toUpperCase()}</Text>
          </View>
        )}

        <Text style={[styles.title, { color: colors.text }]} numberOfLines={4}>
          {event.title}
        </Text>
      </View>

      {/* ===== Zone SCROLL (description, NON draggable) ===== */}
      <View style={[styles.descSep, { backgroundColor: colors.border }]} />
      <ScrollView
        style={styles.descContainer}
        contentContainerStyle={styles.descContent}
        nestedScrollEnabled={true}
        showsVerticalScrollIndicator={true}
        scrollEnabled={!isDragging}
      >
        <Text style={[styles.desc, { color: colors.textDim }]}>{event.desc}</Text>
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxHeight: 300,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    overflow: 'hidden',
  },
  dragZone: {
    paddingTop: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
    alignItems: 'center',
  },
  handleBar: {
    width: 40, height: 4, borderRadius: 2,
    marginBottom: 6,
  },
  dragHint: {
    fontSize: 10, fontWeight: '600', letterSpacing: 0.4,
    textTransform: 'uppercase', marginBottom: 8,
  },
  catPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 999, borderWidth: 1,
    marginBottom: 6,
  },
  catTxt: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  title: {
    alignSelf: 'flex-start',
    fontSize: 16, fontWeight: '700', lineHeight: 21,
  },
  descSep: { height: 1, marginHorizontal: 16 },
  descContainer: {
    maxHeight: 120,
    paddingHorizontal: 16,
  },
  descContent: {
    paddingVertical: 10,
  },
  desc: { fontSize: 13, lineHeight: 19 },
});
