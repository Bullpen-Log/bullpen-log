import * as Haptics from 'expo-haptics';
import { GlassContainer, GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useRootNavigationState } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, AppState, Keyboard, Pressable, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type FrameInfo,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette, useTheme, withAlpha } from '~/lib/ui';
import { rpc } from '~/lib/rpc';
import { isPitchRow } from '~/pitch/navigation';
import { Icon } from '~/shell/icon';
import { LOCK_DIM } from '~/shell/locked';
import { canOpen, pushOpen } from '~/shell/release';
import { enabledMotion, glassTapPulse } from '~/shell/glass-feedback';
import { RAIL_LABEL, TAB_MOTION } from '~/shell/tab-bar-motion';
import { useReduceTransparency, useTabReduceMotion } from '~/shell/tab-motion-preference';
import { sinkerBarCompact, sinkerDockProgress, sinkerLessonDock, sinkerLessonHeld, sinkerLessonLift, sinkerTabLift, useSystemTabs } from '~/shell/tab-bar-compact';
import { TAB_GLYPH, tabColors } from '~/shell/tab-bar';
import {
  DOCK,
  DOCK_HOLD,
  DOCK_MOTION,
  DOCK_SETTLE,
  dockAcceptsInput,
  dockBarTakesTouches,
  dockCellCenter,
  dockDiscRect,
  dockDiscShape,
  dockFingerPull,
  dockInnerScale,
  dockBase,
  dockFeedback,
  dockFrame,
  dockGeometry,
  dockHitFrame,
  dockLabel,
  dockHint,
  dockMorphTarget,
  dockAbove,
  dockPresentation,
  dockPressTarget,
  mix,
  stackOf,
  type DockGeometry,
  type DockPresentation,
  type DockRoute,
} from './dock-model';
import { lessonClockStep, lessonDockFrame, lessonGoal, lessonHeldLift, lessonOwnsKeyboard, lessonRail } from './dock-lesson';
import { dockSlotOf, setDockBarTouchable, setDockHeld, setLessonMoving, useDockShell, useDockSlotVersion, useLessonAnchor, type DockTab } from './dock-store';
import { activationLive, candidateOf, clearStagedAttach, snapActivation, stageCoachAttach, type DockLive } from './attach-store';
import { uxCopy } from './i18n-ux';
import { toast } from '~/shell/toast';
import { prefetchCoachChat } from './chat-cache';
import { devCoachFixture } from './chat-fixture';
import { CoachMark } from './coach-mark';
import { useAppCoachLocale } from '~/lib/app-language';
import { noteCoachLaunch, onCoachReceived, setCoachSourceProvider } from './surface-model';

/**
 * AI 코치 하단 버튼 — 뿌리 화면 묶음(_layout.tsx) 위에 한 번만 붙어 화면이 바뀌어도 살아 있다(2026-12-06 작업 지시).
 * 하단바가 보이는 탭 화면: 하단바 오른쪽 끝 옆(8pt 사이)의 52pt 유리 동그라미(S 하나만, 2026-12-07 R3). 하단바 없는 상세 화면: 하단바 유리가 오른쪽으로
 * 모여 그 동그라미와 하나가 된다. 돌아오면 같은 움직임을 거꾸로 — 유리가 왼쪽으로 펴지며 하단바가 되고 그 탭의 선택이 돌아온다.
 * 코치 창이 위에 떠 있는 동안에도 밑 화면의 모양 그대로 둔다(창이 덮고 있다) — 창이 닫혀 비켜나는 장면에 이미 제자리에 보인다.
 *
 * UIKit은 실제 탭 막대가 진행 값 p를 따라 움직인다. 나머지 하단바만 전환 중 이 층에서 대신 그린다.
 */

const AnimatedGlass = Animated.createAnimatedComponent(GlassView);
/** S artwork drawn at the largest painted size (62 pt) and scaled down uniformly */
const MARK = DOCK.barHeight;
/** Ghost tab artwork box (glyph 26 pt centered) */
const GHOST_ITEM = 44;
const EASE = Easing.bezier(...DOCK_MOTION.ease);
const EASE_OUT = Easing.out(Easing.quad);
const EASE_IN_OUT = Easing.inOut(Easing.quad);

/** S 가 받아 주는 흔들림 — 한 번 되튀고 0 에 선다(dock-model DOCK_SETTLE). 움직이는 줄(UI)에서도 부른다 */
function settleTo(steps: readonly { squash: number; ms: number }[]) {
  'worklet';
  const a = steps.map((x, i) => withTiming(x.squash, { ...enabledMotion, duration: x.ms, easing: i === 0 ? EASE_OUT : EASE_IN_OUT }));
  return withSequence(ReduceMotion.Never, ...a);
}
/** Deform along the finger vector without rotating the S artwork. */
function fingerTransform(x: number, y: number, pulse: number) {
  'worklet';
  const angle = Math.atan2(y, x);
  const stretch = Math.hypot(x, y) * 0.014;
  return [
    { translateX: x }, { translateY: y },
    { rotate: `${angle}rad` as const }, { scaleX: 1 + stretch }, { scaleY: 1 / (1 + stretch) }, { rotate: `${-angle}rad` as const },
    { scaleX: 1 + (1 - pulse) * 0.65 }, { scaleY: pulse },
  ];
}
type InboxStatus = { owner: string; active: boolean; unread: number };
/** 마지막으로 읽은 상태 — 버튼을 창 앞으로 옮겨 다시 붙일 때(dockAbove) 첫 누름이 서버 답을 기다리지 않게. 계정이 다르면 쓰지 않는다(mine) */
let lastStatus: InboxStatus | null = null;

