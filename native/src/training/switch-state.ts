/**
 * 트레이닝 탭 펼치기 판(TRAINING-SWITCH-1218)의 순수 상태 — 오늘 운동 · 암케어 · 투구 레슨 중 하나만 펼친다.
 * 처음 펼친 칸은 접어도 붙은 채 숨겨 두어(고른 단계 · 장비 · 만들기 전 선택을 보존) 다시 펼치면 그대로다. 날짜 · 계정이 바뀌면(범위) 붙은 칸을
 * 비우고 펼친 칸만 새로 그린다 — 어제 고른 값으로 오늘 일정을 만들지 않게. 펼치기만으로는 서버에 쓰지 않는다.
 * 시험: scripts/native-training-switch-selftest.mts
 */
import { DRILL_EQUIPMENT } from '@/lib/exercise-meta';

/** 첫 추천에 섞인 일반 운동 장비는 투구 장비 저장 대상에서 제외한다. 프로필은 그대로 둔다. */
export function lessonEquipment(values: readonly string[]) {
  const allowed: readonly string[] = DRILL_EQUIPMENT;
  return [...new Set(['맨몸', '야구공', ...values.filter((v) => allowed.includes(v))])];
}

export type SwitchPart = 'today' | 'armcare' | 'mechanics';
export const SWITCH_ORDER: readonly SwitchPart[] = ['today', 'armcare', 'mechanics'];
export type SwitchLocks = Record<SwitchPart, boolean>;
export type SwitchState = { open: SwitchPart; mounted: SwitchPart[]; scope: string };

/** 계정(캐시 세대) · 날짜 — 이것이 바뀌면 붙은 칸의 고른 값을 버린다 */
export const switchScope = (epoch: number, day: string) => `${epoch}|${day}`;

export const initialSwitch = (scope: string, remembered: SwitchPart | null): SwitchState => {
  const open = remembered ?? 'today';
  return { open, mounted: [open], scope };
};

/** 펼치기 — 잠긴 칸 · 이미 펼친 칸은 그대로(같은 객체) */
export function expandPart(s: SwitchState, part: SwitchPart, locks: SwitchLocks): SwitchState {
  if (locks[part] || s.open === part) return s;
  return { ...s, open: part, mounted: s.mounted.includes(part) ? s.mounted : [...s.mounted, part] };
}

/** 범위(날짜 · 계정) · 잠금이 바뀌었을 때 — 바뀐 게 없으면 같은 객체 */
export function reconcileSwitch(s: SwitchState, scope: string, locks: SwitchLocks): SwitchState {
  const open = locks[s.open] ? 'today' : s.open;
  if (scope !== s.scope) return { open, mounted: [open], scope };
  if (open === s.open) return s;
  return { ...s, open, mounted: s.mounted.includes(open) ? s.mounted : [...s.mounted, open] };
}

export const isShown = (s: SwitchState, part: SwitchPart) => s.open === part;

/* 보통의 복귀(판이 다시 그려짐) — 같은 범위면 펼친 칸을 그대로 */
let remembered: { scope: string; part: SwitchPart } | null = null;
export const rememberOpen = (scope: string, part: SwitchPart) => {
  remembered = { scope, part };
};
export const recallOpen = (scope: string): SwitchPart | null => (remembered?.scope === scope ? remembered.part : null);

/** 빠른 두 번 누름 — 화면이 둘 쌓이거나 같은 요청이 두 번 가지 않게, 마지막 누름 뒤 ms 안의 누름은 모두 버린다 */
export function pressGate(ms: number) {
  let last = -Infinity;
  return (_key: string, now = Date.now()) => {
    if (now - last < ms) return false;
    last = now;
    return true;
  };
}

/** 상세 화면 — 예전 줄 · 카드가 열던 그 화면들 */
export const detailTarget = (part: SwitchPart, today: string) =>
  part === 'today'
    ? { pathname: '/training-today', params: { today } }
    : { pathname: part === 'armcare' ? '/training-armcare' : '/training-mechanics' };

/** 암케어 오늘 루틴 따라 하기(상세 화면의 시작과 같은 openPlay('today', d=…)) */
export const armcarePlayHref = (dateKey: string) => `/armcare/today?d=${dateKey}`;
/** 투구 레슨 실행 화면 — 통증 접기를 편 날은 그래도 하기 */
export const mechanicsStartHref = (anyway: boolean) => (anyway ? '/mechanics?anyway=1' : '/mechanics');

export const previewOf = <T>(items: readonly T[], max: number) => ({ shown: items.slice(0, max), rest: Math.max(0, items.length - max) });

/* ------------------------- 머리 줄 링(오늘 운동 · 암케어 · 투구 레슨 같은 그림) ------------------------- */

/** 칸으로 그리는 가장 많은 수 — 넘으면 칸 틈이 사라져(54pt 링) 비율대로 이어진 호 하나로 그린다. 암케어 세트 수까지는 칸 그대로 */
export const RING_SEGMENT_MAX = 36;
/** 마치기 전 이어진 호의 끝 — 아주 많아도 마친 것처럼 다 차 보이지 않게 */
const ARC_OPEN_MAX = 0.96;
/** 0 이상 유한한 정수만(소수는 내림) — 망가진 수는 0 */
const countOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export type RingCount = { total: number; done: number; complete: boolean };
export type RingDraw = { kind: 'empty' } | { kind: 'segments'; total: number; done: number } | { kind: 'arc'; fraction: number };

