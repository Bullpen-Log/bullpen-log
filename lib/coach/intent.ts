import type { PitchPick } from '@/lib/coach/pitch-ref';

/**
 * 이번 말의 뜻(COACH-V2-1216 3 · 4단계) — 모델 글이 아니라 사용자의 이번 말로 정한다(순수 파일, 시험: scripts/coach-v2-selftest.mts).
 * 화면을 저절로 옮겨도 되나 · 되돌아가기인가 · 되돌리기인가 · 앞 제안을 무르는 말인가. 판정은 일부러 좁다(분명한 표지만) — 못 알아보면
 * 저절로 옮기지 않고 [열기] 단추만 남는다. 투수 말의 '몸이 열린다'는 화면 열기가 아니다.
 */
const n = (s: string) => s.normalize('NFKC').replace(/[’‘]/g, "'").trim();

const NO_OPEN = /열지\s*(?:마|말)|(?:보여\s*주|이동하|가)지\s*(?:마|말)|\b(?:don't|do not|dont|without)\s+(?:open|show|go|move|take)|開かないで|見せないで|移動しないで/i;
const HOW_OPEN =
  /(?:어떻게|어디서|어디에서|어디로)\s*[^.?!]{0,16}(?:열|보|들어가|가)|열면\s|열리면|\b(?:how|where)\s+(?:do|can|would|should|to)\b[^.?!]{0,40}\b(?:open|find|see|get)\b|\bwhat\s+happens\s+if\b[^.?!]{0,30}\bopen\b|(?:どうやって|どこで|どこから)[^。？！]{0,16}(?:開|見)/i;
const OPEN_KO = /(?:열어|띄워|켜)\s*(?:줘|주세요|줄래|달라|봐|볼래|$|[.!~])|(?:보여|꺼내)\s*(?:줘|주세요|줄래|달라)|(?:화면|탭|페이지|기록|달력|설정)(?:으로|로)?\s*(?:열기|이동|가자|가\s*줘|가\s*주세요|이동해)|로\s*(?:이동해\s*(?:줘|주세요)?|가자|데려가)/;
const OPEN_EN = /^\s*(?:please\s+|can you\s+|could you\s+|coach,?\s+|hey,?\s+)*(?:open|show|pull up|bring up|go to|take me to|jump to)\b(?!\s+me\s+how)/i;
const OPEN_JA = /(?:を|へ|に)?(?:開いて|開けて|見せて|表示して|移動して)(?!ない)/;

/** 화면 열기 — 'go' 열어 달라 · 'ask' 어떻게 여는지 · 'none' 아님(저절로 옮기지 않는다) */
export function openIntentOf(said: string): 'go' | 'ask' | 'none' {
  const t = n(said);
  if (NO_OPEN.test(t)) return 'none';
  if (HOW_OPEN.test(t)) return 'ask';
  return OPEN_KO.test(t) || OPEN_EN.test(t) || OPEN_JA.test(t) ? 'go' : 'none';
}

const BACK_KO = /(?:보던|있던|하던)\s*(?:데|곳|화면|자리)(?:로|으로)|(?:원래|이전|아까|방금|처음)\s*(?:보던\s*)?(?:화면|자리|탭)(?:으로|로)/;
const BACK_EN = /\b(?:take me back|go back|back to (?:where i was|what i was (?:looking at|doing)|the (?:previous|last) (?:screen|page|view)))\b/i;
const BACK_JA = /(?:さっき|前|元)の(?:画面|ページ|ところ|場所)に(?:戻|もど)/;
/** 되돌아가기(화면) — 저장한 자료는 그대로다 */
export const backIntentOf = (said: string): boolean => {
  const t = n(said);
  return BACK_KO.test(t) || BACK_EN.test(t) || BACK_JA.test(t);
};

const UNDO_KO = /(?:돌려\s*(?:줘|주세요|놔|놓|줄래)|되돌려|원래대로|복원해|(?:고친|바꾼|수정한|저장한|지운|넣은)\s*(?:거|것|걸)\s*(?:다시\s*)?(?:취소|무르|되돌))/;
const UNDO_EN = /\bundo\b|\brevert\b|\bput (?:it|that|them) back\b|\bchange (?:it|that) back\b|\brestore\b/i;
const UNDO_JA = /元に戻(?:して|す)|取り消して|(?:変更|修正|保存)を(?:戻|取り消)|に戻して/;
/** 되돌리기(자료) — 화면 되돌아가기가 먼저 */
export const undoIntentOf = (said: string): boolean => {
  const t = n(said);
  return !backIntentOf(t) && (UNDO_KO.test(t) || UNDO_EN.test(t) || UNDO_JA.test(t));
};

const REVISE_KO = /^(?:아니|아냐|아뇨|잠깐|잠시만|그게\s*아니)|\s말고(?:\s|$)|(?:그만둘|안\s*(?:고칠|바꿀|할)|취소할|됐어|하지\s*마)|취소(?:해|$)/;
const REVISE_EN = /^(?:no|nope|wait|hold on|actually|scratch that|never ?mind|cancel)\b(?!\s+(?:problem|worries|pain))|\binstead of\b|\bnot\s+\d+\b|\bcancel (?:it|that)\b/i;
const REVISE_JA = /^(?:いや|いえ|違う|ちがう|待って|やっぱ)|じゃなくて|ではなく|(?:やめて|キャンセル)/;
/** 앞의 제안을 무르거나 고치는 말 — 아직 누르지 않은 기록 고치기 카드를 무효로 한다 */
export const reviseCueOf = (said: string): boolean => {
  const t = n(said);
  return REVISE_KO.test(t) || REVISE_EN.test(t) || REVISE_JA.test(t);
};

/* ── AI 없이 답할 수 있는 조회(하루 · 월 한도, 장애) ── */
const TYPES: [RegExp, string][] = [
  [/불펜|\bbullpen\b|\bpen\b|ブルペン/i, '불펜'],
  [/라이브|\blive(?:\s*bp)?\b|ライブ/i, '라이브'],
  [/경기|등판|\bgame\b|\bouting\b|\bstart\b|試合|登板/i, '경기'],
  [/캐치볼|\bcatch\b|キャッチボール/i, '캐치볼'],
];
const shift = (d: string, by: number) => new Date(Date.parse(`${d}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
const EN_MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** 말에 적힌 날 — 오늘 · 어제 · 그저께 · 'M월 D일'(가장 가까운 지난 날). 앞날 · 없는 날이면 'bad', 날 말이 없으면 null */
export function saidDay(said: string, today: string): string | 'bad' | null {
  const t = n(said);
  if (/내일|모레|다음\s*주|\btomorrow\b|\bnext\b|明日|あさって|来週/i.test(t)) return 'bad';
  if (/그저께|그제|엊그제|\bday before yesterday\b|一昨日|おととい/i.test(t)) return shift(today, -2);
  if (/어제|\byesterday\b|昨日/i.test(t)) return shift(today, -1);
  if (/오늘|\btoday\b|今日/i.test(t)) return today;
  const k = /(\d{1,2})\s*[월月]\s*(\d{1,2})\s*[일日]/.exec(t);
  const e = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i.exec(t);
  const m = k ? Number(k[1]) : e ? EN_MON.indexOf(e[1].toLowerCase()) + 1 : 0;
  const d = k ? Number(k[2]) : e ? Number(e[2]) : 0;
  if (!m) return null;
  for (const y of [Number(today.slice(0, 4)), Number(today.slice(0, 4)) - 1]) {
    const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (shift(key, 0) === key && key <= today) return key;
  }
  return 'bad';
}

export type OfflineIntent = { do: 'open' | 'read' | 'compare'; pick: PitchPick };
const WHY = /왜|까닭|이유|괜찮|해도\s*돼|추천|어떡|어때|\bwhy\b|\bshould\b|\bis it ok\b|なぜ|どうして|大丈夫/i;
const WRITE = /고쳐|바꿔|수정|지워|삭제|추가|저장|기록해|늘려|줄여|옮겨|\b(?:change|fix|edit|delete|remove|add|save|log|move|set|make)\b|変え|直して|修正|削除|追加|保存/i;
const COMPARE = /(?:그\s*전|전번|지난번|이전|앞)\s*(?:거|것|기록|불펜|경기)?(?:이랑|하고|와|과|보다|에\s*비해)|비교|얼마나\s*(?:달라|차이)|\bcompare\b|\b(?:the )?one before\b|\bprevious (?:one|session)\b|前回と|比べて|比較/i;
const COUNT = /몇\s*(?:구|개|공)|얼마나\s*던졌|\bhow many\b|何球/i;
const LAST = /마지막|최근|지난\s*(?:불펜|경기|라이브|캐치볼)|\b(?:last|latest|most recent)\b|最後|直近|最新/i;

/**
 * 좁은 조회 꼴만 — 열기 · 몇 구였나 · 앞 기록과 견주기. 까닭 · 조언 · 바꾸기가 섞이면 null(코치가 있어야 답할 수 있다).
 * 쓰기는 여기서 만들지 않는다.
 */
export function offlineIntentOf(said: string, today: string): OfflineIntent | null {
  const t = n(said);
  if (t.length > 60 || WHY.test(t) || WRITE.test(t)) return null;
  const day = saidDay(t, today);
  if (day === 'bad') return null;
  const type = TYPES.find(([re]) => re.test(t))?.[1] ?? null;
  const pick: PitchPick | null = day ? { which: 'date', date: day, type } : LAST.test(t) && type ? { which: 'latest', type } : null;
  if (COMPARE.test(t)) return { do: 'compare', pick: pick ?? { which: 'focus' } };
  if (!pick || !type) return null;
  if (openIntentOf(t) === 'go') return { do: 'open', pick };
  return COUNT.test(t) ? { do: 'read', pick } : null;
}
