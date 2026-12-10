import type { DayRule } from '@/lib/engine/microcycle';
import { DEFAULT_COACH_LOCALE, isCoachLocale, type CoachLocale } from '@/lib/coach/locale';
import type { DaySlot, ReasonCode, SlotItem } from '@/lib/coach/week';
import { COACH_MINUTES } from '@/lib/coach/answers';

/**
 * 코치 조정 단추(docs/designs/ai-coach.md 10-5 U35) — 이번 주 틀을 사용자가 고친다. 계획기를 처음부터 다시 돌리지 않고 칸만 옮긴다
 * (다시 돌리면 고르지 않은 날까지 바뀐다). 지난 날 · 시작한 오늘 운동은 못 바꾼다. 6단계 AI 대화도 같은 모양을 쓴다(CoachAdjust).
 * 안전: 등판 · 회복 날로는 운동을 못 옮기고, 옮긴 날이 큰 하체를 못 드는 날이면 큰 하체를 끄고, 이틀 잇는 큰 하체는 뒷날을 끈다(planWeek 와 같은 약속).
 * 순수 파일.
 */
export type CoachAdjust =
  | { kind: 'minutes'; date: string; minutes: number }
  | { kind: 'skip'; date: string }
  | { kind: 'move'; from: string; to: string }
  | { kind: 'busy' };

/** 오늘 시간 단추 — 코치 질문 · 엔진과 같은 선택지(예전 20 · 30분은 엔진이 45분으로 올려 만들었다) */
export const ADJUST_MINUTES = COACH_MINUTES;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 앱이 보낸 값 검사 — 모양이 틀리면 null */
export function readAdjust(v: unknown): CoachAdjust | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const date = (x: unknown) => typeof x === 'string' && DATE.test(x);
  switch (o.kind) {
    case 'minutes':
      return date(o.date) && (ADJUST_MINUTES as readonly unknown[]).includes(o.minutes) ? { kind: 'minutes', date: o.date as string, minutes: o.minutes as number } : null;
    case 'skip':
      return date(o.date) ? { kind: 'skip', date: o.date as string } : null;
    case 'move':
      return date(o.from) && date(o.to) && o.from !== o.to ? { kind: 'move', from: o.from as string, to: o.to as string } : null;
    case 'busy':
      return { kind: 'busy' };
    default:
      return null;
  }
}

const isMain = (x: SlotItem) => x.kind === 'train' || x.kind === 'program' || x.kind === 'mechanics';
const isWork = (x: SlotItem) => x.kind === 'train' || x.kind === 'program';
/** 큰 하체를 들 수 있는 날(dayRuleOf 의 heavyLower 와 같은 규칙) */
const HEAVY_RULES = new Set<DayRule>(['none', 'outingFar', 'afterOuting']);
/**
 * 메커니즘(던지기) 드릴을 놓지 않는 날 — 계획기(lib/coach/week.ts)가 메커니즘을 빼는 날과 같다: 회복 날(등판 · 세게 던진 날) · 등판 다음 날 ·
 * 등판 전날. 등판 다음 날이 2026-11-16 부터 회복이 아니라 운동 날(rank 'strength')이 되어, 날 바꾸기가 메커니즘을 그날로 옮겨 놓을 수 있었다
 * (fold.ts 는 오늘 던진 날만 접어서 그날 던지기 드릴이 그대로 열렸다).
 */
const noThrowingDrills = (s: DaySlot) =>
  s.rank === 'recovery' || s.rule === 'outingTomorrow' || s.reasons.includes('after-outing');

/** 운동이 빠지면 그 운동을 설명하던 까닭도 뺀다 */
const WORK_REASONS = new Set<ReasonCode>(['youth', 'lower-yesterday']);

function heavyOf(s: DaySlot): boolean {
  return s.items.some((x) => (x.kind === 'train' && x.fence.heavyLower) || (x.kind === 'program' && x.heavyLower));
}

/** 운동 빼기(쉬기 · 바쁜 주) — 팀 훈련 · 경기 · 암케어 제안은 남긴다 */
function dropMain(s: DaySlot, why: ReasonCode): void {
  s.items = s.items.filter((x) => !isMain(x));
  if (!s.items.some((x) => x.kind === 'fixed' || x.kind === 'rest')) s.items.unshift({ kind: 'rest' });
  s.reasons = [...s.reasons.filter((r) => !WORK_REASONS.has(r)), why];
}

/** 운동 칸을 다른 날 몫에 맞춘다 — 보조 날이면 가볍게, 큰 하체를 못 드는 날이면 끈다 */
function fitTo(x: SlotItem, dest: DaySlot): SlotItem {
  const heavyOk = HEAVY_RULES.has(dest.rule) && dest.rank !== 'light';
  if (x.kind === 'train') return { kind: 'train', fence: { ...x.fence, light: dest.rank === 'light', heavyLower: x.fence.heavyLower && heavyOk } };
  if (x.kind === 'program') return { kind: 'program', heavyLower: x.heavyLower && heavyOk };
  return x;
}

