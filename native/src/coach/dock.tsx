import * as Haptics from 'expo-haptics';
import { GlassContainer, GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useRootNavigationState } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Keyboard, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette, useTheme, withAlpha } from '~/lib/ui';
import { rpc } from '~/lib/rpc';
import { Icon } from '~/shell/icon';
import { LOCK_DIM } from '~/shell/locked';
import { pushOpen } from '~/shell/release';
import { TAB_GLYPH, TAB_LABEL_MAX_SCALE, tabColors } from '~/shell/tab-bar';
import {
  DOCK,
  DOCK_MOTION,
  dockBarTakesTouches,
  dockBase,
  dockFrame,
  dockGeometry,
  dockHitFrame,
  dockLabel,
  dockMorphTarget,
  dockPresentation,
  dockPressTarget,
  mix,
  stackOf,
  type DockGeometry,
  type DockPresentation,
  type DockRoute,
} from './dock-model';
import { dockSlotOf, setDockBarTouchable, setDockHeld, useDockShell, useDockSlotVersion, type DockTab } from './dock-store';
import { prefetchCoachChat } from './chat-cache';
import { CoachMark } from './coach-mark';

/**
 * AI 코치 하단 버튼 — 뿌리 화면 묶음(_layout.tsx) 위에 한 번만 붙어 화면이 바뀌어도 살아 있다(2026-12-06 작업 지시).
 * 하단바가 보이는 탭 화면: 하단바 오른쪽 끝 옆(8pt 사이)의 52pt 유리 동그라미(S 하나만, 2026-12-07 R3). 하단바 없는 상세 화면: 하단바 유리가 오른쪽으로
 * 모여 그 동그라미와 하나가 된다. 돌아오면 같은 움직임을 거꾸로 — 유리가 왼쪽으로 펴지며 하단바가 되고 그 탭의 선택이 돌아온다.
 * 코치 창이 위에 떠 있는 동안에도 밑 화면의 모양 그대로 둔다(창이 덮고 있다) — 창이 닫혀 비켜나는 장면에 이미 제자리에 보인다.
 *
 * 진짜 하단바(shell/tab-bar.tsx)는 셸 안에 그대로 두고, 접혀 있거나 움직이는 동안만 셸이 숨긴다(dock-store held). 그동안 이 층이 같은 자리 · 같은
 * 그림의 유리 알약을 대신 그려 이어 보이게 한다. 유리는 늘 불투명 — 테두리(자리 · 폭 · 높이)만 바꾸고 칸 그림 · 선택판 · S 는 따로 옅어진다.
 */

const AnimatedGlass = Animated.createAnimatedComponent(GlassView);
const EASE = Easing.bezier(...DOCK_MOTION.ease);
type InboxStatus = { owner: string; active: boolean; unread: number };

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

function useReduceTransparency(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceTransparencyEnabled().then((v) => live && setOn(v));
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setOn);
    return () => {
      live = false;
      sub.remove();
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
  const keyboard = useKeyboardShown();
  /* 화면이 정한 자리가 바뀌면 다시 그린다 */
  useDockSlotVersion();
  const raw = dockPresentation({ ...shell, stack, keyboard, slotOf: dockSlotOf });
  const { base } = dockBase(stack);
  const onShell = base?.name === 'index' && stack.at(-1)?.name === 'index';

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

  const slot = base ? dockSlotOf(base.key) : null;
  return <DockSurface shown={shown} routeKey={`${base?.key ?? ''}/${stack.at(-1)?.key ?? ''}`} slot={slot && slot !== 'hidden' ? slot : null} />;
}

