import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, SafeAreaView,
  StatusBar, ScrollView,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { getBestScore } from '../database/sessions';
import { countAvailableEvents, ensureEnoughEvents, hasPlayedTodayChallenge } from '../services/wikiEventsService';
import { useTheme } from '../theme/ThemeContext';
import { getTotalExperience, getLevel, getTitle } from '../services/levelService';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Accueil'>;

const PRIMARY_MODES = [
  { key: 'marathon',  title: 'Marathon',       sub: 'Illimité — difficulté progressive',  color: '#1D9E75', bg: '#E1F5EE' },
  { key: 'sprint',    title: 'Sprint',          sub: '10 événements · 90 secondes',        color: '#D85A30', bg: '#FAECE7' },
  { key: 'quotidien', title: 'Défi quotidien',  sub: 'Les événements du jour · 1 tentative', color: '#534AB7', bg: '#EEEDFE' },
];

const SECONDARY_MODES = [
  { key: 'expert',      title: 'Expert',          sub: 'Sans indice, sans catégorie',          color: '#712B13', bg: '#FCEBEB', nav: 'Jeu' },
  { key: 'thematique',  title: 'Thématique',       sub: 'Filtrer par catégorie',                color: '#085041', bg: '#E1F5EE', nav: 'ModeSelect', navParam: { type: 'thematique' } },
  { key: 'siecle',      title: 'Siècle ciblé',     sub: 'Filtrer par époque',                   color: '#1B5E50', bg: '#E1F5EE', nav: 'ModeSelect', navParam: { type: 'siecle' } },
  { key: 'revision',    title: 'Révision',          sub: 'Événements mal placés',                color: '#0C447C', bg: '#E6F1FB', nav: 'Jeu' },
  { key: 'duel',        title: 'Duel',              sub: '2 joueurs · même appareil',            color: '#633806', bg: '#FAEEDA', nav: 'Duel' },
];

