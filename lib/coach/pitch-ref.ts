import { withJosa } from '@/lib/korean';
import { isRestSession } from '@/lib/session-type';
import { DEFAULT_COACH_LOCALE, type CoachLocale } from '@/lib/coach/locale';

/**
 * 코치가 말하는 '그 투구 기록'(COACH-V2-1216 1 · 3단계) — 순수 파일(시험: scripts/coach-v2-selftest.mts).
 * - 어떤 기록인가(resolvePitch): 이번 말에 분명히 적은 날 · 종류가 먼저, 다음이 같은 대화에서 마지막으로 다룬 기록(focus). 둘 이상이면 고르게 하고,
 *   없으면 옆 기록으로 바꿔치지 않는다. 다른 대화의 기록은 부르는 쪽이 넘기지 않는다.
 * - 얼마나 다른가(comparePitch · changeOf): 숫자는 여기서만 센다(모델이 세지 않는다). 앞 값이 0 이면 %는 없다.
 * - 판(revisionOf): 카드를 만든 그때의 내용 지문. 누를 때 · 되돌릴 때 지금 내용과 같아야만 쓴다(PitchLog 에는 고친 때 칸이 없다).
 * 기록 번호(id)는 앱 · 서버 사이에서만 — 모델에 보내는 글(describePitch · compareFacts)에는 넣지 않는다.
 */
export type PitchRow = {
  id: string;
  /** 한국 날짜 YYYY-MM-DD(앱 달력 규칙 그대로) */
  date: string;
  type: string;
  count: number;
  effortPct: number | null;
  maxVelocity: number | null;
  avgVelocity: number | null;
  /** 남긴 때(ISO) — 같은 날 둘을 가를 때만 보인다. 던진 시각이 아니다 */
  createdAt: string;
  /** 코치 · 팀이 적은 기록 — 선수가 여기서 고치지 않는다 */
  enteredByCoach: boolean;
  fromTeam: boolean;
  /** 그 밖의 고칠 수 있는 칸(메모 · 영상 · 만족도 …)의 지문 — 판에만 쓴다 */
  rest?: string;
};

export type PitchPick = {
  /** focus 이 대화에서 마지막으로 다룬 기록 · latest 가장 최근 · previous 그 기록 바로 앞의 같은 종류 · date 그날 */
  which: 'focus' | 'latest' | 'previous' | 'date';
  date?: string | null;
  type?: string | null;
  /** 여럿을 보인 뒤 고른 차례(1부터) */
  pick?: number | null;
};
export type Resolved = { kind: 'one'; row: PitchRow } | { kind: 'many'; rows: PitchRow[] } | { kind: 'none'; why: 'empty' | 'gone' | 'no-focus' | 'no-date' | 'changed' | 'conflict' | 'no-list' };
/** 이 대화의 바로 앞 답이 고르라고 보여 준 목록 — 번호와 그때의 판. '두 번째'는 이 목록에서만 센다(COACH-V2-5000-R1 1번) */
export type ShownPick = { id: string; revision: string };

/** 날짜 → 남긴 차례. 같은 때면 번호로(늘 같은 차례) */
const byOrder = (a: PitchRow, b: PitchRow) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/** 지금 있는 기록들(그 사람 것만)에서 가리킨 기록을 찾는다. focus 는 이 대화에 남은 것 — 지금도 있는지 rows 에서 다시 본다 */
export function resolvePitch(rows: readonly PitchRow[], q: PitchPick, focus: Pick<PitchRow, 'id'> | null, shown: readonly ShownPick[] | null = null): Resolved {
  const thrown = rows.filter((r) => !isRestSession(r.type) && r.count > 0).sort(byOrder);
  if (q.pick != null && shown?.length) {
    /*
     * 차례로 고름 — 보여 준 그 목록의 그 기록이 그대로 있을 때만. 지워졌거나 바뀌었거나 범위 밖이면 남은 것 가운데 하나로 바꾸지 않고 다시 묻는다.
     * 이번 말이 다른 날 · 다른 종류를 말했으면 그것도 다시 묻는다
     */
    const was = Number.isInteger(q.pick) ? shown[q.pick - 1] : undefined;
    const row = was && thrown.find((r) => r.id === was.id);
    if (!was || !row || revisionOf(row) !== was.revision) return { kind: 'none', why: 'changed' };
    if ((q.type && q.type !== row.type) || (q.which === 'date' && q.date && q.date !== row.date)) return { kind: 'none', why: 'conflict' };
    return { kind: 'one', row };
  }
  const choose = (list: PitchRow[]): Resolved => {
    if (!list.length) return { kind: 'none', why: 'empty' };
    /* 보여 준 목록 없이 차례만 말했다 — 하나뿐이어도 첫째가 아닌 차례는 맞는 것이 없다 */
    if (list.length === 1) return q.pick != null && q.pick !== 1 ? { kind: 'none', why: 'no-list' } : { kind: 'one', row: list[0] };
    return { kind: 'many', rows: list };
  };
  const ofType = (list: PitchRow[], type: string | null | undefined) => (type ? list.filter((r) => r.type === type) : list);
  if (q.which === 'date') return q.date ? choose(ofType(thrown.filter((r) => r.date === q.date), q.type)) : { kind: 'none', why: 'no-date' };
  const lastDay = (list: PitchRow[]) => list.filter((r) => r.date === list[list.length - 1]?.date);
  if (q.which === 'latest') return choose(lastDay(ofType(thrown, q.type)));
  if (!focus) return { kind: 'none', why: 'no-focus' };
  const at = thrown.find((r) => r.id === focus.id);
  if (!at) return { kind: 'none', why: 'gone' };
  /* 다루던 기록과 다른 종류를 말했다 — 다루던 것으로 밀고 가지 않는다 */
  if (q.which === 'focus') return q.type && q.type !== at.type ? { kind: 'none', why: 'conflict' } : { kind: 'one', row: at };
  return choose(lastDay(ofType(thrown.filter((r) => r.date < at.date), q.type ?? at.type)));
}