/**
 * 조정 오류 글(2026-12-11) — 코치 탭 · 카드 실행에서 보이는 앱 문구라 한국어는 격식체, 영어 · 일본어를 둔다. 언어를 안 주면 한국어(도구 거절 — 모델에 가는 글)
 */
type AdjustError = 'notThisWeek' | 'locked' | 'programDay' | 'noWorkout' | 'alreadyRest' | 'nothingToCut' | 'nothingToMove' | 'recoveryDay' | 'mechanicsEve' | 'noChange';
const ADJUST_ERROR: Record<CoachLocale, Record<AdjustError, string>> = {
  ko: {
    notThisWeek: '이번 주 날이 아닙니다.',
    locked: '지난 날 · 시작한 운동은 바꿀 수 없습니다.',
    programDay: '프로그램 날은 프로그램대로 합니다.',
    noWorkout: '그날은 운동이 없습니다.',
    alreadyRest: '그날은 이미 쉬는 날입니다.',
    nothingToCut: '줄일 운동 날이 없습니다.',
    nothingToMove: '옮길 운동이 없는 날입니다.',
    recoveryDay: '등판 · 회복 날로는 운동을 옮길 수 없습니다.',
    mechanicsEve: '등판 전날 · 등판 다음 날로는 메커니즘 드릴을 옮길 수 없습니다.',
    noChange: '바뀌는 것이 없습니다.',
  },
  en: {
    notThisWeek: 'That day isn’t in this week.',
    locked: 'Past days and workouts you’ve started can’t be changed.',
    programDay: 'Program days follow the program.',
    noWorkout: 'There’s no workout that day.',
    alreadyRest: 'That day is already a rest day.',
    nothingToCut: 'There’s no workout day to cut.',
    nothingToMove: 'There’s no workout to move that day.',
    recoveryDay: 'Workouts can’t be moved to a game or recovery day.',
    mechanicsEve: 'Mechanics drills can’t be moved to the day before or after a game.',
    noChange: 'Nothing would change.',
  },
  ja: {
    notThisWeek: '今週の日ではありません。',
    locked: '過ぎた日や始めたトレーニングは変更できません。',
    programDay: 'プログラムの日はプログラムどおりに行います。',
    noWorkout: 'その日はトレーニングがありません。',
    alreadyRest: 'その日はすでに休みの日です。',
    nothingToCut: '減らせるトレーニングの日がありません。',
    nothingToMove: '移せるトレーニングがない日です。',
    recoveryDay: '登板日や回復日にはトレーニングを移せません。',
    mechanicsEve: '登板の前日・翌日にはメカニクスドリルを移せません。',
    noChange: '変わるところがありません。',
  },
};

