import type { CoachAiWorkout } from '@/lib/coach/ai-prompt';
import { termKey } from '@/lib/coach/report-context';
import { practiceContextKo } from '@/lib/coach/dialogue/ko-pitch';
import { painHoldOf } from '@/lib/coach/write-hold';
import type { Line } from '@/lib/coach/pitch-grounding';

// A stated percentage is not a measured exertion score. A question about
// another percentage doesn't replace the player's last confirmed choice.
export function practiceQuestionKo(said: string, history: readonly Line[]) {
  const q = termKey(said);
  if (
    !/(?:%|퍼센트|강도|세기|힘)/.test(q) ||
    !/만약|가정|이라면|라면|면어|던지면|던진다면|해보면|달리|바꿔보|다르게|어때|어떨|비교|몇점/.test(
      q
    ) ||
    /기록해|정정|변경해|저장해|적용해|등록해|목표로정|다른얘기|동생|후배|친구|남의|성공률|확률|스트라이크율|퍼센타일|제구율|분포율|구속|근력|스쿼트|중량|세트|웨이트|경기|다쳤|찌릿|피로|아프|통증|부상|진료|재활|수술|연투|몇구|던져도|회복|쉬어|휴식/.test(
      q
    ) ||
    painHoldOf(said)
  )
    return;
  const practice = practiceContextKo(history);
  if (!practice && !/불펜|피칭|제구|투구|던지면|던진다면/.test(q)) return;
  const percent = /\d+(?:%|퍼센트)/.test(q);
  if (!percent && !(practice && /강도만|힘만|세기만/.test(q))) return;
  return { practice, percent };
}

type Practice = NonNullable<ReturnType<typeof practiceQuestionKo>>;
export function effortHint({ practice, percent }: Practice) {
  const goal = practice
    ? '선수가 정한 연습은 ' +
      practice.pitch +
      ' ' +
      practice.aim +
      (practice.effort == null
        ? '이다. 강도는 미정이다.'
        : ' ' + practice.effort + '%다.')
    : '';
  return (
    goal +
    (percent
      ? ' 질문의 비율은 가정이다. 희망 비율을 체감 강도 점수와 대소 비교하거나 환산하지 않는다. 이 값으로 투구 부하와 다음 날 일정을 계산하지 않는다.'
      : '') +
    ' 구종과 코스를 같은 조건으로 두고 힘만 달리했을 때 빗나간 방향이나 공이 모인 범위를 비교하는 이유를 짧게 설명한다. 새 목표로 등록하지 않는다.'
  );
}
export function verifyEffortKo(info: Practice, text: string, casual: boolean) {
  const a = termKey(text);
  const compare =
    /빗나|모이|퍼지|흩어|벗어|분포|오차|쏠리/.test(a) &&
    /같은|그대로|고정|두고|유지|한곳/.test(a);
  const mixed =
    /범위.{0,12}(?:밖|넘|높|벗어|안에|포함|이상|이내|초과)|(?:넘|벗어|높|초과).{0,8}범위|점만점에?\d|[0-9]+[~〜-]\d+|\d+\/10|다음날|내일|[0-9]구|[0-9]점(?:에|이|정도|으)/.test(
      a
    );
  if (
    compare &&
    !mixed &&
    (!info.percent || /환산|척도|직접비교|바로비교|다른기준|다른값/.test(a))
  )
    return text;
  const base = info.practice;
  const goal = base ? base.pitch + ' ' + base.aim + ' 코스' : '구종과 목표 코스';
  const scale = info.percent
    ? casual
      ? '던지려는 힘의 비율만으로는 앱의 체감 강도가 몇 점인지 알 수 없어. '
      : '던지려는 힘의 비율만으로는 앱의 체감 강도가 몇 점인지 알 수 없어요. '
    : '';
  return (
    scale +
    goal +
    (casual
      ? '는 그대로 두고 힘만 달리하면, 어느 강도에서 공이 더 잘 모이는지 볼 수 있어. 목표에서 빗나간 방향과 퍼진 범위를 비교해 봐.'
      : '는 그대로 두고 힘만 달리하면, 어느 강도에서 공이 더 잘 모이는지 볼 수 있어요. 목표에서 빗나간 방향과 퍼진 범위를 비교해 보세요.')
  );
}

