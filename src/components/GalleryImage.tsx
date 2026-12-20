import React, { useState } from 'react';
import {
  View, Image, TouchableOpacity, StyleSheet, Modal, Linking, ActivityIndicator, type StyleProp, type ViewStyle,
} from 'react-native';
import { useT } from '../i18n/LanguageContext';
import { useDialog } from './AppDialog';
import { MUSEUM } from '../constants/eras';
import { Text } from '../ui/Text';
import Glyph from '../ui/Glyph';
import { maskYearHints } from '../utils/spoiler';
import type { GalleryCard } from '../services/imageService';
import { USER_AGENT } from '../services/wikiEventsService';

/** Wikimedia refuse les images demandées sans identifiant d'application. */
const sourceOf = (uri: string) => (uri.startsWith('http') ? { uri, headers: { 'User-Agent': USER_AGENT } } : { uri });

/**
 * Image d'archive, accrochée dans son cadre au mur du musée :
 *   - toucher l'image l'ouvre en plein écran (pour observer les détails) ;
 *   - le bouton « i » affiche l'auteur et la licence (obligatoires pour les
 *     images Wikimedia Commons). Avant la réponse, le lien vers la page de
 *     l'image est caché : son nom contient souvent la date.
 */
export default function GalleryImage({
  card, revealed, style, dim,
}: {
  card: GalleryCard;
  /** Réponse donnée : crédits complets, lien vers la source. */
  revealed: boolean;
  style?: StyleProp<ViewStyle>;
  /** Image atténuée (tour de l'adversaire). */
  dim?: boolean;
}) {
  const t = useT();
  const dialog = useDialog();
  const [full, setFull] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const showCredits = () => {
    const artist = card.artist ? maskYearHints(card.artist, card.year) : t('gallery.unknownAuthor');
    const lines = [
      `${t('gallery.author')} : ${artist}`,
      `${t('gallery.license')} : ${card.license || '—'}`,
      t('gallery.sourceCommons'),
    ];
    if (!revealed) lines.push('', t('gallery.creditsAfter'));
    dialog.show({
      title: t('gallery.creditsTitle'),
      message: lines.join('\n'),
      buttons: revealed && /^https:\/\//.test(card.pageUrl)
        ? [
            { text: t('common.close'), style: 'cancel' },
            { text: t('gallery.viewSource'), onPress: () => { Linking.openURL(card.pageUrl).catch(() => {}); } },
          ]
        : [{ text: t('common.close'), style: 'cancel' }],
    });
  };

  return (
    <View style={[styles.wall, style]}>
      <View style={styles.rail} />
      <View style={styles.frame}>
        <TouchableOpacity
          style={styles.canvas}
          activeOpacity={0.95}
          onPress={() => setFull(true)}
          accessibilityRole="imagebutton"
          accessibilityLabel={t('gallery.zoomA11y')}
        >
          {!failed ? (
            <Image
              source={sourceOf(card.uri)}
              style={[StyleSheet.absoluteFill, { opacity: dim ? 0.5 : 1 }]}
              resizeMode="contain"
              onLoadEnd={() => setLoading(false)}
              onError={() => { setFailed(true); setLoading(false); }}
            />
          ) : (
            <View style={styles.center}><Text style={styles.failTxt}>{t('gallery.imageUnavailable')}</Text></View>
          )}
          {loading && !failed && <View style={styles.center}><ActivityIndicator color="#FFFFFF" /></View>}
        </TouchableOpacity>
      </View>
      <TouchableOpacity
        style={styles.info}
        onPress={showCredits}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={t('gallery.creditsTitle')}
      >
        <Glyph name="info" size={24} color="#FFFFFF" />
      </TouchableOpacity>

      <Modal visible={full} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setFull(false)}>
        <TouchableOpacity style={styles.fullBackdrop} activeOpacity={1} onPress={() => setFull(false)} accessibilityRole="button" accessibilityLabel={t('common.close')}>
          <Image source={sourceOf(card.uri)} style={styles.fullImage} resizeMode="contain" />
          <View style={styles.closeHint}>
            <Glyph name="close" size={22} color="#FFFFFF" />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { backgroundColor: MUSEUM.wall, paddingHorizontal: 52, paddingTop: 6, paddingBottom: 14, minHeight: 150 },
  // Sol de la salle, sous le cadre.
  rail: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 44, backgroundColor: MUSEUM.floor, borderTopWidth: 4, borderTopColor: MUSEUM.rail },
  frame: {
    flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', padding: 8, backgroundColor: '#B98A35', borderWidth: 3,
    borderTopColor: '#EFD089', borderLeftColor: '#EFD089', borderRightColor: '#7C561B', borderBottomColor: '#7C561B',
  },
  canvas: { flex: 1, backgroundColor: '#1A1410', overflow: 'hidden' },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 8 },
  failTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '600', textAlign: 'center', padding: 10 },
  info: { position: 'absolute', right: 5, bottom: 2, width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  fullBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', alignItems: 'center', justifyContent: 'center' },
  fullImage: { width: '100%', height: '85%' },
  closeHint: {
    position: 'absolute', top: 48, right: 20, width: 44, height: 44, borderRadius: 4,
    backgroundColor: '#16130F', alignItems: 'center', justifyContent: 'center',
  },
});
