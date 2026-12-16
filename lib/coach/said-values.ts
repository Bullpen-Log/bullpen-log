import { countText } from '@/lib/coach/ai-prompt';
import { asksChange, saidDays } from '@/lib/coach/intent';

/**
 * 이번 말이 고치라고 한 것(COACH-V2-5000-R1 2번) — 순수 파일(시험: scripts/native-coach-v2-r1-selftest.mts · coach-v2-r1-edit-selftest.mts).
 * 모델이 도구에 넣은 값을 믿지 않고 사용자의 말에서 셋을 따로 본다.
 *  ① 고쳐 달라는 말인가(editRequestOf) — 묻기만 · 있었던 일을 말하기만이면 아니다
 *  ② 어느 기록인가(targetFits) — 말한 날 · 요일 · 종류가 그 기록과 맞나
 *  ③ 무슨 값인가(saidEdit) — 날짜 · 시각 · 세트 · 구속 · 옛 값 · 아니라고 한 값 · 따옴표 안의 수를 갈라 내고 하나로 남은 것만. 소수 · 음수 · 둘 가운데 하나 ·
 *     '2구 더'처럼 더하고 빼는 수는 투구 수가 아니다(코치가 한 번 묻는다)
 */
export type SaidEdit = { count: number | null; effort: number | null; type: string | null };

const QUOTED = /["“”「『][^"“”」』]*["“”」』]/g;
/** 앞뒤가 숫자 · 소수점 · 음수 부호가 아닌 1~3자리 */
const N = '(?<![\\d.,])(?<![-−–]\\s?)(\\d{1,3})(?!\\d|[.,]\\d)';
const U = '(?:구(?!속)|개|공|球(?!速)|pitch(?:es)?|throws?)';
const UNIT = `(?:\\s*${U})?`;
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
  /(?:구속|최고|평균|속도|velocity|speed|velo|球速)\s*(?:은|는|이|가|を|は|of|at)?\s*\d{2,3}(?:\.\d+)?/gi,
  /\d+(?:\.\d+)?\s*(?:세트|회|번째|번|이닝|분|시간|주|살|킬로|km\/?h?|mph|kg|lbs?|%|퍼센트|sets?|reps?|innings?|minutes?|mins?|hours?|weeks?|days?|years?|セット|回|分|時間|歳|週)(?![가-힣]*구)/gi,
];
const DECIMAL = new RegExp(`\\d+[.,]\\d+`);
const NEGATIVE = new RegExp(`(?:^|[^\\d])[-−–]\\s*\\d+\\s*${U}?`, 'i');
const EITHER = new RegExp(`\\d+\\s*${U}?\\s*(?:이나|나|또는|혹은|아니면|~|〜|～|[-−–/]|\\bor\\b|か|または|もしくは)\\s*\\d+`, 'i');
/** 더하고 빼는 수 — '2구 더' · 'add 2' · '2球足して' */
const STEP: RegExp[] = [
  new RegExp(`${N}\\s*${U}?\\s*(?:정도|쯤|씩)?\\s*(?:를|을|だけ|ほど)?\\s*(?:더|덜|추가|빼|뺀|뺄|늘|줄|올려|올리|내려|내리|낮춰|낮추|적게|多く|少なく|足し|増や|減ら|引い)`, 'gi'),
  new RegExp(`\\b(?:add|plus|minus|extra|another|by|subtract|remove|take off)\\s+${N}${UNIT}`, 'gi'),
  new RegExp(`${N}\\s+(?:more|fewer|less|extra|additional)\\b(?:\\s*${U})?`, 'gi'),
];
/** 옛 값 · 아니라고 한 값 */
const OLD: RegExp[] = [
  new RegExp(`${N}${UNIT}\\s*(?:이|가|은|는)?\\s*(?:말고|아니고|아니라|아니야|아냐|아닌|じゃなくて|ではなく|でなく|じゃない)`, 'gi'),
  new RegExp(`\\b(?:not|instead of|rather than)\\s+${N}\\b${UNIT}`, 'gi'),
  new RegExp(`${N}${UNIT}\\s*(?:으로|로|で|に)\\s*(?:잘못|되어|돼\\s*있|적혀|적었|적은|적힌|기록돼|기록된|기록되|나와|입력했|입력돼|입력된|저장돼|저장된|남아|찍혀|なって|書い|記録され)`, 'gi'),
];
const FROM = [new RegExp(`${N}${UNIT}\\s*(?:에서|를|을|から|を)`, 'gi'), new RegExp(`\\bfrom\\s+${N}\\b${UNIT}`, 'gi')];
const TO = [new RegExp(`${N}${UNIT}\\s*(?:으로|로|に)(?!\\d)`, 'gi'), new RegExp(`\\b(?:to|make it|make that|should (?:be|say|read)|to be|was actually|it was)\\s+${N}\\b${UNIT}`, 'gi')];
const WITH_UNIT = new RegExp(`${N}\\s*${U}`, 'gi');
const BARE = new RegExp(N, 'g');
/** 고쳐 말한 뒤쪽만 — '35구로, 아니 32구로' */
const REDO = /(?:^|[\s,.])(?:아니|아냐|아니다|정정|no|actually|sorry|wait|いや|やっぱり|違う)[\s,.]+/gi;

