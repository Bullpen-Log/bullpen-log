/**
 * 투구 레슨의 드릴 고르기(PITCH-FOUR-02-R1 4절) — 직접 고르기 · 대화가 같이 쓰는 하나뿐인 규칙. 순수 파일.
 *
 * 후보(lesson-issues.ts, 검수한 차례) → 앱이 받은 목록에 있고 재생되는 것 → 안전(오늘 통증 · 팔을 다 쓴 날) → 조건(공 · 장비 · 던지기 · 공간) → 수준 →
 * 같은 묶음(family)은 하나 → 셋까지. 모자라면 다른 드릴로 채우지 않는다.
 *
 * '공 없이'와 '장비 없이'는 다르다: 공 없이는 공(야구공 · 플라이오볼 · 메디신볼 · 워터볼)이 있어야 하는 드릴만, 장비 없이는 막대 · 밴드 · 박스까지 뺀다.
 * 필요한 공간 · 짚을 곳은 어느 쪽에도 넣지 않고 결과에 따로 보인다(place). 좁은 곳(tight)만 나아갈 · 던질 공간이 필요한 드릴을 뺀다.
 */
import { SELECTOR_DRILLS } from '@/lib/mechanics/drill-selector-data';
import { kitGroupOf, kitNames, type SelectorDrill } from '@/lib/mechanics/drill-selector';
import { isHeldDrill } from '@/lib/mechanics/hold';
import { LESSON_ELEMENT_DRILLS, isLessonElement, lessonIssue, type LessonElementKey, type LessonIssueId } from '@/lib/mechanics/lesson-issues';

export type LessonTarget = { kind: 'issue'; id: LessonIssueId } | { kind: 'element'; key: LessonElementKey };
/** 0 기초 · 1 연결 · 2 통합 */
export type LessonLevel = 0 | 1 | 2;
export type LessonConditions = {
  /** 공 없이 */
  noBall: boolean;
  /** 있는 도구만(열쇠) — null 은 따지지 않음, [] 는 장비 없이 */
  tools: readonly string[] | null;
  /** 던지기 없이 */
  noThrow: boolean;
  /** 좁은 곳에서 */
  tight: boolean;
  /** 원하는 난이도 — null 은 프로그램 수준(cap)까지 */
  level: LessonLevel | null;
};
export type ConditionKey = keyof LessonConditions;
export const EMPTY_CONDITIONS: LessonConditions = { noBall: false, tools: null, noThrow: false, tight: false, level: null };

/** 앱이 받은 공개 드릴 목록의 한 줄 — stage 는 지금 단계(분류 표보다 먼저, 없으면 분류 표의 것) */
export type LessonLibraryRow = { id: string; playable: boolean; stage?: string | null };
/** 오늘 몸 상태(lib/mechanics/fold.ts because 와 같은 값) */
export type LessonHold = 'pain' | 'painUnknown' | 'armSpent';

export type LessonPick = {
  id: string;
  title: string;
  /** 이 드릴의 1순위 훈련 목적 */
  goal: string;
  stage: string;
  level: LessonLevel;
  release: boolean;
  /** 쓰는 장비 이름 — 비어 있으면 맨몸 */
  kit: string[];
  /** 필요한 공간 · 짚을 곳 */
  place: string[];
};
export type LessonResult = {
  status: 'ok' | 'empty' | 'held';
  issue: LessonIssueId | null;
  element: LessonElementKey | null;
  picks: LessonPick[];
  /** 비었을 때 — 조건 때문인가(conditions, relax 를 풀면 나온다) · 볼 수 있는 드릴이 없나(unavailable) */
  empty?: { why: 'conditions' | 'unavailable'; relax: ConditionKey[] };
  hold: LessonHold | null;
};

