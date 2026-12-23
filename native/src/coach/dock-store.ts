import { useRoute } from 'expo-router';
import { useEffect, useId, useSyncExternalStore } from 'react';
import { sameAnchor, type LessonAnchor } from './dock-lesson';
import type { DockShellState, DockSlot } from './dock-model';

/**
 * 셸(app/index.tsx) ↔ 코치 하단 버튼(coach/dock.tsx) 사이의 작은 저장소.
 * - 셸이 쓴다: 하단바가 보이는지 · 탭 목록 · 지금 탭 · 코치를 쓸 수 있는지 · 코치 탭으로 가는 길.
 * - 버튼이 쓴다: held — 하단바 유리가 버튼으로 접혔거나 접히고 펴지는 동안 진짜 하단바를 숨기고(손가락 · VoiceOver 도 못 닿게) 버튼 층이 대신 그린다.
 */
export type DockTab = { href: string; label: string; icon: string; locked?: boolean; lockReason?: 'setup' | 'beta' };

export type DockShell = DockShellState & {
  /** 코치 하단바에서 뺀 싱커 탭 목록(셸이 그리는 그대로) */
  tabs: DockTab[];
  /** 투구 레슨이 보인다 — S 가 질문 칸으로 들어간다(dock-lesson.ts) */
  lesson: boolean;
  /** 칸에 이름이 붙은 하단바인가 — 접힐 때 대신 그리는 그림도 같은 모양으로 */
  labels: boolean;
  /** 지금 불이 켜진 탭 href — 펼칠 때 이 칸의 선택이 돌아온다 */
  active: string | null;
  /** 코치 상태를 묻는 계정(바뀌면 안 읽은 수를 새로) */
  owner: string | null;
  /** 아직 시작하지 않은 코치 — 셸의 코치 탭(소개 · 시작) */
  openCoachTab: (() => void) | null;
  /** 하단바 칸 누르기(셸 pressTab 과 같은 길) — 하단바가 막 돌아오던 순간 S 가 잡은 누름을 그 칸으로 넘길 때(dock-model dockPressTarget) */
  pressTab: ((href: string) => void) | null;
};

const EMPTY: DockShell = {
  ready: false,
  coach: false,
  barShown: false,
  inOrg: false,
  onCoachTab: false,
  shellHidden: false,
  lesson: false,
  labels: false,
  tabs: [],
  active: null,
  owner: null,
  openCoachTab: null,
  pressTab: null,
};

let shell: DockShell = EMPTY;
let held = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

const same = (a: DockShell, b: DockShell) =>
  a.ready === b.ready &&
  a.coach === b.coach &&
  a.barShown === b.barShown &&
  a.inOrg === b.inOrg &&
  a.onCoachTab === b.onCoachTab &&
  a.shellHidden === b.shellHidden &&
  a.lesson === b.lesson &&
  a.labels === b.labels &&
  a.active === b.active &&
  a.owner === b.owner &&
  a.openCoachTab === b.openCoachTab &&
  a.pressTab === b.pressTab &&
  a.tabs.length === b.tabs.length &&
  a.tabs.every((t, i) => {
    const u = b.tabs[i];
    return t.href === u.href && t.label === u.label && t.icon === u.icon && t.locked === u.locked && t.lockReason === u.lockReason;
  });

/** 셸이 그릴 때마다 부른다(바뀐 것이 있을 때만 알린다) */
export function publishDockShell(next: DockShell) {
  if (same(shell, next)) return;
  shell = next;
  emit();
}

/** 셸이 떨어질 때(로그아웃 · 다시 그리기) */
export function clearDockShell() {
  shell = EMPTY;
  emit();
}

export const dockShellNow = () => shell;
export const useDockShell = () => useSyncExternalStore(subscribe, () => shell, () => EMPTY);

/* 레슨 질문 칸 안 S 자리(창 좌표, 자판이 없을 때) — 레슨 화면이 재서 알린다. 레슨을 떠나거나 상세가 덮으면 null(돌아가는 길의 출발점은 버튼 층이 기억한다) */
let lessonAnchor: LessonAnchor | null = null;
export function setLessonAnchor(next: LessonAnchor | null) {
  if (sameAnchor(lessonAnchor, next)) return;
  lessonAnchor = next;
  emit();
}
/** S 가 지금 들어가 있을 자리 — 레슨이 보이고 질문 칸이 드러나 있을 때만. 버튼 층은 이 값 하나로 S 의 자리 · 누르는 자리 · 자판을 정한다 */
export const useLessonAnchor = () => useSyncExternalStore(subscribe, () => (shell.lesson ? lessonAnchor : null), () => null);

