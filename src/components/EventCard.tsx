import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';

export interface EventData {
  id: number;
  title: string;
  desc: string;
  year: number;
  category: string;
  difficulty: number;
  source: string;
}

interface Props {
  event: EventData;
  showCategory?: boolean; // Nouveau : permet de masquer la catégorie (mode Expert)
}

const CATEGORY_COLORS: Record<string, string> = {
  science: '#0D7C66',
  politique: '#3C3489',
  guerres: '#993C1D',
  art: '#534AB7',
  exploration: '#185FA5',
  sport: '#633806',
};

export default function EventCard({ event, showCategory = true }: Props) {
  const catColor = CATEGORY_COLORS[event.category] || '#666';

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {showCategory && (
          <View style={[styles.categoryBadge, { backgroundColor: catColor }]}>
            <Text style={styles.categoryText}>{event.category.toUpperCase()}</Text>
          </View>
        )}
        <Text style={styles.difficulty}>
          {'★'.repeat(event.difficulty)}{'☆'.repeat(5 - event.difficulty)}
        </Text>
      </View>
      <ScrollView style={styles.scrollContainer} contentContainerStyle={styles.textContainer} showsVerticalScrollIndicator={false} nestedScrollEnabled={true}>
        <Text style={styles.title}>{event.title}</Text>
        <Text style={styles.desc}>{event.desc}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 16,
    marginVertical: 8,
    minWidth: '80%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  categoryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    alignSelf: 'flex-start',
  },
  categoryText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  difficulty: {
    fontSize: 14,
    color: '#E6A817',
    letterSpacing: 2,
  },
  scrollContainer: {
    maxHeight: 200,
  },
  textContainer: {
    marginTop: 4,
    paddingBottom: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1a1a2e',
    marginBottom: 8,
  },
  desc: {
    fontSize: 14.5,
    color: '#444',
    lineHeight: 22,
  },
});