import { youthThrowingBreakKo } from '@/lib/coach/notes';
import { gameRestDays, dailyPitchCap } from '@/lib/report/plan';
import { termKey } from '@/lib/coach/report-context';
import type { Line } from '@/lib/coach/pitch-grounding';

const userTurns = (history: readonly Line[]) =>
  history
    .filter((x) => x.role === 'user')
    .slice(-4)
    .map((x) => termKey(x.text));
const healthWords =
  /아프|아픈|아파|찌릿|통증|피곤|피로|다쳤|부상|재활|수술|진료|복귀허가/;

// A minimum for the stated example, never a clearance or a change to a log.
export function gameMinimumKo(
  said: string,
  history: readonly Line[],
  profile: number | null,
  casual: boolean
) {
  if (/\d[.,~\-]\d|\d+구\s*(?:~|에서|부터)\s*\d+구/.test(said)) return null;
  const q = termKey(said);
  if (
    profile != null &&
    profile < 19 &&
    /1년|연간|일년/.test(q) &&
    /쉬|휴식/.test(q) &&
    /같은|기준|차이/.test(q) &&
    !healthWords.test(q) &&
    userTurns(history)
      .slice(-1)
      .some((s) => /경기|등판/.test(s) && /\d+구/.test(s))
  ) {
    return (
      (casual
        ? '경기 뒤 며칠 쉬는 것과 한 해 동안 던지기를 쉬는 기간은 별개야. '
        : '경기 뒤 며칠 쉬는 것과 한 해 동안 던지기를 쉬는 기간은 별개예요. ') +
      youthThrowingBreakKo(casual)
    );
  }
  if (
    !/며칠|몇일|일쉬|쉬어야|최소휴식|줄여도|줄일수|이틀|사흘|나흘/.test(q) ||
    /개월|연간|1년|불펜|캐치볼|주간|저장|바꿔|수정|기록해|평균|합쳐|총합|연투/.test(
      q
    ) ||
    healthWords.test(q)
  )
    return null;
  const prior = userTurns(history).reverse();
  const follow =
    !/경기|등판/.test(q) &&
    /같은나이|그럼|체감|강도|였다면|이고|이라면|똑같이|그때/.test(q);
  const prev =
    follow &&
    prior
      .slice(0, 2)
      .find((s) => /경기|등판/.test(s) && s.match(/\d+구/g)?.length === 1);
  if (!prev && !/경기|등판/.test(q)) return null;
  if (
    prev &&
    prior
      .slice(0, prior.indexOf(prev) + 1)
      .some((s) => healthWords.test(s) || /불펜|캐치볼/.test(s))
  )
    return null;
  const ages = [...q.matchAll(/(?:^|\D)(\d{1,2})(?:세(?!트)|살)/g)];
  const sibling = /동생|친구|아이|아들|딸|후배|선배|다른선수/.test(q);
  if (ages.length > 1 || (sibling && !ages.length)) return null;
  const age = Number(
    ages[0]?.[1] ??
      (prev ? prev.match(/(\d{1,2})(?:세|살)/)?.[1] : undefined) ??
      profile
  );
  const counts = [...q.matchAll(/(\d+)구(?!째|속|종)/g)];
  if (
    age < 7 ||
    age > 18 ||
    counts.length > 1 ||
    /\d[~\-〜]\d|\d구(?:이상|미만|이하|넘게)/.test(q)
  )
    return null;
  const count = Number(counts[0]?.[1] ?? (prev && prev.match(/(\d+)구/)?.[1]));
  if (!count || count > 500) return null;
  const days = gameRestDays(count, age);
  const cap = dailyPitchCap(age);
  if (!days) return null;
  const label =
    age >= 17 && count >= 76 && count <= 80 ? '싱커의 더 엄격한 기준으로 ' : '';
  const extra =
    cap && count > cap
      ? casual
        ? ' 하루 권장 상한을 넘겼으니 보호자와 지도자에게도 알려 줘.'
        : ' 하루 권장 상한을 넘겼으니 보호자와 지도자에게도 알려 주세요.'
      : '';
  return (
    `만 ${age}세가 경기에서 ${count}구를 던졌다면 ${label}다음 날부터 최소 ${days}일은 등판을 쉬` +
    (casual
      ? '어. 체감 강도가 낮아도 실제로 던진 공 수는 그대로라서 휴식을 줄이면 안 돼. 대회 규정이나 의료진의 지시가 더 길면 그걸 따라.'
      : '세요. 체감 강도가 낮아도 실제로 던진 공 수는 그대로라서 휴식을 줄이면 안 돼요. 대회 규정이나 의료진의 지시가 더 길면 그 기준을 따르세요.') +
    extra
  );
}

