/**
 * 투구 드릴 목적 · 장비 고르기(04 메커니즘 후보 6ce496fc59, 2026-12-18 사용자 승인) — 화면 없이 셈만.
 * 시험: node --import ./scripts/native-test-register.mjs scripts/native-mechanics-selector-selftest.mts
 * (검수 입력 .next/mech-qa 가 있으면 158 ID 연결 · 원래 선택기와 같은 답인지까지 대조).
 *
 * - 데이터는 안정 ID(드릴 · 파워 운동)로 묶은 생성 파일(drill-selector-data.ts). 실제 공개 여부 · 재생 가능 여부는 앱이 받은 목록으로 판단한다
 *   (availabilityOf). 보류(hold.ts) · 숨김 · 촬영 대기 · 재생 불가 · 공 크기 확정 전은 고르지 않는다. 파워 전용은 파워 칸에서만, 파워는 자기 운동 ID 로.
 * - 고르는 셈은 후보 선택기(selector.js 의 목적 경로)와 같다: 맞는 목적 순위 → 난이도 차 → 필요한 장비 수, 같으면 미리 셈한 한국어 차례.
 *   서로 다른 묶음(family)에서 셋까지. 모자라도 다른 것으로 채우지 않는다.
 * - 수행 · 진도 · 3D 처방 · 세션 배정을 바꾸지 않는다(읽기만). 제목 · 방법 덮어쓰기는 화면에서만 — 원래 ID · 경로 · 재생기는 그대로.
 */
import { isHeldDrill } from '@/lib/mechanics/hold';
import { SELECTOR_DRILLS, SELECTOR_EQUIPMENT } from '@/lib/mechanics/drill-selector-data';

export type SelectorDrill = {
  id: string;
  n: number;
  title: string;
  liveTitle?: string;
  family: string;
  kind: string;
  /** 같은 점수일 때의 차례(한국어 정렬) */
  order: number;
  stage: '기초' | '연결' | '통합' | string;
  /** 0 기초 · 1 연결 · 2 통합 */
  level: number;
  /** 훈련 목적 — 앞이 1순위 */
  goals: string[];
  facets: string[];
  tags: string[];
  /** 팔 각도 변형 — 그 각도를 고를 때만 */
  mode?: string;
  release: boolean;
  /** 꼭 있어야 하는 장비 · 공간 · 사람 */
  need: string[];
  /** 그 밖에 하나만 있으면 되는 묶음들([[]] 은 없음) */
  alt: string[][];
  /** 드릴로 고를 수 있는가(목록 · 촬영 완료) */
  drill: boolean;
  deferred?: boolean;
  powerOnly?: boolean;
  power?: { id: string; title: string; liveTitle?: string };
  provisional?: boolean;
  size?: string;
  steps?: string[];
  side?: string;
};

export type Lane = 'main' | 'learn' | 'prep' | 'throw' | 'power';
export const LANES: readonly { value: Lane; label: string; desc: string }[] = [
  { value: 'main', label: '본훈련', desc: '난이도에 맞는 연결 · 통합 드릴' },
  { value: 'learn', label: '학습', desc: '기초 동작부터 다시' },
  { value: 'prep', label: '워밍업', desc: '던지기 전 준비 동작' },
  { value: 'throw', label: '던지기', desc: '공을 놓는 드릴만' },
  { value: 'power', label: '파워', desc: '메디신볼 파워 운동' },
];
export const LEVEL_NAMES = ['입문', '초급', '중급', '고급'] as const;
export type SelectorLevel = 0 | 1 | 2 | 3;

export type SelectorQuery = {
  goal: string;
  /** 자세한 움직임(선택) — 팔 각도 변형은 이 값으로만 */
  facet: string | null;
  lane: Lane;
  level: SelectorLevel;
  /** 있는 장비 · 공간 · 사람 열쇠 */
  kit: readonly string[];
  /** 꼭 쓰고 싶은 장비(선택) */
  want: string | null;
  /** 빠른 선택에서 두 도구를 함께 지정한 경우 */
  withTool?: string | null;
  noRelease: boolean;
};

/* ----------------------------- 장비 ----------------------------- */

