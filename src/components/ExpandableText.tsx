import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { Text } from '../ui/Text';
import { Button, TextLink } from '../ui/kit';
import Sheet from '../ui/Modal';

/**
 * Texte limité à quelques lignes, avec « Lire la suite » seulement s'il est
 * coupé : une fenêtre montre alors le texte entier.
 */
export default function ExpandableText({ text, title, lines, style, always = false, linkColor }: {
  text: string;
  /** Titre en haut de la fenêtre de lecture. */
  title?: string;
  lines: number;
  style?: StyleProp<TextStyle>;
  /** Le texte affiché n'est qu'un début : le lien est toujours proposé. */
  always?: boolean;
  /** Lien posé sur une couleur d'époque : l'encre, dans les deux thèmes. */
  linkColor?: string;
}) {
  const { colors } = useTheme();
  const t = useT();
  const [full, setFull] = useState(0);
  const [shown, setShown] = useState(0);
  const [open, setOpen] = useState(false);
  if (!text) return null;
  const preview = text.replace(/\n{2,}/g, '\n');
  const base: StyleProp<TextStyle> = [styles.text, { color: colors.text }, style];

  return (
    <View>
      {/* Copie invisible, non limitée : dit si le texte visible est coupé, quelle que soit la taille du texte. */}
      <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={base} onLayout={(e) => setFull(e.nativeEvent.layout.height)}>{preview.slice(0, 700)}</Text>
      </View>
      <Text style={base} numberOfLines={lines} onLayout={(e) => setShown(e.nativeEvent.layout.height)}>{preview}</Text>
      {(always || full > shown + 4) && <TextLink label={t('game.readMore')} onPress={() => setOpen(true)} color={linkColor} style={styles.link} />}

      <Sheet visible={open} onClose={() => setOpen(false)}>
        <View style={styles.body}>
          {title ? <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{title}</Text> : null}
          <ScrollView style={styles.scroll} persistentScrollbar>
            <Text style={[styles.full, { color: colors.text }]}>{text}</Text>
          </ScrollView>
          <Button label={t('common.close')} onPress={() => setOpen(false)} />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 15, lineHeight: 21 },
  measure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  link: { marginTop: 4 },
  body: { padding: 20, gap: 14, flexShrink: 1 },
  title: { fontSize: 20, lineHeight: 25, fontWeight: '800' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  full: { fontSize: 16, lineHeight: 24 },
});