// Topic is inferred from the user's own recent statements. Raw dialogue is
// never interpolated into a system message. A named new exercise ends the topic.
export function followUpKo(said: string, history: readonly Line[]) {
  const q = termKey(said);
  const turns = userTurns(history);
  const recent = turns.slice(-2);
  const medicine = /메디(?:신|슨)볼/;
  const switchTopic =
    /불펜|실제투구|야구공|다른운동|다른얘기|스쿼트|벤치|데드리프트|런지|프레스|랏풀|캐치볼|오늘일정|기록해|조정해|저장해/;
  let med = false;
  for (const s of recent) {
    if (switchTopic.test(s)) med = false;
    else if (medicine.test(s)) med = true;
  }
  const ball =
    med &&
    !switchTopic.test(q) &&
    !healthWords.test(q) &&
    /공이|느려|무겁|무거|속도|다음세트|이번세트|던지|던질|그럼.{0,8}확인/.test(q);
  const returnLift =
    recent.some((s) => /쉬었|쉬고|복귀|쉰|공백/.test(s)) &&
    /무게|중량|절반|반으로|첫주/.test(q);
  const noWeight =
    [...recent, q].some((s) =>
      /(?:추천(?:무게|값|중량)|중량|무게).{0,10}(?:비어|없|안떠|표시가안|안보|없이)/.test(
        s
      )
    ) && /무게|중량|추천값|첫세트/.test(q);
  const explainLoad =
    !healthWords.test(q) &&
    !/설정해|바꿔|바꾸고|수정해|등록해|저장해/.test(q) &&
    (noWeight || returnLift) &&
    /어떻게|뭘보고|뭘기준|정해야|충분|안전|어떤기준|해도돼|괜찮|고를/.test(q);
  const hints: string[] = [];
  if (ball)
    hints.push(
      '이 질문의 공과 세트는 직전에 말한 회전 메디신볼 훈련이다. 야구공, 투구 기록이나 오늘의 웨이트로 바꾸지 않는다. 속도가 떨어지면 피로와 공 무게를 구분해 같은 조건에서 휴식 뒤 첫 시도의 회전과 공 속도를 비교한다. 한 가지만 물으면 메디신볼에서 관찰할 한 가지만 답한다.'
    );
  if (explainLoad)
    hints.push(
      '복귀 후 첫 무게를 정하는 방법을 묻는다. 오늘의 추천 kg은 확인되지 않았다. 앱 추천값이나 임의의 비율을 기준으로 삼으라고 하지 않는다. 무게와 세트·반복이 합쳐진 운동량, 가벼운 준비 세트에서 자세와 여유를 확인할 방법을 알려 준다. 부상 후면 의료진 복귀 기준이 먼저다.'
    );
  if (/덤벨/.test(q) && /대체|대신/.test(q) && /설명|뭐가/.test(q))
    hints.push(
      '운동 대안을 물었다. 구체적인 동작 이름 하나와 기존 운동과 비교한 이유를 알려 주되 변경하지 않는다.'
    );
  if (/제구|컨트롤/.test(q) && /강도|퍼센트|%/.test(q))
    hints.push(
      '제구 연습은 정해진 강도가 없다. 목표와 강도를 동시에 바꾸면 무엇 때문에 빗나갔는지 구분하기 어렵다는 이유와 한 가지씩 비교하는 방법을 짚어 준다.'
    );
  if (/예로든|예를든|가정이/.test(turns.at(-1) ?? '') && /실제|뭘먹|내가/.test(q))
    hints.push(
      '선수가 예시라고 정정했다. 가정을 실제 기록으로 말하지 말고 확인할 수 없는 항목만 분명히 짚는다.'
    );
  return { ball, explainLoad, hints };
}