type Completed = { title: string; amount: string };
export function oneActionKo(
  said: string,
  history: readonly Line[],
  workout: CoachAiWorkout | undefined,
  yesterday: Completed[] | undefined,
  casual: boolean
) {
  const q = termKey(said);
  if (
    workout?.kind !== 'plan' ||
    !/(?:한가지|하나만|한개만|1가지만)/.test(q) ||
    !/추천|골라|선택|행동|할일|준비|뭘|제안/.test(q) ||
    /통증|부상|아프|피로|불편|재활|수술|경기|팔꿈치|어깨|구속|불펜|투구|공던|호흡|기술|다른사람|친구|후배|중량|제외|빼고|대신|교체|코어|본운동|종목중|상체만|하체만/.test(
      q
    ) ||
    painHoldOf(said)
  )
    return;
  const last = termKey(history.filter((x) => x.role === 'user').at(-1)?.text ?? '');
  if (/통증|아프|찌릿|피로|부상|수술|재활|다쳤|불편/.test(last) || painHoldOf(last))
    return;
  const compare =
    /어제/.test(q) &&
    /기록|했던운동|운동/.test(q) &&
    /오늘/.test(q) &&
    /비교|대조/.test(q);
  const directStart =
    !last &&
    /^(?:오늘)?(?:운동|훈련|웨이트|트레이닝)(?:을)?(?:시작하기|시작|들어가기)?(?:직전|전)(?:에)?(?:할일|할거|준비동작|준비운동)(?:딱)?(?:하나만|한가지만)(?:골라|추천해|알려)(?:줘|주세요)?[.!?]*$/.test(
      q
    );
  const start =
    directStart ||
    (/연습전|운동전|훈련전|시작전|직전|시작할/.test(q) &&
      /운동|웨이트|하체|상체|트레이닝/.test(last));
  if (!compare && !start) return;
  const items = workout.groups.flatMap((g) => g.items);
  const firstGroup = workout.groups[0];
  if (
    !firstGroup ||
    !/가동성|준비운동|워밍업/.test(termKey(firstGroup.label)) ||
    items.some((x) => x.done)
  )
    return;
  const first = firstGroup.items[0];
  if (!first?.name) return;
  let reason = '';
  if (compare) {
    // Compare only one unambiguous completed exercise to its own prescription.
    // Never infer a recommended weight or a completed set from the other side.
    if (!yesterday || yesterday.length !== 1) return;
    const done = yesterday[0];
    const same = items.filter((i) => i.name === done.title);
    if (same.length !== 1 || !done.amount || !same[0].rx) return;
    const today = same[0].rx.match(/\d+\s*세트(?:\s*[×x]\s*\d+\s*(?:회|초))?/i)?.[0];
    if (!today) return;
    reason =
      done.title +
      ' 기준으로 어제 기록은 ' +
      done.amount +
      ', 오늘 계획은 ' +
      today +
      (casual ? '야. ' : '예요. ');
  }
  const fallback =
    reason +
    '오늘은 ' +
    first.name +
    (casual ? ' 동작 하나로 시작해 봐.' : ' 동작 하나로 시작해 보세요.');
  return {
    fallback,
    first: first.name,
    directStart,
    compare,
    hint:
      '오늘 목록 맨 앞의 준비 동작 한 개만 권한다. 나머지 동작이나 후속 지시는 넣지 않는다. 확인된 비교와 첫 동작은 다음과 같다. ' +
      fallback,
  };
}

