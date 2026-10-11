import React, { useState } from 'react';
import { View, LayoutChangeEvent } from 'react-native';
import Svg, { Path, Circle, Line, Text as SvgText } from 'react-native-svg';

/**
 * Courbe des scores des dernières parties (une valeur par partie).
 *
 * Dessinée à la main avec react-native-svg pour coller à l'identité de l'app :
 * trait plein, aire teintée, graduations « rondes » (0, 50, 100…) et points
 * répartis sur toute la largeur, quelle que soit la taille de l'écran.
 */

interface Props {
  values: number[];
  color: string;
  gridColor: string;
  labelColor: string;
  height?: number;
  locale?: string;
}

const PAD = { left: 40, right: 12, top: 12, bottom: 24 };

/** Plafond « rond » de l'axe (1, 2, 2,5 ou 5 × 10ⁿ) au-dessus de `max`. */
function niceMax(max: number): number {
  if (max <= 0) return 10;
  const pow = Math.pow(10, Math.floor(Math.log10(max)));
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (m * pow >= max) return m * pow;
  }
  return 10 * pow;
}

export default function ScoreLineChart({
  values, color, gridColor, labelColor, height = 180, locale,
}: Props) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));

  const n = values.length;
  const top = niceMax(Math.max(...values, 0));
  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const y = (v: number) => PAD.top + plotH - (Math.max(0, v) / top) * plotH;

  const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = n > 0
    ? `${line} L${x(n - 1).toFixed(1)},${(PAD.top + plotH).toFixed(1)} L${x(0).toFixed(1)},${(PAD.top + plotH).toFixed(1)} Z`
    : '';

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  // Étiquettes de l'axe horizontal : première, dernière et une au milieu si la place le permet.
  const xLabels = n <= 1 ? [0] : n < 5 ? values.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1];
  const fmt = (v: number) => Math.round(v).toLocaleString(locale);

  return (
    <View onLayout={onLayout} style={{ width: '100%', height }}>
      {width > 0 && (
        <Svg width={width} height={height}>
          {ticks.map((v) => (
            <React.Fragment key={v}>
              <Line
                x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)}
                stroke={gridColor} strokeWidth={1} strokeDasharray={v === 0 ? undefined : '4,4'}
              />
              <SvgText x={PAD.left - 8} y={y(v) + 4} fontSize={10} fill={labelColor} textAnchor="end">
                {fmt(v)}
              </SvgText>
            </React.Fragment>
          ))}
          {n > 1 && <Path d={area} fill={color} fillOpacity={0.12} />}
          {n > 1 && <Path d={line} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />}
          {values.map((v, i) => (
            <Circle
              key={i}
              cx={x(i)} cy={y(v)}
              r={i === n - 1 ? 5 : n > 15 ? 2.5 : 3.5}
              fill={i === n - 1 ? color : '#fff'}
              stroke={color} strokeWidth={2}
            />
          ))}
          {xLabels.map((i) => (
            <SvgText key={i} x={x(i)} y={height - 6} fontSize={10} fill={labelColor} textAnchor="middle">
              {String(i + 1)}
            </SvgText>
          ))}
        </Svg>
      )}
    </View>
  );
}
