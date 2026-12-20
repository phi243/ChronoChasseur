import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import ModeHeader from '../components/ModeHeader';
import AppIcon from '../components/AppIcon';
import EpochRound, { type EpochResult } from '../components/EpochRound';
import QuizRound, { type QuizResult } from '../components/QuizRound';
import { modeInfo } from '../constants/modes';
import {
  drawImagesForPlay, prepareQuizzes, markImagesPlayed, ensureImages,
  type GalleryCard, type QuizData,
} from '../services/imageService';
import { recordEventHistory } from '../utils/events';
import { addExperience } from '../services/levelService';
import { finishFreeGame } from '../utils/modeRuntime';
import type { WikiLang } from '../services/wikiEventsService';
import { TutorialTarget, useTutorial, usePracticeTour } from '../tutorial/TutorialContext';
import { PRACTICE_ROUNDS } from '../tutorial/tours';

/**
 * Jeux de la Galerie, seul ou à deux sur le même téléphone.
 *   - Seul : 10 images, score cumulé, records et badges.
 *   - À deux : 12 images, chacun la sienne à tour de rôle (6 chacun).
 */

type Props = NativeStackScreenProps<RootStackParamList, 'ImageJeu'>;

const P1_COLOR = '#188462';
const P2_COLOR = '#C64E25';
const SOLO_ROUNDS = 10;
const DUO_ROUNDS = 12;
const MIN_ROUNDS = 4;