function useKeyboardShown(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () => setOn(true));
    const hide = Keyboard.addListener('keyboardWillHide', () => setOn(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return on;
}

/** 뿌리 화면 묶음(쌓인 화면 차례) — 맨 위가 창이면 그 밑 화면이 버튼 모양을 정한다(dock-model dockBase) */
export function useDockStack(): DockRoute[] {
  const state = useRootNavigationState();
  return useMemo(() => stackOf(state), [state]);
}

export function CoachDock() {
  const stack = useDockStack();
  const shell = useDockShell();
  const { base, top } = dockBase(stack);
  const onShell = base?.name === 'index' && top?.name === 'index';
  /*
   * 레슨 질문을 쓰는 동안의 자판은 버튼을 숨기지 않는다 — S 가 질문 칸과 함께 오르고, 칸을 떠날 때도 그 자판이 다 내려갈 때까지 보이는 채로 돌아온다(dock-lesson.ts).
   * 레슨 위에 쌓인 화면 · 다른 칸의 자판은 예전대로 숨긴다
   */
  const anchored = useLessonAnchor() !== null;
  const up = useKeyboardShown();
  const [fromField, setFromField] = useState(false);
  const inField = lessonOwnsKeyboard(fromField, { up, anchored, onShell });
  if (inField !== fromField) setFromField(inField);
  const keyboard = up && !inField;
  /* 화면이 정한 자리가 바뀌면 다시 그린다 */
  useDockSlotVersion();
  /* 같은 화면에서 설문만 열리거나 닫혀도 표시 판정이 바뀐다. 컴파일러가 이전 판정을 재사용하지 않도록 현재 자리 값을 직접 넘긴다. */
  const slot = base ? dockSlotOf(base.key) : null;
  const raw = dockPresentation({ ...shell, stack, keyboard, slotOf: () => slot });

  /*
   * 셸 화면에서 하단바가 잠깐 꺼지는 것(웹 화면이 바뀌는 동안 · 불러오는 중)으로는 접지 않는다 — DOCK.hideDelayMs 넘게 꺼져 있을 때만.
   * 다른 까닭(자판 · 창 · 다른 화면)은 바로 따른다.
   */
  const [shown, setShown] = useState<DockPresentation>(raw);
  const soft = raw !== shown && raw !== 'bar' && shown === 'bar' && onShell && shell.ready && !keyboard;
  if (raw !== shown && !soft) setShown(raw);
  useEffect(() => {
    if (!soft) return;
    const t = setTimeout(() => setShown(raw), DOCK.hideDelayMs);
    return () => clearTimeout(t);
  }, [soft, raw]);

  const above = dockAbove(stack);
  const surface = (
    <DockSurface
      shown={shown}
      interactive={dockAcceptsInput(shown, top)}
      routeKey={`${base?.key ?? ''}/${top?.key ?? ''}`}
      topKey={top?.key ?? null}
      slot={slot && slot !== 'hidden' ? slot : null}
    />
  );
  /* 창 안에 쌓인 화면이면 창보다 앞에(app/_layout.tsx 의 알림 글과 같은 길) — 버튼은 늘 하나다. 화면 읽기를 가두지 않는다 */
  return above ? <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>{surface}</FullWindowOverlay> : surface;
}

function DockSurface({ shown, interactive, routeKey, topKey, slot }: {
  shown: DockPresentation;
  interactive: boolean;
  routeKey: string;
  topKey: string | null;
  slot: { left: number; bottom: number } | null;
}) {
  /* 소리 내어 읽는 이름 · 힌트는 앱 언어로(감사 26) */
  const appLocale = useAppCoachLocale();
  const shell = useDockShell();
  const c = usePalette();
  const theme = useTheme();
  const inset = useSafeAreaInsets();
  const { width: win, height: windowHeight } = useWindowDimensions();
  // All dock layers share the raised bottom edge. Slots report full-window coordinates.
  const winH = windowHeight - TAB_MOTION.bottomRaise;
  const geo = dockGeometry(win, inset, shell.tabs.length || 4, isPitchRow(shell.tabs));
  const reduceMotion = useTabReduceMotion();
  const feedback = dockFeedback(shown, reduceMotion);
  const reduceTransparency = useReduceTransparency();
  const glass = isLiquidGlassAvailable() && !reduceTransparency;
  const col = tabColors(theme, c.sky, c.muted);

  /*
   * 동그라미 자리 — 기본은 하단바 왼쪽 끝 · 홈 막대 자리 위, 화면이 칸을 정하면 그 칸(영상 비교 도구 줄 왼쪽). 동그라미끼리 화면이 바뀌면
   * 그 자리로 미끄러진다(하단바 없는 화면끼리는 동그라미가 그대로 남는다). 숨어 있을 때는 바로 옮겨 둔다
   */
  const targetLeft = slot?.left ?? geo.circleLeft;
  const targetBottom = slot ? slot.bottom - TAB_MOTION.bottomRaise : geo.circleBottom;
  const cLeft = useSharedValue(targetLeft);
  const cBottom = useSharedValue(targetBottom);
  useEffect(() => {
    if (shown === 'hidden' || reduceMotion) {
      cLeft.set(targetLeft);
      cBottom.set(targetBottom);
      return;
    }
    cLeft.set(withTiming(targetLeft, { ...enabledMotion, duration: DOCK_MOTION.slideMs, easing: EASE }));
    cBottom.set(withTiming(targetBottom, { ...enabledMotion, duration: DOCK_MOTION.slideMs, easing: EASE }));
  }, [targetLeft, targetBottom, shown, reduceMotion, cLeft, cBottom]);

  /* 0 = 하단바, 1 = 동그라미 */
  const p = sinkerDockProgress;
  const systemTabs = useSystemTabs();
  /*
   * 레슨(PITCH-FOUR-02-R1) — 이 S 하나가 질문 칸 왼쪽으로 옮겨 가고, 떠나거나 상세가 질문 칸을 덮으면 돌아온다. 진행 값 t 는 지금 자리에서 이어져
   * 연타에도 튀지 않고, 시계가 아니라 그려진 장면마다 나아가(lessonClockStep) 무거운 화면을 붙이는 동안에도 건너뛰지 않는다.
   * 자리를 재기 전에는 움직이지 않고, 숨어 있다 나타나거나 움직임 줄이기면 끝 자리에 바로 선다. 레슨 안에서는 그림뿐이다 — 누르는 자리 · 화면 읽기 ·
   * 안 읽은 수를 두지 않고, 여기서 AI 를 부르거나 대화를 열지 않는다.
   */
  const anchor = useLessonAnchor();
  const t = sinkerLessonDock;
  const anchorX = useSharedValue(anchor?.x ?? 0);
  const anchorY = useSharedValue(anchor?.y ?? 0);
  useEffect(() => {
    if (!anchor) return;
    anchorX.set(anchor.x);
    anchorY.set(anchor.y);
  }, [anchor, anchorX, anchorY]);
  const lessonTo = lessonGoal({ lesson: shell.lesson, shown, anchored: anchor !== null });
  /* 오가는 중 — 목적지가 바뀌는 그 그림부터 다 닿을 때까지. S 가 하단바 옆에 다 돌아와 선 뒤에만(home) 코치를 누를 수 있다 */
  const [toward, setToward] = useState(lessonTo);
  const [travelling, setTravelling] = useState(false);
  if (toward !== lessonTo && lessonTo !== null) {
    setToward(lessonTo);
    setTravelling(true);
  }
  const home = lessonTo !== 1 && !travelling;
  const lessonEnd = useSharedValue<0 | 1>(0);
  /* 지금 달리는 번호(0 = 선 상태) — 새 목적지는 늘 앞의 것을 대신한다. 이미 그 자리여도 새 번호로 바꿔 옛 움직임이 남지 않게 */
  const lessonRun = useSharedValue(0);
  const lessonRunId = useRef(0);
  /* 오가는 동안 S 가 딛는 높이(dock-lesson.ts lessonHeldLift) — null 이면 질문 칸과 같은 높이. 떠날 때의 값은 질문 칸이 자판을 내리기 전에 잡아 둔다 */
  const heldLift = sinkerLessonHeld;
  const arrive = useCallback((id: number) => {
    if (id === lessonRunId.current) setTravelling(false);
  }, []);
  const lessonClock = useFrameCallback(
    useCallback(
      ({ timeSincePreviousFrame }: FrameInfo) => {
        'worklet';
        const id = lessonRun.get();
        if (id === 0) return;
        const to = lessonEnd.get();
        const now = t.get();
        const live = sinkerLessonLift.get();
        const held = heldLift.get();
        const next = lessonClockStep(now, to, timeSincePreviousFrame, held ?? live);
        const lift = lessonHeldLift(held, live, to, timeSincePreviousFrame);
        t.set(next);
        /* 질문 칸에 닿아도 높이가 다 맞아야 선 것이다 */
        const there = next === to && (to === 0 || lift === null);
        heldLift.set(there ? null : lift);
        if (!there) return;
        lessonRun.set(0);
        runOnJS(arrive)(id);
      },
      [lessonRun, lessonEnd, heldLift, t, arrive]
    ),
    false
  );
  useEffect(() => {
    lessonClock.setActive(travelling);
    setLessonMoving(travelling);
    return () => setLessonMoving(false);
  }, [lessonClock, travelling]);
  const lessonFrom = useRef<DockPresentation>('hidden');
  useEffect(() => {
    const appeared = lessonFrom.current === 'hidden';
    lessonFrom.current = shown;
    if (lessonTo === null) return;
    const id = ++lessonRunId.current;
    lessonEnd.set(lessonTo);
    if (reduceMotion || shown === 'hidden' || appeared) {
      lessonRun.set(0);
      heldLift.set(null);
      t.set(lessonTo);
      setTravelling(false);
      return;
    }
    lessonRun.set(id);
  }, [lessonTo, shown, reduceMotion, t, lessonEnd, lessonRun, heldLift]);
  useEffect(() => () => {
    lessonRun.set(0);
    heldLift.set(null);
    t.set(0);
  }, [t, lessonRun, heldLift]);
  /* 지금 가는 모양 — S 를 누르는 자리는 움직이는 S 가 아니라 여기(dock-model dockHitFrame) */
  const goal = useSharedValue<0 | 1>(shown === 'circle' ? 1 : 0);
  const glyphIn = useSharedValue(shown === 'hidden' ? 0 : 1);
  /* S 동그라미가 받아 주는 흔들림(pt, dock-model DOCK_SETTLE) · 길게 누르기 크기(DOCK_HOLD) · 움직임 줄이기의 반짝임 */
  const sq = useSharedValue(0);
  const hs = useSharedValue(1);
  const hl = useSharedValue(0);
  const pulse = useSharedValue(1);
  const pullX = useSharedValue(0);
  const pullY = useSharedValue(0);
  /*
   * 대신 그리는 유리 알약 · 칸 그림을 붙일까(접히고 펴지는 동안만) — 보이던 하단바 ↔ 동그라미로 바뀌는 그 그림에서 정하고, 움직임이 끝나면 뗀다
   */
  const [seen, setSeen] = useState<DockPresentation>(shown);
  const [morphing, setMorphing] = useState(false);
  if (seen !== shown) {
    setSeen(shown);
    setMorphing(dockMorphTarget(seen, shown) !== null && !reduceMotion);
  }
  const last = useRef<DockPresentation>(shown);
  const runId = useRef(0);

  const settle = useCallback((id: number, target: 0 | 1) => {
    if (id !== runId.current) return;
    if (target === 1) {
      setMorphing(false);
      return;
    }
    /* 진짜 하단바를 먼저 보이고, 그다음 장면에 대신 그린 알약을 뗀다 — 두 면 사이에 빈 장면이 없게 */
    setDockHeld(false);
    setDockBarTouchable(false);
    requestAnimationFrame(() => requestAnimationFrame(() => id === runId.current && setMorphing(false)));
  }, []);

  useEffect(() => {
    const from = last.current;
    last.current = shown;
    const id = ++runId.current;
    if (shown === 'hidden') {
      cancelAnimation(p);
      p.set(0);
      cancelAnimation(sq);
      sq.set(0);
      setDockHeld(false);
      setDockBarTouchable(false);
      glyphIn.set(0);
      return;
    }
    const target = dockMorphTarget(from, shown);
    if (from === 'hidden' || target === null || reduceMotion) {
      /* 숨어 있다 나타남 · 움직임 줄이기 — 끝 모양으로 바로, S 만 살짝 */
      cancelAnimation(p);
      sq.set(0);
      setMorphing(false);
      p.set(shown === 'circle' ? 1 : 0);
      goal.set(shown === 'circle' ? 1 : 0);
      setDockHeld(shown === 'circle');
      setDockBarTouchable(false);
      glyphIn.set(reduceMotion || from !== 'hidden' ? 1 : withTiming(1, { ...enabledMotion, duration: DOCK_MOTION.glyphInMs }));
      return;
    }
    /* 하단바 ↔ 동그라미 — 하나의 진행 값을 지금 자리에서 목표로(끊겨도 거기서 되돌아간다) */
    setDockHeld(true);
    /* 펼치는 동안 누른 탭은 숨은 진짜 하단바가 받는다 — 지나가는 S 가 아니라(돌아오며 홈 탭을 누르면 코치가 열리던 것) */
    setDockBarTouchable(dockBarTakesTouches(target));
    goal.set(target);
    glyphIn.set(1);
    /*
     * R4: 접힘은 유리가 모이는 415ms 뒤에 S 가 한 번 받아 준다(DOCK_SETTLE.gather, 합 560). 펼침은 다 접힌 동그라미에서 시작할 때 S 왼쪽이 먼저
     * 늘어나고(stretch) 그 끝에서 알약이 빠져나간다. 도중에 되돌리면 흔들림은 짧게 0 으로 — 되풀이하지 않는다
     */
    /*
     * 시작은 화면이 실제로 다시 그려지는 다음 장면까지 미룬다(평소 2장면 ≈ 33ms) — 영상 비교를 붙이고 뗄 때 기기 화면이 0.07~0.21초 멈추는데,
     * 그 전에 시작하면 멈춘 동안 시간이 흘러 풀리는 순간 하단바가 이미 반쯤 접혀 있었다(2026-12-07 R4 녹화). 그동안은 시작 모양 그대로 서 있다
     */
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        if (id !== runId.current) return;
        const fromP = p.get();
        cancelAnimation(sq);
        sq.set(target === 0 && fromP > 0.9 ? settleTo(DOCK_SETTLE.stretch) : withTiming(0, { ...enabledMotion, duration: 80 }));
        const span = target === 1 ? DOCK_MOTION.gatherMs : DOCK_MOTION.expandMs;
        const left = Math.abs(target - fromP);
        p.set(
          withTiming(target, { ...enabledMotion, duration: Math.max(80, span * left), easing: EASE }, (done) => {
            if (!done) return;
            if (target === 1) sq.set(settleTo(DOCK_SETTLE.gather));
            runOnJS(settle)(id, target);
          })
        );
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [shown, reduceMotion, p, goal, glyphIn, sq, settle]);

  useEffect(
    () => () => {
      cancelAnimation(p);
      p.set(0);
      setDockHeld(false);
      setDockBarTouchable(false);
    },
    [p]
  );

  /*
   * 안 읽은 메시지 · 코치를 시작했나 — 계정마다, 보일 때만 30초마다 · 앱이 앞으로 올 때 · 화면이 바뀔 때(코치 창을 닫을 때 포함).
   * 버튼이 보이고 숨는 것은 이것을 기다리지 않는다(창이 비킨 장면에 곧바로 — R3)
   */
  const [status, setStatus] = useState<InboxStatus | null>(() => lastStatus);
  const owner = shell.owner;
  useEffect(() => {
    if (!interactive || !owner) return;
    let live = true;
    let seq = 0;
    const refresh = () => {
      if (AppState.currentState !== 'active') return;
      const n = ++seq;
      void rpc<{ active: boolean; unread: number }>('coach-chat.loadCoachInboxStatus')
        .then((v) => {
          if (live && n === seq) setStatus((lastStatus = { owner, active: v.active, unread: v.unread }));
          /* 대화를 미리 읽어 둔다(읽기만) — 비었으면 창을 낮게 열고, 열자마자 대화를 그린다(coach/chat-cache.ts) */
          if (live && v.active) prefetchCoachChat(owner);
        })
        .catch(() => {});
    };
    refresh();
    const sub = AppState.addEventListener('change', refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      live = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [interactive, owner, routeKey]);
  const mine = status && status.owner === owner ? status : null;
  const unread = mine?.unread ?? 0;

  /*
   * 지금 보이는 S 자리(창 좌표) — 코치 창이 여기서 자라고(누를 때 적는다) 닫힐 때 다시 물어 여기로 돌아간다(surface-model).
   * 접히고 펴지는 도중이면 그 순간 보이는 자리. 숨었으면 없다(그때 창은 보통 시트처럼)
   */
  const live = useRef({ shown, geo, targetLeft, targetBottom, winH });
  useEffect(() => {
    live.current = { shown, geo, targetLeft, targetBottom, winH };
  });
  const sourceRect = useCallback(() => {
    const l = live.current;
    /* 질문 칸 안의 S 에서는 코치 창이 자라지 않는다 — 보통 시트로 */
    if (l.shown === 'hidden' || t.get() > 0) return null;
    const f = dockFrame(p.get(), { ...l.geo, circleLeft: cLeft.get(), circleBottom: cBottom.get() }, sinkerBarCompact.get(), systemTabs);
    return dockDiscRect(f.disc, l.winH);
  }, [p, t, cLeft, cBottom, systemTabs]);
  useEffect(() => setCoachSourceProvider(sourceRect), [sourceRect]);

  /* 창이 S 로 돌아와 닿으면 S 가 한 번 받아 주고(눌림 · 되튐) 선다. 화면 읽기를 쓰면 손가락 자리를 S 로 돌려준다 */
  const hitRef = useRef<ComponentRef<typeof View>>(null);
  useEffect(
    () =>
      onCoachReceived(() => {
        if (!interactive || live.current.shown === 'hidden') return;
        if (live.current.shown === 'circle' && !reduceMotion) {
          cancelAnimation(sq);
          sq.set(settleTo(DOCK_SETTLE.receive));
        }
        void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
          if (on && hitRef.current) AccessibilityInfo.sendAccessibilityEvent(hitRef.current, 'focus');
        });
      }),
    [interactive, reduceMotion, sq]
  );

  /* 잇달아 누르기 · 접히는 도중 누르기로 코치가 두 번 열리지 않게 — 한 번 열면 0.9초 동안 다시 열지 않는다(화면 묶음 쪽 겹침 막기는 _layout useSinglePush) */
  const lastOpen = useRef(0);
  /* 누름 번호와 지금 상태(R2) — 상태를 묻고 기다린 뒤 '같은 누름 · 같은 계정 · 화면 · 탭, 단추가 보이고 살아 있나'를 이것으로 다시 본다 */
  const activation = useRef(0);
  const inputPresentation = interactive ? shown : 'hidden';
  const dockNow = useRef<DockLive>({ owner, route: topKey, tab: shell.active, shown: inputPresentation, alive: true });
  useEffect(() => {
    dockNow.current = { owner, route: topKey, tab: shell.active, shown: inputPresentation, alive: true };
  });
  useEffect(
    () => () => {
      dockNow.current = { ...dockNow.current, alive: false };
    },
    []
  );
  const open = async () => {
    if (!interactive || !home) return;
    const now = Date.now();
    if (now - lastOpen.current < 900) return;
    lastOpen.current = now;
    if (feedback.stretch) pulse.set(glassTapPulse());
    void Haptics.selectionAsync();
    /* 누른 그 순간을 찍는다 — 계정 · 맨 위 화면 · 탭 · 그 화면이 알린 후보(UX-135 4 · R2). 지난 누름이 찍어 둔 칩은 버린다 */
    const act = snapActivation(++activation.current, owner, topKey, shell.active);
    clearStagedAttach();
    /* 개발 빌드의 시험 대화(chat-fixture) — 서버를 부르지 않는다 */
    const fixture = devCoachFixture();
    let current: { active: boolean } | null = fixture ? { active: true } : mine;
    if (!current) {
      try {
        current = await rpc<{ active: boolean; unread: number }>('coach-chat.loadCoachInboxStatus');
      } catch {
        /* 상태를 못 읽었다(연결 끊김) — 코치를 시작하지 않은 사람으로 보지 않는다(시작 화면으로 보내지 않음). 다시 눌러 달라고만(C04) */
        if (activationLive(act, activation.current, dockNow.current)) toast(uxCopy(appLocale).dockOffline, 'error');
        return;
      }
    }
    /* 기다리는 사이 더 새 누름 · 계정 · 화면 · 탭이 바뀌었거나 단추가 숨거나 사라졌다 — 이 누름은 아무것도 하지 않는다 */
    if (!activationLive(act, activation.current, dockNow.current)) return;
    if (current?.active) {
      const allowed = canOpen('/coach-chat');
      if (allowed) {
        const r = sourceRect();
        if (r) noteCoachLaunch(r, Date.now());
      }
      /* 코치 대화를 열 수 있을 때만, 누른 그 순간의 후보가 아직 그 화면에 그대로일 때만 칩으로(그 계정 것으로) */
      stageCoachAttach(act.owner, allowed && !fixture ? candidateOf(act) : null);
      return pushOpen(fixture ? `/coach-chat?fixture=${fixture}` : '/coach-chat');
    }
    /* 아직 시작 전 — 셸에서는 코치 탭(소개 · 시작), 상세 화면에서는 그 화면을 두고 시작 화면을 연다 */
    if (shown === 'bar' && shell.openCoachTab) return shell.openCoachTab();
    pushOpen('/coach-start');
  };
  /*
   * 손을 뗄 때 지금 모양으로 다시 가른다 — 뒤로 간 바로 그 순간에는 누르는 자리가 아직 옛 동그라미 자리(홈 탭 칸과 겹침)라 홈 탭 누름이 S 에 잡혔다.
   * 지금 S 자리면 코치, 돌아온 하단바의 칸이면 그 칸(이미 그 칸이면 그대로), 그 밖은 아무 일도 하지 않는다
   */
  const press = (x: number, y: number) => {
    /* 좌표가 없는 누름(보조 기기 등)은 그대로 코치 */
    if (!Number.isFinite(x) || !Number.isFinite(y)) return void open();
    const hit = dockPressTarget({ x, y }, shown, { ...geo, circleLeft: targetLeft, circleBottom: targetBottom }, winH, shell.tabs.length, 8, sinkerBarCompact.get(), systemTabs, p.get(), sinkerTabLift.get(), t.get());
    if (hit.kind === 'coach') return void open();
    if (hit.kind === 'tab') {
      const t = shell.tabs[hit.index];
      if (t && t.href !== shell.active) shell.pressTab?.(t.href);
    }
  };

  // Pin a returning UIKit tap to the icon under the finger at touch-down. The rail
  // can travel several cells before release. Never forward a rail touch to Coach.
  const returnTap = useRef<{ href: string; owner: string | null; route: string } | null>(null);
  const captureReturn = ({ nativeEvent: e }: GestureResponderEvent) => {
    returnTap.current = null;
    if (!systemTabs || e.touches.length !== 1) return;
    const hit = dockPressTarget({ x: e.pageX, y: e.pageY }, 'bar', geo, winH, shell.tabs.length, 0,
      sinkerBarCompact.get(), true, p.get(), sinkerTabLift.get(), t.get());
    const tab = hit.kind === 'tab' ? shell.tabs[hit.index] : null;
    if (tab) returnTap.current = { href: tab.href, owner: shell.owner, route: routeKey };
  };

  /*
   * 길게 누르기(R4 사용자 추가) — 누르는 순간 살짝 들리고(하단바 유리 들림 140ms), 250ms 넘게 가만히 누르면 테두리가 108% 로 부풀었다 104% 에
   * 머문다. 놓으면 한 번 작게 되튀며 제자리. 길게 누른 것은 아무것도 열지 않는다(Pressable 이 onLongPress 뒤에는 onPress 를 부르지 않는다).
   * 손가락이 밖으로 나가거나 · 취소되거나 · 화면이 바뀌거나 · 접히고 펴지기 시작하면 바로 제자리(커진 채 남지 않게).
   * 움직임 줄이기: 커지지 않고 가장자리만 잠깐 밝아진다.
   */
  const holding = useRef<'press' | 'hold' | null>(null);
  /* Hit frame side (62 pt beside the rail, 52 pt as a circle) — the finger pull is measured from its center */
  const hitSize = useRef<number>(DOCK.button);
  const finger = useRef({ x: 0, y: 0 });
  const suppressOpen = useRef(false);
  const touchStart = useRef({ x: 0, y: 0 });
  const trackFinger = (event: GestureResponderEvent) => {
    const e = event.nativeEvent;
    // The Pressable never deforms. Its local coordinates are stable while the glass moves.
    finger.current = dockFingerPull(e.locationX - hitSize.current / 2, e.locationY - hitSize.current / 2);
    if (e.touches.length > 1 || Math.hypot(e.pageX - touchStart.current.x, e.pageY - touchStart.current.y) > 10) {
      suppressOpen.current = true;
    }
    if (holding.current !== 'hold' || !feedback.stretch || e.touches.length > 1) return;
    pullX.set(withSpring(finger.current.x, { ...TAB_MOTION.followSpring, ...enabledMotion }));
    pullY.set(withSpring(finger.current.y, { ...TAB_MOTION.followSpring, ...enabledMotion }));
  };
  const restorePull = useCallback(() => {
    pullX.set(!feedback.stretch ? 0 : withSpring(0, { ...TAB_MOTION.releaseSpring, ...enabledMotion }));
    pullY.set(!feedback.stretch ? 0 : withSpring(0, { ...TAB_MOTION.releaseSpring, ...enabledMotion }));
  }, [pullX, pullY, feedback.stretch]);
  const resetHold = useCallback(() => {
    holding.current = null;
    suppressOpen.current = true;
    restorePull();
    hl.set(0);
    hs.set(!feedback.stretch ? 1 : withTiming(1, { ...enabledMotion, duration: 140, easing: EASE_OUT }));
  }, [hs, hl, feedback.stretch, restorePull]);
  useEffect(() => {
    hl.set(0);
    if (!feedback.stretch) {
      hs.set(1);
      pulse.set(1);
      pullX.set(0);
      pullY.set(0);
    }
  }, [feedback.stretch, shown, hl, hs, pulse, pullX, pullY]);
  useEffect(() => {
    if (holding.current) resetHold();
  }, [shown, routeKey, morphing, resetHold]);
  const pressIn = (event: GestureResponderEvent) => {
    if (morphing || shown === 'hidden') return;
    holding.current = 'press';
    const { locationX, locationY } = event.nativeEvent;
    finger.current = dockFingerPull(locationX - hitSize.current / 2, locationY - hitSize.current / 2);
    if (feedback.glow) hl.set(withTiming(0.55, { duration: 70, reduceMotion: ReduceMotion.Never }));
    if (feedback.stretch) hs.set(withTiming(DOCK_HOLD.lift, { ...enabledMotion, duration: DOCK_HOLD.liftMs, easing: EASE_OUT }));
  };
  const longPress = () => {
    if (holding.current !== 'press') return;
    holding.current = 'hold';
    suppressOpen.current = true;
    if (!feedback.stretch) {
      hl.set(withTiming(1, { duration: 90, reduceMotion: ReduceMotion.Never }));
      return;
    }
    pullX.set(withSpring(finger.current.x, { ...TAB_MOTION.followSpring, ...enabledMotion }));
    pullY.set(withSpring(finger.current.y, { ...TAB_MOTION.followSpring, ...enabledMotion }));
    hs.set(
      withSequence(
        ReduceMotion.Never,
        withTiming(DOCK_HOLD.peak, { ...enabledMotion, duration: DOCK_HOLD.swellMs, easing: EASE_OUT }),
        withTiming(DOCK_HOLD.rest, { ...enabledMotion, duration: DOCK_HOLD.restMs, easing: EASE_IN_OUT })
      )
    );
  };
  const pressOut = () => {
    const was = holding.current;
    holding.current = null;
    restorePull();
    if (!feedback.stretch) {
      hl.set(withTiming(0, { duration: 140, reduceMotion: ReduceMotion.Never }));
      return;
    }
    if (was === 'hold') {
      const [a, b] = DOCK_HOLD.release;
      hs.set(withSequence(ReduceMotion.Never, withTiming(a.scale, { ...enabledMotion, duration: a.ms, easing: EASE_OUT }), withTiming(b.scale, { ...enabledMotion, duration: b.ms, easing: EASE_IN_OUT })));
    } else {
      hs.set(withTiming(1, { ...enabledMotion, duration: 120, easing: EASE_OUT }));
    }
  };

  /* 지금 S 가 있는 칸 — 하단바 옆 · 동그라미 자리(p)에서 레슨 질문 칸(t)까지 한 식으로. 그림 · 유리 · 그림자가 모두 이것을 읽는다 */
  const disc = useDerivedValue(() => {
    const f = dockFrame(p.value, { ...geo, circleLeft: cLeft.value, circleBottom: cBottom.value }, sinkerBarCompact.value, systemTabs);
    return lessonDockFrame(t.value, f.disc, { x: anchorX.value, y: anchorY.value }, winH, heldLift.value ?? sinkerLessonLift.value);
  });
  const badgeStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, t.value * 4) }));
  /* 그림자 · 가장자리 빛 · 유리 · 불투명 대체가 모두 이 한 모양(흔들림 squash · 길게 누르기 크기)을 쓴다 */
  const discStyle = useAnimatedStyle(() => {
    const d = dockDiscShape(disc.value, sq.value);
    return { left: d.left, bottom: d.bottom, width: d.width, height: d.height, transform: [...fingerTransform(pullX.value, pullY.value, pulse.value), { scale: hs.value }] };
  });
  /* S 그림 자리는 흔들리지 않는 기준 칸 — 바깥 겹(테두리)만 눌리고 부풀고, 안쪽 S 는 거의 그대로 서 있다(coach-mark.tsx) */
  /*
   * The S artwork stays isotropic (SINKER-TAB-GLASS r1): the frame only translates with the finger pull, the art scales
   * uniformly with the painted disc (62 pt beside the rail at any scroll position, 56 pt circle), and only the outer glass ring
   * takes the anisotropic stretch, tap pulse and squash. The inner S layer keeps a uniform scale.
   */
  const markFrame = useAnimatedStyle(() => {
    const d = disc.value;
    return { left: d.left, bottom: d.bottom, width: d.size, height: d.size, transform: [{ translateX: pullX.value }, { translateY: pullY.value }] };
  });
  const markScale = useAnimatedStyle(() => {
    return { transform: [{ scale: disc.value.size / MARK }] };
  });
  const markOuter = useAnimatedStyle(() => {
    /* The squash is in screen points on the glass disc; the ring is drawn at MARK and scaled to the disc, so convert q into artwork points */
    const size = disc.value.size;
    const q = (sq.value * MARK) / Math.max(1, size);
    const h = hs.value;
    const stretch = fingerTransform(pullX.value, pullY.value, pulse.value).slice(2);
    return {
      transform: [
        ...stretch,
        { translateX: q / 2 },
        { scaleX: ((MARK - q) / MARK) * h },
        { scaleY: ((MARK + q * DOCK_SETTLE.bulge) / MARK) * h },
      ],
    };
  });
  const markInner = useAnimatedStyle(() => ({ transform: [{ scale: dockInnerScale(hs.value) }] }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: hl.value }));
  const capsuleStyle = useAnimatedStyle(() => {
    const f = dockFrame(p.value, { ...geo, circleLeft: cLeft.value, circleBottom: cBottom.value }, sinkerBarCompact.value, systemTabs, lessonRail(t.value));
    return { left: f.capsule.left, bottom: f.capsule.bottom, width: f.capsule.width, height: f.capsule.height };
  });
  /* 누르는 자리 — 가는 모양의 S 자리(동그라미끼리 칸이 바뀔 때는 미끄러지는 자리를 따라간다). Beside the rail it is the painted disc. */
  const hitStyle = useAnimatedStyle(() => {
    const d = dockHitFrame(goal.value, { ...geo, circleLeft: cLeft.value, circleBottom: cBottom.value }, sinkerBarCompact.value);
    return { left: d.left, bottom: d.bottom, width: d.size, height: d.size };
  });
  const markStyle = useAnimatedStyle(() => ({ opacity: glyphIn.value }));

  if (shown === 'hidden' && !morphing) return null;

  /* 하단바 알약과 같은 겹 그림자(tab-bar.tsx shadowCss) */
  const shadow = `0 1px 2px ${withAlpha(col.shadow, col.drop * 0.4)}, 0 8px 22px -4px ${withAlpha(col.shadow, col.drop * 0.8)}, 0 22px 48px -14px ${withAlpha(col.shadow, col.drop)}`;
  const solid = reduceTransparency
    ? { backgroundColor: c.card, borderColor: c.lineStrong, borderWidth: 1 }
    : { backgroundColor: col.base, borderColor: col.edge, borderWidth: 1 };
  const tabs = shell.tabs;
  const drawReplica = morphing && !systemTabs;
  const chosen = tabs.findIndex((t) => t.href === shell.active);

  return (
    <View
      pointerEvents={interactive ? 'box-none' : 'none'}
      accessibilityElementsHidden={!interactive}
      importantForAccessibility={interactive ? 'auto' : 'no-hide-descendants'}
      style={[StyleSheet.absoluteFill, { bottom: TAB_MOTION.bottomRaise }]}
    >
      {/* 떠 있는 그림자 — 유리 밑에(유리 판은 그림자를 못 갖는다) */}
      {drawReplica ? <Animated.View pointerEvents="none" style={[styles.round, { boxShadow: shadow }, capsuleStyle]} /> : null}
      <Animated.View pointerEvents="none" style={[styles.round, { boxShadow: shadow }, discStyle]} />
      {glass ? (
        /* 두 유리가 가까워지면 하나로 녹는다(iOS 26 유리 묶음) — 손가락은 받지 않는다 */
        <GlassContainer spacing={6} pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
          {drawReplica ? (
            <AnimatedGlass glassEffectStyle="regular" tintColor={col.tint} colorScheme={theme === 'light' ? 'light' : 'dark'} style={[styles.round, capsuleStyle]} />
          ) : null}
          <AnimatedGlass glassEffectStyle="regular" tintColor={col.tint} colorScheme={theme === 'light' ? 'light' : 'dark'} style={[styles.round, discStyle]} />
        </GlassContainer>
      ) : (
        <>
          {drawReplica ? <Animated.View pointerEvents="none" style={[styles.round, solid, capsuleStyle]} /> : null}
          <Animated.View pointerEvents="none" style={[styles.round, solid, discStyle]} />
        </>
      )}
      {/* 유리 가장자리 빛 — 하단바와 같은 두께 */}
      {glass ? (
        <>
          {drawReplica ? <Animated.View pointerEvents="none" style={[styles.round, { boxShadow: col.rim }, capsuleStyle]} /> : null}
          <Animated.View pointerEvents="none" style={[styles.round, { boxShadow: col.rim }, discStyle]} />
        </>
      ) : null}
      {drawReplica && tabs.length > 0 ? (
        <GhostGlyphs tabs={tabs} labels={shell.labels} chosen={chosen} p={p} geo={geo} cl={cLeft} cb={cBottom} lens={col.lens} on={col.on} off={col.off} />
      ) : null}
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.center, markFrame]}>
        {/* S 표시(coach/coach-mark.tsx — 승인된 싱커 프리즘 유리 그림) — 진짜 유리 동그라미 위에 판이 꼭 맞게 얹힌다(가장자리 빛과 두 겹이 되지 않게) */}
        <Animated.View style={[StyleSheet.absoluteFill, styles.center, markStyle]}>
          <Animated.View style={[styles.markArt, markScale]}>
            <CoachMark size={MARK} outer={markOuter} inner={markInner} />
          </Animated.View>
        </Animated.View>
        {/* 하단바와 움직임 줄이기에서는 테두리 밝기로 눌림 표시 */}
        <Animated.View style={[styles.glow, { borderColor: withAlpha(theme === 'light' ? '#0b1220' : '#ffffff', 0.55) }, glowStyle]} />
        {unread > 0 ? (
          <Animated.View style={[styles.badge, { backgroundColor: c.danger, borderColor: c.page }, badgeStyle]}>
            <Text allowFontScaling={false} style={styles.badgeText}>
              {unread > 9 ? '9+' : unread}
            </Text>
          </Animated.View>
        ) : null}
      </Animated.View>
      {/*
       * 하단바로 펼치는 동안 하단바 자리의 누름은 이 층이 받는다 — 뒤로 가는 화면 넘김(약 0.5초) 동안은 손가락이 아직 닫히는 화면(영상 비교)으로 가서
       * 셸의 진짜 하단바까지 오지 않았다(2026-12-07 R3 시뮬레이터, 홈 탭을 눌러도 그대로). 가는 하단바 칸으로 갈라 그 탭을 연다(press — 이미 그 탭이면 그대로)
       */}
      {morphing && shown === 'bar' ? (
        <Pressable
          accessible={false}
          onTouchStart={captureReturn}
          onPress={(e) => {
            if (!systemTabs) return press(e.nativeEvent.pageX, e.nativeEvent.pageY);
            const tap = returnTap.current;
            returnTap.current = null;
            if (tap && tap.owner === shell.owner && tap.route === routeKey && tap.href !== shell.active &&
                shell.tabs.some(t => t.href === tap.href)) shell.pressTab?.(tap.href);
          }}
          style={{ position: 'absolute', left: geo.left, bottom: geo.barBottom, width: home ? geo.barWidth : geo.line, height: DOCK.barHeight }}
        />
      ) : null}
      {/* 레슨에 있거나 오가는 동안은 S 를 누르는 자리가 없다 — 질문 칸이 그 자리를 받고, 비켜난 하단바 옆은 보이는 하단바 칸이 된다 */}
      {!home ? null : <Animated.View pointerEvents="box-none" style={[styles.hitWrap, hitStyle]}>
        <Pressable
          ref={hitRef}
          testID="coach-dock-button"
          accessibilityRole="button"
          accessibilityLabel={dockLabel(unread, appLocale)}
          accessibilityHint={mine?.active === false ? dockHint(appLocale) : undefined}
          onLayout={(e) => {
            hitSize.current = e.nativeEvent.layout.width || DOCK.button;
          }}
          onTouchStart={({ nativeEvent: e }) => {
            touchStart.current = { x: e.pageX, y: e.pageY };
            suppressOpen.current = e.touches.length > 1;
          }}
          onPressMove={trackFinger}
          onPressIn={pressIn}
          onPressOut={pressOut}
          delayLongPress={DOCK_HOLD.delayMs}
          onLongPress={longPress}
          onPress={(e) => { if (!suppressOpen.current) press(e.nativeEvent.pageX, e.nativeEvent.pageY); }}
          /* VoiceOver 두 번 탭은 손가락 자리가 없다 — 자리 판정 없이 코치 */
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'activate') void open();
          }}
          hitSlop={4}
          style={styles.hit}
        />
      </Animated.View>}
    </View>
  );
}

