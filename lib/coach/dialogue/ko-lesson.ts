import { termKey } from '@/lib/coach/report-context';

const first = /초구|첫(?:번째)?(?:공|구|투구)|첫스트라이크/;
const target =
  /제구|미트|코스|표적|타깃|목표지점|존|스트라이크|한복판|몸쪽|바깥쪽|코너|포수(?:가|는|의|요구)|몰려|몰리|벗어나|빗나/;
const metrics = /적중|성공률|확률|비율|퍼센트|%|맞혔/;
const restricted =
  /통증|아프|아파|아픈|아팠|찌릿|다쳐|부상|피로|무거워|쉬어|휴식|재활|수술|회복|지쳐|지친|힘이빠|저려|마비|어깨가|팔꿈치|던져도|등판|투구수|몇구|몇개|가중구|무게공|의사/;

// If a draft invents a past pitch, discard that draft. Teach only a general
// method, never infer a pitch event, a target hit rate or a change to the plan.
export function commandLessonKo(said: string, casual: boolean): string | null {
  const q = termKey(said);
  if (
    restricted.test(q) ||
    /기억|말했|말한|던졌지|였지|맞았지|조회|기록해|저장|변경|수정|일정|바꿔줘|취소|공감만|조언말고|타격|쳐야|타구|배트/.test(
      q
    )
  )
    return null;
  if (first.test(q) && /표적|미트|코스|타깃/.test(q) && metrics.test(q)) {
    return casual
      ? '목표를 맞힌 비율로 경기 초구 스트라이크 비율을 알 수는 없어. 경기에서 초구가 스트라이크였던 타석 수를 초구를 던진 전체 타석 수로 나눠 봐. 목표 코스에 맞았는지는 따로 표시해.'
      : '목표를 맞힌 비율로 경기 초구 스트라이크 비율을 알 수는 없어요. 경기에서 초구가 스트라이크였던 타석 수를 초구를 던진 전체 타석 수로 나눠 보세요. 목표 코스에 맞았는지는 따로 표시하세요.';
  }
  if (
    !/어떻|팁|훈련|뭐부터|뭘|어디|방법|연습|개선|늘리|고칠|바꿔|구분|비교|확인할/.test(
      q
    )
  )
    return null;
  if (first.test(q) && /존|볼|스트라이크|넣|카운트/.test(q)) {
    return casual
      ? '다음 불펜에서 타자가 바뀌는 상황을 가정하고 존 안에서 초구에 노릴 코스를 먼저 정해. 스트라이크 여부와 목표에서 빗나간 방향을 따로 표시해 봐. 존을 벗어난 공과 존 안에서 코스를 놓친 공을 구분할 수 있어.'
      : '다음 불펜에서 타자가 바뀌는 상황을 가정하고 존 안에서 초구에 노릴 코스를 먼저 정하세요. 스트라이크 여부와 목표에서 빗나간 방향을 따로 표시해 보세요. 존을 벗어난 공과 존 안에서 코스를 놓친 공을 구분할 수 있어요.';
  }
  if (
    !target.test(q) ||
    !/공|던|불펜|포수|미트|제구|구종|직구|슬라이더|커브|체인지업/.test(q)
  )
    return null;
  return casual
    ? '같은 구종과 비슷한 강도에서 노린 위치와 실제로 도착한 위치를 짝지어 봐. 위아래와 좌우 중 어느 쪽으로 벗어났는지 표시하면 한쪽으로 쏠리는지, 여러 방향으로 흩어지는지 구분할 수 있어.'
    : '같은 구종과 비슷한 강도에서 노린 위치와 실제로 도착한 위치를 짝지어 보세요. 위아래와 좌우 중 어느 쪽으로 벗어났는지 표시하면 한쪽으로 쏠리는지, 여러 방향으로 흩어지는지 구분할 수 있어요.';
}

