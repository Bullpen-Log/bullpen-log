/**
 * 투구 레슨 대화 한 마디 — AI 의 읽기(LessonReading)를 레슨 상태와 답으로 바꾸는 규칙(PITCH-FOUR-02-R1 6절). 순수 파일(서버 · 앱 · 시험).
 *
 * AI 는 말을 '등록된 고민 · 동작 · 조건 · 드릴 번호'로 읽기만 한다. 무엇을 추천할지는 직접 고르기와 같은 규칙(lesson-match.ts matchLesson)이 정하고,
 * 모르는 번호 · 볼 수 없는 드릴 · 주소는 버린다. 추천 · 되묻기 글은 앱이 쓰고(고른 결과와 글이 어긋나지 않게), 드릴 수행 글만 AI 의 것을
 * 검사해서(guardLessonReply) 쓴다. 관련 없는 말 · 통증은 정해진 글 — 상태를 바꾸지 않는다.
 */
import { SELECTOR_DRILLS } from '@/lib/mechanics/drill-selector-data';
import { kitLabel } from '@/lib/mechanics/drill-selector';
import { isLessonElement, LESSON_ISSUES, lessonIssue, type LessonElementKey, type LessonIssueId } from '@/lib/mechanics/lesson-issues';
import {
  EMPTY_CONDITIONS,
  LESSON_TOOL_KEYS,
  eligibleDrill,
  matchLesson,
  type ConditionKey,
  type LessonConditions,
  type LessonHold,
  type LessonLevel,
  type LessonLibraryRow,
  type LessonResult,
  type LessonTarget,
} from '@/lib/mechanics/lesson-match';

export type LessonState = { target: LessonTarget | null; conditions: LessonConditions };
export type LessonLine = { role: 'user' | 'coach'; text: string };
export type LessonAsk = { requestId: string; text: string; state: LessonState; history: LessonLine[] };

/** AI 가 돌려주는 읽기 — 'keep' 은 말하지 않은 것 */
export type LessonReading = {
  intent: 'match' | 'drill' | 'clarify' | 'out_of_scope' | 'pain';
  issue: LessonIssueId | null;
  element: LessonElementKey | null;
  ball: 'keep' | 'without' | 'any';
  gear: 'keep' | 'none' | 'only' | 'any';
  /** gear 가 only 일 때 있는 도구 열쇠 */
  tools: string[];
  throwing: 'keep' | 'without' | 'any';
  space: 'keep' | 'tight' | 'any';
  level: 'keep' | 'easier' | 'harder' | 'basic' | 'middle' | 'advanced' | 'any';
  drill: string | null;
  options: string[];
  reply: string;
};
export const EMPTY_READING: LessonReading = {
  intent: 'match',
  issue: null,
  element: null,
  ball: 'keep',
  gear: 'keep',
  tools: [],
  throwing: 'keep',
  space: 'keep',
  level: 'keep',
  drill: null,
  options: [],
  reply: '',
};
export const READING_CHOICES = {
  intent: ['match', 'drill', 'clarify', 'out_of_scope', 'pain'],
  ball: ['keep', 'without', 'any'],
  gear: ['keep', 'none', 'only', 'any'],
  throwing: ['keep', 'without', 'any'],
  space: ['keep', 'tight', 'any'],
  level: ['keep', 'easier', 'harder', 'basic', 'middle', 'advanced', 'any'],
} as const;

export type LessonContext = {
  library: readonly LessonLibraryRow[];
  hold: LessonHold | null;
  cap: LessonLevel | null;
};
export type LessonAnswer =
  | { kind: 'match'; state: LessonState; result: LessonResult; reply: string }
  | { kind: 'drill'; state: LessonState; drill: string; /** 비어 있으면 서버가 드릴 방법으로 채운다 */ reply: string }
  | { kind: 'clarify'; state: LessonState; options: LessonIssueId[]; reply: string }
  | { kind: 'scope' | 'pain'; state: LessonState; reply: string };

