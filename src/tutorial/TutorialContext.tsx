/**
 * Moteur du tutoriel guidé : il met en évidence un élément de l'écran réel et
 * explique à quoi il sert, étape par étape.
 *
 *   - `TutorialProvider` : état de la visite en cours (à la racine de l'app).
 *   - `TutorialTarget id="…"` : enveloppe un élément pour pouvoir le montrer
 *     (sa position est mesurée à la demande, en coordonnées de la fenêtre).
 *   - `TutorialOverlay host="root" | "modal"` : voile sombre percé autour de
 *     l'élément + bulle d'explication. Une fenêtre (Modal) s'affiche au-dessus
 *     du reste de l'app : elle héberge donc son propre calque (`host="modal"`).
 *   - `useTutorial()` : lancer / arrêter une visite, signaler un geste
 *     (« carte posée »…) pour passer à l'étape suivante.
 */
import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, BackHandler, useWindowDimensions,
  type StyleProp, type ViewStyle,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import { markTutorialChapterDone, getTutorialDone } from '../services/settingsService';
import { TOURS, CHAPTERS, type Tour, type TourStep, type HomeTab, type ChapterId } from './tours';

interface Rect { x: number; y: number; w: number; h: number }
type Measure = () => Promise<Rect | null>;

interface Ctx {
  tour: Tour | null;
  index: number;
  step: TourStep | null;
  /** Identifiant de l'étape affichée (change à chaque étape). */
  stepKey: string;
  start: (tourId: string) => void;
  stop: () => void;
  next: () => void;
  signal: (name: string) => void;
  tapped: (targetId: string) => void;
  register: (id: string, m: Measure) => () => void;
  measure: (id: string) => Promise<Rect | null>;
  registerScroller: (fn: (dy: number) => void) => () => void;
  scrollBy: (dy: number) => void;
  /** Incrémenté quand un chapitre est validé (écrans de progression). */
  progressVersion: number;
  /** Valide un chapitre (fin d'entraînement) et prévient le joueur. */
  completeChapter: (id: ChapterId) => Promise<void>;
}

const TutorialCtx = createContext<Ctx | null>(null);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function TutorialProvider({ children }: { children: React.ReactNode }) {
  const t = useT();
  const dialog = useDialog();
  const [state, setState] = useState<{ tourId: string; index: number } | null>(null);
  const [progressVersion, setProgressVersion] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const targets = useRef(new Map<string, Measure>()).current;
  const scrollers = useRef<((dy: number) => void)[]>([]).current;

  const tour = state ? TOURS[state.tourId] ?? null : null;
  const step = tour && state ? tour.steps[state.index] ?? null : null;

  const completeChapter = useCallback(async (id: ChapterId) => {
    const isNew = await markTutorialChapterDone(id).catch(() => false);
    setProgressVersion((v) => v + 1);
    if (isNew) {
      const n = CHAPTERS.filter((ch) => getTutorialDone().includes(ch.id)).length;
      dialog.toast(t('tutorial.chapterDone', { n, total: CHAPTERS.length }));
    }
  }, [dialog, t]);

  const finishTour = useCallback(async (finished: Tour) => {
    if (finished.chapter) await completeChapter(finished.chapter);
  }, [completeChapter]);

  const next = useCallback(() => {
    const cur = stateRef.current;
    if (!cur) return;
    const tr = TOURS[cur.tourId];
    if (!tr || cur.index + 1 >= tr.steps.length) {
      setState(null);
      if (tr) finishTour(tr);
      return;
    }
    setState({ tourId: cur.tourId, index: cur.index + 1 });
  }, [finishTour]);

  const value = useMemo<Ctx>(() => ({
    tour,
    index: state?.index ?? 0,
    step,
    stepKey: state ? `${state.tourId}:${state.index}` : '',
    start: (tourId) => { if (TOURS[tourId]) setState({ tourId, index: 0 }); },
    stop: () => setState(null),
    next,
    signal: (name) => {
      const cur = stateRef.current;
      const s = cur ? TOURS[cur.tourId]?.steps[cur.index] : null;
      if (s?.advance === 'signal' && s.signal === name) next();
    },
    tapped: (targetId) => {
      const cur = stateRef.current;
      const s = cur ? TOURS[cur.tourId]?.steps[cur.index] : null;
      if (s?.advance === 'tap' && s.target === targetId) next();
    },
    register: (id, m) => {
      targets.set(id, m);
      return () => { if (targets.get(id) === m) targets.delete(id); };
    },
    measure: async (id) => {
      const m = targets.get(id);
      return m ? m() : null;
    },
    registerScroller: (fn) => {
      scrollers.push(fn);
      return () => {
        const i = scrollers.lastIndexOf(fn);
        if (i >= 0) scrollers.splice(i, 1);
      };
    },
    scrollBy: (dy) => { scrollers[scrollers.length - 1]?.(dy); },
    progressVersion,
    completeChapter,
  }), [tour, step, state, next, targets, scrollers, progressVersion, completeChapter]);

  return <TutorialCtx.Provider value={value}>{children}</TutorialCtx.Provider>;
}