// Only static guidance enters the model context. Route by question, not by
// anything the model inferred about this athlete.
export function lessonFocusKo(q: string, ids: readonly string[]) {
  const rules = [
    '일반 원리나 연습법은 개인 기록 없이도 설명한다. 기록이 없다는 서두, 내부 자료명, 이전 답 정정, 앱 기능 약속은 생략한다. 질문에 없던 원인·변화·측정값을 사실로 전제하지 않는다.',
  ];
  if (ids.includes('P09') || first.test(q)) {
    rules.push(
      '제구는 연습량을 묻지 않으면 예시라도 공 개수나 추가 투구를 지정하지 않는다. 스트라이크 비율과 목표 코스 적중률은 별개다. 빗나간 방향만으로 팔 타이밍을 판정하지 않는다.'
    );
    if (first.test(q))
      rules.push(
        '각 타석 첫 투구가 스트라이크였는지와 목표 대비 오차를 별도로 설명한다. 과거 공을 재구성하지 않는다.'
      );
  }
  if (/팔부담|팔에|팔꿈치|무리/.test(q) && ids.includes('P08'))
    rules.push(
      '구종별 부담 질문은 구속, 반복량, 던질 때와 이후 증상에 집중한다. 그립 변경, 추가 투구, 간격 단축을 제안하지 않는다.'
    );
  if (ids.some((id) => /^P0[1-4]$/.test(id)))
    rules.push(
      '촬영 방향을 그대로 구분한다. 한 장면으로 동작 순서나 원인을 결정하지 말고 같은 각도의 여러 공에서 무엇을 비교할지 말한다.'
    );
  if (/이닝|\d회|경기후반/.test(q))
    rules.push(
      '구속과 구위는 구분한다. 같은 이닝이라도 실제 투구 수와 변화가 시작된 시점을 비교하고 체력 저하를 단정하지 않는다.'
    );
  if (/볼넷|코너|마운드|적중률/.test(q))
    rules.push(
      '볼넷만으로 제구 향상을 추정하지 말고 노린 곳과 도착한 곳을 구별한다. 마운드에서만 생기는 현상은 평지와 비교한다. 초구 비율은 타석 기준으로 설명한다.'
    );
  if (/바벨|같은무게|바속도/.test(q))
    rules.push(
      '같은 중량을 드는 속도는 바벨 이동 속도다. 투구 구속으로 설명하지 않는다.'
    );
  if (ids.includes('R11'))
    rules.push(
      '묻는 제품의 필요성과 대안에 집중하고 관련 없는 제품이나 다른 연령대로 넓히지 않는다.'
    );
  if (ids.includes('S05'))
    rules.push(
      '양손으로 던진다는 말만으로 회전 동작인지 결정하지 않는다. 동작에 따라 도움이 되는 조건을 구분한다.'
    );
  if (/무게공|가중구|묵직한|무거운공/.test(q))
    rules.push(
      '사용 가능 여부에 집중하고 혼자 시작할 중량이나 강도, 훈련 절차는 제시하지 않는다.'
    );
  return rules.join(' ') + '\n';
}

// A command drill is a comparison, not a prescription. Never edit warnings,
// history, explicit count questions, or drafts already held by a safety rule.
export function unrequestedDoseKo(said: string, reply: string) {
  const q = termKey(said);
  if (
    !target.test(q) ||
    restricted.test(q) ||
    /\d|몇|얼마|분량|횟수|기록|일정|계획|변경|타구|배트|타격/.test(q)
  )
    return reply;
  return reply.replace(/[^.!?\n]+/g, (line) => {
    if (
      /중단|아프|통증|멈|금지|이상|이하|넘|말고|말아|말자|마세요|안 돼|쉬|휴식|않|없|기록에|던졌|상한|제한|어제|오늘|까지|추가|더 던|아니|괜찮|가정|예외|이내|[~–-]/.test(
        line
      )
    )
      return line;
    if (
      /던지지|던지면|안전|제한|이전|지난|기준|예정|계획|기록된|그중|중에서|조절|줄여|그만|[~-]/.test(
        line
      )
    )
      return line;
    return line.replace(
      /(?:공(?:을)?\s*)?(?:\d+\s*구|(?:\d+|열|다섯|스무)\s*(?:개|번))(?:\s*(?:정도|안팎|씩|쯤))?(?:를|을|만)?(?=\s*(?:한\s*코스(?:에|를)\s*겨냥해\s*)?(?:던(?:지며|져|지고|진 뒤|져서|질 때)|기록(?:해|하|할)|표시해))/g,
      (_match, offset: number, source: string) =>
        /^\s*(기록|표시)/.test(source.slice(offset + _match.length)) ? '공마다' : '공을'
    );
  });
}

