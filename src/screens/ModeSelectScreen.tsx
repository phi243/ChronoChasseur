import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, ScrollView } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { CATEGORIES, ERAS } from '../constants/game';
import { useTheme } from '../theme/ThemeContext';

type Props = NativeStackScreenProps<RootStackParamList, 'ModeSelect'>;

export default function ModeSelectScreen({ route, navigation }: Props) {
  const { type } = route.params;
  const { colors } = useTheme();

  const items = type === 'thematique' ? CATEGORIES : ERAS;
  const title = type === 'thematique' ? 'Choisir une catégorie' : 'Choisir une époque';

  const handleSelect = (item: typeof items[0]) => {
    if (type === 'thematique') {
      navigation.replace('Jeu', { mode: 'thematique', category: item.key });
    } else {
      const era = item as typeof ERAS[0];
      navigation.replace('Jeu', { mode: 'siecle', yearMin: era.yearMin, yearMax: era.yearMax });
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <ScrollView contentContainerStyle={styles.list}>
        {items.map((item) => (
          <TouchableOpacity
            key={item.key}
            style={[styles.card, {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderLeftColor: item.color,
              borderLeftWidth: 4,
            }]}
            onPress={() => handleSelect(item)}
            activeOpacity={0.75}
          >
            <Text style={[styles.cardLabel, { color: item.color }]}>{item.label}</Text>
            {type === 'siecle' && (
              <Text style={[styles.cardDetail, { color: colors.textDim }]}>
                {(item as typeof ERAS[0]).yearMin < 0
                  ? `${Math.abs((item as typeof ERAS[0]).yearMin)} av. J.-C.`
                  : (item as typeof ERAS[0]).yearMin}
                {' → '}
                {(item as typeof ERAS[0]).yearMax}
              </Text>
            )}
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  title: { fontSize: 20, fontWeight: '700', padding: 20, paddingBottom: 10 },
  list: { paddingHorizontal: 16, paddingBottom: 20, gap: 10 },
  card: {
    borderRadius: 12, borderWidth: 1, padding: 18,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  cardLabel: { fontSize: 17, fontWeight: '600' },
  cardDetail: { fontSize: 13 },
});