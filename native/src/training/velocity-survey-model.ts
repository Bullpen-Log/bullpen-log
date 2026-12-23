import { THROWING_CONFIRM_TEXT, type ThrowingProgram } from '@/lib/mechanics/throwing-catalog';
import { VELO_CODES, VELO_DAYS, VELO_ROLE_CHECK_DAY, veloCalendar, veloStartError, type VeloRole } from '@/lib/mechanics/throwing-calendar';
import { veloDayPlan, type VeloDrill, type VeloHybridB, type VeloRollIn } from '@/lib/mechanics/throwing-velo-plan';
import { withJosa } from '@/lib/korean';

/**
 * 비시즌 구속 훈련 첫 등록 대화(VELO-CHAT-01) — 화면 없이 셈하는 순수 상태. 화면: ~/pitch/velocity-survey.tsx, 시험: scripts/throwing-velo-survey-selftest.mts
 *
 * 프로그램 코치가 한 번에 한 질문만 묻는 정해진 대화다(AI 호출 · 저장 없음). 안내 넷(인사 · 16주 흐름 · 하루 순서 · 준비물) 뒤
 * 역할 → 시작 월요일 → 개인 드릴 ① → ② → (롤인이면 공 색 순서) → 하이브리드 B 강도(미정 가능) → 시작 전 확인 다섯 → 마지막 확인.
 * 답은 지금 질문에만 받는다(빠른 두 번 누름 · 늦은 누름은 버린다). '이전'은 가장 최근 답 하나를, '고치기'는 그 질문부터 뒤의 답을 모두 지운다.
 * '아직입니다'는 답이 아니다 — 같은 질문에 머물며 안내만 보이고 승인으로 남지 않는다.
 * 값은 서버가 준 키 그대로다(역할 · 월요일 · 드릴 · 색 순서 · 강도). 시작 조건(오늘 · 제안 월요일)이 바뀌면 맞지 않게 된 답부터 뒤는 쓰지 않는다.
 */

export type SurveyStart = {
  today: string;
  schedule: string;
  starts: string[];
  roles: { key: string; label: string }[];
  drills: { key: string; label: string; colors: string[][] }[];
  confirms: { key: string; text: string }[];
  hybridB: { key: VeloHybridB; label: string }[];
};

export type GearItem = { name: string; week: number };
export type GearGuide = { first: GearItem[]; hybrid: GearItem[]; later: GearItem[]; people: GearItem[]; optional: GearItem[] };

export type SurveyCtx = {
  start: SurveyStart;
  phases: { when: string; title: string; weeks?: readonly [number, number] }[];
  /** 시작 전 확인 다섯 — 프로그램 관문(코치 · 장비) 뒤 서버 확인 항목. gate 는 서버 confirmations 로, 나머지는 confirms 로 보낸다 */
  confirms: { key: string; text: string; gate: boolean }[];
  /** 첫 주 하루 이름 — 역할에 따라 다르면 null */
  firstWeek: string[] | null;
  gear: GearGuide;
};

export type StepId = string;
export type SurveyAnswer = { step: StepId; value: string | null; label: string };
export type SurveyState = { answers: SurveyAnswer[]; hold: StepId | null; manual: boolean };
export type SurveyAction =
  | { type: 'answer'; step: StepId; value: string | null; label?: string }
  | { type: 'back' }
  | { type: 'notReady'; step: StepId }
  | { type: 'edit'; step: StepId }
  | { type: 'manual'; on: boolean };
export type SurveyChoice = { value: string | null; label: string };
export type SurveyGuide = {
  kind: 'plan' | 'week' | 'gear' | 'later';
  strip?: number[];
  rows: { label: string; value: string }[];
};
export type SurveyMessage = { guide?: SurveyGuide; id: string; from: 'coach' | 'me'; text: string };
export type SurveyDraft = { role: VeloRole; startOn: string; drills: [VeloDrill, VeloDrill]; rollIn: VeloRollIn | null; hybridB: VeloHybridB | null };

