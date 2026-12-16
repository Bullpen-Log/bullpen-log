import type { BlurView as BlurViewType } from 'expo-blur';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { router, useIsFocused } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  ReduceMotion,
  runOnJS,
  useAnimatedKeyboard,
  useAnimatedProps,
  useAnimatedStyle,
  interpolateColor,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PALETTES, usePalette, useTheme, withAlpha } from '~/lib/ui';
import { useReduceTransparency } from './chat-empty';
import { CoachMark } from './coach-mark';
import { DOCK } from './dock-model';
import { GROW_CURVE } from './drawer-model';
import {
  COACH_SURFACE,
  coachReceived,
  coachSheetRect,
  coachSourceNow,
  contentOnClose,
  contentOnOpen,
  dimFor,
  dragSheet,
  hostDimFor,
  lerp,
  releaseSheet,
  sheetDragOwner,
  sheetBetween,
  surfaceMarkStyle,
  surfaceRect,
  takeCoachLaunch,
  type Rect,
  type SheetRect,
} from './surface-model';

type NativeGesture = ReturnType<typeof Gesture.Native>;

/* 흐림 — expo-blur 가 든 앱만(entry-card · more 와 같은 길). 없으면 어둡게만 */
const BlurView: typeof BlurViewType | null = requireOptionalNativeModule('ExpoBlur')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('expo-blur') as typeof import('expo-blur')).BlurView
  : null;
const AnimatedBlur = BlurView ? Animated.createAnimatedComponent(BlurView) : null;

/**
 * S 에서 자라는 코치 창 한 장(2026-12-07 R4, 계산은 surface-model.ts) — 투명 창(app/_layout.tsx 의 coach-chat) 위에 그린다.
 * - 열림: S 를 누른 그 자리(코치 버튼이 적어 둔 칸)에서 둥근 판 하나가 자라 낮은 창(약 48%) · 높은 창이 된다. 판이 먼저 열리고 내용은 뒤따라 옅게 들어온다.
 *   S 그림은 판이 자라며 녹아든다. S 를 거치지 않고 열면(코치 탭 · 딥링크 · 알림) 바닥에서 올라오는 보통 시트.
 * - 닫힘(X · 끌어 내려 닫기 · 뒤 화면 누르기 · 화면 읽기 '나가기'): 지금 모양에서 지금 보이는 S 자리(다시 묻는다 — 돌렸거나 칸이 바뀌었을 수 있다)로
 *   줄어들고, S 그림이 다시 서고, 닿는 순간 창을 떼고(움직임 없이) S 가 한 번 받아 준다(dock.tsx). 그래서 창이 비킨 첫 장면에 S 가 이미 제자리에 있다.
 * - 끌기: 손가락을 그대로 따라간다. 위로 끌면 높아지고, 내리면 내려가다 놓는 곳 · 빠르기로 닫거나 같은 창으로 돌아간다(쓰던 글 · 높이 · 굴린 자리 ·
 *   자판 그대로). 대화가 굴러가 있으면 굴리기가 먼저.
 * - 열리는 동안 · 끄는 동안의 다른 누름은 이 창이 받아 버린다(밑의 멈춘 영상 비교가 재생 · 이동되지 않게).
 * 대화 화면(coach-chat.tsx)은 이 한 장 안에 한 번만 붙는다.
 */

type SurfaceApi = {
  /** 닫기 — 줄어들어 S 로 돌아간 뒤 then(없으면 router.back) */
  close: (then?: () => void) => void;
  /** 낮은 창을 그 자리에서 높게(손잡이 · 화면 읽기 '크게 보기') — 끌어 내리면 다시 낮아진다 */
  expand: () => void;
  /** 높이 d(0 낮음 ~ 1 높음) — 목록 서랍이 같은 창을 키우고 되돌릴 때 */
  detent: SharedValue<number>;
  /** 높이를 정한 시간에 옮긴다(ms 0 이면 바로) — delay 뒤에 */
  moveDetent: (to: 0 | 1, ms: number, delay?: number) => void;
  /** 닫기 전에 먼저 물을 것 — true 를 돌려주면 창은 닫지 않는다(목록이 열려 있으면 목록부터 닫기) */
  setCloseGuard: (guard: (() => boolean) | null) => void;
  /** 1 이면 창 끌기를 멈춘다(목록 서랍이 열린 동안) */
  dragOff: SharedValue<number>;
  /** 대화 목록이 굴러간 거리 — 0 이면 끌어 내리기가 창을 움직인다 */
  scrollY: SharedValue<number>;
  /** 대화 목록 굴리기 — 끌기와 같이 알아본다 */
  scrollGesture: NativeGesture;
};

