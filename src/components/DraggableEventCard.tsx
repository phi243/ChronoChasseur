import React, { useRef, useEffect, useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, Animated, PanResponder, ScrollView, Modal, TouchableOpacity,
  PanResponderGestureState, useWindowDimensions,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getCategoryLabel, getCategoryColor } from '../constants/game';
import { maskYearHints } from '../utils/spoiler';
import { bodyWithoutTitle } from '../utils/headline';
import { useT } from '../i18n/LanguageContext';
import AppIcon from './AppIcon';

/**
 * Carte d'événement à glisser sur la frise.
 *
 * TOUTE la carte s'attrape (plus de conflit entre « faire défiler le texte »
 * et « glisser la carte ») : la description est résumée en quelques lignes et
 * « Lire la suite » ouvre le texte complet dans une fenêtre aux couleurs de l'app.
 *
 * Les indices de date (année, siècle, décennie…) sont masqués par « ???? »
 * pendant la partie (`maskYearHints`), quelle que soit l'origine de l'événement
 * (base intégrée, Wikipédia, défi du jour, multijoueur).
 *
 * Gestes : un simple appui n'attrape pas la carte (le lien « Lire la suite »
 * reste cliquable) ; dès que le doigt bouge, la carte suit et le geste ne peut
 * plus être interrompu par un défilement parent.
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
  /** Consigne « glisse la carte » sur la carte (inutile si elle est déjà affichée à côté). */
  showHint?: boolean;
  /** Carte rappelée pendant le réglage de l'année : fixe, texte plus court. */
  resting?: boolean;
}

/** Au-delà de ce seuil (px), un mouvement devient un glisser. */
const DRAG_SLOP = 6;
/** Interligne de la description (style `desc`). */
const DESC_LINE_HEIGHT = 19;

