import React from 'react';
import {
  Modal, View, Text, ScrollView, TouchableOpacity, StyleSheet, Linking, Platform,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getCategoryLabel, getCategoryColor, formatYear } from '../constants/game';
import { formatYearSpan } from '../utils/scoring';
import { useT } from '../i18n/LanguageContext';

/**
 * Modal de détail d'un événement (L16) — Défilement fluide et fermeture par clic extérieur
 */

interface EventLike {
  title: string;
  desc: string;
  year: number;
  category: string;
  source?: string;
  _source?: 'local' | 'wiki';
}

interface Props {
  visible: boolean;
  event: EventLike | null;
  ecart: number;
  onClose: () => void;
}

function isTitleSameAsDesc(title: string, desc: string): boolean {
  const normalize = (s: string) =>
    s.trim().toLowerCase().replace(/[.,;:\s…]+$/, '').replace(/\s+/g, ' ');
  const t = normalize(title);
  const d = normalize(desc);
  if (!t || !d) return false;
  return d === t || d.startsWith(t);
}

export default function EventDetailModal({ visible, event, ecart, onClose }: Props) {
  const { colors } = useTheme();
  const t = useT();
  if (!event) return null;

  const catLabel = getCategoryLabel(event.category);
  const catColor = getCategoryColor(event.category);

  const ecartLabel = ecart === 0
    ? t('eventDetail.exact')
    : t('eventDetail.gap', { value: formatYearSpan(ecart) });

  const showDesc = !isTitleSameAsDesc(event.title, event.desc);

  const handleOpenSource = async () => {
    if (!event.source) return;
    // Uniquement des pages web : jamais d'autre type de lien (intent:, file:…)
    // venu d'une source externe comme Wikipédia.
    if (!/^https?:\/\//i.test(event.source)) return;
    try {
      const supported = await Linking.canOpenURL(event.source);
      if (supported) await Linking.openURL(event.source);
    } catch {
      // silent fail
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="overFullScreen"
      transparent={true}
      onRequestClose={onClose}
      statusBarTranslucent={Platform.OS === 'android'}
    >
      <View style={styles.backdrop}>
        {/* Zone de clic extérieure invisible pour fermer instantanément le modal */}
        <TouchableOpacity 
          style={StyleSheet.absoluteFillObject} 
          onPress={onClose} 
          activeOpacity={1} 
        />

        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.handleBar} />

          <ScrollView
            style={styles.scrollContainer}
            contentContainerStyle={styles.scrollContent}
            nestedScrollEnabled={true}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={true}
          >
            <View style={[styles.categoryPill, { backgroundColor: catColor + '22', borderColor: catColor }]}>
              <Text style={[styles.categoryText, { color: catColor }]}>{catLabel.toUpperCase()}</Text>
            </View>

            <Text style={[styles.year, { color: colors.text }]}>{formatYear(event.year)}</Text>
            <Text style={[styles.title, { color: colors.text }]}>{event.title}</Text>
            <Text style={[styles.ecart, { color: colors.textDim }]}>{ecartLabel}</Text>

            {showDesc && (
              <>
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
                <Text style={[styles.descLabel, { color: colors.textDim }]}>{t('eventDetail.inDetail').toUpperCase()}</Text>
                <Text style={[styles.desc, { color: colors.text }]}>{event.desc}</Text>
              </>
            )}

            {event.source ? (
              <TouchableOpacity
                style={[styles.sourceBtn, { borderColor: colors.border, backgroundColor: colors.background }]}
                onPress={handleOpenSource}
                activeOpacity={0.7}
              >
                <Text style={[styles.sourceBtnTxt, { color: colors.primary }]}>
                  {event._source === 'wiki' ? t('eventDetail.readWikipedia') : t('eventDetail.learnMore')}
                </Text>
                <Text style={[styles.sourceBtnSub, { color: colors.textDim }]} numberOfLines={1}>
                  {event.source.replace(/^https?:\/\//, '')}
                </Text>
              </TouchableOpacity>
            ) : null}
            {/* Attribution exigée par la licence des textes Wikipédia. */}
            {event._source === 'wiki' && (
              <Text style={[styles.license, { color: colors.textDim }]}>{t('eventDetail.wikiLicense')}</Text>
            )}
          </ScrollView>

          <TouchableOpacity
            style={[styles.closeBtn, { backgroundColor: colors.primary }]}
            onPress={onClose}
            activeOpacity={0.85}
          >
            <Text style={styles.closeBtnTxt}>{t('common.close')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 8,
    paddingBottom: 18,
    maxHeight: '82%',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  handleBar: {
    width: 44, height: 4, borderRadius: 2,
    backgroundColor: 'rgba(128,128,128,0.4)',
    alignSelf: 'center', marginVertical: 8,
  },
  scrollContainer: { width: '100%' },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 4,
    paddingBottom: 20,
  },
  categoryPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 12,
  },
  categoryText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  year: { fontSize: 30, fontWeight: '800', marginBottom: 6 },
  title: { fontSize: 19, fontWeight: '700', marginBottom: 6, lineHeight: 24 },
  ecart: { fontSize: 13, fontWeight: '500', marginBottom: 16 },
  divider: { height: 1, marginBottom: 16 },
  descLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginBottom: 8 },
  desc: { fontSize: 14, lineHeight: 21, marginBottom: 18 },
  sourceBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  sourceBtnTxt: { fontSize: 14, fontWeight: '700' },
  sourceBtnSub: { fontSize: 11, marginTop: 2 },
  license: { fontSize: 11, marginTop: 8, textAlign: 'center' },
  closeBtn: {
    marginHorizontal: 22,
    marginTop: 6,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  closeBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
});