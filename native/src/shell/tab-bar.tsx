import * as Haptics from 'expo-haptics';
import { SystemTabBar } from './system-tab-bar';
import { canUseSystemTabs } from './system-tab-model';
import { emitRetap } from './tab-pager';
import { GlassContainer, GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import Animated, { Easing, Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette, useTheme, withAlpha } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { LOCK_DIM, LockBadge } from '~/shell/locked';
import { enabledMotion, glassTapPulse } from './glass-feedback';
import { useReduceTransparency, useTabReduceMotion } from './tab-motion-preference';
import { lessonRail } from '~/coach/dock-lesson';
import { sinkerBarCompact, sinkerLessonDock, setSystemTabs } from './tab-bar-compact';
import { ICON_BAR, TAB_MOTION, iconBarHoldGrowth, iconBarLayout, iconBarLensCenter, iconBarPaintedBottom, tabDragPosition, tabIndexAt, tabReleaseIndex } from './tab-bar-motion';

/** Sinker rail centerline inside its 62 pt box. */
const ICON_MID = ICON_BAR.painted / 2;

/**
 * 앱 아래 탭 막대 — 2026-10-25 App Store 참고 영상의 잡기·끌기·놓기를 따른다. 바닥에서 떠 있는 둥근 유리 알약(양옆 20 · 칸 52 · 알약 62 · 밑 틈은 홈 막대 자리에
 * 13 걸쳐), 짧은 탭은 선택판이 미끄러지고 잡은 채 끌 때는 큰 유리 렌즈가 손가락을 따른다. 테마마다 그 색의 유리 — 라이트: 흰 유리 · 고른 칸 파랑,
 * 다크: 검은 유리 · 흰 글자, 네이비: 남색 유리. iOS 26 이면 진짜 유리(GlassView), 아니면 웹 CSS 의 반투명 색.
 * 탭 이름 · 주소 · 잠김은 사이트가 알려 준다(components/app-shell/expo-tabs.tsx).
 */
/** locked — 누르면 그 기능의 첫 설정(setup), 또는 출시 전 베타라 안내만 하고 안 옮김(beta — 2026-10-29, native/src/shell/release.ts) */
export type ShellTab = { href: string; label: string; icon: string; locked?: boolean; lockReason?: 'setup' | 'beta' };

export const DEFAULT_TABS: ShellTab[] = [
  /*
   * 싱커 앱은 투구 · 홈 · 트레이닝 · 기록 순서. 서버에서 받은 탭도 orderSinkerTabs로 맞춘다.
   * 사이트 탭이 오기 전 · 꺼진 망에서 켤 때 이 차례로 그린다. 옛 사이트(판 14 탭)를 받으면 기록은 투구 탭 고르개로 돌아간다(pitch/seg.tsx).
   * 더보기는 각 탭 위 오른쪽 메뉴(shell/menu-button.tsx)
   */
  { href: '/videos', label: '투구', icon: 'baseball' },
  { href: '/today', label: '홈', icon: 'home' },
  { href: '/training?view=home', label: '트레이닝', icon: 'dumbbell' },
  { href: '/records', label: '기록', icon: 'records' },
  { href: '/coach', label: '코치', icon: 'coach' },
];

/** 싱커 앱에는 덕아웃을 두지 않는다(2026-12-06 김민: "하단바에서도 빼고") — 사이트가 보내는 탭 · 메뉴에서 덕아웃 칸을 뺀다. 별도 덕아웃 앱은 그대로 */
export const DUGOUT_TAB_HREF = '/?dugout=1';
export const withoutDugout = <T extends { href: string }>(items: T[]): T[] => items.filter((i) => i.href !== DUGOUT_TAB_HREF);

/**
 * 투구을 누르면 갈아 끼우는 종목 바(웹 lib/nav.ts SPORT_BARS — ‹ 는 TabBar back 이 따로 그린다). 사이트가 잠금을 입혀 보내 주고({ t: 'tabs', sports }),
 * 이것은 그 전에 쓰는 기본값이다.
 */
export type SportKey = 'pitch';
export const DEFAULT_SPORT_BARS: Record<SportKey, ShellTab[]> = {
  /* 첫 칸 = 종목 홈(이름은 종목 이름, 2026-10-20 김민), 기록은 ?view=log — 웹 lib/nav.ts SPORT_BARS */
  pitch: [
    { href: '/videos', label: '투구', icon: 'baseball' },
    { href: '/videos?view=log', label: '기록', icon: 'calendar' },
    { href: '/training?sport=pitch', label: '트레이닝', icon: 'dumbbell' },
    { href: '/training?view=armcare', label: '암케어', icon: 'heart' },
    { href: '/training?view=mechanics', label: '투구 레슨', icon: 'target' },
  ],
};

/** 지금 주소가 어느 종목 안인지(null = 기본 막대) — 웹 lib/nav.ts sportOf 와 같은 규칙 */
export function sportOfPath(path: string, search: string): SportKey | null {
  if (path === '/videos' || path.startsWith('/videos/') || path.startsWith('/pitch-log/')) return 'pitch';
  if (path === '/training') {
    const sp = new URLSearchParams(search);
    const view = sp.get('view');
    if (view === 'home' || view === 'last') return null;
    if (view === 'armcare' || view === 'mechanics') return 'pitch';
    return 'pitch';
  }
  if (path === '/training/setup') return 'pitch';
  return null;
}

/* 웹 하단 탭과 같은 선 그림(nav-icons.tsx · glyphs.tsx Squares) — 26px */
export const TAB_GLYPH: Record<string, IconName> = {
  home: 'house',
  baseball: 'baseball',
  pitcher: 'pitcher',
  video: 'film',
  dumbbell: 'dumbbell',
  /* 타격 탭 · 종목 바(2026-10-20) */
  bat: 'baseball-bat',
  /* 기록 · 암케어 — 둥근 그림(2026-10-22, 웹 nav-icons.tsx 와 같게) */
  calendar: 'log',
  heart: 'armcare',
  back: 'back',
  target: 'pitcher',
  body: 'pitcher',
  batter: 'batter',
  utensils: 'utensils',
  community: 'messages-square',
  /* 기록 탭(막대 그래프) · 덕아웃 탭(사람 둘) — 2026-10-29 확정 디자인 */
  records: 'chart-no-axes-column',
  users: 'people',
  /* 코치 탭(2026-11-01) — 반짝이 그림은 안 쓴다(김민 규칙) */
  coach: 'clipboard-list',
  menu: 'squares',
  /* 커뮤니티 하단바(app/community/index.tsx) — 'community' 는 위(넷째 탭과 같은 그림) */
  flame: 'flame',
  book: 'book-open',
  pencil: 'pencil',
  /* 팀 · 레슨장 공간 탭(lib/org/space-nav.ts spaceTabs, 2026-10-26 S단계) */
  schedule: 'calendar-days',
  people: 'people',
  homework: 'clipboard-list',
  /* 덕아웃 앱 탭(src/dugout/site.ts) */
  market: 'market',
  chat: 'chat',
  user: 'user-round',
};

/**
 * 탭 막대가 차지하는 높이(홈 막대 자리 빼고) — 본문 끝 여백이 쓴다. 떠 있는 알약의 윗변은 바닥에서 '홈 막대 자리 − 13 + 62'(아이폰 34 → 83)라
 * 예전 막대(49 + 34)와 같은 자리다. 웹 globals.css 'Expo 앱 탭'의 --tab-bar-top 도 같은 값.
 */
export const TAB_BAR_HEIGHT = 49;

const ITEM_H = TAB_MOTION.height;
const PAD = TAB_MOTION.pillPadding;

/**
 * 탭 막대가 화면 바닥에서 가리는 높이 = 알약 윗변까지(2026-10-26 아이폰 레이아웃 점검). 알약 60(칸 52 + 위아래 4) + 밑 틈(홈 막대 자리 − 13, 12 보다 좁지 않게).
 * 홈 막대 34(노치 아이폰) 81 · 홈 단추 아이폰(SE 꼴, 0) 72. 탭 위 본문은 이만큼 + 여유를 비운다 — 앱 ScrollView 는 바닥 안전 영역을 저절로 더하지 않는다
 * (RN contentInsetAdjustmentBehavior 기본 never). 예전엔 49 + 24 = 73 만 비워 노치 아이폰에서 끝 8pt 가 막대 밑에 깔렸다.
 * 웹 globals.css 'Expo 앱 탭'의 --tab-bar-top 은 2026-12-10 부터 싱커 아이콘 하단바 iconBarOcclusion(tab-bar-motion.ts)을 따른다 — 그 식을 바꾸면 둘 다.
 */
export function tabBarOcclusion(insetBottom: number): number {
  return Math.max(insetBottom - 13, 12) + ITEM_H + PAD * 2;
}

/** 지금 기기의 탭 막대 가림 높이 — tabBarOcclusion(안전 영역 바닥) */
export function useTabBarOcclusion(): number {
  return tabBarOcclusion(useSafeAreaInsets().bottom);
}
// 손을 놓을 때만 칸 중심으로 스프링. 끌 때는 손가락 좌표를 그대로 따른다.
const POS_SPRING = { ...TAB_MOTION.positionSpring, ...enabledMotion };
/** 시스템이 취소한 접촉을 탭으로 볼 가장 긴 시간 — 100~150ms 누름은 원래 끝 알림으로 잘 왔다 */
const QUICK_TAP_MS = 120;
const LIFT_SPRING = { ...TAB_MOTION.liftSpring, ...enabledMotion };
/*
 * 딴 하단바로 갈아타기 — 토스뱅크 '증권'(2026-10-20 김민 화면 녹화)처럼 들어오는 순간 옛 막대 자리를 덮은 알약에 고른 탭 하나만 남고,
 * 가운데로 오므라들었다가 왼쪽의 동그란 ← 와 새 탭들로 펴진다(약 0.38초). ← 를 누르면 거꾸로 오므라들며 앞 화면으로.
 */
const MORPH_EASE = Easing.bezier(0.32, 0.72, 0, 1);
const BACK = ITEM_H + PAD * 2;
const BACK_GAP = 8;
/** 하단바 글자가 시스템 글자 크기를 따라 커지는 한도 — 위 TabFace 주석 */
const TAB_LABEL_MAX_SCALE = 1.3;
/** 막대 줄의 가장 넓은 폭(웹 mobile-tabs max-w-md) */
const LINE_MAX = 448;

/** 테마마다 알약 · 렌즈 · 글자 색 — globals.css [data-tab-bar] 의 --tab-base · --tab-edge · --lens-ink · --tab-on · --tab-off */
/** accent = 고른 칸 색(라이트 · 네이비) — 덕아웃 앱은 초록(웹 [data-brand='dugout'] 의 --tab-on). 다크는 둘 다 흰색 */
export type TabAccent = { light: string; navy: string };

export function tabColors(theme: 'light' | 'dark' | 'navy', sky: string, muted: string, accent?: TabAccent, more = 0) {
  /*
   * rim = 유리 가장자리 빛(위는 밝게 · 아래는 옅게), tint = 진짜 유리에 얹는 색, lensRim = 렌즈 캡슐의 빛,
   * touchGlow = 싱커 아이콘 하단바를 누르고 있는 동안 막대 전체에 얹는 옅은 빛(참고 영상: 막대 밝기 26 → 40).
   * lensEdge · lensTint = 누르고 있는 맑은 렌즈의 위아래 하이라이트 · 색. 라이트에서는 맑은 유리가 밝은 바탕에서 흰 판이 되어 옅은 어두운 색을 얹어 투명하게 맞춘다(2026-12-11 시뮬레이터 측정: 255 → 213, 막대 212).
   * tint · base 는 2026-10-20 김민 "뒤가 너무 비쳐 하단바가 잘 안 보인다"로 진하게(tint 0.3 → 0.5~0.58, base +0.04~0.06)
   */
  if (theme === 'dark')
    return {
      base: `rgba(28,28,30,${0.93 + more / 2})`, edge: 'rgba(255,255,255,0.18)', lens: 'rgba(255,255,255,0.16)', on: '#ffffff', off: 'rgba(255,255,255,0.62)', shadow: '#000000',
      tint: `rgba(0,0,0,${0.5 + more})`, rim: 'inset 0 1px 0 rgba(255,255,255,0.28), inset 0 -1px 0 rgba(255,255,255,0.06), inset 0 0 0 0.5px rgba(255,255,255,0.16)',
      lensRim: 'inset 0 1px 0 rgba(255,255,255,0.22), 0 2px 8px rgba(0,0,0,0.35)', drop: 0.55,
      glassRim: 'inset 0 1px 1px rgba(255,255,255,0.55), inset 0 0 0 1px rgba(255,255,255,0.22), 0 8px 22px rgba(0,0,0,0.45)', touchGlow: 'rgba(255,255,255,0.06)', lensEdge: 'inset 0 1px 1px rgba(255,255,255,0.24), inset 0 -1px 1px rgba(28,36,52,0.13)' as string | undefined, lensTint: undefined as string | undefined,
    };
  if (theme === 'navy')
    return {
      base: `rgba(20,29,43,${0.94 + more / 2})`, edge: 'rgba(180,205,240,0.2)', lens: 'rgba(200,220,255,0.16)', on: accent?.navy ?? '#7dd3fc', off: 'rgba(200,220,255,0.6)', shadow: '#030812',
      tint: `rgba(14,30,60,${0.58 + more})`, rim: 'inset 0 1px 0 rgba(200,225,255,0.3), inset 0 -1px 0 rgba(200,225,255,0.06), inset 0 0 0 0.5px rgba(200,225,255,0.16)',
      lensRim: 'inset 0 1px 0 rgba(220,235,255,0.25), 0 2px 8px rgba(0,0,0,0.35)', drop: 0.55,
      glassRim: 'inset 0 1px 1px rgba(220,235,255,0.55), inset 0 0 0 1px rgba(200,225,255,0.22), 0 8px 22px rgba(0,0,0,0.45)', touchGlow: 'rgba(210,228,255,0.06)', lensEdge: 'inset 0 1px 1px rgba(230,242,255,0.24), inset 0 -1px 1px rgba(22,42,76,0.13)' as string | undefined, lensTint: undefined as string | undefined,
    };
  return {
    base: `rgba(255,255,255,${0.92 + more / 2})`, edge: 'rgba(255,255,255,0.9)', lens: 'rgba(120,130,150,0.16)', on: accent?.light ?? sky, off: '#26262a', shadow: '#141e32',
    tint: `rgba(255,255,255,${0.55 + more})`, rim: 'inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -1px 0 rgba(255,255,255,0.35), inset 0 0 0 0.5px rgba(255,255,255,0.6)',
    lensRim: 'inset 0 1px 0 rgba(255,255,255,0.7), 0 1px 4px rgba(20,30,50,0.1)', drop: 0.3,
    glassRim: 'inset 0 1px 1px rgba(255,255,255,0.95), inset 0 -1px 1px rgba(255,255,255,0.5), inset 0 0 0 1px rgba(255,255,255,0.6), 0 6px 18px rgba(20,30,50,0.18)', touchGlow: 'rgba(255,255,255,0.12)', lensEdge: undefined as string | undefined, lensTint: 'rgba(20,30,50,0.26)' as string | undefined,
  };
}

export function TabBar({
  tabs,
  active,
  onPress,
  back,
  enter = false,
  accent,
  frosted = false,
  compact,
  labels = false,
  onExpand,
  popTo = null,
  lead = 0,
  trail = 0,
}: {
  tabs: ShellTab[];
  active: string | null;
  onPress: (t: ShellTab) => void;
  /**
   * 이 탭의 하위 화면에 있으면 그 탭 href — 그 탭을 다시 누르면 맨 위로 굴리는 대신 첫 화면으로 돌아간다(아이폰 하단바와 같다,
   * 2026-10-27 투구 하위 화면이 종목 바 대신 하단바를 그대로 쓰게 되면서)
   */
  popTo?: string | null;
  /** 왼쪽에 따로 떨어진 동그란 ← (딴 하단바에서 앞 화면으로) */
  back?: () => void;
  /** 처음 붙을 때 옛 막대에서 오므렸다 펴지며 들어온다 */
  enter?: boolean;
  accent?: TabAccent;
  /**
   * 젖빛 유리(글래스모피즘) — 뒤를 흐리게 거르는 'regular' 유리에 색을 조금 더(+0.06). 예전 'clear' 는 뒤가 그대로 비쳐, 흰 덕아웃 화면 위에서는
   * 유리가 안 보이고 막대가 묽었다(2026-10-25 김민: "글라스모피즘 효과 · 아주 조금만 더 불투명하게"). 덕아웃 앱만 켠다
   */
  frosted?: boolean;
  /** Sinker main bar. Other tab bars keep their existing labels and material. */
  compact?: boolean;
  /** Short names under the icons of the Sinker rail (the four Pitch panes). */
  labels?: boolean;
  onExpand?: () => void;
  /**
   * 오른쪽에 비워 둘 폭(사이 8 포함) — AI 코치 S 가 하단바 오른쪽 끝 옆에 선다(2026-12-07 R3, coach/dock-model.ts dockBarReserve). 하단바 줄(최대 448)
   * 안에서 알약이 그만큼 좁아진다. 0 이면 예전 그대로
   */
  trail?: number;
  /** Width reserved for a separate Pitch exit, including its gap. */
  lead?: number;
}) {
  const c = usePalette();
  const theme = useTheme();
  const inset = useSafeAreaInsets();
  const col = tabColors(theme, c.sky, c.muted, accent, frosted ? 0.06 : 0);
  const iconOnly = compact !== undefined;
  const reduceTransparency = useReduceTransparency();
  /* Sinker rail: Reduce Transparency uses the accessible solid fallback (same as the Coach disc) */
  const glass = isLiquidGlassAvailable() && !(iconOnly && reduceTransparency);
  /*
   * 홈 막대 자리에 13 걸쳐(밖에서는 12 보다 좁지 않게) — 웹 --tab-bar-gap.
   * Sinker rail: positioned by its painted lower edge (raise counted once in iconBarPaintedBottom).
   */
  const gap = iconOnly ? iconBarPaintedBottom(inset.bottom) : Math.max(inset.bottom - 13, 12);
  const index = Math.max(0, tabs.findIndex((t) => t.href === active));
  const showLens = tabs.some((t) => t.href === active);
  /*
   * 처음 폭은 화면 폭으로 셈해 둔다 — 0 으로 두면 재기 전 한 장면을 숨겨(종목 바로 갈아탈 때마다) 막대가 깜빡 사라졌다(2026-10-24 두 번째 검토).
   * 잰 값(onLayout)이 오면 그것으로
   */
  const { width: win, height: winH } = useWindowDimensions();
  const [width, setWidth] = useState(
    () => Math.min(win - Math.max(20, inset.left) - Math.max(20, inset.right), LINE_MAX) - (back ? BACK + BACK_GAP : 0) - trail - lead
  );
  const cell = width > 0 ? (width - PAD * 2) / Math.max(1, tabs.length) : 0;
  const reduce = useTabReduceMotion();
  const rebound = useSharedValue(1);
  /*
   * Sinker rail compaction (SINKER-TAB-GLASS r1): the Coach stays at its full size. Only the glass frame
   * reshapes; glyphs move with their cells and scale uniformly. Other bars keep a local, always-expanded value.
   */
  const localCompact = useSharedValue(0);
  const cp = iconOnly ? sinkerBarCompact : localCompact;
  useEffect(() => {
    if (!iconOnly) return;
    if (reduce) rebound.set(1);
    const target = compact ? 1 : 0;
    sinkerBarCompact.set(reduce ? target : withSpring(target, { ...TAB_MOTION.compactSpring, ...enabledMotion }));
  }, [iconOnly, compact, reduce, rebound]);
  /* Row width that holds the rail, the visible gap and the Coach disc (trail = disc + gap when Coach sits beside the rail) */
  const line = width + trail;
  const beside = trail > 0;
  const count = tabs.length;
  /* 갈아타기 진행(0 = 옛 막대 자리를 덮은 알약에 고른 탭 하나, 1 = 다 펴짐) */
  const open = useSharedValue(enter && !reduce ? 0 : 1);
  useEffect(() => {
    if (enter && !reduce) open.set(withTiming(1, { ...enabledMotion, duration: 380, easing: MORPH_EASE }));
  }, [enter, reduce, open]);
  /* 알약 좌표에서 막대 줄(← 자리까지)의 가운데 — 오므라든 알약 · 고른 탭이 여기 모인다 */
  const side = back ? BACK + BACK_GAP : 0;
  const mid = (width - side) / 2;
  const leave = () => {
    if (!back) return;
    void Haptics.selectionAsync();
    /* 오므라드는 움직임이 끝난 뒤에 옮긴다 — 바로 옮기면 이 막대가 그 장면에 떨어져 나가는 연출이 안 보였다 */
    if (reduce) return back();
    open.set(
      withTiming(0, { ...enabledMotion, duration: 220, easing: MORPH_EASE }, (done) => {
        if (done) runOnJS(back)();
      })
    );
  };

  const pos = useSharedValue(index);
  const preview = useSharedValue(index);
  const committed = useSharedValue(index);
  const lift = useSharedValue(0);
  const dragY = useSharedValue(0);
  const speed = useSharedValue(0);
  const touching = useSharedValue(false);
  const shown = useSharedValue(showLens ? 1 : 0);
  const [lensGlass, setLensGlass] = useState(false);
  /*
   * 손가락 처리(JS)가 읽는 값은 JS 쪽 거울에서 — 공유 값을 JS 에서 .get() 하면 UI 스레드에 묻고 답을 기다려, UI 가 바쁘면 손가락 처리가 그만큼 밀렸다
   * (2026-10-26 2차). 이 값들은 JS 에서만 쓰므로 쓸 때 거울도 함께 쓴다.
   */
  const mirror = useRef({ preview: index, committed: index, touching: false });
  const setPreview = (v: number) => {
    mirror.current.preview = v;
    preview.set(v);
  };
  const setTouching = (v: boolean) => {
    mirror.current.touching = v;
    touching.set(v);
  };
  const pending = useRef<string | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ tabs, active, onPress, index, showLens, popTo });
  const keys = JSON.stringify(tabs.map((t) => t.href));

  useEffect(() => {
    latest.current = { tabs, active, onPress, index, showLens, popTo };
  });
  useEffect(() => () => {
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
  }, []);

  // 웹 화면 응답을 기다리는 동안 선택판이 이전 탭으로 튕겨 돌아가지 않게 한다.
  useEffect(() => {
    committed.set(index);
    mirror.current.committed = index;
    shown.set(reduce ? (showLens ? 1 : 0) : withTiming(showLens ? 1 : 0, { ...enabledMotion, duration: 120 }));
    if (pending.current && pending.current !== active && (JSON.parse(keys) as string[]).includes(pending.current)) return;
    pending.current = null;
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    if (!mirror.current.touching) {
      /* setPreview 를 부르면 효과가 그 함수에 매인다 — 거울과 공유 값을 여기서 바로 쓴다 */
      mirror.current.preview = index;
      preview.set(index);
      pos.set(reduce ? index : withSpring(index, POS_SPRING));
    }
  }, [active, index, showLens, keys, cell, reduce, committed, shown, preview, pos]);

  const systemTabs = iconOnly && canUseSystemTabs({
    ios: Platform.OS === 'ios', phone: Platform.OS === 'ios' && !Platform.isPad, portrait: winH > win, glass, width, tabs, active,
  });
  useEffect(() => {
    if (iconOnly) setSystemTabs(systemTabs);
  }, [iconOnly, systemTabs]);
  const choose = (href: string, retap: boolean) => {
    const now = latest.current;
    const i = now.tabs.findIndex((t) => t.href === href);
    if (i < 0) return;
    // UIKit can deliver several user selections before the pager commits the first one.
    // A second tap on an in-flight destination must not retap the old page.
    if (systemTabs && retap && pending.current === href && href !== now.active) return;
    const replacingPending = systemTabs && pending.current !== null && pending.current !== href;
    onExpand?.();
    if (iconOnly && !systemTabs && !reduce && now.tabs[i].lockReason !== 'beta') {
      rebound.set(glassTapPulse());
    }
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    /* 출시 전 베타로 잠긴 탭 — 렌즈를 옮기지 않고 지금 칸으로 되돌린다. 안내는 껍데기가 띄운다(onPress → noticeLocked) */
    if (now.tabs[i].lockReason === 'beta') {
      pending.current = null;
      setPreview(now.index);
      pos.set(reduce ? now.index : withSpring(now.index, POS_SPRING));
      now.onPress(now.tabs[i]);
      return;
    }
    if (href === now.active && !replacingPending) {
      pending.current = null;
      if (retap) {
        if (now.popTo === href) now.onPress(now.tabs[i]);
        else emitRetap();
      }
      return;
    }
    pending.current = href;
    pendingTimer.current = setTimeout(() => {
      pending.current = null;
      const current = latest.current;
      if (mirror.current.touching) return;
      setPreview(current.index);
      pos.set(reduce ? current.index : withSpring(current.index, POS_SPRING));
    }, TAB_MOTION.acknowledgeMs);
    now.onPress(now.tabs[i]);
  };
  // 한 투명 입력 면이 터치 시작부터 끝까지 소유한다. Pan/Pressable 경합이나 시간 기반 입력 차단을 두지 않는다.
  /*
   * cell = laid-out cell (menu or width changes cancel the contact). vcell = the visible cell when the finger landed.
   * The Sinker rail freezes its compact mapping at touch-down, so hit testing stays consistent if the rail expands mid-gesture.
   */
  const contact = useRef<{
    keys: string; cell: number; vcell: number; vheight: number; count: number; hrefs: string[];
    pageX: number; pageY: number; startX: number; startY: number;
    offset: number; moved: boolean; lastX: number; lastAt: number; startAt: number;
  } | null>(null);
  const tick = () => void Haptics.selectionAsync();
  /* 기본 인자에 함수 부름을 두면 React 컴파일러가 TabBar 전체를 건너뛰어(부를 때마다 막대 전체를 다시 그림) 안에서 고른다 */
  const resetTouch = (to?: number) => {
    const settle = to ?? mirror.current.committed;
    contact.current = null;
    setTouching(false);
    setPreview(settle);
    pos.set(reduce ? settle : withSpring(settle, { ...TAB_MOTION.releaseSpring, ...enabledMotion }));
    lift.set(reduce ? 0 : withSpring(0, LIFT_SPRING));
    dragY.set(reduce ? 0 : withSpring(0, LIFT_SPRING));
    speed.set(reduce ? 0 : withTiming(0, { ...enabledMotion, duration: 120 }));
    shown.set(latest.current.showLens ? 1 : 0);
    setLensGlass(false);
  };
  // The old Pressable can disappear without a termination event (e.g. when a lock clears).
  const contactMenu = JSON.stringify(tabs.map(t => [t.href, t.locked, t.lockReason]));
  useEffect(() => {
    if (!contact.current && !pending.current) return;
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    pendingTimer.current = null;
    pending.current = null;
    contact.current = null;
    mirror.current.touching = false;
    mirror.current.preview = mirror.current.committed;
    touching.set(false);
    preview.set(mirror.current.committed);
    pos.set(mirror.current.committed);
    lift.set(0);
    dragY.set(0);
    speed.set(0);
    shown.set(latest.current.showLens ? 1 : 0);
    setLensGlass(false);
  }, [systemTabs, contactMenu, cell, reduce, touching, preview, pos, lift, dragY, speed, shown]);
  const startTouch = (event: GestureResponderEvent) => {
    const e = event.nativeEvent;
    /*
     * 두 손가락만 거른다(그건 onResponderStart 도 걷는다). 예전엔 touches 가 '정확히 하나'일 때만 받아, 누르고 바로 뗀 탭(시뮬레이터 0ms 탭)에서
     * 시작 알림의 touches 가 그와 다르면 그 탭을 통째로 버렸다(2026-12-08 QA — 0ms 탭은 안 먹고 100ms 넘게 누르면 됐다)
     */
    if (e.touches.length > 1 || cell <= 0 || tabs.length === 0) return;
    /* Sinker rail: the surface covers the visible rail, and its cells start after the selection inset */
    const visible = iconOnly ? iconBarLayout(line, count, beside, cp.get(), lessonRail(sinkerLessonDock.get())) : null;
    const vcell = visible ? visible.cell : cell;
    const x = visible ? e.locationX - visible.pad : e.locationX;
    const target = tabIndexAt(x, vcell, tabs.length);
    if (target < 0 || vcell <= 0) return;
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    pending.current = null;
    contact.current = {
      keys, cell, vcell, vheight: visible ? visible.railHeight : TAB_MOTION.height, count: tabs.length, hrefs: tabs.map(t => t.href),
      pageX: e.pageX, pageY: e.pageY,
      startX: x, startY: e.locationY,
      offset: x - (target + 0.5) * vcell,
      moved: false, lastX: e.pageX, lastAt: e.timestamp, startAt: e.timestamp,
    };
    setTouching(true);
    setPreview(target);
    pos.set(reduce ? target : withSpring(target, POS_SPRING));
    /* Reduce Motion: show the held lens at once (no lift animation, no bounce) */
    lift.set(reduce ? (iconOnly ? 1 : 0) : withTiming(1, { ...enabledMotion, duration: TAB_MOTION.liftDuration }));
    shown.set(1);
    setLensGlass(!reduce || iconOnly);
  };
  const moveTouch = (event: GestureResponderEvent) => {
    const current = contact.current;
    if (!current) return;
    const e = event.nativeEvent;
    if (e.touches.length !== 1 || current.keys !== keys || current.cell !== cell) return resetTouch();
    const x = current.startX + e.pageX - current.pageX;
    const y = current.startY + e.pageY - current.pageY;
    if (!current.moved && Math.hypot(x - current.startX, y - current.startY) < TAB_MOTION.dragThreshold) return;
    current.moved = true;
    const next = tabDragPosition(x, current.offset, current.vcell, current.count);
    pos.set(reduce || !iconOnly ? next : withSpring(next, { ...TAB_MOTION.followSpring, ...enabledMotion }));
    if (!reduce) {
      const yOffset = Math.max(-10, Math.min(10, (y - current.startY) * 0.18));
      dragY.set(iconOnly ? withSpring(yOffset, { ...TAB_MOTION.followSpring, ...enabledMotion }) : yOffset);
      speed.set(Math.min(1, Math.abs(e.pageX - current.lastX) / Math.max(1, e.timestamp - current.lastAt) / 1.8));
    }
    current.lastX = e.pageX;
    current.lastAt = e.timestamp;
    const target = Math.max(0, Math.min(current.count - 1, Math.round(next)));
    if (target !== mirror.current.preview) { setPreview(target); tick(); }
  };
  /*
   * 손을 뗐다 — onResponderRelease 는 이 면의 손가락이 다 떨어졌을 때만 온다. 남은 touches 를 다시 세지 않는다: 화면 다른 곳에 댄 손가락 ·
   * 0ms 탭에서 아직 덜 걷힌 touch 가 남아 있으면 그 탭을 버렸다
   */
  const releaseTouch = (event: GestureResponderEvent) => {
    const current = contact.current;
    if (!current) return;
    const e = event.nativeEvent;
    if (current.keys !== keys || current.cell !== cell) return resetTouch();
    const x = current.startX + e.pageX - current.pageX;
    const y = current.startY + e.pageY - current.pageY;
    const dragged = current.moved || Math.hypot(x - current.startX, y - current.startY) >= TAB_MOTION.dragThreshold;
    const position = dragged ? tabDragPosition(x, current.offset, current.vcell, current.count) : tabIndexAt(iconOnly ? current.startX : x, current.vcell, current.count);
    const target = tabReleaseIndex(x, y, position, current.vcell, current.count, current.vheight);
    resetTouch(target >= 0 ? target : mirror.current.committed);
    if (target < 0) return;
    if (!dragged && target !== mirror.current.committed) tick();
    choose(current.hrefs[target], !dragged);
  };

  /*
   * 시스템이 잡은 손가락을 걷었다 — 끌던 중이면 그대로 취소. 움직이지 않은 짧은 탭(QUICK_TAP_MS 안)이면 누른 칸을 고른 것으로 본다:
   * 바닥 가까운 0ms 탭은 끝 대신 취소(홈 막대 같은 시스템 제스처 판정)로 끝날 수 있어, 그 탭이 무시됐을 수 있다(2026-12-08 시뮬레이터 QA).
   * ponytail: 기기로 원인을 가리지 못해 짧은 탭만 살린다 — 홈으로 쓸어 올리기는 먼저 움직여(moved) 여기 안 걸린다
   */
  const cancelTouch = (event: GestureResponderEvent) => {
    const current = contact.current;
    /* 시각을 모르면(NaN) 탭으로 보지 않는다 */
    const quick = event.nativeEvent.timestamp - (current?.startAt ?? NaN) <= QUICK_TAP_MS;
    /* 조금이라도 움직였으면(끌기 문턱 밑이어도) 탭이 아니다 — 홈 막대로 쓸어 올리는 손가락이 탭으로 잡혀 탭이 바뀌었다(2026-12-08 최종 점검) */
    const still =
      !!current && Math.hypot(event.nativeEvent.pageX - current.pageX, event.nativeEvent.pageY - current.pageY) <= 3;
    if (!current || current.moved || !quick || !still || current.keys !== keys || current.cell !== cell) return resetTouch();
    const target = tabIndexAt(current.startX, current.vcell, current.count);
    resetTouch(target >= 0 ? target : mirror.current.committed);
    if (target < 0) return;
    if (target !== mirror.current.committed) tick();
    choose(current.hrefs[target], true);
  };

  const glassLensStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: pos.value * cell },
      { translateY: dragY.value },
      { scaleX: 1 + (TAB_MOTION.liftX + 0.06 * speed.value) * lift.value },
      { scaleY: 1 + (TAB_MOTION.liftY - 0.08 * speed.value) * lift.value },
    ],
  }));
  const fallbackLensStyle = useAnimatedStyle(() => ({ opacity: lift.value * shown.value }));
  const lensStyle = useAnimatedStyle(() => ({
    opacity: shown.value * (1 - lift.value) * interpolate(open.value, [0.7, 1], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateX: pos.value * cell }, { scaleX: 1 + (1 - rebound.value) * 0.65 }, { scaleY: rebound.value }],
  }));

  /*
   * Sinker rail (SINKER-TAB-GLASS r1). Every frame comes from iconBarLayout, which the Coach disc also uses.
   * 축소는 하단바 중심을 기준으로 한다. 길게 누를 때는 코치를 가리지 않도록 주로 왼쪽으로 커진다.
   */
  const railStyle = useAnimatedStyle(() => {
    const g = iconBarLayout(line, count, beside, cp.value, lessonRail(sinkerLessonDock.value));
    const grow = iconBarHoldGrowth(lift.value);
    const lead = grow.lead * g.scaleY;
    const trailGrow = (beside ? grow.trail : grow.lead) * g.scaleY;
    const h = g.railHeight + grow.y * g.scaleY;
    return { left: g.railLeft - lead, width: g.railWidth + lead + trailGrow, top: ICON_MID - h / 2, height: h };
  });
  /* Resting selection: the tab cell's width, equal insets, rounded ends from its own height */
  const iconLensStyle = useAnimatedStyle(() => {
    const g = iconBarLayout(line, count, beside, cp.value, lessonRail(sinkerLessonDock.value));
    return {
      left: g.railLeft + g.pad + pos.value * g.cell,
      top: ICON_MID - g.selection / 2,
      width: g.cell,
      height: g.selection,
      opacity: shown.value * (1 - lift.value) * interpolate(open.value, [0.7, 1], [0, 1], Extrapolation.CLAMP),
      transform: [{ scaleX: 1 + (1 - rebound.value) * 0.65 }, { scaleY: rebound.value }],
    };
  });
  const touchGlowStyle = useAnimatedStyle(() => ({ opacity: lift.value * shown.value }));
  /* The rim is a plain layer drawn above all glass in the container: hide it while held so it never runs across the lens */
  const rimStyle = useAnimatedStyle(() => ({ opacity: 1 - lift.value * shown.value }));
  /* Held lens: one clear glass capsule, about 1.23 x 1.30 of the resting selection, centered on the rail midline */
  const iconGlassLensStyle = useAnimatedStyle(() => {
    const g = iconBarLayout(line, count, beside, cp.value, lessonRail(sinkerLessonDock.value));
    const w = g.cell * (1 + (ICON_BAR.holdLiftX - 1 + 0.06 * speed.value) * lift.value);
    const h = g.selection * (1 + (ICON_BAR.holdLiftY - 1 - 0.06 * speed.value) * lift.value);
    const cx = iconBarLensCenter(g, pos.value, w, beside && sinkerLessonDock.value < 0.5, lead > 0);
    return { left: cx - w / 2, top: ICON_MID - h / 2 + dragY.value, width: w, height: h };
  });
  /* 터치 영역은 보이는 하단바를 따라가고 오른쪽에 4pt 여유를 둔다. */
  const iconSurfaceStyle = useAnimatedStyle(() => {
    const g = iconBarLayout(line, count, beside, cp.value, lessonRail(sinkerLessonDock.value));
    return {
      left: g.railLeft,
      width: g.railWidth + (beside ? ICON_BAR.coachGap / 2 : 0),
      top: ICON_MID - g.railHeight / 2,
      height: g.railHeight,
    };
  });

  /* 갈아타기 — 알약 판은 옛 막대 자리(← 자리까지) → 가운데로 오므라듦 → 제자리, ← 는 펴질 때 옆에서 나온다 */
  const bgStyle = useAnimatedStyle(() => {
    const half = Math.max(ITEM_H, width * 0.25);
    return {
      left: interpolate(open.value, [0, 0.5, 1], [-side, mid - half, 0]),
      right: interpolate(open.value, [0, 0.5, 1], [0, width - mid - half, 0]),
    };
  });
  const backStyle = useAnimatedStyle(() => ({
    opacity: interpolate(open.value, [0.45, 0.85], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateX: interpolate(open.value, [0.45, 1], [side / 2, 0], Extrapolation.CLAMP) },
      { scale: interpolate(open.value, [0.45, 1], [0.7, 1], Extrapolation.CLAMP) },
    ],
  }));
  const shadowCss = `0 1px 2px ${withAlpha(col.shadow, col.drop * 0.4)}, 0 8px 22px -4px ${withAlpha(col.shadow, col.drop * 0.8)}, 0 22px 48px -14px ${withAlpha(col.shadow, col.drop)}`;
  /* 유리 판(진짜 유리 또는 반투명 색) + 가장자리 빛 — 알약 · ← 동그라미가 같이 쓴다 */
  const glassFace = (
    <>
      {glass ? (
        /* iOS 26 진짜 유리 — 테마 색을 살짝 얹는다 */
        <GlassView glassEffectStyle="regular" tintColor={iconOnly ? (theme === 'light' ? 'rgba(246,249,255,0.20)' : 'rgba(17,28,40,0.24)') : col.tint} colorScheme={theme === 'light' ? 'light' : 'dark'} style={[StyleSheet.absoluteFill, { borderRadius: 999 }]} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { borderRadius: 999, backgroundColor: col.base, borderColor: col.edge, borderWidth: 1 }]} />
      )}
      {/* 유리 가장자리 빛 — 위 테두리가 밝게 빛나 두께가 보인다 */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 999, boxShadow: col.rim }]} />
    </>
  );

  const body = (
    <>
      {cell > 0 ? (
        <Animated.View pointerEvents="none" style={[styles.lens, { width: cell, backgroundColor: col.lens, boxShadow: col.lensRim }, lensStyle]} />
      ) : null}
      {tabs.map((t, k) => {
        const on = active === t.href;
        return (
          <Pressable
            key={t.href}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.locked ? `${t.label}, ${t.lockReason === 'beta' ? '준비 중' : '설정 전'}` : t.label}
            accessibilityHint={t.lockReason === 'beta' ? '아직 열리지 않은 기능이에요. 누르면 안내가 나와요.' : undefined}
            onPress={() => {
              // 물리 터치는 위의 입력 면, VoiceOver/키보드는 이 버튼으로 처리한다.
              if (!on) tick();
              setPreview(k);
              pos.set(reduce ? k : withSpring(k, POS_SPRING));
              choose(t.href, true);
            }}
            /* 첫 설정 전(setup)은 칸째 흐리게. 베타 잠금은 TabFace 가 아이콘 · 이름만 흐리고 자물쇠는 또렷이 */
            style={[styles.item, t.locked && t.lockReason !== 'beta' && { opacity: 0.55 }]}
          >
            <Morph open={open} on={on} shift={mid - (PAD + cell * (k + 0.5))}>
              <TabFace iconOnly={false} rebound={rebound} tab={t} i={k} preview={preview} lift={lift} onColor={col.on} offColor={col.off} />
            </Morph>
          </Pressable>
        );
      })}
    </>
  );

  const row = <View style={styles.row}>{body}</View>;

  /* Physical touches: one transparent surface owns the contact (shared by both layouts) */
  const responder = {
    onStartShouldSetResponder: () => cell > 0 && tabs.length > 0,
    onResponderGrant: startTouch,
    onResponderStart: (e: GestureResponderEvent) => { if (e.nativeEvent.touches.length > 1) resetTouch(); },
    onResponderMove: moveTouch,
    onResponderRelease: releaseTouch,
    onResponderTerminate: cancelTouch,
    onResponderTerminationRequest: () => false,
  };

  if (iconOnly) {
    if (active && systemTabs) {
      return (
        <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: gap, paddingHorizontal: 20 }]}>
          <View pointerEvents="box-none" style={styles.line}>
            <View style={[styles.iconBox, { marginLeft: lead }]} pointerEvents="box-none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
              <SystemTabBar lead={lead} key={keys} labels={labels} tabs={tabs} active={active} line={line} beside={beside} compact={cp}
                gap={gap} light={theme === 'light'} on={col.on} choose={choose} />
            </View>
            {trail > 0 ? <View pointerEvents="none" style={{ width: trail - BACK_GAP }} /> : null}
          </View>
        </View>
      );
    }
    /* Reduce Transparency: the accessible solid face the Coach disc uses */
    const railFace = reduceTransparency ? (
      <View style={[StyleSheet.absoluteFill, { borderRadius: 999, backgroundColor: c.card, borderColor: c.lineStrong, borderWidth: 1 }]} />
    ) : glass ? (
      <GlassView glassEffectStyle="regular" tintColor={theme === 'light' ? 'rgba(246,249,255,0.20)' : 'rgba(17,28,40,0.24)'} colorScheme={theme === 'light' ? 'light' : 'dark'} style={[StyleSheet.absoluteFill, { borderRadius: 999 }]} />
    ) : (
      <View style={[StyleSheet.absoluteFill, { borderRadius: 999, backgroundColor: col.base, borderColor: col.edge, borderWidth: 1 }]} />
    );
    return (
      <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: gap, paddingLeft: Math.max(20, inset.left), paddingRight: Math.max(20, inset.right) }]}>
        <View pointerEvents="box-none" style={styles.line}>
          {/*
           * Layers: rail drop shadow -> one glass container [rail glass + held clear lens, rendered together as one glass system, then the
           * plain layers on top of all glass: rim light (faded out while held, so it never crosses the lens), touch veil, resting
           * selection] -> tab artwork -> touch surface. Artwork stays above the lens so glyphs are never distorted.
           * The container is needed: a clear GlassView stacked on another GlassView renders as a flat gray pill (no refraction).
           */}
          <View style={[styles.iconBox, { marginLeft: lead }]} pointerEvents="box-none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
            <Animated.View pointerEvents="none" style={[styles.iconPiece, { boxShadow: shadowCss }, railStyle]} />
            <GlassContainer spacing={0} pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Animated.View pointerEvents="none" style={[styles.iconPiece, railStyle]}>
              {railFace}
              {reduceTransparency ? null : <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 999, boxShadow: col.rim }, rimStyle]} />}
              {/* While a tab is held the whole bar lights up slightly, as interactive glass does (reference: rail luma 26 -> 40) */}
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 999, backgroundColor: col.touchGlow }, touchGlowStyle]} />
            </Animated.View>
            {cell > 0 ? (
              /* Resting selection: a flat tinted pill with a soft edge and no bevel highlight (reference rest frame) */
              <Animated.View pointerEvents="none" style={[styles.iconPiece, { backgroundColor: col.lens }, iconLensStyle]} />
            ) : null}
            {cell > 0 ? (
              <Animated.View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[styles.iconPiece, glass && lensGlass && col.lensEdge ? { boxShadow: col.lensEdge } : null, iconGlassLensStyle, !glass && fallbackLensStyle]}
              >
                {glass ? (
                  <GlassView
                    glassEffectStyle={{ style: lensGlass ? 'clear' : 'none', animate: !reduce, animationDuration: 0.14 }}
                    isInteractive={false}
                    tintColor={col.lensTint}
                    colorScheme={theme === 'light' ? 'light' : 'dark'}
                    style={[StyleSheet.absoluteFill, { borderRadius: 999 }]}
                  />
                ) : (
                  <View style={[StyleSheet.absoluteFill, { borderRadius: 999, backgroundColor: col.lens, borderWidth: 1, borderColor: col.edge }]} />
                )}
              </Animated.View>
            ) : null}
            </GlassContainer>
            {cell > 0
              ? tabs.map((t, k) => {
                  const on = active === t.href;
                  return (
                    <IconCell key={t.href} k={k} line={line} count={count} beside={beside} cp={cp}>
                      <Pressable
                        accessibilityRole="tab"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={t.locked ? `${t.label}, ${t.lockReason === 'beta' ? '준비 중' : '설정 전'}` : t.label}
                        accessibilityHint={t.lockReason === 'beta' ? '아직 열리지 않은 기능이에요. 누르면 안내가 나와요.' : undefined}
                        onPress={() => {
                          // 물리 터치는 위의 입력 면, VoiceOver/키보드는 이 버튼으로 처리한다.
                          if (!on) tick();
                          setPreview(k);
                          pos.set(reduce ? k : withSpring(k, POS_SPRING));
                          choose(t.href, true);
                        }}
                        style={[styles.iconHit, t.locked && t.lockReason !== 'beta' && { opacity: 0.55 }]}
                      >
                        <TabFace iconOnly={!labels} rebound={rebound} tab={t} i={k} preview={preview} lift={lift} onColor={col.on} offColor={col.off} />
                      </Pressable>
                    </IconCell>
                  );
                })
              : null}
            <Animated.View testID="tab-bar-touch-surface" accessible={false} collapsable={false} style={[styles.iconPiece, { zIndex: 4 }, iconSurfaceStyle]} {...responder} />
          </View>
          {/* AI 코치 S 자리 — S 는 코치 층(coach/dock.tsx)이 이 칸 위에 그린다. 줄의 사이(8)를 빼고 62 */}
          {trail > 0 ? <View pointerEvents="none" style={{ width: trail - BACK_GAP }} /> : null}
        </View>
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: gap, paddingLeft: Math.max(20, inset.left), paddingRight: Math.max(20, inset.right) }]}>
      <View pointerEvents="box-none" style={styles.line}>
        {back ? (
          <Animated.View style={[styles.back, { boxShadow: shadowCss }, backStyle]}>
            {glassFace}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="돌아가기"
              onPress={leave}
              hitSlop={6}
              style={({ pressed }) => [styles.backHit, pressed && { transform: [{ scale: 0.92 }] }]}
            >
              {/* ‹ — 둥근 뒤로(2026-10-22, 웹 종목 바 · 둥근 뒤로 단추와 같은 그림) */}
              <Icon name="back" size={24} color={c.ink} />
            </Pressable>
          </Animated.View>
        ) : null}
        <Animated.View style={styles.shadow} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {/*
           * 층 차례(밑에서 위로): 유리 판 → 잡은 렌즈 → 아이콘 줄 → 투명 입력 면.
           * 아이콘을 유리 위에 두어 과도한 굴절로 글자가 찌그러지지 않게 한다.
           * 떠 있는 겹 그림자(접촉 · 가까운 · 먼 그림자)는 판에 — 갈아탈 때 판과 같이 오므라든다.
           */}
          <Animated.View pointerEvents="none" style={[styles.bg, { boxShadow: shadowCss }, bgStyle]}>
            {glassFace}
          </Animated.View>
          <View style={[styles.pill, { zIndex: 2 }]}>{row}</View>
          {/* 렌즈는 아이콘 아래에 둔다. 입력 면과 아이콘을 덮지 않는다. */}
          {cell > 0 ? (
            <Animated.View
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                styles.glassLens,
                { width: cell, zIndex: 1 },
                lensGlass && { boxShadow: col.glassRim },
                glassLensStyle,
                !glass && fallbackLensStyle,
              ]}
            >
              {glass ? (
                <GlassView
                  glassEffectStyle={{ style: lensGlass ? 'clear' : 'none', animate: true, animationDuration: 0.14 }}
                  isInteractive={false}
                  colorScheme={theme === 'light' ? 'light' : 'dark'}
                  style={[StyleSheet.absoluteFill, { borderRadius: 999 }]}
                />
              ) : (
                <View style={[StyleSheet.absoluteFill, { borderRadius: 999, backgroundColor: col.lens, borderWidth: 1, borderColor: col.edge }]} />
              )}
            </Animated.View>
          ) : null}
          <View testID="tab-bar-touch-surface" accessible={false} collapsable={false} style={styles.touchSurface} {...responder} />
        </Animated.View>
        {trail > 0 ? <View pointerEvents="none" style={{ width: trail - BACK_GAP }} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lockBadge: { position: 'absolute', right: -4, bottom: -3, width: 13, height: 13, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  betaLock: { position: 'absolute', top: -5, right: -9 },
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  /* 그림자는 boxShadow — 바탕 없는 칸의 shadow* 는 iOS 가 장면마다 속 그림의 모양을 다시 셈했다(유리 알약 뒤라 바탕을 못 깐다) */
  line: { flexDirection: 'row', width: '100%', maxWidth: LINE_MAX, gap: BACK_GAP },
  shadow: { flex: 1, borderRadius: 999 },
  bg: { position: 'absolute', top: 0, bottom: 0, borderRadius: 999 },
  /* Sinker rail: a 62 pt box; painted pieces are positioned per frame from iconBarLayout */
  iconBox: { flex: 1, height: ICON_BAR.painted },
  iconPiece: { position: 'absolute', borderRadius: 999 },
  iconHit: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  back: { width: BACK, height: BACK, borderRadius: 999 },
  backHit: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  pill: { flexDirection: 'row', padding: PAD, borderRadius: 999 },
  touchSurface: { position: 'absolute', top: PAD, left: PAD, right: PAD, height: ITEM_H, zIndex: 4 },
  row: { flex: 1, flexDirection: 'row' },
  lens: { position: 'absolute', top: 0, left: 0, height: ITEM_H, borderRadius: 999 },
  glassLens: { position: 'absolute', top: PAD, left: PAD, height: ITEM_H, borderRadius: 999 },
  item: { flex: 1, height: ITEM_H, alignItems: 'center', justifyContent: 'center', gap: 2, paddingTop: 2, borderRadius: 999 },
  label: { fontSize: 11 },
  face: { alignItems: 'center', justifyContent: 'center', gap: 2 },
});

