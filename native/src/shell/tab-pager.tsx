import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { usePalette } from '~/lib/ui';
import { lastWriteAt } from '~/lib/rpc';
import { beginMotion, endMotion, whenStill } from '~/shell/transition';
import { useTabReduceMotion } from './tab-motion-preference';
import { pagerOffsets, pagerSlide, shouldSlide } from './tab-pager-motion';
import Animated, { Easing, runOnJS, runOnUI, ReduceMotion, type SharedValue, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

/** Each mounted page keeps its scroll state. Only the selected page refreshes through useOnTabActive. */
const ActiveCtx = createContext(true);

/** 한 탭 안에서 판을 나눌 때(투구 네 화면) — 안쪽 판이 보이는지로 좁힌다 */
export const TabActiveProvider = ActiveCtx.Provider;

/** 이 판이 지금 보이는가 */
export const useTabActive = () => useContext(ActiveCtx);

/*
 * 탭을 금방 다시 보면 새로 받지 않는 시간 — 웹 next.config.ts staleTimes.dynamic(30초)과 같다. 탭을 오갈 때마다 홈이 서버 동작 다섯을
 * 부르고 그 안에 무거운 계산(오늘 상태 · 추천)이 있어 Vercel 계산 시간의 대부분이 여기서 나갔다(2026-10-21, 무료 한도 4시간의 81%).
 * 그사이 어디서든 서버에 썼으면(lib/rpc markWrite) 바로 받는다.
 */
const STALE_MS = 30_000;

/**
 * 판이 숨었다가 다시 보일 때 — 처음 붙을 때는 안 부른다(그때는 화면이 스스로 받는다). 30초 안 · 쓴 것 없음이면 건너뛴다.
 * 판이 미끄러져 다 들어온 뒤에 받는다(2026-10-26 2차 — 예전엔 보이자마자 받아, 받은 값을 그리는 일이 미끄러짐과 겹쳤다). 그 사이 다른 탭으로
 * 옮기면 그만둔다(받지 않은 채로 남아 다음에 보일 때 받는다).
 */
export function useOnTabActive(cb: () => void) {
  const active = useTabActive();
  const was = useRef(active);
  const latest = useRef(cb);
  const ranAt = useRef(0);
  useEffect(() => {
    latest.current = cb;
    if (ranAt.current === 0) ranAt.current = Date.now();
  });
  useEffect(() => {
    const back = active && !was.current;
    was.current = active;
    if (!back || (Date.now() - ranAt.current < STALE_MS && lastWriteAt() <= ranAt.current)) return;
    return whenStill(() => {
      ranAt.current = Date.now();
      latest.current();
    });
  }, [active]);
}

/*
 * 위에 쌓인 앱 화면(체크인 · 투구 기록 · 운동 · 설정 · 더보기)을 닫고 돌아올 때 — 판 넷이 다 붙어 있어 예전엔 닫을 때마다 넷이 함께 서버를
 * 4~6번 불렀고, 그것도 닫히는 움직임 한가운데였다(뒤로 쓸 때 끊기고 닫힌 뒤 홈이 튐, 2026-10-24 전체 검토). 이제 보이는 판만, 30초 안 ·
 * 쓴 것 없음이면 건너뛰고, 닫히는 움직임이 끝난 뒤에 받는다 — 끝은 화면 넘김 알림으로 본다(shell/transition.ts whenStill, 예전엔 400ms 어림).
 * 뒤로 쓸다 그만두면 돌아온 것(focus)이 아니라 부르지 않는다. first 면 처음 붙을 때도 받는다(그 화면이 스스로 안 받을 때).
 */
export function useFocusRefresh(cb: () => void, { first = false }: { first?: boolean } = {}) {
  const active = useTabActive();
  const latest = useRef(cb);
  const ranAt = useRef(0);
  const seen = useRef(false);
  const activeRef = useRef(active);
  useEffect(() => {
    latest.current = cb;
    activeRef.current = active;
  });
  useFocusEffect(
    useCallback(() => {
      const firstTime = !seen.current;
      seen.current = true;
      if (firstTime) {
        if (!first) ranAt.current = Date.now();
        else {
          ranAt.current = Date.now();
          latest.current();
        }
        return;
      }
      if (!activeRef.current || (Date.now() - ranAt.current < STALE_MS && lastWriteAt() <= ranAt.current)) return;
      return whenStill(() => {
        ranAt.current = Date.now();
        latest.current();
      });
    }, [first])
  );
}

/*
 * 지금 탭을 다시 누름 — 그 탭의 첫 화면을 맨 위로(웹 mobile-tabs onClick). 보이는 판만 듣는다(useRetapTop).
 */
const retaps = new Set<() => void>();
export const emitRetap = () => retaps.forEach((f) => f());
/** 판 안의 ScrollView 를 맨 위로 굴리게 — ref 의 scrollTo 를 부른다 */
export function useRetapTop(scrollTo: () => void) {
  const active = useTabActive();
  const latest = useRef(scrollTo);
  useEffect(() => {
    latest.current = scrollTo;
  });
  useEffect(() => {
    if (!active) return;
    const f = () => latest.current();
    retaps.add(f);
    return () => {
      retaps.delete(f);
    };
  }, [active]);
}

// Leave enough travel after the first few frames for a distant tap to read as one continuous motion.
const EASE = Easing.bezier(0.36, 0.04, 0.36, 1);

/** Adjacent and distant destinations both travel one viewport. Never pass through skipped screens. */
const FADE_MS = 160;

export function TabPager({ index, visible, slots }: { index: number; visible: boolean; slots: (ReactNode | null)[] }) {
  const { width } = useWindowDimensions();
  const c = usePalette();
  const reduce = useTabReduceMotion();
  const count = slots.length;
  const offsets = useSharedValue(pagerOffsets(count, index));
  const shown = useSharedValue(visible ? 1 : 0);
  const before = useRef({ index, visible, width });
  const generation = useRef(0);
  const finishSlide = useCallback((id: number) => {
    if (id === generation.current) endMotion('pager');
  }, []);
  const fadeGeneration = useRef(0);
  const finishFade = useCallback((id: number) => {
    if (id === fadeGeneration.current) endMotion('pager-fade');
  }, []);
  useLayoutEffect(() => {
    const previous = before.current;
    const next = { index, visible, width };
    before.current = next;
    // Register a visibility transition before releasing a slide. endMotion wakes pending refreshes.
    if (previous.visible !== visible && !reduce) {
      const fadeId = ++fadeGeneration.current;
      beginMotion('pager-fade');
      shown.set(withTiming(visible ? 1 : 0, {
        duration: FADE_MS, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never,
      }, done => {
        if (done) runOnJS(finishFade)(fadeId);
      }));
    } else if (reduce) {
      fadeGeneration.current++;
      shown.set(visible ? 1 : 0);
      endMotion('pager-fade');
    }

    const id = ++generation.current;
    if (shouldSlide(previous, next, reduce)) {
      beginMotion('pager');
      runOnUI((from: number, to: number, token: number) => {
        'worklet';
        const { start, align, alignMs, end, duration } = pagerSlide(offsets.get(), from, to);
        if (duration === 0) {
          offsets.set(end);
          runOnJS(finishSlide)(token);
          return;
        }
        offsets.set(start);
        const slide = withTiming(end, { duration, easing: EASE, reduceMotion: ReduceMotion.Never }, done => {
          if (done) runOnJS(finishSlide)(token);
        });
        offsets.set(align
          ? withSequence(ReduceMotion.Never,
              withTiming(align, { duration: alignMs, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }),
              slide)
          : slide);
      })(previous.index, index, id);
    } else {
      offsets.set(pagerOffsets(count, index));
      endMotion('pager');
    }
  }, [index, visible, width, count, reduce, offsets, shown, finishSlide, finishFade]);
  useLayoutEffect(() => () => {
    generation.current++;
    fadeGeneration.current++;
    endMotion('pager');
    endMotion('pager-fade');
  }, []);
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    <Animated.View pointerEvents={visible ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.viewport, { backgroundColor: c.page }, fade]}>
      {slots.map((slot, i) => (
        <PagerPage key={i} position={i} width={width} offsets={offsets} active={visible && i === index}>
          {slot}
        </PagerPage>
      ))}
    </Animated.View>
  );
}

/** Keep each page and its scroll state mounted. Only the destination participates in input and accessibility. */
function PagerPage({ position, width, offsets, active, children }: {
  position: number; width: number; offsets: SharedValue<number[]>; active: boolean; children: ReactNode;
}) {
  const frame = useAnimatedStyle(() => ({
    transform: [{ translateX: (offsets.value[position] ?? 1) * width }],
  }));
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, frame]}
      pointerEvents={active ? 'box-none' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
    >
      <ActiveCtx.Provider value={active}>{children}</ActiveCtx.Provider>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ viewport: { overflow: 'hidden' } });
