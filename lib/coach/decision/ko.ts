import {
  asksChange,
  backIntentOf,
  openIntentOf,
  undoIntentOf,
} from '@/lib/coach/intent';
import { painHoldOf, writeHoldOf } from '@/lib/coach/write-hold';
import type { ShortMode } from '@/lib/coach/turn-guide';
import type { WorkoutRoute } from './route';
import type { Signals } from './policy';

// These are routing cues, never facts about the player or an authorization.
export function signalsKo(
  said: string,
  route: WorkoutRoute,
  live: boolean,
  brief?: ShortMode
): Signals {
  const q = said.normalize('NFKC').replace(/\s/g, '');
  const listen =
    brief === 'listen' ||
    /(?:그냥|조언말고|해결책말고)?들어만(?:줘|주|줄)|듣기만해|공감만/.test(q);
  const privateReply =
    listen ||
    /기록(?:은|을)?(?:보지|읽지|조회하지)(?:는)?(?:마|말)|기록(?:은|을)?(?:제외하고|빼고)/.test(
      q
    );
  const checkYesterday =
    /어제/.test(q) &&
    /운동|웨이트|트레이닝/.test(q) &&
    /기록|확인|어제한|어제했던|했는지|했었|안했|했지|뭘했|비교/.test(q) &&
    !/그저께|그제|모레|친구|동생|후배|선배|다른선수|만약|가정|예를|투구기록|운동기록(?:은|을)?빼/.test(
      q
    );
  const comparative =
    /비교|차이|대비|중에서|둘중|이전보다|지난번보다/.test(q) ||
    (/어제|지난주/.test(q) && /오늘|이번주/.test(q));
  const evidence =
    checkYesterday ||
    /운동기록|투구기록|했던운동|했던거|내기록|근거|추천중량|지난번|부하|왜|원리|체크인|기록(?:을|도|까지)?(?:보고|확인|보니|바탕)|어제한|구속|제구|구종|불펜|훈련|메디신볼|쉬었|쉬고|복귀/.test(
      q
    );
  const single = /하나만|한가지|딱하나|1가지만/.test(q);
  const concise = single || /한줄|한문장|짧게|간단히|간략히|요점만/.test(q);
  const navigate = openIntentOf(said) === 'go' || backIntentOf(said);
  const explicitAction =
    asksChange(said) ||
    undoIntentOf(said) ||
    /기억해|잊어줘|기록해|추가해|수정해|등록해|신청해|저장해|그렇게해|적용해|진행해|취소해|제거해|제외해|건너뛰|그만할|프로그램(?:을)?그만둘|목표(?:를|로).{0,30}정해줘|잡아줘|넣어줘|빼줘|옮겨줘/.test(
      q
    );
  const hold =
    !!writeHoldOf(said) ||
    /아직(?:은)?(?:바꾸|변경|저장|적용)지?마|설명만|바꾸면어떻|(?:바꾸|줄이)면뭐|어떨까|조언만/.test(
      q
    );
  const todayWish =
    /^오늘(?:은|운동은?)?.{0,18}(?:코어|회복|하체|상체|파워|근력|전신)(?:위주로|운동을?|로)?하고싶어[.!~]*$/.test(
      q
    );
  const checkin = todayWish || !!painHoldOf(said) || /찌릿|아프|아파|통증/.test(q);
  return {
    listen,
    navigate,
    todayWish,
    checkin,
    brief,
    route,
    live,
    hold,
    explicitAction,
    privateReply,
    checkYesterday,
    comparative,
    evidence,
    single,
    concise,
    corrected: /정정|아니라|말고|그대로|바로전|잘못말|다시말|유지|철회/.test(q),
    mixed:
      /그리고|그런데|근데|동시에|함께|한꺼번|도보고|까지보고|나머지|남은|남기고|유지하고/.test(
        q
      ) || (q.match(/\d+(?:분|kg|회|세트|초)/gi) ?? []).length > 1,
    conflict: /포기|둘다|불가능|충돌|시간이없|못했는데|했는데도|불일치/.test(q),
  };
}