/** API publique (sans effet hors du fournisseur). */
export function useTutorial() {
  const c = useContext(TutorialCtx);
  return useMemo(() => ({
    active: !!c?.tour,
    tourId: c?.tour?.id ?? null,
    /** Onglet de l'accueil demandé par l'étape en cours. */
    homeTab: (c?.step?.homeTab ?? null) as HomeTab | null,
    progressVersion: c?.progressVersion ?? 0,
    start: (id: string) => c?.start(id),
    stop: () => c?.stop(),
    signal: (name: string) => c?.signal(name),
    completeChapter: (id: ChapterId) => c?.completeChapter(id) ?? Promise.resolve(),
  }), [c]);
}

/** Entraînement : conseils lancés à l'ouverture de l'écran, arrêtés en le quittant. */
export function usePracticeTour(tourId: string, enabled: boolean) {
  const c = useContext(TutorialCtx);
  const cRef = useRef(c);
  cRef.current = c;
  useEffect(() => {
    if (!enabled) return;
    const tm = setTimeout(() => cRef.current?.start(tourId), 600);
    return () => {
      clearTimeout(tm);
      if (cRef.current?.tour?.id === tourId) cRef.current.stop();
    };
  }, [tourId, enabled]);
}

/** Permet au calque de faire défiler l'écran pour montrer un élément hors champ. */
export function useTutorialScroller(fn: (dy: number) => void) {
  const c = useContext(TutorialCtx);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (!c) return;
    return c.registerScroller((dy) => fnRef.current(dy));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.registerScroller]);
}

