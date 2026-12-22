/**
 * 실행하는 스로잉 프로그램의 상태와 전이(THROWING-CATALOG-R2, 2026-12-22) — MechanicsProgram.progress.throwing 한 칸(DB 구조 그대로).
 * 고정 목록은 lib/mechanics/throwing-catalog.ts, 저장 · 잠금 · 날짜 · 접기 판정은 app/actions/mechanics.ts 가 이 함수들을 부른다.
 *
 * 순수 파일이다 — prisma · 'server-only' · 시계 없음. 오늘(today) · 지금(now) · 나이 · 접기 판정은 부르는 쪽이 넘긴다. 받은 상태를 바꾸지 않고
 * 새 상태를 돌려준다(같은 입력 → 같은 결과).
 *
 * 규칙
 *   - 진행 중인 프로그램은 하나(run). 원래 수준 프로그램 · 3D 처방과 따로 간다.
 *   - 시작 · 완료는 사람이 누른 것만 기록한다. 지나간 칸을 채우거나 시간이 지났다고 단계를 끝내지 않는다.
 *   - 하루에 완료 기록 하나(진행 중인 프로그램마다). 세션은 연 날에만 완료할 수 있다.
 *   - 팔을 쓰는 칸(load 'arm')은 접는 날(통증 · 통증 확인 전 · 등판 · 많이 던진 날) 막는다. 'none' 칸(경기 자체 · 회복 · 휴식)은 기록만 남긴다.
 *   - 같은 id 로 다시 보내면(응답을 잃은 재시도) 같은 결과. 바뀐 화면(다른 run · 지난 칸)은 막는다.
 *   - 지난 완료 기록은 프로그램을 바꿔도 남는다(최근 THROWING_HISTORY_KEEP 개).
 */
import {
  exactVariant,
  stepsOf,
  throwingProgram,
  THROWING_PROGRAMS,
  type ThrowingConfirm,
  type ThrowingLoad,
  type ThrowingMode,
  type ThrowingProgram,
  type ThrowingStep,
} from '@/lib/mechanics/throwing-catalog';

export const THROWING_HISTORY_KEEP = 120;
export const THROWING_RUNS_KEEP = 30;
/** 선발 순환의 지난 등판일로 고를 수 있는 날 — 오늘부터 13일 전까지 */
export const THROWING_ANCHOR_BACK_DAYS = 13;
/** 카운트별 제구처럼 한 번에 하는 세션의 칸 열쇠 */
export const SINGLE_SESSION_KEY = 'session';

export type ThrowingEntry = {
  /** 세션 토큰과 같다 — 같은 완료를 다시 보내면 이 id 로 알아본다 */
  id: string;
  runId: string;
  programId: string;
  variant: string | null;
  stepKey: string;
  title: string;
  load: ThrowingLoad;
  /** 서버 날짜 YYYY-MM-DD */
  on: string;
  completedAt: string;
  /** 접는 날 투구 없이 남긴 기록 */
  annotation: boolean;
};
export type ThrowingOpen = { token: string; stepKey: string; on: string; startedAt: string; annotation: boolean };
export type ThrowingRun = {
  id: string;
  programId: string;
  variant: string | null;
  startedOn: string;
  /** 선발 순환의 지난 등판일 — 다른 방식은 null */
  anchor: string | null;
  /** 단계 방식의 지금 단계(0부터) — 다른 방식은 0 */
  phase: number;
  open: ThrowingOpen | null;
};
export type ThrowingRunSummary = {
  id: string;
  programId: string;
  variant: string | null;
  startedOn: string;
  endedOn: string;
  reason: 'finished' | 'replaced';
  sessions: number;
};
export type ThrowingState = { v: 1; run: ThrowingRun | null; history: ThrowingEntry[]; runs: ThrowingRunSummary[] };
/** 접기 판정(lib/mechanics/fold.ts MechanicsPainFold)에서 쓰는 두 칸 */
export type ThrowingFold = { because: string; reason: string } | null;

type Err = { error: string; code?: 'replace' | 'stale' | 'fold' | 'gate' };
const fail = (error: string, code?: Err['code']): Err => ({ error, ...(code ? { code } : {}) });