export type KitGroup = '도구' | '공간' | '지지' | '사람';
const GROUP: Record<string, KitGroup> = {
  wall: '지지', post: '지지', fix: '지지', hi: '지지', pad: '지지',
  n: '공간', w: '공간', rear: '공간', tap: '공간', t: '공간', f: '공간', y: '공간', walk: '공간', oh: '공간', floor: '공간', x: '도구', step: '도구',
  cue: '사람', coach: '사람', fit: '사람',
};
export const kitGroupOf = (key: string): KitGroup => GROUP[key] ?? '도구';
export const KIT_GROUPS: readonly KitGroup[] = ['도구', '공간', '지지', '사람'];
export const kitLabel = (key: string) => SELECTOR_EQUIPMENT[key] ?? key;
/** 고를 수 있는 장비 열쇠 — 데이터에 실제 쓰인 것만, 묶음 · 표의 차례대로 */
export const KIT_KEYS: readonly string[] = (() => {
  const used = new Set(SELECTOR_DRILLS.flatMap((d) => [...d.need, ...d.alt.flat()]));
  return Object.keys(SELECTOR_EQUIPMENT).filter((k) => used.has(k));
})();

/** 두 번째 짝(밴드 2개 · 플라이오볼 2개) — 둘 다 모자라면 한 이름으로 */
const PAIRS: readonly [string, string, string][] = [
  ['d', 'd2', '밴드 2개'],
  ['p', 'p2', '플라이오볼 2개'],
];
export function kitNames(keys: readonly string[]): string[] {
  const out: string[] = [];
  const skip = new Set<string>();
  for (const [a, b, both] of PAIRS)
    if (keys.includes(a) && keys.includes(b)) {
      out.push(both);
      skip.add(a).add(b);
    }
  for (const k of keys) if (!skip.has(k)) out.push(kitLabel(k));
  return out;
}

export type Missing = { need: string[]; options: string[][] };
export function missingLabel(m: Missing): string {
  const opts = [...new Set(m.options.map((o) => kitNames(o).join(' + ')))].filter(Boolean);
  return [...kitNames(m.need), ...(opts.length ? [opts.join(' 또는 ')] : [])].join(' · ');
}

/** 메커니즘 '오늘 사용 장비'(드릴 장비 이름) → 열쇠. 메디신볼은 크기를 몰라 넣지 않는다(작은 공 · 큰 공을 서로 대신하지 않는다). 야구공은 기본 */
const PROGRAM_KEYS: Record<string, string> = { 야구공: 'b', 플라이오볼: 'p', 밴드: 'd', 워터백: 'a', 워터볼: 'o', 막대: 'r', 바이퍼: 'v', 불가리안백: 'z' };
export function kitFromProgram(names: readonly string[]): string[] {
  return [...new Set(['b', ...names.flatMap((x) => (PROGRAM_KEYS[x] ? [PROGRAM_KEYS[x]] : []))])];
}
/** 메커니즘 난이도 열쇠 → 고르기 난이도. 모르는 값은 null(기본값을 쓴다) */
export function levelFromKey(key: string | null | undefined): SelectorLevel | null {
  const i = ['intro', 'beginner', 'intermediate', 'advanced'].indexOf(key ?? '');
  return i < 0 ? null : (i as SelectorLevel);
}
/** 처음 값 — 앞서 고른 값 > 메커니즘에서 받은 장비 · 난이도 > 기본(야구공 · 초급 · 본훈련 · 가장 많은 목적) */
export function initialQuery(ctx: { saved?: SelectorQuery | null; programGear?: readonly string[] | null; levelKey?: string | null }): SelectorQuery {
  if (ctx.saved && GOALS.includes(ctx.saved.goal)) return ctx.saved;
  return {
    goal: GOALS[0],
    facet: null,
    lane: 'main',
    level: levelFromKey(ctx.levelKey) ?? 1,
    kit: ctx.programGear ? kitFromProgram(ctx.programGear) : ['b'],
    want: null,
    noRelease: false,
  };
}
export const addKit = (kit: readonly string[], ...keys: string[]) => [...new Set([...kit, ...keys])];
export const removeKit = (kit: readonly string[], key: string) => kit.filter((k) => k !== key);

/* ----------------------------- 빠른 고르기 ----------------------------- */