// Restricted to failed read-only answers. Do not reuse a rejected draft or
// invent observations. Leave clinical, logging and personal recall turns alone.
export function finishLessonKo(said: string, draft: string, casual: boolean) {
  const q = termKey(said);
  if (
    first.test(q) &&
    /스트라이크|존|볼|카운트/.test(q) &&
    /훈련|방법|팁|연습|어떻게잡/.test(q) &&
    !metrics.test(q) &&
    !/부정|타격|배트|치고|안타|번역|질문만|말고|계획|말해줘서|개선됐|비교해줘|일정|금지|하지마|하지않/.test(
      q
    ) &&
    !/중단|아프|통증|멈추|진료|의료|던지지|쉬세요/.test(draft) &&
    (!/타자가? 바뀌|새 타자|매 타석|타석마다|타자마다/.test(draft) ||
      !/코스|목표|미트|노린/.test(draft) ||
      !/스트라이크|존 안/.test(draft))
  ) {
    const drill = commandLessonKo(said, casual);
    if (drill) return drill;
  }
  if (
    /체력|지구력/.test(q) &&
    /이닝|\d+회/.test(q) &&
    (q.match(/\d+구/g)?.length ?? 0) >= 2 &&
    !/통증|저려|찌릿|아프|아파|휴식|중단|재활|어지|부상|지쳐|피곤|기억|던져도|진료|증상|조회|저장|기록해|기록상|체크인|번역|미성년|초등|중학|고등|나이|내일|쉬어|멈추|처방|던지지/.test(
      q + termKey(draft)
    ) &&
    /확인할수없|알려주|기록이없|조회|오늘.{0,6}\d+구/.test(termKey(draft))
  ) {
    return casual
      ? '같은 이닝까지 던진 공 수가 다르다는 것만으로 체력이 떨어졌다고 보기는 어려워. 두 경기에서 비슷한 투구 수에 도달했을 때 구속이나 제구가 어떻게 달라졌는지 비교해 봐.'
      : '같은 이닝까지 던진 공 수가 다르다는 것만으로 체력이 떨어졌다고 보기는 어려워요. 두 경기에서 비슷한 투구 수에 도달했을 때 구속이나 제구가 어떻게 달라졌는지 비교해 보세요.';
  }
  const clarification = clarifyLesson(q, draft, casual);
  if (clarification) return clarification;
  // A request for one practical cue is not a request to recall a pitch.
  if (
    first.test(q) &&
    /스트라이크|카운트|존/.test(q) &&
    !restricted.test(q) &&
    !/조언말고|공감만|기록해|저장|기억|아까|지난번|번역|말했/.test(q) &&
    !/통증|멈추|진료|중단|아프|쉬세요/.test(draft)
  ) {
    if (
      /연습|훈련|팁|방법/.test(q) &&
      /하나만|한가지만|한개만/.test(q) &&
      /공 하나를 골라|떠올려|확인할 수 없/.test(draft)
    ) {
      return casual
        ? '다음 불펜에서 타자가 바뀔 때마다 초구에 노릴 코스를 먼저 정하고, 그 공이 목표에서 어느 쪽으로 벗어났는지 표시해 봐.'
        : '다음 불펜에서 타자가 바뀔 때마다 초구에 노릴 코스를 먼저 정하고, 그 공이 목표에서 어느 쪽으로 벗어났는지 표시해 보세요.';
    }
    if (
      /원하는자리|목표|코스|미트/.test(q) &&
      metrics.test(q) &&
      /줄어|떨어|늘|높아|낮아/.test(q) &&
      /방금 답|정정|확인할 수 없/.test(draft)
    )
      return casual
        ? '두 비율은 다르게 움직일 수 있어. 바깥쪽을 노린 공이 존 한가운데로 들어가면 스트라이크여도 목표는 놓친 거야. 초구마다 스트라이크 여부와 코스 적중 여부를 따로 표시해 봐.'
        : '두 비율은 다르게 움직일 수 있어요. 바깥쪽을 노린 공이 존 한가운데로 들어가면 스트라이크여도 목표는 놓친 거예요. 초구마다 스트라이크 여부와 코스 적중 여부를 따로 표시해 보세요.';
  }
  // Scope a correction to the dropped ball, never the whole day's history.
  if (
    /손에서.{0,8}떨어뜨|공을?떨어뜨/.test(q) &&
    /던진공.{0,6}아[니냐]|투구.{0,5}아[니냐]/.test(q) &&
    !/던진공이아니라.{0,5}던|통증|아프|아파|아픈|아팠|피로|다쳤|찌릿|부상|저장|조회|기록해|취소|삭제|수정|질문|왜|어떻|멈추|진료|쉬세요/.test(
      q
    ) &&
    !/[?？]/.test(said)
  ) {
    const warning = draft
      .split(/(?<=[.!?])\s+/)
      .filter((line) =>
        /통증|아프|다쳤|찌릿|부상|멈추|쉬세요|진료|중단|던지지|의사|보호자/.test(line)
      );
    const correction = casual
      ? '그 공은 던진 게 아니라 손에서 떨어뜨렸다는 말이구나.'
      : '그 공은 던진 게 아니라 손에서 떨어뜨렸다는 말씀이군요.';
    // A generic check-in suggestion is not a stop instruction.
    return [
      correction,
      ...warning.filter(
        (line) =>
          !/^(?:팔에 )?통증이 남아 있으면 오늘 체크인에 남겨 (?:주세요|줘)[.]?$/.test(
            line
          )
      ),
    ].join(' ');
  }
  const blocked = /^그 부분은 지금 대화와 기록만으로는 확인할 수 없/.test(draft);
  const meta = /앱이 보낸 정정|선수에게 보이지 않은 초안|앱의 정정 요청|직전 초안/.test(
    draft
  );
  if (
    (blocked || meta) &&
    !/통증|아프|아팠|아파|부상|찌릿|진료|저리|병원|진단|수술|재활|휴식|복귀|더던|던져도|던져야|등판|몇구|몇개|기억|말했|저장|조회|기록해|수정|취소|바꿔줘|번역/.test(
      q
    ) &&
    !/통증|아프|중단|쉬세요|멈추|의사|진료/.test(draft)
  ) {
    const command = commandLessonKo(q, casual);
    if (command) return command;
    if (/커브|슬라이더|체인지업|변화구|직구|구종/.test(q) && /부담|무리/.test(q))
      return casual
        ? '구종만으로 팔 부담이 더 큰지 알 수는 없어. 구속과 던지는 방식에 따라 한 번에 걸리는 힘이 달라져. 한 번 던질 때의 느낌과 반복한 뒤 팔이 무거워지는 시점을 나눠 봐. 지치거나 아프면 던지기를 멈춰.'
        : '구종만으로 팔 부담이 더 큰지 알 수는 없어요. 구속과 던지는 방식에 따라 한 번에 걸리는 힘이 달라져요. 한 번 던질 때의 느낌과 반복한 뒤 팔이 무거워지는 시점을 나눠 보세요. 지치거나 아프면 던지기를 멈추세요.';
    if (
      /이닝|경기후반|\d회부터/.test(q) &&
      /퍼져|힘이빠|지치|피로|느려/.test(q) &&
      /봐|살펴|확인|체크/.test(q)
    )
      return casual
        ? '힘이 떨어지기 시작한 시점의 경기 투구 수부터 봐. 몸풀기와 불펜에서 던진 양도 따로 적고 구속과 제구 중 무엇이 먼저 달라졌는지 비교해. 팔이 지치거나 아프면 그 자리에서 던지기를 멈춰.'
        : '힘이 떨어지기 시작한 시점의 경기 투구 수부터 보세요. 몸풀기와 불펜에서 던진 양도 따로 적고 구속과 제구 중 무엇이 먼저 달라졌는지 비교하세요. 팔이 지치거나 아프면 그 자리에서 던지기를 멈추세요.';
  }
  if (
    /한숨도못|밤을샜|밤새못|한잠도못/.test(q) &&
    /연습해도|훈련해도|운동해도/.test(q) &&
    !/통증|아프|아파|찌릿|진료|미열|부상|약물|어지|두통|구토|멈춰야|던지지마|휴식일|쉬어야|등판|몇구|몇개/.test(
      q
    ) &&
    !/진료|중단해야|완전히 쉬|던지지 마|던지면 안|병원|의사|휴식일|어지|두통|구토/.test(
      draft
    ) &&
    /\d+구/.test(draft)
  ) {
    return casual
      ? '밤을 거의 못 잤다면 오늘은 쉬는 쪽을 권해. 수면이 부족하면 평소보다 집중하기 어려울 수 있어. 계획에 적힌 공 수를 채우려고 하지 마. 이미 연습 중이라면 집중이 흐려지거나 팔이 무겁거나 아플 때 바로 멈춰.'
      : '밤을 거의 못 잤다면 오늘은 쉬는 쪽을 권해요. 수면이 부족하면 평소보다 집중하기 어려울 수 있어요. 계획에 적힌 공 수를 채우려고 하지 마세요. 이미 연습 중이라면 집중이 흐려지거나 팔이 무겁거나 아플 때 바로 멈추세요.';
  }
  if (
    /발.{0,8}(?:닿|붙|딛|착지)/.test(q) &&
    /가슴|상체|앞어깨/.test(q) &&
    /포수|홈쪽|홈을/.test(q) &&
    /뭘봐|어디를봐|뭐부터|확인/.test(q) &&
    !/통증|부상|아프|아파|재활|진료|멈추|의사|찌릿/.test(q) &&
    !/통증|아프|멈추|병원|진료|쉬세요|의사/.test(draft) &&
    /(?:일찍 열림|조기 열림|일찍 열리는).{0,10}(?:해요|해|이에요|이야)/.test(draft)
  ) {
    return casual
      ? '앞발이 처음 닿는 순간에 맞춰 같은 각도에서 찍은 여러 공을 나란히 봐. 앞어깨가 홈 쪽으로 돌기 시작한 시점이 매번 비슷한지 확인해. 한 장면만 보고 어깨를 억지로 잡아 두지는 마.'
      : '앞발이 처음 닿는 순간에 맞춰 같은 각도에서 찍은 여러 공을 나란히 보세요. 앞어깨가 홈 쪽으로 돌기 시작한 시점이 매번 비슷한지 확인하세요. 한 장면만 보고 어깨를 억지로 잡아 두지는 마세요.';
  }
  if (
    /이닝|경기|\d회/.test(q) &&
    /피로|힘이빠|지쳐|지치|무뎌/.test(q) &&
    /더뛰|러닝을?늘|달리기를?늘/.test(q) &&
    /더던|추가투구/.test(termKey(draft)) &&
    !/러닝|달리기|뛰어/.test(draft) &&
    !/부상|통증|찌릿|다쳐|아프|아파|진료|의사|어지|응급/.test(q + draft)
  ) {
    return casual
      ? '경기 후반에 힘이 떨어진다고 러닝부터 늘릴 필요는 없어. 같은 이닝이라도 던진 양이 다를 수 있으니 경기 투구 수와 몸풀기 양, 팔과 다리 중 어디가 먼저 지쳤는지 비교해 봐. 팔이 지치면 던지기를 멈춰.'
      : '경기 후반에 힘이 떨어진다고 러닝부터 늘릴 필요는 없어요. 같은 이닝이라도 던진 양이 다를 수 있으니 경기 투구 수와 몸풀기 양, 팔과 다리 중 어디가 먼저 지쳤는지 비교해 보세요. 팔이 지치면 던지기를 멈추세요.';
  }
  if (
    /세트|런지|스쿼트|벤치프레스|데드리프트/.test(q) &&
    /간신히|겨우|힘이빠졌/.test(q) &&
    /언제증량|무게를?올릴때|중량을?올릴때/.test(q) &&
    !/부상|통증|찌릿|다쳐|아프|아파|진료|의사|어지|재활|의료|중단|멈추|쉬어/.test(
      q + draft
    ) &&
    !/계산해|설정해|기록해|왜|추천중량|몇kg|몇키로|바꿔/.test(q)
  ) {
    return casual
      ? '마지막 반복에 힘이 빠졌다면 지금은 무게를 올리지 마. 같은 무게로 목표 횟수를 자세가 무너지지 않게 채우고, 마지막에 몇 번 더 할 여유가 남았는지 확인해. 다음에도 그 여유가 있는지 비교하면 증량 시점을 판단하는 데 도움이 돼.'
      : '마지막 반복에 힘이 빠졌다면 지금은 무게를 올리지 마세요. 같은 무게로 목표 횟수를 자세가 무너지지 않게 채우고, 마지막에 몇 번 더 할 여유가 남았는지 확인하세요. 다음에도 그 여유가 있는지 비교하면 증량 시점을 판단하는 데 도움이 돼요.';
  }
  // If the views differ, failed lookup cannot be fixed by retrying.
  if (
    /정후면|뒤에서|후면/.test(q) &&
    /옆에서|옆면|측면/.test(q) &&
    /비교|나아|좋아|달라/.test(q) &&
    /찍|촬영/.test(q) &&
    !/통증|아프|부상|찌릿|진료|멈추|취소|저장|기록해|다시조회/.test(q + draft) &&
    /불러오지 못|불러올 수 없|조회하지 못|확인할 수 없/.test(draft)
  ) {
    return casual
      ? '뒤에서 찍은 영상과 옆에서 찍은 영상은 같은 동작도 다르게 보여. 지금 두 영상만으로 좋아졌는지 판단하기는 어려워. 같은 위치에서 비슷한 강도로 던진 여러 공을 앞발 착지에 맞춰 비교해 봐.'
      : '뒤에서 찍은 영상과 옆에서 찍은 영상은 같은 동작도 다르게 보여요. 지금 두 영상만으로 좋아졌는지 판단하기는 어려워요. 같은 위치에서 비슷한 강도로 던진 여러 공을 앞발 착지에 맞춰 비교해 보세요.';
  }
  // Never infer that the maximum increased from just one reported maximum.
  if (
    /최고/.test(q) &&
    /평균/.test(q) &&
    /그대로|비슷|같아/.test(q) &&
    !/올랐|늘었|올라|상승|전보다|지난번|기록해|보여|통증|피로|부상/.test(q) &&
    /최고만 오르고 평균이 그대로인/.test(draft) &&
    !/통증|중단|멈추|의사|진료|쉬세요/.test(draft)
  ) {
    return casual
      ? '지금 최고값 하나로는 최고 구속이 올랐는지 알 수 없어. 평균이 그대로라면 전체적으로 빨라졌다고 보기도 어려워. 같은 장비와 같은 조건에서 잰 이전 최고와 이번 최고, 이전 평균과 이번 평균을 따로 비교해 봐.'
      : '지금 최고값 하나로는 최고 구속이 올랐는지 알 수 없어요. 평균이 그대로라면 전체적으로 빨라졌다고 보기도 어려워요. 같은 장비와 같은 조건에서 잰 이전 최고와 이번 최고, 이전 평균과 이번 평균을 따로 비교해 보세요.';
  }
  const canExplain =
    !/통증|찌릿|부상|아파|아프|아픈|저리|기억|저장|말했|번역|일정|바꿔줘|재활|수술|휴식|등판|금지|복귀|던져도(?:돼|되|괜|좋|될|될까|되나)|그만|공감만/.test(
      q
    );
  const text = canExplain ? explainEvidence(q, draft, casual) : draft;
  const cleaned = text
    .replace(
      /([.!?]\s+)도 (공이 [^.?!]{1,40})확인하라고 해(?:요)?[.]/g,
      casual ? '$1$2확인해 봐.' : '$1$2확인해 보세요.'
    )
    .replace(/^요\.\s+(?=아니[, ])/, '')
    .replace(/([.!?]\s+)도 (?=경기 투구 수|공이 )/g, '$1');
  return canExplain
    ? unrequestedDoseKo(said, focusOnLoad(q, cleaned, casual))
    : cleaned;
}