const STALE = '진행 중인 프로그램이 변경되었습니다.\n화면을 다시 열어 주십시오.';

/* ------------------------------- 날짜 ------------------------------- */

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export function isDayKey(x: unknown): x is string {
  if (typeof x !== 'string') return false;
  const m = DAY_RE.exec(x);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toISOString().slice(0, 10) === x;
}
const dayNum = (key: string) => Math.round(Date.parse(`${key}T00:00:00Z`) / 86_400_000);
const keyOf = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
export const addDays = (key: string, days: number) => keyOf(dayNum(key) + days);
export const daysBetween = (from: string, to: string) => dayNum(to) - dayNum(from);

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const isThrowingId = (x: unknown): x is string => typeof x === 'string' && ID_RE.test(x);

/* ------------------------------- 읽기 ------------------------------- */

export const emptyThrowingState = (): ThrowingState => ({ v: 1, run: null, history: [], runs: [] });

const str = (x: unknown) => (typeof x === 'string' ? x : null);
const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

function readOpen(raw: unknown, steps: readonly ThrowingStep[], mode: ThrowingMode): ThrowingOpen | null {
  const o = obj(raw);
  if (!o || !isThrowingId(o.token) || !isDayKey(o.on) || typeof o.startedAt !== 'string') return null;
  const stepKey = str(o.stepKey);
  if (!stepKey || !(mode === 'single' ? stepKey === SINGLE_SESSION_KEY : steps.some((s) => s.key === stepKey))) return null;
  return { token: o.token, stepKey, on: o.on, startedAt: o.startedAt, annotation: o.annotation === true };
}

function readRun(raw: unknown): ThrowingRun | null {
  const r = obj(raw);
  if (!r || !isThrowingId(r.id) || !isDayKey(r.startedOn)) return null;
  const program = throwingProgram(r.programId);
  if (!program) return null;
  const variant = str(r.variant);
  if (program.variants?.length ? !exactVariant(program, variant) : variant !== null) return null;
  const steps = stepsOf(program, variant);
  const anchor = program.mode === 'starter' ? (isDayKey(r.anchor) ? r.anchor : null) : null;
  if (program.mode === 'starter' && !anchor) return null;
  const phase = program.mode === 'phases' && Number.isInteger(r.phase) && (r.phase as number) >= 0 && (r.phase as number) < steps.length ? (r.phase as number) : 0;
  return { id: r.id, programId: program.id, variant, startedOn: r.startedOn, anchor, phase, open: readOpen(r.open, steps, program.mode) };
}

function readEntry(raw: unknown): ThrowingEntry | null {
  const e = obj(raw);
  if (!e || !isThrowingId(e.id) || !isThrowingId(e.runId) || !isDayKey(e.on) || !throwingProgram(e.programId)) return null;
  const stepKey = str(e.stepKey),
    title = str(e.title);
  if (!stepKey || !title || typeof e.completedAt !== 'string' || (e.load !== 'arm' && e.load !== 'none')) return null;
  return {
    id: e.id,
    runId: e.runId,
    programId: e.programId as string,
    variant: str(e.variant),
    stepKey,
    title,
    load: e.load,
    on: e.on,
    completedAt: e.completedAt,
    annotation: e.annotation === true,
  };
}

function readSummary(raw: unknown): ThrowingRunSummary | null {
  const r = obj(raw);
  if (!r || !isThrowingId(r.id) || !throwingProgram(r.programId) || !isDayKey(r.startedOn) || !isDayKey(r.endedOn)) return null;
  if (r.reason !== 'finished' && r.reason !== 'replaced') return null;
  return {
    id: r.id,
    programId: r.programId as string,
    variant: str(r.variant),
    startedOn: r.startedOn,
    endedOn: r.endedOn,
    reason: r.reason,
    sessions: Number.isInteger(r.sessions) && (r.sessions as number) >= 0 ? (r.sessions as number) : 0,
  };
}