/**
 * 접히고 펴지는 동안 대신 그리는 칸 그림 · 선택판 — 셸 하단바와 같은 자리에 아이콘만 표시한다.
 * 손가락 · VoiceOver 는 받지 않는다(보이지 않는 칸이 눌리지 않게).
 */
function GhostGlyphs({ tabs, labels, chosen, p, geo, cl, cb, lens, on, off }: {
  tabs: DockTab[];
  labels: boolean;
  chosen: number;
  p: SharedValue<number>;
  geo: DockGeometry;
  cl: SharedValue<number>;
  cb: SharedValue<number>;
  lens: string;
  on: string;
  off: string;
}) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      {chosen >= 0 ? <GhostLens k={chosen} n={tabs.length} p={p} geo={geo} cl={cl} cb={cb} color={lens} /> : null}
      {tabs.map((t, k) => (
        <GhostTab key={t.href} labels={labels} tab={t} k={k} n={tabs.length} isChosen={k === chosen} p={p} geo={geo} cl={cl} cb={cb} color={k === chosen ? on : off} />
      ))}
    </View>
  );
}

function GhostLens({ k, n, p, geo, cl, cb, color }: { k: number; n: number; p: SharedValue<number>; geo: DockGeometry; cl: SharedValue<number>; cb: SharedValue<number>; color: string }) {
  /* 선택판도 칸을 따라 좁혀지고 벌어진다(R4) */
  const style = useAnimatedStyle(() => {
    const f = dockFrame(p.value, { ...geo, circleLeft: cl.value, circleBottom: cb.value }, sinkerBarCompact.value, false, lessonRail(sinkerLessonDock.value));
    const w = (f.cells.right - f.cells.left) / Math.max(1, n);
    return {
      opacity: f.lens,
      left: dockCellCenter(f.cells, k, n) - w / 2,
      width: w,
      height: f.selection,
      bottom: f.capsule.bottom + (f.capsule.height - f.selection) / 2,
    };
  });
  /* Flat like the live resting selection (SINKER-TAB-GLASS r2: no bevel highlight, no drop shadow) */
  return <Animated.View style={[styles.ghostLens, { backgroundColor: color }, style]} />;
}