export const LESSON_TEXT_MAX = 300;
export const LESSON_HISTORY_MAX = 6;
export const LESSON_SCOPE_TEXT = '레슨에서는 투구 동작과 드릴을 도와드려요.';
export const LESSON_PAIN_TEXT = '아플 때는 드릴을 추천하지 않아요. 던지기를 멈추고, 계속 아프면 병원에서 확인해 주세요.';
/** 오늘 몸 상태로 멈추거나 줄인 까닭 */
export const LESSON_HOLD_TEXT: Record<LessonHold, string> = {
  pain: '오늘 체크인에 통증이 있어 드릴 추천을 쉬어요.',
  painUnknown: '최근 통증이 있었어요. 오늘 체크인을 남기면 다시 추천해요.',
  armSpent: '오늘 팔을 많이 써서 던지지 않는 드릴만 골랐어요.',
};

/* ----------------------------- 조건 이름 ----------------------------- */

const LEVEL_TEXT = ['기초', '연결', '통합'] as const;
/** 켠 조건의 이름(칩 · 답) — '장비 없이' · '밴드만' · '공 없이' … */
export function conditionLabel(key: ConditionKey, c: LessonConditions): string {
  if (key === 'noBall') return '공 없이';
  if (key === 'noThrow') return '던지기 없이';
  if (key === 'tight') return '좁은 곳에서';
  if (key === 'level') return c.level == null ? '난이도' : `${LEVEL_TEXT[c.level]} 단계로`;
  return c.tools && c.tools.length > 0 ? `${c.tools.map(kitLabel).join(' · ')}만으로` : '장비 없이';
}
const ORDER: ConditionKey[] = ['noBall', 'tools', 'noThrow', 'tight', 'level'];
export const conditionLabels = (c: LessonConditions): string[] => ORDER.filter((k) => c[k] !== EMPTY_CONDITIONS[k]).map((k) => conditionLabel(k, c));

/** 추천 답 한 줄 — 고른 결과에서만 쓴다 */
export function matchReply(r: LessonResult, c: LessonConditions): string {
  if (r.status === 'held') return LESSON_HOLD_TEXT[r.hold === 'painUnknown' ? 'painUnknown' : 'pain'];
  const how = conditionLabels(c).join(', ');
  if (r.status === 'empty') {
    if (r.empty?.why === 'unavailable') return '지금 볼 수 있는 드릴이 없어요.';
    const off = r.empty?.relax[0];
    return `${how} 할 수 있는 드릴이 없어요.${off ? ` '${conditionLabel(off, c)}' 조건을 끄면 볼 수 있어요.` : ''}`;
  }
  if (r.hold === 'armSpent') return LESSON_HOLD_TEXT.armSpent;
  return how ? `${how} 할 수 있는 드릴로 골랐어요.` : (lessonIssue(r.issue)?.reason ?? '이 동작을 연습하는 드릴이에요.');
}

/* ----------------------------- 읽기 → 답 ----------------------------- */

/** 지금 상태의 추천 — 화면이 보낸 목록을 믿지 않고 같은 규칙으로 다시 고른다('첫 번째' · 더 쉽게의 기준) */
export const shownPicks = (state: LessonState, ctx: LessonContext) => (state.target ? matchLesson(state.target, state.conditions, ctx.library, ctx).picks : []);