/** progress.throwing(Json) → 상태. 모양이 아닌 줄은 버리고 길이를 묶는다 */
export function readThrowingState(raw: unknown): ThrowingState {
  const s = obj(raw);
  if (!s || s.v !== 1) return emptyThrowingState();
  const list = <T>(x: unknown, read: (v: unknown) => T | null, keep: number) =>
    (Array.isArray(x) ? x.map(read).filter((v): v is T => v !== null) : []).slice(-keep);
  return {
    v: 1,
    run: readRun(s.run),
    history: list(s.history, readEntry, THROWING_HISTORY_KEEP),
    runs: list(s.runs, readSummary, THROWING_RUNS_KEEP),
  };
}

/* ------------------------------- 관문 ------------------------------- */

/** 나이 관문 — 프로필 나이(모르면 null). variant 가 null 이면 갈래 구간은 보지 않는다(목록 화면) */
export function ageGate(program: ThrowingProgram, variant: string | null, age: number | null): string | null {
  if (program.gate.adult) {
    if (age == null) return '내 정보에 생년월일을 입력해야 시작할 수 있습니다.\n만 18세 이상 투수만 진행합니다.';
    if (age < 18) return '만 18세 이상 투수만 진행합니다.';
  }
  if (program.gate.minAge != null && age != null && age < program.gate.minAge) return `만 ${program.gate.minAge}세 이상 투수만 진행합니다.`;
  const bands = (program.variants ?? []).filter((v) => v.ages);
  if (bands.length && age != null) {
    if (!bands.some((v) => age >= v.ages![0] && age <= v.ages![1])) {
      const lo = Math.min(...bands.map((v) => v.ages![0])),
        hi = Math.max(...bands.map((v) => v.ages![1]));
      return `${lo}~${hi}세 투수를 위한 프로그램입니다.`;
    }
    const v = variant ? exactVariant(program, variant) : null;
    if (v?.ages && (age < v.ages[0] || age > v.ages[1])) return `내 정보의 나이(만 ${age}세)와 맞는 구간을 선택합니다.`;
  }
  return null;
}

function variantError(program: ThrowingProgram, variant: string | null): string | null {
  if (!program.variants?.length) return variant == null ? null : '이 프로그램에는 선택 항목이 없습니다.';
  if (exactVariant(program, variant)) return null;
  return program.mode === 'starter' ? '등판 간격을 선택합니다.' : '나이 구간을 선택합니다.';
}

function anchorError(anchor: unknown, today: string): string | null {
  if (!isDayKey(anchor)) return '지난 등판일을 선택합니다.';
  const back = daysBetween(anchor, today);
  if (back < 0) return '지난 등판일은 오늘이나 그 전 날입니다.';
  if (back > THROWING_ANCHOR_BACK_DAYS) return `지난 등판일은 ${THROWING_ANCHOR_BACK_DAYS}일 전까지 고를 수 있습니다.`;
  return null;
}

/* ------------------------------- 오늘 할 칸 ------------------------------- */

const restBetweenOf = (program: ThrowingProgram, variant: string | null) => !!(program.restBetween || exactVariant(program, variant)?.restBetween);

/** 카운트별 제구처럼 한 번에 하는 세션 — 목록의 칸들이 그 세션의 순서다 */
const singleStep = (program: ThrowingProgram): ThrowingStep => ({
  key: SINGLE_SESSION_KEY,
  when: program.length,
  title: program.name,
  body: program.goal,
  load: program.steps.some((s) => s.load === 'arm') ? 'arm' : 'none',
});

/** 선발 순환 — 지난 등판일 뒤 며칠째인가 · 지금 순환의 첫날. offset 0 은 지난 등판일 당일(할 칸 없음) */
function starterDay(run: ThrowingRun, steps: readonly ThrowingStep[], today: string) {
  const d = daysBetween(run.anchor!, today);
  if (d <= 0) return { index: null as number | null, cycleBase: run.anchor! };
  const n = steps.length;
  return { index: (d - 1) % n, cycleBase: addDays(run.anchor!, Math.floor((d - 1) / n) * n) };
}

/** 오늘 열 수 있는 칸(불펜은 상황을 고르니 null) */
function scheduledStep(program: ThrowingProgram, run: ThrowingRun, today: string): ThrowingStep | null {
  const steps = stepsOf(program, run.variant);
  if (program.mode === 'single') return singleStep(program);
  if (program.mode === 'phases') return steps[run.phase] ?? null;
  if (program.mode === 'starter') {
    const { index } = starterDay(run, steps, today);
    return index == null ? null : steps[index];
  }
  return null;
}

