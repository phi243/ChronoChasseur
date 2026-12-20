import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** Pictogrammes pleins dessinés pour l'app (24 × 24), même trait que les affiches. */
const PATHS = {
  home: 'M12 2 2 10v12h7v-7h6v7h7V10z',
  games: 'M3 5 13 2l3 11-10 3zM9.5 18.5 18 16l-2.2-9L22 8.5 19.5 21z',
  drawers: 'M3 3h18v5.4H3zM3 9.4h18v5.2H3zM3 15.6h18V21H3zM9.5 5h5v1.6h-5zM9.5 11.2h5v1.6h-5zM9.5 17.5h5v1.6h-5z',
  card: 'M2 5h20v14H2zM8 8a2.6 2.6 0 1 0 0 5.2A2.6 2.6 0 0 0 8 8zM4 17.2h8c0-2-1.6-3.2-4-3.2s-4 1.2-4 3.2zM14 8.5v1.8h6V8.5zM14 12v1.8h4V12z',
  pause: 'M6 4h4.5v16H6zM13.5 4H18v16h-4.5z',
  close: 'M5 3 3 5l7 7-7 7 2 2 7-7 7 7 2-2-7-7 7-7-2-2-7 7z',
  right: 'M9 4 6.5 6.5 12 12l-5.500 5.500L9 20l8-8z',
  left: 'M15 4l2.5 2.5L12 12l5.500 5.500L15 20l-8-8z',
  search: 'M10 2a8 8 0 1 0 4.900 14.300l5.400 5.400 1.900-1.900-5.400-5.400A8 8 0 0 0 10 2zm0 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10z',
  stamp: 'M9 2h6a2 2 0 0 1 2 2c0 3-2.500 4-2.500 8H20v5H4v-5h5.500C9.500 8 7 7 7 4a2 2 0 0 1 2-2zM4 19h16v3H4z',
  hint: 'M12 2a7 7 0 0 0-4 12.700V17h8v-2.300A7 7 0 0 0 12 2zM8.500 18.500h7V20h-7zM10 21.500h4V23h-4z',
  star: 'M12 1.500l3.200 6.700 7.300 1-5.300 5.100 1.300 7.300L12 18l-6.500 3.600 1.300-7.300L1.500 9.200l7.300-1z',
  heart: 'M12 21C4 15 2 11.500 2 8a5 5 0 0 1 10-1.500A5 5 0 0 1 22 8c0 3.500-2 7-10 13z',
  check: 'M9.500 19 2.500 12l2.600-2.600 4.400 4.400L19 4.300 21.500 7z',
  info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.600 8.500h3.200V18h-3.200zM12 5.600a1.900 1.900 0 1 1 0 3.800 1.900 1.900 0 0 1 0-3.800z',
  share: 'M18 2a4 4 0 0 0-3.900 5L9 10a4 4 0 1 0 0 4l5.100 3A4 4 0 1 0 15.600 14.500L10 11.600 15.600 9A4 4 0 1 0 18 2z',
  keypad: 'M2 5h20v14H2zM5 8v2h2V8zM9 8v2h2V8zM13 8v2h2V8zM17 8v2h2V8zM5 12v2h2v-2zM9 12v2h6v-2zM17 12v2h2v-2z',
  zoom: 'M10 2a8 8 0 1 0 4.900 14.300l5.400 5.400 1.900-1.900-5.400-5.400A8 8 0 0 0 10 2zm0 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM9 7.200h2V9h1.800v2H11v1.800H9V11H7.200V9H9z',
  stats: 'M3 13h4.500v8H3zM9.750 3h4.500v18h-4.500zM16.500 9H21v12h-4.500z',
  cup: 'M6 2h12v3h4c0 5-2 7-5 8-1 2-2 3-3.500 3.500V19H17v3H7v-3h3.500v-2.500C9 16 8 15 7 13 4 12 2 10 2 5h4z',
  shield: 'M12 1.500 3 5v6.500C3 17 7 21 12 22.500 17 21 21 17 21 11.500V5zM10.600 15.500l-3.600-3.500 1.800-1.800 1.800 1.800L15.200 7.500 17 9.300z',
  gear: 'M10 1.500h4l.7 3 2.600 1.500 3-.9 2 3.500-2.300 2.100v2.600l2.300 2.100-2 3.500-3-.9-2.600 1.500-.7 3h-4l-.7-3L6.700 18l-3 .9-2-3.500L4 13.300v-2.600L1.700 8.600l2-3.500 3 .9L9.300 4.500zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z',
  school: 'M12 3 1 8.500 12 14l8-4v6h2.500V8.700zM5 12.500V17c2 2 4.500 3 7 3s5-1 7-3v-4.500L12 16z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1.400 4v5.400l4 2.400-1.400 2.300-5.400-3.200V6z',
} as const;

export type GlyphName = keyof typeof PATHS;

export default function Glyph({ name, size = 22, color, style }: {
  name: GlyphName; size?: number; color: string; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d={PATHS[name]} fill={color} fillRule="evenodd" />
      </Svg>
    </View>
  );
}