/* S 가 질문 칸과 하단바 옆 사이를 오가는 중인가 — 그동안 화면을 멈추게 하는 일(드릴 상세의 재생기 붙이기)을 미룬다 */
let lessonMoving = false;
export function setLessonMoving(next: boolean) {
  if (lessonMoving === next) return;
  lessonMoving = next;
  emit();
}
export const useLessonMoving = () => useSyncExternalStore(subscribe, () => lessonMoving, () => false);

export function setDockHeld(next: boolean) {
  if (held === next) return;
  held = next;
  emit();
}
export const dockHeldNow = () => held;
/** 셸의 진짜 하단바가 버튼 층에 맡겨져 숨어 있어야 하나 */
export const useDockHeld = () => useSyncExternalStore(subscribe, () => held, () => false);

/*
 * 숨은 채로도 누름은 받을까 — 펼치는 동안만(dock-model dockBarTakesTouches). 그림은 버튼 층이 그리고, 누른 탭은 진짜 하단바가 그대로 받는다.
 */
let barTouchable = false;
export function setDockBarTouchable(next: boolean) {
  if (barTouchable === next) return;
  barTouchable = next;
  emit();
}
export const useDockBarTouchable = () => useSyncExternalStore(subscribe, () => barTouchable, () => false);

/*
 * 화면이 버튼 자리를 정해 준다 — 바닥에 재생 · 도구 줄 · 고르기 단추가 있는 화면(영상 비교)이 그 줄 왼쪽에 52pt 칸을 비우고 그 칸을 알린다.
 * 화면(뿌리 Stack 의 route key)마다 앞자리(priority)가 큰 것, 같으면 나중에 정한 것이 이긴다 — 비교 화면 안에서 영상 고르기가 덮으면 고르기 칸
 * (자식 효과가 부모보다 먼저 돌아 '나중'만으로는 못 가른다), 떼면 비교 칸.
 * 정하지 않은 화면은 기본 자리(하단바 왼쪽 끝 · 홈 막대 자리 위).
 */
const slots = new Map<string, { id: string; slot: DockSlot; priority: number }[]>();
let slotVersion = 0;
const bumpSlots = () => {
  slotVersion += 1;
  emit();
};
export function dockSlotOf(key: string): DockSlot | null {
  const list = slots.get(key);
  if (!list?.length) return null;
  return list.reduce((best, x) => (x.priority >= best.priority ? x : best)).slot;
}
export const useDockSlotVersion = () => useSyncExternalStore(subscribe, () => slotVersion, () => 0);

const sameSlot = (a: DockSlot | null | undefined, b: DockSlot | null) =>
  a === b || (a != null && b != null && a !== 'hidden' && b !== 'hidden' && a.left === b.left && a.bottom === b.bottom);

function putSlot(key: string, id: string, slot: DockSlot | null, priority = 0) {
  const list = (slots.get(key) ?? []).filter((x) => x.id !== id);
  const before = slots.get(key)?.find((x) => x.id === id)?.slot;
  if (slot) list.push({ id, slot, priority });
  if (list.length) slots.set(key, list);
  else slots.delete(key);
  if (!sameSlot(before, slot) || (before == null) !== (slot == null)) bumpSlots();
}

/**
 * 이 화면의 버튼 자리를 정한다(null = 기본 자리). 돌려주는 값 = 버튼이 이 화면에 설 수 있는 계정인가 — 그때만 칸을 비우면 된다
 * (자판이 잠깐 버튼을 숨겨도 칸은 그대로 두어 화면이 출렁이지 않게).
 */
export function useCoachDockSlot(slot: DockSlot | null, priority = 0): boolean {
  const key = useRoute().key;
  const id = useId();
  const left = slot && slot !== 'hidden' ? Math.round(slot.left) : null;
  const bottom = slot && slot !== 'hidden' ? Math.round(slot.bottom) : null;
  const hidden = slot === 'hidden';
  useEffect(() => {
    if (!key) return;
    putSlot(key, id, hidden ? 'hidden' : left != null && bottom != null ? { left, bottom } : null, priority);
  }, [key, id, left, bottom, hidden, priority]);
  useEffect(() => () => {
    if (key) putSlot(key, id, null);
  }, [key, id]);
  const shellNow = useDockShell();
  return shellNow.ready && shellNow.coach && !shellNow.inOrg;
}