function stepFor(program: ThrowingProgram, run: ThrowingRun, key: string): ThrowingStep | null {
  if (program.mode === 'single') return key === SINGLE_SESSION_KEY ? singleStep(program) : null;
  return stepsOf(program, run.variant).find((s) => s.key === key) ?? null;
}

/** 이 칸을 오늘 열 수 없는 까닭 — 없으면 null */
function blockOf(
  state: ThrowingState,
  program: ThrowingProgram,
  run: ThrowingRun,
  step: ThrowingStep,
  { today, age, fold }: { today: string; age: number | null; fold: ThrowingFold }
): Err | null {
  const gate = ageGate(program, run.variant, age);
  if (gate) return fail(gate, 'gate');
  if (step.load === 'arm' && fold) return fail(fold.reason, 'fold');
  if (program.mode === 'phases' && step.weeks) {
    const firstDay = addDays(run.startedOn, (step.weeks[0] - 1) * 7);
    if (today < firstDay) return fail(`이 단계는 ${firstDay}부터 시작할 수 있습니다.`, 'gate');
  }
  if (step.load === 'arm' && restBetweenOf(program, run.variant)) {
    const yesterday = addDays(today, -1);
    if (state.history.some((e) => e.on === yesterday && e.load === 'arm'))
      return fail('어제 팔을 쓰는 세션을 기록했습니다.\n오늘은 회복일입니다.', 'gate');
  }
  return null;
}

const clone = (s: ThrowingState): ThrowingState => structuredClone(s);
const summaryOf = (s: ThrowingState, run: ThrowingRun, endedOn: string, reason: ThrowingRunSummary['reason']): ThrowingRunSummary => ({
  id: run.id,
  programId: run.programId,
  variant: run.variant,
  startedOn: run.startedOn,
  endedOn,
  reason,
  sessions: s.history.filter((e) => e.runId === run.id).length,
});
const withSummary = (s: ThrowingState, summary: ThrowingRunSummary) => [...s.runs.filter((r) => r.id !== summary.id), summary].slice(-THROWING_RUNS_KEEP);

/* ------------------------------- 전이 ------------------------------- */

export type StartInput = {
  runId: string;
  programId: string;
  variant: string | null;
  anchor: string | null;
  confirmations: readonly string[];
  /** 화면이 본 진행 중인 run — 다르면 바꾸기 확인을 먼저 받는다 */
  expectedRunId: string | null;
  today: string;
  age: number | null;
};

/** 시작 — 다른 프로그램이 진행 중이면 그 id 를 확인받아 바꾼다(지난 완료 기록은 그대로) */
export function startPlan(state: ThrowingState, i: StartInput): { state: ThrowingState; already?: true } | Err {
  const program = throwingProgram(i.programId);
  if (!program) return fail('알 수 없는 프로그램입니다.');
  if (!isThrowingId(i.runId)) return fail('앱을 업데이트한 뒤 다시 시작해 주십시오.');
  const variant = i.variant ?? null;
  if (state.run?.id === i.runId) {
    return state.run.programId === program.id && state.run.variant === variant ? { state, already: true } : fail(STALE, 'stale');
  }
  const closed = state.runs.find((summary) => summary.id === i.runId);
  if (closed) return closed.programId === program.id && closed.variant === variant ? { state, already: true } : fail(STALE, 'stale');
  if ((state.run?.id ?? null) !== i.expectedRunId) {
    if (!state.run) return fail(STALE, 'stale');
    const current = throwingProgram(state.run.programId)!;
    return fail(`진행 중인 프로그램(${current.name})이 있습니다.\n바꿀지 확인해 주십시오.`, 'replace');
  }
  const vErr = variantError(program, variant);
  if (vErr) return fail(vErr);
  const gate = ageGate(program, variant, i.age);
  if (gate) return fail(gate, 'gate');
  const confirmed = new Set(i.confirmations as readonly string[]);
  if (!program.gate.confirm.every((k: ThrowingConfirm) => confirmed.has(k))) return fail('시작 전 확인 항목을 모두 선택합니다.', 'gate');
  let anchor: string | null = null;
  if (program.mode === 'starter') {
    const aErr = anchorError(i.anchor, i.today);
    if (aErr) return fail(aErr);
    anchor = i.anchor;
  }
  const next = clone(state);
  if (state.run) next.runs = withSummary(state, summaryOf(state, state.run, i.today, 'replaced'));
  next.run = { id: i.runId, programId: program.id, variant, startedOn: i.today, anchor, phase: 0, open: null };
  return { state: next };
}

