import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  ReduceMotion,
  runOnJS,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette, useTheme, withAlpha } from '~/lib/ui';
import { CoachMark } from './coach-mark';
import {
  COACH_SURFACE,
  coachReceived,
  coachSheetRect,
  coachSourceNow,
  contentOnClose,
  contentOnOpen,
  dimFor,
  dragSheet,
  lerp,
  markOnClose,
  markOnOpen,
  releaseSheet,
  sheetBetween,
  surfaceRect,
  takeCoachLaunch,
  type Rect,
  type SheetRect,
} from './surface-model';

type NativeGesture = ReturnType<typeof Gesture.Native>;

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
  /** 낮은 창을 그 자리에서 높게(처음 보낼 때) — 그 뒤로는 낮게 내려가지 않는다 */
  expand: () => void;
  /** 대화 목록이 굴러간 거리 — 0 이면 끌어 내리기가 창을 움직인다 */
  scrollY: SharedValue<number>;
  /** 대화 목록 굴리기 — 끌기와 같이 알아본다 */
  scrollGesture: NativeGesture;
};

const SurfaceContext = createContext<SurfaceApi | null>(null);
export const useCoachSurface = () => useContext(SurfaceContext);

const SNAP = { stiffness: 320, damping: 32, mass: 1 } as const;
const CLOSE_EASE = Easing.bezier(0.32, 0, 0.18, 1);
const PLAIN_EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
/** 머리(손잡이 · S · 제목 · 닫기) — 여기서 시작한 끌기는 대화가 굴러가 있어도 창을 움직인다 */
const HEADER_H = 76;
/* 닫힘이 끝나면 할 일 — 코치 창은 한 번에 하나라 한 칸이면 된다(움직이는 줄로 함수를 넘기지 않게 여기 둔다) */
let pendingThen: (() => void) | undefined;

type Geom = { W: number; H: number; top: number; bottom: number; left: number; right: number };

/** 지금 창 모양(높이 d · 자판 k · 끌어 내린 거리) — 계산은 surface-model, 여기서는 값만 모은다 */
function sheetFor(g: Geom, k: number, dd: number, dropBy: number, compactAllowed: boolean): SheetRect {
  'worklet';
  const win = { width: g.W, height: g.H };
  const full = coachSheetRect('full', win, g, k);
  const compact = coachSheetRect('compact', win, g, k);
  const span = Math.max(1, compact.y - full.y);
  let r: SheetRect = compactAllowed || dd < 1 ? sheetBetween(Math.min(1, Math.max(0, dd)), compact, full) : full;
  /* 1 을 넘으면(고무줄) 윗변만 조금 더 오른다 */
  if (dd > 1) r = { ...r, y: r.y - (dd - 1) * span, height: r.height + (dd - 1) * span };
  if (dropBy > 0) r = { ...r, y: r.y + dropBy };
  return r;
}

/** 낮은 창 ~ 높은 창 사이 거리(끌기 비율) */
function spanFor(g: Geom, k: number): number {
  'worklet';
  const win = { width: g.W, height: g.H };
  return Math.max(1, coachSheetRect('compact', win, g, k).y - coachSheetRect('full', win, g, k).y);
}