const clampLevel = (n: number) => Math.max(0, Math.min(2, n)) as LessonLevel;
function nextConditions(state: LessonState, r: LessonReading, ctx: LessonContext): LessonConditions {
  const now = state.conditions;
  const next = { ...now };
  if (r.ball !== 'keep') next.noBall = r.ball === 'without';
  if (r.throwing !== 'keep') next.noThrow = r.throwing === 'without';
  if (r.space !== 'keep') next.tight = r.space === 'tight';
  if (r.gear === 'any') next.tools = null;
  if (r.gear === 'none') next.tools = [];
  if (r.gear === 'only') {
    const tools = [...new Set(r.tools)].filter((k) => LESSON_TOOL_KEYS.includes(k));
    if (tools.length) next.tools = tools;
  }
  if (r.level === 'any') next.level = null;
  if (r.level === 'basic') next.level = 0;
  if (r.level === 'middle') next.level = 1;
  if (r.level === 'advanced') next.level = 2;
  if (r.level === 'easier' || r.level === 'harder') {
    const seen = shownPicks(state, ctx).map((p) => p.level);
    const at = now.level ?? (seen.length ? Math.max(...seen) : 1);
    next.level = clampLevel(at + (r.level === 'easier' ? -1 : 1));
  }
  return next;
}
const matchAnswer = (state: LessonState & { target: LessonTarget }, ctx: LessonContext): LessonAnswer => {
  const result = matchLesson(state.target, state.conditions, ctx.library, ctx);
  return { kind: 'match', state, result, reply: matchReply(result, state.conditions) };
};
/** 되묻기 — 글은 늘 앱의 것(AI 글은 레슨 밖으로 샐 수 있다). 가까운 고민만 AI 가 고른다 */
const askIssue = (state: LessonState, options: readonly string[]): LessonAnswer => {
  const known = [...new Set(options)].flatMap((id) => lessonIssue(id)?.id ?? []).slice(0, 3);
  return {
    kind: 'clarify',
    state,
    options: known.length >= 2 ? known : LESSON_ISSUES.filter((x) => x.common).slice(0, 3).map((x) => x.id),
    reply: '어떤 고민에 가까운가요?',
  };
};

export function answerOf(state: LessonState, r: LessonReading, ctx: LessonContext): LessonAnswer {
  if (r.intent === 'out_of_scope') return { kind: 'scope', state, reply: LESSON_SCOPE_TEXT };
  if (r.intent === 'pain') return { kind: 'pain', state, reply: LESSON_PAIN_TEXT };
  const target: LessonTarget | null = r.issue ? { kind: 'issue', id: r.issue } : r.element ? { kind: 'element', key: r.element } : state.target;
  const next: LessonState = { target, conditions: nextConditions(state, r, ctx) };
  /* 드릴 질문도 추천과 같은 자격 — 이번 말의 조건까지 적용한 뒤, 지금 못 하는 드릴이면 할 수 있는 추천으로 답한다 */
  const drill = r.intent === 'drill' && r.drill ? eligibleDrill(r.drill, next.conditions, ctx.library, ctx) : null;
  if (drill) return { kind: 'drill', state: next, drill: drill.id, reply: guardLessonReply(r.reply, [drill.title]) ?? '' };
  /* 고민만 아직 못 정했다 — 같은 말에 있던 조건('공 없이')은 남겨 고민을 고르면 바로 쓴다 */
  if (r.intent === 'clarify') return askIssue({ ...next, target: state.target }, r.options);
  return target ? matchAnswer({ ...next, target }, ctx) : askIssue(next, r.options);
}

/* ----------------------------- AI 글 검사 ----------------------------- */