export const MAX_PICKS = 3;
const RECORDS = new Map<string, SelectorDrill>(SELECTOR_DRILLS.map((d) => [d.id, d]));
const BALLS = new Set(['b', 'p', 'p2', 's', 'l', 'o', 'q']);
/** 나아가거나 던질 공간 */
const ROOM = new Set(['n', 'w', 'rear', 't', 'walk', 'y']);
/** 두 번째 짝은 같은 도구로 본다 */
const SAME: Record<string, string> = { p2: 'p', d2: 'd' };
const isTool = (k: string) => kitGroupOf(k) === '도구' || k === 'pad';
/** 대화 · 화면이 고를 수 있는 도구 열쇠(지금 보이는 드릴이 쓰는 것) */
export const LESSON_TOOL_KEYS: readonly string[] = [
  ...new Set(SELECTOR_DRILLS.filter((d) => d.drill && !d.powerOnly && !d.deferred && !d.provisional && !isHeldDrill(d.id)).flatMap((d) => [...d.need, ...d.alt.flat()]).filter(isTool)),
];

const STAGES = ['기초', '연결', '통합'];
/** 고를 수 있는 드릴인가 — 분류 표에서 막힌 것(보류 · 촬영 대기 · 파워 전용 · 크기 확정 전)과 목록에 없거나 재생되지 않는 것은 아니다 */
function openDrill(id: string, rows: ReadonlyMap<string, LessonLibraryRow>): SelectorDrill | null {
  const d = RECORDS.get(id);
  if (!d || !d.drill || d.powerOnly || d.deferred || d.provisional || isHeldDrill(d.id)) return null;
  const row = rows.get(id);
  if (!row?.playable) return null;
  const at = row.stage ? STAGES.indexOf(row.stage) : -1;
  return at < 0 ? d : { ...d, stage: STAGES[at], level: at };
}
const rowsOf = (library: readonly LessonLibraryRow[]) => new Map(library.map((x) => [x.id, x]));
/** 이 드릴을 레슨에서 열 수 있나 — 대화가 말한 드릴 번호를 확인할 때 */
export const lessonDrill = (id: string, library: readonly LessonLibraryRow[]): SelectorDrill | null => openDrill(id, rowsOf(library));
const kitsOf = (d: SelectorDrill): string[][] => {
  const alt = d.alt.filter((a) => a.length > 0);
  return alt.length ? alt.map((a) => [...d.need, ...a]) : [[...d.need]];
};
/** 드릴에 꼭 필요한 것 — 여러 묶음 중 도구가 가장 적은 것. tools 가 비면 맨몸, place 는 공간 · 짚을 곳 */
export function drillNeeds(d: SelectorDrill): { tools: string[]; place: string[] } {
  const kit = kitsOf(d).reduce((a, b) => (b.filter(isTool).length < a.filter(isTool).length ? b : a));
  return { tools: kitNames(kit.filter(isTool)), place: kitNames(kit.filter((k) => !isTool(k))) };
}
/** 조건에 맞는 준비물 묶음 하나 — 없으면 null */
function kitFor(d: SelectorDrill, c: LessonConditions): string[] | null {
  const have = c.tools;
  return (
    kitsOf(d).find((kit) =>
      kit.every((k) => {
        if (c.noBall && BALLS.has(k)) return false;
        if (have && isTool(k) && !have.includes(SAME[k] ?? k)) return false;
        return !(c.tight && ROOM.has(k));
      })
    ) ?? null
  );
}
const armLoaded = (d: SelectorDrill) => d.release || /스로잉|메디신볼/.test(d.kind);
const candidatesOf = (t: LessonTarget): readonly string[] => (t.kind === 'issue' ? (lessonIssue(t.id)?.drills ?? []) : isLessonElement(t.key) ? LESSON_ELEMENT_DRILLS[t.key] : []);