export function enforceOneKo(
  one: NonNullable<ReturnType<typeof oneActionKo>>,
  text: string
) {
  const a = termKey(text);
  // A single start cue can be read from the plan. Keep any stop instruction
  // intact even when the model invents an explanation of the target area.
  if (
    one.directStart &&
    a.includes(termKey(one.first)) &&
    !/[.!?]\s|\n|본운동|그리고|다음|이후|각각|체크인/.test(text.trim())
  )
    return text;
  if (one.directStart && !a.includes(termKey(one.first))) {
    const lines = text.trim().split(/(?<=[.!?])\s+/);
    const stop = lines.at(-1);
    if (
      stop &&
      lines.length > 1 &&
      /멈추|중단/.test(stop) &&
      /본운동|준비동작|시작전/.test(a) &&
      !/통증|부상|찌릿|아프|멈추|중단|의사|위험|재활|어지|불편|피로|무리|쉬어|하지마|금지|병원|진료|대신|제외/.test(
        termKey(lines.slice(0, -1).join(' '))
      )
    )
      return one.fallback + ' ' + stop;
  }
  if (
    /찌릿|진료|의료|병원|부상|중단|멈추|위험|통증이있|아프면|수술|재활|하지마|쉬세요/.test(
      a
    )
  )
    return text;
  if (
    one.compare ||
    !a.includes(termKey(one.first)) ||
    /그리고|다음|이후|각각|각[0-9]|두가지|두동작|뒤에|해보고|끝나면|본운동|체크인|하고나|한뒤|먼저하고|두개|그뒤|해보시고/.test(
      a
    ) ||
    text.trim().split(/(?<=[.!?])\s+|\n+/).length > 1 ||
    /[,·]|와\s|과\s|하고\s/.test(text)
  )
    return one.fallback;
  return text;
}

// The daily load aggregate can contain an inferred percentage. Only quote a
// single raw entry, never a derived value or a sum of multiple sessions.
export type RawThrowKo = { date: string; pitchCount: number; effortPct: number | null };
export function pitchUnitsComparisonKo(
  said: string,
  latest: RawThrowKo | undefined,
  plan: import('@/lib/coach/ai-prompt').CoachAiContext['pitchPlan'],
  casual: boolean
) {
  const q = termKey(said);
  if (
    !latest ||
    !plan ||
    plan === 'no-consent' ||
    plan.stop ||
    !plan.throwing ||
    plan.outing === 'game' ||
    !/지난번|직전|마지막/.test(q) ||
    !/던진|투구|피칭/.test(q) ||
    !q.includes('오늘') ||
    !q.includes('계획') ||
    !/비교|차이/.test(q) ||
    !/강도|세기/.test(q) ||
    !/단위|척도/.test(q) ||
    /친구|후배|동생|다른|대신|예시|가정|만약|불펜|경기|캐치볼|변경|늘려|덜어|저장|취소|지워|제외|말고|쓰지|보지|통증|피로|부상|아프|아파|찌릿|연투|휴식|회복|던져도|괜찮|어깨|팔꿈치|구속|구종|지난주|이번주|지난달|[0-9]/.test(
      q
    ) ||
    painHoldOf(said)
  )
    return null;
  const { min, max, minIntensity: lo, maxIntensity: hi } = plan;
  const { pitchCount: n, effortPct: pct, date } = latest;
  if (
    min == null ||
    max == null ||
    lo == null ||
    hi == null ||
    min < 1 ||
    min > max ||
    lo < 1 ||
    hi > 10 ||
    lo > hi ||
    (plan.cap != null && max > plan.cap) ||
    n <= 0 ||
    pct == null ||
    pct < 0 ||
    pct > 100
  )
    return null;
  const range = (a: number, b: number) => (a === b ? String(a) : a + '~' + b);
  const diff =
    n > max
      ? '지난번보다 적어'
      : n < min
        ? '지난번보다 많아'
        : '지난번 공 수가 오늘 범위 안에 있어';
  return (
    date +
    ' 기록은 ' +
    n +
    '구, 강도 ' +
    pct +
    '%' +
    (casual ? '야.' : '예요.') +
    '\n오늘 계획은 ' +
    range(min, max) +
    '구, 강도 ' +
    range(lo, hi) +
    '/10' +
    (casual ? '이야. ' : '이에요. ') +
    diff +
    (casual ? '.' : '요.') +
    '\n강도는 기록과 계획의 단위가 달라서 퍼센트를 10점 척도로 바로 환산할 수 없' +
    (casual ? '어.' : '어요.')
  );
}