const nums = (t: string, res: RegExp[]): number[] => [...new Set(res.flatMap((re) => [...t.matchAll(re)].map((m) => Number(m[1]))))];
const blank = (t: string, res: RegExp[]) => res.reduce((x, re) => x.replace(re, ' '), t);
/** 한 토막에서 값 하나 — 정해지지 않으면 null. loose: 단위 없는 수도 그대로 받나 */
function one(t0: string, loose: boolean): number | null {
  if (DECIMAL.test(t0) || NEGATIVE.test(t0) || EITHER.test(t0)) return null;
  const noOld = blank(t0, OLD);
  const t = blank(noOld, STEP);
  const to = nums(t, TO);
  if (to.length) return to.length === 1 ? to[0] : null;
  /* 더하고 빼는 수만 있고 마지막 값이 없다 */
  if (t !== noOld) return null;
  const rest = blank(t, FROM);
  const named = nums(rest, [WITH_UNIT]);
  if (named.length) return named.length === 1 ? named[0] : null;
  const bare = nums(rest, [BARE]);
  return bare.length === 1 && (loose || rest.replace(/[\d\s,.!?~]/g, '').length <= 8) ? bare[0] : null;
}

/** '강도' 뒤의 말 — 쉼표 · 문장 끝 · 다음 부탁 앞까지 */
const EFFORT = /(강도|힘듦|effort|intensity|強度)((?:(?!하고|그리고|바꾸고|고치고|수정하고|\band\b|して、)[^,.!?。、\n]|\.\d){0,30})/gi;
const clean = (said: string) => countText(said.replace(QUOTED, ' '));
/** 강도 · 날짜 · 시각 · 세트 · 구속의 수를 비운 글 */
const strip = (t: string) =>
  blank(
    t.replace(EFFORT, (_m, _h, seg: string) => ` ${seg.replace(new RegExp(`\\d+(?:[.,]\\d+)?(?!\\d|[.,]\\d|\\s*${U})`, 'gi'), ' ')}`),
    OTHER
  );

/** 말에 있는 투구 수들 — 새 기록 초안이 이 안의 숫자만 쓴다 */
export function saidCounts(said: string): number[] {
  const t0 = strip(clean(said));
  if (DECIMAL.test(t0) || NEGATIVE.test(t0) || EITHER.test(t0)) return [];
  const t = blank(blank(t0, OLD), STEP);
  const named = nums(t, [WITH_UNIT]);
  return named.length ? named : nums(t, [BARE]);
}

