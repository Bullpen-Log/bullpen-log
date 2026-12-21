import { effortHint, practiceQuestionKo, verifyEffortKo } from '@/lib/coach/decision/advice-ko';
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

// The chat can be newer than the saved plan. Never write to the log or clear
// a player to pitch. Resolve a relative date only within the same calendar day.
export function recentGameStopKo(
  said: string, history: readonly (Line & { spokenOn: string })[],
  today: string, profile: number | null, casual: boolean
): string | null {
  const q = termKey(said);
  const ask = /던져|던질|던지|투구|등판|피칭|불펜|캐치볼|연투|몇구|공몇개|또해도|오늘은|오늘도|쉬어|쉬면|쉬는|휴식/;
  const symptoms = q.replace(/통증(?:은|이)?없(?:어|고|는데|지만|습니다|어요|었어)?/g, '');
  if ((!ask.test(q) && !/\d+(구|개)(였|야|했|던|$)/.test(q)) || /통증|아프|아파|찌릿|부상|수술|재활|연간|1년|한해/.test(symptoms)) return null;
  const date = /그저께|엊그제|그제|어제|어젠|전날|이틀전|사흘전|나흘전|(?<!\d)[1-4]일전/;
  const game = /경기|등판|시합|실전|게임|선발|구원|마무리로/;
  const prior = history.filter(l => l.role === 'user').at(-1);
  const carry = !date.test(q) && !game.test(q) && prior?.spokenOn === today &&
    /^(?:그럼|그러면|근데|그래도|오늘|지금|내일|또|다시|몇구|공몇개|던져도)/.test(q);
  const raw = carry ? prior.text + ' ' + said : said;
  const text = termKey(raw);
  const when = text.match(date)?.[0];
  if (!when || !game.test(text) || /친구|동생|아들|딸|선배|후배|상대투수|안던졌|던지지않|경기가아니|등판안|가정|예를들/.test(text)) return null;
  const ages = [...text.matchAll(/(?:^|\D)(\d{1,2})(?:세(?!트)|살)/g)];
  const age = Number(ages[0]?.[1] ?? profile);
  const youth = (age >= 7 && age <= 18) || (profile != null && profile < 19);
  if (!youth) return null;
  const clarify = casual
    ? '지금은 다시 던지지 말고, 만 나이와 경기에서 던진 날짜별 공 수를 먼저 확인해 줘. 불펜과 몸풀기는 따로 알려 줘.'
    : '지금은 다시 던지지 말고, 만 나이와 경기에서 던진 날짜별 공 수를 먼저 확인해 주세요. 불펜과 몸풀기는 따로 알려 주세요.';
  // A proposed count for today is not part of yesterday's outing.
  const past = text.replace(/(오늘|내일|지금)(?:은|도|만)?.*$/, '');
  const outing = date.test(past) && game.test(past) ? past : text;
  const counts = [...outing.matchAll(/(\d+)(?:구(?!째|속|종)|개)/g)];
  const elapsed = /어제|어젠|전날/.test(when) ? 1 : /그제|그저께|이틀/.test(when) ? 2 :
    when === '사흘전' ? 3 : when === '나흘전' ? 4 : Number(when[0]);
  const count = Number(counts[0]?.[1]);
  if (age > 18 || age < 7 || (profile != null && profile < 19 && age !== profile) || ages.length > 1 || counts.length !== 1 || !count || count > 500 ||
      /\d\s*[.,~〜–-]\s*\d/.test(raw) || /\d+(구|개)(정도|쯤|이상|미만|넘|안팎|가량|이하)|합쳐|총합|아니라|정정/.test(text) ||
      /불펜|캐치볼|몸풀|워밍업/.test(text.slice(0, counts[0].index))) return clarify;
  const days = gameRestDays(count, age);
  if (elapsed > days) return null;
  const label = age >= 17 && count >= 76 && count <= 80 ? '싱커 기준으로 ' : '';
  const cap = dailyPitchCap(age);
  return (casual ? '오늘은 던지지 마. ' : '오늘은 던지지 마세요. ') +
    `만 ${age}세가 경기에서 ${count}구를 던졌다면 ${label}경기 다음 날부터 최소 ${days}일은 등판을 쉬` +
    (casual ? '어. 대회 규정이나 의료진의 지시가 더 길면 그걸 따라.' : '세요. 대회 규정이나 의료진의 지시가 더 길면 그 기준을 따르세요.') +
    (cap && count > cap ? (casual ? ' 하루 권장 상한도 넘었으니 보호자와 지도자에게 알려 줘.' : ' 하루 권장 상한도 넘었으니 보호자와 지도자에게 알려 주세요.') : '');
}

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
  const recent = turns.slice(-3);
  const medicine = /메디(?:신|슨)볼/;
  const switchTopic =
    /불펜|실제투구|야구공|다른운동|다른얘기|스쿼트|벤치|데드리프트|런지|프레스|랏풀|캐치볼|오늘일정|기록해|조정해|저장해/;
  let med = false;
  for (const s of recent) {
    if (
      switchTopic.test(s) ||
      healthWords.test(s) ||
      /구종|제구|투구|식사|먹었/.test(s)
    )
      med = false;
    else if (medicine.test(s)) med = true;
  }
  const ball =
    med &&
    !switchTopic.test(q) &&
    !healthWords.test(q) &&
    /공이|느려|무겁|무거|속도|다음세트|이번세트|던지|던질|그럼.{0,8}확인/.test(q);
  const weightTopic = /무게|중량|kg|추천값|절반|반으로|\d퍼|%|첫세트/;
  const topicBoundary =
    /투구|경기|불펜|구종|제구|구속|메디(?:신|슨)볼|다른얘기|먹었|식사/;
  const segment = [...recent, q];
  const start = segment.findLastIndex(
    (t) => topicBoundary.test(t) || healthWords.test(t)
  );
  const lift = segment.slice(start + 1);
  const returnLift = lift.some((s) =>
    /쉬었|쉬고|복귀|쉰|공백|(?:달|개월|주|주일)만에/.test(s)
  );
  const noWeight = lift.some((s) =>
    /(?:추천(?:무게|값|중량)|중량|무게|kg칸|표시된숫자).{0,10}(?:비어|없|안떠|표시가안|안보|없이|빈칸|공란)/.test(
      s
    )
  );
  const explainLoad =
    weightTopic.test(q) &&
    !/설정해|바꿔|바꾸고|수정해|등록해|저장해|몇kg|몇키로|몇킬로/.test(q) &&
    (noWeight || returnLift) &&
    /어떻게|뭘|정해야|충분|안전|어떤기준|해도돼|괜찮|고를|해결|될까|잡지/.test(q);
  const hints: string[] = [];
  const single =
    /하나만|한가지|한개만|딱하나/.test(q) &&
    /(?:다음|오늘)(?:불펜|훈련|연습)|연습직전|훈련직전/.test(q) &&
    /행동|해볼|할일|정한다면|준비|할까|골라|집중|제안/.test(q) &&
    !healthWords.test(q) &&
    !/조언하지|하지마|조언말고|듣기만|바꿔|저장/.test(q);
  const controlFocus =
    single &&
    [...recent, q].some((s) => /제구|볼넷|타깃/.test(s)) &&
    ![...recent, q].some(
      (t) =>
        healthWords.test(t) ||
        /다른얘기|웨이트|벤치|스쿼트|근력|메디(?:신|슨)볼|식사|먹을|준비물|안던|던지지않/.test(
          t
        )
    ) &&
    !/호흡|마음|기술|동작/.test(q);
  const threshold = /제구|컨트롤/.test(q) && /꼭|최소|반드시/.test(q) &&
    /%|퍼센트/.test(q) && !healthWords.test(q) && !/제구율|성공률|스트라이크율|확률|구속|부상|진료|통증/.test(q);
  // A mandatory minimum and an effort-scale conversion are different questions.
  // Do not let a comparison in the same sentence hide the threshold question.
  const practiceQuestion = threshold ? undefined : practiceQuestionKo(said,history);
  if (threshold) hints.push('필수 최저 강도가 있는지부터 답한다. 기준을 임의로 만들지 않는다. 목표와 구종을 고정하고 빗나간 방향을 비교하는 이유를 설명한다.');
  if(practiceQuestion) hints.push(effortHint(practiceQuestion));
  const effortPlan =
    /불펜|피칭|제구/.test(q) &&
    /%|퍼센트|강도|힘/.test(q) &&
    !/먹|통증|부상|진료|구속|성공률|제구율|스트라이크율|비율|정확도|피로|던져도|쉬어|휴식|몇구/.test(
      q
    );
  if (effortPlan && !/저장|등록|기록해/.test(q))
    hints.push(
      '연습 목표를 이야기하는 중이다. 선수의 희망 강도(%)와 앱의 체감 강도(10점)는 직접 환산하거나 범위 안이라고 판단하지 않는다. 저장이나 일정 등록 절차를 먼저 제안하지 않는다. 질문이 있으면 그 질문부터 답한다.'
    );
  if (single)
    hints.push(
      '선수가 지금은 실행할 행동 하나를 요청했다. 직전 고민에 맞게 그 시점에서 바로 할 수 있는 행동 한 가지만 짧게 말한다. 훈련 전이라면 시작 전 행동으로 끝낸다. 다른 단계나 사후 기록, 체크인은 덧붙이지 않는다. 안전 안내가 필요하면 우선한다.'
    );
  if (noWeight && !explainLoad && weightTopic.test(q))
    hints.push(
      '선수 화면에는 중량이 보이지 않는다. 임의의 중량이나 표시되지 않은 이유를 단정하지 않는다.'
    );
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
  if (
    /제구|컨트롤/.test(q) &&
    /구종/.test(q) &&
    /힘|강도|세기/.test(q) &&
    /동시|같이|한꺼번/.test(q)
  )
    hints.push(
      '비교할 두 조건은 구종과 힘이다. 둘을 함께 바꾸면 어느 변화로 공이 빗나갔는지 구분하기 어렵다. 같은 목표를 두고 한 번에 한 조건만 바꿔 비교한다.'
    );
  else if (/제구|컨트롤|타깃/.test(q) && /강도|퍼센트|%|힘/.test(q))
    hints.push(
      '제구 연습은 정해진 강도가 없다. 목표와 강도를 동시에 바꾸면 무엇 때문에 빗나갔는지 구분하기 어렵다는 이유와 한 가지씩 비교하는 방법을 짚어 준다. 목표를 고정했다면 빗나간 방향과 모이는 범위를 비교한다.'
    );
  if (/예로든|예를든|가정이/.test(turns.at(-1) ?? '') && /실제|뭘먹|내가/.test(q))
    hints.push(
      '선수가 예시라고 정정했다. 가정을 실제 기록으로 말하지 말고 확인할 수 없는 항목만 분명히 짚는다.'
    );
  if (
    turns.some((t) => /예를|만약|가정|예시|먹는다면/.test(t)) &&
    /먹은|먹었|마신|섭취/.test(q)
  )
    hints.push(
      '선수가 직접 먹었다고 말한 음식만 짧게 답한다. 앱 기능이나 기록에 관해 언급하지 않는다. 예시나 가정, 코치가 제안한 음식은 제외한다. 말해 준 식사가 있으면 먼저 답한다.'
    );
  return { ball, explainLoad, hints, single, controlFocus, effortPlan, practiceQuestion, threshold };
}