export function applyAdjust(
  week: readonly DaySlot[],
  adj: CoachAdjust,
  locked: (date: string) => boolean,
  locale: unknown = DEFAULT_COACH_LOCALE
): { week: DaySlot[]; changed: string[] } | { error: string } {
  const next: DaySlot[] = JSON.parse(JSON.stringify(week));
  const at = (d: string) => next.find((s) => s.date === d);
  const E = ADJUST_ERROR[isCoachLocale(locale) ? locale : DEFAULT_COACH_LOCALE];
  const LOCKED = E.locked;

  switch (adj.kind) {
    case 'minutes': {
      const s = at(adj.date);
      if (!s) return { error: E.notThisWeek };
      if (locked(adj.date)) return { error: LOCKED };
      const t = s.items.find((x) => x.kind === 'train');
      if (!t) return { error: s.items.some((x) => x.kind === 'program') ? E.programDay : E.noWorkout };
      if (t.kind === 'train') t.fence.minutes = adj.minutes;
      break;
    }
    case 'skip': {
      const s = at(adj.date);
      if (!s) return { error: E.notThisWeek };
      if (locked(adj.date)) return { error: LOCKED };
      if (!s.items.some(isMain)) return { error: E.alreadyRest };
      dropMain(s, 'skipped');
      break;
    }
    case 'busy': {
      const s = [...next].reverse().find((x) => !locked(x.date) && x.items.some(isWork));
      if (!s) return { error: E.nothingToCut };
      dropMain(s, 'busy');
      break;
    }
    case 'move': {
      const a = at(adj.from);
      const b = at(adj.to);
      if (!a || !b) return { error: E.notThisWeek };
      if (locked(adj.from) || locked(adj.to)) return { error: LOCKED };
      const fromItems = a.items.filter(isMain);
      const toItems = b.items.filter(isMain);
      if (!fromItems.length) return { error: E.nothingToMove };
      if (b.rank === 'recovery' || (toItems.length && a.rank === 'recovery')) return { error: E.recoveryDay };
      /* 메커니즘은 던지기 드릴을 안 하는 날로 가지 않고 제자리에 남는다(noThrowingDrills) */
      const stays = (x: SlotItem, dest: DaySlot) => x.kind === 'mechanics' && noThrowingDrills(dest);
      const goB = fromItems.filter((x) => !stays(x, b));
      const goA = toItems.filter((x) => !stays(x, a));
      if (!goB.length) return { error: E.mechanicsEve };
      const restOf = (s: DaySlot, kept: SlotItem[], moved: SlotItem[]) => {
        s.items = [...s.items.filter((x) => !isMain(x) && x.kind !== 'rest'), ...kept, ...moved];
        if (!s.items.some((x) => isMain(x) || x.kind === 'fixed')) s.items.unshift({ kind: 'rest' });
      };
      restOf(a, fromItems.filter((x) => !goB.includes(x)), goA.map((x) => fitTo(x, a)));
      restOf(b, toItems.filter((x) => !goA.includes(x)), goB.map((x) => fitTo(x, b)));
      a.reasons = a.reasons.filter((r) => !WORK_REASONS.has(r) && r !== 'rest' && r !== 'moved');
      b.reasons = [...b.reasons.filter((r) => !WORK_REASONS.has(r) && r !== 'rest' && r !== 'moved'), 'moved'];
      if (goA.length) a.reasons.push('moved');
      else if (!a.items.some((x) => x.kind === 'fixed' || isMain(x))) a.reasons.push('rest');
      break;
    }
  }

  /* 이어진 이틀 큰 하체 없음 — 바꾼 뒤 다시 지킨다(planWeek 와 같은 약속), 고칠 수 있는 날만 */
  for (let i = 1; i < next.length; i++) {
    if (locked(next[i].date) || !heavyOf(next[i - 1]) || !heavyOf(next[i])) continue;
    for (const x of next[i].items) {
      if (x.kind === 'train') x.fence.heavyLower = false;
      if (x.kind === 'program') x.heavyLower = false;
    }
    if (!next[i].reasons.includes('lower-yesterday')) next[i].reasons.push('lower-yesterday');
  }

  const changed = next.filter((s, i) => JSON.stringify(s) !== JSON.stringify(week[i])).map((s) => s.date);
  if (!changed.length) return { error: E.noChange };
  /* 사용자가 바꾼 칸 — 주중에 다시 맞출 때 안 덮는다(planWeek prev) */
  for (const s of next) if (changed.includes(s.date)) s.adjusted = true;
  return { week: next, changed };
}

/**
 * AI 대화가 낸 바꿀 거리 거르기(docs/designs/ai-coach.md 10-6) — 모양 검사(readAdjust) + 날짜는 이번 주 · 오늘 뒤 · 안 잠긴 날만 + 같은 것 한 번 + 최대 3개.
 * 남은 것만 미리보기로 간다. AI 글이 이상해도(주입 포함) 일정을 바꾸는 길은 이 거르기 → 사용자 [적용]뿐이다.
 */
export const AI_MAX_ADJUSTS = 3;

export function sanitizeAdjusts(raw: unknown, week: readonly DaySlot[], today: string, locked: (date: string) => boolean): CoachAdjust[] {
  if (!Array.isArray(raw)) return [];
  const out: CoachAdjust[] = [];
  const seen = new Set<string>();
  const ok = (d: string) => d >= today && !locked(d) && week.some((s) => s.date === d);
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const clean = Object.fromEntries(Object.entries(r as Record<string, unknown>).filter(([, v]) => v != null));
    const a = readAdjust(clean);
    if (!a) continue;
    const dates = a.kind === 'minutes' || a.kind === 'skip' ? [a.date] : a.kind === 'move' ? [a.from, a.to] : [];
    if (!dates.every(ok)) continue;
    /*
     * 적용하면 막히거나 바뀌는 것이 없는 제안은 카드로 남기지 않는다 — 프로그램 날의 시간 · 이미 쉬는 날 쉬기 · 경기 · 회복 날로 옮기기는 미리보기에서
     * 오류 글로 끝났고(2026-11-17 검토 [20]), 이미 그 시간인 날을 그 시간으로는 눌러도 그대로였다(Haiku 실제 호출, 2026-11-16 — applyAdjust 의
     * '바뀌는 게 없어요'). 적용과 같은 함수로 본다
     */
    if ('error' in applyAdjust(week, a, locked)) continue;
    const key = JSON.stringify(a);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
    if (out.length >= AI_MAX_ADJUSTS) break;
  }
  return out;
}