function DockSurface({ shown, routeKey, slot }: { shown: DockPresentation; routeKey: string; slot: { left: number; bottom: number } | null }) {
  const shell = useDockShell();
  const c = usePalette();
  const theme = useTheme();
  const inset = useSafeAreaInsets();
  const { width: win, height: winH } = useWindowDimensions();
  const geo = dockGeometry(win, inset, shell.tabs.length || 4);
  const reduceMotion = useReducedMotion();
  const reduceTransparency = useReduceTransparency();
  const glass = isLiquidGlassAvailable() && !reduceTransparency;
  const col = tabColors(theme, c.sky, c.muted);

  /*
   * 동그라미 자리 — 기본은 하단바 왼쪽 끝 · 홈 막대 자리 위, 화면이 칸을 정하면 그 칸(영상 비교 도구 줄 왼쪽). 동그라미끼리 화면이 바뀌면
   * 그 자리로 미끄러진다(하단바 없는 화면끼리는 동그라미가 그대로 남는다). 숨어 있을 때는 바로 옮겨 둔다
   */
  const targetLeft = slot?.left ?? geo.circleLeft;
  const targetBottom = slot?.bottom ?? geo.circleBottom;
  const cLeft = useSharedValue(targetLeft);
  const cBottom = useSharedValue(targetBottom);
  useEffect(() => {
    if (shown === 'hidden' || reduceMotion) {
      cLeft.set(targetLeft);
      cBottom.set(targetBottom);
      return;
    }
    cLeft.set(withTiming(targetLeft, { duration: DOCK_MOTION.slideMs, easing: EASE }));
    cBottom.set(withTiming(targetBottom, { duration: DOCK_MOTION.slideMs, easing: EASE }));
  }, [targetLeft, targetBottom, shown, reduceMotion, cLeft, cBottom]);

  /* 0 = 하단바, 1 = 동그라미 */
  const p = useSharedValue(shown === 'circle' ? 1 : 0);
  /* 지금 가는 모양 — S 를 누르는 자리는 움직이는 S 가 아니라 여기(dock-model dockHitFrame) */
  const goal = useSharedValue<0 | 1>(shown === 'circle' ? 1 : 0);
  const glyphIn = useSharedValue(shown === 'hidden' ? 0 : 1);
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
      setDockHeld(false);
      setDockBarTouchable(false);
      glyphIn.set(0);
      return;
    }
    const target = dockMorphTarget(from, shown);
    if (from === 'hidden' || target === null || reduceMotion) {
      /* 숨어 있다 나타남 · 움직임 줄이기 — 끝 모양으로 바로, S 만 살짝 */
      cancelAnimation(p);
      p.set(shown === 'circle' ? 1 : 0);
      goal.set(shown === 'circle' ? 1 : 0);
      setDockHeld(shown === 'circle');
      setDockBarTouchable(false);
      glyphIn.set(reduceMotion || from !== 'hidden' ? 1 : withTiming(1, { duration: DOCK_MOTION.glyphInMs }));
      return;
    }
    /* 하단바 ↔ 동그라미 — 하나의 진행 값을 지금 자리에서 목표로(끊겨도 거기서 되돌아간다) */
    setDockHeld(true);
    /* 펼치는 동안 누른 탭은 숨은 진짜 하단바가 받는다 — 지나가는 S 가 아니라(돌아오며 홈 탭을 누르면 코치가 열리던 것) */
    setDockBarTouchable(dockBarTakesTouches(target));
    goal.set(target);
    glyphIn.set(1);
    const span = target === 1 ? DOCK_MOTION.collapseMs : DOCK_MOTION.expandMs;
    const left = Math.abs(target - p.get());
    p.set(
      withTiming(target, { duration: Math.max(80, span * left), easing: EASE }, (done) => {
        if (done) runOnJS(settle)(id, target);
      })
    );
  }, [shown, reduceMotion, p, goal, glyphIn, settle]);

  useEffect(
    () => () => {
      setDockHeld(false);
      setDockBarTouchable(false);
    },
    []
  );

  /*
   * 안 읽은 메시지 · 코치를 시작했나 — 계정마다, 보일 때만 30초마다 · 앱이 앞으로 올 때 · 화면이 바뀔 때(코치 창을 닫을 때 포함).
   * 버튼이 보이고 숨는 것은 이것을 기다리지 않는다(창이 비킨 장면에 곧바로 — R3)
   */
  const [status, setStatus] = useState<InboxStatus | null>(null);
  const owner = shell.owner;
  const visible = shown !== 'hidden';
  useEffect(() => {
    if (!visible || !owner) return;
    let live = true;
    let seq = 0;
    const refresh = () => {
      if (AppState.currentState !== 'active') return;
      const n = ++seq;
      void rpc<{ active: boolean; unread: number }>('coach-chat.loadCoachInboxStatus')
        .then((v) => {
          if (live && n === seq) setStatus({ owner, active: v.active, unread: v.unread });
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
  }, [visible, owner, routeKey]);
  const mine = status && status.owner === owner ? status : null;
  const unread = mine?.unread ?? 0;

  const open = async () => {
    void Haptics.selectionAsync();
    let current: { active: boolean } | null = mine;
    if (!current) {
      try {
        current = await rpc<{ active: boolean; unread: number }>('coach-chat.loadCoachInboxStatus');
      } catch {
        current = null;
      }
    }
    if (current?.active) return pushOpen('/coach-chat');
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
    const hit = dockPressTarget({ x, y }, shown, { ...geo, circleLeft: targetLeft, circleBottom: targetBottom }, winH, shell.tabs.length);
    if (hit.kind === 'coach') return void open();
    if (hit.kind === 'tab') {
      const t = shell.tabs[hit.index];
      if (t && t.href !== shell.active) shell.pressTab?.(t.href);
    }
  };

  const discStyle = useAnimatedStyle(() => {
    const f = dockFrame(p.value, { ...geo, circleLeft: cLeft.value, circleBottom: cBottom.value });
    return { left: f.disc.left, bottom: f.disc.bottom, width: f.disc.size, height: f.disc.size };
  });
  const capsuleStyle = useAnimatedStyle(() => {
    const f = dockFrame(p.value, { ...geo, circleLeft: cLeft.value, circleBottom: cBottom.value });
    return { left: f.capsule.left, bottom: f.capsule.bottom, width: f.capsule.width, height: f.capsule.height };
  });
  /* 누르는 자리 — 가는 모양의 S 자리(동그라미끼리 칸이 바뀔 때는 미끄러지는 자리를 따라간다) */
  const hitStyle = useAnimatedStyle(() => {
    const d = dockHitFrame(goal.value, { ...geo, circleLeft: cLeft.value, circleBottom: cBottom.value });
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
  const chosen = tabs.findIndex((t) => t.href === shell.active);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* 떠 있는 그림자 — 유리 밑에(유리 판은 그림자를 못 갖는다) */}
      {morphing ? <Animated.View pointerEvents="none" style={[styles.round, { boxShadow: shadow }, capsuleStyle]} /> : null}
      <Animated.View pointerEvents="none" style={[styles.round, { boxShadow: shadow }, discStyle]} />
      {glass ? (
        /* 두 유리가 가까워지면 하나로 녹는다(iOS 26 유리 묶음) — 손가락은 받지 않는다 */
        <GlassContainer spacing={6} pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
          {morphing ? (
            <AnimatedGlass glassEffectStyle="regular" tintColor={col.tint} colorScheme={theme === 'light' ? 'light' : 'dark'} style={[styles.round, capsuleStyle]} />
          ) : null}
          <AnimatedGlass glassEffectStyle="regular" tintColor={col.tint} colorScheme={theme === 'light' ? 'light' : 'dark'} style={[styles.round, discStyle]} />
        </GlassContainer>
      ) : (
        <>
          {morphing ? <Animated.View pointerEvents="none" style={[styles.round, solid, capsuleStyle]} /> : null}
          <Animated.View pointerEvents="none" style={[styles.round, solid, discStyle]} />
        </>
      )}
      {/* 유리 가장자리 빛 — 하단바와 같은 두께 */}
      {glass ? (
        <>
          {morphing ? <Animated.View pointerEvents="none" style={[styles.round, { boxShadow: col.rim }, capsuleStyle]} /> : null}
          <Animated.View pointerEvents="none" style={[styles.round, { boxShadow: col.rim }, discStyle]} />
        </>
      ) : null}
      {morphing && tabs.length > 0 ? (
        <GhostGlyphs tabs={tabs} chosen={chosen} p={p} geo={geo} cl={cLeft} cb={cBottom} lens={col.lens} lensRim={col.lensRim} on={col.on} off={col.off} />
      ) : null}
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.center, discStyle]}>
        {/* S 표시(coach/coach-mark.tsx — 승인된 싱커 프리즘 유리 그림) — 진짜 유리 동그라미 위에 판이 꼭 맞게 얹힌다(가장자리 빛과 두 겹이 되지 않게) */}
        <Animated.View style={markStyle}>
          <CoachMark size={DOCK.button} />
        </Animated.View>
        {unread > 0 ? (
          <View style={[styles.badge, { backgroundColor: c.danger, borderColor: c.page }]}>
            <Text allowFontScaling={false} style={styles.badgeText}>
              {unread > 9 ? '9+' : unread}
            </Text>
          </View>
        ) : null}
      </Animated.View>
      {/*
       * 하단바로 펼치는 동안 하단바 자리의 누름은 이 층이 받는다 — 뒤로 가는 화면 넘김(약 0.5초) 동안은 손가락이 아직 닫히는 화면(영상 비교)으로 가서
       * 셸의 진짜 하단바까지 오지 않았다(2026-12-07 R3 시뮬레이터, 홈 탭을 눌러도 그대로). 가는 하단바 칸으로 갈라 그 탭을 연다(press — 이미 그 탭이면 그대로)
       */}
      {morphing && shown === 'bar' ? (
        <Pressable
          accessible={false}
          onPress={(e) => press(e.nativeEvent.pageX, e.nativeEvent.pageY)}
          style={{ position: 'absolute', left: geo.left, bottom: geo.barBottom, width: geo.barWidth, height: DOCK.barHeight }}
        />
      ) : null}
      <Animated.View pointerEvents="box-none" style={[styles.hitWrap, hitStyle]}>
        <Pressable
          testID="coach-dock-button"
          accessibilityRole="button"
          accessibilityLabel={dockLabel(unread)}
          accessibilityHint={mine?.active === false ? '코치를 시작하는 화면으로 가요.' : undefined}
          onPress={(e) => press(e.nativeEvent.pageX, e.nativeEvent.pageY)}
          /* VoiceOver 두 번 탭은 손가락 자리가 없다 — 자리 판정 없이 코치 */
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'activate') void open();
          }}
          hitSlop={4}
          style={({ pressed }) => [styles.hit, pressed && { transform: [{ scale: 0.92 }] }]}
        />
      </Animated.View>
    </View>
  );
}

