/**
 * 코치 대화 묶음(스레드)의 순수 규칙 — 제목 · 기록 꼬리표 · 번호 검사.
 * 설계: docs/superpowers/specs/2026-12-07-coach-conversations-design.md 6-1 · 6-3.
 * 제목은 모델에 보내지 않는다(이름 · 개인 정보가 들어갈 수 있다).
 */

/** 사용자가 지은 제목 최대 글자 수. */
export const THREAD_TITLE_MAX = 40;
/** 첫 메시지로 짓는 자동 제목 글자 수(넘치면 … 를 붙인다). */
export const AUTO_TITLE_LEN = 24;
/** 목록에 보이는 대화 최대 수(최근 30일). */
export const THREAD_LIST_MAX = 200;
/** 대화 하나를 열 때 읽는 메시지 수. */
export const THREAD_LOAD = 40;

/**
 * 목록에 메인 자리를 따로 남긴다(2026-12-09 R2) — 주제 대화가 상한만큼 더 새로 쌓여도 메인은 늘 들어간다.
 * 메인이 있으면 주제 대화는 상한 − 1개까지. 순서는 마지막으로 쓴 때(최근 먼저), 같으면 번호 순(서버 · 앱 시험 대화가 같이 쓴다).
 */
export function withMainSlot<T extends { id: string; lastActiveAt: Date | string | number }>(main: T | null, topics: readonly T[], cap: number = THREAD_LIST_MAX): T[] {
  const time = (t: T) => new Date(t.lastActiveAt).getTime();
  const rows = main ? [...topics.filter((t) => t.id !== main.id).slice(0, Math.max(0, cap - 1)), main] : topics.slice(0, cap);
  return rows.sort((a, b) => time(b) - time(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const NUDGE_TITLE_LEN = 16;
const SOURCE_ID_MAX = 100;
const SOURCE_KINDS = ['velocity', 'report', 'week'] as const;

export type ThreadSource = { kind: (typeof SOURCE_KINDS)[number]; id: string; jobId?: string };

/** 비어 있지 않은 첫 줄을 빈칸을 하나로 줄여 돌려준다. */
function firstLine(text: string): string {
  for (const line of text.split('\n')) {
    const t = line.replace(/\s+/g, ' ').trim();
    if (t) return t;
  }
  return '';
}

function cut(text: string, len: number): string {
  const chars = Array.from(text);
  return chars.length > len ? `${chars.slice(0, len).join('')}…` : text;
}

/** 첫 사용자 메시지로 짓는 제목. 글이 없으면 '새 대화'. */
export function titleFromText(text: string): string {
  const line = firstLine(text);
  return line ? cut(line, AUTO_TITLE_LEN) : '새 대화';
}

/** 사용자가 바꾼 제목을 다듬는다. 문자열 · 1~40자 · 제어 문자 없음이 아니면 null. */
export function cleanTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;
  const t = raw.trim();
  const n = Array.from(t).length;
  return n >= 1 && n <= THREAD_TITLE_MAX ? t : null;
}

const idOk = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= SOURCE_ID_MAX;

/** 대화에 붙은 기록 꼬리표를 읽는다. 아는 종류 · 문자열 번호만, 다른 칸은 버린다. */
export function readSource(raw: unknown): ThreadSource | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const kind = SOURCE_KINDS.find(k => k === r.kind);
  if (!kind || !idOk(r.id)) return null;
  if (r.jobId === undefined || r.jobId === null) return { kind, id: r.id };
  if (!idOk(r.jobId)) return null;
  return { kind, id: r.id, jobId: r.jobId };
}

/** 같은 기록 = 같은 종류 + 번호 + 분석 번호(리포트만). */
export function sourceKey(s: ThreadSource | null): string | null {
  return s ? `${s.kind}:${s.id}:${s.jobId ?? ''}` : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID.test(v);
}

/** 코치가 먼저 연 대화의 제목. */
export function nudgeTitle(text: string): string {
  return `코치가 먼저 · ${cut(firstLine(text), NUDGE_TITLE_LEN)}`;
}

/* ───────── COACH-UX-135 5 — 대화 찾기(본문 · 제목). 순수 규칙: 찾는 말 다듬기 · 일치 구절 · 이어 받기 표지 ───────── */

/** 찾는 말 최대 글자 수 · 한 번에 보이는 본문 결과 수 · 제목 결과 수 */
export const SEARCH_QUERY_MAX = 40;
export const SEARCH_PAGE = 20;
export const SEARCH_TITLE_MAX = 10;

/** 찾는 말 — 호환 글자를 맞추고(NFKC) 빈칸을 하나로, 앞뒤 빈칸을 뗀다. 비었거나 40자 넘으면 null. 와일드카드 없음(글자 그대로 찾는다) */
export function searchQueryOf(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const q = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return q && q.length <= SEARCH_QUERY_MAX ? q : null;
}

/** 일치 구절 — 찾는 말 앞뒤를 max 글자 안에서 보이고, 잘린 쪽에 … (대소문자 무시). 일치가 없으면 앞부분 */
export function snippetAround(text: string, q: string, max = 80): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const at = flat.toLocaleLowerCase().indexOf(q.toLocaleLowerCase());
  if (at < 0) return `${flat.slice(0, max - 1)}…`;
  const room = Math.max(0, max - q.length);
  let start = Math.max(0, at - Math.floor(room / 2));
  const end = Math.min(flat.length, start + max);
  start = Math.max(0, end - max);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end).trim()}${end < flat.length ? '…' : ''}`;
}

/** 이어 받기 표지 — 마지막 결과의 시각 · 번호(시각이 같아도 번호로 차례가 정해진다) */
export const searchCursor = (at: Date, id: string): string => `${at.toISOString()}|${id}`;
export function searchCursorOf(raw: unknown): { at: string; id: string } | null {
  if (typeof raw !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([0-9a-f-]{8,64})$/i.exec(raw);
  if (!m || !Number.isFinite(Date.parse(m[1]))) return null;
  return { at: m[1], id: m[2] };
}