const REPLY_MAX = 240;
const DRILL_NAMES = [...new Set(SELECTOR_DRILLS.flatMap((d) => [d.title, d.family]))].filter((t) => t.length >= 4).sort((a, b) => b.length - a.length);
const BANNED = [
  /https?:|www\.|\.com\b/i,
  /드라이브\s*라인|트레드|driveline|tread/i,
  /통증|아프|부상|재활|수술|치료|염증|인대|진단|처방/,
  /(?:저장|기록|추가|적용|등록|변경|예약|수정|삭제)(?:했|됐|되었|해\s*(?:뒀|놨|두었|드렸))/,
];
/** 투구 동작 · 드릴 이야기인가 — 하나도 없으면 레슨 밖의 글 */
const LESSON_WORDS = /골반|엉덩|몸통|상체|하체|어깨|가슴|팔|손|발|다리|무릎|허벅|뒤꿈치|시선|머리|중심|체중|자세|동작|스탠스|보폭|착지|던지|던져|릴리스|투구|마운드|회전|돌려|돌리|밀어|버티|드릴|공을|밴드|막대|박스/;
/** AI 가 쓴 글을 그대로 보여도 되나 — 다듬은 글 또는 null(앱이 정한 글로). allowed 는 이 답이 말해도 되는 드릴 이름 */
export function guardLessonReply(raw: string, allowed: readonly string[]): string | null {
  const text = raw
    .normalize('NFC')
    .replace(/[*_`#>]+/g, '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text || text.length > REPLY_MAX || !/[가-힣]/.test(text)) return null;
  if (BANNED.some((re) => re.test(text)) || !LESSON_WORDS.test(text)) return null;
  if (/\bd\d{1,3}\b/i.test(text) || LESSON_ISSUES.some((x) => text.includes(x.id))) return null;
  const rest = [...allowed].sort((a, b) => b.length - a.length).reduce((t, name) => t.split(name).join(' '), text);
  return DRILL_NAMES.some((name) => rest.includes(name)) ? null : text;
}

/* ----------------------------- 들어오는 값 ----------------------------- */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readTarget(raw: unknown): LessonTarget | null {
  if (!isRecord(raw)) return null;
  if (raw.kind === 'issue' && typeof raw.id === 'string') {
    const id = lessonIssue(raw.id)?.id;
    return id ? { kind: 'issue', id } : null;
  }
  return raw.kind === 'element' && isLessonElement(raw.key) ? { kind: 'element', key: raw.key } : null;
}
export function readConditions(raw: unknown): LessonConditions {
  if (!isRecord(raw)) return EMPTY_CONDITIONS;
  const level = raw.level;
  return {
    noBall: raw.noBall === true,
    tools: Array.isArray(raw.tools) ? [...new Set(raw.tools)].filter((k): k is string => typeof k === 'string' && LESSON_TOOL_KEYS.includes(k)) : null,
    noThrow: raw.noThrow === true,
    tight: raw.tight === true,
    level: level === 0 || level === 1 || level === 2 ? level : null,
  };
}
/** 앱이 보낸 요청 — 틀린 모양이면 null. 대화는 이 레슨의 최근 말만(역할 · 글만, 길이를 자른다) */
export function readLessonAsk(raw: unknown): LessonAsk | null {
  if (!isRecord(raw) || typeof raw.requestId !== 'string' || !UUID.test(raw.requestId) || typeof raw.text !== 'string') return null;
  const text = raw.text.normalize('NFC').trim();
  if (!text || text.length > LESSON_TEXT_MAX) return null;
  const state = isRecord(raw.state) ? raw.state : {};
  return {
    requestId: raw.requestId,
    text,
    state: { target: readTarget(state.target), conditions: readConditions(state.conditions) },
    history: (Array.isArray(raw.history) ? raw.history : [])
      .flatMap((x: unknown): LessonLine[] =>
        isRecord(x) && (x.role === 'user' || x.role === 'coach') && typeof x.text === 'string' && x.text.trim() ? [{ role: x.role, text: x.text.trim().slice(0, LESSON_TEXT_MAX) }] : []
      )
      .slice(-LESSON_HISTORY_MAX),
  };
}

const choice = <K extends keyof typeof READING_CHOICES>(key: K, v: unknown): (typeof READING_CHOICES)[K][number] =>
  (READING_CHOICES[key] as readonly string[]).includes(v as string) ? (v as (typeof READING_CHOICES)[K][number]) : ('keep' as (typeof READING_CHOICES)[K][number]);
/** AI 가 돌려준 글(JSON) → 읽기. 모르는 값은 '그대로'로, intent 를 모르면 null */
export function readLessonReading(text: string): LessonReading | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw) || !(READING_CHOICES.intent as readonly unknown[]).includes(raw.intent)) return null;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  return {
    intent: raw.intent as LessonReading['intent'],
    issue: typeof raw.issue === 'string' ? (lessonIssue(raw.issue)?.id ?? null) : null,
    element: isLessonElement(raw.element) ? raw.element : null,
    ball: choice('ball', raw.ball),
    gear: choice('gear', raw.gear),
    tools: strings(raw.tools),
    throwing: choice('throwing', raw.throwing),
    space: choice('space', raw.space),
    level: choice('level', raw.level),
    drill: typeof raw.drill === 'string' && raw.drill !== 'none' && raw.drill ? raw.drill : null,
    options: strings(raw.options),
    reply: typeof raw.reply === 'string' ? raw.reply : '',
  };
}