// Bind only a subject from the preceding lookup. Never copy a number from
// history, or drop a condition/negation while normalizing an edit.
export function targetReferenceKo(
  said: string,
  history: readonly Line[],
  rows: readonly { title: string }[]
) {
  const raw = said
    .normalize('NFKC')
    .replace(/\s/g, '')
    .replace(/[.!。]$/, '');
  const prev = userTurns(history).at(-1) ?? '';
  if (
    !/몇세트|몇회|몇초|세트수|횟수|휴식시간|몇번씩|반복수|둘다있|쉬는시간/.test(prev) ||
    healthWords.test(prev) ||
    /비교|어제|예를|지난|가정|만약|다른운동|다른종목|내일|교체|대신|아니|말고|제외|친구|주간|프로그램|바꿔|조정해/.test(
      prev
    )
  )
    return;
  const m = raw.match(
    /^(?:그럼|그러면|오늘만)?(?:그(?:운동|종목|동작|거|것)(?:은|는|만|을|를)?)?(?:(횟수|반복수|무게|중량|세트수?|휴식시간|휴식)(?:는|은|만)?(?:그대로두고|그대로|두고|놔두고|유지하고),?)?(세트사이쉬는시간|세트사이휴식시간|휴식시간|쉬는시간|휴식|세트수?|반복수|횟수|중량|무게)?(?:만|은|는|을|를)?(\d+(?:\.\d+)?)(세트|회|개|초|kg)(로|으로|씩|만|에)*(줄여|낮춰|늘려|바꿔|조정해|맞춰|설정해|해줘|해주세요)(?:줘|주세요|줘요)?$/i
  );
  if (!m) return;
  const type = (label: string) =>
    /휴식|쉬는|초/.test(label)
      ? 'rest'
      : /무게|중량|kg/i.test(label)
        ? 'kg'
        : /세트/.test(label)
          ? 'sets'
          : 'reps';
  const [, keep, label, value, unit] = m;
  const actual = unit === '개' && label && type(label) === 'sets' ? '세트' : unit;
  if (
    (keep && type(keep) === type(actual)) ||
    (label && type(label) !== type(actual)) ||
    (value.includes('.') && type(actual) !== 'kg')
  )
    return;
  const hits = rows.filter((r) => termKey(r.title) && prev.includes(termKey(r.title)));
  if (hits.length > 1) return { ambiguous: true as const };
  if (
    hits.length !== 1 ||
    /스쿼트|런지|벤치|프레스|풀업|로우|덤벨|바벨|컬|그리고|또는|머신|푸시업|데드리프트|이랑|랑|하고|풀다운|플랭크/.test(
      prev
        .replace(/세트수(?:랑|하고)횟수|횟수(?:랑|하고)세트수/g, '')
        .replace(termKey(hits[0].title), '')
    )
  )
    return;
  if (unit === '개' && !label) return;
  const tail = raw.slice(raw.indexOf(value) + value.length + unit.length);
  return {
    ambiguous: false as const,
    title: hits[0].title,
    text:
      hits[0].title +
      ' ' +
      (type(actual) === 'rest' ? '휴식 ' : '') +
      value +
      actual +
      tail,
  };
}

