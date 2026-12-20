import React from 'react';
import { Modal, View, ScrollView, StyleSheet, Linking, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { formatYear, getCategoryLabel } from '../constants/game';
import { INK, eraLookAt } from '../constants/eras';
import { formatYearSpan } from '../utils/scoring';
import { useT } from '../i18n/LanguageContext';
import { isTrustedUrl } from '../utils/links';
import { bodyWithoutTitle } from '../utils/headline';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';
import Decor from '../ui/Decor';
import Fiche, { Stamp } from '../ui/Fiche';
import { Button, TextLink } from '../ui/kit';

interface EventLike {
  title: string;
  desc: string;
  year: number;
  category: string;
  source?: string;
  _source?: 'local' | 'wiki';
}

/** Une fiche ouverte : la date dans son époque, le texte entier, la source. */
export default function EventDetailModal({ visible, event, ecart, note, onClose }: {
  visible: boolean;
  event: EventLike | null;
  /** Écart du joueur en années ; null si la fiche n'a jamais été datée. */
  ecart: number | null;
  /** Précision sous le titre (« Jouée 3 fois »). */
  note?: string;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  if (!event) return null;

  const look = eraLookAt(event.year);
  const body = bodyWithoutTitle(event.title, event.desc);
  const hasSource = isTrustedUrl(event.source);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.page, { backgroundColor: colors.desk }]} accessibilityViewIsModal>
        <View style={{ backgroundColor: look.sky, paddingTop: insets.top + 4 }}>
          <View style={styles.top}>
            <Text style={styles.year} adjustsFontSizeToFit numberOfLines={1} maxFontSizeMultiplier={1.1}>{formatYear(event.year)}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <Glyph name="close" size={24} color={INK} />
            </TouchableOpacity>
          </View>
          <Decor era={look.key} height={132} style={{ height: 132 }} />
        </View>
        <ScrollView style={styles.flex} contentContainerStyle={styles.scroll}>
          <Fiche tab={getCategoryLabel(event.category)} style={styles.fiche}>
            <View style={styles.head}>
              <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{event.title}</Text>
              {ecart !== null && (
                ecart === 0
                  ? <Stamp value={t('eventDetail.exact')} size={16} />
                  : <Stamp label={t('eventDetail.gapShort')} value={formatYearSpan(ecart)} size={18} />
              )}
            </View>
            {note ? <Text style={[styles.note, { color: colors.textDim }]}>{note}</Text> : null}
            {body !== '' && <Text style={[styles.text, { color: colors.text }]} selectable>{body}</Text>}
            {hasSource && (
              <View style={[styles.source, { borderTopColor: colors.border }]}>
                <TextLink
                  label={t('eventDetail.readWikipedia')}
                  onPress={() => { Linking.openURL(event.source!).catch(() => {}); }}
                />
                {/* Attribution exigée par la licence des textes Wikipédia. */}
                {event._source === 'wiki' && <Text style={[styles.license, { color: colors.textDim }]}>{t('eventDetail.wikiLicense')}</Text>}
              </View>
            )}
          </Fiche>
        </ScrollView>
        <View style={[styles.foot, { paddingBottom: insets.bottom + 14 }]}>
          <Button big label={t('common.close')} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 18, paddingTop: 10, gap: 12 },
  year: { flex: 1, color: INK, fontSize: 56, lineHeight: 64, fontWeight: '900', letterSpacing: -1 },
  close: { padding: 8 },
  scroll: { padding: 16, paddingTop: 12, maxWidth: 720, width: '100%', alignSelf: 'center' },
  fiche: {},
  head: { flexDirection: 'row', gap: 14, alignItems: 'flex-start', justifyContent: 'space-between' },
  title: { flex: 1, fontSize: 21, lineHeight: 26, fontWeight: '800' },
  note: { fontSize: 14.5, fontWeight: '600', marginTop: 6 },
  text: { fontSize: 16, lineHeight: 24, marginTop: 12 },
  source: { borderTopWidth: 1, marginTop: 16, paddingTop: 10 },
  license: { fontSize: 13, marginTop: 4 },
  foot: { paddingHorizontal: 16, paddingTop: 8 },
});
