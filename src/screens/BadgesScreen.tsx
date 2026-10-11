import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getUnlockedBadges, Badge, BADGE_ICONS, getBadgeName, getBadgeDescription } from '../services/badgeService';
import { useT, useLanguage } from '../i18n/LanguageContext';
import EmptyState from '../components/EmptyState';

import AppIcon, { IconBadge } from '../components/AppIcon';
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
      <View style={[styles.safe, { backgroundColor: colors.background }]}>
        <EmptyState
          icon="ribbon-outline"
          title={t('badges.emptyTitle')}
          description={t('badges.emptyDesc')}
        />
      </View>
    );
  }

  return (
    <View style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.subtitle, { color: colors.textDim }]}>
          {t('badges.counter', { unlocked: unlockedCount, total: badges.length })}
        </Text>
        <View style={styles.grid}>
          {badges.map((badge) => {
            const labelToShow = getBadgeName(badge);
            const descToShow = getBadgeDescription(badge);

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
                <IconBadge
                  name={BADGE_ICONS[badge.id] ?? 'ribbon'}
                  color={badge.unlocked ? colors.primary : colors.textDim}
                  size={56}
                  filled={badge.unlocked}
                  style={styles.badgeIcon}
                />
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
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <AppIcon name="lock-closed" size={12} color={colors.textDim} />
                    <Text style={[styles.lockedText, { color: colors.textDim }]}>{t('badges.locked')}</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16 },
  title: { fontSize: 22, fontWeight: '700' },
  subtitle: { fontSize: 13, marginTop: 4, marginBottom: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  badgeCard: {
    width: '48.5%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    alignItems: 'center',
  },
  badgeIcon: { marginBottom: 10 },
  badgeLabel: { fontSize: 15, fontWeight: '700', marginBottom: 4, textAlign: 'center' },
  badgeDesc: { fontSize: 12, marginBottom: 8, textAlign: 'center' },
  badgeDate: { fontSize: 11 },
  lockedText: { fontSize: 13, fontStyle: 'italic' },
});