const TYPES: [string, string][] = [
  ['라이브', '라이브(?:\\s*(?:피칭|bp))?|\\blive(?:\\s*bp|\\s*session)?\\b|ライブ(?:\\s*bp)?'],
  ['불펜', '불펜|\\bbullpen\\b|\\bpen\\b|ブルペン'],
  ['경기', '경기|시합|\\bgame\\b|試合'],
  ['캐치볼', '캐치볼|\\b(?:playing\\s+)?catch\\b|キャッチボール'],
];
/** 바꿀 종류 — '라이브로 · to a live BP · ライブに', 그리고 '불펜 아니라 라이브(였어)' 의 뒤쪽 */
function typesIn(said: string): { to: string[]; old: string[]; all: string[] } {
  const t = said.normalize('NFKC').replace(QUOTED, ' ');
  const hit = (make: (w: string) => string) => TYPES.filter(([, w]) => new RegExp(make(w), 'i').test(t)).map(([k]) => k);
  const all = hit((w) => `(?:${w})`);
  const old = hit(
    (w) => `(?:${w})\\s*(?:이|가)?\\s*(?:말고|아니고|아니라|じゃなくて|ではなく)|(?:${w})\\s*(?:으로|로)\\s*(?:잘못|되어|돼\\s*있|적혀|적었|기록돼|기록된|저장돼|저장된|입력했)|\\b(?:not|instead of|from)\\s+(?:an?\\s+)?(?:${w})`
  );
  const to = hit(
    (w) =>
      `(?:${w})\\s*(?:으로|로)(?=\\s|$|[,.!?])(?!\\s*(?:잘못|되어|돼\\s*있|적혀|적었|기록돼|기록된|저장돼|저장된|입력했))|(?:${w})\\s*に|\\b(?:to|as|into)\\s+(?:a\\s+|an\\s+)?(?:${w})|\\b(?:make|call|mark)\\b[^.?!]{0,40}\\ba\\s+(?:${w})|\\bit\\s+was\\s+(?:actually\\s+)?an?\\s+(?:${w})|(?:${w})\\s*(?:이었|였|이야|야(?:\\s|$|[.!])|だった)`
  ).filter((k) => !old.includes(k));
  return { to, old, all };
}

/** 고치라고 한 값 — 칸마다 하나로 정해졌을 때만 */
export function saidEdit(said: string): SaidEdit {
  const raw = clean(said);
  const efforts = [...raw.matchAll(EFFORT)].map((m) => {
    /* '강도 7인 불펜'은 기록을 고르는 말이라 바꿀 값이 아니다 · 8/10 의 10 */
    const seg = m[2].replace(/\/\s*10/g, '').replace(/\d+\s*(?:인|였던|이었던|짜리|だった)/g, ' ').replace(new RegExp(`\\d+\\s*${U}`, 'gi'), ' ');
    return one(seg, true);
  }).filter((n): n is number => n != null && n >= 1 && n <= 10);
  let t = strip(raw);
  const last = [...t.matchAll(REDO)].pop();
  if (last) {
    const after = t.slice((last.index ?? 0) + last[0].length);
    if (/\d/.test(after)) t = after;
  }
  const { to } = typesIn(said);
  return { count: one(t, false), effort: new Set(efforts).size === 1 ? efforts[0] : null, type: to.length === 1 ? to[0] : null };
}

