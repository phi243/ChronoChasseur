import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import ModeHeader from '../components/ModeHeader';
import EmptyState from '../components/EmptyState';
import DuelEnd from '../components/DuelEnd';
import EpochRound, { type EpochResult } from '../components/EpochRound';
import QuizRound, { type QuizResult } from '../components/QuizRound';
import { modeInfo } from '../constants/modes';
import { FAMILY, MUSEUM } from '../constants/eras';
import { Text } from '../ui/Text';
import GameFrame from '../ui/GameFrame';
import Versus from '../ui/Versus';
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

const SOLO_ROUNDS = 10;
const DUO_ROUNDS = 12;
const MIN_ROUNDS = 4;

export default function ImageGameScreen({ route, navigation }: Props) {
  const { colors } = useTheme();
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
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.text} />
        <Text style={[styles.searching, { color: colors.text }]}>{t('gallery.searching')}</Text>
      </View>
    );
  }
  if (cards.length < (practice ? 1 : MIN_ROUNDS)) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState
          title={t('gallery.notEnoughTitle')}
          description={t('gallery.notEnoughBody')}
          ctaLabel={t('common.back')}
          onCtaPress={() => { leavingRef.current = true; navigation.goBack(); }}
        />
      </View>
    );
  }

  if (finishedDuo) {
    const detail = (n: 0 | 1) => t(mode === 'img_quiz' ? 'gallery.duoRecognized' : 'gallery.duoClose', { n: goods[n], total: cards.length / 2 });
    return (
      <DuelEnd
        tint={FAMILY.look}
        label={t(info.labelKey)}
        scores={scores}
        details={[detail(0), detail(1)]}
        onReplay={() => navigation.replace('ImageJeu', { mode, players })}
        onHome={() => navigation.popToTop()}
      />
    );
  }

  const card = cards[index];
  const nextLabel = index + 1 >= cards.length
    ? t('game.seeResults')
    : duo ? t('duo.handTo', { player: pName(player === 1 ? 2 : 1) }) : t('gallery.nextImage');

  return (
    <GameFrame
      light
      tint={MUSEUM.wall}
      header={(
        <>
          <ModeHeader
            light
            label={practice ? `${t('tutorial.practiceLabel')} · ${t(info.labelKey)}` : t(info.labelKey)}
            onQuit={() => navigation.goBack()}
            center={<Text style={styles.progress} maxFontSizeMultiplier={1.25}>{index + 1} / {cards.length}</Text>}
            score={duo ? null : scores[0]}
          />
          {duo && (
            <Versus
              light
              left={{ name: pName(1), score: scores[0], active: player === 1 }}
              right={{ name: pName(2), score: scores[1], active: player === 2 }}
            />
          )}
        </>
      )}
    >
      {mode === 'img_epoque' ? (
        <TutorialTarget id="img.round" style={styles.flex}>
          <EpochRound key={card.id} card={card} onAnswered={onEpoch} onNext={next} nextLabel={nextLabel} />
        </TutorialTarget>
      ) : quiz[index] ? (
        <QuizRound
          key={card.id}
          card={card}
          choices={quiz[index].choices}
          answer={quiz[index].answer}
          eraChoices={quiz[index].eraChoices}
          onAnswered={onQuiz}
          onNext={next}
          nextLabel={nextLabel}
        />
      ) : null}
    </GameFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 14, padding: 24 },
  searching: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  progress: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
