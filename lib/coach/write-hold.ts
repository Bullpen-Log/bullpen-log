import { todayOutingRole } from '@/lib/checkin';
/**
 * 쓰기 카드 막기(COACH-UX-135 3) — 모델 글이 아니라 사용자의 이번 말로 판정한다(순수 파일, 시험: scripts/coach-ux135-selftest.mts).
 * 카드는 원래 사용자가 눌러야 바뀌지만, '일단 저장하지 마' · '만약 ~면 어떻게 돼?'처럼 실제로 바꾸지 말라는 · 가정만 묻는 말에는 쓰기 카드 자체를
 * 만들지 않는다(lib/coach/tools.ts toolboxOf). 화면 열기 카드는 바꾸는 것이 없어 그대로 낸다.
 * 통증을 말한 마디에는 운동량 · 투구를 늘리는 카드(더 세게 · 오늘 던지기 · 운동 시간 늘리기)를 만들지 않는다 — 쉬기 · 가볍게 · 체크인 · 전문가 확인은 그대로.
 * 판정은 일부러 좁다(분명한 표지만) — 놓친 가정은 그래도 사용자가 눌러야 바뀐다. 말투 설정(강한 표현)과 상관없이 같다.
 */
export type WriteHold = 'noSave' | 'hypothetical';

/* '저장 · 적용 · 바꾸기 · 넣기 · 옮기기 하지 마' — 한국어 · 영어 · 일본어 */
const NO_SAVE_KO =
  /(?:저장|적용|반영|기록|바꾸|변경|추가|넣|옮기|등록)(?:은|는|도)?\s*(?:하|해)?\s*지\s*(?:마|말|않아도)|(?:저장|적용|반영|변경|추가|등록)\s*(?:은|는|도)?\s*말고|아직\s*(?:저장|적용|반영|바꾸|변경)\s*(?:하지\s*)?(?:마|말)|(?:저장|적용|반영)\s*안\s*해도/;