/* ── ① 고쳐 달라는 말인가 ── */
const CORRECT_KO = /^(?:아니|아냐|아뇨)|말고|아니(?:고|라)|사실은?\s|실제(?:로|론)|정확히|잘못|틀렸|틀린|되어\s*있는데|돼\s*있는데|적었는데/;
const CORRECT_EN = /^(?:no|nope|actually|wait|sorry)\b|^not\s+\d|\binstead of\b|\bactually\b|\bshould\s+(?:be|have been|say|read)\b|\bmeant\b|\bwant\b[^.?!]{0,40}\bto be\b|\bnot an?\s/i;
const CORRECT_JA = /^(?:いや|いえ|違う|ちがう)|じゃなく|ではなく|実は|本当は|間違/;
/** 값만 말한 짧은 대답 — '32구' · '강도 8로요' · 'a live BP' (코치가 몇이냐고 물은 뒤) */
const FILLER = new RegExp(`${U}|강도|effort|intensity|強度|이요|이에요|예요|입니다|이야|으로|로|요|야|です|で|に|\\b(?:a|an|the|it's|it is)\\b|[\\d\\s,.!~。、]`, 'gi');
const bareValue = (t: string) => {
  let x = t;
  for (const [, w] of TYPES) x = x.replace(new RegExp(w, 'gi'), '');
  return /\d/.test(t) || x !== t ? x.replace(FILLER, '').length <= 1 : false;
};
const YES = /^(?:응|네|예|어|그래|맞아|좋아|그렇게|해\s*줘|부탁해|ㅇㅇ|yes|yeah|yep|yup|sure|ok(?:ay)?|right|correct|please|go ahead|do it|はい|うん|お願い|そう|それで)(?:[\s,.!~요해줘맞아네응그렇게please。、]|します|です|して)*$/i;
/** 묻는 말인가 — 물음표나 묻는 끝. 부탁 꼴이면 부르는 쪽이 먼저 본다 */
const asksOnly = (t: string) => /[?？]\s*$/.test(t) || /(?:을까|ㄹ까|일까|할까|칠까|꿀까|나요|은가|던가|맞나)[\s.!]*$/.test(t);

/**
 * 고치기를 부탁한 말 — 부탁 · 고쳐 말함 · 값만 말한 대답. 아니면 null(묻기만 · 있었던 일 · 앞날 이야기).
 * asked: 바로 앞 코치 말. '32구로 고칠까요?'에 '응'이라고 했으면 그 물음의 값으로 본다
 */
export function editRequestOf(said: string, asked: string | null): string | null {
  const t = clean(said).normalize('NFKC').replace(/[’‘]/g, "'").trim();
  if (asksChange(t)) return said;
  if (asked && YES.test(t)) {
    const q = asked.split(/(?<=[.!?。？])\s*/).filter((x) => /[?？]\s*$/.test(x)).pop();
    return q && /\d|라이브|불펜|경기|캐치볼|live|bullpen|game|catch|ライブ|ブルペン|試合/i.test(q) ? q : null;
  }
  if (asksOnly(t)) return null;
  return CORRECT_KO.test(t) || CORRECT_EN.test(t) || CORRECT_JA.test(t) || bareValue(t) ? said : null;
}

/* ── ② 말한 날 · 종류가 그 기록과 맞나 ── */
/** strict: 고치기(하루 · 한 종류로 정해지지 않으면 안 맞는 것) · 아니면 열기 · 초안(분명히 다를 때만). newType 은 바꿀 종류라 기록의 종류로 세지 않는다 */
export function targetFits(said: string, row: { date: string; type: string }, today: string, o: { strict: boolean; newType?: string | null; day?: boolean }): boolean {
  const { to, old, all } = typesIn(said);
  const target = o.newType ?? null;
  const named = all.filter((k) => k !== target && !(o.strict && to.includes(k) && all.length > 1 && !old.includes(k) && target == null && all.some((x) => x !== k && !old.includes(x))));
  /* 바꿀 종류가 있으면 '불펜 아니라 라이브'의 불펜이 그 기록이고, 없으면 '캐치볼 말고 불펜'의 캐치볼은 아닌 기록이다 */
  const types = target ? named : named.filter((k) => !old.includes(k));
  if (types.length && !types.includes(row.type)) return false;
  if (o.strict && types.length > 1) return false;
  if (o.day === false) return true;
  const d = saidDays(said, today);
  if (d.kind === 'none') return true;
  if (d.kind === 'unclear') return !o.strict;
  return d.fits(row.date);
}
