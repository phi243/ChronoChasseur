import React, { useState } from 'react';
import {
  View, Image, TouchableOpacity, StyleSheet, Modal, Text, Linking, ActivityIndicator, type StyleProp, type ViewStyle,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { useDialog } from './AppDialog';
import AppIcon from './AppIcon';
import { maskYearHints } from '../utils/spoiler';
import type { GalleryCard } from '../services/imageService';
import { USER_AGENT } from '../services/wikiEventsService';

/** Wikimedia refuse les images demandées sans identifiant d'application. */
const sourceOf = (uri: string) => (uri.startsWith('http') ? { uri, headers: { 'User-Agent': USER_AGENT } } : { uri });

/**
 * Image d'archive de la Galerie :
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
  const { colors } = useTheme();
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
      icon: 'information-circle',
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
    <View style={[styles.frame, { backgroundColor: '#11161D', borderColor: colors.border }, style]}>
      <TouchableOpacity
        style={StyleSheet.absoluteFill}
        activeOpacity={0.95}
        onPress={() => setFull(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={t('gallery.zoomA11y')}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {!failed ? (
          <Image
            source={sourceOf(card.uri)}
            style={[StyleSheet.absoluteFill, { opacity: dim ? 0.45 : 1 }]}
            resizeMode="contain"
            onLoadEnd={() => setLoading(false)}
            onError={() => { setFailed(true); setLoading(false); }}
          />
        ) : (
          <View style={styles.center}>
            <AppIcon name="image-outline" size={40} color="#8895A7" />
            <Text style={styles.failTxt}>{t('gallery.imageUnavailable')}</Text>
          </View>
        )}
        {loading && !failed && (
          <View style={styles.center}><ActivityIndicator color="#fff" /></View>
        )}
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.infoBtn}
        onPress={showCredits}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={t('gallery.creditsTitle')}
      >
        <AppIcon name="information-circle" size={26} color="#fff" />
      </TouchableOpacity>

      <Modal visible={full} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setFull(false)}>
        <TouchableOpacity style={styles.fullBackdrop} activeOpacity={1} onPress={() => setFull(false)} accessibilityRole="button">
          <Image source={sourceOf(card.uri)} style={styles.fullImage} resizeMode="contain" />
          <View style={styles.closeHint}>
            <AppIcon name="close" size={22} color="#fff" />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: 16, borderWidth: 1, overflow: 'hidden', minHeight: 140 },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 8 },
  failTxt: { color: '#8895A7', fontSize: 12, fontWeight: '600' },
  infoBtn: {
    position: 'absolute', right: 8, bottom: 8, width: 34, height: 34, borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center',
  },
  fullBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', alignItems: 'center', justifyContent: 'center' },
  fullImage: { width: '100%', height: '85%' },
  closeHint: {
    position: 'absolute', top: 48, right: 20, width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center',
  },
});
