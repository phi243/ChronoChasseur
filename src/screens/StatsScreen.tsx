import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView } from 'react-native';
import { getTotalPlayed, getBestScore, getAllSessions } from '../database/sessions';
import { useTheme } from '../theme/ThemeContext';
import Heatmap from '../components/Heatmap';
import {
  getAverageEcart,
  getCategoryStats,
  getDailyScoreEvolution,
  getMasteryCounts,
} from '../services/statsService';

export default function StatsScreen() {
  const { colors } = useTheme();
  const [totalPlayed, setTotalPlayed] = useState(0);
  const [bests, setBests] = useState<Record<string, number>>({});
  const [sessions, setSessions] = useState<any[]>([]);
  const [avgEcart, setAvgEcart] = useState<number | null>(null);
  const [categoryStats, setCategoryStats] = useState<{ category: string; avgEcart: number; count: number }[]>([]);
  const [dailyEvo, setDailyEvo] = useState<{ date: string; avgScore: number }[]>([]);
  const [mastery, setMastery] = useState({ played: 0, mastered: 0, toReview: 0 });

  useEffect(() => {
    (async () => {
      setTotalPlayed(await getTotalPlayed());
      const scores: Record<string, number> = {};
      for (const m of ['marathon', 'sprint', 'quotidien', 'expert', 'thematique', 'siecle', 'revision']) {
        scores[m] = await getBestScore(m);
      }
      setBests(scores);
      setSessions(await getAllSessions());
      setAvgEcart(await getAverageEcart());
      setCategoryStats(await getCategoryStats());
      setDailyEvo(await getDailyScoreEvolution(30));
      setMastery(await getMasteryCounts());
    })();
  }, []);

  const modeLabel = (mode: string) => {
    const labels: Record<string, string> = {
      marathon: 'Marathon',
      sprint: 'Sprint',
      quotidien: 'Défi quotidien',
      expert: 'Expert',
      thematique: 'Thématique',
      siecle: 'Siècle ciblé',
      revision: 'Révision',
      duel: 'Duel',
    };
    return labels[mode] ?? mode;
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView style={styles.scroll}>
        <Text style={[styles.pageTitle, { color: colors.text }]}>Mes statistiques</Text>

        {/* Vue d'ensemble */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.textDim }]}>Vue d'ensemble</Text>
          <View style={[styles.statRow, { borderBottomColor: colors.border }]}>
            <Text style={[styles.statLabel, { color: colors.textDim }]}>Événements joués au total</Text>
            <Text style={[styles.statVal, { color: colors.text }]}>{totalPlayed}</Text>
          </View>
          {avgEcart !== null && (
            <View style={[styles.statRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.statLabel, { color: colors.textDim }]}>Écart moyen global</Text>
              <Text style={[styles.statVal, { color: colors.text }]}>{avgEcart} ans</Text>
            </View>
          )}
          <View style={[styles.statRow, { borderBottomColor: colors.border }]}>
            <Text style={[styles.statLabel, { color: colors.textDim }]}>Joués / Maîtrisés / À retravailler</Text>
            <Text style={[styles.statVal, { color: colors.text }]}>
              {mastery.played} / {mastery.mastered} / {mastery.toReview}
            </Text>
          </View>
          {['marathon', 'sprint', 'quotidien', 'expert'].map((m) => (
            <View key={m} style={[styles.statRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.statLabel, { color: colors.textDim }]}>Meilleur {modeLabel(m)}</Text>
              <Text style={[styles.statVal, { color: colors.text }]}>
                {bests[m] ? bests[m].toLocaleString('fr-FR') + ' pts' : '—'}
              </Text>
            </View>
          ))}
        </View>

        {/* Catégories */}
        {categoryStats.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 16 }]}>
            <Text style={[styles.cardTitle, { color: colors.textDim }]}>Précision par catégorie</Text>
            {categoryStats.map((cat) => (
              <View key={cat.category} style={[styles.statRow, { borderBottomColor: colors.border }]}>
                <Text style={[styles.statLabel, { color: colors.textDim }]}>{cat.category}</Text>
                <Text style={[styles.statVal, { color: colors.text }]}>
                  écart moy. {cat.avgEcart} ans ({cat.count} évèn.)
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Évolution 30 jours */}
        {dailyEvo.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 16 }]}>
            <Text style={[styles.cardTitle, { color: colors.textDim }]}>Score moyen par événement (30 jours)</Text>
            <View style={styles.chartContainer}>
              {dailyEvo.map((d) => {
                const maxHeight = 80;
                const maxScore = Math.max(...dailyEvo.map((x) => x.avgScore), 1);
                const height = (d.avgScore / maxScore) * maxHeight;
                return (
                  <View key={d.date} style={styles.barWrapper}>
                    <Text style={[styles.barValue, { color: colors.textDim }]}>{d.avgScore}</Text>
                    <View
                      style={[
                        styles.bar,
                        { height, backgroundColor: colors.primary, width: 12, borderRadius: 4 },
                      ]}
                    />
                    <Text style={[styles.barLabel, { color: colors.textDim }]}>{d.date.slice(5)}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        <Heatmap />

        {/* Dernières parties */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 16 }]}>
          <Text style={[styles.cardTitle, { color: colors.textDim }]}>Dernières parties</Text>
          {sessions.length === 0 && (
            <Text style={[styles.emptyText, { color: colors.textDim }]}>Aucune partie jouée pour l'instant</Text>
          )}
          {sessions.map((s, i) => (
            <View key={i} style={[styles.sessionRow, { borderBottomColor: colors.border }]}>
              <View>
                <Text style={[styles.sessionMode, { color: colors.text }]}>{modeLabel(s.mode)}</Text>
                <Text style={[styles.sessionDate, { color: colors.textDim }]}>{s.date}</Text>
              </View>
              <View style={styles.sessionRight}>
                <Text style={[styles.sessionScore, { color: colors.primary }]}>
                  {s.score.toLocaleString('fr-FR')} pts
                </Text>
                <Text style={[styles.sessionDetail, { color: colors.textDim }]}>
                  {s.events_count} evt · streak {s.streak_max}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flex: 1 },
  pageTitle: { fontSize: 22, fontWeight: '700', paddingHorizontal: 20, paddingTop: 24, paddingBottom: 16 },
  card: {
    borderRadius: 14, marginHorizontal: 16, marginBottom: 14,
    borderWidth: 1, overflow: 'hidden',
  },
  cardTitle: {
    fontSize: 11, fontWeight: '600', letterSpacing: 0.7, textTransform: 'uppercase',
    paddingHorizontal: 18, paddingVertical: 12, borderBottomWidth: 1,
  },
  statRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 18, paddingVertical: 13, borderBottomWidth: 1,
  },
  statLabel: { fontSize: 14 },
  statVal: { fontSize: 14, fontWeight: '600' },
  emptyText: { padding: 18, fontSize: 14, textAlign: 'center' },
  sessionRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 18, paddingVertical: 13, borderBottomWidth: 1,
  },
  sessionMode: { fontSize: 14, fontWeight: '600', marginBottom: 2 },
  sessionDate: { fontSize: 12 },
  sessionRight: { alignItems: 'flex-end' },
  sessionScore: { fontSize: 14, fontWeight: '700', marginBottom: 2 },
  sessionDetail: { fontSize: 12 },
  chartContainer: {
    flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around',
    paddingHorizontal: 10, paddingVertical: 15, height: 120,
  },
  barWrapper: { alignItems: 'center' },
  bar: { marginBottom: 4 },
  barValue: { fontSize: 9, marginBottom: 2 },
  barLabel: {
    fontSize: 8,
    transform: [{ rotate: '-45deg' }],
    width: 30,
    textAlign: 'left',
  },
});