/**
 * 링 그리기 — 0 이면 빈 회색 링, 칸이 많으면 비율의 이어진 호, 그 밖은 칸. complete 를 안 주면 마친 수가 모두에 닿았을 때 마침
 * (암케어 · 투구 레슨 링은 예전 그대로). 마치기 전(complete false)에는 다 차지 않는다.
 */
export function ringDraw(total: unknown, done: unknown, complete?: boolean): RingDraw {
  const t = countOf(total);
  if (t === 0) return { kind: 'empty' };
  const d = Math.min(countOf(done), t);
  const full = complete ?? d >= t;
  if (t > RING_SEGMENT_MAX) return { kind: 'arc', fraction: full ? 1 : Math.min(d / t, ARC_OPEN_MAX) };
  return { kind: 'segments', total: t, done: full ? t : Math.min(d, t - 1) };
}

/**
 * 오늘 운동 링 — 쉬는 날 · 일정 없음은 빈 링, 예정은 종목 수(모르면 한 칸), 하는 중은 진행의 종목 수(세트 아님 — 다 남겨도 마치기 전에는 다
 * 차지 않음), 마침은 다 찬 링(받은 칸 수가 있으면 그 수). 수가 망가졌으면 다음 출처로.
 */
export function todayRingOf(
  state: 'none' | 'planned' | 'active' | 'done' | 'rest' | null,
  plan: { count?: number | null } | null | undefined,
  progress: { done?: number; total?: number } | null | undefined
): RingCount {
  if (state !== 'planned' && state !== 'active' && state !== 'done') return { total: 0, done: 0, complete: false };
  const planned = countOf(plan?.count);
  if (state === 'planned') return { total: planned || 1, done: 0, complete: false };
  const total = countOf(progress?.total) || planned || 1;
  if (state === 'done') return { total, done: total, complete: true };
  return { total, done: Math.min(countOf(progress?.done), total), complete: false };
}

/* ------------------------- 머리 줄 상태(R2) ------------------------- */

const CHOOSE: Record<'armcare' | 'mechanics', string> = { armcare: '단계와 장비 선택', mechanics: '난이도와 장비 선택' };

/**
 * 암케어 · 투구 레슨 머리 줄 — 펼친 칸이 읽은 상태(override)가 먼저, 없으면 탭 카드의 줄(진행 · 마침). 안 만든 날은 짧은 할 일 글 — 서버의
 * '아직 안 만들었어요' 같은 글을 접힌 줄에 쓰지 않는다(만든 뒤에도 옛 글이 남아 보였다).
 */
export function partHeadText(
  kind: 'armcare' | 'mechanics',
  row: { done: boolean; note: string | null; hasRow: boolean } | null,
  override: string | null = null
): { status: string; sub: string } {
  const status = override ?? (!row ? CHOOSE[kind] : row.done ? '완료' : (row.note ?? (row.hasRow ? '준비 완료' : CHOOSE[kind])));
  return { status, sub: status };
}

/** 펼친 암케어 칸의 실제 상태 — 다른 날 값이면 덮지 않는다(null) */
export function armcareBadge(a: {
  oldDay: boolean;
  kind: 'checkin' | 'rest' | 'routine';
  off: boolean;
  made: boolean;
  allDone: boolean;
  started: boolean;
  changed: boolean;
}): string | null {
  if (a.oldDay) return null;
  if (a.kind === 'checkin') return '체크인 먼저';
  if (a.kind === 'rest' || a.off) return '쉬는 날';
  if (!a.made) return CHOOSE.armcare;
  if (a.allDone) return '완료';
  if (a.changed) return '구성 확인';
  return a.started ? '진행 중' : '준비 완료';
}

/** 펼친 투구 레슨 칸의 실제 상태 — 장비가 빠져 시작이 막히면 '준비 완료'로 보이지 않는다. 받아 둔 어제 값이면 덮지 않는다(null) */
export function mechanicsBadge(m: {
  stale: boolean;
  level: string | null;
  completed: boolean;
  canFinalize: boolean;
  blockers: number;
  finishedToday: boolean;
  activeAttempt: boolean;
  savedToday: number;
}): string | null {
  if (!m.level) return CHOOSE.mechanics;
  if (m.stale) return null;
  if (m.completed) return '완료';
  if (m.canFinalize) return '마무리 확인';
  if (m.blockers > 0) return '장비 확인';
  if (m.finishedToday && !m.activeAttempt) return '오늘 완료';
  return m.savedToday > 0 ? '진행 중' : '준비 완료';
}

/** 투구 레슨 펼친 칸 — 난이도 고르기 · 업데이트 안내 · 오늘 처방 */
export function mechanicsInlineMode(
  program: { level: string | null; blockers?: unknown; equipment?: unknown; history?: unknown } | null
): 'pick' | 'update' | 'train' {
  if (!program?.level) return 'pick';
  if (!Array.isArray(program.blockers) || !Array.isArray(program.equipment) || !Array.isArray(program.history)) return 'update';
  return 'train';
}
