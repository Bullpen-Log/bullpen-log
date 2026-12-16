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

/** 따옴표 안의 말 · '열어줘라는 말 · 열어줘라고 하면'처럼 남의 말이나 말 자체를 이야기하는 것(COACH-V2-5000-R1 8번) */
const QUOTED = /["“”「『][^"“”」』]*["“”」』]/g;
const ABOUT_WORDS = /(?:줘|주세요|달라|가자)\s*(?:라는|라고|란|이라는|이라고)|(?:달라|달라고|하라)는\s*(?:게|것이?|말이?)?\s*아니|라고\s*(?:말한|한)\s*(?:게|것이?)\s*아니|\b(?:when|if)\s+(?:i|you|someone)\s+(?:say|type|ask)s?\b|\bthe (?:word|phrase)\b|という(?:言葉|意味|の(?:は|が))|と言(?:うと|ったら)/i;
/** 바로 앞 부탁을 거두는 말로 끝남 — 그 말이 문장의 머리일 때만('저장은 하지 마' · '경기 취소해'는 대상이 따로 있다) */
const TAKE_BACK = /(?:^|[,.!?。、]\s*)(?:(?:아니(?:야|다)?|아냐|됐어|그냥|actually|no|やっぱり?)[\s,、]*)*(?:아니(?:야|다)|아냐|됐어|취소(?:해|할게|하자|야)?|그만(?:둬|둘게|해)?|하지\s*마|never ?mind|cancel(?: (?:that|it))?|forget it|scratch that|やめて|いいや|キャンセル)[\s.!。]*$/i;
const NO_MOVE = /(?:화면|탭|페이지)\s*(?:전환|이동|바꾸기)(?:은|는|을)?\s*(?:하지\s*(?:마|말)|말고|없이)|\b(?:don't|do not|without)\s+(?:leav(?:e|ing)|switch(?:ing)?|chang(?:e|ing)\s+(?:the\s+)?(?:screen|page))|画面(?:は|を)(?:変え|移動し|切り替え)ないで/i;
/** 저절로 움직이면 안 되는 말 */
const standsStill = (t: string) => ABOUT_WORDS.test(t) || TAKE_BACK.test(t) || NO_MOVE.test(t);

/** 화면 열기 — 'go' 열어 달라 · 'ask' 어떻게 여는지 · 'none' 아님(저절로 옮기지 않는다) */
export function openIntentOf(said: string): 'go' | 'ask' | 'none' {
  const t = n(said).replace(QUOTED, ' ');
  if (NO_OPEN.test(t) || standsStill(t)) return 'none';
  if (HOW_OPEN.test(t)) return 'ask';
  return OPEN_KO.test(t) || OPEN_EN.test(t) || OPEN_JA.test(t) ? 'go' : 'none';
}

const BACK_KO = /(?:보던|있던|하던)\s*(?:데|곳|화면|자리)(?:로|으로)|(?:원래|이전|아까|방금|처음)\s*(?:보던\s*)?(?:화면|자리|탭)(?:으로|로)/;
const BACK_EN = /\b(?:take me back|go back|back to (?:where i was|what i was (?:looking at|doing)|the (?:previous|last) (?:screen|page|view)))\b/i;
const BACK_JA = /(?:さっき|前|元)の(?:画面|ページ|ところ|場所)に(?:戻|もど)/;
const NO_BACK = /(?:가|돌아가|이동하|바꾸)지\s*(?:는\s*)?(?:마|말|않)|(?:가는|돌아가는)\s*(?:방법|법)|\b(?:don't|do not|dont|never)\s+(?:go|take|move|bring)|\bhow (?:do|can|to)\b|戻(?:ら|さ)ないで|戻り?方|戻る方法/i;
/** 되돌아가기(화면) — 저장한 자료는 그대로다 */
export const backIntentOf = (said: string): boolean => {
  const t = n(said).replace(QUOTED, ' ');
  if (NO_BACK.test(t) || standsStill(t)) return false;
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

/* 값을 고쳐 말함 — '아니 32구' · '35구 말고' */
const REVISE_KO = /^(?:아니|아냐|아뇨|잠깐|잠시만|그게\s*아니)|\d+\s*(?:구|개|공)?\s*(?:말고|아니고|아니라)(?:\s|$)/;
const REVISE_EN = /^(?:no|nope|wait|hold on|actually|scratch that)\b(?!\s+(?:problem|worries|pain))|\binstead of\b|\bnot\s+\d+\b/i;
const REVISE_JA = /^(?:いや|いえ|違う|ちがう|待って|やっぱ)|\d+\s*球?\s*(?:じゃなくて|ではなく)/;
/**
 * 바꾸기를 거두는 말(COACH-V2-5000-R1 3번) — 바꾸는 낱말에 '하지 마 · 안 할 거야 · 보류해 · 하려는 게 아니야'가 붙었거나, 거두는 말로 끝난다.
 * '빼지 말고 세트만 줄여줘'(다른 부탁으로 끝남) · '경기 취소됐어'(사실을 말함)는 아니다.
 */
const CHANGE = '(?:수정|변경|고치|고쳐|바꾸|바꿔|저장|적용|반영|기록|등록|추가|넣|삭제|지우|교체|조정|이동|옮기|복사|정리|설정|종료|건너뛰|줄이|늘리|되돌리|초기화|비우)';
const WITHDRAW_KO = new RegExp(
  `${CHANGE}[가-힣]{0,3}\\s*(?:은|는|을)?\\s*(?:하지|지)\\s*(?:는|도)?\\s*(?:마|말아|않(?:을|아도))(?!고)|${CHANGE}[가-힣]{0,3}\\s*(?:은|는|을)?\\s*안\\s*(?:할|해도|하)|${CHANGE}[가-힣]{0,4}\\s*(?:건|거|것|은|는|을)?\\s*(?:보류|미뤄|나중에\\s*(?:할|하))|${CHANGE}기?(?:하|려)[가-힣]*\\s*(?:게|것이|건)\\s*아니|안\\s*(?:고칠|바꿀)|그대로\\s*(?:둬|두자|둘게|놔둬|해\\s*둬)`
);
const WITHDRAW_EN = /\b(?:don't|do not|dont|no need to)\s+(?:actually\s+)?(?:edit|change|save|apply|update|add|delete|remove|move|fix|log|record)\b|\bleave (?:it|that|them)(?: as (?:it is|is|they are)| alone)?\b|\bkeep it as (?:it )?is\b|\b(?:hold off|put (?:it|that) on hold)\b|^never ?mind\b|^cancel\s*(?:it|that)?\s*(?:please)?[.!]*$/i;
const WITHDRAW_JA = /(?:直さ|変え|変更し|修正し|保存し|追加し|削除し|登録し)ないで|(?:変更|修正|保存)は(?:やめ|しなくて)|そのままで(?:いい|お願い|大丈夫)|保留/;
/** 바꾸지 말라고 거둔 말인가 — 쓰기 카드를 막고(write-hold.ts) 기다리던 제안도 끝낸다 */
export const withdrawsOf = (said: string): boolean => {
  const t = n(said).replace(QUOTED, ' ');
  return TAKE_BACK.test(t) || WITHDRAW_KO.test(t) || WITHDRAW_EN.test(t) || WITHDRAW_JA.test(t);
};
/** 앞의 제안을 무르거나 고치는 말 — 아직 누르지 않은 기록 고치기 카드를 무효로 한다 */
export const reviseCueOf = (said: string): boolean => {
  const t = n(said);
  return REVISE_KO.test(t) || REVISE_EN.test(t) || REVISE_JA.test(t) || withdrawsOf(t);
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

const dayKey = (y: number, m: number, d: number): string | null => {
  const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const at = Date.parse(`${key}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === key ? key : null;
};
/** 하루가 아닌 말 — 최근 7일 · 지난주 · 이번 달 · ~부터 ~까지. 기록 하나로 바꿔 답하지 않는다 */
const SPAN = /(?:최근|지난)\s*\d+\s*(?:일|주|달|개월)|(?:지난|이번|저번)\s*(?:주|달|시즌)|부터|까지|동안|\b(?:last|past|this)\s+(?:(?:\d+|two|three|four|five|six|seven|ten|fourteen|thirty|few|couple of)\s+)?(?:days?|weeks?|months?|season|year)\b|\bsince\b|\bbetween\b|直近\d|先週|今週|先月|今月|から.{0,12}まで/i;

/** 말에 적힌 날 — 오늘 · 어제 · 그저께 · 'M월 D일'(가장 가까운 지난 날) · 해까지 적은 날. 앞날 · 없는 날 · 여러 날 · 기간이면 'bad', 날 말이 없으면 null */
export function saidDay(said: string, today: string): string | 'bad' | null {
  /* '어제 말고 오늘' — 아니라고 한 날은 뺀다 */
  const t = n(said).replace(/(?:오늘|어제|그저께|그제)\s*(?:말고|아니고|이?\s*아니라)/g, ' ').replace(/,?\s*\bnot\s+(?:today|yesterday)\b/gi, ' ').replace(/(?:今日|昨日|おととい|一昨日)\s*(?:ではなく|じゃなくて|でなく)/g, ' ');
  if (SPAN.test(t)) return 'bad';
  if (/내일|모레|다음\s*주|\btomorrow\b|\bnext\b|明日|あさって|来週/i.test(t)) return 'bad';
  const year = Number(today.slice(0, 4));
  const found: (string | null)[] = [];
  const two = /그저께|그제|엊그제|\bday before yesterday\b|一昨日|おととい/gi;
  if (two.test(t)) found.push(shift(today, -2));
  const rest = t.replace(two, ' ');
  if (/어제|\byesterday\b|昨日/i.test(rest)) found.push(shift(today, -1));
  if (/오늘|\btoday\b|今日/i.test(rest)) found.push(today);
  const past = (m: number, d: number, y: number | null): string | null => {
    if (y != null) {
      const k = dayKey(y, m, d);
      return k && k <= today ? k : null;
    }
    for (const at of [year, year - 1]) {
      const k = dayKey(at, m, d);
      if (k && k <= today) return k;
    }
    return null;
  };
  const lastYear = /작년|지난해|\blast year\b|昨年|去年/i.test(t) ? year - 1 : null;
  for (const m of t.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) found.push(past(Number(m[2]), Number(m[3]), Number(m[1])));
  for (const m of t.matchAll(/(?:(\d{4})\s*[년年]\s*)?(\d{1,2})\s*[월月]\s*(\d{1,2})\s*[일日]/g)) found.push(past(Number(m[2]), Number(m[3]), m[1] ? Number(m[1]) : lastYear));
  for (const m of t.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s*(\d{4}))?/gi))
    found.push(past(EN_MON.indexOf(m[1].toLowerCase()) + 1, Number(m[2]), m[3] ? Number(m[3]) : lastYear));
  if (!found.length) return lastYear != null ? 'bad' : null;
  if (found.includes(null) || new Set(found).size > 1) return 'bad';
  return found[0];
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
