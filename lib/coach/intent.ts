import type { CardReceipt } from '@/lib/coach/card';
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
/** 바로 앞 부탁을 거두는 말로 끝남 — 그 말이 문장의 머리일 때만('저장은 하지 마' · '경기 취소해줘'는 대상이 따로 있다) */
const TAKE_BACK =
  /(?:^|[,.!?。、…]\s*)(?:(?:아니(?:야|다)?|아냐|아|음|됐어|그냥|이제|oh|ah|hmm|no|nah|actually|on second thought|いや|いえ|うーん)[\s,、.…]*)*(?:아니(?:야|다)|아냐|됐어요?|됐고|필요\s*없어요?|취소(?:해\s*(?:줘|주세요)?|할게요?|하자|야)?|그\s*(?:카드|제안|수정|거)(?:는|은)?\s*취소(?:해\s*(?:줘|주세요)?|할게)?|그만(?:둬|둘게|해)?|관둬|관두자|말자|하지\s*(?:마(?:세요)?|말자)|안\s*(?:할래요?|할게요?|해도?\s*돼요?|해요?)|(?:그대로\s*|내버려\s*|그냥\s*)?(?:놔둬|놔두자|놔둘게|냅둬|둬|둘래)(?:요)?|never ?mind|cancel(?: (?:that|it))?(?: please)?|forget (?:it|about it)|scratch that|stop|not now|no thanks|skip it|don't(?: (?:do|bother)(?: (?:that|it|with it))?)?|leave (?:it|that)(?: alone| as is| as it is)?|やっぱりい+(?:です|や|よ)?|やっぱり(?:やめ(?:て|ます|る|とく|ておく)?|そのまま(?:に|で)?(?:して|いい|お願い)?)|やめ(?:て|ます|る|とく|ておく)(?:ください)?|いいや|いりません|いらない|そのままに(?:して|しておいて)|キャンセル(?:して|します)?(?:ください)?)[\s.!。~]*$/i;
const NO_MOVE = /(?:화면|탭|페이지)\s*(?:전환|이동|바꾸기)(?:은|는|을)?\s*(?:하지\s*(?:마|말)|말고|없이)|\b(?:don't|do not|without)\s+(?:leav(?:e|ing)|switch(?:ing)?|chang(?:e|ing)\s+(?:the\s+)?(?:screen|page))|画面(?:は|を)(?:変え|移動し|切り替え)ないで/i;
/** 몸이 열린다 · 일찍 연다 — 투구 동작 이야기이지 화면이 아니다. 그 말만 지우고 나머지로 본다('어깨가 빨리 열려. 영상 열어줘'는 여는 부탁이다) */
const BODY_OPEN =
  /(?:어깨|골반|상체|하체|몸통|몸|가슴)(?:이|가|을|를)\s*(?:(?:너무|좀|자꾸|계속|일찍|빨리|먼저|조금|덜|더)\s*)*열[가-힣]*(?:\s*(?:줘야|줘|주세요))?|\bopen(?:ing)?\s+(?:up\s+)?(?:my\s+|the\s+)?(?:shoulders?|hips?|front side|trunk)\b|(?:肩|腰|体|骨盤|胸)(?:が|を)[^。？]{0,6}開[ぁ-ん]*/gi;
/** 저절로 움직이면 안 되는 말 */
const standsStill = (t: string) => ABOUT_WORDS.test(t) || TAKE_BACK.test(t) || NO_MOVE.test(t);

/** 간접적인 열기 부탁은 화면·기록을 지목한 경우에만. “얼마나 늘었는지 보고 싶어”는 수치 질문이다. */
const SEE_SCREEN = /(?:화면|탭|페이지|달력|캘린더|영상\s*비교|비교\s*영상|내\s*영상|기록|불펜|통계|분석|리포트|보고서|설정|알림함|프로필|고객센터|라이브러리|메커니즘|암케어|체크인|오늘\s*운동)(?:을|를|도|이|가|으로|로|은|는)?\s*(?:좀\s*)?(?:보고|열고|가고|이동하고|들어가고)\s*싶(?:어(?:요)?|습니다|다|은데요?)[.!?~\s]*$/;
const POLITE_OPEN = /(?:열어|보여|띄워|켜|데려가|이동해)\s*(?:주면\s*좋겠(?:어(?:요)?|습니다|다)|주시면\s*좋겠(?:어요|습니다)|(?:줄|주실)\s*수\s*(?:있(?:어(?:요)?|나(?:요)?|을까(?:요)?|습니까)|없을까(?:요)?)|주실래요?|주겠어(?:요)?|줘요)[.!?~\s]*$/;
const SEE_EN = /^(?:please\s+)?(?:i(?:'d| would) like to|i want to|can i|could i|let me)\s+(?:see|view|open|go to|look at)\s+(?!(?:how|why|what|whether|if|when|where)\b).*(?:screen|page|tab|calendar|video comparison|my videos|stats|statistics|settings|log|report|library|profile|notifications|bullpen)[.!?\s]*$/i;
const SEE_JA = /(?:画面|カレンダー|動画比較|映像の比較|マイ動画|記録|統計|分析|レポート|設定|通知|プロフィール|ライブラリ)(?:を|が|に)?(?:見たい|開きたい|移動したい)(?:です)?[。!?\s]*$/;

/** 화면 열기 — 'go' 열어 달라 · 'ask' 어떻게 여는지 · 'none' 아님(저절로 옮기지 않는다) */
export function openIntentOf(said: string): 'go' | 'ask' | 'none' {
  const t = n(said).replace(QUOTED, ' ').replace(BODY_OPEN, ' ');
  if (NO_OPEN.test(t) || standsStill(t)) return 'none';
  if (HOW_OPEN.test(t) || /(?:여는|열어\s*주는|들어가는|보는)\s*(?:법|방법)|\bhow to (?:open|find|see)\b|開き方/i.test(t)) return 'ask';
  if (SEE_SCREEN.test(t) || POLITE_OPEN.test(t) || SEE_EN.test(t) || SEE_JA.test(t)) return 'go';
  return OPEN_KO.test(t) || OPEN_EN.test(t) || OPEN_JA.test(t) ? 'go' : 'none';
}

/** 한 가지 사실만 묻는 말. 일정 변경·화면 이동·투구 조언이 섞이면 원래 도구 판정에 맡긴다. */
export function readOnlyQuestion(said: string): 'agenda' | 'pitchHelp' | null {
  const t = n(said).toLowerCase().replace(/[.!?。~]+$/, '').trim();
  const compact = t.replace(/\s+/g, '');
  if (/^(?:(?:달력|캘린더|화면)(?:은|는|을|를)?(?:열지마(?:세요)?|열지말고|열지않고|안열고)[,.]*)?오늘(?:의)?(?:일정|스케줄)(?:만|을|은)?(?:좀)?(?:말해|알려|읽어)(?:줘요?|주세요|줄래요?|주실래요?)$/.test(compact)
    || /^오늘(?:의)?(?:일정|스케줄)(?:은|이)?(?:뭐야|뭐예요|어떻게돼요?|뭐있어|뭐가있어)$/.test(compact)
    || /^(?:(?:don't open|without opening) (?:the )?calendar[.,]? )?(?:(?:just )?(?:tell me|read) (?:my )?(?:schedule for today|today's schedule)|what(?:'s| is) on my (?:schedule|calendar) today)$/.test(t)
    || /^(?:カレンダーを開かずに[、,]?)?今日の(?:予定|スケジュール)(?:だけ)?を?教えて(?:ください)?$/.test(compact)) return 'agenda';
  if (/^(?:투구|피칭)(?:기록|수)(?:의)?(?:수정|변경)?(?:을|를|은|는)?(?:어떻게(?:되돌려|복원해|되돌리면돼|되돌릴수있어|되돌릴수있나)요?|(?:되돌리는|복원하는)(?:법|방법)(?:을)?(?:알려(?:줘요?|주세요))?)$/.test(compact)
    || /^how (?:do|can) i (?:undo|revert|restore) (?:my |a |the )?(?:last )?(?:(?:edit|change) to (?:my )?)?pitch(?:ing)? (?:count|log|record)(?: edit| change)?$/.test(t)
    || /^投球(?:記録|数)(?:の変更)?を?(?:どうやって元に戻すの|元に戻す方法(?:は|を教えて(?:ください)?)?)$/.test(compact)) return 'pitchHelp';
  return null;
}

const BACK_KO = /(?:보던|있던|하던)\s*(?:데|곳|화면|자리)(?:로|으로)|(?:원래|이전|아까|방금|처음)\s*(?:보던\s*)?(?:화면|자리|탭)(?:으로|로)/;
const BACK_EN = /\b(?:take me back|go back(?!\s+to\s+(?!(?:the|my|where|what|that)\b))|back to (?:where i was|what i was (?:looking at|doing)|the (?:previous|last) (?:screen|page|view)))\b/i;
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

/** 되돌릴 대상을 명시했으면 그 종류만 허용한다. 모르는 대상이나 여러 대상은 최근 변경으로 대신하지 않는다. */
const UNDO_TARGETS: readonly [CardReceipt['domain'], RegExp][] = [
  ['throw_plan', /(?:등판|불펜|투구|던지는)\s*(?:계획|예정|답)|\b(?:outing|throwing|bullpen|pitching) plan\b|(?:登板|投球)予定/i],
  ['pitch', /(?:투구|피칭|불펜|경기|캐치볼|라이브)\s*(?:기록|수|개수|강도|종류)|공\s*개수|\d+\s*구(?!속)|\b(?:pitch(?:ing)?|bullpen|throwing) (?:count|log|record|effort|session)s?\b|投球(?:記録|数|強度)|球数/i],
  ['calendar', /달력|캘린더|일정|\b(?:calendar|schedule|event)\b|カレンダー|スケジュール/i],
  ['level', /웨이트\s*경력|운동\s*경력|\btraining level\b|筋トレ歴/i],
  ['equipment', /장비|기구|\bequipment\b|器具/i],
  ['goal', /목표|\bgoal\b|目標/i],
  ['program', /프로그램|\bprogram\b|プログラム/i],
  ['today', /오늘\s*(?:운동|훈련|트레이닝)|\btoday(?:'s)? (?:training|workout)\b|今日の(?:練習|トレーニング)/i],
  ['week', /(?:이번\s*주|주간)\s*(?:운동|훈련|계획)|\b(?:weekly|this week's) plan\b|(?:週間|今週の)計画/i],
];

const GENERIC_UNDO = /^(?:(?:(?:방금|아까|마지막|직전|그\s*앞의|이전|그|좀|다시|원래대로|수정한|바꾼|고친|적용한|저장한|변경한|변경|수정|내용|거|걸|것|도|을|를|한\s*번\s*더)\s*)*(?:(?:되)?돌려\s*(?:줘요?|주세요|놔|줄래요?)?|복원해\s*줘|취소해\s*줘|원래대로)|(?:please\s+)?(?:undo|revert)(?:\s+(?:that|it|my|the|last|previous|change|edit|one|again|please))*|put it back(?: to what it was)?|(?:さっきの|直前の|前の)?(?:変更|修正|保存|数字)?を?(?:元に戻して|取り消して)(?:ください)?)$/i;

export function undoMatches(said: string, domain: CardReceipt['domain']): boolean {
  const t = n(said).replace(/[\s.!?。~]+$/, '');
  if (!undoIntentOf(t) || ABOUT_WORDS.test(t) || /어떻게|방법|하지\s*마|말고|되돌리지|모두|전부|한꺼번에|\b(?:how|don't|never|not|all|both)\b|戻さない|戻し方|全部/i.test(t)) return false;
  if (GENERIC_UNDO.test(t)) return true;
  const targets = UNDO_TARGETS.filter(([, re]) => re.test(t));
  return targets.length === 1 && targets[0][0] === domain;
}

const VERB_NOUN = '(?:수정|변경|정정|추가|삭제|저장|기록|입력|등록|적용|이동|취소|해제|복사|설정|종료|조정|교체|정리|초기화|반영|연기)';
const ASK_KO = new RegExp(
  `(?:${VERB_NOUN}\\s*(?:을|를)?\\s*해?|고쳐|바꿔|바꾸어|지워|넣어|옮겨|줄여|늘려|빼|더해|맞춰|올려|내려|낮춰|미뤄|건너뛰어|돌려|되돌려|꺼|켜|바로잡아|적어|남겨|잡아|로\\s*해)\\s*(?:줘|주세요|주라|줄래|주실래|주시|줄\\s*수|달라|놔|둬|부탁)|(?:고치|수정하|바꾸|변경하|정정하|지우|옮기)(?:자(?:$|[\\s.!])|고\\s*싶|려고|고파)|(?:${VERB_NOUN}|고쳐|바꿔|고침)\\s*(?:해|할게|바람|부탁(?:해요?|드려요|드립니다|합니다)?)?[\\s.!~]*$|\\d\\s*(?:구|개)?\\s*(?:으로|로)\\s*(?:요|부탁(?:해요?|드려요|드립니다|합니다)?)?[\\s.!~]*$`,
  'g'
);
const ASK_EN =
  /(?:^|[,;:.!?]\s*|\b(?:and|then|so|just|please|also|ok|okay|yeah|yes)\s+|\b(?:can|could|would|will)\s+(?:you|u)\s+(?:please\s+|just\s+)?|\b(?:i(?:'d| would)?\s+(?:want|like|need)(?:\s+you)?\s+to|i'd like to|let's|let me)\s+)(?:change|edit|fix|set|make|update|correct|switch|bump|raise|lower|increase|decrease|reduce|put|save|log|record|mark|turn|add|delete|remove|move|skip|cancel|undo|revert|restore)\b/gi;
const ASK_JA = /(?:直し|変え|変更し|修正し|訂正し|にし|入れ|増やし|減らし|足し|記録し|保存し|消し|削除し|移し|戻し|追加し|キャンセルし|取り消し|短くし)て(?!も|から|は|い(?!ただ)|ある|き)(?:ください|くれ|ほしい|もらえ|もらい|いただ|おいて|ね|よ)?|(?:直し|変え|変更し|修正し)たい|お願い(?:します)?/g;
/** 무엇을 바꿔 달라고 부탁하는 말이 있나 — 마지막 부탁의 자리(없으면 -1). '~라고 했어' · '~라는 말'처럼 옮긴 말은 아니다 */
export function askAt(said: string): number {
  const t = n(said).replace(QUOTED, (q) => ' '.repeat(q.length));
  let at = -1;
  for (const re of [ASK_KO, ASK_EN, ASK_JA])
    for (const m of t.matchAll(re)) {
      const i = m.index ?? 0;
      if (/^\s*(?:라는|라고|란|이라는|이라고|という|と言)/.test(t.slice(i + m[0].length))) continue;
      at = Math.max(at, i);
    }
  return at;
}
export const asksChange = (said: string): boolean => askAt(said) >= 0;

/* 값을 고쳐 말함 — '아니 32구' · '35구 말고' */
const REVISE_KO = /^(?:아니|아냐|아뇨|잠깐|잠시만|그게\s*아니)|\d+\s*(?:구|개|공)?\s*(?:말고|아니고|아니라)(?:\s|$)/;
const REVISE_EN = /^(?:no|nope|wait|hold on|actually|scratch that)\b(?!\s+(?:problem|worries|pain))|\binstead of\b|\bnot\s+\d+\b/i;
const REVISE_JA = /^(?:いや|いえ|違う|ちがう|待って|やっぱ)|\d+\s*球?\s*(?:じゃなくて|ではなく)/;
/**
 * 바꾸기를 거두는 말(COACH-V2-5000-R1 3번) — 바꾸는 낱말에 '하지 마 · 안 할 거야 · 보류해 · 하려는 게 아니야'가 붙었거나, 거두는 말로 끝난다.
 * '빼지 말고 세트만 줄여줘'(다른 부탁으로 끝남) · '경기 취소됐어'(사실을 말함)는 아니다.
 */
const CHANGE = '(?:해제|해지|끄|끌|켜|켤|중단|수정|변경|고치|고쳐|바꾸|바꿔|저장|적용|반영|기록|등록|추가|넣|삭제|지우|교체|조정|이동|옮기|복사|정리|설정|종료|건너뛰|줄이|늘리|되돌리|초기화|비우)';
const WITHDRAW_KO = new RegExp(
  `${CHANGE}[가-힣]{0,3}\\s*(?:은|는|을)?\\s*(?:하지|지)\\s*(?:는|도)?\\s*(?:마|말아|않(?:을|아도))(?!고)|${CHANGE}[가-힣]{0,3}\\s*(?:은|는|을)?\\s*안\\s*(?:할|해도|하)|${CHANGE}[가-힣]{0,4}\\s*(?:건|거|것|은|는|을)?\\s*(?:보류|미뤄|나중에\\s*(?:할|하))|${CHANGE}기?(?:하|려)[가-힣]*\\s*(?:게|것이|건)\\s*아니|안\\s*(?:고칠|바꿀|고쳐도|바꿔도|지워도|옮겨도|넣어도)|그대로\\s*(?:둬|두자|둘게|놔둬|해\\s*둬)`
);
const WITHDRAW_EN = /\b(?:don't|do not|dont|no need to)\s+(?:actually\s+)?(?:edit|change|save|apply|update|add|delete|remove|move|fix|log|record)\b|\bleave (?:it|that|them)(?: as (?:it is|is|they are)| alone)?(?=[\s.!]*$|[,.!])|\bkeep it as (?:it )?is\b|\b(?:hold off|put (?:it|that) on hold)\b|^never ?mind\b/i;
const WITHDRAW_JA = /(?:直さ|変え|変更し|修正し|保存し|追加し|削除し|登録し)ないで|(?:変更|修正|保存)は(?:やめ|しなくて)|そのままで(?:いい|お願い|大丈夫)|保留/;
const lastIndexOf = (t: string, re: RegExp): number => {
  let at = -1;
  for (const m of t.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`))) at = m.index ?? at;
  return at;
};
/**
 * 바꾸지 말라고 거둔 말인가 — 쓰기 카드를 막고(write-hold.ts) 기다리던 제안도 끝낸다. 묻는 문장('정리운동 안 해도 돼?')은 거둔 것이 아니고,
 * 그 뒤에 다시 부탁했으면('메모는 바꾸지 말고 32구로 고쳐줘' · '그대로 둬. 아니, 32구로 고쳐줘') 마지막 부탁이 이긴다
 */
export const withdrawsOf = (said: string): boolean => {
  const t = n(said).replace(QUOTED, (q) => ' '.repeat(q.length));
  if (TAKE_BACK.test(t)) return true;
  const told = t.replace(/[^.!?。？\n]*[?？]/g, (q) => ' '.repeat(q.length));
  const at = Math.max(lastIndexOf(told, WITHDRAW_KO), lastIndexOf(told, WITHDRAW_EN), lastIndexOf(told, WITHDRAW_JA));
  return at >= 0 && askAt(t) <= at;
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

const WEEKDAY: [RegExp, (w: string) => number][] = [
  [/([일월화수목금토])요일/g, (w) => '일월화수목금토'.indexOf(w)],
  [/\b(sun|mon|tues|wednes|thurs|fri|satur)day\b/gi, (w) => ['sun', 'mon', 'tues', 'wednes', 'thurs', 'fri', 'satur'].indexOf(w.toLowerCase())],
  [/([日月火水木金土])曜/g, (w) => '日月火水木金土'.indexOf(w)],
];
const weekdayOfKey = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
/**
 * 말이 가리킨 날들(고치기 · 열기의 대상 확인) — none 날 말이 없음 · unclear 하루로 정해지지 않음(여러 날 · 기간 · 앞날 · 없는 날) ·
 * day 그 기록의 날이 맞는지 보는 함수. 요일은 가장 가까운 지난 그 요일(지난주라고 했으면 지난주의), '15일'은 그 날짜의 날
 */
export function saidDays(said: string, today: string): { kind: 'none' } | { kind: 'unclear' } | { kind: 'day'; fits: (date: string) => boolean } {
  const t = n(said).replace(QUOTED, ' ');
  const checks: ((date: string) => boolean)[] = [];
  const ago = /(\d{1,3})\s*(?:일\s*전|日前)|\b(\d{1,3}|a|one|two|three|four|five|six|seven)\s+days?\s+ago\b/i.exec(t);
  const words = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
  if (ago) {
    const k = ago[1] ?? ago[2];
    const back = /^\d/.test(k) ? Number(k) : k === 'a' ? 1 : words.indexOf(k.toLowerCase());
    checks.push((d) => d === shift(today, -back));
  }
  if (/일주일\s*전|\ba week ago\b|一週間前/i.test(t)) checks.push((d) => d === shift(today, -7));
  const rest = t.replace(/\d{1,3}\s*(?:일\s*전|日前)/g, ' ');
  const monday = shift(today, -((weekdayOfKey(today) + 6) % 7));
  const lastWeek = /지난\s*주|저번\s*주|\blast week\b|先週/i.test(rest);
  const inLast = (d: string) => d >= shift(monday, -7) && d < monday;
  for (const [re, num] of WEEKDAY)
    for (const m of rest.matchAll(re)) {
      const w = num(m[1]);
      const recent = shift(today, -((weekdayOfKey(today) - w + 7) % 7));
      /* 'last Monday' 는 이번 주 것 · 지난주 것 둘 다로 쓴다 */
      const loose = /\blast\s+\w+day\b/i.test(rest);
      checks.push((d) => (lastWeek ? weekdayOfKey(d) === w && inLast(d) : d === recent || (loose && d === shift(recent, -7))));
    }
  const named = checks.length > 0;
  if (lastWeek && !named) checks.push(inLast);
  else if (/이번\s*주|\bthis week\b|今週/i.test(rest) && !named) checks.push((d) => d >= monday && d <= today);
  const day = saidDay(rest.replace(/지난\s*주|저번\s*주|이번\s*주|\b(?:last|this) week\b|先週|今週/gi, ' '), today);
  if (day === 'bad') return { kind: 'unclear' };
  if (day) checks.push((d) => d === day);
  else {
    const only = [...rest.matchAll(/(?<![\d월月]\s?)(?<!최근\s?|지난\s?)(\d{1,2})\s*[일日](?!\s*(?:동안|간|연속|뒤|후|차|間|後)|\d)/g)].map((m) => Number(m[1]));
    if (new Set(only).size > 1) return { kind: 'unclear' };
    if (only.length) checks.push((d) => Number(d.slice(8, 10)) === only[0]);
  }
  return checks.length ? { kind: 'day', fits: (d) => checks.every((f) => f(d)) } : { kind: 'none' };
}

export type OfflineIntent = { do: 'open' | 'read' | 'compare'; pick: PitchPick };
const WHY = /왜|까닭|이유|괜찮|해도\s*돼|추천|어떡|어때|\bwhy\b|\bshould\b|\bis it ok\b|なぜ|どうして|大丈夫/i;
const WRITE = /고쳐|바꿔|수정|지워|삭제|추가|저장|기록해|늘려|줄여|옮겨|\b(?:change|fix|edit|delete|remove|add|save|log|move|set|make)\b|変え|直して|修正|削除|追加|保存/i;
const COMPARE = /(?:그\s*전|전번|지난번|이전|앞)\s*(?:거|것|기록|불펜|경기)?(?:이랑|하고|와|과|보다|에\s*비해)|비교|얼마나\s*(?:달라|차이)|\bcompare\b|\b(?:the )?one before\b|\bprevious (?:one|session)\b|前回と|比べて|比較/i;
const COUNT = /몇\s*(?:구|공)|몇\s*개[^.?!]{0,6}던|얼마나\s*던졌|\bhow many\b|何球/i;
/** 투구 수가 아닌 것을 묻거나 가리키는 기록이 둘이라 앱 규칙으로 답할 수 없다 */
const OTHER_COUNT = /삼진|볼넷|안타|이닝|strike ?outs?|walks?|\bhits?\b|innings?|\bruns?\b|三振|四球|安打|\bbefore last\b|지지난|저저번|전전/i;
const LAST = /마지막|최근|지난\s*(?:불펜|경기|라이브|캐치볼)|\b(?:last|latest|most recent)\b|最後|直近|最新/i;

/**
 * 좁은 조회 꼴만 — 열기 · 몇 구였나 · 앞 기록과 견주기. 까닭 · 조언 · 바꾸기가 섞이면 null(코치가 있어야 답할 수 있다).
 * 쓰기는 여기서 만들지 않는다.
 */
export function offlineIntentOf(said: string, today: string): OfflineIntent | null {
  const t = n(said);
  if (t.length > 60 || WHY.test(t) || WRITE.test(t) || OTHER_COUNT.test(t)) return null;
  const day = saidDay(t, today);
  if (day === 'bad') return null;
  const types = TYPES.filter(([re]) => re.test(t)).map(([, k]) => k);
  if (types.length > 1) return null;
  const type = types[0] ?? null;
  const pick: PitchPick | null = day ? { which: 'date', date: day, type } : LAST.test(t) && type ? { which: 'latest', type } : null;
  if (COMPARE.test(t)) return { do: 'compare', pick: pick ?? { which: 'focus' } };
  if (!pick || !type) return null;
  if (openIntentOf(t) === 'go') return { do: 'open', pick };
  return COUNT.test(t) ? { do: 'read', pick } : null;
}
