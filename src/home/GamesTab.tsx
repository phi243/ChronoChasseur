import React from 'react';
import { View, Image, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { INK } from '../constants/eras';
import { gameArt, type PlayableGame } from '../constants/gameArt';
import { modeInfo } from '../constants/modes';
import { TutorialTarget } from '../tutorial/TutorialContext';
import { Text } from '../ui/Text';
import { Button, Heading } from '../ui/kit';

const FAMILIES: { key: 'date' | 'compare' | 'look'; games: PlayableGame[] }[] = [
  { key: 'date', games: ['marathon', 'sprint', 'expert', 'libre'] },
  { key: 'compare', games: ['avantapres', 'frise'] },
  { key: 'look', games: ['img_epoque', 'img_quiz'] },
];

/** Ce qui distingue les quatre jeux de dates, en deux mots. */
const TWIST: Partial<Record<PlayableGame, string>> = {
  marathon: 'games.marathon', sprint: 'games.sprint', expert: 'games.expert', libre: 'games.free',
};

/** Tous les jeux, rangés par ce qu'on y fait. */
export default function GamesTab({ best, top, onGame, onJoin }: {
  best: Record<string, number>; top: number; onGame: (g: PlayableGame) => void; onJoin: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const { width, fontScale } = useWindowDimensions();
  // Petit écran ou grand texte : un jeu par ligne, pour ne couper aucun mot.
  const columns = width >= 700 ? 4 : width / fontScale < 330 ? 1 : 2;

  return (
    <View style={[styles.inner, { paddingTop: top + 12 }]}>
      <Text style={[styles.page, { color: colors.text }]} accessibilityRole="header">{t('tabs.games')}</Text>
      {FAMILIES.map((f) => (
        <TutorialTarget key={f.key} id={`games.${f.key}`}>
          <Heading style={styles.heading}>{t(`games.family.${f.key}`)}</Heading>
          <View style={styles.grid}>
            {f.games.map((g) => {
              const { art, color } = gameArt(g);
              const info = best[g] > 0 ? t('home.bestScore', { n: best[g].toLocaleString() }) : null;
              const twist = TWIST[g] ? t(TWIST[g]!) : null;
              return (
                <TutorialTarget key={g} id={`games.${g}`} style={{ width: columns === 1 ? '100%' : columns === 4 ? '24%' : '48.7%' }}>
                  <TouchableOpacity style={[styles.tile, columns === 1 && styles.tileWide, { backgroundColor: color }]} onPress={() => onGame(g)} activeOpacity={0.82} accessibilityRole="button">
                    <Text style={styles.name} maxFontSizeMultiplier={1.12}>{t(modeInfo(g).labelKey)}</Text>
                    <View style={styles.foot}>
                      <View style={styles.infos}>
                        {twist && <Text style={styles.info} maxFontSizeMultiplier={1.2}>{twist}</Text>}
                        {info && <Text style={styles.info} maxFontSizeMultiplier={1.2}>{info}</Text>}
                      </View>
                      <Image source={art} style={styles.art} resizeMode="contain" accessibilityElementsHidden importantForAccessibility="no" />
                    </View>
                  </TouchableOpacity>
                </TutorialTarget>
              );
            })}
          </View>
        </TutorialTarget>
      ))}
      <TutorialTarget id="games.join">
        <View style={styles.join}>
          <Text style={[styles.joinTxt, { color: colors.text }]}>{t('games.join')}</Text>
          <Button kind="soft" label={t('games.joinCta')} onPress={onJoin} />
        </View>
      </TutorialTarget>
    </View>
  );
}

const styles = StyleSheet.create({
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 24 },
  page: { fontSize: 34, lineHeight: 40, fontWeight: '900', letterSpacing: -0.5 },
  heading: { paddingTop: 16, paddingBottom: 9 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  tile: { borderRadius: 4, padding: 11, minHeight: 116, flex: 1 },
  tileWide: { minHeight: 92 },
  name: { color: INK, fontSize: 18, lineHeight: 21, fontWeight: '800' },
  foot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 'auto', gap: 4 },
  infos: { flexShrink: 1, gap: 1, paddingBottom: 1 },
  info: { color: INK, fontSize: 13, lineHeight: 17, fontWeight: '600' },
  art: { width: 82, height: 61, marginRight: -5, marginBottom: -5 },
  join: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 18 },
  joinTxt: { flex: 1, fontSize: 16, fontWeight: '700' },
});