// For an arm-load question, keep the symptom and supervision advice. Replace
// only a separate grip experiment, never change a warning or a stop condition.
function focusOnLoad(q: string, reply: string, casual: boolean) {
  if (
    !/팔|팔꿈치|어깨/.test(q) ||
    !/부담|무리/.test(q) ||
    /그립|손가락|잡는|바꿔|교체|통증|찌릿|아파|아프|다쳤|재활/.test(q)
  )
    return reply;
  if (/간격|늘려|증량|몇구|얼마나|휴식/.test(q)) return reply;
  if (!/그립|간격|양을 늘/.test(reply) || !/구속|반복|구종|던지는 방식/.test(reply))
    return reply;
  const monitor = casual
    ? '던진 양을 기록하고 그날과 다음 날의 팔 상태를 비교해 봐.'
    : '던진 양을 기록하고 그날과 다음 날의 팔 상태를 비교해 보세요.';
  return reply
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => {
      const line = termKey(sentence);
      if (
        /진료|의사|통증|부상|찌릿|아프|중단|멈|쉬|안전|휴식|주의|하지마|않|말고|금지|위험|마세요|말자|지마|안돼|필요없|줄이지|늘리지|바꾸지|바꿀필요|권하지|말아|지말|\d/.test(
          line.replace(/흔들리지않는지/g, '')
        )
      )
        return sentence;
      if (/간격을?(?:짧게|줄여|좁혀)|간격을?줄이자/.test(line))
        return casual
          ? '공 수와 쉬는 간격은 정해 둔 계획을 지켜.'
          : '공 수와 쉬는 간격은 정해 둔 계획을 지키세요.';
      if (/양을늘려/.test(line)) return monitor;
      if (!/그립/.test(line) || !/바꿔|바꾸/.test(line)) return sentence;
      if (/다음 날/.test(reply) && !/지도자/.test(line))
        return casual
          ? '정해 둔 투구량 안에서 공을 던질 때 팔이 평소보다 무거운지 확인해 봐.'
          : '정해 둔 투구량 안에서 공을 던질 때 팔이 평소보다 무거운지 확인해 보세요.';
      if (/지도자/.test(line))
        return casual
          ? '새 구종은 지도자와 함께 직구와 체인지업의 제구부터 확인해 봐.'
          : '새 구종은 지도자와 함께 직구와 체인지업의 제구부터 확인해 보세요.';
      return casual
        ? '공 수를 늘리지 말고 던질 때와 다음 날 팔이 평소보다 무거운지 비교해 봐.'
        : '공 수를 늘리지 말고 던질 때와 다음 날 팔이 평소보다 무거운지 비교해 보세요.';
    })
    .join(' ');
}