/** 선발 — 지난 등판일을 다시 정한다(실제 등판이 바뀐 날) */
export function setAnchor(state: ThrowingState, i: { runId: string; anchor: string; today: string }): { state: ThrowingState } | Err {
  const run = state.run;
  if (!run || run.id !== i.runId) return fail(STALE, 'stale');
  if (throwingProgram(run.programId)!.mode !== 'starter') return fail('등판일을 쓰지 않는 프로그램입니다.');
  const aErr = anchorError(i.anchor, i.today);
  if (aErr) return fail(aErr);
  if (run.open?.on === i.today) return fail('진행 중인 세션을 먼저 완료합니다.');
  const next = clone(state);
  next.run = { ...run, anchor: i.anchor, open: null };
  return { state: next };
}

export type OpenInput = {
  runId: string;
  stepKey: string;
  token: string;
  today: string;
  now: string;
  age: number | null;
  fold: ThrowingFold;
};

/** 세션 시작 — 오늘 할 칸만(불펜은 다섯 상황 중 하나). 같은 토큰은 같은 결과 */
export function openSession(state: ThrowingState, i: OpenInput): { state: ThrowingState; open: ThrowingOpen } | Err {
  const run = state.run;
  if (!run || run.id !== i.runId) return fail(STALE, 'stale');
  if (!isThrowingId(i.token)) return fail('앱을 업데이트한 뒤 다시 시작해 주십시오.');
  if (run.open?.token === i.token) return run.open.on === i.today ? { state, open: run.open } : fail('일정이 바뀌었습니다.\n화면을 다시 열어 주십시오.', 'stale');
  if (state.history.some((e) => e.id === i.token)) return fail('이미 완료 기록이 있습니다.', 'stale');
  const program = throwingProgram(run.programId)!;
  if (state.history.some((e) => e.programId === run.programId && e.on === i.today)) return fail('오늘 기록은 이미 저장되었습니다.\n내일 다시 이어갑니다.');
  const step =
    program.mode === 'daily' ? stepFor(program, run, i.stepKey) : scheduledStep(program, run, i.today)?.key === i.stepKey ? stepFor(program, run, i.stepKey) : null;
  if (!step) {
    if (program.mode === 'starter' && !scheduledStep(program, run, i.today)) return fail('지난 등판일이 오늘로 설정되어 있습니다.\n내일 회복부터 이어 갑니다.', 'stale');
    return fail('일정이 바뀌었습니다.\n화면을 다시 열어 주십시오.', 'stale');
  }
  if (run.open && run.open.on === i.today) {
    return run.open.stepKey === step.key ? { state, open: run.open } : fail('이미 시작한 세션이 있습니다.\n먼저 완료합니다.', 'stale');
  }
  const block = blockOf(state, program, run, step, i);
  if (block) return block;
  const open: ThrowingOpen = { token: i.token, stepKey: step.key, on: i.today, startedAt: i.now, annotation: step.load === 'none' && !!i.fold };
  const next = clone(state);
  next.run = { ...run, open };
  return { state: next, open };
}