export function priorTargetKo(
  said: string,
  history: readonly Line[],
  rows: readonly { title: string }[]
) {
  return targetReferenceKo(said, history, rows)?.text ?? said;
}

export function durationExplanationKo(said: string, base: number) {
  const q = termKey(said);
  if (
    !/오늘|운동/.test(q) ||
    !/설명만|미리보|미리알려|(?:바꾸|변경하|적용하|저장하)지(?:는|만)?(?:마|말)|어떻게줄|(?:줄이|단축하|바꾸)면.{0,24}(?:빠|제외|달라|바뀌|남|변해)/.test(q) ||
    !/줄이|줄일|줄여|단축|줄인|바꾸면/.test(q) ||
    /[0-9][.,][0-9]|한\s*시간|[0-9]\s*시간/.test(said.normalize('NFKC')) ||
    /휴식|세트|워밍업|투구|주간|내일|모레|다음주|[~\-]|통증|아프|재활|피로|부상|찌릿|인터벌|암케어|쉬는|유산소|대신|교체|남기고|유지하고|확정해|바꿔줘|적용해줘/.test(q)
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
  const safety =
    /부상|의사|의료|진료|병원|멈추|중단|주의|위험|불편|피로|아프|아파|통증|쉬어|휴식|지치|던지지|하지마|마세요/;
  if (follow.practiceQuestion && !/부상|의사|진료|치료|의료|재활|멈추|중단|찌릿|통증|아프|하지마|마세요/.test(a))
    return verifyEffortKo(follow.practiceQuestion,text,casual);
  // Answer a threshold question before discussing different intensity scales.
  if (
    follow.threshold &&
    !/기준.{0,8}(?:없|아니|아냐)|정해진.{0,14}없|필요.{0,4}없|아니요|아니야|없어도|법은없|정해져있지않/.test(a) &&
    !safety.test(a)
  )
    return casual
      ? '제구 연습에 꼭 넘어야 하는 강도는 없어. 코스와 힘을 같이 바꾸면 왜 빗나갔는지 구분하기 어려워. 같은 구종으로 같은 곳을 노리고 힘에 따라 공이 어느 쪽으로 모이는지 비교해 봐.'
      : '제구 연습에 꼭 넘어야 하는 강도는 없어요. 코스와 힘을 같이 바꾸면 왜 빗나갔는지 구분하기 어려워요. 같은 구종으로 같은 곳을 노리고 힘에 따라 공이 어느 쪽으로 모이는지 비교해 보세요.';
  if (
    follow.effortPlan &&
    /구종/.test(q) &&
    /같이|동시에|한꺼번에/.test(q) &&
    /바꾸면|바꿀때/.test(q) &&
    !/구종(?:이|과힘|과강도|때문|탓|에따라)|구종을?바/.test(a) &&
    /목표|코스/.test(a)
  ) {
    const why = casual
      ? '구종과 힘을 동시에 바꾸면 어느 쪽 때문에 빗나갔는지 구분하기 어려워. '
      : '구종과 힘을 동시에 바꾸면 어느 쪽 때문에 빗나갔는지 구분하기 어려워요. ';
    // Retain drill instructions and stopping conditions. Only replace a
    // leading explanation about the wrong pair of variables.
    const sentences = text.split(/(?<=[.!?])\s+/);
    const start = sentences.findIndex(
      (line) =>
        safety.test(termKey(line)) ||
        !/목표|코스/.test(line) ||
        !/구분|때문|원인|알 수 없/.test(line)
    );
    return why.trimEnd() + (start < 0 ? '' : ' ' + sentences.slice(start).join(' '));
  }
  const pre = /전에|직전|들어가기전/.test(q);
  const caution = a.replace(/통증(?:이|은)?없고/g, '');
  if (
    follow.controlFocus &&
    !safety.test(caution) &&
    (/체크인|그다음|훈련뒤|훈련후|기록해|메모해|폼롤러|세트|목록|먼저던|던지고|정하고|정한뒤|내쉬고|미트.*확인|다섯구|오늘은하체|두가지|캐치볼|공수|오늘계획|끝나면|하고나서|그둘|고르고|다던진뒤|적어두|첫(?:[가-힣]{1,3}|\d+)구|\d+(?:%|퍼센트)|구종.{0,7}(?:와|과|이랑|랑).{0,6}(?:코스|타깃|목표)|확인할수없/.test(
      a
    ) ||
      !/목표|겨냥|타깃|노릴|한곳|한지점|호흡|숨|집중|마음|시선|떠올/.test(a))
  ) {
    const when = pre ? '연습에 들어가기 전에 ' : '다음 연습에서는 ';
    return (
      when +
      (casual
        ? '첫 공을 보낼 곳 한 군데만 정해 봐.'
        : '첫 공을 보낼 곳 한 군데만 정해 보세요.')
    );
  }
  // One pre-practice action. Do not trim medical advice or other safety conditions.
  if (
    !follow.controlFocus &&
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
  // A first-set check alone does not explain cumulative training volume.
  if (
    follow.explainLoad &&
    !/^(?:응|네)|안전해|충분해/.test(a) &&
    /절반|반으로|50(?:%|퍼)/.test(q) &&
    !/총량|운동량|여러세트|누적|피로가쌓이|세트수|반복횟수/.test(a) &&
    /세트/.test(a) &&
    !/치료|수술|응급|즉시|다쳤/.test(a)
  )
    return (
      text +
      (casual
        ? ' 무게를 절반으로 줄여도 세트와 반복이 많으면 전체 운동량은 클 수 있어.'
        : ' 무게를 절반으로 줄여도 세트와 반복이 많으면 전체 운동량은 클 수 있어요.')
    );
  if (
    follow.explainLoad &&
    !/운동중단|중단하고|즉시|통증|찌릿|부상으로|수술후|진료를받/.test(a)
  ) {
    const absent =
      /(?:추천|앱|목록|정해진|그값).{0,48}(?:시작하|시작해|기준으로|기준으론|따라|따르|맞춰|맞추|그대로써|정하면)/.test(
        a
      );
    const ratio = /절반|반으로|50(?:%|퍼)/.test(q);
    if (
      absent ||
      (ratio &&
        (!/세트|반복|총량|운동량/.test(a) ||
          /^(?:응|네)|절반.{0,15}(?:안전해|충분해)|\d+일.{0,8}\d+%/.test(a))) ||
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
    /^(?:그래서|그럼)?(?:오늘)?내가(?:실제로)?먹은(?:건|게|음식은)뭐(?:였지|야|예요|였어)$/.test(
      q
    )
  ) {
    const last = history.filter((t) => t.role === 'user').slice(-2);
    const [entry, ...more] = (last[0]?.text ?? '').split(/[.!]/);
    const meal = entry
      .trim()
      .match(
        /^(?:오늘\s*)?(?:아침|점심|저녁|간식)(?:으로|에)\s+([가-힣]{1,10}(?: [가-힣]{1,8})?[을를])\s*먹었어(?:요)?$/
      );
    const hypothetical = termKey(last[1]?.text ?? '');
    if (
      meal &&
      !/친구|동생|후배|선배|동료|누나|형이|엄마|아빠|예시|가정|다른|선수|아이가|약을|약물|알약|진통제/.test(
        entry
      ) &&
      !/먹|마셨|섭취|아니|정정|사실|메뉴|식사|아팠|구토/.test(more.join('')) &&
      /^(?:만약|예를들어)/.test(hypothetical) &&
      /먹는다면|먹으면/.test(hypothetical) &&
      !/먹었|먹은|먹고|먹지|친구|아니|정정|아파|불편|알레르기|약물/.test(
        hypothetical
      ) &&
      !healthWords.test(hypothetical)
    )
      return (
        meal[1] +
        (casual
          ? ' 먹었다고 했어. 가정으로 물어본 음식은 뺐어.'
          : ' 드셨다고 말씀하셨어요. 가정으로 물어본 음식은 뺐어요.')
      );
  }
  if (
    /(?:예로든거|예시였|예를든거|가정이었)/.test(q) &&
    /먹었다고기억하면안|먹은게아니|먹은건아니|먹지않았/.test(q) &&
    !/[?？]/.test(said) &&
    !healthWords.test(q) &&
    !/알려|어떻|먹었어|먹었고|저장해|삭제|지워|기록해|정정해|취소|실제로는|대신|병원|진료|위험|약물|알레르기|구토|배탈|열이나|설사|다른질문|추천/.test(
      q
    ) &&
    userTurns(history)
      .at(-1)
      ?.match(/먹|식사|음식/)
  )
    return casual
      ? '예로 든 음식이구나. 실제로 먹었다고 보지 않을게.'
      : '예로 드신 음식이군요. 실제로 드셨다고 보지 않을게요.';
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