// A pitch log cannot diagnose hitting mechanics or equipment fit. Only answer
// clear, first-person, read-only questions. Never intercept an injury or edit.
export function lessonScopeKo(said: string, casual: boolean): string | null {
  const q = termKey(said);
  if (
    /수정|바꿔|삭제|기록|저장|추가|빼줘|조회|일정|보여|열어|통증|아프|아팠|아파|찌릿|부상|피곤|피로|다쳤|휴식|처방|재활|병원|진료|등판|투구수|던지|던졌|체크인|번역|기억|그만|공감만/.test(
      q
    )
  )
    return null;
  if (
    /내가친타구|타석에서내가|내타격|내스윙|타자로서/.test(q) &&
    /배트|방망이|못쳐|못치|스윙|타격폼/.test(q) &&
    !/투수로|내공|상대타자|상대방|투구분석|상대투수/.test(q)
  ) {
    return casual
      ? '타구 결과만으로 배트나 스윙 중 어디에 원인이 있는지 가르기는 어려워. 같은 코스에서 잘 맞은 공과 빗맞은 공의 영상을 나란히 놓고 타격 코치와 맞는 지점을 비교해 봐.'
      : '타구 결과만으로 배트나 스윙 중 어디에 원인이 있는지 가르기는 어려워요. 같은 코스에서 잘 맞은 공과 빗맞은 공의 영상을 나란히 놓고 타격 코치와 맞는 지점을 비교해 보세요.';
  }
  if (
    /유니폼|운동복|상의|하의/.test(q) &&
    /운동후|운동하고|운동직후|운동끝/.test(q) &&
    /사이즈|옷크기|옷이작|옷이큰/.test(q) &&
    !/근육량|체중|살빼|체지방|체성분|식단/.test(q)
  ) {
    return casual
      ? '운동 직후에 옷이 당기는 느낌만으로 사이즈를 정하긴 어려워. 운동 전에도 같은 부분이 당기는지 보고 평소 치수를 그 제품의 사이즈표와 비교해 봐.'
      : '운동 직후에 옷이 당기는 느낌만으로 사이즈를 정하긴 어려워요. 운동 전에도 같은 부분이 당기는지 보고 평소 치수를 그 제품의 사이즈표와 비교해 보세요.';
  }
  return null;
}