export const INTRO_STEPS = ['hello', 'plan', 'day', 'gear'] as const;
export const MANUAL_START = 'manual';
export const ROLL_IN_KEYS: readonly VeloRollIn[] = ['green-blue', 'blue-red'];
export const NOT_READY_LABEL = '아직입니다';
const YES = 'yes';
const INTRO_LABEL: Record<string, string> = { hello: '네, 좋습니다', plan: '첫 주에는 뭘 하나요?', day: '어떤 장비가 필요한가요?', gear: '제 일정도 정해 볼까요?' };
const PEOPLE = ['캐치볼 파트너', '마운드', '포수', '타자'];
const HYBRID_CODES = new Set(['A', 'B', 'C']);
const CIRCLED = ['①', '②'];
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

/** 'YYYY-MM-DD' → '12월 28일(월)' */
export const surveyDayLabel = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return `${m}월 ${d}일(${WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
};

/* ------------------------------- 준비물 ------------------------------- */

const gearMemo = new Map<string, GearGuide>();
/** 플라이오볼은 색이 드릴 · 날마다 달라 이름 하나로 묶는다(색은 첫 주 미리보기에서) */
const gearName = (e: string) => (e.startsWith('플라이오볼') ? '플라이오볼' : e);

/**
 * 준비물 안내 — 역할 둘 · 하이브리드 B 강도(미정 · 지정)의 112일 일정을 실제로 셈해 처음 필요한 주를 찾는다.
 * 첫날 · 첫 주 하이브리드 날에 더 쓰는 것 · 나중 · 사람과 장소 · 있으면 좋은 것(프로그램 준비물의 '(있으면)')으로 나눈다.
 */
export function veloGearGuide(program: Pick<ThrowingProgram, 'id' | 'equipment'>): GearGuide {
  const hit = gearMemo.get(program.id);
  if (hit) return hit;
  const firstDay = new Map<string, number>();
  const day1 = new Set<string>();
  const hybridWeek = new Set<string>();
  for (const role of ['starter', 'reliever'] as const)
    for (const hybridB of [null, '60-70'] as const)
      for (let n = 1; n <= VELO_DAYS; n++) {
        const p = veloDayPlan({ role, startOn: '2026-12-28', drills: ['step-back', 'drop-step'], rollIn: null, hybridB, strength: null, hand: null }, n);
        for (const raw of p.equipment) {
          const name = gearName(raw);
          if (!firstDay.has(name) || firstDay.get(name)! > n) firstDay.set(name, n);
          if (n === 1) day1.add(name);
          if (n <= 7 && HYBRID_CODES.has(p.code)) hybridWeek.add(name);
        }
      }
  const week = (n: number) => Math.ceil(n / 7);
  const order = [...firstDay.entries()].sort((a, b) => a[1] - b[1]);
  const guide: GearGuide = { first: [], hybrid: [], later: [], people: [], optional: [] };
  for (const [name, n] of order) {
    const item = { name, week: week(n) };
    if (PEOPLE.includes(name)) guide.people.push(item);
    else if (day1.has(name)) guide.first.push(item);
    else if (hybridWeek.has(name)) guide.hybrid.push(item);
    else guide.later.push(item);
  }
  guide.optional = (program.equipment ?? []).filter((e) => e.includes('(있으면)')).map((e) => ({ name: e.replace(/\s*\(있으면\)/, ''), week: 1 }));
  gearMemo.set(program.id, guide);
  return guide;
}

/* ------------------------------- 맥락 ------------------------------- */

export function surveyCtx(program: ThrowingProgram, start: SurveyStart): SurveyCtx {
  const anchor = start.starts[0] ?? null;
  let firstWeek: string[] | null = null;
  if (anchor) {
    const weekOf = (r: VeloRole) => veloCalendar(r, anchor).slice(0, 7).map((d) => VELO_CODES[d.code].title);
    const a = weekOf('starter');
    firstWeek = a.join() === weekOf('reliever').join() ? a : null;
  }
  return {
    start,
    phases: (program.steps ?? []).map((s) => ({ when: s.when, title: s.title, weeks: s.weeks })),
    confirms: [
      ...program.gate.confirm.map((k) => ({ key: k as string, text: THROWING_CONFIRM_TEXT[k], gate: true })),
      ...start.confirms.map((k) => ({ key: k.key, text: k.text, gate: false })),
    ],
    firstWeek,
    gear: veloGearGuide(program),
  };
}

/** 같은 사람이라도 시작 조건이 바뀌면 새 대화 — 화면이 key 로 쓴다 */
export const surveyKey = (start: SurveyStart) => JSON.stringify([start.schedule, start.today, start.starts, start.roles, start.drills, start.confirms, start.hybridB]);

/* ------------------------------- 직접 입력 ------------------------------- */

/** 시작일 직접 입력 — 여덟 자리(20270104) · YYYY-MM-DD. 실제 날짜 · 월요일 · 오늘 이후 · 8주 안(서버와 같은 검사) */
export function normalizeStartInput(text: string, today: string): { value: string } | { error: string } {
  const t = text.trim();
  if (!t) return { error: '시작 날짜 입력이 필요합니다.' };
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(t) ?? /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (!m) return { error: '연도, 월, 일 순서로 숫자 여덟 자리를 입력합니다.' };
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at = new Date(Date.UTC(y, mo - 1, d));
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== mo - 1 || at.getUTCDate() !== d) return { error: '달력에 없는 날짜입니다.' };
  const value = `${m[1]}-${m[2]}-${m[3]}`;
  const err = veloStartError(value, today);
  return err ? { error: err } : { value };
}

/* ------------------------------- 질문 차례 ------------------------------- */

const confirmStep = (key: string) => `confirm:${key}`;

/** 지금까지의 답으로 정해지는 질문 차례 — 롤인을 고른 경우만 공 색 순서가 들어간다 */
function stepsOf(answers: SurveyAnswer[], ctx: SurveyCtx): StepId[] {
  const drills = answers.filter((a) => a.step === 'drill1' || a.step === 'drill2').map((a) => a.value);
  return [
    ...INTRO_STEPS,
    'role',
    'start',
    'drill1',
    'drill2',
    ...(drills.includes('roll-in') ? ['rollIn'] : []),
    'hybridB',
    ...ctx.confirms.map((k) => confirmStep(k.key)),
    'review',
  ];
}

const valueOf = (answers: SurveyAnswer[], step: StepId) => answers.find((a) => a.step === step)?.value ?? null;
const rollInColors = (ctx: SurveyCtx) => (ctx.start.drills.find((d) => d.key === 'roll-in')?.colors ?? []).slice(0, ROLL_IN_KEYS.length);

function choicesFor(step: StepId, answers: SurveyAnswer[], ctx: SurveyCtx): SurveyChoice[] {
  if (step in INTRO_LABEL) return [{ value: YES, label: INTRO_LABEL[step] }];
  switch (step) {
    case 'role':
      return ctx.start.roles.map((r) => ({ value: r.key, label: r.label }));
    case 'start':
      return [...ctx.start.starts.map((d) => ({ value: d, label: surveyDayLabel(d) })), { value: MANUAL_START, label: '직접 입력' }];
    case 'drill1':
      return ctx.start.drills.map((d) => ({ value: d.key, label: d.label }));
    case 'drill2': {
      const first = valueOf(answers, 'drill1');
      return ctx.start.drills.filter((d) => d.key !== first).map((d) => ({ value: d.key, label: d.label }));
    }
    case 'rollIn':
      return rollInColors(ctx).map((colors, i) => ({ value: ROLL_IN_KEYS[i], label: colors.join(' → ') }));
    case 'hybridB':
      return [...ctx.start.hybridB.map((h) => ({ value: h.key, label: h.label.replace(/\(원문 \d+쪽\)$/, '') })), { value: null, label: '미정' }];
    case 'review':
      return [];
    default: {
      const confirmation = ctx.confirms.find((k) => confirmStep(k.key) === step);
      return confirmation ? [{ value: YES, label: confirmation.text }] : [];
    }
  }
}

/** 이 질문의 답으로 받을 수 있는 값인가 — 받으면 말풍선에 쓸 글 */
function accept(step: StepId, value: string | null, answers: SurveyAnswer[], ctx: SurveyCtx): string | null {
  if (step === 'start') return typeof value === 'string' && value !== MANUAL_START && !veloStartError(value, ctx.start.today) ? surveyDayLabel(value) : null;
  const ch = choicesFor(step, answers, ctx).find((c) => c.value === value);
  if (!ch) return null;
  if (step === 'drill1' || step === 'drill2') return `${CIRCLED[step === 'drill1' ? 0 : 1]} ${ch.label}`;
  return ch.label;
}

/** 지금 맥락에서 맞는 답만 앞에서부터 — 맞지 않는 답부터 뒤는 버린다 */
function clean(state: SurveyState, ctx: SurveyCtx): SurveyState {
  const kept: SurveyAnswer[] = [];
  for (const a of state.answers) {
    if (stepsOf(kept, ctx)[kept.length] !== a.step) break;
    const label = accept(a.step, a.value, kept, ctx);
    if (label == null) break;
    kept.push({ step: a.step, value: a.value, label });
  }
  const current = stepsOf(kept, ctx)[kept.length];
  const same = kept.length === state.answers.length;
  return {
    answers: same ? state.answers : kept,
    hold: state.hold === current && current.startsWith('confirm:') ? state.hold : null,
    manual: state.manual && current === 'start',
  };
}

export const initialSurvey = (): SurveyState => ({ answers: [], hold: null, manual: false });

export function surveyReduce(state: SurveyState, action: SurveyAction, ctx: SurveyCtx): SurveyState {
  const s = clean(state, ctx);
  const current = stepsOf(s.answers, ctx)[s.answers.length];
  switch (action.type) {
    case 'answer': {
      if (s.hold || action.step !== current) return state;
      if (current === 'start' && action.value === MANUAL_START) return { ...s, manual: true };
      const label = accept(current, action.value, s.answers, ctx);
      if (label == null) return state;
      return { answers: [...s.answers, { step: current, value: action.value, label }], hold: null, manual: false };
    }
    case 'back':
      if (s.hold) return { ...s, hold: null };
      if (!s.answers.length) return s;
      return { answers: s.answers.slice(0, -1), hold: null, manual: false };
    case 'notReady':
      return action.step === current && current.startsWith('confirm:') ? { ...s, hold: current } : state;
    case 'edit': {
      const at = s.answers.findIndex((a) => a.step === action.step);
      return at < 0 ? s : { answers: s.answers.slice(0, at), hold: null, manual: false };
    }
    case 'manual':
      return current === 'start' ? { ...s, manual: action.on } : state;
  }
}

/* ------------------------------- 코치의 말 ------------------------------- */

const list = (items: GearItem[]) => items.map((x) => x.name).join(', ');

// 일정과 준비물은 표시용 이미지에 새기지 않고 현재 프로그램에서 읽는다.
function guideFor(step: StepId, answers: SurveyAnswer[], ctx: SurveyCtx): SurveyGuide | undefined {
  if (step === 'plan' && ctx.phases.length) {
    const phases = ctx.phases;
    const strip = Array.from({ length: VELO_DAYS / 7 }, (_, i) =>
      phases.findIndex(({ weeks }) => weeks && weeks[0] <= i + 1 && weeks[1] >= i + 1));
    return {
      kind: 'plan',
      strip: strip.includes(-1) ? undefined : strip,
      rows: phases.map((p) => ({ label: p.when, value: p.title === '선발 · 불펜 맞춤' ? '선발 · 구원 맞춤' : p.title })),
    };
  }
  if (step === 'day' && ctx.firstWeek?.length === 7) {
    const week = ctx.firstWeek;
    const rows = [...new Set(week)].map((value) => ({
      label: week.flatMap((name, i) => name === value ? [WEEKDAY[(i + 1) % 7]] : []).join('·'),
      value,
    }));
    return { kind: 'week', rows, strip: week.map((name) => rows.findIndex((r) => r.value === name)) };
  }
  const g = ctx.gear;
  if (step === 'gear' && g.first.length) {
    return {
      kind: 'gear',
      rows: g.first.map(({ name }) => ({
        label: name === '플라이오볼' ? '분홍 · 녹색 플라이오볼' : name,
        value: '',
      })),
    };
  }
  if (step === 'confirm:equipment') {
    const mound = answers.some((a) => a.value === 'drop-step');
    const rows = [...g.people, ...g.later]
      .filter((x) => x.week > 1 && !(mound && x.name === '마운드'))
      .filter((x) => x.name !== '숄더 튜브' || valueOf(answers, 'role') === 'starter')
      .sort((a, b) => a.week - b.week)
      .map((x) => ({ label: x.week + '주 차', value: x.name }));
    if (rows.length) return { kind: 'later', rows };
  }
}

function promptsOf(step: StepId, answers: SurveyAnswer[], ctx: SurveyCtx): string[] {
  const g = ctx.gear;
  const drill = answers.at(-1);
  const place = drill?.value === 'drop-step' ? ['드롭 스텝은 첫 주부터 마운드가 필요합니다.']
    : drill?.value === 'janitor' ? ['재니터는 투수판에서 진행합니다.'] : [];
  switch (step) {
    case 'hello':
      return [
        '안녕하세요! 비시즌 구속 훈련은 꾸준히 공을 던져 온 성인 투수가 코치와 함께 진행합니다.',
        '먼저 16주 일정을 살펴볼까요?',
      ];
    case 'plan':
      return ['처음 4주는 투구에 적응합니다. 이후에는 구속 훈련과 회복을 번갈아 진행합니다.'];
    case 'day':
      return ctx.firstWeek
        ? ['회복 투구일에는 가볍게 던지고, 완전 휴식일에는 던지지 않습니다.',
           '하이브리드 B는 개인 드릴과 롱토스(멀리 던지기)를 중간 강도로 진행합니다.']
        : ['첫 주 일정은 역할을 고른 뒤 확인할 수 있습니다.'];
    case 'gear':
      return [
        '첫날에는 캐치볼 파트너와 공을 던질 벽이나 그물이 필요합니다.',
        ...(g.hybrid.length ? [`하이브리드 B에는 ${list(g.hybrid)}도 준비합니다.`] : []),
      ];
    case 'role':
      return [`${Math.ceil(VELO_ROLE_CHECK_DAY / 7)}주 차부터 역할별로 일정이 달라집니다. 어떤 역할로 준비할까요?`];
    case 'start':
      return ['어느 월요일에 시작할까요?'];
    case 'drill1':
      return ['코치와 정한 개인 드릴 두 가지를 넣겠습니다. 첫 번째는 무엇인가요?'];
    case 'drill2':
      return [...place, '두 번째 드릴은 무엇인가요?'];
    case 'rollIn':
      return [...place, '롤인에서 공을 던지는 순서는 코치와 어떻게 정했나요?'];
    case 'hybridB':
      return [
        ...place,
        '‘미정’으로 등록해도 됩니다. 단, 하이브리드 B와 B + 마운드 제구는 코치가 강도를 정해야 던질 수 있습니다.',
        '코치와 정한 하이브리드 B의 체감 강도는 얼마인가요?',
      ];
    case 'review':
      return ['선택한 내용으로 첫 주 일정을 준비했습니다.'];
    case 'confirm:ready':
      return ['훈련 중 통증이 생기면 바로 멈춥니다.', CONFIRM_QUESTION.ready];
    case 'confirm:equipment':
      return [...(g.optional.length ? [`${withJosa(list(g.optional), '은/는')} 선택 사항입니다.`] : []), CONFIRM_QUESTION.equipment];
  }
  const i = ctx.confirms.findIndex((k) => confirmStep(k.key) === step);
  if (i < 0) return [];
  const check = ctx.confirms[i];
  return [CONFIRM_QUESTION[check.key] ?? '이 내용을 확인하셨나요?'];
}

// 질문은 코치가 하고, 서버가 정한 확인 문구는 사용자가 직접 고르는 답에만 쓴다.
const CONFIRM_QUESTION: Record<string, string> = {
  coach: '함께 훈련할 코치가 있나요?',
  equipment: '훈련에 필요한 장비는 모두 준비됐나요?',
  ready: '꾸준히 던져도 되는 상태인지 코치와 확인하셨나요?',
  rehab: '복귀 훈련 중에는 전문가의 계획이 우선입니다. 확인하셨나요?',
  drills: '개인 드릴 두 가지를 코치와 확정하셨나요?',
};

const NOT_READY: Record<string, string> = {
  coach: '코치와 일정을 정하기 전에는 시작하지 않습니다.',
  equipment: '준비물을 갖추기 전에는 시작하지 않습니다.',
  ready: '코치와 투구 가능 여부를 먼저 확인합니다.',
  rehab: '복귀 훈련 중에는 전문가가 정한 계획을 먼저 따릅니다.',
  drills: '코치가 개인 드릴 두 개를 확정하기 전에는 시작하지 않습니다.',
};
const notReadyText = (step: StepId) => NOT_READY[step.slice('confirm:'.length)] ?? '준비되기 전에는 시작하지 않습니다.';

/* ------------------------------- 보기 ------------------------------- */

export type SurveyView = {
  current: StepId;
  choices: SurveyChoice[];
  transcript: SurveyMessage[];
  hold: StepId | null;
  manual: boolean;
  answers: SurveyAnswer[];
  canBack: boolean;
};

export function surveyView(state: SurveyState, ctx: SurveyCtx): SurveyView {
  const s = clean(state, ctx);
  const steps = stepsOf(s.answers, ctx);
  const current = steps[s.answers.length];
  const transcript: SurveyMessage[] = [];
  const ask = (step: StepId, previous: SurveyAnswer[]) => {
    const prompts = promptsOf(step, previous, ctx);
    const guide = guideFor(step, previous, ctx);
    prompts.forEach((text, k) => transcript.push({
      id: `${step}:c${k}`, from: 'coach', text,
      ...(guide && k === (guide.kind === 'later' ? prompts.length - 1 : 0) ? { guide } : {}),
    }));
  };
  s.answers.forEach((a, i) => {
    ask(a.step, s.answers.slice(0, i));
    transcript.push({ id: `${a.step}:me`, from: 'me', text: a.label.replace(/^[①②] /, '') });
  });
  ask(current, s.answers);
  if (s.hold) {
    transcript.push({ id: `${current}:hold`, from: 'me', text: NOT_READY_LABEL });
    transcript.push({ id: `${current}:guide`, from: 'coach', text: notReadyText(current) });
  }
  return { current, choices: s.hold ? [] : choicesFor(current, s.answers, ctx), transcript, hold: s.hold, manual: s.manual, answers: s.answers, canBack: !!s.hold || s.answers.length > 0 };
}

/** 모두 답했을 때만 서버 입력(시작 · 미리보기)과 같은 값 */
export function surveyDraft(state: SurveyState, ctx: SurveyCtx): SurveyDraft | null {
  const s = clean(state, ctx);
  if (stepsOf(s.answers, ctx)[s.answers.length] !== 'review') return null;
  const v = (k: string) => valueOf(s.answers, k);
  const drills = [v('drill1'), v('drill2')] as [VeloDrill, VeloDrill];
  return {
    role: v('role') as VeloRole,
    startOn: v('start') as string,
    drills,
    rollIn: drills.includes('roll-in') ? (v('rollIn') as VeloRollIn) : null,
    hybridB: v('hybridB') as VeloHybridB | null,
  };
}

/** 답한 확인 — 관문(코치 · 장비)은 confirmations, 나머지는 confirms */
export function surveyConfirmations(state: SurveyState, ctx: SurveyCtx): { confirmations: string[]; confirms: string[] } {
  const s = clean(state, ctx);
  const yes = (k: { key: string }) => valueOf(s.answers, confirmStep(k.key)) === YES;
  return { confirmations: ctx.confirms.filter((k) => k.gate && yes(k)).map((k) => k.key), confirms: ctx.confirms.filter((k) => !k.gate && yes(k)).map((k) => k.key) };
}