/**
 * One Sinker rail cell: its frame follows the shared layout, and the artwork scales uniformly (26 pt -> 24 pt when compact),
 * so glyphs keep their width-to-height ratio in every state.
 */
function IconCell({ k, line, count, beside, cp, children }: { k: number; line: number; count: number; beside: boolean; cp: SharedValue<number>; children: ReactNode }) {
  const frame = useAnimatedStyle(() => {
    const g = iconBarLayout(line, count, beside, cp.value, lessonRail(sinkerLessonDock.value));
    return { left: g.railLeft + g.pad + k * g.cell, top: ICON_MID - g.selection / 2, width: g.cell, height: g.selection };
  });
  const art = useAnimatedStyle(() => ({ transform: [{ scale: iconBarLayout(line, count, beside, cp.value, lessonRail(sinkerLessonDock.value)).glyph }] }));
  return (
    <Animated.View style={[styles.iconPiece, { zIndex: 2 }, frame]}>
      <Animated.View style={[{ flex: 1 }, art]}>{children}</Animated.View>
    </Animated.View>
  );
}

/** 선택 색만 교차한다. 렌즈 안에 복제된 가로 아이콘 띠를 두지 않는다. */
function TabFace({ tab, i, preview, lift, rebound, iconOnly, onColor, offColor }: {
  iconOnly: boolean;
  rebound: SharedValue<number>;
  tab: ShellTab;
  i: number;
  preview: SharedValue<number>;
  lift: SharedValue<number>;
  onColor: string;
  offColor: string;
}) {
  const neutral = useAnimatedStyle(() => ({ opacity: preview.value === i ? 0 : 1 }));
  const selected = useAnimatedStyle(() => ({ opacity: preview.value === i ? 1 : 0 }));
  const zoom = useAnimatedStyle(() => ({ transform: [{ scale: preview.value === i ? (1 + 0.10 * lift.value) * rebound.value : 1 }] }));
  /* 출시 전 베타로 잠긴 칸 — 아이콘 · 이름을 회색으로 흐리고 아이콘 오른쪽 위에 자물쇠 원(shell/locked.tsx, 더보기 · 투구 도구와 같은 모양) */
  const beta = tab.locked && tab.lockReason === 'beta';
  const face = (on: boolean) => (
    <>
      <View>
        <View style={beta ? { opacity: LOCK_DIM } : undefined}>
          <Icon name={TAB_GLYPH[tab.icon] ?? 'house'} size={26} color={on ? onColor : offColor} filled={on && !beta} />
        </View>
        {beta ? (
          <LockBadge size={15} ring="transparent" style={styles.betaLock} />
        ) : tab.locked ? (
          <View style={styles.lockBadge}>
            <Icon name="lock" size={9} color={on ? onColor : offColor} strokeWidth={3} />
          </View>
        ) : null}
      </View>
      {/*
        큰 글씨에서도 칸(높이 ITEM_H) 안에 — 아이콘 26 · 사이 2 를 빼면 글자 줄에 22pt 남아 1.3배(11 → 14.3pt, 줄 약 17pt)까지. 칸이 좁은 종목 바에서
        '트레이닝'처럼 긴 이름은 폭에 맞춰 줄인다(2026-10-27 HIG 검토 — 10pt · 한도 없음이라 접근성 최대 글씨에서 31pt 로 칸을 넘쳤다).
        아이폰 기본 하단바는 글자를 아예 안 키우고 길게 눌러 크게 보기를 쓰지만, 여기는 길게 눌러 끌기라 그 대신 한도를 둔다.
      */}
      {!iconOnly && <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={TAB_LABEL_MAX_SCALE}
        style={[styles.label, { color: on ? onColor : offColor, fontWeight: on ? '600' : '500' }, beta && { opacity: LOCK_DIM + 0.17 }]}
      >
        {tab.label}
      </Text>}
    </>
  );
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={zoom}>
      <Animated.View style={[styles.face, neutral]}>{face(false)}</Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.face, selected]}>{face(true)}</Animated.View>
    </Animated.View>
  );
}

/** 갈아타기 중 칸 하나 — 고른 탭은 가운데에 모였다가 제자리로, 나머지는 펴질 때 나타난다 */
function Morph({ open, on, shift, children }: { open: SharedValue<number>; on: boolean; shift: number; children: ReactNode }) {
  const style = useAnimatedStyle(() =>
    on
      ? { opacity: 1, transform: [{ translateX: interpolate(open.value, [0, 0.5, 1], [shift, shift, 0]) }] }
      : { opacity: interpolate(open.value, [0.5, 0.9], [0, 1], Extrapolation.CLAMP), transform: [{ translateX: 0 }] }
  );
  return <Animated.View style={style}>{children}</Animated.View>;
}