export default function ImageGameScreen({ route, navigation }: Props) {
  const { colors, theme, accent } = useTheme();
  const t = useT();
  const dialog = useDialog();
  const { language } = useLanguage();
  const lang = language as WikiLang;
  const { mode, players } = route.params;
  const info = modeInfo(mode);
  const duo = players === 2;
  // Entraînement du tutoriel : quelques images, sans record.
  const practice = !duo && !!route.params.practice;
  const tutorial = useTutorial();
  usePracticeTour('practice.img_epoque', practice && mode === 'img_epoque');

  const [loading, setLoading] = useState(true);
  const [cards, setCards] = useState<GalleryCard[]>([]);
  const [quiz, setQuiz] = useState<QuizData[]>([]);
  const [index, setIndex] = useState(0);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [goods, setGoods] = useState<[number, number]>([0, 0]);
  const [finishedDuo, setFinishedDuo] = useState(false);

  const stats = useRef({ answered: 0, good: 0, streak: 0, bestStreak: 0 });
  const leavingRef = useRef(false);
  const endingRef = useRef(false);

  // ----- Chargement -----
  useEffect(() => {
    (async () => {
      const want = duo ? DUO_ROUNDS : practice ? PRACTICE_ROUNDS.img_epoque : SOLO_ROUNDS;
      let drawn = await drawImagesForPlay(lang, want);
      if (duo && drawn.length % 2 === 1) drawn = drawn.slice(0, -1);
      if (mode === 'img_quiz') setQuiz(await prepareQuizzes(drawn, lang));
      setCards(drawn);
      setLoading(false);
    })().catch(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const player: 1 | 2 = duo && index % 2 === 1 ? 2 : 1;
  const pColor = (p: 1 | 2) => (p === 1 ? P1_COLOR : P2_COLOR);
  const pName = (p: 1 | 2) => t(p === 1 ? 'duel.player1' : 'duel.player2');

  // ----- Fin -----
  const finish = useCallback(async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    leavingRef.current = true;
    const played = cards.slice(0, stats.current.answered).map((c) => c.id);
    markImagesPlayed(played).catch(() => {});
    // La réserve se complète en arrière-plan pour la prochaine partie.
    setTimeout(() => { ensureImages(lang).catch(() => {}); }, 1500);
    if (duo) { setFinishedDuo(true); return; }
    if (practice) {
      if (stats.current.answered >= Math.min(cards.length, PRACTICE_ROUNDS.img_epoque)) void tutorial.completeChapter('gallery');
      navigation.goBack();
      return;
    }
    await finishFreeGame(navigation, {
      mode,
      score: scores[0],
      played: stats.current.answered,
      maxStreak: stats.current.bestStreak,
      quizPerfect: mode === 'img_quiz' && stats.current.answered >= SOLO_ROUNDS && stats.current.good === stats.current.answered,
    });
  }, [cards, duo, lang, mode, navigation, scores, practice, tutorial]);

  // ----- Quitter -----
  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', (e) => {
      if (leavingRef.current || finishedDuo) return;
      e.preventDefault();
      dialog.confirm({
        title: duo ? t('duel.quitTitle') : t('common.quit'),
        message: duo ? t('duel.quitBody') : t('avantApres.quitFree'),
        confirmText: t('common.quit'),
        destructive: duo,
      }).then((ok) => {
        if (!ok) return;
        if (!duo && stats.current.answered > 0) { finish(); return; }
        leavingRef.current = true;
        navigation.dispatch(e.data.action);
      });
    });
    return sub;
  }, [navigation, finishedDuo, dialog, t, duo, finish]);

  // ----- Réponses -----
  const record = (card: GalleryCard, ecart: number, good: boolean, points: number) => {
    const s = stats.current;
    s.answered += 1;
    if (good) { s.good += 1; s.streak += 1; } else { s.streak = 0; }
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    setScores((v) => (player === 1 ? [v[0] + points, v[1]] : [v[0], v[1] + points]));
    if (good) setGoods((v) => (player === 1 ? [v[0] + 1, v[1]] : [v[0], v[1] + 1]));
    recordEventHistory(card.id, 'img', card.year, ecart, mode).catch(() => {});
    if (!duo) addExperience(Math.max(1, Math.round(points / (mode === 'img_quiz' ? 5 : 10)))).catch(() => {});
  };

  const onEpoch = (r: EpochResult) => {
    record(cards[index], r.ecart, r.ecart <= 20, r.points);
    tutorial.signal('img.answered');
  };
  const onQuiz = (r: QuizResult) => record(cards[index], r.subjectOk ? 0 : 1, r.subjectOk, r.points);

  const next = () => {
    if (index + 1 >= cards.length) { finish(); return; }
    setIndex((i) => i + 1);
  };

  // ----- Rendu -----
  if (loading) {
    return (
      <SafeAreaView style={[styles.safe, styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={info.color} />
        <Text style={[styles.emptyBody, { color: colors.textDim, marginTop: 14 }]}>{t('gallery.searching')}</Text>
      </SafeAreaView>
    );
  }
  if (cards.length < (practice ? 1 : MIN_ROUNDS)) {
    return (
      <SafeAreaView style={[styles.safe, styles.center, { backgroundColor: colors.background, padding: 32 }]}>
        <AppIcon name="images-outline" size={44} color={info.color} />
        <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('gallery.notEnoughTitle')}</Text>
        <Text style={[styles.emptyBody, { color: colors.textDim }]}>{t('gallery.notEnoughBody')}</Text>
        <TouchableOpacity style={[styles.bigBtn, { backgroundColor: info.color }]} onPress={() => { leavingRef.current = true; navigation.goBack(); }} accessibilityRole="button">
          <Text style={styles.bigBtnTxt}>{t('common.back')}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (finishedDuo) {
    const winner: 1 | 2 | null = scores[0] > scores[1] ? 1 : scores[1] > scores[0] ? 2 : null;
    const per = cards.length / 2;
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={[styles.center, { flex: 1, padding: 24 }]}>
          <Text style={[styles.overline, { color: accent(info.color) }]}>{t(info.labelKey).toUpperCase()}</Text>
          <Text style={[styles.finalTitle, { color: colors.text }]}>
            {winner ? t('duel.wins', { player: pName(winner) }) : t('duel.tie')}
          </Text>
          <View style={{ width: '100%', gap: 12, marginBottom: 28 }}>
            {([1, 2] as const).map((n) => (
              <View key={n} style={[styles.finalCard, { backgroundColor: colors.surface, borderColor: winner === n ? pColor(n) : colors.border, borderWidth: winner === n ? 2 : 1 }]}>
                <View>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{pName(n)}</Text>
                  <Text style={{ fontSize: 12, color: colors.textDim, marginTop: 2 }}>
                    {t(mode === 'img_quiz' ? 'gallery.duoRecognized' : 'gallery.duoClose', { n: goods[n - 1], total: per })}
                  </Text>
                </View>
                <Text style={{ fontSize: 22, fontWeight: '800', color: pColor(n) }}>
                  {scores[n - 1].toLocaleString()} {t('multiplayer.game.ptsSuffix')}
                </Text>
              </View>
            ))}
          </View>
          <TouchableOpacity style={[styles.bigBtn, { backgroundColor: info.color, width: '100%' }]} onPress={() => navigation.replace('ImageJeu', { mode, players })} accessibilityRole="button">
            <View style={styles.rowCenter}>
              <AppIcon name="refresh" size={18} color="#fff" />
              <Text style={styles.bigBtnTxt}>{t('duel.replay')}</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.bigBtn, styles.ghostBtn, { borderColor: colors.border, backgroundColor: colors.surface, width: '100%' }]} onPress={() => navigation.popToTop()} accessibilityRole="button">
            <Text style={[styles.bigBtnTxt, { color: colors.text }]}>{t('pause.home')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const card = cards[index];
  const isLast = index + 1 >= cards.length;
  const nextLabel = isLast
    ? t('game.seeResults')
    : duo ? t('duo.handTo', { player: pName(player === 1 ? 2 : 1) }) : t('gallery.nextImage');
  const roundColor = duo ? pColor(player) : info.color;
  const renderBadge = (n: 1 | 2) => (
    <View style={[styles.badge, {
      borderColor: player === n ? pColor(n) : colors.border,
      backgroundColor: player === n ? pColor(n) + '18' : 'transparent',
      alignItems: n === 1 ? 'flex-start' : 'flex-end',
    }]}>
      <Text style={[styles.badgeScore, { color: pColor(n) }]}>{scores[n - 1].toLocaleString()}</Text>
      <Text style={[styles.badgeLbl, { color: colors.textDim }]}>{t(n === 1 ? 'duel.p1Short' : 'duel.p2Short')}</Text>
    </View>
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      {duo ? (
        <View style={[styles.duoHeader, { borderBottomColor: info.color }]}>
          {renderBadge(1)}
          <View style={styles.duoMid}>
            <Text style={[styles.modeTxt, { color: accent(info.color) }]} numberOfLines={1}>{t(info.labelKey).toUpperCase()}</Text>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{index + 1} / {cards.length}</Text>
          </View>
          {renderBadge(2)}
        </View>
      ) : (
        <ModeHeader
          color={info.color}
          label={practice ? `${t('tutorial.practiceLabel')} · ${t(info.labelKey)}` : t(info.labelKey)}
          onQuit={() => navigation.goBack()}
          center={<Text style={[styles.progress, { color: colors.text }]}>{index + 1} / {cards.length}</Text>}
          score={scores[0]}
        />
      )}

      <View style={styles.body}>
        {duo && (
          <View style={[styles.turnPill, { backgroundColor: pColor(player) }]}>
            <Text style={styles.turnTxt}>{t('duel.turnOf', { player: pName(player) })}</Text>
          </View>
        )}
        {mode === 'img_epoque' ? (
          <TutorialTarget id="img.round" style={styles.roundWrap}>
            <EpochRound key={card.id} card={card} color={roundColor} onAnswered={onEpoch} onNext={next} nextLabel={nextLabel} />
          </TutorialTarget>
        ) : quiz[index] ? (
          <QuizRound
            key={card.id}
            card={card}
            choices={quiz[index].choices}
            answer={quiz[index].answer}
            eraChoices={quiz[index].eraChoices}
            color={roundColor}
            onAnswered={onQuiz}
            onNext={next}
            nextLabel={nextLabel}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { justifyContent: 'center', alignItems: 'center' },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 8, width: '100%', maxWidth: 620, alignSelf: 'center' },
  progress: { fontSize: 18, fontWeight: '800' },
  roundWrap: { flex: 1 },
  duoHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 2, gap: 8 },
  duoMid: { flex: 1, alignItems: 'center' },
  badge: { borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, minWidth: 84 },
  badgeScore: { fontSize: 18, fontWeight: '800' },
  badgeLbl: { fontSize: 10, fontWeight: '600', letterSpacing: 0.6, marginTop: 2 },
  modeTxt: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  turnPill: { alignSelf: 'center', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5 },
  turnTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  bigBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', paddingHorizontal: 16 },
  ghostBtn: { borderWidth: 1, marginTop: 10 },
  bigBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 15 },
  overline: { fontSize: 12, fontWeight: '800', letterSpacing: 1, marginBottom: 6 },
  finalTitle: { fontSize: 24, fontWeight: '800', marginBottom: 22, textAlign: 'center' },
  finalCard: { borderRadius: 12, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '800', marginTop: 14, textAlign: 'center' },
  emptyBody: { fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 20, textAlign: 'center' },
});
