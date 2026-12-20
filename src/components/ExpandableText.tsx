import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView, useWindowDimensions,
  type StyleProp, type TextStyle,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import AppIcon from './AppIcon';

/**
 * Texte résumé en quelques lignes, avec « Lire la suite » quand il est coupé :
 * le texte complet s'ouvre dans une fenêtre aux couleurs de l'app.
 * Le texte reçu est affiché tel quel : pendant une partie, l'appelant le
 * passe déjà masqué (aucune date ni période).
 */
export default function ExpandableText({
  text, title, lines, style, accent, readerLabel,
}: {
  text: string;
  /** Titre affiché en haut de la fenêtre de lecture. */
  title?: string;
  lines: number;
  style?: StyleProp<TextStyle>;
  accent?: string;
  /** Libellé du lien (par défaut « Lire la suite »). */
  readerLabel?: string;
}) {
  const { colors, accent: legible } = useTheme();
  const t = useT();
  const { height } = useWindowDimensions();
  const [fullLines, setFullLines] = useState(0);
  const [open, setOpen] = useState(false);
  const color = accent ?? colors.primary;
  const fill = accent ?? colors.primaryFill;
  if (!text) return null;
  // Aperçu sans ligne vide entre les paragraphes (la fenêtre, elle, garde la mise en page).
  const preview = text.replace(/\n{2,}/g, '\n');
  // Sur Android, un texte limité à N lignes ne signale que les lignes visibles :
  // on mesure donc une copie invisible, non limitée, de même largeur.
  // Repli si la mesure n'est pas disponible : estimation par la longueur.
  const showLink = fullLines > lines || text.length > lines * 55;

  return (
    <View>
      <Text
        style={[style, styles.measure]}
        onTextLayout={(e) => setFullLines(e.nativeEvent.lines.length)}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
      >
        {preview}
      </Text>
      <Text style={style} numberOfLines={lines}>
        {preview}
      </Text>
      {showLink && (
        <TouchableOpacity
          onPress={() => setOpen(true)}
          style={styles.link}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={[styles.linkTxt, { color: legible(color) }]}>{readerLabel ?? t('game.readMore')}</Text>
          <AppIcon name="chevron-forward" size={14} color={legible(color)} />
        </TouchableOpacity>
      )}

      <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setOpen(false)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <View style={[styles.reader, { backgroundColor: colors.surface, borderColor: colors.border, maxHeight: height * 0.8 }]}>
            <View style={[styles.strip, { backgroundColor: fill }]} />
            <View style={styles.body}>
              {title ? <Text style={[styles.title, { color: colors.text }]}>{title}</Text> : null}
              <ScrollView style={styles.scroll} showsVerticalScrollIndicator persistentScrollbar>
                <Text style={[styles.full, { color: colors.text }]}>{text}</Text>
              </ScrollView>
              <TouchableOpacity style={[styles.btn, { backgroundColor: fill }]} onPress={() => setOpen(false)} activeOpacity={0.85} accessibilityRole="button">
                <Text style={styles.btnTxt}>{t('game.backToCard')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  measure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  link: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, marginTop: 4, paddingVertical: 2 },
  linkTxt: { fontSize: 13, fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  reader: { width: '100%', maxWidth: 520, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  strip: { height: 6, width: '100%' },
  body: { padding: 18, flexShrink: 1 },
  title: { fontSize: 18, fontWeight: '800', marginBottom: 10 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  full: { fontSize: 15, lineHeight: 22 },
  btn: { marginTop: 14, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  btnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
