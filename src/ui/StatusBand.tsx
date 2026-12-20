import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Bande sous l'heure et la batterie : la page qui défile ne passe pas dessous. */
export default function StatusBand({ color }: { color: string }) {
  const { top } = useSafeAreaInsets();
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: top, backgroundColor: color }} />;
}