const SurfaceContext = createContext<SurfaceApi | null>(null);
export const useCoachSurface = () => useContext(SurfaceContext);

const SNAP = { stiffness: 320, damping: 32, mass: 1 } as const;
const CLOSE_EASE = Easing.bezier(0.32, 0, 0.18, 1);
/* 목록 서랍이 창을 키우고 되돌리는 곡선 — 빠르게 출발해 부드럽게 선다(한 번의 움직임으로 읽히게) */
const LIST_EASE = Easing.bezier(...GROW_CURVE);
const PLAIN_EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
/** 머리(손잡이 · S · 제목 · 닫기) — 여기서 시작한 끌기는 대화가 굴러가 있어도 창을 움직인다 */
const HEADER_H = 76;
/* 닫힘이 끝나면 할 일 — 코치 창은 한 번에 하나라 한 칸이면 된다(움직이는 줄로 함수를 넘기지 않게 여기 둔다) */
let pendingThen: (() => void) | undefined;
/* 닫기 전에 먼저 물을 것(목록 서랍이 열려 있으면 목록부터) — 같은 까닭으로 한 칸 */
let closeGuard: (() => boolean) | null = null;

type Geom = { W: number; H: number; top: number; bottom: number; left: number; right: number };

/** 지금 창 모양(높이 d · 자판 k · 끌어 내린 거리) — 계산은 surface-model, 여기서는 값만 모은다 */
function sheetFor(g: Geom, k: number, dd: number, dropBy: number): SheetRect {
  'worklet';
  const win = { width: g.W, height: g.H };
  const full = coachSheetRect('full', win, g, k);
  const compact = coachSheetRect('compact', win, g, k);
  const rect = sheetBetween(dd, compact, full);
  return dropBy > 0 ? { ...rect, y: rect.y + dropBy } : rect;
}

/** 낮은 창 ~ 높은 창 사이 거리(끌기 비율) */
function spanFor(g: Geom, k: number): number {
  'worklet';
  const win = { width: g.W, height: g.H };
  return Math.max(1, coachSheetRect('compact', win, g, k).y - coachSheetRect('full', win, g, k).y);
}

