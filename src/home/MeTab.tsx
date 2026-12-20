import React from 'react';
import { View, StyleSheet } from 'react-native';
import Constants from 'expo-constants';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { INK, type EraLook } from '../constants/eras';
import { TutorialTarget } from '../tutorial/TutorialContext';
import { Text } from '../ui/Text';
import Decor from '../ui/Decor';
import { Gauge, MenuRow } from '../ui/kit';

export interface MeData {
  level: number;
  rank: string;
  levelPct: number;
  xpLeft: number;
  cardNumber: string;
  guest: boolean;
  email: string | null;
  tutorialDone: number;
  tutorialTotal: number;
}

/** Moi : la carte d'archiviste (rang, niveau), puis tout ce qui concerne le joueur. */
export default function MeTab({ data, look, top, go }: {
  data: MeData; look: EraLook; top: number; go: (screen: 'Stats' | 'Classement' | 'Compte' | 'Reglages' | 'Tutoriel') => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const version = Constants?.expoConfig?.version ?? '';
  return (
    <View style={[styles.inner, { paddingTop: top + 12 }]}>
      <Text style={[styles.page, { color: colors.text }]} accessibilityRole="header">{t('tabs.me')}</Text>

      <TutorialTarget id="me.card">
        <View style={[styles.card, { backgroundColor: look.sky }]}>
          <View style={styles.cardTop}>
            <View style={styles.between}>
              <Text style={styles.cardLbl}>{t('me.card')}</Text>
              <Text style={styles.number}>{data.cardNumber}</Text>
            </View>
            <Text style={styles.rank}>{data.rank}</Text>
            <Text style={styles.level}>{t('me.level', { n: data.level })}</Text>
          </View>
          <Decor era={look.key} height={112} style={styles.decor} />
          <View style={styles.xp}>
            <View style={styles.between}>
              <Text style={styles.xpTxt}>{t('me.xpLeft', { n: data.xpLeft.toLocaleString() })}</Text>
              <Text style={styles.xpTxt}>{t('me.level', { n: data.level + 1 })}</Text>
            </View>
            <Gauge value={data.levelPct} color={INK} track="#E7DFCF" style={styles.gauge} />
          </View>
        </View>
      </TutorialTarget>

      <TutorialTarget id="me.list">
        <MenuRow icon="stats" title={t('stats.title')} onPress={() => go('Stats')} />
        <MenuRow icon="cup" title={t('me.records')} onPress={() => go('Classement')} />
        <TutorialTarget id="me.account">
          <MenuRow
            icon="shield"
            title={t('account.title')}
            info={data.guest ? t('me.guest') : data.email}
            badge={data.guest ? t('me.todo') : undefined}
            onPress={() => go('Compte')}
          />
        </TutorialTarget>
        <TutorialTarget id="me.settings">
          <MenuRow icon="gear" title={t('settings.title')} onPress={() => go('Reglages')} />
        </TutorialTarget>
        <MenuRow icon="school" title={t('tutorial.title')} info={t('tutorial.progressSub', { n: data.tutorialDone, total: data.tutorialTotal })} onPress={() => go('Tutoriel')} last />
      </TutorialTarget>
      <Text style={[styles.version, { color: colors.textDim }]}>{t('app.name')} {version}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18, paddingBottom: 24 },
  page: { fontSize: 34, lineHeight: 40, fontWeight: '900', letterSpacing: -0.5 },
  card: { borderRadius: 8, overflow: 'hidden', marginTop: 12, marginBottom: 8, elevation: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 6 } },
  cardTop: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 },
  cardLbl: { color: INK, fontSize: 14.5, fontWeight: '700' },
  number: { color: INK, fontFamily: 'cote', fontSize: 14 },
  rank: { color: INK, fontSize: 28, lineHeight: 32, fontWeight: '900', marginTop: 10 },
  level: { color: INK, fontSize: 17, fontWeight: '700', marginTop: 4 },
  decor: { height: 112 },
  xp: { backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 },
  xpTxt: { color: INK, fontSize: 14, fontWeight: '600' },
  gauge: { marginTop: 7 },
  version: { fontSize: 13, textAlign: 'center', marginTop: 18 },
});
