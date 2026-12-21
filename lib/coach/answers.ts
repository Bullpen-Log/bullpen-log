import { coachDay, isDay, periodEnds } from '@/lib/coach/period';
import type { DaySlot, ReasonCode, SlotItem, Weekday } from '@/lib/coach/week';
import { shortenedMinutes } from '@/lib/engine/shorten';

/**
 * 코치 처음 질문의 답(CoachProfile.answers, docs/designs/ai-coach.md 10-4) — 서버(app/actions/coach.ts)와 앱 화면(native/src/coach/start)이 같이 쓴다.
 * 앱에 이미 있는 것(나이 · 키 · 장비 · 수준 · 하루 시간)은 다시 안 묻는다(U4). 순수 파일.
 */
export type CoachSaved = {
  /** 우선순위 맨 앞(U30) — 목표 구속 숫자는 묻지 않는다 */
  priority?: CoachPriority;
  role?: CoachRole;
  /** 보통 등판 요일 · 선발 간격(일) */
  outingDays?: Weekday[];
  outingEvery?: number | null;
  /** 매주 되풀이 팀 훈련 요일(달력에 없는 것) */
  teamDays?: Weekday[];
  /** 운동할 수 있는 요일 · 하루 시간 */
  days?: Weekday[];
  minutes?: number;
  /** 운동 장소 — 2026-11-03 부터 묻지 않는다(어디서도 안 읽었다 · 장비 목록이 대신). 옛 답 · 옛 앱 때문에 칸은 둔다 */
  place?: CoachPlace;
  /** 피해야 할 동작 — 건강정보라 동의가 있을 때만 저장(U18). 계획기(큰 하체 · 메커니즘)와 오늘 운동 만들기(lib/coach/limits.ts)가 읽는다 */
  limits?: CoachLimit[];
  limitUntil?: Partial<Record<CoachLimit, string>>;
};

export const COACH_PRIORITIES = [
  { value: 'velocity', label: '구속' },
  { value: 'stamina', label: '체력' },
  { value: 'health', label: '부상 예방' },
] as const;
export const COACH_PRIORITY_CHOICES = COACH_PRIORITIES;
export const COACH_ROLES = [
  { value: 'starter', label: '선발' },
  { value: 'reliever', label: '불펜' },
  { value: 'both', label: '둘 다' },
  { value: 'none', label: '아직 없어요' },
] as const;
export const COACH_PLACES = [
  { value: 'home', label: '집' },
  { value: 'gym', label: '헬스장' },
  { value: 'field', label: '구장' },
  { value: 'team', label: '팀' },
] as const;
export const COACH_LIMITS = [
  { value: 'overhead', label: '머리 위로 밀기' },
  { value: 'jump', label: '점프' },
  { value: 'heavyLower', label: '무거운 하체' },
  { value: 'throwing', label: '던지기' },
] as const;
/**
 * 하루 운동 시간 — 오늘 운동 만들기(엔진)가 고를 수 있는 값과 같다(lib/report/theme.ts WEIGHT_MINUTES, coach:test 가 견준다).
 * 예전엔 30분도 있었는데 엔진이 45분으로 올려 만들어 코치 화면('운동 30분')과 실제 운동이 어긋났다(2026-11-03 검토).
 */
export const COACH_MINUTES = [45, 60, 75, 90] as const;
/** 컨디셔닝 날의 가장 긴 시간 — 엔진 컨디셔닝 선택지의 위 끝(theme.ts CONDITIONING_MINUTES, coach:test 가 견줌). 칸 글이 실제로 짤 시간을 보이게 */
export const COACH_CONDITIONING_MAX = 75;

/** 옛 답 · 옛 칸의 시간(20 · 30분 등)을 지금 선택지로 — 가장 가까운 값, 짧은 쪽은 올린다(theme.ts nearestMinutesChoice 와 같은 뜻) */
export function coachMinutes(m: number): number {
  return COACH_MINUTES.reduce<number>((best, x) => (Math.abs(x - m) < Math.abs(best - m) ? x : best), COACH_MINUTES[0]);
}
export const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const;

