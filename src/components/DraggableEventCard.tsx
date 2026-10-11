import React, { useRef, useEffect, useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, Animated, PanResponder, ScrollView,
  PanResponderGestureState, useWindowDimensions,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getCategoryLabel, getCategoryColor } from '../constants/game';
import { maskYearHints } from '../utils/spoiler';
import { useT } from '../i18n/LanguageContext';

import AppIcon from './AppIcon';
/**
 * Carte d'événement à glisser sur la frise.
 *
 *   - Zone HAUTE (poignée + catégorie + titre) : on l'attrape pour glisser.
 *   - Zone BASSE (description) : défile verticalement, n'est PAS glissable,
 *     pour pouvoir lire un long texte sans déplacer la carte.
 *
 * Les indices de date (année, siècle, décennie…) sont masqués par « ???? »
 * pendant la partie (`maskYearHints`), quelle que soit l'origine de l'événement
 * (base intégrée, Wikipédia, défi du jour, multijoueur).
 *
 * Gestes : le glisser ne peut pas être interrompu par un défilement parent
 * (`onPanResponderTerminationRequest → false`), et la position de lâcher est
 * lue dans l'état du geste (`moveX/moveY`), plus fiable que l'évènement natif.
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
  /** false pour afficher le texte sans masque (jamais pendant une partie). */
  maskDates?: boolean;
}

export default function DraggableEventCard({
  event, onDrop, onDragMove, disabled, showCategory = true, maskDates = true,
}: Props) {
  const { colors } = useTheme();
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const [isDragging, setIsDragging] = useState(false);

  // Taille adaptée à l'écran : plus de place pour lire sur les grands écrans,
  // carte compacte sur les petits pour que tout tienne sans chevauchement.
  const cardMaxHeight = Math.round(Math.max(200, Math.min(380, windowHeight * 0.38)));
  const descMaxHeight = Math.max(70, cardMaxHeight - 130);

  // Refs synchronisées sur les props (le PanResponder est créé une seule fois).
  const disabledRef = useRef<boolean>(!!disabled);
  const onDropRef = useRef(onDrop);
  const onDragMoveRef = useRef(onDragMove);
  useEffect(() => { disabledRef.current = !!disabled; }, [disabled]);
  useEffect(() => { onDropRef.current = onDrop; }, [onDrop]);
  useEffect(() => { onDragMoveRef.current = onDragMove; }, [onDragMove]);

  // Remise en place quand l'événement change.
  useEffect(() => {
    pan.stopAnimation();
    pan.setValue({ x: 0, y: 0 });
    setIsDragging(false);
  }, [event.title, event.year, pan]);

  const springBack = () => {
    Animated.spring(pan, { toValue: { x: 0, y: 0 }, useNativeDriver: false, friction: 7 }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: (_, g) =>
        !disabledRef.current && (Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4),
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => setIsDragging(true),
      onPanResponderMove: (_e, g: PanResponderGestureState) => {
        pan.setValue({ x: g.dx, y: g.dy });
        onDragMoveRef.current(g.moveX, g.moveY);
      },
      onPanResponderRelease: (_e, g: PanResponderGestureState) => {
        // Un simple appui (sans déplacement) ne doit pas compter comme un lâcher.
        if (Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4) onDropRef.current(g.moveX, g.moveY);
        springBack();
        setIsDragging(false);
      },
      onPanResponderTerminate: () => {
        springBack();
        setIsDragging(false);
      },
    }),
  ).current;

  const catLabel = getCategoryLabel(event.category);
  const catColor = getCategoryColor(event.category);

  const title = useMemo(
    () => (maskDates ? maskYearHints(event.title, event.year) : event.title),
    [event.title, event.year, maskDates],
  );
  const desc = useMemo(
    () => (maskDates ? maskYearHints(event.desc ?? '', event.year) : event.desc ?? ''),
    [event.desc, event.year, maskDates],
  );

  return (
    <Animated.View
      style={[
        styles.card,
        {
          maxHeight: cardMaxHeight,
          backgroundColor: colors.surface,
          borderColor: isDragging ? colors.primary : colors.border,
          borderWidth: isDragging ? 2 : 1,
          transform: pan.getTranslateTransform(),
          elevation: isDragging ? 14 : 4,
          shadowOpacity: isDragging ? 0.25 : 0.1,
          zIndex: isDragging ? 50 : 1,
        },
      ]}
    >
      {/* ===== Zone à attraper ===== */}
      <View
        {...panResponder.panHandlers}
        style={styles.dragZone}
        accessibilityRole="adjustable"
        accessibilityHint={t('game.cardDrag')}
      >
        <View style={[styles.handleBar, { backgroundColor: isDragging ? colors.primary : colors.border }]} />
        <View style={styles.hintRow}>
          <AppIcon
            name={isDragging ? 'arrow-up' : 'hand-left-outline'}
            size={12}
            color={isDragging ? colors.primary : colors.textDim}
          />
          <Text style={[styles.dragHint, { color: isDragging ? colors.primary : colors.textDim }]}>
            {isDragging ? t('game.cardRelease') : t('game.cardDrag')}
          </Text>
        </View>

        {showCategory && (
          <View style={[styles.catPill, { backgroundColor: catColor + '22', borderColor: catColor }]}>
            <Text style={[styles.catTxt, { color: catColor }]}>{catLabel.toUpperCase()}</Text>
          </View>
        )}

        <Text style={[styles.title, { color: colors.text }]} numberOfLines={3}>
          {title}
        </Text>
      </View>

      {/* ===== Description (défilable, non glissable) ===== */}
      {desc ? (
        <>
          <View style={[styles.descSep, { backgroundColor: colors.border }]} />
          <ScrollView
            style={[styles.descContainer, { maxHeight: descMaxHeight }]}
            contentContainerStyle={styles.descContent}
            nestedScrollEnabled
            persistentScrollbar
            showsVerticalScrollIndicator
            scrollEnabled={!isDragging}
          >
            <Text style={[styles.desc, { color: colors.textDim }]}>{desc}</Text>
          </ScrollView>
        </>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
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
  handleBar: { width: 44, height: 5, borderRadius: 3, marginBottom: 6 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  dragHint: {
    fontSize: 10, fontWeight: '700', letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  catPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 999, borderWidth: 1,
    marginBottom: 6,
  },
  catTxt: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  title: { alignSelf: 'flex-start', fontSize: 16, fontWeight: '700', lineHeight: 21 },
  descSep: { height: 1, marginHorizontal: 16 },
  descContainer: { paddingHorizontal: 16 },
  descContent: { paddingVertical: 10 },
  desc: { fontSize: 13, lineHeight: 19 },
});