// Only a single immediately preceding lookup of a visible exercise can
// disambiguate a short target edit. Run the normal target parser afterwards.
export function priorTargetKo(
  said: string,
  history: readonly Line[],
  rows: readonly { title: string }[]
) {
  const q = termKey(said);
  if (/[?？]|\d[.,]\d/.test(said)) return said;
  if (
    !/^(?:그럼|그러면|오늘만|그운동|그종목|그거|은|는|만|횟수는두고|무게는두고|세트는두고|휴식은두고)*(?:휴식(?:시간)?(?:은|을)?)?\d+(?:세트|회|초)(?:로|으로|씩|만|에)*(?:줄여|낮춰|늘려|바꿔|조정해|맞춰)(?:줘|주세요|줘요)?$/.test(
      q
    )
  )
    return said;
  const prev = userTurns(history).at(-1) ?? '';
  if (
    !/몇세트|몇회|몇초|세트수|횟수|휴식시간/.test(prev) ||
    /비교|어제|예를|지난|가정|만약|다른|내일|교체|대신|아니|말고|제외|통증|아파|친구|주간|프로그램/.test(
      prev
    )
  )
    return said;
  const hits = rows.filter((r) => prev.includes(termKey(r.title)));
  if (
    hits.length !== 1 ||
    /스쿼트|런지|벤치|프레스|풀업|로우|덤벨|바벨|컬|그리고|또는/.test(
      prev.replace(termKey(hits[0].title), '')
    )
  )
    return said;
  return hits[0].title + ' ' + said;
}

export function durationExplanationKo(said: string, base: number) {
  const q = termKey(said);
  if (
    !/오늘|운동/.test(q) ||
    !/설명만|바꾸지말고|적용하지말고|어떻게줄/.test(q) ||
    !/줄이|줄일|줄여|단축|줄인/.test(q) ||
    /휴식|세트|워밍업|투구|주간|내일|[~\-]|통증|아프|재활|피로|부상/.test(q)
  )
    return null;
  const targets = [...q.matchAll(/(\d+)분/g)]
    .map((m) => Number(m[1]))
    .filter((n) => n !== base);
  return targets.length === 1 && targets[0] > 0 && targets[0] < base
    ? targets[0]
    : null;
}

/** Validate coaching advice only. Never rewrite a confirmation, clinical
 * restriction or a request to save. */