export function CoachSurface({
  opened,
  locked,
  onDetent,
  children,
}: {
  opened: 'compact' | 'full';
  /** 이미 보냈다(낮게 못 내려간다) */
  locked: boolean;
  /** 높이가 정해질 때(0 낮음 · 1 높음) */
  onDetent: (d: 0 | 1) => void;
  children: ReactNode;
}) {
  const c = usePalette();
  const theme = useTheme();
  const win = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const kbH = useAnimatedKeyboard().height;
  const reduceMotion = useReducedMotion();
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
  const allowCompact = useSharedValue(opened === 'compact' && !locked);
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
      pendingThen = then;
      if (Keyboard.isVisible()) Keyboard.dismiss();
      const s = coachSourceNow();
      closeFrom.set(sheetFor(geom.get(), kbH.get(), d.get(), drop.get(), allowCompact.get()));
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
    [geom, kbH, d, drop, allowCompact, closeFrom, closeTo, closing, reduceMotion, fade, u, finish]
  );

  const expand = useCallback(() => {
    allowCompact.set(false);
    d.set(withSpring(1, SNAP));
    onDetent(1);
  }, [allowCompact, d, onDetent]);

  /* 판의 모양 — 열리는 중 · 펼쳐진 뒤 · 닫히는 중 모두 같은 식(surface-model surfaceRect) */
  const surfaceStyle = useAnimatedStyle(() => {
    const g = geom.value;
    let r: SheetRect;
    if (closing.value) {
      const to = closeTo.value;
      r = to ? surfaceRect(1 - u.value, to, closeFrom.value) : { ...closeFrom.value, y: lerp(closeFrom.value.y, g.H + 8, u.value) };
    } else {
      const sheet = sheetFor(g, kbH.value, d.value, drop.value, allowCompact.value);
      const src = fromRect.value;
      r = src ? surfaceRect(t.value, src, sheet) : { ...sheet, y: lerp(g.H + 8, sheet.y, t.value) };
    }
    return { left: r.x, top: r.y, width: r.width, height: r.height, borderRadius: r.radius, opacity: fade.value };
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
      r = to ? surfaceRect(1 - u.value, to, sheet) : { ...sheet, y: lerp(sheet.y, g.H + 8, u.value) };
      if (to) look = contentOnClose(u.value);
    } else {
      sheet = sheetFor(g, kbH.value, d.value, drop.value, allowCompact.value);
      const src = fromRect.value;
      r = src ? surfaceRect(t.value, src, sheet) : { ...sheet, y: lerp(g.H + 8, sheet.y, t.value) };
      if (src) look = contentOnOpen(t.value);
    }
    return { left: sheet.x - r.x, top: sheet.y - r.y, width: sheet.width, height: sheet.height, opacity: look.opacity, transform: [{ scale: look.scale }] };
  });
  /* S 그림 — 판 위, S 자리 그대로(열릴 때 녹아들고 닫힐 때 다시 선다). S 를 거치지 않으면 없다 */
  const markStyle = useAnimatedStyle(() => {
    const at = closing.value ? closeTo.value : fromRect.value;
    if (!at) return { opacity: 0, left: -100, top: -100 };
    return { opacity: closing.value ? markOnClose(u.value) : markOnOpen(t.value), left: at.x, top: at.y };
  });
  const dimStyle = useAnimatedStyle(() => {
    const open = closing.value ? 1 - u.value : Math.min(1, t.value);
    return { opacity: dimFor(d.value, drop.value, spanFor(geom.value, kbH.value)) * open * fade.value };
  });

  const scrollGesture = useMemo(() => Gesture.Native(), []);
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-6, 6])
        .failOffsetX([-24, 24])
        .simultaneousWithExternalGesture(scrollGesture)
        .onBegin((e) => {
          startD.set(d.value);
          startDrop.set(drop.value);
          startHeader.set(e.y < HEADER_H);
          startScroll.set(scrollY.value);
        })
        .onUpdate((e) => {
          if (closing.value || t.value < 0.98) return;
          const dy = e.translationY;
          /* 머리 밖에서 시작한 끌기: 높은 창이면 대화가 맨 위이고 아래로 끌 때만 창을 움직인다(나머지는 굴리기) */
          if (!startHeader.value && startD.value >= 1 && (startScroll.value > 0.5 || dy < 0)) return;
          const next = dragSheet(dy + startDrop.value, startD.value, allowCompact.value, spanFor(geom.value, kbH.value));
          d.set(next.d);
          drop.set(next.drop);
        })
        .onEnd((e) => {
          if (closing.value || t.value < 0.98) return;
          if (!startHeader.value && startD.value >= 1 && startScroll.value > 0.5) return;
          const r = releaseSheet(d.value, drop.value, e.velocityY, allowCompact.value);
          if (r.kind === 'close') {
            runOnJS(close)();
            return;
          }
          d.set(withSpring(r.d, SNAP));
          drop.set(withSpring(0, SNAP));
          runOnJS(onDetent)(r.d);
        }),
    [scrollGesture, startD, startDrop, startHeader, startScroll, d, drop, scrollY, closing, t, geom, kbH, allowCompact, close, onDetent]
  );

  const api = useMemo<SurfaceApi>(() => ({ close, expand, scrollY, scrollGesture }), [close, expand, scrollY, scrollGesture]);

  return (
    <SurfaceContext value={api}>
      <View style={StyleSheet.absoluteFill}>
        {/* 뒤 화면 — 어둡게. 누르면 닫기. 열리는 · 닫히는 동안의 누름은 받아만 둔다(밑의 영상이 재생 · 이동되지 않게) */}
        <Pressable
          accessible={false}
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (t.get() >= 0.98 && !closing.get()) close();
          }}
        >
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }, dimStyle]} />
        </Pressable>
        <GestureDetector gesture={pan}>
          <Animated.View
            accessibilityViewIsModal
            onAccessibilityEscape={() => close()}
            style={[
              styles.surface,
              {
                backgroundColor: c.page,
                borderColor: withAlpha(theme === 'light' ? '#0b1220' : '#ffffff', theme === 'light' ? 0.08 : 0.12),
                boxShadow: `0 -2px 24px ${withAlpha('#000000', theme === 'light' ? 0.18 : 0.45)}`,
              },
              surfaceStyle,
            ]}
          >
            <Animated.View style={[styles.content, contentStyle]}>
              <View style={[styles.grabber, { backgroundColor: withAlpha(theme === 'light' ? '#0b1220' : '#ffffff', 0.28) }]} />
              {children}
            </Animated.View>
          </Animated.View>
        </GestureDetector>
        {/* S 그림 — 판 위에서 녹아들고(열림) 다시 선다(닫힘) */}
        <Animated.View pointerEvents="none" style={[styles.mark, markStyle]}>
          <CoachMark size={52} />
        </Animated.View>
      </View>
    </SurfaceContext>
  );
}

const styles = StyleSheet.create({
  surface: { position: 'absolute', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderCurve: 'continuous' },
  content: { position: 'absolute' },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 6 },
  mark: { position: 'absolute', width: 52, height: 52 },
});
