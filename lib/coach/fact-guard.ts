import { countText } from '@/lib/coach/ai-prompt';
import type { CoachLocale } from '@/lib/coach/locale';
import type { Totals, TotalsCompare } from '@/lib/coach/facts';
import { describePitch, pitches, shortDay, type PitchCompare, type PitchRow } from '@/lib/coach/pitch-ref';
import type { Speech } from '@/lib/coach/style';

/**
 * 답의 사실 안전장치(COACH-V2-1216 2단계) — 모델이 쓴 글을 저장 · 보이기 전에 앱이 아는 값과 맞춘다. 순수 파일.
 *  ① 견준 숫자: 이 답에서 앱이 기록 둘을 견줬으면 공 수 · 차이 · 방향이 그 값이어야 한다. 틀리면 부르는 쪽이 앱 문장(compareSentence)으로 바꾼다.
 *  ② 출처: 서버는 모델에 논문 · 링크를 주지 않으므로, 답에 나온 논문 · 링크 · '증명됐다'는 지어낸 것이다. 그 문장만 뺀다.
 */
const MORE = /더\s*(?:던|많)|많(?:아|았|이|은)|늘(?:었|어났)|증가|\b(?:more|up from|increase[ds]?|higher)\b|多(?:い|く|かっ)|増え/i;
const LESS = /덜\s*던|적(?:어|었|게)(?!\s*(?:두|둬|놓|줘|주|보))|줄(?:었|어들)|감소|\b(?:fewer|less|down from|decrease[ds]?|lower)\b|少な|減(?:り|っ)/i;
const SAME = /그대로|똑같|동일|변화(?:가|는)?\s*없|차이(?:가|는)?\s*없|\bunchanged\b|\b(?:stayed|is|was|are) the same\b|\bsame (?:count|number|amount)\b|変わら|同じ(?:球数|数)/i;
/** 앱이 견주지 않은 것 — 공 수 둘을 견준 답에서 말하면 지어낸 것이다(묻는 문장은 괜찮다) */
const UNMEASURED = /구속|속도|구위|제구|회전수|피로|피곤|컨디션|km\/?h|mph|\b(?:velocity|velo|speed|faster|slower|fatigue|tired|command|spin)\b|球速|疲れ|制球|回転数/i;
/** 몇 배 — 말과 실제 비가 같을 때만 */
const TIMES: [RegExp, number][] = [[/두\s*배|(?<!\d)2\s*[배倍]|\b(?:doubled?|twice)\b/i, 2], [/세\s*배|(?<!\d)3\s*[배倍]|\b(?:tripled?|three times)\b/i, 3], [/절반|반\s*(?:으로|토막)|\b(?:halved?|half)\b|半分/i, 0.5]];
const OTHER_TIMES = /(?:네|다섯|여섯|일곱|여덟|아홉|열|(?<!\d)(?:[4-9]|\d{2,}))\s*(?:배(?!우)|倍)/;
const PCT = /(\d+(?:\.\d+)?)\s*(?:%|퍼센트|percent|パーセント)/gi;
const EN_MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** 모른다고 말하는 문장은 지어낸 것이 아니다 */
const UNKNOWN = /모르|알\s*수\s*없|기록(?:에는|에|엔)?\s*(?:없|안)|\b(?:can't|cannot|can not|don't know|no data|not recorded|isn't recorded)\b|分か[りら]|わか[りら]|記録(?:に|が)?(?:は)?(?:ない|ありません)/i;
const CU = '(?:구(?!속)|개|球(?!速)|pitch(?:es)?\\b)';
const sentencesOf = (t: string) => t.split(/(?<=[.!?])\s+|(?<=[。！？])|\n+/).filter((x) => x.trim());
const pctOk = (t: string, pct: number | null) => [...t.matchAll(PCT)].every((m) => pct != null && (Number(m[1]) === Math.abs(pct) || Number(m[1]) === Math.round(Math.abs(pct))));

type Side = 'now' | 'before' | 'other' | null;
/**
 * 문장을 왼쪽부터 읽으며 숫자마다 주인을 정한다(COACH-V2-5000-R1 6번) — 이번 · 지난번 · 날짜 · 차이 · A에서 B로. 예전에는 아는 숫자이기만 하면 받아
 * '이번 28구, 저번 30구'(뒤바뀜)와 '30구 더 던졌어'(합을 차이로)가 지나갔다
 */
const TOKEN = new RegExp(
  [
    '(?<span>(\\d{1,3})\\s*(?:구|개|球)?\\s*(?:에서|から)\\s*(\\d{1,3})\\s*(?:구|개|球)?|\\bfrom\\s+(\\d{1,3})(?:\\s*pitch(?:es)?)?\\s+to\\s+(\\d{1,3}))',
    '(?<day>(\\d{1,2})\\s*[월月]\\s*(\\d{1,2})\\s*[일日]|\\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+(\\d{1,2})\\b(?!\\s*pitch)|(?<!\\d)(?<!(?:최근|지난)\\s?)(\\d{1,2})\\s*일(?=에|엔|은|는|의|보다|이랑|과|\\s*(?:불펜|경기|라이브|캐치볼)))',
    /* 단위 없는 수도 — '이번은 30, 지난번은 28이었어요' */
    `(?<count>(\\d{1,3})\\s*${CU}|(?<![\\d.])(\\d{1,3})(?=\\s*(?:[,.!。、](?!\\d)|$|였|이었|이에|이고|で|だ|vs\\b|versus\\b|and\\b)))`,
    '(?<before>지난번|저번|전번|직전|이전|그\\s*전|지난\\s*(?:불펜|경기|라이브|캐치볼)|앞(?:의|선)|\\blast (?:time|one|session|bullpen)\\b|\\bprevious(?:ly)?\\b|\\bthe one before\\b|前回|前の)',
    '(?<now>이번|오늘|\\bthis (?:time|one|session|bullpen)\\b|\\btoday\\b|今回|今日)',
    '(?<rel>어제|그저께|그제|엊그제|\\byesterday\\b|昨日|おととい|一昨日)',
    '(?<than>보다|に比べ|より|\\bthan\\b|에\\s*비해)',
  ].join('|'),
  'gi'
);
/** 바로 뒤가 차이를 말하나 */
const DELTA = /^\s*(?:정도|쯤|만큼)?\s*(?:더|덜|차이|늘|줄|많|적|감소|증가|more|fewer|less|difference|apart|多|少|増|減|差|の差)/i;

/** 기록 둘을 견준 답이 앱이 센 값과 맞나 — 맞지 않거나 견주지 않은 것을 말하면 false(부르는 쪽이 앱 문장으로 바꾼다) */
export function compareClaimOk(reply: string, c: PitchCompare): boolean {
  const whole = countText(reply).replace(/(\d{1,3})\s+(more|fewer|less)\s+(?=pitch)(pitch(?:es)?)/gi, '$1 $3 $2');
  if (sentencesOf(whole).some((x) => UNMEASURED.test(x) && !/[?？]\s*$/.test(x) && !UNKNOWN.test(x))) return false;
  if (!pctOk(whole, c.pct)) return false;
  const t = whole.replace(PCT, ' ');
  const ratio = c.before.count ? c.now.count / c.before.count : null;
  if (OTHER_TIMES.test(t) || TIMES.some(([re, n]) => re.test(t) && ratio !== n)) return false;
  if (SAME.test(t) && c.diff !== 0) return false;
  if ((MORE.test(t) && c.diff <= 0) || (LESS.test(t) && c.diff >= 0)) return false;
  const sideOfDay = (m: number | null, d: number): Side => {
    const hit = (r: PitchCompare['now']) => Number(r.date.slice(8, 10)) === d && (m == null || Number(r.date.slice(5, 7)) === m);
    if (hit(c.now) && hit(c.before)) return null;
    return hit(c.now) ? 'now' : hit(c.before) ? 'before' : 'other';
  };
  const valueOf = (side: Side) => (side === 'now' ? [c.now.count] : side === 'before' ? [c.before.count] : side === 'other' ? [] : [c.now.count, c.before.count]);
  for (const sentence of sentencesOf(t)) {
    const all = [...sentence.matchAll(TOKEN)];
    let side: Side = null;
    /* 영어는 견주는 대상이 than 뒤에 온다('than Dec 8: 30 pitches') — 그 이름은 다음 숫자의 주인이 아니다 */
    let anchor = false;
    for (const [i, m] of all.entries()) {
      const g = m.groups!;
      const nums = m.slice(1).filter((x, k) => x != null && /^\d+$/.test(x) && k > 0).map(Number);
      if (g.span) {
        if (nums[0] !== c.before.count || nums[1] !== c.now.count) return false;
        side = null;
      } else if (g.day) {
        const mon = EN_MON.findIndex((x) => g.day.toLowerCase().startsWith(x));
        side = mon >= 0 ? sideOfDay(mon + 1, nums[0]) : nums.length > 1 ? sideOfDay(nums[0], nums[1]) : sideOfDay(null, nums[0]);
        if (side === 'other') return false;
        if (anchor) side = null;
        anchor = false;
      } else if (g.before || g.now) {
        side = anchor ? null : g.before ? 'before' : 'now';
        anchor = false;
      }
      /* 어제 · 그저께 — 오늘이 며칠인지 모르니 둘 중 하나로만 */
      else if (g.than || g.rel) {
        side = null;
        anchor = /^than$/i.test(g.than ?? '');
      }
      else if (g.count) {
        const after = sentence.slice((m.index ?? 0) + m[0].length);
        const n = Number(/\d+/.exec(g.count)![0]);
        if (DELTA.test(after) || /\bby\s*$/i.test(sentence.slice(0, m.index))) {
          if (n !== Math.abs(c.diff)) return false;
          side = null;
          continue;
        }
        /* 앞에 주인이 없으면 같은 마디의 바로 뒤('30 pitches today') */
        const next = all[i + 1];
        const follows = side == null && next && !/[,、]/.test(sentence.slice((m.index ?? 0) + m[0].length, next.index)) ? (next.groups!.now ? 'now' : next.groups!.before ? 'before' : null) : null;
        if (!valueOf(side ?? follows).includes(n)) return false;
      }
    }
  }
  return true;
}

/** 앱이 센 합계와 견준 결과 — 이 답에서 pitch_totals 를 읽었을 때 */
export type TotalsClaim = { now: Totals; before: Totals | null; compare: TotalsCompare | null; /** 그 합계를 이룬 기록 — 날별 · 종류별 내역을 맞춰 본다 */ rows?: readonly Pick<PitchRow, 'date' | 'type' | 'count'>[] };
const PLAN = /권장|계획|한도|목표|까지만|\b(?:limit|plan|cap|up to|goal)\b|上限|予定|目安/i;
const RESTED = /안\s*던졌|던지지\s*않았|쉬었|쉰\s*거|\b(?:didn't|did not|haven't) (?:throw|thrown|pitch)|\b(?:rested|took .{0,12}off)\b|投げていません|投げなかった|休んだ/i;
const T_BEFORE = /그\s*(?:앞|전)|앞\s*(?:주|기간)|직전|\b(?:before that|prior|previous|the (?:week|period|month) before)\b|その前/gi;
const T_NOW = /이번|최근|\bthis\b|今/gi;
/*
 * 날별 · 종류별 내역(COACH-V2-5000-R2) — 예전에는 합계와 차이 말고는 모든 수를 막아, '10일 30구, 12일 12구 … 모두 80구'처럼 맞는 내역까지 앱 문장으로
 * 바꿨다. 이제 수마다 앞(영어는 바로 뒤의 on …)의 날 · 종류를 찾아 앱이 읽은 그날 그 종류의 수와 견준다. 날도 종류도 없는 수는, 한 문장에 늘어놓은 것이
 * 날별(또는 기록별) 수와 빠짐없이 같을 때만 받는다.
 */
const WD = [/일요일|\bsun(?:day)?\b|日曜/i, /월요일|\bmon(?:day)?\b|月曜/i, /화요일|\btue(?:s|sday)?\b|火曜/i, /수요일|\bwed(?:nesday)?\b|水曜/i, /목요일|\bthu(?:rs|rsday)?\b|木曜/i, /금요일|\bfri(?:day)?\b|金曜/i, /토요일|\bsat(?:urday)?\b|土曜/i];
const KIND: [string, RegExp][] = [['불펜', /불펜|\bbullpens?\b|\bpens?\b|ブルペン/i], ['캐치볼', /캐치볼|\bcatch\b|キャッチボール/i], ['라이브', /라이브|\blive\b|ライブ/i], ['경기', /경기|시합|\bgames?\b|試合/i]];
const LABEL = new RegExp(
  `(?<md>(?<mk>\\d{1,2})\\s*[월月]\\s*(?<dk>\\d{1,2})\\s*[일日]|\\b(?<me>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+(?<de>\\d{1,2})\\b(?!\\s*pitch)|(?<!\\d)(?<ms>\\d{1,2})/(?<ds>\\d{1,2})(?!\\d))|(?<!\\d)(?<!(?:최근|지난|直近|過去)\\s?)(?<d>\\d{1,2})\\s*(?:일(?!\\s*(?:동안|간|연속|전|뒤))|日(?!\\s*間))|(?<wd>${WD.map((r) => r.source).join('|')})|(?<kind>${KIND.map(([, r]) => r.source).join('|')})`,
  'gi'
);
type Mark = { at: number; end: number; day?: { m: number | null; d: number } | { wd: number }; kind?: string };
const marksIn = (x: string): Mark[] =>
  [...x.matchAll(LABEL)].map((m): Mark => {
    const g = m.groups!, at = m.index ?? 0, end = at + m[0].length;
    if (g.kind) return { at, end, kind: KIND.find(([, r]) => r.test(g.kind))![0] };
    if (g.wd) return { at, end, day: { wd: WD.findIndex((r) => r.test(g.wd)) } };
    const month = g.mk ? Number(g.mk) : g.me ? EN_MON.indexOf(g.me.toLowerCase()) + 1 : g.ms ? Number(g.ms) : null;
    return { at, end, day: { m: month, d: Number(g.dk ?? g.de ?? g.ds ?? g.d) } };
  });
const sameList = (a: readonly number[], b: readonly number[]) => a.length === b.length && [...a].sort((x, y) => x - y).join() === [...b].sort((x, y) => x - y).join();

export function totalsClaimOk(reply: string, c: TotalsClaim): boolean {
  const t = countText(reply).replace(/(\d{1,4})\s+(more|fewer|less)\s+(?=pitch)(pitch(?:es)?)/gi, '$1 $3 $2').replace(/(?:제일|가장)\s*(?:많|적)[가-힣]*|\bthe (?:most|fewest|least)\b|(?:一番|最も)(?:多|少)[ぁ-ん]*/gi, ' ');
  const cmp = c.compare?.comparable ? c.compare : null;
  const known = new Set([c.now.pitches, ...(c.before?.sessions ? [c.before.pitches] : []), ...(cmp ? [Math.abs(cmp.diff)] : [])]);
  const rows = c.rows ?? [];
  const inNow = rows.filter((r) => r.date >= c.now.read.from && r.date <= c.now.read.to);
  const inBefore = c.before ? rows.filter((r) => r.date >= c.before!.read.from && r.date <= c.before!.read.to) : [];
  const sum = (list: typeof rows) => list.reduce((n, r) => n + r.count, 0);
  const lists = [inNow, inBefore].filter((l) => l.length).flatMap((l) => [[...new Set(l.map((r) => r.date))].map((d) => sum(l.filter((r) => r.date === d))), l.map((r) => r.count)]);
  let carried: Mark['day'] | null = null;
  for (const x of sentencesOf(t)) {
    if (PLAN.test(x)) continue;
    const at = (re: RegExp, i: number) => Math.max(-1, ...[...x.slice(0, i).matchAll(re)].map((m) => m.index ?? 0));
    /* '10일 ~ 16일' · '15일까지'는 기간이지 하루가 아니다 */
    const all = marksIn(x);
    const marks = all.filter((m, i) => {
      if (!m.day) return true;
      const next = all[i + 1], prev = all[i - 1];
      const joins = (a: Mark | undefined, b: Mark | undefined) => !!a?.day && !!b?.day && /^\s*(?:~|-|–|〜|부터|에서|から|\bto\b|\bthrough\b)\s*$/i.test(x.slice(a.end, b.at));
      return !joins(m, next) && !joins(prev, m) && !/^\s*(?:까지|まで)/.test(x.slice(m.end));
    });
    const loose: number[] = [];
    let last: Mark['day'] | null = null;
    for (const m of x.matchAll(new RegExp(`(\\d{1,4})\\s*${CU}`, 'gi'))) {
      const v = Number(m[1]), i = m.index ?? 0, rest = x.slice(i + m[0].length);
      if (v === 0 && !c.now.sessions) return false;
      const delta = DELTA.test(rest);
      if (!delta) {
        const after = marks.find((k) => k.at >= i + m[0].length && /^\s*(?:\(?\s*(?:on|in the|in a|in|last|this)\s*(?:on\s+)?|(?:는|은|가|이|が|は)\s*)$/i.test(x.slice(i + m[0].length, k.at)));
        const before = marks.filter((k) => k.end <= i);
        const day: Mark['day'] | null = after?.day ?? before.findLast((k) => k.day)?.day ?? null;
        /* 종류는 같은 날 이름 뒤에 온 것만 — 앞 날의 종류를 다음 날에 붙이지 않는다 */
        const dayAt = before.findLast((k) => k.day)?.at ?? -1;
        const kind = after?.kind ?? before.findLast((k) => k.kind && k.at > dayAt)?.kind ?? null;
        /* 합계라고 한 수 · 이미 아는 합계는 이름표와 상관없이 합계다 */
        const total = known.has(v) && (/(?:합계|합치면|합쳐|모두|총|전부|합해서?|=|合計|全部で|計)[^\d]{0,6}$|\b(?:total(?: of)?|in all|altogether|that’s|that's)\s*$/i.test(x.slice(0, i)) || /^\s*(?:로|で)?\s*(?:in all|in total|altogether|total)\b/i.test(rest));
        if (!total && (day || kind)) {
          const hit = rows.filter((r) => {
            if (kind && r.type !== kind) return false;
            if (!day) return true;
            if ('wd' in day) return new Date(`${r.date}T00:00:00Z`).getUTCDay() === day.wd;
            return Number(r.date.slice(8, 10)) === day.d && (day.m == null || Number(r.date.slice(5, 7)) === day.m);
          });
          last = day;
          if (!day) {
            if (![inNow, inBefore].some((l) => sum(l.filter((r) => r.type === kind)) === v) && !hit.some((r) => r.count === v) && !known.has(v)) return false;
            continue;
          }
          const dates = [...new Set(hit.map((r) => r.date))];
          if (dates.some((d) => sum(hit.filter((r) => r.date === d)) === v)) continue;
          return false;
        }
        /* 앞 문장이 그날 하나를 말했으면 그 이야기가 이어진 것('15일에 제일 많이 던졌어요. 38구예요.') */
        if (!known.has(v) && carried && !marks.length) {
          const d = carried;
          const day1 = rows.filter((r) => ('wd' in d ? new Date(`${r.date}T00:00:00Z`).getUTCDay() === d.wd : Number(r.date.slice(8, 10)) === d.d && (d.m == null || Number(r.date.slice(5, 7)) === d.m)));
          if (day1.length && sum(day1) === v) continue;
        }
      }
      if (!known.has(v)) {
        loose.push(v);
        continue;
      }
      if (!c.before?.sessions || delta) continue;
      /* 숫자 바로 앞의 이름표 — '그 앞'이면 앞 기간, '이번 · 최근'이면 이번 기간의 수여야 한다 */
      const b = at(T_BEFORE, i), n = at(T_NOW, i), cut = at(/보다|\bthan\b|より/gi, i);
      if (Math.max(b, n) < 0 || cut > Math.max(b, n)) continue;
      if (v !== (b > n ? c.before.pitches : c.now.pitches)) return false;
    }
    if (loose.length && !lists.some((l) => l.length > 1 && sameList(loose, l))) return false;
    const days = marks.filter((k) => k.day);
    carried = days.length === 1 ? days[0].day! : last && !days.length ? last : null;
  }
  /* '안 던졌다는 뜻은 아니에요'는 괜찮다 */
  if (!c.now.sessions && sentencesOf(t).some((x) => RESTED.test(x) && !/뜻|\bmean|意味/i.test(x))) return false;
  if (!c.compare) return true;
  if (!pctOk(t, cmp?.pct ?? null)) return false;
  const up = MORE.test(t), down = LESS.test(t);
  /* 견줄 수 없는 기간에 늘었다 · 줄었다고 하지 않는다 */
  if (!cmp) return !(up || down || SAME.test(t));
  return !((up && cmp.diff <= 0) || (down && cmp.diff >= 0) || (SAME.test(t) && cmp.diff !== 0));
}
/** 답에 나온 공 수 — 계획 · 한도를 말하는 문장은 뺀다 */
const countsIn = (reply: string): number[] =>
  sentencesOf(countText(reply)).filter((x) => !PLAN.test(x)).flatMap((x) => [...x.matchAll(new RegExp(`(\\d{1,4})\\s*${CU}`, 'gi'))].map((m) => Number(m[1])));
/** 기록 하나를 연 답 — 공 수를 말했으면 그 기록의 수가 있어야 한다 */
export const openedClaimOk = (reply: string, row: PitchRow): boolean => {
  const said = countsIn(reply);
  return !said.length || said.includes(row.count);
};
/** 고치기 카드를 낸 답 — 카드에 있는 앞 값 · 뒤 값만 */
export const editClaimOk = (reply: string, known: readonly number[]): boolean => countsIn(reply).every((x) => known.includes(x));
export function openedSentence(row: PitchRow, locale: CoachLocale, speech: Speech): string {
  const d = describePitch(row, locale);
  return locale === 'en' ? `${d}.` : locale === 'ja' ? `${d}${speech === 'polite' ? 'です' : 'だよ'}。` : `${d}${speech === 'polite' ? '예요' : '야'}.`;
}
/** 합계 답이 틀렸을 때의 앱 문장 */
export function totalsSentence(c: TotalsClaim, locale: CoachLocale, speech: Speech): string {
  const n = c.now, d = (x: string) => shortDay(x, locale), polite = speech === 'polite';
  const range = `${d(n.read.from)}${locale === 'en' ? ' to ' : ' ~ '}${d(n.read.to)}`;
  const cmp = c.compare?.comparable ? c.compare : null;
  if (locale === 'en') return n.sessions ? `From ${range}: ${pitches(n.pitches, locale)} across ${n.sessions} ${n.sessions === 1 ? 'session' : 'sessions'}.${cmp ? ` The period before was ${pitches(c.before!.pitches, locale)}.` : c.compare ? ' There isn’t enough recorded before that to compare.' : ''}` : `I don’t see a throwing record for ${range}. That doesn’t mean you didn’t throw.`;
  if (locale === 'ja') return n.sessions ? `${range}は記録${n.sessions}件、合計${pitches(n.pitches, locale)}${polite ? 'です' : 'だよ'}。${cmp ? `その前の期間は${pitches(c.before!.pitches, locale)}${polite ? 'でした' : 'だった'}。` : c.compare ? `その前の記録が足りず、比較はでき${polite ? 'ません' : 'ない'}。` : ''}` : `${range}の投球記録は${polite ? 'ありません' : 'ないよ'}。投げていないという意味では${polite ? 'ありません' : 'ないよ'}。`;
  return n.sessions ? `${range} 기록 ${n.sessions}번, 모두 ${pitches(n.pitches, locale)}${polite ? '예요' : '야'}.${cmp ? ` 그 앞 기간은 ${pitches(c.before!.pitches, locale)}${polite ? '였어요' : '였어'}.` : c.compare ? ` 그 앞 기록이 모자라 견줄 수 ${polite ? '없어요' : '없어'}.` : ''}` : `${range}에는 투구 기록이 ${polite ? '없어요' : '없어'}. 안 던졌다는 뜻은 ${polite ? '아니에요' : '아니야'}.`;
}

const LINK = /https?:\/\/|\bwww\.|\bdoi\b|10\.\d{4,}\//i;
/** 해가 붙은 연구 · 지은이 붙은 연구 · '증명됐다' */
const STUDY = /(?:19|20)\d{2}\s*(?:년|年)?\s*(?:의|の|에|に)?[^.。!?]{0,24}(?:연구|논문|研究|論文|study|paper|trial)|(?:study|paper|research|trial)\s+(?:by|from)\s+[A-Z]|\bet al\b/i;
const PROOF = /(?:연구|논문)[^.!?]{0,20}(?:증명|입증)|(?:研究|論文)[^。!?]{0,16}証明|\b(?:studies|research|study|science)\s+(?:has\s+|have\s+)?(?:proves?|proven)\b/i;
export const citationOk = (reply: string): boolean => {
  const t = reply.normalize('NFKC');
  return !(LINK.test(t) || STUDY.test(t) || PROOF.test(t));
};
const NO_SOURCE: Record<CoachLocale, Record<Speech, string>> = {
  ko: { polite: '그 내용은 확인한 자료가 없어서 단정해서 말하지 않을게요.', casual: '그건 확인한 자료가 없어서 단정해서 말하지 않을게.' },
  en: { polite: 'I don’t have a checked source for that, so I won’t state it as fact.', casual: 'I don’t have a checked source for that, so I won’t call it a fact.' },
  ja: { polite: 'それは確認した資料がないため、断定はしません。', casual: 'それは確認した資料がないから、断定はしないよ。' },
};
/** 지어낸 출처가 든 문장만 빼고, 빠진 자리에 확인한 자료가 없다고 적는다. 바꿀 것이 없으면 그대로 */
export function dropUnsourced(reply: string, locale: CoachLocale, speech: Speech): string {
  if (citationOk(reply)) return reply;
  /* 주소 안의 점에서 자르지 않는다 — 문장 끝은 마침표 뒤가 빈칸이거나 끝일 때 */
  const kept = reply.split('\n').map((p) => p.split(/(?<=[.!?])\s+|(?<=[。！？])/).filter((x) => x && citationOk(x)).join(' ')).filter((p) => p.trim());
  return [...kept, NO_SOURCE[locale][speech]].join('\n');
}

/*
 * 읽지 않은 변화 숫자(COACH-V2-5000-R2 14번) — 기록을 읽지 않고도 '구속이 5km/h 올랐다'처럼 말하면 앱 문장으로 바꾼다. 이 선수의 지난 변화를 단정한
 * 문장(올랐다 · 늘었다 · 떨어졌다)의 속도 · 무게 · 비율만 본다: 그 숫자가 이번에 모델이 받은 글(맥락 · 도구 결과 · 대화)에 있거나 같은 단위 두 숫자의 차이면
 * 둔다. '평균 3km쯤 올라요' 같은 일반 설명(현재형)은 보지 않는다. 기록이 하나도 없는 계정에서 기록한 횟수를 말하는 문장도 바꾼다.
 */
const CHANGED = /(?:올랐|올라갔|늘었|빨라졌|좋아졌|떨어졌|줄었|느려졌)|\b(?:is|are|was|were|has|have|went|gone|you[’']re)\b[^.!?]{0,24}\b(?:up|down|faster|slower|heavier)\b|\b(?:increased|improved|gained|dropped|decreased|jumped)\b|(?:上が|伸び|増え|速くな|良くな|下が|落ち|減)(?:っ|り|ま|た|て)/i;
const UNIT: readonly [string, RegExp][] = [
  ['speed', /(\d+(?:\.\d+)?)\s*(?:km\/h|kph|킬로|キロ)|(?:시속|時速)\s*(\d+(?:\.\d+)?)/gi],
  ['mph', /(\d+(?:\.\d+)?)\s*(?:mph|마일|マイル)/gi],
  ['weight', /(\d+(?:\.\d+)?)\s*(?:kg|lbs?|pounds?|킬로그램|파운드|キログラム|ポンド)/gi],
  ['percent', /(\d+(?:\.\d+)?)\s*(?:%|퍼센트|percent|パーセント)/gi],
];
const unitNumbers = (t: string) => new Map(UNIT.map(([k, re]) => [k, [...t.matchAll(re)].map((m) => Number(m[1] ?? m[2]))]));
const near = (a: number, b: number, by: number) => Math.abs(a - b) <= by;
const LOGGED = /기록(?:이|은|을)?\s*[^.!?]{0,8}?([1-9]\d*)\s*(?:번|회|개|건)|\blogged\s+(?:\w+\s+)?([1-9]\d*)\b|([1-9]\d*)\s*(?:回|件)[^。]{0,4}記録/i;
export function inventedChange(sentence: string, given: string, noRecords: boolean): boolean {
  const t = sentence.normalize('NFKC');
  if (noRecords && LOGGED.test(t)) return true;
  if (!CHANGED.test(t)) return false;
  const said = unitNumbers(t);
  const had = unitNumbers(given.normalize('NFKC'));
  const pool = (k: string) => [...(had.get(k) ?? []), ...(k === 'mph' ? (had.get('speed') ?? []).map((x) => x * 0.621371) : k === 'speed' ? (had.get('mph') ?? []).map((x) => x / 0.621371) : [])];
  for (const [k, xs] of said) {
    const p = pool(k);
    const by = k === 'mph' || k === 'speed' ? 0.6 : 0.11;
    if (xs.some((x) => !p.some((a) => near(a, x, by) || p.some((b) => near(Math.abs(a - b), x, by) && x > by)))) return true;
  }
  return false;
}
const NO_RECORD_CHANGE: Record<CoachLocale, Record<Speech, string>> = {
  ko: { polite: '기록에서 확인한 변화가 없어서 얼마나 달라졌는지는 말할 수 없어요.', casual: '기록에서 확인한 변화가 없어서 얼마나 달라졌는지는 말할 수 없어.' },
  en: { polite: 'I haven’t confirmed a change in your records, so I can’t say how much is different.', casual: 'I haven’t confirmed a change in your records, so I can’t say how much is different.' },
  ja: { polite: '記録で確認できた変化がないので、どれだけ変わったかは言えません。', casual: '記録で確認できた変化がないから、どれだけ変わったかは言えないよ。' },
};
/** 확인되지 않은 변화가 든 문장을 빼고 확인하지 못했다고 적는다. 그 앞뒤의 숫자 없는 짧은 감탄(근거가 사라진 칭찬)도 함께 뺀다 */
export function dropInventedChange(reply: string, o: { given: string; noRecords: boolean; locale: CoachLocale; speech: Speech }): string {
  const parts = reply.split('\n').map((p) => p.split(/(?<=[.!?])\s+|(?<=[。！？])/).filter(Boolean));
  if (!parts.flat().some((x) => inventedChange(x, o.given, o.noRecords))) return reply;
  const cheer = (x: string) => /[!！]\s*$/.test(x) && !/\d/.test(x) && x.length <= 24;
  const kept = parts.map((p) => p.filter((x) => !inventedChange(x, o.given, o.noRecords) && !cheer(x)).join(' ')).filter((p) => p.trim());
  return [NO_RECORD_CHANGE[o.locale][o.speech], ...kept].join('\n');
}