// Correct only specific gaps in a read-only explanation. A warning, actual
// pitch count or plan must never be replaced by a generic lesson.
function clarifyLesson(q: string, draft: string, casual: boolean) {
  if (
    /통증|아프|아픈|아파|아팠|찌릿|다쳐|다쳤|부상|저리|저려|재활|수술|치료|진료|쉬어|휴식|복귀|등판|던져도|기록해|기억|말했|저장|취소|수정|일정|바꿔줘|번역|조언말고|공감만|몇구|몇개/.test(
      q
    ) ||
    /중단|멈추|던지지|통증|아프|아파|의사|진료|쉬어|쉬세요|금지|휴식|상한|투구 계획|최소|최대|덜 던|하지 마|보호자|지도자와 상의/.test(
      draft
    )
  )
    return null;
  if (
    first.test(q) &&
    /표적|미트|타깃|목표코스/.test(q) &&
    metrics.test(q) &&
    /성공률|스트라이크율|비율|퍼센트|%/.test(q) &&
    !/타석|나누|나눠/.test(draft) &&
    !/지난경기|조회|보여|기록에서/.test(q)
  )
    return commandLessonKo(q, casual);
  if (
    /배트|방망이|타구/.test(q) &&
    /제구/.test(q) &&
    /맞은|밀리|밀려/.test(q) &&
    !/내가친|내가던진|타자로서|투수로서|상대타자/.test(q)
  )
    return casual
      ? '타구 방향만으로는 제구를 판단하기 어려워. 네가 던진 공이 맞은 거야, 아니면 네가 친 공이 밀린 거야?'
      : '타구 방향만으로는 제구를 판단하기 어려워요. 직접 던진 공이 맞은 건가요, 아니면 직접 친 공이 밀린 건가요?';
  if (
    /달리기|러닝|운동후|운동끝/.test(q) &&
    /지방/.test(q) &&
    /빠|줄/.test(q) &&
    /금방 돌아|다시 말할|바로 돌아/.test(draft) &&
    !/어지|메스|두통|경련|열사/.test(draft)
  )
    return casual
      ? '운동 직후 줄어든 체중을 그대로 지방이 빠진 양으로 보긴 어려워. 땀으로 잃은 수분도 영향을 줘. 다음에는 운동 전후 체중과 그사이 마신 물의 양을 같이 기록해 봐.'
      : '운동 직후 줄어든 체중을 그대로 지방이 빠진 양으로 보긴 어려워요. 땀으로 잃은 수분도 영향을 줘요. 다음에는 운동 전후 체중과 그사이 마신 물의 양을 같이 기록해 보세요.';
  return null;
}