/** 완료 기록 — 연 세션의 토큰으로, 연 날에만. 같은 토큰을 다시 보내면 이미 남긴 기록을 돌려준다 */
export function completeSession(
  state: ThrowingState,
  i: { runId: string; token: string; today: string; now: string }
): { state: ThrowingState; entry: ThrowingEntry; already: boolean } | Err {
  const done = state.history.find((e) => e.id === i.token);
  if (done) return done.runId === i.runId ? { state, entry: done, already: true } : fail(STALE, 'stale');
  const run = state.run;
  if (!run || run.id !== i.runId) return fail(STALE, 'stale');
  const open = run.open;
  if (!open || open.token !== i.token) return fail('시작한 세션이 없습니다.\n화면을 다시 열어 주십시오.', 'stale');
  if (open.on !== i.today)
    return fail(`${open.on === addDays(i.today, -1) ? '어제' : '지난날'} 시작한 세션이라 기록할 수 없습니다.\n오늘 다시 시작해 주십시오.`, 'stale');
  const program = throwingProgram(run.programId)!;
  const step = stepFor(program, run, open.stepKey)!;
  const entry: ThrowingEntry = {
    id: open.token,
    runId: run.id,
    programId: run.programId,
    variant: run.variant,
    stepKey: step.key,
    title: step.title,
    load: step.load,
    on: i.today,
    completedAt: i.now,
    annotation: open.annotation,
  };
  const next = clone(state);
  next.history = [...state.history, entry].slice(-THROWING_HISTORY_KEEP);
  next.run = { ...run, open: null, ...(program.mode === 'starter' && step.key === 'start' ? { anchor: i.today } : {}) };
  if (program.mode === 'single') {
    next.runs = withSummary(next, summaryOf(next, next.run, i.today, 'finished'));
    next.run = null;
  }
  return { state: next, entry, already: false };
}

/** 단계를 끝냈다고 직접 정한다 — 이 단계의 세션이 하나 이상 있어야 한다. 마지막 단계면 프로그램을 마친다 */
export function advancePhase(state: ThrowingState, i: { runId: string; phase: number; today: string }): { state: ThrowingState } | Err {
  const run = state.run;
  if (!run || run.id !== i.runId) return fail(STALE, 'stale');
  const program = throwingProgram(run.programId)!;
  if (program.mode !== 'phases') return fail('단계를 나누지 않는 프로그램입니다.');
  if (run.phase !== i.phase) return fail('단계가 바뀌었습니다.\n화면을 다시 열어 주십시오.', 'stale');
  if (run.open?.on === i.today) return fail('진행 중인 세션을 먼저 완료합니다.');
  const steps = stepsOf(program, run.variant);
  const key = steps[run.phase].key;
  if (!state.history.some((e) => e.runId === run.id && e.stepKey === key)) return fail('이 단계의 세션을 하나 이상 기록한 뒤 끝낼 수 있습니다.');
  const next = clone(state);
  if (run.phase >= steps.length - 1) {
    next.runs = withSummary(state, summaryOf(state, run, i.today, 'finished'));
    next.run = null;
  } else next.run = { ...run, phase: run.phase + 1, open: null };
  return { state: next };
}

/* ------------------------------- 화면 ------------------------------- */

export type ThrowingStepView = {
  key: string;
  when: string;
  title: string;
  body: string;
  load: ThrowingLoad;
  /** 선발 순환의 그 칸 날짜 */
  date: string | null;
  /** 원문 주 구간으로 셈한 예상 날짜(시작일 기준) */
  range: { from: string; to: string } | null;
  status: 'done' | 'today' | 'missed' | 'upcoming' | 'current' | 'finished' | 'option';
  /** 이 run 에서 이 칸을 완료한 날 */
  doneDates: string[];
};
export type ThrowingInstruction = { when: string; title: string; body: string };
export type ThrowingTodayView = { stepKey: string; when: string; title: string; body: string; load: ThrowingLoad; instructions: ThrowingInstruction[] };
export type ThrowingSessionView = ThrowingTodayView & { token: string; startedAt: string; annotation: boolean };
export type ThrowingActiveView = {
  runId: string;
  programId: string;
  name: string;
  mode: ThrowingMode;
  variant: string | null;
  variantLabel: string | null;
  startedOn: string;
  anchor: string | null;
  expected: { from: string; to: string } | null;
  schedule: ThrowingStepView[];
  today: ThrowingTodayView | null;
  situations: (ThrowingStepView & { blocked: string | null })[];
  open: ThrowingSessionView | null;
  doneToday: ThrowingEntry | null;
  blocked: string | null;
  note: string | null;
  phase: { index: number; total: number; sessions: number; canFinish: boolean; isLast: boolean } | null;
};
export type ThrowingNamedEntry = ThrowingEntry & { name: string; variantLabel: string | null };
export type ThrowingPlanView = {
  today: string;
  age: number | null;
  active: ThrowingActiveView | null;
  /** 최근 완료부터 */
  history: ThrowingNamedEntry[];
  runs: (ThrowingRunSummary & { name: string; variantLabel: string | null })[];
  /** 프로그램마다 지금 나이로 시작할 수 없는 까닭(갈래 구간 · 확인 항목은 상세에서) */
  gates: Record<string, string | null>;
};

