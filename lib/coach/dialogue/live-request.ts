import { compoundRequest, type CompoundRequest } from '@/lib/coach/dialogue/compound-request';
import { targetRequest } from '@/lib/coach/dialogue/target-request';
import { durationRequest } from '@/lib/coach/dialogue/duration-request';
import { writeHoldOf, painHoldOf } from '@/lib/coach/write-hold';
import type { CoachLocale } from '@/lib/coach/locale';

export type LiveView = { sessionId: string; exerciseId: string; ready: boolean; setCount: number };
export function liveView(raw: unknown): LiveView | undefined {
  const v = raw as LiveView;
  if (
    !v ||
    typeof v.sessionId !== 'string' ||
    !v.sessionId ||
    v.sessionId.length > 100 ||
    typeof v.exerciseId !== 'string' ||
    !v.exerciseId ||
    v.exerciseId.length > 100 ||
    !Number.isSafeInteger(v.setCount) ||
    v.setCount < 0
  )
    return;
  return { sessionId: v.sessionId, exerciseId: v.exerciseId, setCount: v.setCount, ready: v.ready === true };
}
export function confirmsLive(args: unknown, confirmation: unknown) {
  const a = args as { kind?: string; view?: LiveView };
  if (a?.kind !== 'live') return true;
  const now = liveView((confirmation as { liveWorkout?: unknown })?.liveWorkout);
  return (
    !!now?.ready &&
    now.sessionId === a.view?.sessionId &&
    now.exerciseId === a.view.exerciseId &&
    now.setCount === a.view.setCount
  );
}
type Row = { id: string; title: string };
export function liveIntent(s: string, locale: CoachLocale) {
  return (
    locale === 'ko' &&
    /바꿔|바꾸|조정|변경|설정|맞춰|줄여|줄이|늘려|올려|내려|낮춰|추가|교체|배치|옮겨|빼|넣어|제외|해줘|해\s*줘|해\s*주세요|더\s*할게/.test(
      s
    ) &&
    /운동|바꿔|바꾸|세트|휴식|초|분|kg|키로|킬로|회|순서|추가|교체|대신|바로\s*앞|뒤로|앞으로|옮겨|빼|넣어|제외/i.test(
      s
    ) &&
    !/주간|다음\s*주|내일|일정표|알림|투구\s*기록|메모|되돌려|저장된\s*기록|체크인\s*수정/.test(s)
  );
}
export function liveRequest(
  input: string,
  view: LiveView,
  rows: readonly Row[],
  library: readonly Row[],
  done: ReadonlyMap<string, number>,
  minutes: number
): { request: CompoundRequest } | { refuse: string } {
  const clarify = { refuse: '남은 운동에서 바꿀 종목과 목표를 알려 주세요. 기록한 세트는 그대로예요.' };
  const current = rows.find((r) => r.id === view.exerciseId);
  if (!current || !view.ready)
    return { refuse: '입력한 세트를 먼저 저장하고 동기화가 끝나면 다시 요청해 주세요.' };
  if (painHoldOf(input))
    return { refuse: '우선 운동을 멈추고 오늘 체크인에 통증을 남겨 주세요. 운동은 바꾸지 않았어요.' };
  if (
    writeHoldOf(input) ||
    /바꾸지|하지\s*마|말고는|이미\s*한|기록한|지난|어제|만약|예를\s*들|어때|어떨|하지\s*말|취소|수정한\s*기록/.test(
      input
    )
  )
    return clarify;
  // Without elapsed active time, a total including finished sets is ambiguous.
  if (/(?:총|전체|포함해?서?)\s*\d+\s*분/.test(input))
    return { refuse: '지금부터 운동할 수 있는 시간을 분 단위로 알려 주세요.' };
  // A completed count describes the session, not a new target. Consume the
  // clause only when both the subject and the persisted count agree.
  input = input.normalize('NFKC');
  const completed = input
    .match(
      /^\s*(?:(?:지금|방금|현재|벌써|이미)\s*)?([^.!?,\d]{0,36}?)\s*(?:(?:벌써|이미)\s*)?(\d+|한|두|세|네|다섯|여섯)\s*세트(?:를|까지|는)?\s*(?:했|끝냈|끝났|마쳤|완료했|완료됐|수행했|진행했|해뒀)(?:어요|어|습니다|고|는데|으니|으니까|지만|고요)?[.,!\s]*(?:앞으로\s*)?((?:남은|나머지)\s*(?:세트|것만|거만|만).*?)$/i
    );
  if (completed) {
    const who = completed[1].replace(/\s/g, '').replace(/(?:은|는|을|를)$/, '');
    const matches = who
      ? rows.filter((r) => r.title.replace(/\s/g, '').endsWith(who))
      : [current];
    const count =
      Number(completed[2]) ||
      ['', '한', '두', '세', '네', '다섯', '여섯'].indexOf(completed[2]);
    if (
      matches.length !== 1 ||
      matches[0].id !== current.id ||
      count < 1 ||
      done.get(current.id) !== count
    )
      return {
        refuse:
          '말씀하신 종목과 완료한 세트 수가 운동 기록과 일치하는지 확인해 주세요. 목표는 그대로예요.',
      };
    input = completed[3].replace(/^(남은|나머지)\s*(?:것|거)?만(?=\s*(?:\d|휴식|무게|중량|횟수))/, '남은 세트만');
  } else if (
    /세트.{0,9}(?:했|끝|마쳤|완료|수행했|진행했|해뒀|해놨|해놓|채웠|했음|마무리)/.test(input) ||
    // A number before a remaining-work clause must never become a target
    // just because the completion wording is new or misspelled.
    /(?:\d+|한|두|세|네|다섯|여섯)\s*세트[\s\S]*?(?:나머지|남은\s*세트)/.test(input)
  ) return clarify;
  let text = input
    .normalize('NFKC')
    .replace(
      /^\s*(?:남은|나머지)\s*세트(?:들)?(?:는|은|를|만)?(?=\s*(?:\d|휴식|무게|중량|횟수))/g,
      current.title + ' '
    )
    .replace(/(?:지금|현재|이)\s*(?:하는\s*)?(?:운동|종목)(?!\s*시간)/g, current.title)
    .replace(/(?:지금부터|이제부터|운동\s*중인데|운동\s*중이야)[,.]?\s*/g, '')
    .replace(/남은\s*운동(?:시간)?(?:을|은|만|이)?/g, '오늘 운동 ')
    .replace(/(?:남은|나머지)\s*세트(?:들)?(?:는|은|를|만)?/g, ' ')
    .replace(/총\s*(?=\d+\s*세트)/g, '');
  // A remaining count is translated to a total only for one unambiguous
  // exercise, and never for a compound instruction with a different subject.
  const more = text
    .replace(/[.。]\s*그렇게\s*바꿔\s*줘[.!]?$/, '')
    .match(
      /^(.*?)\s*(?:앞으로|남은|남은건|이제)?\s*(\d+)\s*세트(?:만)?\s*더\s*(?:할게|할래|하게\s*해\s*줘|해\s*줘)(?:요)?[.!]?\s*$/
    );
  if (more) {
    const who = more[1].replace(/\s/g, '').replace(/(?:은|는|을|를)$/, '');
    const hit = who ? rows.filter((x) => x.title.replace(/\s/g, '').endsWith(who)) : [current];
    if (hit.length !== 1 || Number(more[2]) < 1) return clarify;
    text = hit[0].title + ' ' + ((done.get(hit[0].id) ?? 0) + Number(more[2])) + '세트로 바꿔줘';
  }
  if (
    /남은\s*\d+\s*세트|앞으로\s*\d+\s*세트|세트\s*더|첫\s*세트|마지막\s*세트만|\d+\s*번째|방금\s*한/.test(
      text
    )
  )
    return clarify;
  const bundle = compoundRequest(text, rows, minutes, 'ko', library, true);
  if (bundle) return bundle;
  if (
    /추가|교체|대신|순서|옮겨|배치|빼|제외|넣어/.test(text) &&
    !/(?:한|두|\d+)\s*세트\s*(?:추가|빼)/.test(text)
  )
    return clarify;
  const individual = targetRequest(text, rows, 'ko');
  if (individual) return { request: { targets: [individual], keep: [], remove: [] } };
  const duration = durationRequest(text, minutes, 'ko');
  if (!duration || individual === null) return clarify;
  return { request: { targets: [], keep: [], remove: [], minutes: duration } };
}