/**
 * 접히고 펴지는 동안 대신 그리는 칸 그림 · 선택판 — 셸 하단바(TabFace)와 같은 자리 · 같은 그림. 글자는 늘 같은 비율로만 줄인다(늘이지 않는다).
 * 손가락 · VoiceOver 는 받지 않는다(보이지 않는 칸이 눌리지 않게).
 */
function GhostGlyphs({ tabs, chosen, p, geo, cl, cb, lens, lensRim, on, off }: {
  tabs: DockTab[];
  chosen: number;
  p: SharedValue<number>;
  geo: DockGeometry;
  cl: SharedValue<number>;
  cb: SharedValue<number>;
  lens: string;
  lensRim: string;
  on: string;
  off: string;
}) {
  const cell = (geo.barWidth - 8) / Math.max(1, tabs.length);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      {chosen >= 0 ? <GhostLens k={chosen} cell={cell} p={p} geo={geo} cl={cl} cb={cb} color={lens} rim={lensRim} /> : null}
      {tabs.map((t, k) => (
        <GhostTab key={t.href} tab={t} k={k} isChosen={k === chosen} cell={cell} p={p} geo={geo} cl={cl} cb={cb} color={k === chosen ? on : off} />
      ))}
    </View>
  );
}

function GhostLens({ k, cell, p, geo, cl, cb, color, rim }: { k: number; cell: number; p: SharedValue<number>; geo: DockGeometry; cl: SharedValue<number>; cb: SharedValue<number>; color: string; rim: string }) {
  const style = useAnimatedStyle(() => {
    const f = dockFrame(p.value, { ...geo, circleLeft: cl.value, circleBottom: cb.value });
    return {
      opacity: f.lens,
      left: geo.left + 4 + cell * k,
      bottom: f.capsule.bottom + (f.capsule.height - 52) / 2,
    };
  });
  return <Animated.View style={[styles.ghostLens, { width: cell, backgroundColor: color, boxShadow: rim }, style]} />;
}