export type CoachPriority = (typeof COACH_PRIORITIES)[number]['value'];
export type CoachRole = (typeof COACH_ROLES)[number]['value'];
export type CoachPlace = (typeof COACH_PLACES)[number]['value'];
export type CoachLimit = (typeof COACH_LIMITS)[number]['value'];

/** 질문 화면(저장하는 것만 — 소개 · 내 정보 확인 · 미리보기는 저장 없음) */
export const COACH_STEPS = ['goal', 'outing', 'fixed', 'availability', 'place', 'limits'] as const;
export type CoachStep = (typeof COACH_STEPS)[number];

const weekdays = (v: unknown): Weekday[] | null =>
  Array.isArray(v) && v.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) ? ([...new Set(v)].sort() as Weekday[]) : null;
const pick = <T extends string>(list: readonly { value: T }[], v: unknown): T | null => (list.some((o) => o.value === v) ? (v as T) : null);

function withEnds(saved: CoachSaved, limits: CoachLimit[], ends: NonNullable<CoachSaved['limitUntil']>): CoachSaved {
  const next = { ...saved, limits };
  delete next.limitUntil;
  const entries = limits.flatMap((key) => isDay(ends[key]) ? [[key, ends[key]]] : []);
  if (entries.length) next.limitUntil = Object.fromEntries(entries);
  return next;
}

export function savedOf(json: unknown, day = coachDay()): CoachSaved {
  const saved = json && typeof json === 'object' && !Array.isArray(json) ? json as CoachSaved : {};
  const ends = saved.limitUntil;
  if (!ends) return saved;
  // A missing or corrupt date can never release an existing restriction.
  const keys = Array.isArray(saved.limits) ? saved.limits : [];
  const limits = keys.filter(key => COACH_LIMITS.some(o => o.value === key) && (!isDay(ends[key]) || ends[key] >= day));
  return withEnds(saved, limits, ends);
}

/** 화면 하나의 답을 검사해 합친다 — 모양이 틀리면 null(저장 안 함). 건강 동의가 없으면 제한은 비운다 */
export function mergeStep(prev: CoachSaved, step: CoachStep, v: Record<string, unknown>, healthOk: boolean): CoachSaved | null {
  switch (step) {
    case 'goal': {
      const priority = pick(COACH_PRIORITIES, v.priority);
      return priority ? { ...prev, priority } : null;
    }
    case 'outing': {
      const role = pick(COACH_ROLES, v.role);
      const outingDays = weekdays(v.outingDays ?? []);
      const every = v.outingEvery == null ? null : Number(v.outingEvery);
      if (!role || !outingDays || (every != null && !(Number.isInteger(every) && every >= 3 && every <= 10))) return null;
      return { ...prev, role, outingDays, outingEvery: every };
    }
    case 'fixed': {
      const teamDays = weekdays(v.teamDays ?? []);
      return teamDays ? { ...prev, teamDays } : null;
    }
    case 'availability': {
      const days = weekdays(v.days);
      /* 옛 앱이 보낸 20 · 30분도 받아 선택지로 맞춘다 */
      const n = Number(v.minutes);
      const minutes = n >= 15 && n <= 120 ? coachMinutes(n) : null;
      return days && days.length && minutes ? { ...prev, days, minutes } : null;
    }
    case 'place': {
      const place = pick(COACH_PLACES, v.place);
      return place ? { ...prev, place } : null;
    }
    case 'limits': {
      if (!healthOk) return withEnds(prev, [], {});
      if (!Array.isArray(v.limits)) return null;
      const limits = v.limits.filter((x): x is CoachLimit => COACH_LIMITS.some((o) => o.value === x));
      const selected = [...new Set(limits)];
      // Older clients submit only the selection. Keep deadlines for unchanged keys.
      if (!('limitUntil' in v)) return withEnds(prev, selected, prev.limitUntil ?? {});
      if (!v.limitUntil || typeof v.limitUntil !== 'object' || Array.isArray(v.limitUntil)) return null;
      const day = coachDay();
      const allowed = periodEnds(day);
      for (const [key, end] of Object.entries(v.limitUntil)) {
        if (!selected.includes(key as CoachLimit) || !isDay(end) || end < day ||
            (!allowed.includes(end) && prev.limitUntil?.[key as CoachLimit] !== end)) return null;
      }
      return withEnds(prev, selected, v.limitUntil as NonNullable<CoachSaved['limitUntil']>);
    }
  }
}

