import React, { useMemo, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { getAllCountriesSorted } from '../utils/country';

interface CountryPickerModalProps {
  visible: boolean;
  /** Pour griser les pays qui n'ont pas assez d'événements (calculé en amont). */
  countryCounts: Record<string, number>;
  minEventsRequired: number;
  onSelect: (countryKey: string) => void;
  onClose: () => void;
  loading?: boolean;
}

/**
 * Modal de sélection de pays pour le mode « Pays ciblé » (L7 — Pack B).
 *
 * - Liste tous les pays connus (cf. `country.ts`), triés alphabétiquement
 *   dans la langue active.
 * - Recherche live (préfixe).
 * - Affiche le nombre d'événements disponibles pour chaque pays
 *   (extrait via `extractCountry()` côté appelant).
 * - Désactive les pays avec moins de `minEventsRequired` événements.
 */
export default function CountryPickerModal({
  visible,
  countryCounts,
  minEventsRequired,
  onSelect,
  onClose,
  loading = false,
}: CountryPickerModalProps) {
  const { colors } = useTheme();
  const t = useT();
  const [query, setQuery] = useState('');

  const items = useMemo(() => {
    const all = getAllCountriesSorted();
    const q = query.trim().toLowerCase();
    return all
      .map((c) => ({
        ...c,
        count: countryCounts[c.key] ?? 0,
      }))
      .filter((c) => (q.length === 0 ? true : c.label.toLowerCase().includes(q)));
  }, [query, countryCounts]);

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: colors.text }]}>{t('countryPicker.title')}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Text style={[styles.closeBtn, { color: colors.textDim }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <TextInput
            style={[
              styles.search,
              { backgroundColor: colors.background, borderColor: colors.border, color: colors.text },
            ]}
            placeholder={t('common.search')}
            placeholderTextColor={colors.textDim}
            value={query}
            onChangeText={setQuery}
          />

          <Text style={[styles.hint, { color: colors.textDim }]}>
            {t('countryPicker.minEvents', { n: minEventsRequired })}
          </Text>

          {loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.primary} />
              <Text style={[styles.hint, { color: colors.textDim, marginLeft: 8 }]}>{t('common.loading')}</Text>
            </View>
          ) : (
            <FlatList
              data={items}
              keyExtractor={(it) => it.key}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const enabled = item.count >= minEventsRequired;
                return (
                  <TouchableOpacity
                    style={[
                      styles.row,
                      {
                        backgroundColor: enabled ? colors.background : 'transparent',
                        borderColor: colors.border,
                        opacity: enabled ? 1 : 0.4,
                      },
                    ]}
                    disabled={!enabled}
                    onPress={() => onSelect(item.key)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.rowLabel, { color: colors.text }]} numberOfLines={1}>
                      {item.label}
                    </Text>
                    <Text style={[styles.rowCount, { color: colors.textDim }]}>{item.count}</Text>
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <Text style={[styles.empty, { color: colors.textDim }]}>{t('encyclopedia.noResults')}</Text>
              }
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    borderWidth: 1,
    height: '85%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: { fontSize: 18, fontWeight: '800', flex: 1 },
  closeBtn: { fontSize: 22, fontWeight: '600', paddingHorizontal: 6 },
  search: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 8,
  },
  hint: { fontSize: 12, marginBottom: 8 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
  rowLabel: { fontSize: 15, fontWeight: '600', flex: 1, marginRight: 12 },
  rowCount: { fontSize: 13, fontWeight: '500' },
  empty: { textAlign: 'center', marginTop: 24, fontSize: 14 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', padding: 24, justifyContent: 'center' },
});
