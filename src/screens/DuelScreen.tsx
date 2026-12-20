import React, { useEffect, useState } from 'react';
import { View, StyleSheet, StatusBar, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { getRandomEventFiltered, EventData, recordEventHistory } from '../utils/events';
import { calculateScore, formatYearSpan, effectiveEcart } from '../utils/scoring';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import { formatYear } from '../constants/game';
import { FAMILY, INK, PLAYER_INK } from '../constants/eras';
import { scheduleCloudBackup } from '../services/cloudSyncService';
import { modeInfo } from '../constants/modes';
import { cleanFilters, withFilterLabel } from '../utils/gameFilters';
import type { WikiLang } from '../services/wikiEventsService';
import ModeHeader from '../components/ModeHeader';
import EmptyState from '../components/EmptyState';
import EventDetailModal from '../components/EventDetailModal';
import DuelEnd from '../components/DuelEnd';
import { Text } from '../ui/Text';
import { Button, TextLink } from '../ui/kit';
import DateDesk from '../ui/DateDesk';
import EventFiche from '../ui/EventFiche';
import Fiche from '../ui/Fiche';
import Versus from '../ui/Versus';
import { MARK_TRUTH } from '../ui/Panorama';

type Props = NativeStackScreenProps<RootStackParamList, 'Duel'>;

type DuelPhase = 'playing_p1' | 'transition' | 'playing_p2' | 'round_result' | 'final';

const MAX_ROUNDS = 5;
/** Année sous le repère au début de chaque tour : la même pour les deux. */
const START_AT = 1000;

/**
 * Duel local à 2 joueurs sur le même téléphone, 5 manches.
 * Chaque joueur date la même fiche à tour de rôle (la réponse du joueur 1 ne
 * s'affiche pas avant celle du joueur 2), puis on compare les écarts.
 * « À la carte » : événements filtrés (thème, siècle, pays) ; Expert : sans catégorie.
 */
export default function DuelScreen({ route, navigation }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const t = useT();
  const { language } = useLanguage();
  const dialog = useDialog();
  const filters = cleanFilters(route.params?.filters);
  const expert = !!route.params?.expert;
  const headerLabel = withFilterLabel(t(expert ? modeInfo('expert').labelKey : 'modes.duel.name'), filters, t);

  const [currentEvent, setCurrentEvent] = useState<EventData | null>(null);
  const [phase, setPhase] = useState<DuelPhase>('playing_p1');
  const [round, setRound] = useState(1);

  const [p1Year, setP1Year] = useState<number | null>(null);
  const [p2Year, setP2Year] = useState<number | null>(null);
  const [year, setYear] = useState(START_AT);
  const [detail, setDetail] = useState(false);

  const [empty, setEmpty] = useState(false);
  const [p1Total, setP1Total] = useState(0);
  const [p2Total, setP2Total] = useState(0);
  const [p1RoundScore, setP1RoundScore] = useState(0);
  const [p2RoundScore, setP2RoundScore] = useState(0);

  const playerName = (n: 1 | 2) => t(n === 1 ? 'duel.player1' : 'duel.player2');

  useEffect(() => { loadEvent(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Quitter en cours de duel demande confirmation (le score n'est pas conservé).
  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', (e) => {
      if (phase === 'final' || empty) return;
      e.preventDefault();
      dialog.confirm({
        title: t('duel.quitTitle'),
        message: t('duel.quitBody'),
        confirmText: t('multiplayer.game.quitCta'),
        destructive: true,
      }).then((ok) => { if (ok) navigation.dispatch(e.data.action); });
    });
    return sub;
  }, [navigation, phase, empty, dialog, t]);

  const loadEvent = async () => {
    const ev = await getRandomEventFiltered(filters, language as WikiLang);
    if (ev) {
      setCurrentEvent(ev);
      setP1Year(null);
      setP2Year(null);
      setPhase('playing_p1');
      setYear(START_AT);
    } else {
      // Filtre sans événement : écran explicatif plutôt qu'un chargement sans fin.
      setEmpty(true);
    }
  };

  const handleConfirmP1 = () => {
    setP1Year(year);
    setPhase('transition');
  };

  const handleStartP2 = () => {
    setYear(START_AT);
    setPhase('playing_p2');
  };

  const handleConfirmP2 = async () => {
    if (!currentEvent || p1Year === null) return;
    const p2y = year;
    setP2Year(p2y);

    const e1 = Math.abs(p1Year - currentEvent.year);
    const e2 = Math.abs(p2y - currentEvent.year);
    // Même barème qu'en solo, adapté à l'époque.
    const s1 = calculateScore(effectiveEcart(e1, currentEvent.year));
    const s2 = calculateScore(effectiveEcart(e2, currentEvent.year));

    setP1RoundScore(s1);
    setP2RoundScore(s2);
    setP1Total((p) => p + s1);
    setP2Total((p) => p + s2);
    setPhase('round_result');

    recordEventHistory(String(currentEvent.id), currentEvent._source ?? 'local', currentEvent.year, Math.min(e1, e2), 'duel')
      .catch(() => {});
  };

  const handleNextRound = () => {
    if (round >= MAX_ROUNDS) {
      setPhase('final');
      scheduleCloudBackup();
    } else {
      setRound((r) => r + 1);
      loadEvent();
    }
  };

  if (empty && (!currentEvent || phase !== 'final')) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState title={t('game.noEventsTitle')} description={t('game.noEventsBody')} ctaLabel={t('common.back')} onCtaPress={() => navigation.goBack()} />
      </View>
    );
  }
  if (!currentEvent) {
    return <View style={[styles.center, { backgroundColor: colors.background }]}><ActivityIndicator size="large" color={colors.text} /></View>;
  }

  // ===== Écran final =====
  if (phase === 'final') {
    return (
      <DuelEnd
        tint={FAMILY.date}
        label={headerLabel}
        scores={[p1Total, p2Total]}
        onReplay={() => navigation.replace('Duel', { filters, expert })}
        onHome={() => navigation.popToTop()}
      />
    );
  }

  const player: 1 | 2 = phase === 'playing_p1' ? 1 : 2;
  const header = (
    <>
      <ModeHeader
        label={headerLabel}
        onQuit={() => navigation.goBack()}
        center={<Text style={styles.round} maxFontSizeMultiplier={1.25}>{t('duel.round', { n: round, total: MAX_ROUNDS })}</Text>}
      />
      <Versus
        left={{ name: playerName(1), score: p1Total, active: phase === 'playing_p1' }}
        right={{ name: playerName(2), score: p2Total, active: phase === 'transition' || phase === 'playing_p2' }}
      />
    </>
  );

  // ===== On se passe le téléphone : rien de la réponse du joueur 1 n'est visible. =====
  if (phase === 'transition') {
    return (
      <View style={[styles.flex, { backgroundColor: FAMILY.date, paddingTop: insets.top, paddingBottom: insets.bottom + 18 }]}>
        <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
        {header}
        <View style={styles.pass}>
          <Text style={styles.passTitle} accessibilityRole="header">{t('duel.turnOf', { player: playerName(2) })}</Text>
          <Text style={styles.passTxt}>{t('duel.passPhone', { player: playerName(2) })}</Text>
        </View>
        <View style={styles.passFoot}><Button big kind="ink" label={t('launch.play')} onPress={handleStartP2} /></View>
      </View>
    );
  }

  const isResult = phase === 'round_result' && p1Year !== null && p2Year !== null;
  const cote = `${round} / ${MAX_ROUNDS}`;

  return (
    <>
      <DateDesk
        year={year}
        onYear={setYear}
        header={header}
        enabled={!isResult}
        deskYear={isResult ? currentEvent.year : undefined}
        marks={isResult ? [
          { year: currentEvent.year, label: t('panorama.truth', { year: formatYear(currentEvent.year) }), color: MARK_TRUTH },
          { year: p1Year, label: `${formatYear(p1Year)}, ${playerName(1)}`, color: PLAYER_INK[0] },
          { year: p2Year, label: `${formatYear(p2Year)}, ${playerName(2)}`, color: PLAYER_INK[1] },
        ] : null}
        actions={isResult ? (
          <Button big label={round >= MAX_ROUNDS ? t('game.seeResults') : t('duel.nextRound')} onPress={handleNextRound} style={styles.flex} />
        ) : (
          <Button
            big
            kind="stamp"
            icon="stamp"
            label={t('game.stamp', { year: formatYear(year) })}
            onPress={phase === 'playing_p1' ? handleConfirmP1 : handleConfirmP2}
            style={styles.flex}
          />
        )}
      >
        {isResult ? (
          <Fiche cote={cote}>
            <Text style={[styles.title, { color: colors.text }]}>{currentEvent.title}</Text>
            {([1, 2] as const).map((n) => {
              const y = n === 1 ? p1Year : p2Year;
              const pts = n === 1 ? p1RoundScore : p2RoundScore;
              return (
                <View key={n} style={[styles.line, { borderTopColor: colors.border }]}>
                  <View style={[styles.ink, { backgroundColor: PLAYER_INK[n - 1] }]} />
                  <View style={styles.flex}>
                    <Text style={[styles.who, { color: colors.text }]}>{playerName(n)}</Text>
                    <Text style={[styles.gap, { color: colors.textDim }]}>
                      {y === currentEvent.year ? t('game.exactYear') : t('game.gap', { value: formatYearSpan(Math.abs(y - currentEvent.year)) })}
                    </Text>
                  </View>
                  <Text style={[styles.pts, { color: pts > 0 ? colors.success : colors.danger }]}>+{pts}</Text>
                </View>
              );
            })}
            <TextLink label={t('game.viewDetails')} onPress={() => setDetail(true)} style={styles.link} />
          </Fiche>
        ) : (
          <EventFiche event={currentEvent} cote={cote} showCategory={!expert} />
        )}
      </DateDesk>
      <EventDetailModal visible={detail} event={currentEvent} ecart={null} onClose={() => setDetail(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  round: { color: INK, fontSize: 16, fontWeight: '700' },
  pass: { flex: 1, justifyContent: 'center', paddingHorizontal: 22, width: '100%', maxWidth: 720, alignSelf: 'center' },
  passTitle: { color: INK, fontSize: 42, lineHeight: 47, fontWeight: '900', letterSpacing: -0.8 },
  passTxt: { color: INK, fontSize: 17, lineHeight: 24, fontWeight: '600', marginTop: 14 },
  passFoot: { paddingHorizontal: 18, width: '100%', maxWidth: 720, alignSelf: 'center' },
  title: { fontSize: 19, lineHeight: 23, fontWeight: '800', marginBottom: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, paddingVertical: 10 },
  ink: { width: 10, alignSelf: 'stretch' },
  who: { fontSize: 16, fontWeight: '700' },
  gap: { fontSize: 14, fontWeight: '600' },
  pts: { fontSize: 21, fontWeight: '800' },
  link: { marginTop: 4 },
});