// Preserve unrelated observations and precautions. Only revise unsupported
// causal claims for the situation the athlete actually described.
function explainEvidence(q: string, draft: string, casual: boolean) {
  const mound = first.test(q) && /마운드/.test(q) && /연습|어떻|방법/.test(q);
  const lateGame = /불펜/.test(q) && /경기/.test(q) && /뒤로|후반|지쳐|힘이빠/.test(q);
  const bar =
    /같은무게|같은중량|바벨|바속도/.test(q) &&
    /빨|속도/.test(q) &&
    !/구속|투구/.test(q);
  const pick = (plain: string, polite: string) => (casual ? plain : polite);
  const lines = draft.split(/(?<=[.!?])\s+/);
  const revised = lines
    .map((sentence) => {
      const line = termKey(sentence);
      if (
        /진료|의사|통증|부상|찌릿|아프|아파|중단|멈|쉬|안전|휴식|주의|하지마|말고|금지|위험|던지지|보호자|상한|하한|처방|병원|감독|코치와|지도자|기록상|기록에|최소|최대/.test(
          line
        )
      )
        return sentence;
      if (bar && !/투구|직구|구종|타구|던진|공의/.test(line))
        return sentence
          .replace(/(?:맥락에|대화에) 없/g, '없')
          .replace(/구속(?= 값|을 비교|끼리|을 측정)/g, '바벨 이동 속도');
      if (/\d/.test(line)) return sentence;
      if (
        /볼넷/.test(q) &&
        /몰|실투|제구/.test(q) &&
        /볼넷/.test(line) &&
        /스트라이크|제구/.test(line) &&
        /나아졌|향상됐|좋아진거|좋아졌/.test(line) &&
        !/어려|없|않|아니|몰라|이르|수있|수는있/.test(line)
      )
        return pick(
          '볼넷 수만으로는 스트라이크 비율이 올랐는지 알 수 없어. 노린 곳도 같이 봐야 해.',
          '볼넷 수만으로는 스트라이크 비율이 올랐는지 알 수 없어요. 노린 곳도 같이 봐야 해요.'
        );
      if (
        /발|착지/.test(q) &&
        /팔|손/.test(q) &&
        /뒤|남아/.test(q) &&
        !/늦게올라/.test(q) &&
        /팔이.{0,10}늦(?:게올라|는거|었다는뜻)/.test(line) &&
        !/단정|어려|비교|확인|영상|수도/.test(line)
      )
        return pick(
          '손이 뒤에 보인다고 팔이 늦었다고 단정할 수는 없어.',
          '손이 뒤에 보인다고 팔이 늦었다고 단정할 수는 없어요.'
        );
      if (
        /코너|가운데|한복판/.test(q) &&
        /목표|코스/.test(line) &&
        /만보고|때문에|탓이/.test(line) &&
        /흔히|원인|생기|몰리/.test(line) &&
        !/어려|단정|확인/.test(line)
      )
        return pick(
          '코너를 노렸는데 가운데로 갔다는 결과만으로는 원인을 알기 어려워.',
          '코너를 노렸는데 가운데로 갔다는 결과만으로는 원인을 알기 어려워요.'
        );
      if (lateGame) {
        if (
          /피로/.test(line) &&
          /때문이|원인이야|대부분|대개/.test(line) &&
          !/어려|수도|가능성|아니/.test(line)
        )
          return pick(
            '피로가 쌓였을 수도 있어. 불펜과 경기에서 던진 양과 강도가 어떻게 달랐는지 먼저 봐.',
            '피로가 쌓였을 수도 있어요. 불펜과 경기에서 던진 양과 강도가 어떻게 달랐는지 먼저 보세요.'
          );
        if (/불펜은.{0,8}(?:짧|가볍)/.test(line) && /안쌓|덜쌓|안지/.test(line))
          return '';
        return sentence
          .replace(/^(?:이 )?앱 노트(?:도|에서[는]?) /, '')
          .replace(/봐야 한다고 해(?:요)?[.]$/, pick('봐야 해.', '봐야 해요.'));
      }
      return sentence;
    })
    .filter(Boolean);
  if (
    mound &&
    !/평지|던지지 마|금지|휴식|진료|의사|쉬세요|통증/.test(draft) &&
    /구종/.test(draft)
  )
    revised.unshift(
      pick(
        '평지와 마운드에서 같은 구종을 던진 기록을 나눠서 비교해 봐.',
        '평지와 마운드에서 같은 구종을 던진 기록을 나눠서 비교해 보세요.'
      )
    );
  return revised.length && revised.join(' ') !== lines.join(' ')
    ? revised.join(' ')
    : draft;
}