export type Preset = { key: string; label: string; add: string[]; set?: Partial<Pick<SelectorQuery, 'goal' | 'lane' | 'level' | 'facet'>> };
export const PRESETS: readonly Preset[] = [
  { key: 'waterbag-box', label: '워터백과 박스', add: ['a', 'step'] },
  { key: 'band2', label: '밴드 2개', add: ['d', 'd2'] },
  { key: 'band-waterball', label: '밴드와 워터볼', add: ['d', 'o'] },
  { key: 'small-ball', label: '작은 공', add: ['s'] },
  { key: 'big-ball', label: '큰 공', add: ['l'] },
  { key: 'adv-warmup', label: '상급자 워밍업', add: ['p', 'rear'], set: { goal: '역방향 팔 동작', lane: 'prep', level: 3, facet: null } },
  { key: 'pivot-warmup', label: '피벗 워밍업', add: ['b', 'n'], set: { goal: '로테이션', lane: 'prep', facet: '회전 준비' } },
];
export function applyPreset(q: SelectorQuery, p: Preset): SelectorQuery {
  if (p.set) return { ...q, ...p.set, want: null, withTool: null, noRelease: false, kit: addKit(q.kit, ...p.add) };
  if (presetOn(q, p)) return { ...q, want: null, withTool: null };
  return { ...q, want: p.add[0], withTool: p.add[1] ?? null, kit: addKit(q.kit, ...p.add) };
}
/** 빠른 고르기가 이미 다 들어 있는가(장비 + 정한 값) */
export function presetOn(q: SelectorQuery, p: Preset) {
  if (!p.set) return q.want === p.add[0] && (q.withTool ?? null) === (p.add[1] ?? null) && p.add.every((k) => q.kit.includes(k));
  return !q.want && !q.noRelease && p.add.every((k) => q.kit.includes(k)) && Object.entries(p.set ?? {}).every(([k, v]) => q[k as keyof SelectorQuery] === v);
}

/* ----------------------------- 목적 · 움직임 ----------------------------- */

const pickable = (d: SelectorDrill, lane: Lane) => (lane === 'power' ? Boolean(d.power) && !d.provisional : d.drill && !d.powerOnly && !d.deferred && !d.provisional);

