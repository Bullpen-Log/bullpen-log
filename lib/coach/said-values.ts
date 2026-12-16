import { countText } from '@/lib/coach/ai-prompt';

/**
 * 이번 말이 고치라고 한 값(COACH-V2-5000-R1 2번) — 순수 파일(시험: scripts/coach-v2-r1-selftest.mts).
 * 예전에는 말 안에 그 숫자가 있기만 하면 받아, '12월 15일 불펜을 32구로'에서 12 · 15 도 투구 수가 됐다. 숫자를 어느 칸의 값인지(날짜 · 시각 · 세트 ·
 * 구속 · 강도 · 옛 값 · 아니라고 한 값 · 따옴표 안의 말)부터 갈라 내고 남은 것만 투구 수로 본다. 둘 이상 남으면 정하지 않는다(코치가 한 번 묻는다).
 */
export type SaidEdit = { count: number | null; effort: number | null; type: string | null };

const QUOTED = /["“”「『][^"“”」』]*["“”」』]/g;
const N = '(\\d{1,3})';
const UNIT = '(?:\\s*(?:구|개|공|球|pitch(?:es)?|throws?))?';
/** 투구 수가 아닌 숫자 — 자리를 비운다 */
const OTHER: RegExp[] = [
  /\d{4}\s*[-./]\s*\d{1,2}\s*[-./]\s*\d{1,2}/g,
  /(?:\d{4}\s*[년年]\s*)?\d{1,2}\s*[월月]\s*\d{1,2}\s*[일日]?/g,
  /\d{4}\s*[년年]/g,
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b/gi,
  /\b\d{1,2}(?:st|nd|rd|th)\b/gi,
  /\b\d{1,2}\s*\/\s*\d{1,2}\b/g,
  /\d{1,2}\s*[일日](?!\w)/g,
  /\d{1,2}\s*:\s*\d{2}/g,
  /\d{1,2}\s*(?:시|時)(?:\s*\d{1,2}\s*(?:분|分))?/g,
  /\b\d{1,2}\s*(?:am|pm|a\.m\.|p\.m\.)/gi,
  /(?:구속|최고|평균|속도|velocity|speed|velo|球速)\s*(?:은|는|이|가|を|は|of|at)?\s*\d{2,3}/gi,
  /\d+(?:\.\d+)?\s*(?:세트|회|번째|번|이닝|분|시간|주|살|킬로|km\/?h?|mph|kg|lbs?|%|퍼센트|sets?|reps?|innings?|minutes?|mins?|hours?|weeks?|days?|years?|セット|回|分|時間|歳|週)(?![가-힣]*구)/gi,
];
const EFFORT = /(?:강도|힘듦|effort|intensity|強度)\s*(?:은|는|를|을|가|이|만|も|は|を|to|at|of|is)?\s*(?:to\s+)?(\d{1,2})(?:\s*\/\s*10)?(?!\d)\s*(인|였던|이었던|짜리|だった|の)?/gi;
/** 아니라고 한 값 · 옛 값 */
const DENIED: RegExp[] = [
  new RegExp(`${N}${UNIT}\\s*(?:이|가|은|는)?\\s*(?:말고|아니고|아니라|아니야|아냐|아닌|じゃなくて|ではなく|でなく|じゃない)`, 'gi'),
  new RegExp(`\\b(?:not|instead of|rather than)\\s+${N}\\b${UNIT}`, 'gi'),
];
const FROM = [new RegExp(`${N}${UNIT}\\s*(?:에서|를|을|から|を)`, 'gi'), new RegExp(`\\bfrom\\s+${N}\\b${UNIT}`, 'gi')];
const TO = [new RegExp(`${N}${UNIT}\\s*(?:으로|로|に)(?!\\d)`, 'gi'), new RegExp(`\\b(?:to|make it|make that|should be|was actually)\\s+${N}\\b${UNIT}`, 'gi')];
const WITH_UNIT = new RegExp(`${N}\\s*(?:구|개|공|球|pitch(?:es)?|throws?)`, 'gi');
const BARE = /(?<![\d.])(\d{1,3})(?![\d.])/g;
/** 고쳐 말한 뒤쪽만 — '35구로, 아니 32구로' */
const REDO = /(?:^|[\s,.])(?:아니|아냐|아니다|정정|no|actually|sorry|wait|いや|やっぱり|違う)[\s,.]+/gi;

const uniq = (t: string, res: RegExp[]): number[] => [...new Set(res.flatMap((re) => [...t.matchAll(re)].map((m) => Number(m[1]))))];

/** 날짜 · 시각 · 세트 · 구속 · 강도 · 따옴표 안의 숫자를 비운 글 */
function strip(said: string): string {
  let t = countText(said.replace(QUOTED, ' '));
  t = t.replace(EFFORT, ' ');
  for (const re of OTHER) t = t.replace(re, ' ');
  return t;
}

/** 말에 있는 투구 수들(옛 값 · 아니라고 한 값은 뺀다) — 새 기록 초안이 이 안의 숫자만 쓴다 */
export function saidCounts(said: string): number[] {
  let t = strip(said);
  for (const re of DENIED) t = t.replace(re, ' ');
  const withUnit = uniq(t, [WITH_UNIT]);
  return withUnit.length ? withUnit : uniq(t, [BARE]);
}

const TYPES: [string, string][] = [
  ['라이브', '라이브(?:\\s*(?:피칭|bp))?|live(?:\\s*bp)?|ライブ(?:\\s*bp)?'],
  ['불펜', '불펜|bullpen|ブルペン'],
  ['경기', '경기|시합|game|試合'],
  ['캐치볼', '캐치볼|(?:playing\\s+)?catch|キャッチボール'],
];
/** 바꿀 종류 — '라이브로 · to a live BP · make it a game · ライブに' 처럼 바꿀 자리로 말한 것만 */
function saidType(said: string): string | null {
  const t = said.normalize('NFKC').replace(QUOTED, ' ');
  const hit = TYPES.filter(([, w]) =>
    new RegExp(`(?:${w})\\s*(?:으로|로)(?=\\s|$|[,.!?])|(?:${w})\\s*に|\\b(?:to|as|into)\\s+(?:a\\s+|an\\s+)?(?:${w})\\b|\\b(?:make|call|mark)\\b[^.?!]{0,40}\\ba\\s+(?:${w})\\b`, 'i').test(t)
  );
  return hit.length === 1 ? hit[0][0] : null;
}

/** 고치라고 한 값 — 칸마다 하나로 정해졌을 때만 */
export function saidEdit(said: string): SaidEdit {
  const raw = countText(said.replace(QUOTED, ' '));
  /* '강도 7인 불펜'은 기록을 고르는 말이라 바꿀 값이 아니다 */
  const efforts = [...new Set([...raw.matchAll(EFFORT)].filter((m) => !m[2]).map((m) => Number(m[1])))].filter((n) => n >= 1 && n <= 10);
  let t = strip(said);
  for (const re of DENIED) t = t.replace(re, ' ');
  const last = [...t.matchAll(REDO)].pop();
  if (last) {
    const after = t.slice((last.index ?? 0) + last[0].length);
    if (/\d/.test(after)) t = after;
  }
  const to = uniq(t, TO);
  let count: number | null = null;
  if (to.length === 1) count = to[0];
  else if (!to.length) {
    let rest = t;
    for (const re of FROM) rest = rest.replace(re, ' ');
    const named = uniq(rest, [WITH_UNIT]);
    /* 단위 없는 숫자는 '아니 32'처럼 그 숫자가 말의 전부일 때만 */
    const bare = named.length ? [] : uniq(rest, [BARE]);
    if (named.length === 1) count = named[0];
    else if (bare.length === 1 && rest.replace(/[\d\s,.!?]/g, '').length <= 8) count = bare[0];
  }
  return { count, effort: efforts.length === 1 ? efforts[0] : null, type: saidType(said) };
}