function GhostTab({ tab, labels, k, n, isChosen, p, geo, cl, cb, color }: {
  tab: DockTab;
  labels: boolean;
  k: number;
  n: number;
  isChosen: boolean;
  p: SharedValue<number>;
  geo: DockGeometry;
  cl: SharedValue<number>;
  cb: SharedValue<number>;
  color: string;
}) {
  /*
   * 칸 가운데는 칸 구간(알약 왼쪽 끝 ~ 하단바 오른쪽 끝)을 고르게 나눈 자리 — 접힐 때 칸끼리 좁혀지고, 펼칠 때 칸이 벌어지며 그림이 드러난다(R4).
   * 고른 칸은 알약 가운데로 모인다. 크기는 셸 하단바와 같은 최소 비율까지만 줄인다
   */
  const style = useAnimatedStyle(() => {
    const f = dockFrame(p.value, { ...geo, circleLeft: cl.value, circleBottom: cb.value }, sinkerBarCompact.value, false, lessonRail(sinkerLessonDock.value));
    const slot = dockCellCenter(f.cells, k, n);
    const center = isChosen ? mix(slot, f.capsule.left + f.capsule.width / 2, f.gather) : slot;
    const shown = isChosen ? f.chosen : f.others;
    /* Same artwork frame as the live rail cell: centered on the capsule midline, uniform scale only */
    return {
      opacity: shown,
      left: center - GHOST_ITEM / 2,
      bottom: f.capsule.bottom + (f.capsule.height - GHOST_ITEM) / 2,
      transform: [{ scale: f.glyph * mix(TAB_MOTION.compactMinScale, 1, shown) }],
    };
  });
  const beta = tab.locked && tab.lockReason === 'beta';
  return (
    <Animated.View style={[styles.ghostItem, tab.locked && !beta && { opacity: 0.55 }, style]}>
      <View style={[beta && { opacity: LOCK_DIM }, labels && { transform: [{ translateY: RAIL_LABEL.icon }] }]}>
        <Icon name={TAB_GLYPH[tab.icon] ?? 'house'} size={26} color={color} filled={isChosen && !beta} />
      </View>
      {labels ? (
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.ghostLabel, { color }]}>
          {tab.label}
        </Text>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  round: { position: 'absolute', borderRadius: 999 },
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  hitWrap: { position: 'absolute' },
  hit: { flex: 1, borderRadius: 999 },
  glow: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: 999, borderWidth: 2 },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#ffffff', fontSize: 11, fontWeight: '700' },
  ghostLens: { position: 'absolute', borderRadius: 999 },
  ghostItem: { position: 'absolute', width: GHOST_ITEM, height: GHOST_ITEM, alignItems: 'center', justifyContent: 'center' },
  ghostLabel: { position: 'absolute', width: 80, left: (GHOST_ITEM - 80) / 2, top: GHOST_ITEM / 2 + RAIL_LABEL.text - RAIL_LABEL.line / 2, textAlign: 'center', fontSize: RAIL_LABEL.size, lineHeight: RAIL_LABEL.line, fontWeight: '500' },
  markArt: { width: MARK, height: MARK },
});