export default function HomeScreen() {
  const { colors, theme, toggleTheme } = useTheme();
  const navigation = useNavigation<Nav>();
  const [eventCount, setEventCount] = useState(0);
  const [bestScores, setBestScores] = useState<Record<string, number>>({});
  const [dailyDone, setDailyDone] = useState(false);
  const [level, setLevel] = useState(1);
  const [levelTitle, setLevelTitle] = useState('Apprenti Chroniqueur');

  const refresh = async () => {
    const count = await countAvailableEvents();
    setEventCount(count);
    const scores: Record<string, number> = {};
    for (const m of ['marathon', 'sprint', 'quotidien', 'expert']) {
      scores[m] = await getBestScore(m);
    }
    setBestScores(scores);
    setDailyDone(await hasPlayedTodayChallenge());

    // Niveau
    const xp = await getTotalExperience();
    const lvl = getLevel(xp);
    setLevel(lvl);
    setLevelTitle(getTitle(lvl));

    if (count < 400) {
      ensureEnoughEvents(400, (n) => setEventCount(n)).catch(() => {});
    }
  };

  useFocusEffect(React.useCallback(() => { refresh(); }, []));

  const handleModePress = (mode: typeof SECONDARY_MODES[0]) => {
    if (mode.nav === 'ModeSelect' && mode.navParam) {
      navigation.navigate('ModeSelect', mode.navParam as any);
    } else if (mode.nav === 'Duel') {
      navigation.navigate('Duel');
    } else {
      navigation.navigate('Jeu', { mode: mode.key });
    }
  };

  const now = new Date();
  const dayLabel = now.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ScrollView contentContainerStyle={styles.scroll}>

        {/* En-tête */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.themeBtn} onPress={toggleTheme}>
            <Text style={{ color: colors.textDim, fontSize: 14, fontWeight: '700' }}>
              {theme === 'dark' ? '☀️ Mode Clair' : '🌙 Mode Sombre'}
            </Text>
          </TouchableOpacity>
          <Text style={[styles.appTitle, { color: colors.text }]}>Chrono-Chasseur</Text>
          <Text style={[styles.appSub, { color: colors.textDim }]}>Placez les événements sur la frise</Text>
          
          {/* Niveau */}
          <Text style={[styles.levelText, { color: colors.primary }]}>
            Niveau {level} — {levelTitle}
          </Text>
          
          <View style={[styles.countBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.countText, { color: colors.textDim }]}>
              {eventCount} événements disponibles
              {eventCount < 400 ? ' — chargement…' : ''}
            </Text>
          </View>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textDim }]}>Modes principaux</Text>
        {PRIMARY_MODES.map((m) => {
          const isDailyDone = m.key === 'quotidien' && dailyDone;
          return (
            <TouchableOpacity
              key={m.key}
              style={[styles.modeCard, {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderLeftColor: isDailyDone ? colors.border : m.color,
                opacity: isDailyDone ? 0.6 : 1,
              }]}
              onPress={() => !isDailyDone && navigation.navigate('Jeu', { mode: m.key })}
              activeOpacity={isDailyDone ? 1 : 0.75}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.modeTitle, { color: isDailyDone ? colors.textDim : m.color }]}>
                  {m.title}
                  {m.key === 'quotidien' && ` — ${dayLabel}`}
                </Text>
                <Text style={[styles.modeSub, { color: colors.textDim }]}>
                  {isDailyDone ? 'Déjà joué aujourd\'hui — revenez demain' : m.sub}
                </Text>
                {bestScores[m.key] > 0 && (
                  <Text style={{ fontSize: 11, color: m.color, marginTop: 4, fontWeight: '600' }}>
                    Meilleur : {bestScores[m.key].toLocaleString('fr-FR')} pts
                  </Text>
                )}
              </View>
              <Text style={[styles.arrow, { color: isDailyDone ? colors.border : m.color }]}>›</Text>
            </TouchableOpacity>
          );
        })}

        <Text style={[styles.sectionLabel, { color: colors.textDim, marginTop: 20 }]}>Autres modes</Text>
        <View style={styles.gridSecondary}>
          {SECONDARY_MODES.map((m) => (
            <TouchableOpacity
              key={m.key}
              style={[styles.secondaryCard, {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderTopColor: m.color,
                borderTopWidth: 3,
              }]}
              onPress={() => handleModePress(m)}
              activeOpacity={0.75}
            >
              <Text style={[styles.secTitle, { color: m.color }]}>{m.title}</Text>
              <Text style={[styles.secSub, { color: colors.textDim }]}>{m.sub}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Boutons stats et badges */}
        <TouchableOpacity
          style={[styles.statsBtn, { borderColor: colors.border }]}
          onPress={() => navigation.navigate('Stats')}
        >
          <Text style={[styles.statsBtnTxt, { color: colors.primary }]}>Mes statistiques</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.statsBtn, { borderColor: colors.border, marginTop: 8 }]}
          onPress={() => navigation.navigate('Badges')}
        >
          <Text style={[styles.statsBtnTxt, { color: colors.primary }]}>Mes badges</Text>
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingBottom: 32, paddingTop: 12 },
  header: { alignItems: 'center', marginBottom: 24 },
  themeBtn: { alignSelf: 'flex-end', padding: 8, marginBottom: 8 },
  appTitle: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  appSub: { fontSize: 13, marginTop: 4, marginBottom: 8 },
  levelText: { fontSize: 13, fontWeight: '600', marginBottom: 12 },
  countBadge: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 5 },
  countText: { fontSize: 12, fontWeight: '500' },
  sectionLabel: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 10 },
  modeCard: { borderRadius: 12, borderWidth: 1, borderLeftWidth: 4, padding: 16, marginBottom: 10, flexDirection: 'row', alignItems: 'center' },
  modeTitle: { fontSize: 16, fontWeight: '700', marginBottom: 3 },
  modeSub: { fontSize: 12, marginBottom: 2 },
  arrow: { fontSize: 26, marginLeft: 10 },
  gridSecondary: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  secondaryCard: { borderRadius: 12, borderWidth: 1, padding: 14, width: '47%', minHeight: 80 },
  secTitle: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  secSub: { fontSize: 11, lineHeight: 16 },
  statsBtn: { marginTop: 12, alignItems: 'center', paddingVertical: 14, borderRadius: 12, borderWidth: 1 },
  statsBtnTxt: { fontSize: 14, fontWeight: '600' },
});