/** 고를 수 있는 목적 — 고를 드릴이 하나라도 있는 것, 많은 차례(탑 포지션은 목적이 아니다) */
export const GOALS: readonly string[] = (() => {
  const count = new Map<string, number>();
  for (const d of SELECTOR_DRILLS) if (pickable(d, 'main') || pickable(d, 'power')) for (const g of d.goals) count.set(g, (count.get(g) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g);
})();

/** 목적 · 칸에 맞는 자세한 움직임 — 많은 차례, 팔 각도 변형 포함 */
export function facetsFor(goal: string, lane: Lane): string[] {
  const count = new Map<string, number>();
  for (const d of SELECTOR_DRILLS) {
    if (!pickable(d, lane) || !d.goals.includes(goal) || !laneFits(d, lane)) continue;
    for (const f of d.facets) count.set(f, (count.get(f) ?? 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([f]) => f);
}

/* ----------------------------- 실제 공개 · 재생 ----------------------------- */

export type BlockReason =
  | '지정 장비 미사용'
  | '보류 또는 숨김'
  | '재생 불가'
  | '파워 미등록'
  | '파워 미공개'
  | '파워 전용'
  | '촬영 대기'
  | '공 크기 확정 전'
  | '공을 놓는 동작'
  | '단계 초과'
  | '본훈련 단계 밖'
  | '장비 부족';

export type Availability = { drill: (id: string) => BlockReason | null; power: (id: string) => BlockReason | null };
/**
 * 앱이 받은 목록으로 — 드릴은 목록에 있고(숨김 아님) 보류가 아니고 '나중에 촬영'이 아니고 재생할 영상이 있어야, 파워 운동은 공개 · 재생 가능해야.
 * 목록에 없는 ID 는 막는다(숨김 · 삭제 · 아직 못 받음).
 */
export function availabilityOf(input: {
  drills: readonly { id: string; playable: boolean; held?: boolean; later?: boolean }[];
  exercises: readonly { id: string; playable: boolean; hidden?: boolean }[];
}): Availability {
  const drills = new Map(input.drills.map((x) => [x.id, x]));
  const exercises = new Map(input.exercises.map((x) => [x.id, x]));
  return {
    drill: (id) => {
      const x = drills.get(id);
      if (!x || x.held || isHeldDrill(id)) return '보류 또는 숨김';
      if (x.later) return '촬영 대기';
      return x.playable ? null : '재생 불가';
    },
    power: (id) => {
      const x = exercises.get(id);
      if (!x || x.hidden) return '파워 미공개';
      return x.playable ? null : '재생 불가';
    },
  };
}

/* ----------------------------- 고르기 ----------------------------- */

function laneFits(d: SelectorDrill, lane: Lane) {
  if (lane === 'prep') return d.tags.includes('준비');
  if (lane === 'throw') return d.release;
  if (lane === 'power') return Boolean(d.power);
  return true;
}
function fits(d: SelectorDrill, q: SelectorQuery) {
  if (!d.goals.includes(q.goal)) return false;
  if (q.facet && !d.facets.includes(q.facet)) return false;
  if (d.mode && q.facet !== d.mode) return false;
  return laneFits(d, q.lane);
}
const wants = (d: SelectorDrill, k: string | null) => !k || d.need.includes(k) || d.alt.some((a) => a.includes(k));

/** 모자란 것 — 필수에서 빠진 것, 대체 묶음을 하나도 못 채우면 묶음마다 빠진 것 */
export function missingOf(d: SelectorDrill, kit: ReadonlySet<string> | readonly string[], want: string | null = null): Missing {
  const has = kit instanceof Set ? (k: string) => kit.has(k) : (k: string) => (kit as readonly string[]).includes(k);
  const options = want && !d.need.includes(want) ? d.alt.filter((a) => a.includes(want)) : d.alt;
  const need = d.need.filter((k) => !has(k));
  const ok = options.some((a) => a.every(has));
  return { need, options: ok ? [] : options.map((a) => a.filter((k) => !has(k))) };
}
const isMissing = (m: Missing) => m.need.length > 0 || m.options.length > 0;

export type SelectorPick = {
  drill: SelectorDrill;
  /** 여는 곳 — 드릴 상세 또는 파워 운동 상세(자기 ID) */
  route: { kind: 'drill' | 'exercise'; id: string };
  title: string;
  role: '준비' | '본훈련' | '파워';
  /** 고른 목적이 이 드릴의 몇 순위인가(0 = 1순위) */
  goalRank: number;
  /** 고른 대체 묶음(있는 장비로 채운 것) */
  option: string[];
};
export type SelectorResult = {
  picks: SelectorPick[];
  /** 장비만 모자란 가까운 드릴(서로 다른 묶음, 셋까지) — 무엇이 더 있으면 되는지 */
  near: { drill: SelectorDrill; missing: Missing }[];
  blocked: Partial<Record<BlockReason, number>>;
};

function blockOf(d: SelectorDrill, q: SelectorQuery, avail: Availability, kit: ReadonlySet<string>): BlockReason | Missing | null {
  if (!wants(d, q.want) || (q.withTool && !wants(d, q.withTool))) return '지정 장비 미사용';
  if (q.lane === 'power') {
    if (!d.power) return '파워 미등록';
    const b = avail.power(d.power.id);
    if (b) return b;
  } else {
    if (d.powerOnly) return '파워 전용';
    if (!d.drill || d.deferred) return '촬영 대기';
    const b = avail.drill(d.id);
    if (b) return b;
  }
  if (d.provisional) return '공 크기 확정 전';
  if (q.noRelease && d.release) return '공을 놓는 동작';
  if (!Number.isInteger(q.level) || q.level < 0 || q.level > 3 || d.level < 0 || d.level > q.level) return '단계 초과';
  if (q.level >= 2 && d.level === 0 && (q.lane === 'main' || q.lane === 'throw')) return '본훈련 단계 밖';
  const m = missingOf(d, kit, q.want);
  return isMissing(m) ? m : null;
}

export function selectDrills(q: SelectorQuery, avail: Availability, data: readonly SelectorDrill[] = SELECTOR_DRILLS): SelectorResult {
  const kit = new Set(q.kit);
  const pool: { d: SelectorDrill; rank: number; penalty: number }[] = [];
  const nearPool: { d: SelectorDrill; missing: Missing; penalty: number; size: number }[] = [];
  const blocked: SelectorResult['blocked'] = {};
  for (const d of data) {
    if (!fits(d, q)) continue;
    let rank = d.goals.indexOf(q.goal);
    if (rank < 0) rank = 4;
    const altMin = d.alt.length ? Math.min(...d.alt.map((a) => a.length)) : 0;
    const penalty = rank * 1000 + Math.abs(Math.min(2, q.level) - d.level) * 100 + d.need.length + altMin;
    const b = blockOf(d, q, avail, kit);
    if (b && typeof b === 'object') {
      blocked['장비 부족'] = (blocked['장비 부족'] ?? 0) + 1;
      const size = b.need.length + (b.options.length ? Math.min(...b.options.map((o) => o.length)) : 0);
      nearPool.push({ d, missing: b, penalty, size });
      continue;
    }
    if (b) {
      blocked[b] = (blocked[b] ?? 0) + 1;
      continue;
    }
    pool.push({ d, rank, penalty });
  }
  pool.sort((a, b) => a.penalty - b.penalty || a.d.order - b.d.order);
  const families = new Set<string>();
  const picks: SelectorPick[] = [];
  for (const p of pool) {
    if (families.has(p.d.family)) continue;
    families.add(p.d.family);
    const power = q.lane === 'power' && p.d.power ? p.d.power : null;
    picks.push({
      drill: p.d,
      route: power ? { kind: 'exercise', id: power.id } : { kind: 'drill', id: p.d.id },
      title: power ? power.title : p.d.title,
      role: power ? '파워' : p.d.tags.includes('준비') ? '준비' : '본훈련',
      goalRank: p.rank,
      option: p.d.alt.find((a) => (!q.want || p.d.need.includes(q.want) || a.includes(q.want)) && a.every((k) => kit.has(k))) ?? [],
    });
    if (picks.length === 3) break;
  }
  nearPool.sort((a, b) => a.size - b.size || a.penalty - b.penalty || a.d.order - b.d.order);
  const near: SelectorResult['near'] = [];
  for (const x of nearPool) {
    if (families.has(x.d.family)) continue;
    families.add(x.d.family);
    near.push({ drill: x.d, missing: x.missing });
    if (near.length === 3) break;
  }
  return { picks, near, blocked };
}

/* ----------------------------- 화면 덮어쓰기 ----------------------------- */

const byId = new Map(SELECTOR_DRILLS.map((d) => [d.id, d]));
const byPower = new Map(SELECTOR_DRILLS.flatMap((d) => (d.power ? [[d.power.id, d] as const] : [])));

export const selectorRecord = (drillId: string) => byId.get(drillId) ?? null;
/** 제목 · 예전 제목(별칭)으로 찾기 */
export function selectorRecordByTitle(title: string): SelectorDrill | null {
  const t = title.trim();
  return SELECTOR_DRILLS.find((d) => d.title === t || d.liveTitle === t || d.power?.title === t || d.power?.liveTitle === t) ?? null;
}
/** 목록 줄에 승인된 새 이름(63)을 — 예전 이름은 찾기용 별칭으로 남긴다. 바뀐 것이 없으면 같은 줄 그대로(ID · 나머지 값 그대로) */
export function withApprovedTitle<T extends { id: string; title: string }>(g: T): T & { aliases?: string[] } {
  const d = byId.get(g.id);
  if (!d?.liveTitle || g.title === d.title) return g;
  return { ...g, title: d.title, aliases: [g.title] };
}
export function withPowerTitle<T extends { id: string; title: string }>(row: T): T & { aliases?: string[] } {
  const power = byPower.get(row.id)?.power;
  if (!power?.liveTitle) return row;
  return { ...row, title: power.title, aliases: [power.liveTitle, row.title] };
}

export const purposesOf = (drillId: string) => byId.get(drillId)?.goals ?? null;

/** 드릴 경로(/library/drill/<id>) 덮어쓰기 — 제목은 바뀐 드릴만(63), 방법은 교정된 10개만. ID · 단계 · 재생기는 그대로 */
export function drillOverlay(drillId: string): { title?: string; steps?: string[]; side?: string; goals: string[]; stage: string } | null {
  const d = byId.get(drillId);
  if (!d) return null;
  return { ...(d.liveTitle ? { title: d.title } : {}), ...(d.steps ? { steps: d.steps, side: d.side } : {}), goals: d.goals, stage: d.stage };
}
/** 파워 운동 경로에도 같은 영상의 교정된 방법과 이름을 적용한다 */
export function exerciseOverlay(exerciseId: string): { title: string; steps?: string[]; side?: string } | null {
  const d = byPower.get(exerciseId);
  if (!d?.power || (!d.power.liveTitle && !d.steps)) return null;
  return { title: d.power.title, ...(d.steps ? { steps: d.steps, side: d.side } : {}) };
}

const METHOD_HEAD = '■ 이렇게 하세요';
/**
 * 수행 방법 칸만 승인된 문장으로 — 다른 칸(소개 · 주의 · 참고 영상)은 그대로. 방법 칸을 못 찾으면 옛 글을 쓰지 않고 승인된 방법만 보인다
 * (교정 전 문장에 안전하지 않은 안내가 있었다).
 */
export function applyMethod(text: string, steps: readonly string[], side?: string): string {
  const body = [...steps.map((x, i) => `${i + 1}. ${x}`), ...(side ? [side] : [])];
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trim() === METHOD_HEAD);
  if (start < 0) return [METHOD_HEAD, ...body].join('\n');
  let end = start + 1;
  while (end < lines.length && !lines[end].trim().startsWith('■')) end++;
  const tail = lines.slice(end);
  /* 다음 칸 앞의 빈 줄은 남긴다 */
  const gap = end > start + 1 && lines[end - 1].trim() === '' && tail.length ? [''] : [];
  return [...lines.slice(0, start + 1), ...body, ...gap, ...tail].join('\n');
}
