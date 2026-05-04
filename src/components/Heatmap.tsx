import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { getPeriodAccuracy, PeriodAccuracy, getHeatColor } from '../services/statsService';
import { useTheme } from '../theme/ThemeContext';

export default function Heatmap() {
  const { colors } = useTheme();
  const [periods, setPeriods] = useState<PeriodAccuracy[]>([]);

  useEffect(() => {
    (async () => {
      const data = await getPeriodAccuracy(100); // tranches de 100 ans pour commencer
      setPeriods(data);
    })();
  }, []);

  return (
    <View style={styles.container}>
      <Text style={[styles.title, { color: colors.textDim }]}>HEATMAP DES CONNAISSANCES</Text>
      <View style={styles.bar}>
        {periods.map((p) => (
          <View
            key={p.periodStart}
            style={[
              styles.segment,
              {
                backgroundColor: getHeatColor(p.avgEcart),
                flex: 1,
              },
            ]}
          />
        ))}
      </View>
      <View style={styles.labels}>
        <Text style={[styles.label, { color: colors.textDim }]}>-3000</Text>
        <Text style={[styles.label, { color: colors.textDim }]}>2025</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginTop: 20,
    marginBottom: 10,
  },
  title: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  bar: {
    flexDirection: 'row',
    height: 24,
    borderRadius: 4,
    overflow: 'hidden',
  },
  segment: {
    minWidth: 2,
  },
  labels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  label: {
    fontSize: 9,
  },
});