export default function DraggableEventCard({
  event, onDrop, onDragMove, disabled, showCategory = true, maskDates = true,
  showHint = true, resting = false,
}: Props) {
  const { colors, accent } = useTheme();
  const t = useT();
  const { height: rawHeight, fontScale } = useWindowDimensions();
  // Hauteur « utile » : un grand texte système compte comme un écran plus petit.
  const windowHeight = rawHeight / Math.max(1, fontScale);
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const [isDragging, setIsDragging] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  /** Hauteur réelle du texte entier, mesurée hors champ (fiable avec un grand texte système). */
  const [fullHeight, setFullHeight] = useState(0);

  // Nombre de lignes de description selon la hauteur d'écran (petit téléphone → moins).
  const descLines = resting ? 2 : windowHeight < 700 ? 2 : windowHeight < 800 ? 3 : 5;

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
    setReaderOpen(false);
  }, [event.title, event.year, pan]);

  const springBack = () => {
    Animated.spring(pan, { toValue: { x: 0, y: 0 }, useNativeDriver: false, friction: 7 }).start();
  };

  const wantsDrag = (g: PanResponderGestureState) =>
    !disabledRef.current && (Math.abs(g.dx) > DRAG_SLOP || Math.abs(g.dy) > DRAG_SLOP);

  const panResponder = useRef(
    PanResponder.create({
      // Pas au simple appui : les boutons de la carte restent cliquables.
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) => wantsDrag(g),
      // « Capture » : reprend la main même si le doigt a commencé sur un bouton.
      onMoveShouldSetPanResponderCapture: (_, g) => wantsDrag(g),
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => setIsDragging(true),
      onPanResponderMove: (_e, g: PanResponderGestureState) => {
        pan.setValue({ x: g.dx, y: g.dy });
        onDragMoveRef.current(g.moveX, g.moveY);
      },
      onPanResponderRelease: (_e, g: PanResponderGestureState) => {
        onDropRef.current(g.moveX, g.moveY);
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
  const baseCatColor = getCategoryColor(event.category);
  const catColor = accent(baseCatColor);

  const title = useMemo(
    () => (maskDates ? maskYearHints(event.title, event.year) : event.title),
    [event.title, event.year, maskDates],
  );
  const desc = useMemo(
    () => {
      const body = bodyWithoutTitle(event.title, event.desc ?? '');
      return maskDates ? maskYearHints(body, event.year) : body;
    },
    [event.title, event.desc, event.year, maskDates],
  );

  // Sur la carte : pas de ligne vide entre les paragraphes ; carte au repos, la première phrase suffit.
  const cardText = resting ? desc.split('\n\n')[0] : desc.replace(/\n{2,}/g, '\n');
  const truncated = fullHeight > descLines * DESC_LINE_HEIGHT * Math.max(1, fontScale) + 2
    || cardText.length < desc.length - 4;

  return (
    <>
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.card,
          {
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
        {!resting && <View style={[styles.handleBar, { backgroundColor: isDragging ? colors.primaryFill : colors.border }]} />}
        {!resting && (showHint || isDragging) && <View style={styles.hintRow}>
          <AppIcon
            name={isDragging ? 'arrow-up' : 'hand-left-outline'}
            size={12}
            color={isDragging ? colors.primary : colors.textDim}
          />
          <Text style={[styles.dragHint, { color: isDragging ? colors.primary : colors.textDim }]}>
            {isDragging ? t('game.cardRelease') : t('game.cardDrag')}
          </Text>
        </View>}

        {showCategory && (
          <View style={[styles.catPill, { backgroundColor: catColor + '22', borderColor: catColor }]}>
            <Text style={[styles.catTxt, { color: catColor }]}>{catLabel.toUpperCase()}</Text>
          </View>
        )}

        <Text style={[styles.title, { color: colors.text }]} numberOfLines={resting ? 2 : 3}>
          {title}
        </Text>

        {desc ? (
          <>
            <View style={[styles.descSep, { backgroundColor: colors.border }]} />
            <Text
              style={[styles.desc, { color: colors.textDim }]}
              numberOfLines={descLines}
            >
              {cardText}
            </Text>
            {/* Texte entier, invisible, pour savoir s'il a été coupé (onTextLayout ne compte que
                les lignes visibles). Limité : au-delà de quelques lignes, la réponse est connue. */}
            <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text style={styles.desc} onLayout={(e) => setFullHeight(e.nativeEvent.layout.height)}>{cardText.slice(0, 600)}</Text>
            </View>
            {truncated && (
              <TouchableOpacity
                onPress={() => setReaderOpen(true)}
                style={styles.readMore}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={[styles.readMoreTxt, { color: colors.primary }]}>{t('game.readMore')}</Text>
                <AppIcon name="chevron-forward" size={14} color={colors.primary} />
              </TouchableOpacity>
            )}
          </>
        ) : null}
      </Animated.View>

      {/* Texte complet (toujours masqué pendant la partie). */}
      <Modal visible={readerOpen} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setReaderOpen(false)}>
        <View style={styles.backdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setReaderOpen(false)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <View style={[styles.reader, { backgroundColor: colors.surface, borderColor: colors.border, maxHeight: rawHeight * 0.8 }]}>
            <View style={[styles.readerStrip, { backgroundColor: catColor }]} />
            <View style={styles.readerBody}>
              {showCategory && (
                <View style={[styles.catPill, { backgroundColor: catColor + '22', borderColor: catColor }]}>
                  <Text style={[styles.catTxt, { color: catColor }]}>{catLabel.toUpperCase()}</Text>
                </View>
              )}
              <Text style={[styles.readerTitle, { color: colors.text }]}>{title}</Text>
              <ScrollView style={styles.readerScroll} showsVerticalScrollIndicator persistentScrollbar>
                <Text style={[styles.readerText, { color: colors.text }]}>{desc}</Text>
              </ScrollView>
              <TouchableOpacity
                style={[styles.readerBtn, { backgroundColor: colors.primaryFill }]}
                onPress={() => setReaderOpen(false)}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                <Text style={styles.readerBtnTxt}>{t('game.backToCard')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderRadius: 16,
    paddingTop: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
  },
  handleBar: { width: 44, height: 5, borderRadius: 3, marginBottom: 6, alignSelf: 'center' },
  hintRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 8 },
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
  title: { fontSize: 16, fontWeight: '700', lineHeight: 21 },
  descSep: { height: 1, marginTop: 10, marginBottom: 8 },
  desc: { fontSize: 13, lineHeight: DESC_LINE_HEIGHT },
  measure: { position: 'absolute', left: 16, right: 16, top: 0, opacity: 0 },
  readMore: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, marginTop: 6, paddingVertical: 2 },
  readMoreTxt: { fontSize: 13, fontWeight: '700' },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  reader: { width: '100%', maxWidth: 520, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  readerStrip: { height: 6, width: '100%' },
  readerBody: { padding: 18, flexShrink: 1 },
  readerTitle: { fontSize: 18, fontWeight: '800', marginBottom: 10 },
  readerScroll: { flexGrow: 0, flexShrink: 1 },
  readerText: { fontSize: 15, lineHeight: 22 },
  readerBtn: { marginTop: 14, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  readerBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