function GhostTab({ tab, k, isChosen, cell, p, geo, cl, cb, color }: {
  tab: DockTab;
  k: number;
  isChosen: boolean;
  cell: number;
  p: SharedValue<number>;
  geo: DockGeometry;
  cl: SharedValue<number>;
  cb: SharedValue<number>;
  color: string;
}) {
  const slot = geo.left + 4 + cell * (k + 0.5);
  const style = useAnimatedStyle(() => {
    const f = dockFrame(p.value, { ...geo, circleLeft: cl.value, circleBottom: cb.value });
    const center = isChosen ? mix(slot, f.capsule.left + f.capsule.width / 2, f.gather) : slot;
    const shown = isChosen ? f.chosen : f.others;
    return {
      opacity: shown,
      left: center - cell / 2,
      bottom: f.capsule.bottom + (f.capsule.height - 52) / 2,
      transform: [{ scale: mix(isChosen ? 0.7 : 0.6, 1, shown) }],
    };
  });
  const beta = tab.locked && tab.lockReason === 'beta';
  return (
    <Animated.View style={[styles.ghostItem, { width: cell }, tab.locked && !beta && { opacity: 0.55 }, style]}>
      <View style={beta ? { opacity: LOCK_DIM } : undefined}>
        <Icon name={TAB_GLYPH[tab.icon] ?? 'house'} size={26} color={color} filled={isChosen && !beta} />
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={TAB_LABEL_MAX_SCALE}
        style={[styles.label, { color, fontWeight: isChosen ? '600' : '500' }, beta && { opacity: LOCK_DIM + 0.17 }]}
      >
        {tab.label}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  round: { position: 'absolute', borderRadius: 999 },
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  hitWrap: { position: 'absolute' },
  hit: { flex: 1, borderRadius: 999 },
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
  ghostLens: { position: 'absolute', height: 52, borderRadius: 999 },
  ghostItem: { position: 'absolute', height: 52, alignItems: 'center', justifyContent: 'center', gap: 2, paddingTop: 2 },
  label: { fontSize: 11 },
});