export function CoachSurface({
  drawerProgress,
  opened,
  onDetent,
  children,
}: {
  drawerProgress: SharedValue<number>;
  opened: 'compact' | 'full';
  /** 높이가 정해질 때(0 낮음 · 1 높음) */
  onDetent: (d: 0 | 1) => void;
  children: ReactNode;
}) {
  const c = usePalette();
  const theme = useTheme();
  const win = useWindowDimensions();
  /* 코치가 연 화면이 위에 쌓였으면 이 창은 남아 있되(돌아오면 그대로) 화면 읽기 · 손가락에서 빠진다 — 안 보이는 입력칸에 초점이 가지 않게 */
  const onTop = useIsFocused();
  const inset = useSafeAreaInsets();
  const kbH = useAnimatedKeyboard().height;
  const reduceMotion = useReducedMotion();
  const reduceTransparency = useReduceTransparency();
  /* S 를 누른 그 자리(코치 버튼이 적어 둠) — 없으면 보통 시트 */
  const [source] = useState<Rect | null>(() => takeCoachLaunch(Date.now()));

  /*
   * 창 크기 · 안전 영역은 공유 값에 담아 움직임 계산이 늘 같은 함수로 남게 한다 — 처음 그린 뒤 안전 영역이 한 번 바뀌며(창이 붙을 때) 계산 함수가
   * 새로 만들어지자 열리던 판이 첫 장면 크기(S 크기)에 멈췄다(2026-12-07 시뮬레이터)
   */
  const geom = useSharedValue<Geom>({ W: win.width, H: win.height, top: inset.top, bottom: inset.bottom, left: inset.left, right: inset.right });
  useEffect(() => {
    geom.set({ W: win.width, H: win.height, top: inset.top, bottom: inset.bottom, left: inset.left, right: inset.right });
  }, [geom, win.width, win.height, inset.top, inset.bottom, inset.left, inset.right]);

  /* 열림 t(0 → 1, 용수철이라 조금 넘는다) · 닫힘 u(0 → 1) · 높이 d(0 낮음 ~ 1 높음) · 낮음 밑으로 내린 거리 drop */
  const t = useSharedValue(reduceMotion ? 1 : 0);
  const fade = useSharedValue(reduceMotion ? 0 : 1);
  const u = useSharedValue(0);
  const closing = useSharedValue(0);
  const d = useSharedValue(opened === 'full' ? 1 : 0);
  const drop = useSharedValue(0);
  /* 12-09: 낮은 창이 일하는 대화 — 보내도 낮게 남고, 높게 열린 창(여는 쪽이 정함 · 가로 · 큰 글씨)만 낮아지지 않는다 */
  const allowCompact = useSharedValue(opened === 'compact');
  const dragOff = useSharedValue(0);
  const scrollY = useSharedValue(0);
  /* 닫힘이 출발한 창 모양 · 돌아갈 S 자리(닫기 시작할 때 정한다) */
  const closeFrom = useSharedValue<SheetRect>({ x: 0, y: 0, width: 0, height: 0, radius: 0 });
  const closeTo = useSharedValue<Rect | null>(null);
  const fromRect = useSharedValue<Rect | null>(source);
  /* 끌기 시작 값 */
  const startD = useSharedValue(0);
  const startDrop = useSharedValue(0);
  const startHeader = useSharedValue(false);
  const startScroll = useSharedValue(0);
  /* 이번 끌기가 창을 실제로 움직였나 — 굴리기였으면 놓을 때 높이를 바꾸지 않는다 */
  const moved = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      // 움직임 줄이기의 대신 — 짧게 옅어지기만(Reanimated 는 기본으로 움직임 줄이기에서 애니메이션을 건너뛰어 그대로 두면 툭 바뀐다)
      fade.set(withTiming(1, { duration: COACH_SURFACE.reducedMs, reduceMotion: ReduceMotion.Never }));
      return;
    }
    t.set(source ? withSpring(1, COACH_SURFACE.openSpring) : withTiming(1, { duration: COACH_SURFACE.plainOpenMs, easing: PLAIN_EASE }));
    // 한 번만 — 열릴 때
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = useCallback((toSource: boolean) => {
    if (toSource) coachReceived();
    const then = pendingThen;
    pendingThen = undefined;
    if (then) then();
    else router.back();
  }, []);

  /* 닫기는 한 번만 — 닫히는 중 다시 누르거나 끌기가 겹쳐도 */
  const close = useCallback(
    (then?: () => void) => {
      if (closing.get()) return;
      /* 목록 서랍이 열려 있으면 목록부터(뒤로 · 바깥 누름 · 닫기 · 화면 읽기 '나가기' 모두) */
      if (!then && closeGuard?.()) return;
      pendingThen = then;
      if (Keyboard.isVisible()) Keyboard.dismiss();
      const s = coachSourceNow();
      closeFrom.set(sheetFor(geom.get(), kbH.get(), d.get(), drop.get()));
      closeTo.set(s);
      closing.set(1);
      if (reduceMotion) {
        fade.set(
          withTiming(0, { duration: COACH_SURFACE.reducedMs, reduceMotion: ReduceMotion.Never }, (done) => {
            if (done) runOnJS(finish)(false);
          })
        );
        return;
      }
      u.set(
        withTiming(1, { duration: s ? COACH_SURFACE.closeMs : COACH_SURFACE.plainCloseMs, easing: s ? CLOSE_EASE : Easing.in(Easing.quad) }, (done) => {
          if (done) runOnJS(finish)(s != null);
        })
      );
    },
    [geom, kbH, d, drop, closeFrom, closeTo, closing, reduceMotion, fade, u, finish]
  );

  const expand = useCallback(() => {
    d.set(withSpring(1, SNAP));
    onDetent(1);
  }, [d, onDetent]);

  const moveDetent = useCallback(
    (to: 0 | 1, ms: number, delay = 0) => {
      if (to === 0 && !allowCompact.get()) return;
      onDetent(to);
      if (ms <= 0) {
        d.set(delay > 0 ? withDelay(delay, withTiming(to, { duration: 0 })) : to);
        return;
      }
      d.set(withDelay(delay, withTiming(to, { duration: ms, easing: LIST_EASE, reduceMotion: ReduceMotion.Never })));
    },
    [allowCompact, d, onDetent]
  );
  const setCloseGuard = useCallback((guard: (() => boolean) | null) => {
    closeGuard = guard;
  }, []);

  /* 판의 모양 — 열리는 중 · 펼쳐진 뒤 · 닫히는 중 모두 같은 식(surface-model surfaceRect) */
  const rimInk = theme === 'light' ? '#0b1220' : '#ffffff';
  const restingRim = withAlpha(rimInk, theme === 'light' ? 0.08 : 0.12);
  const drawerRim = reduceTransparency || c.line !== PALETTES[theme].line ? restingRim : withAlpha(rimInk, 0.012);
  const surfaceStyle = useAnimatedStyle(() => {
    const g = geom.value;
    let r: SheetRect;
    if (closing.value) {
      const to = closeTo.value;
      r = to ? surfaceRect(1 - u.value, to, closeFrom.value, g.top) : { ...closeFrom.value, y: lerp(closeFrom.value.y, g.H + 8, u.value) };
    } else {
      const sheet = sheetFor(g, kbH.value, d.value, drop.value);
      const src = fromRect.value;
      r = src ? surfaceRect(t.value, src, sheet, g.top) : { ...sheet, y: lerp(g.H + 8, sheet.y, t.value) };
    }
    return {
      left: r.x, top: r.y, width: r.width, height: r.height,
      borderRadius: r.radius, opacity: fade.value,
      borderColor: interpolateColor(drawerProgress.value, [0, 1], [restingRim, drawerRim]),
    };
  });
  /* 내용 — 늘 창 크기로 놓고(다시 배치하지 않는다) 판이 연 만큼만 보인다. 판이 열린 뒤 옅게 들어오고, 닫힐 때 먼저 빠진다 */
  const contentStyle = useAnimatedStyle(() => {
    const g = geom.value;
    let r: SheetRect;
    let sheet: SheetRect;
    let look = { opacity: 1, scale: 1 };
    if (closing.value) {
      sheet = closeFrom.value;
      const to = closeTo.value;
      r = to ? surfaceRect(1 - u.value, to, sheet, g.top) : { ...sheet, y: lerp(sheet.y, g.H + 8, u.value) };
      if (to) look = contentOnClose(u.value);
    } else {
      sheet = sheetFor(g, kbH.value, d.value, drop.value);
      const src = fromRect.value;
      r = src ? surfaceRect(t.value, src, sheet, g.top) : { ...sheet, y: lerp(g.H + 8, sheet.y, t.value) };
      if (src) look = contentOnOpen(t.value);
    }
    return { left: sheet.x - r.x, top: sheet.y - r.y, width: sheet.width, height: sheet.height, opacity: look.opacity, transform: [{ scale: look.scale }] };
  });
  /* S 그림 — 판 위, S 자리 그대로(열릴 때 녹아들고 닫힐 때 다시 선다). S 를 거치지 않으면 없다 */
  const markStyle = useAnimatedStyle(() => {
    return closing.value
      ? surfaceMarkStyle(closeTo.value, true, u.value)
      : surfaceMarkStyle(fromRect.value, false, t.value);
  });
  const blurOn = !!AnimatedBlur && !reduceTransparency;
  const dimStyle = useAnimatedStyle(() => {
    const open = closing.value ? 1 - u.value : Math.min(1, t.value);
    const dim = dimFor(d.value, drop.value, spanFor(geom.value, kbH.value));
    /* 흐림을 못 쓰면(투명도 줄이기 · 흐림 없는 앱) 높은 창의 위 띠가 읽히지 않을 만큼 어둡게(surface-model hostDimFor) */
    return { opacity: hostDimFor(dim, d.value, blurOn) * open * fade.value };
  });
  /*
   * 높은 창 위 띠의 뒤 화면 — 높아질수록 흐려진다(낮은 창은 어둡게만). 흐림 면은 한 장, 투명도(opacity)가 아니라 흐림 세기(intensity)를 움직인다:
   * 흐림 면을 반투명으로 섞으면 iOS 가 흐림을 건너뛰어, 자판을 내리며 커질 때처럼 장면이 바뀌는 동안 위 띠가 또렷하게 남는 때가 있었다(R3)
   */
  const blurProps = useAnimatedProps(() => {
    const open = closing.value ? 1 - u.value : Math.min(1, t.value);
    const k = Math.max(0, Math.min(1, d.value));
    return { intensity: 16 * k * open * fade.value };
  });

  const scrollGesture = useMemo(() => Gesture.Native(), []);
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-6, 6])
        .failOffsetX([-24, 24])
        .simultaneousWithExternalGesture(scrollGesture)
        .onBegin((e) => {
          moved.set(0);
          startD.set(d.value);
          startDrop.set(drop.value);
          startHeader.set(e.y < HEADER_H);
          startScroll.set(scrollY.value);
        })
        .onUpdate((e) => {
          if (closing.value || t.value < 0.98 || dragOff.value) return;
          const dy = e.translationY;
          /*
           * 끌기의 주인(surface-model sheetDragOwner, R3): 낮은 창은 손잡이 · 머리에서 시작한 끌기만 창을 움직이고, 본문 끌기는 대화만 굴린다
           * (맨 위에서 아래로 끌어도 · 빠르게 튕겨도 커지거나 닫히지 않는다). 높은 창은 머리 또는 대화가 맨 위일 때 아래로 끄는 것만
           */
          if (!sheetDragOwner({ header: startHeader.value, detent: startD.value, scroll: startScroll.value, dy })) return;
          moved.set(1);
          const next = dragSheet(dy + startDrop.value, startD.value, allowCompact.value, spanFor(geom.value, kbH.value));
          d.set(next.d);
          drop.set(next.drop);
        })
        .onEnd((e) => {
          if (closing.value || t.value < 0.98 || dragOff.value || !moved.value) return;
          const r = releaseSheet(d.value, drop.value, e.velocityY, allowCompact.value);
          if (r.kind === 'close') {
            runOnJS(close)();
            return;
          }
          d.set(withSpring(r.d, SNAP));
          drop.set(withSpring(0, SNAP));
          runOnJS(onDetent)(r.d);
        }),
    [scrollGesture, startD, startDrop, startHeader, startScroll, moved, dragOff, d, drop, scrollY, closing, t, geom, kbH, allowCompact, close, onDetent]
  );

  const api = useMemo<SurfaceApi>(
    () => ({ close, expand, scrollY, scrollGesture, detent: d, moveDetent, setCloseGuard, dragOff }),
    [close, expand, scrollY, scrollGesture, d, moveDetent, setCloseGuard, dragOff]
  );

  return (
    <SurfaceContext value={api}>
      <View style={StyleSheet.absoluteFill} pointerEvents={onTop ? 'auto' : 'none'} accessibilityElementsHidden={!onTop} importantForAccessibility={onTop ? 'auto' : 'no-hide-descendants'}>
        {/* 뒤 화면 — 어둡게. 누르면 닫기. 열리는 · 닫히는 동안의 누름은 받아만 둔다(밑의 영상이 재생 · 이동되지 않게) */}
        <Pressable
          accessible={false}
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (t.get() >= 0.98 && !closing.get()) close();
          }}
        >
          {blurOn && AnimatedBlur ? (
            <AnimatedBlur pointerEvents="none" animatedProps={blurProps} tint={theme === 'light' ? 'light' : 'dark'} style={StyleSheet.absoluteFill} />
          ) : null}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }, dimStyle]} />
        </Pressable>
        <GestureDetector gesture={pan}>
          <Animated.View
            accessibilityViewIsModal={onTop}
            onAccessibilityEscape={() => close()}
            style={[
              styles.surface,
              {
                backgroundColor: c.page,
                boxShadow: `0 -2px 24px ${withAlpha('#000000', theme === 'light' ? 0.18 : 0.45)}`,
              },
              surfaceStyle,
            ]}
          >
            <Animated.View style={[styles.content, contentStyle]}>
              {children}
              <View pointerEvents="none" style={[styles.grabber, { backgroundColor: withAlpha(theme === 'light' ? '#0b1220' : '#ffffff', 0.28) }]} />
            </Animated.View>
          </Animated.View>
        </GestureDetector>
        {/* S 그림 — 판 위에서 녹아들고(열림) 다시 선다(닫힘) */}
        <Animated.View pointerEvents="none" style={[styles.mark, markStyle]}>
          <CoachMark size={DOCK.barHeight} />
        </Animated.View>
      </View>
    </SurfaceContext>
  );
}

const styles = StyleSheet.create({
  surface: { position: 'absolute', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderCurve: 'continuous' },
  content: { position: 'absolute' },
  grabber: { position: 'absolute', top: 6, alignSelf: 'center', width: 36, height: 5, borderRadius: 3 },
  mark: { position: 'absolute', width: DOCK.barHeight, height: DOCK.barHeight },
});
