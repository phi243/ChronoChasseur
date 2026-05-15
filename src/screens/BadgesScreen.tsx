import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getUnlockedBadges, Badge } from '../services/badgeService';
import { useT, useLanguage } from '../i18n/LanguageContext';
import EmptyState from '../components/EmptyState';

const BADGE_ICONS: Record<string, string> = {
  maitre_antiquite:        '🏛️',
  expert_moyen_age:        '🏰',
  cartographe_renaissance: '🧭',
  chroniqueur_lumieres:    '📜',
  erudit_xix:              '🎩',
  temoin_xxe:              '📻',
  temoin_xxie:             '📱',
  premier_pas:             '🌱',
  archiviste:              '📚',
  historien:               '📖',
  marathonien:             '🏃',
  perfectionniste:         '🎯',
  oracle:                  '👁️',
  chasseur_serie:          '🔥',
};

const LOCALE_FOR_LANG: Record<string, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  es: 'es-ES',
  zh: 'zh-CN',
  tr: 'tr-TR',
};

export default function BadgesScreen() {
  const { colors } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const locale = LOCALE_FOR_LANG[language] ?? 'fr-FR';
  const [badges, setBadges] = useState<Badge[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      setBadges(await getUnlockedBadges());
      setLoaded(true);
    })();
  }, []);

  const unlockedCount = badges.filter(b => b.unlocked).length;

  // L9 Pack A — empty state quand aucun badge n'a encore été débloqué
  if (loaded && unlockedCount === 0 && badges.length > 0) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <Text style={[styles.title, { color: colors.text, padding: 16 }]}>
          {t('badges.title')}
        </Text>
        <EmptyState
          emoji="🏅"
          title={t('badges.emptyTitle')}
          description={t('badges.emptyDesc')}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text }]}>{t('badges.title')}</Text>
        <Text style={[styles.subtitle, { color: colors.textDim }]}>
          {t('badges.counter', { unlocked: unlockedCount, total: badges.length })}
        </Text>
        <View style={styles.grid}>
          {badges.map((badge) => {
            const nameKey = `badges.items.${badge.id}.name`;
            const descKey = `badges.items.${badge.id}.desc`;
            const tName = t(nameKey);
            const tDesc = t(descKey);
            const labelToShow = tName === nameKey || tName.startsWith('[missing') ? badge.label : tName;
            const descToShow = tDesc === descKey || tDesc.startsWith('[missing') ? badge.description : tDesc;

            return (
              <View
                key={badge.id}
                style={[
                  styles.badgeCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: badge.unlocked ? colors.primary : colors.border,
                    opacity: badge.unlocked ? 1 : 0.5,
                  },
                ]}
              >
                <Text style={styles.badgeIcon}>{BADGE_ICONS[badge.id] || '🏅'}</Text>
                <Text
                  style={[
                    styles.badgeLabel,
                    { color: badge.unlocked ? colors.primary : colors.textDim },
                  ]}
                >
                  {labelToShow}
                </Text>
                <Text style={[styles.badgeDesc, { color: colors.textDim }]}>{descToShow}</Text>
                {badge.unlocked && badge.unlockedAt && (
                  <Text style={[styles.badgeDate, { color: colors.textDim }]}>
                    {t('badges.unlockedOn', { date: new Date(badge.unlockedAt).toLocaleDateString(locale) })}
                  </Text>
                )}
                {!badge.unlocked && (
                  <Text style={[styles.lockedText, { color: colors.textDim }]}>{t('badges.locked')}</Text>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16 },
  title: { fontSize: 22, fontWeight: '700' },
  subtitle: { fontSize: 13, marginTop: 4, marginBottom: 16 },
  grid: { gap: 12 },
  badgeCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    alignItems: 'center',
  },
  badgeIcon: { fontSize: 32, marginBottom: 8 },
  badgeLabel: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  badgeDesc: { fontSize: 13, marginBottom: 8, textAlign: 'center' },
  badgeDate: { fontSize: 11 },
  lockedText: { fontSize: 13, fontStyle: 'italic' },
});