const instructionsOf = (program: ThrowingProgram, step: ThrowingStep): ThrowingInstruction[] =>
  program.mode === 'single' && step.key === SINGLE_SESSION_KEY ? program.steps.map((s) => ({ when: s.when, title: s.title, body: s.body })) : [];
const RECORD_ONLY = '오늘은 추가 투구 없이 실제 등판이나 회복만 기록합니다.';
const todayViewOf = (program: ThrowingProgram, step: ThrowingStep, recordOnly = false): ThrowingTodayView => ({
  stepKey: step.key,
  when: step.when,
  title: step.title,
  body: recordOnly ? RECORD_ONLY : step.body,
  load: step.load,
  instructions: recordOnly ? [] : instructionsOf(program, step),
});
const variantLabelOf = (programId: string, variant: string | null) => {
  const p = throwingProgram(programId);
  return p && variant ? (exactVariant(p, variant)?.label ?? null) : null;
};
const weekRange = (startedOn: string, w: readonly [number, number]) => ({ from: addDays(startedOn, (w[0] - 1) * 7), to: addDays(startedOn, w[1] * 7 - 1) });

function activeView(state: ThrowingState, run: ThrowingRun, { today, age, fold }: { today: string; age: number | null; fold: ThrowingFold }): ThrowingActiveView {
  const program = throwingProgram(run.programId)!;
  const steps = stepsOf(program, run.variant);
  const mine = state.history.filter((e) => e.runId === run.id);
  const doneDates = (key: string) => mine.filter((e) => e.stepKey === key).map((e) => e.on);
  // 당일 기록과 회복은 재등록해도 유지하고, 각 단계의 실적은 이번 진행분만 셉니다.
  const doneToday = state.history.find((e) => e.programId === run.programId && e.on === today) ?? null;
  const base = (s: ThrowingStep): Omit<ThrowingStepView, 'status' | 'date'> => ({
    key: s.key,
    when: s.when,
    title: s.title,
    body: s.body,
    load: s.load,
    range: s.weeks ? weekRange(run.startedOn, s.weeks) : null,
    doneDates: doneDates(s.key),
  });
  let schedule: ThrowingStepView[];
  let note: string | null = null;
  if (program.mode === 'starter') {
    const { index, cycleBase } = starterDay(run, steps, today);
    schedule = steps.map((s, i) => {
      const date = addDays(cycleBase, i + 1);
      const did = mine.some((e) => e.on === date && e.stepKey === s.key);
      const status: ThrowingStepView['status'] = did ? 'done' : date < today ? 'missed' : date === today ? 'today' : 'upcoming';
      return { ...base(s), date, status };
    });
    if (index == null) note = '지난 등판일이 오늘로 설정되어 있습니다.\n내일 회복부터 이어 갑니다.';
    else if (schedule.some((x) => x.status === 'missed'))
      note = '지나간 일정은 기록하지 않습니다.\n오늘 일정부터 이어갑니다.\n등판일이 바뀌었으면 지난 등판일을 다시 정합니다.';
  } else if (program.mode === 'phases') {
    schedule = steps.map((s, i) => ({ ...base(s), date: null, status: i < run.phase ? 'finished' : i === run.phase ? 'current' : 'upcoming' }));
  } else {
    schedule = steps.map((s) => ({ ...base(s), date: null, status: program.mode === 'daily' ? 'option' : 'current' }));
  }

  const step = scheduledStep(program, run, today);
  const open = run.open && run.open.on === today ? run.open : null;
  if (run.open && !open && !note) note = '지난날 시작하고 완료하지 않은 세션은 기록하지 않았습니다.\n오늘 다시 시작해 주십시오.';
  const openStep = open ? stepFor(program, run, open.stepKey) : null;
  const ctx = { today, age, fold };
  const block = step && !open && !doneToday ? blockOf(state, program, run, step, ctx) : null;
  const openNeedsRest = !!openStep && openStep.load === 'arm' && !!fold;
  if (openNeedsRest) note = '오늘은 추가로 던지지 않습니다.\n이 세션을 이미 끝낸 경우에만 완료를 기록합니다.';
  if (step && !block && !open && !doneToday && fold && step.load === 'none') note = '오늘은 추가 투구 없이 기록만 남깁니다.';
  // 진행이 제한된 날에는 오늘 카드와 일정에서 서로 다른 동작을 안내하지 않습니다.
  const restrictedBody = (load: ThrowingLoad) => load === 'none' ? RECORD_ONLY : '오늘은 투구 훈련을 진행하지 않습니다.';
  const limited = !!fold || !!block || !!open?.annotation;
  if (limited) {
    schedule = schedule.map((row) =>
      row.date === today || row.status === 'current' || row.status === 'option'
        ? { ...row, body: restrictedBody(row.load) }
        : row
    );
  }
  const situations =
    program.mode === 'daily'
      ? steps.map((s) => ({
          ...base(s),
          ...(limited ? { body: restrictedBody(s.load) } : {}),
          date: null,
          status: 'option' as const,
          blocked: blockOf(state, program, run, s, ctx)?.error ?? null,
        }))
      : [];
  if (program.mode === 'daily' && fold && !open && !doneToday) note = '오늘은 추가 투구가 필요한 훈련을 선택할 수 없습니다.\n등판이나 회복은 기록만 남깁니다.';
  let phase: ThrowingActiveView['phase'] = null;
  if (program.mode === 'phases') {
    const sessions = doneDates(steps[run.phase].key).length;
    phase = { index: run.phase, total: steps.length, sessions, canFinish: sessions > 0 && !open, isLast: run.phase === steps.length - 1 };
  }
  const v = exactVariant(program, run.variant);
  const weeks = v?.expectedWeeks ?? program.expectedWeeks;
  return {
    runId: run.id,
    programId: program.id,
    name: program.name,
    mode: program.mode,
    variant: run.variant,
    variantLabel: v?.label ?? null,
    startedOn: run.startedOn,
    anchor: run.anchor,
    expected: weeks ? { from: addDays(run.startedOn, weeks[0] * 7 - 1), to: addDays(run.startedOn, weeks[1] * 7 - 1) } : null,
    schedule,
    today: step ? {
      ...todayViewOf(program, step, limited),
      ...(limited ? { body: restrictedBody(step.load) } : {}),
    } : null,
    situations,
    open: open && openStep ? {
      ...todayViewOf(program, openStep, open.annotation || openNeedsRest || (openStep.load === 'none' && !!fold)),
      ...(openNeedsRest ? { body: note! } : {}),
      token: open.token,
      startedAt: open.startedAt,
      annotation: open.annotation,
    } : null,
    doneToday,
    blocked: block?.error ?? null,
    note,
    phase,
  };
}

/** 화면이 그리는 모든 것 — 서버가 오늘 · 나이 · 접기 판정을 넣어 셈한다 */
export function throwingView(state: ThrowingState, ctx: { today: string; age: number | null; fold: ThrowingFold }): ThrowingPlanView {
  return {
    today: ctx.today,
    age: ctx.age,
    active: state.run ? activeView(state, state.run, ctx) : null,
    history: [...state.history]
      .reverse()
      .slice(0, 30)
      .map((e) => ({ ...e, name: throwingProgram(e.programId)!.name, variantLabel: variantLabelOf(e.programId, e.variant) })),
    runs: [...state.runs]
      .reverse()
      .slice(0, 10)
      .map((r) => ({ ...r, name: throwingProgram(r.programId)!.name, variantLabel: variantLabelOf(r.programId, r.variant) })),
    gates: Object.fromEntries(THROWING_PROGRAMS.map((p) => [p.id, ageGate(p, null, ctx.age)])),
  };
}