/* ─────────── 한 주 칸의 글(앱 · PC 같은 글 — AI 없이 정해진 문장, U7) ─────────── */

export const REASON_TEXT: Record<ReasonCode, string> = {
  outing: '등판',
  'outing-soft': '등판 짐작',
  'after-outing': '등판 다음 날',
  'outing-tomorrow': '내일 등판',
  'outing-near': '등판 3일 안',
  standby: '불펜 대기',
  'standby-tomorrow': '내일 불펜 대기',
  game: '경기',
  'team-practice': '팀 훈련',
  lesson: '레슨',
  'not-available': '못 하는 날',
  rest: '쉬기',
  'lower-yesterday': '어제 하체',
  youth: '성장기',
  'effort-spike': '최근 힘들었음',
  pain: '팔 통증',
  skipped: '쉬기로 함',
  moved: '옮긴 날',
  busy: '바쁜 주라 줄임',
  limit: '피할 동작',
  stamina: '체력 날',
};

/** 건강정보인 까닭(팔 통증 · 피할 동작) — 건강 동의가 없으면 AI 에 안 보낸다. 지난 날 칸은 동의가 있던 때 짠 까닭을 그대로 들고 있다(2026-11-19 검토) */
export const HEALTH_REASONS: ReadonlySet<ReasonCode> = new Set<ReasonCode>(['pain', 'limit']);

/** 칸의 까닭 글 — 건강 동의가 없으면 건강정보 까닭은 뺀다 */
export function reasonTextsFor(reasons: readonly ReasonCode[], healthOk: boolean): string[] {
  return reasons.filter((r) => healthOk || !HEALTH_REASONS.has(r)).map((r) => REASON_TEXT[r]);
}

function itemText(x: SlotItem, cut = false): string {
  switch (x.kind) {
    case 'train': {
      /*
       * 엔진이 그날 시간을 줄이는 칸(slot.cut — 오늘 칸만, lib/coach/refresh.ts withTodayCut)은 '60분 → 45분'으로 실제 시간을 보인다(2026-11-16).
       * 저장값(fence.minutes)은 줄이기 전 시간 그대로다(바꾸면 두 번 줄어든다 · 시간 바꾸기 단추가 그 값을 고른다).
       */
      const m = x.fence.conditioning ? Math.min(coachMinutes(x.fence.minutes), COACH_CONDITIONING_MAX) : coachMinutes(x.fence.minutes);
      const shown = cut && shortenedMinutes(m) < m ? `${m}분 → ${shortenedMinutes(m)}분` : `${m}분`;
      return `${x.fence.conditioning ? '컨디셔닝' : '운동'} ${shown}${x.fence.light ? ' · 가볍게' : x.fence.heavyLower ? ' · 하체 무겁게' : ''}`;
    }
    case 'program':
      return x.heavyLower ? '프로그램 · 하체 무겁게' : '프로그램';
    case 'armcare':
      return x.mode === 'strength' ? '암케어' : '회복 암케어';
    case 'mechanics':
      return '메커니즘 드릴';
    case 'fixed':
      return x.what === 'game' ? '경기' : x.what === 'team' ? '팀 훈련' : '레슨';
    case 'rest':
      return '쉬기';
  }
}

/** 한 칸의 한 줄 — 무엇을(제안인 암케어는 뒤로) */
export function slotLine(slot: DaySlot): string {
  const cut = slot.cut === true && slot.rank !== 'recovery';
  const main = slot.items.filter((x) => x.kind !== 'armcare').map((x) => itemText(x, cut));
  const care = slot.items.filter((x) => x.kind === 'armcare').map((x) => itemText(x));
  return [...main, ...care].join(' · ');
}