export function verifyAdviceKo(
  follow: ReturnType<typeof followUpKo>,
  said: string,
  text: string,
  casual: boolean
) {
  const q = termKey(said);
  const a = termKey(text);
  if (
    healthWords.test(q) ||
    /진단|부상으로|즉시중단|치료중|수술후|처방|저장했|바꿨어|카드|기록했/.test(a)
  )
    return text;
  // One pre-practice action. Do not trim medical advice or other safety conditions.
  if (
    /다음(?:불펜|훈련|연습)/.test(q) &&
    /행동|해볼일|할일/.test(q) &&
    /하나만|한가지/.test(q) &&
    !/기록해|부상|통증|멈추|의료|진료|다치|중단|몸상태가|위험|피로|지치|불편|아프|주의|하지마|마세요/.test(
      a
    ) &&
    /불펜|포수|스트라이크|미트/.test(a)
  ) {
    if (
      (/전에/.test(q) && !/훈련전에|불펜전에|연습전에/.test(a)) ||
      /체크인|그다음|훈련뒤|훈련후|메모해|기록기준/.test(a)
    )
      return casual
        ? '다음 훈련 전에 첫 공을 보낼 곳 한 군데를 정해 봐. 결과 걱정이 올라올 때 그 지점에 다시 집중하기 쉬워져.'
        : '다음 훈련 전에 첫 공을 보낼 곳 한 군데를 정해 보세요. 결과 걱정이 올라올 때 그 지점에 다시 집중하기 쉬워져요.';
  }
  if (follow.explainLoad) {
    const absent =
      /(?:추천|앱|목록|정해진|그값).{0,48}(?:시작하|시작해|기준으로|기준으론|따라|따르|맞춰|맞추|그대로써|정하면)/.test(
        a
      );
    const ratio = /절반|반으로|50%/.test(q);
    if (
      absent ||
      (ratio && !/세트|반복|총량|운동량/.test(a)) ||
      (!ratio && !/자세|여유|준비세트|빈봉|가볍|가벼/.test(a))
    ) {
      const opening = ratio
        ? casual
          ? '무게를 절반으로 줄여도 세트와 반복이 많으면 전체 운동량은 클 수 있어. '
          : '무게를 절반으로 줄여도 세트와 반복이 많으면 전체 운동량은 클 수 있어요. '
        : casual
          ? '추천값이 없어도 준비 세트로 시작점을 찾을 수 있어. '
          : '추천값이 없어도 준비 세트로 시작점을 찾을 수 있어요. ';
      return (
        opening +
        (casual
          ? '단순히 쉬었다면 가벼운 무게로 준비 세트를 해 봐. 자세가 흐트러지지 않고 몇 회 더 할 여유가 있는 무게에서 시작하고 첫날은 세트 수도 줄여. 부상이나 질병 뒤라면 의료진이 정한 복귀 기준을 먼저 따라.'
          : '단순히 쉬었다면 가벼운 무게로 준비 세트를 해 보세요. 자세가 흐트러지지 않고 몇 회 더 할 여유가 있는 무게에서 시작하고 첫날은 세트 수도 줄이세요. 부상이나 질병 뒤라면 의료진이 정한 복귀 기준을 먼저 따르세요.')
      );
    }
  }
  if (
    follow.ball &&
    !/아파|아프|통증|부상|진료|중단/.test(a) &&
    (/야구공|불펜|투구기록|구속기록|스쿼트|허리가둥글/.test(a) ||
      !/메디(?:신|슨)볼|회전|공의?속도|몸통|공이느려/.test(a))
  ) {
    if (/하나만|한가지/.test(q))
      return casual
        ? '메디신볼을 놓을 때까지 몸통 회전이 끊기지 않는지만 봐.'
        : '메디신볼을 놓을 때까지 몸통 회전이 끊기지 않는지만 보세요.';
    if (/무거|무겁|느려/.test(q))
      return casual
        ? '메디신볼 속도가 떨어진 건 무게뿐 아니라 피로 때문일 수도 있어. 더 무겁게 바꾸기 전에 충분히 쉬고 같은 공으로 첫 시도와 속도를 비교해 봐.'
        : '메디신볼 속도가 떨어진 건 무게뿐 아니라 피로 때문일 수도 있어요. 더 무겁게 바꾸기 전에 충분히 쉬고 같은 공으로 첫 시도와 속도를 비교해 보세요.';
  }
  return text;
}

/** A hypothetical meal is not evidence that a food was actually eaten. */
export function exampleRecallKo(
  said: string,
  history: readonly Line[],
  casual: boolean
) {
  const q = termKey(said);
  if (
    !/(?:뭘|무엇을|어떤음식을)먹었/.test(q) ||
    !/알아|기억|말해줘|알려/.test(q) ||
    /기록해|저장|통증|아파|구토|알레르기|병원|약물|진료/.test(q)
  )
    return null;
  const turns = userTurns(history);
  if (
    !turns.slice(-2).some((t) => /예로든|예시|예를들어|가정으로/.test(t)) ||
    turns.some(
      (t) =>
        /먹었|섭취했|마셨어|먹은건|먹은게/.test(t) && !/아니|안돼|말한게아니/.test(t)
    )
  )
    return null;
  return casual
    ? '예로 든 음식만으로는 실제로 뭘 먹었는지 알 수 없어.'
    : '예로 든 음식만으로는 실제로 뭘 드셨는지 알 수 없어요.';
}
