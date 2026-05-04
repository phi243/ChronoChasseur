import React, { useRef, useEffect } from 'react';
import { Animated, PanResponder, StyleSheet } from 'react-native';
import EventCard, { EventData } from './EventCard';

interface Props {
  event: EventData;
  onDrop: (x: number, y: number) => void;
  onDragMove?: (x: number, y: number) => void;
  disabled?: boolean;
  showCategory?: boolean; // Nouveau
}

export default function DraggableEventCard({ event, onDrop, onDragMove, disabled = false, showCategory = true }: Props) {
  const pan = useRef(new Animated.ValueXY()).current;
  const opacity = useRef(new Animated.Value(1)).current;

  const disabledRef = useRef(disabled);
  const onDropRef = useRef(onDrop);
  const onDragMoveRef = useRef(onDragMove);

  useEffect(() => { disabledRef.current = disabled; }, [disabled]);
  useEffect(() => { onDropRef.current = onDrop; }, [onDrop]);
  useEffect(() => { onDragMoveRef.current = onDragMove; }, [onDragMove]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: () => !disabledRef.current,

      onPanResponderGrant: () => {
        pan.setOffset({
          x: (pan.x as any)._value,
          y: (pan.y as any)._value,
        });
        pan.setValue({ x: 0, y: 0 });
        Animated.timing(opacity, { toValue: 0.6, duration: 100, useNativeDriver: false }).start();
      },

      onPanResponderMove: (_, gestureState) => {
        pan.setValue({ x: gestureState.dx, y: gestureState.dy });
        if (onDragMoveRef.current) {
          onDragMoveRef.current(gestureState.moveX, gestureState.moveY);
        }
      },

      onPanResponderRelease: (_, gestureState) => {
        pan.flattenOffset();
        if (!disabledRef.current) {
          onDropRef.current(gestureState.moveX, gestureState.moveY);
        }
        Animated.spring(pan, {
          toValue: { x: 0, y: 0 },
          friction: 5,
          tension: 40,
          useNativeDriver: false,
        }).start();
        Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: false }).start();
      },

      onPanResponderTerminate: () => {
        pan.flattenOffset();
        Animated.spring(pan, {
          toValue: { x: 0, y: 0 },
          useNativeDriver: false,
        }).start();
        Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: false }).start();
      },
    })
  ).current;

  const animatedStyle = {
    transform: [{ translateX: pan.x }, { translateY: pan.y }],
    opacity: opacity,
  };

  return (
    <Animated.View style={[styles.cardContainer, animatedStyle]} {...panResponder.panHandlers}>
      <EventCard event={event} showCategory={showCategory} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {},
});