/** Élément que le tutoriel peut montrer. Toucher l'élément valide une étape « touche ici ». */
export function TutorialTarget({ id, children, style }: {
  id: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useContext(TutorialCtx);
  const ref = useRef<View>(null);
  const register = c?.register;
  useEffect(() => {
    if (!register) return;
    return register(id, () => new Promise<Rect | null>((resolve) => {
      const node = ref.current;
      if (!node) { resolve(null); return; }
      node.measureInWindow((x, y, w, h) => resolve({ x, y, w, h }));
    }));
  }, [register, id]);
  return (
    <View ref={ref} collapsable={false} style={style} onTouchEnd={() => c?.tapped(id)}>
      {children}
    </View>
  );
}

const PAD = 6;
const DIM = 'rgba(10, 12, 20, 0.62)';

/** Voile + bulle de l'étape en cours, si elle appartient à cet hôte. */
export function TutorialOverlay({ host = 'root' }: { host?: 'root' | 'modal' }) {
  const c = useContext(TutorialCtx);
  const { colors } = useTheme();
  const t = useT();
  const { width: W, height: winH } = useWindowDimensions();
  const step = c?.step ?? null;
  const visible = !!step && (step.host ?? 'root') === host;
  const [rect, setRect] = useState<Rect | null>(null);
  const [ready, setReady] = useState(false);
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const [layoutH, setLayoutH] = useState(0);
  const [tipH, setTipH] = useState(150);
  const rootRef = useRef<View>(null);
  const stepKey = c?.stepKey ?? '';
  const H = layoutH || winH;

  /**
   * Position du calque lui-même : elle change si la barre d'état apparaît
   * ou si une fenêtre s'ouvre. On la remesure avec l'élément, à chaque fois.
   */
  const measureOrigin = useCallback(() => new Promise<{ x: number; y: number }>((resolve) => {
    const node = rootRef.current;
    if (!node) { resolve({ x: 0, y: 0 }); return; }
    node.measureInWindow((x, y) => resolve({ x: x || 0, y: y || 0 }));
  }), []);

  const measureBoth = useCallback(async (target: string) => {
    if (!c) return null;
    const [r, o] = await Promise.all([c.measure(target), measureOrigin()]);
    return r && r.w > 0 && r.h > 0 ? { r, o } : null;
  }, [c, measureOrigin]);

  // Mesure de l'élément (il peut apparaître un peu après : on réessaie).
  useEffect(() => {
    if (!visible || !c || !step) return;
    let cancelled = false;
    setReady(false);
    setRect(null);
    (async () => {
      await sleep(60); // le conteneur du calque vient d'apparaître
      if (!step.target) {
        const o = await measureOrigin();
        if (!cancelled) { setOrigin(o); setReady(true); }
        return;
      }
      const deadline = Date.now() + 4000;
      let m: { r: Rect; o: { x: number; y: number } } | null = null;
      while (!cancelled && Date.now() < deadline) {
        m = await measureBoth(step.target);
        if (m) break;
        await sleep(150);
      }
      if (cancelled) return;
      // Élément hors champ : on fait défiler l'écran pour le montrer.
      if (m && host === 'root' && !step.passive) {
        const y = m.r.y - m.o.y;
        const shown = Math.min(m.r.h, H * 0.35);
        if (y < 70 || y + shown > H - 230) {
          c.scrollBy(y - H * 0.22);
          await sleep(420);
          m = (await measureBoth(step.target)) ?? m;
        }
      }
      if (cancelled) return;
      if (m) { setRect(m.r); setOrigin(m.o); }
      setReady(true);
      // Fenêtre ou écran encore en animation : on recale une fois installés.
      for (const delay of [350, 600]) {
        await sleep(delay);
        if (cancelled) return;
        const again = await measureBoth(step.target);
        if (again && !cancelled) { setRect(again.r); setOrigin(again.o); }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, stepKey]);

  // Entraînements : l'élément bouge (carte posée, résultat…) → on suit sa position.
  useEffect(() => {
    if (!visible || !c || !step?.passive || !step.target) return;
    const id = setInterval(() => {
      measureBoth(step.target!).then((m) => {
        if (m) { setRect(m.r); setOrigin(m.o); }
      }).catch(() => {});
    }, 700);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, stepKey]);

  // Retour Android : quitte la visite (hors entraînement, où il met en pause la partie).
  useEffect(() => {
    if (!visible || step?.passive) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { c?.stop(); return true; });
    return () => sub.remove();
  }, [visible, step?.passive, c]);

  if (!visible || !c || !step) return null;

  // Conteneur toujours présent pendant l'étape : sa position sert aux mesures.
  const container = (children?: React.ReactNode) => (
    <View
      ref={rootRef}
      collapsable={false}
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setLayoutH(e.nativeEvent.layout.height)}
    >
      {children}
    </View>
  );
  if (!ready) return container();

  const total = c.tour?.steps.length ?? 1;
  const isLast = c.index + 1 >= total;
  const advance = step.advance ?? 'next';
  const passive = !!step.passive;
  const hole = rect ? {
    x: rect.x - origin.x - PAD,
    y: rect.y - origin.y - PAD,
    w: rect.w + PAD * 2,
    h: rect.h + PAD * 2,
  } : null;

  // Bulle sous l'élément s'il reste la place, sinon au-dessus ; centrée sinon.
  const tipW = Math.min(W - 32, 380);
  let tipTop: number;
  if (!hole) tipTop = passive ? H - tipH - 24 : (H - tipH) / 2;
  else if (passive) {
    // Entraînement : de préférence sous l'élément (la frise, en haut, reste
    // visible) ; au-dessus sinon ; en dernier recours en bas de l'écran.
    const below = hole.y + hole.h + 10;
    const above = hole.y - 10 - tipH;
    if (below + tipH < H - 16) tipTop = below;
    else if (above > 40 && hole.y > H * 0.45) tipTop = above;
    else tipTop = H - tipH - 16;
  } else if (hole.y + hole.h + 12 + tipH < H - 24) tipTop = hole.y + hole.h + 12;
  else if (hole.y - 12 - tipH > 24) tipTop = hole.y - 12 - tipH;
  else tipTop = Math.max(24, H - tipH - 40);

  const tooltip = (
    <View
      onLayout={(e) => setTipH(e.nativeEvent.layout.height)}
      style={[passive ? styles.tipCompact : styles.tip, {
        top: tipTop, left: (W - tipW) / 2, width: tipW,
        backgroundColor: colors.surface, borderColor: colors.primary,
      }]}
    >
      {!passive && (
        <Text style={[styles.counter, { color: colors.primary }]}>
          {t('tutorial.stepOf', { n: c.index + 1, total })}
        </Text>
      )}
      <Text style={[passive ? styles.tipTextCompact : styles.tipText, { color: colors.text }]}>{t(step.textKey)}</Text>
      {advance === 'tap' && (
        <Text style={[styles.hint, { color: colors.textDim }]}>{t('tutorial.tapHint')}</Text>
      )}
      <View style={styles.tipBtns}>
        <TouchableOpacity onPress={c.stop} hitSlop={8} style={styles.quitBtn} accessibilityRole="button">
          <Text style={[styles.quitTxt, { color: colors.textDim }]}>
            {passive ? t('tutorial.hideTips') : t('tutorial.quitTour')}
          </Text>
        </TouchableOpacity>
        {advance === 'next' && (
          <TouchableOpacity
            onPress={c.next}
            style={[passive ? styles.nextBtnCompact : styles.nextBtn, { backgroundColor: colors.primaryFill }]}
            accessibilityRole="button"
          >
            <Text style={styles.nextTxt}>{isLast ? t('tutorial.finish') : t('common.next')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  const ring = hole ? (
    <View
      pointerEvents="none"
      style={[styles.ring, { left: hole.x, top: hole.y, width: hole.w, height: hole.h, borderColor: colors.primary }]}
    />
  ) : null;

  // Entraînement : rien ne bloque la partie, seule la bulle s'affiche.
  if (passive) return container(<>{ring}{tooltip}</>);

  return container(
    <>
      {hole ? (
        <>
          {/* Voile en quatre bandes autour de l'élément : le « trou » reste touchable. */}
          <View style={[styles.dim, { left: 0, top: 0, right: 0, height: Math.max(0, hole.y) }]} />
          <View style={[styles.dim, { left: 0, top: hole.y + hole.h, right: 0, bottom: 0 }]} />
          <View style={[styles.dim, { left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.h }]} />
          <View style={[styles.dim, { left: hole.x + hole.w, top: hole.y, right: 0, height: hole.h }]} />
          {/* Étape « Suivant » : l'élément se montre mais ne se touche pas. */}
          {advance !== 'tap' && (
            <View style={{ position: 'absolute', left: hole.x, top: hole.y, width: hole.w, height: hole.h }} />
          )}
          {ring}
        </>
      ) : (
        <View style={[styles.dim, StyleSheet.absoluteFill]} />
      )}
      {tooltip}
    </>,
  );
}

const styles = StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: DIM },
  ring: { position: 'absolute', borderWidth: 3, borderRadius: 14 },
  tip: {
    position: 'absolute', borderRadius: 16, borderWidth: 2, padding: 14, gap: 8,
    elevation: 24, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  counter: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  tipText: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  // Entraînement : bulle plus discrète, la partie reste visible.
  tipCompact: {
    position: 'absolute', borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: 10, gap: 4,
    elevation: 16, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
  },
  tipTextCompact: { fontSize: 13.5, lineHeight: 19, fontWeight: '600' },
  nextBtnCompact: { borderRadius: 9, paddingVertical: 7, paddingHorizontal: 16 },
  hint: { fontSize: 12, fontStyle: 'italic' },
  tipBtns: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  quitBtn: { paddingVertical: 8, paddingRight: 8 },
  quitTxt: { fontSize: 13, fontWeight: '700' },
  nextBtn: { borderRadius: 10, paddingVertical: 10, paddingHorizontal: 22 },
  nextTxt: { color: '#fff', fontSize: 14, fontWeight: '800' },
});