/** 지금 상태에서 해도 되는 드릴인가 — 쓸 준비물 묶음, 안 되면 null. 추천 · 드릴 질문이 같이 쓴다 */
function kitIfAllowed(d: SelectorDrill, c: LessonConditions, hold: LessonHold | null, cap: LessonLevel | null): string[] | null {
  if (hold === 'pain' || hold === 'painUnknown') return null;
  if (hold === 'armSpent' && armLoaded(d)) return null;
  if ((c.noThrow || c.tight) && d.release) return null;
  const top = c.level ?? cap;
  if (top != null && d.level > top) return null;
  return kitFor(d, c);
}
/** 이 드릴을 지금 상태(조건 · 몸 상태 · 수준)에서 보여도 되나 — 화면이 보낸 목록이 아니라 여기서 다시 셈한다 */
export function eligibleDrill(id: string, c: LessonConditions, library: readonly LessonLibraryRow[], opt: { hold?: LessonHold | null; cap?: LessonLevel | null } = {}): SelectorDrill | null {
  const d = lessonDrill(id, library);
  return d && kitIfAllowed(d, c, opt.hold ?? null, opt.cap ?? null) ? d : null;
}

function rank(list: readonly SelectorDrill[], c: LessonConditions, hold: LessonHold | null, cap: LessonLevel | null): { d: SelectorDrill; kit: string[] }[] {
  const fit = list.flatMap((d, at) => {
    const kit = kitIfAllowed(d, c, hold, cap);
    return kit ? [{ d, kit, at }] : [];
  });
  /* 난이도를 따로 고르면 그 난이도에 가까운 것부터, 아니면 검수한 차례 그대로 */
  if (c.level != null) fit.sort((a, b) => Math.abs(a.d.level - c.level!) - Math.abs(b.d.level - c.level!) || a.at - b.at);
  const families = new Set<string>();
  return fit.filter(({ d }) => !families.has(d.family) && families.add(d.family)).slice(0, MAX_PICKS);
}

const OFF: { [K in ConditionKey]: LessonConditions[K] } = EMPTY_CONDITIONS;
export const activeConditions = (c: LessonConditions): ConditionKey[] => (Object.keys(OFF) as ConditionKey[]).filter((k) => c[k] !== OFF[k]);

/**
 * 고민 · 동작 하나의 추천 — cap 은 사용자의 프로그램 수준에서 온 위 끝(모르면 null). 통증 · 통증 확인 전이면 추천하지 않는다(held).
 */
export function matchLesson(
  target: LessonTarget,
  conditions: LessonConditions,
  library: readonly LessonLibraryRow[],
  opt: { hold?: LessonHold | null; cap?: LessonLevel | null } = {}
): LessonResult {
  const hold = opt.hold ?? null;
  const cap = opt.cap ?? null;
  const issue = target.kind === 'issue' ? lessonIssue(target.id) : null;
  const element = target.kind === 'issue' ? (issue?.element ?? null) : isLessonElement(target.key) ? target.key : null;
  const base = { issue: issue?.id ?? null, element, hold };
  if (hold === 'pain' || hold === 'painUnknown') return { ...base, status: 'held', picks: [] };

  const rows = rowsOf(library);
  const open = candidatesOf(target).flatMap((id) => openDrill(id, rows) ?? []);
  const got = rank(open, conditions, hold, cap);
  if (got.length > 0)
    return {
      ...base,
      status: 'ok',
      picks: got.map(({ d, kit }) => ({
        id: d.id,
        title: d.title,
        goal: d.goals[0],
        stage: d.stage,
        level: d.level as LessonLevel,
        release: d.release,
        kit: kitNames(kit.filter(isTool)),
        place: kitNames(kit.filter((k) => !isTool(k))),
      })),
    };
  const relax = activeConditions(conditions).filter((k) => rank(open, { ...conditions, [k]: OFF[k] }, hold, cap).length > 0);
  const free = rank(open, EMPTY_CONDITIONS, hold, cap).length > 0;
  return { ...base, status: 'empty', picks: [], empty: { why: free ? 'conditions' : 'unavailable', relax: free ? relax : [] } };
}