const NO_SAVE_EN =
  /\b(?:don['’]?t|do not|dont|no need to|without)\s+(?:actually\s+|really\s+)?(?:sav(?:e|ing)|chang(?:e|ing)|apply(?:ing)?|updat(?:e|ing)|log(?:ging)?|add(?:ing)?|mov(?:e|ing)|schedul(?:e|ing)|record(?:ing)?|touch(?:ing)?)\b|\bjust\s+(?:asking|curious|checking)\b/i;
const NO_SAVE_JA = /(?:保存|登録|変更|適用|記録|追加|移動)(?:は|も)?(?:し|さ)?ないで|(?:保存|変更|適用|登録)せず|(?:保存|変更)はまだ/;

/* 가정만 묻는 말 — 분명한 표지(만약 · 가정 · what if · もし · 仮に)나 '~면 바뀌어? · 어떻게 돼?' */
const HYPO_KO = /(?:^|\s|\.)(?:만약|만일|가령)|가정(?:해|하면|으로|이야)|(?:면|다면|라면)\s+[^.?!]{0,40}(?:바뀌어|바뀌나|바뀔까|바뀌는|달라져|달라지나|달라질까|어떻게\s*(?:돼|되|될))/;
const HYPO_EN = /\bwhat\s+if\b|\bhypothetical(?:ly)?\b|\bsuppose\b|\bin\s+theory\b/i;
const HYPO_JA = /もし|仮に|たとえば.{0,20}(?:たら|れば|なら)/;

/** 이번 말이 '실제로 바꾸지 마' · '가정만'인가 — 둘 다면 '저장하지 마'가 먼저 */
export function writeHoldOf(said: string): WriteHold | null {
  const t = said.normalize('NFKC');
  if (NO_SAVE_KO.test(t) || NO_SAVE_EN.test(t) || NO_SAVE_JA.test(t)) return 'noSave';
  if (HYPO_KO.test(t) || HYPO_EN.test(t) || HYPO_JA.test(t)) return 'hypothetical';
  return null;
}

/*
 * 통증 — 낱말마다 그 자리의 부정만 본다(검토 03: '어깨는 아프지 않은데 팔꿈치에 통증이 있어' · 'No shoulder pain, but my elbow hurts' ·
 * '肩は痛くないが、肘は痛い'는 통증이다). 문장 전체의 부정으로 다른 곳의 통증을 지우지 않는다.
 */
const PAIN_KO = /아프|아파|아픈|아픔|통증|찌릿|저리|저려|붓|부었|부어|쑤시|쑤셔|결리|결려/g;
/** 한국어 낱말 바로 앞 · 뒤의 부정 — '안 아파' · '아프지 않' · '아프진 않' · '통증은 없' · '아픈 곳은 없' */
function koNegated(t: string, i: number, j: number): boolean {
  const before = t.slice(Math.max(0, i - 4), i);
  const after = t.slice(j, j + 12);
  if (/(?:^|\s|[은는도])안\s*$/.test(before) || /못\s*$/.test(before)) return true;
  if (/^(?:지|지는|진|질)\s*(?:않|안\s)/.test(after)) return true;
  if (/^(?:은|이|도|는)?\s*(?:전혀\s*|하나도\s*|별로\s*)?(?:없|안\s*(?:느껴|나))/.test(after)) return true;
  if (/^\s*(?:곳|데)(?:은|는|도)?\s*(?:전혀\s*|하나도\s*)?없/.test(after)) return true;
  return false;
}
const PAIN_EN = /\b(?:pain|painful|hurts?|hurting|sore|soreness|ache|aching|aches|tingl\w*|numb\w*|swollen|swelling)\b/gi;
/** 영어 — 같은 마디(쉼표 · but · and 앞) 안 바로 앞의 no · not · n't, 뒤의 -free */
function enNegated(t: string, i: number, j: number): boolean {
  const clause = t.slice(0, i).split(/[,;.!?]|\bbut\b|\band\b|\bwhile\b|\bthough\b/i).pop() ?? '';
  if (/\b(?:no|without|zero)\s+(?:[\w'’-]+\s+){0,3}$/i.test(clause) && !/\b(?:but|and)\b/i.test(clause)) return true;
  if (/\b(?:doesn['’]?t|does not|don['’]?t|do not|didn['’]?t|isn['’]?t|is not|not|never|won['’]?t|wasn['’]?t|aren['’]?t)\s+(?:\w+\s+)?$/i.test(clause)) return true;
  if (/^[-\s]?free\b/i.test(t.slice(j, j + 6))) return true;
  return false;
}
const PAIN_JA = /痛|しびれ|痺れ|腫れ/g;
/** 일본어 — 낱말 바로 뒤의 くない · みはない · みがない · くありません */
function jaNegated(t: string, _i: number, j: number): boolean {
  return /^(?:く(?:は|も)?(?:ない|なかった|ありません)|み(?:は|が|も)?(?:ない|なし|ありません))/.test(t.slice(j, j + 8));
}
const affirmed = (t: string, re: RegExp, negated: (t: string, i: number, j: number) => boolean) =>
  [...t.matchAll(re)].some((m) => !negated(t, m.index ?? 0, (m.index ?? 0) + m[0].length));

/** 이번 말에 지금 아프다는 말이 하나라도 있나(부정된 낱말만 있으면 아님) */
export function painHoldOf(said: string): boolean {
  const t = said.normalize('NFKC');
  return affirmed(t, PAIN_KO, koNegated) || affirmed(t, PAIN_EN, enNegated) || affirmed(t, PAIN_JA, jaNegated);
}

type WeekLike = readonly { date: string; items: readonly unknown[] }[];
const trainMinutes = (week: WeekLike, date: unknown): number | null => {
  const slot = week.find((s) => s.date === date);
  for (const it of slot?.items ?? []) {
    const m = (it as { fence?: { minutes?: unknown } })?.fence?.minutes;
    if (typeof m === 'number') return m;
  }
  return null;
};

/**
 * 통증을 말한 마디에 이 카드를 내도 되나의 반대 — 운동량 · 투구를 늘리거나, 새로 생기는 운동이 안전하다고 보일 수 없으면 true(검토 03).
 * 막는 것: 더 세게 · 더하기 · 바꾸기 · 부위 바꾸기 · 회복이 아닌 운동 종류(오늘 운동), 오늘 던지기 답, 그날 운동 시간 늘리기(지금 시간을 모르면 늘리는 것으로),
 * 새 암케어 루틴, 웨이트 경력 바꾸기. 두는 것: 화면 열기 · 체크인, 가볍게 · 빼기 · 회복으로 바꾸기, 쉬기 · 바쁜 주 · 옮기기, 건너뛰기 · 그만두기, 달력 · 목표 · 기록 초안 · 장비 목록.
 */
export function raisesLoad(tool: string, args: unknown, week: WeekLike): boolean {
  const a = (args ?? {}) as Record<string, unknown>;
  if (tool === 'change_today') {
    if (a.kind === 'lighter' || a.kind === 'remove') return false;
    if (a.kind === 'workout') return a.workout !== '회복';
    return true;
  }
  if (tool === 'throw_plan') return typeof a.answer === 'string' && todayOutingRole(a.answer, null) !== null;
  if (tool === 'change_week' && a.kind === 'minutes') {
    const now = trainMinutes(week, a.date);
    return typeof a.minutes !== 'number' || now == null || a.minutes > now;
  }
  if (tool === 'armcare_today') return true;
  if (tool === 'training_settings') return a.kind === 'level';
  return false;
}

/** 모델에게 돌려주는 까닭(모델 지시 글 — 사용자에게 바로 보이지 않는다) */
export const HOLD_TEXT: Record<WriteHold | 'pain', string> = {
  noSave: '사용자가 이번 말에서 저장 · 적용하지 말라고 했어요. 카드를 만들지 말고, 바꾸면 무엇이 달라지는지만 말로 설명하세요. 실제로 바꾸려면 다시 말해 달라고 하세요.',
  hypothetical: '사용자가 가정으로만 물었어요. 카드를 만들지 말고 결과만 설명하세요. 실제로 바꾸고 싶으면 다시 말해 달라고 하세요.',
  pain: '사용자가 통증을 말했어요. 운동량 · 투구를 늘리는 카드는 만들지 않아요. 쉬기 · 가볍게 · 체크인 · 전문가 확인 쪽으로 짧게 답하세요.',
};