/** 글의 지문(FNV-1a 두 갈래) — 암호가 아니라 '그새 바뀌었나'만 본다(비교는 늘 그 사람의 그 줄에서만) */
export function textRevision(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13);
  }
  return `${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`;
}
/** 카드 · 되돌리기가 묶이는 판 — 내용이 한 칸이라도 다르면 다르다 */
export const revisionOf = (r: PitchRow): string => textRevision(JSON.stringify([r.date, r.type, r.count, r.effortPct, r.maxVelocity, r.avgVelocity, r.rest ?? '']));

/** 앞 값 → 지금 값. 앞이 0 이면 %는 없다(절대 차이만) */
export function changeOf(before: number, now: number): { diff: number; pct: number | null } {
  const diff = now - before;
  return { diff, pct: before === 0 ? null : Math.round((diff / before) * 1000) / 10 };
}

export type PitchCompare = { now: PitchRow; before: PitchRow; diff: number; pct: number | null; sameType: boolean };
export const comparePitch = (now: PitchRow, before: PitchRow): PitchCompare => ({ now, before, ...changeOf(before.count, now.count), sameType: now.type === before.type });

const M = (d: string) => Number(d.slice(5, 7));
const D = (d: string) => Number(d.slice(8, 10));
const EN_MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDay = (d: string, locale: CoachLocale): string => (locale === 'en' ? `${EN_MONTH[M(d) - 1]} ${D(d)}` : locale === 'ja' ? `${M(d)}月${D(d)}日` : `${M(d)}월 ${D(d)}일`);
const TYPE: Record<'en' | 'ja', Record<string, string>> = {
  en: { 불펜: 'bullpen', 라이브: 'live BP', 경기: 'game', 캐치볼: 'catch' },
  ja: { 불펜: 'ブルペン', 라이브: 'ライブ', 경기: '試合', 캐치볼: 'キャッチボール' },
};
export const typeName = (t: string, locale: CoachLocale): string => (locale === 'ko' ? t : (TYPE[locale][t] ?? t));
export const pitches = (n: number, locale: CoachLocale): string => (locale === 'en' ? `${n} ${n === 1 ? 'pitch' : 'pitches'}` : locale === 'ja' ? `${n}球` : `${n}구`);

/** 이 기록 한 줄 — 카드 제목 · 고르기 줄 · 근거 줄. '12월 15일 불펜 30구' */
export function describePitch(r: Pick<PitchRow, 'date' | 'type' | 'count'>, locale: CoachLocale = DEFAULT_COACH_LOCALE): string {
  const day = shortDay(r.date, locale);
  if (locale === 'en') return `${day} ${typeName(r.type, locale)} · ${pitches(r.count, locale)}`;
  if (locale === 'ja') return `${day} ${typeName(r.type, locale)} ${pitches(r.count, locale)}`;
  return `${day} ${r.type} ${pitches(r.count, locale)}`;
}