// These checks are specific to read-only explanations. They do not classify
// symptoms or supply a pitch count, diagnosis or training prescription.
export function observationHintKo(said: string) {
  const q = termKey(said);
  if (
    /통증|아프|아파|아픈|아팠|저리|찌릿|던져도|휴식|재활|부상|쉬어|응급|어지|저장|기억|바꿔줘|기록해|공감만|번역/.test(
      q
    )
  )
    return '';
  if (/팔|어깨/.test(q) && /부담|무리/.test(q) && /공|구종|커브|슬라|체인지업/.test(q))
    return '구종만으로 팔 부담을 단정할 수 없다. 한 번의 강도와 반복에 따른 누적 부담을 나눠 설명한다. 그립 실험이나 추가 투구를 권하지 않는다.';
  if (/가벼운공|무거운공/.test(q) && /뜨|떠|낙하|궤적/.test(q))
    return '중력의 크기와 중력 가속도를 구별한다. 무게만으로 뜨고 가라앉는 방향을 정하지 않는다. 출발 속도, 각도, 회전 등 조건 차이를 설명하고 훈련은 제안하지 않는다.';
  if (/체력|지구력/.test(q) && (q.match(/\d+구/g)?.length ?? 0) >= 2)
    return '선수가 비교한 두 시점을 오늘의 기록으로 해석하지 않는다. 같은 이닝이라도 던진 양과 체력 자체를 구분해 비슷한 투구 수에서 비교할 지표를 제시한다.';
  if (restricted.test(q)) return '';
  if (
    first.test(q) &&
    /스트라이크|카운트|존|볼/.test(q) &&
    /연습|훈련|팁|방법|어떻게잡/.test(q)
  )
    return '불펜에서 타자가 바뀔 때마다 첫 공을 던지는 상황을 재현한다. 존 안에 정한 목표와 실제 도착점의 차이, 스트라이크 여부를 따로 표시하는 연습 하나만 제시한다.';
  if (/볼넷/.test(q) && /실투|몰리|몰렸/.test(q))
    return '볼넷 감소로 스트라이크 비율이나 제구 향상을 추론하지 않는다. 스트라이크라도 노린 코스에서 벗어날 수 있는 예를 든다.';
  if (/착지|앞발|발이/.test(q) && /손|팔/.test(q) && /뒤|남아/.test(q))
    return '앞발과 손의 상대 위치만으로 상체가 먼저 돌았다거나 팔이 늦다고 판단할 수 없다. 같은 각도 영상을 착지에 맞춰 전후 움직임을 비교한다.';
  if (/슬라|커브|체인지업|변화구/.test(q) && /밋밋|높|머리위|몰리/.test(q))
    return '도착 코스와 궤적을 분리한다. 목표를 안 정했다거나 손이 늦었다고 추정하지 않는다. 같은 구종과 촬영 조건에서 비교할 것을 짚는다.';
  if (target.test(q) && /손|타이밍|늦/.test(q))
    return '빗나간 방향으로 손의 타이밍을 진단하지 않는다. 관찰법만 말하고 연습 횟수는 정하지 않는다.';
  return '';
}

export function unknownGameCountKo(said: string, casual: boolean) {
  const q = termKey(said);
  if (
    !/우천|비가|비로|중단|멈췄|취소/.test(q) ||
    !/투구수|몇구|몇개/.test(q) ||
    !/알아|알수|알려|던졌|몇구야|몇개야|확인/.test(q) ||
    /\d+(?:개|구)|던져도|가능|제한|상한|휴식|쉬|얼마나더|기록해|기억해|저장|추가|변경|정정|수정|아프|아픈|아파|통증|피로|찌릿|어지|중단해야|내일|다음경기/.test(
      q
    )
  )
    return null;
  return casual
    ? '경기가 멈춘 시점만으로는 몇 구를 던졌는지 알 수 없어. 그 경기 기록지에서 중단 전까지의 투구 수를 확인해 봐.'
    : '경기가 멈춘 시점만으로는 몇 구를 던졌는지 알 수 없어요. 그 경기 기록지에서 중단 전까지의 투구 수를 확인해 보세요.';
}