/** 견준 결과 — 앱이 센 값만으로 쓴 한두 문장. 구속 · 피로의 변화는 말하지 않는다 */
export function compareSentence(c: PitchCompare, locale: CoachLocale, speech: 'polite' | 'casual'): string {
  const { now, before, diff } = c;
  const day = shortDay(before.date, locale);
  const n = Math.abs(diff);
  if (locale === 'en') {
    if (!diff) return `You threw ${pitches(now.count, 'en')}, the same as on ${day}.`;
    return `You threw ${n} ${diff > 0 ? 'more' : 'fewer'} ${n === 1 ? 'pitch' : 'pitches'} than on ${day}, ${diff > 0 ? 'up' : 'down'} from ${before.count} to ${now.count}.`;
  }
  if (locale === 'ja') {
    const casual = speech === 'casual';
    if (!diff) return `${day}と同じ${now.count}球${casual ? 'だよ' : 'です'}。`;
    const dir = diff > 0 ? (casual ? '増えている' : '増えています') : casual ? '減っている' : '減っています';
    return `${day}より${n}球${diff > 0 ? '多く' : '少なく'}投げ${casual ? 'た' : 'ました'}。${before.count}球から${now.count}球に${dir}。`;
  }
  const casual = speech === 'casual';
  if (!diff) return `${day}과 같은 ${now.count}구${casual ? '야' : '예요'}.`;
  return `${day}보다 ${n}구 ${diff > 0 ? '더' : '덜'} 던졌${casual ? '어' : '어요'}. ${before.count}구에서 ${now.count}구로 ${diff > 0 ? '늘었' : '줄었'}${casual ? '어' : '어요'}.`;
}

/** 모델에 주는 견준 사실(한국어 자료 줄) — 번호 없음. 종류가 다르면 먼저 밝힌다 */
export function compareFacts(c: PitchCompare): string[] {
  const { now, before, diff, pct } = c;
  const effort = now.effortPct != null && before.effortPct != null ? `체감 강도 ${before.effortPct}% → ${now.effortPct}%(선수가 고른 값)` : '체감 강도는 한쪽 이상 없음';
  return [
    `- 이번: ${now.date} ${now.type} ${now.count}구`,
    `- 앞: ${before.date} ${before.type} ${before.count}구`,
    `- 차이(앱이 센 값): ${diff > 0 ? '+' : ''}${diff}구 · ${pct == null ? '앞이 0이라 %는 말하지 않는다' : `${pct > 0 ? '+' : ''}${pct}%`}`,
    `- ${effort}`,
    ...(c.sameType ? [] : ['- 두 기록의 종류가 다르다. 같은 조건의 비교가 아니라고 먼저 밝힌다.']),
    '- 이 숫자만 말한다. 구속 · 피로 · 몸 상태의 변화나 까닭은 이 두 기록으로 알 수 없다. 사용자의 전제(늘었다 · 줄었다)가 위 방향과 다르면 숫자부터 바로잡는다.',
  ];
}

/**
 * 고친 · 되돌린 뒤의 한 줄 — 저장된 값(now)과 바로 앞 같은 종류 기록(prev)으로만 쓴다. 앞 기록이 없으면 견주지 않는다.
 * what: 바뀐 칸(공 수가 바뀌었으면 공 수를 말하고, 아니면 종류 · 강도)
 */
export function savedSentence(how: 'edit' | 'undo', now: PitchRow, what: { count: boolean; type: boolean; effort: boolean }, prev: PitchRow | null, locale: CoachLocale, speech: 'polite' | 'casual'): string {
  const casual = speech === 'casual';
  const val =
    what.count ? pitches(now.count, locale)
    : what.type ? typeName(now.type, locale)
    : `${locale === 'en' ? 'effort ' : locale === 'ja' ? '強度' : '강도 '}${now.effortPct == null ? '-' : Math.round(now.effortPct) / 10}`;
  const n = prev ? now.count - prev.count : 0;
  const day = prev ? shortDay(prev.date, locale) : '';
  if (locale === 'en') {
    const head = how === 'edit' ? `Changed to ${val}.` : `Restored to ${val}.`;
    if (!prev || !what.count) return head;
    return `${head} That’s ${n === 0 ? `the same as ${day}` : `${Math.abs(n)} ${n > 0 ? 'more' : 'fewer'} than ${day}`}.`;
  }
  if (locale === 'ja') {
    const head = how === 'edit' ? `${val}に直し${casual ? 'たよ' : 'ました'}。` : `${val}に戻し${casual ? 'たよ' : 'ました'}。`;
    if (!prev || !what.count) return head;
    return `${head}${day}${n === 0 ? `と同じ${casual ? 'だよ' : 'です'}` : `より${Math.abs(n)}球${n > 0 ? '多い' : '少ない'}${casual ? 'よ' : 'です'}`}。`;
  }
  /* '32구로' · '라이브로' · '불펜으로' · '강도 8로' */
  const head = `${withJosa(val, '으로/로')} ${how === 'edit' ? '고쳤' : '되돌렸'}${casual ? '어' : '어요'}.`;
  if (!prev || !what.count) return head;
  return `${head} ${day}${n === 0 ? `과 같${casual ? '아' : '아요'}` : `보다 ${Math.abs(n)}구 ${n > 0 ? `많${casual ? '아' : '아요'}` : `적${casual ? '어' : '어요'}`}`}.`;
}

/** 한국 시각 HH:MM — 같은 날 둘을 가를 때 '남긴 시각'으로만 보인다 */
export const savedAtText = (r: Pick<PitchRow, 'createdAt'>): string => new Date(Date.parse(r.createdAt) + 9 * 3_600_000).toISOString().slice(11, 16);
