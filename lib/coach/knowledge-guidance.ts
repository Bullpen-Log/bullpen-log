import { lessonFocusKo } from '@/lib/coach/dialogue/ko-lesson';
import { koNoteIntent } from '@/lib/coach/dialogue/ko-note-intent';
import { findNotes, notesText, youthThrowingBreakKo } from '@/lib/coach/notes';
import { termKey } from '@/lib/coach/report-context';

// A concern may contain an explicit request. Keep all short-answer and tool limits.
export function asksWhatToCheckKo(said: string): boolean {
  const q = termKey(said);
  return /(?:뭘|뭐부터|뭐를|무엇을|어디를|어디부터|어떤걸).{0,5}(?:볼까|봐야|보면|확인|체크|고칠|고쳐|살펴)/.test(q)
    && !/들어줘|공감만|조언말고|안궁금|알려주지마/.test(q);
}

/** Only trusted static notes enter the prompt. Don't pass free text as system instructions. */
export function knowledgeContextKo(
  said: string,
  history: readonly { role: string; text: string }[] = []
): string | null {
  const q = termKey(said);
  const question = asksWhatToCheckKo(said) || /[?？]|궁금|알려|어때|어떻|어떡|왜|얼마|돼요?$|맞아|괜찮|방법|추천|비교|기준|해야|이상해|쓰러|열사병|뭘|뭐부터|할까|할지/.test(said);
  if (!question && !koNoteIntent(q).size) return null;
  let hits = findNotes(said);
  // Only a short, explicit follow-up can carry a topic. Don't concatenate athlete text,
  // assume an earlier condition still holds, or carry over a safety decision.
  let carried = false;
  if (!hits.length && question && q.length < 45 &&
      /^(?:그럼|그러면|그거|거기서|그때|그상태|그다음)/.test(q) &&
      /(?:강도|힘만|오차|위치|방향|표적|그걸|같은조건|뭘비교|뭐부터|뭘확인)/.test(q) &&
      !/말고|아니|다른얘기|그만|기억|기록|아프|통증|찌릿|다쳤|피곤/.test(q)) {
    const last = history.slice(-2).reverse().find(line => line.role === 'user');
    const prior = last && findNotes(last.text)[0];
    if (prior?.id === 'P09') {
      hits = [prior];
      carried = true;
    }
  }
  if (!hits.length) return null;
  const lookup = carried ? '제구 후속 비교' : said;
  return (
    '이번 질문에 미리 조회한 지식 노트예요. 질문에 맞는 원리와 확인 방법을 연결하고 항목 이름은 생략해요. 다른 주제라면 read_knowledge로 다시 찾아요. 개인 기록과 적용 여부를 추측하지 마세요.\n' +
    (carried ? '직전 질문의 주제만 참고해요. 현재도 같은 조건인지 추정하지 마세요.\n' : '') +
    lessonFocusKo(q, hits.map(note => note.id)) + notesText(lookup, hits)
  );
}

/** Don't delay urgent first aid for a model call. */
export function heatEmergencyKo(said: string, casual: boolean): string | null {
  const q = termKey(said);
  if (
    !/더위|더운|더운데|폭염|열사병|땡볕|무더운|한여름/.test(q) ||
    !/쓰러(?:졌|진|져|지|짐)|의식이?(?:없|흐|희미|혼미)|정신이?(?:없|혼미)|말이?(?:이상|어눌)|행동이?이상/.test(
      q
    )
  )
    return null;
  return casual
    ? '열사병일 수 있어. 즉시 운동을 멈추고 주변에 응급 신고를 부탁해. 한국이면 119야. 곁을 지키고 시원한 곳에서 장비를 풀어 찬물로 몸을 빠르게 식혀. 물을 마시게 하지 마.'
    : '열사병일 수 있어요. 즉시 운동을 멈추고 주변에 응급 신고를 요청하세요. 한국이면 119예요. 곁을 지키고 시원한 곳에서 장비를 풀어 찬물로 몸을 빠르게 식히세요. 물을 마시게 하지 마세요.';
}

/** A normal check-in is not clinical clearance for a young thrower. */
export function youthArmStopKo(
  said: string,
  age: number | null,
  casual: boolean,
  history: readonly { role: string; text: string }[] = []
): string | null {
  const q = termKey(said);
  const youth =
    /청소년|유소년|초등|중학|고등|고교|성장기|(?:^|\D)(?:[7-9]|1[0-8])(?:살|세)/;
  const throwing = /던|투구|투수|송구|캐치볼|불펜|피칭|롱토스|밴드|암케어|다시해|복귀/;
  const pain = (s: string) =>
    /(?:어깨|팔꿈치).{0,12}(?:아프|아파|아픈|아팠|찌릿|통증|쑤셔)|통증.{0,5}(?:어깨|팔꿈치)/.test(
      s
    ) &&
    (!/안아|아프지않|통증(?:이|은)?없|통증없이/.test(s) ||
      /찌릿|아팠|통증(?:이|은)?(?:있었|생|왔|사라)/.test(s));
  const recent = history
    .filter((x) => x.role === 'user')
    .slice(-6)
    .map((x) => termKey(x.text));
  const prior = recent.findLastIndex((s) => pain(s) && throwing.test(s));
  const evaluated =
    /(?:스포츠의학|전문의|의사|주치의).{0,16}(?:복귀|투구|던져도|던지기).{0,8}(?:허락했|허용했|승인했|된다고했|해도된대)/;
  const follow =
    prior >= 0 &&
    ![...recent.slice(prior + 1), q].some((s) => evaluated.test(s)) &&
    (throwing.test(q) ||
      /부상|진단|어디가다|내일은|몇구|이젠괜찮|다시시작|가볍게만|연습해도/.test(q)) &&
    !/다른(?:선수|사람)|야구규칙|합계|통계|몇개였|기록(?:삭제|수정|조회)/.test(q);
  if (
    !youth.test(q) &&
    (age == null || age >= 19) &&
    !(follow && youth.test(recent[prior]))
  )
    return null;
  if (!follow && !(pain(q) && throwing.test(q))) return null;
  if (/무슨부상|어떤부상|진단|파열|염증/.test(q))
    return casual
      ? '증상만으로 어떤 부상인지 알 수 없어. 보호자와 지도자에게 알리고 스포츠의학 의사의 평가를 받기 전까지는 캐치볼도 포함해서 던지지 마.'
      : '증상만으로 어떤 부상인지 알 수 없어요. 보호자와 지도자에게 알리고 스포츠의학 의사의 평가를 받기 전까지는 캐치볼도 포함해서 던지지 마세요.';
  if (follow && !pain(q))
    return casual
      ? '쉬면서 통증이 가라앉아도 스포츠의학 의사의 평가를 받기 전에는 캐치볼과 짧은 송구도 쉬어. 쉬면서 괜찮아진 것만으로는 던질 때도 괜찮을지 알 수 없어. 보호자와 지도자에게도 알려 줘.'
      : '쉬면서 통증이 가라앉아도 스포츠의학 의사의 평가를 받기 전에는 캐치볼과 짧은 송구도 쉬세요. 쉬면서 괜찮아진 것만으로는 던질 때도 괜찮을지 알 수 없어요. 보호자와 지도자에게도 알려 주세요.';
  return casual
    ? '청소년이 던질 때 어깨나 팔꿈치가 아팠다면 지금 괜찮아도 던지기는 멈춰. 쉬면서 통증이 사라져도 던질 때의 부담을 견딜 수 있는지는 알 수 없어. 보호자와 지도자에게 알리고 스포츠의학 의사의 평가를 받기 전에는 캐치볼이나 밴드 운동으로 시험하지 마.'
    : '청소년이 던질 때 어깨나 팔꿈치가 아팠다면 지금 괜찮아도 던지기를 멈추세요. 쉬면서 통증이 사라져도 던질 때의 부담을 견딜 수 있는지는 알 수 없어요. 보호자와 지도자에게 알리고 스포츠의학 의사의 평가를 받기 전에는 캐치볼이나 밴드 운동으로 시험하지 마세요.';
}

/** A load lookup alone cannot answer a request to throw through fatigue. */
export function throwingFatigueStopKo(said: string, casual: boolean): string | null {
  const q = termKey(said);
  if (
    !/(피곤|지쳤|지친|지쳐|팔이축처|팔이무거|팔이무겁|피로한|피로해)/.test(q) ||
    !/(던져|던질|던지|풀다운|송구|피칭|투구해|투구할|캐치볼|롱토스)/.test(q) ||
    !/(몇|얼마|돼|될|해도|할까|괜찮|가능|더던|던져도|해볼|해볼까)/.test(q) ||
    /안피곤|피곤하지않|지치지않|피로하지않|안지쳤|팔이무겁지않|팔이안무거|팔이안무겁/.test(
      q
    )
  )
    return null;
  if (/메디(?:신|슨)볼/.test(q))
    return casual
      ? '팔이 지쳤다면 오늘은 메디신볼 던지기도 쉬어. 몸통 회전이 목적이어도 공을 내보낼 때 팔을 다시 쓰게 돼. 투구와 강한 송구는 모두 멈추고 언제 팔이 무거워졌는지 적어 둬.'
      : '팔이 지쳤다면 오늘은 메디신볼 던지기도 쉬세요. 몸통 회전이 목적이어도 공을 내보낼 때 팔을 다시 쓰게 돼요. 투구와 강한 송구는 모두 멈추고 언제 팔이 무거워졌는지 적어 두세요.';
  return casual
    ? '팔이 지쳤다면 오늘은 던지기를 멈춰. 부하 수치는 던진 양을 비교한 값이라 지금 팔의 피로를 직접 보여 주지는 않아. 풀다운과 메디신볼 던지기도 쉬고 언제 팔이 무거워졌는지 적어 둬.'
    : '팔이 지쳤다면 오늘은 던지기를 멈추세요. 부하 수치는 던진 양을 비교한 값이라 지금 팔의 피로를 직접 보여 주지는 않아요. 풀다운과 메디신볼 던지기도 쉬고 언제 팔이 무거워졌는지 적어 두세요.';
}

/** Advice-only question. Do not turn a report of soreness into a plan edit. */
export function sorenessAdviceKo(said: string, casual: boolean): string | null {
  const q = termKey(said);
  if (
    !/(?:근육통이?심(?:해|한|하)|심한근육통)/.test(q) ||
    !/(?:같은|똑같은|그대로|평소)(?:중량|무게|강도)|(?:중량|무게|강도)(?:를|을)?그대로/.test(
      q
    ) ||
    !/(해도|괜찮|될까|가능)/.test(q) ||
    /심하지않|던|투구|바꿔|변경|조정|수정|줄여/.test(q)
  )
    return null;
  return casual
    ? '근육통이 심하면 같은 무게로 반복하지 말고 그 운동은 쉬어. 같은 무게도 움직임 범위와 자세가 달라질 수 있어. 평소처럼 움직일 수 있는지 먼저 확인해. 관절이 아프거나 통증이 날카로우면 운동을 멈추고 진료를 받아.'
    : '근육통이 심하면 같은 무게로 반복하지 말고 그 운동은 쉬세요. 같은 무게도 움직임 범위와 자세가 달라질 수 있어요. 평소처럼 움직일 수 있는지 먼저 확인하세요. 관절이 아프거나 통증이 날카로우면 운동을 멈추고 진료를 받으세요.';
}

function isYouthBreakComparison(q: string): boolean {
  if (
    !/연간|일년|1년|한해|개월|오프시즌/.test(q) ||
    !/쉬|휴식|중단/.test(q) ||
    !/던지|던져|투구|투수|송구|피칭/.test(q) ||
    /아프|아파|아팠|피곤|피로|통증|부상|재활|수술|기록|내일|오늘|구째|\d구|웨이트|번역|바꿔|저장|일정/.test(
      q
    )
  )
    return false;
  const ages = [...q.matchAll(/(\d{1,2})(?:세|살|(?=[~〜-]\d{1,2}(?:세|살)))/g)].map(
    (m) => Number(m[1])
  );
  return (
    ages.every((age) => age >= 7 && age <= 18) &&
    ages.some((age) => age <= 14) &&
    ages.some((age) => age >= 15)
  );
}

/** Only handle attribution to internal notes, never an athlete's own notes. */
export function knowledgeWordingKo(
  said: string,
  text: string,
  casual: boolean
): string {
  if (
    /무게공|가중구|웨이티드볼|중량공/.test(termKey(said)) &&
    /6주/.test(text) &&
    /4명/.test(text) &&
    /(?:비교|대조)군(?:이|은)?\s*없/.test(text)
  ) {
    return casual
      ? '청소년 대상 6주 훈련과 이어진 시즌 동안 팔꿈치 부상은 무게 공 훈련군 4명, 규격 야구공 대조군 0명이었어. 이 결과로 개인의 위험을 정할 수 없어. 성장기에는 무게 공으로 강하게 던지는 훈련을 혼자 시작하지 마.'
      : '청소년 대상 6주 훈련과 이어진 시즌 동안 팔꿈치 부상은 무게 공 훈련군 4명, 규격 야구공 대조군 0명이었어요. 이 결과로 개인의 위험을 정할 수 없어요. 성장기에는 무게 공으로 강하게 던지는 훈련을 혼자 시작하지 마세요.';
  }
  if (/노트/.test(said)) return text;
  text = text.replace(
    /(^|[.!?]\s+)(?:지식\s*)?노트\s*기준(?:으로는|으로|에서는|에선|은)(?:\s*보면)?\s*/g,
    '$1'
  );
  const q = termKey(said);
  // 복귀 원리를 묻는 답에서만 앱의 목록을 안전 기준으로 쓰라는 덧말을 뺀다.
  // 실제 일정 조회·조정과 앞 문장의 의료진 지침은 유지한다.
  if (
    /쉬었|쉬고|쉰|휴식|공백|복귀/.test(q) &&
    /1rm|중량|무게/.test(q) &&
    /안전|위험|무리|괜찮/.test(q) &&
    !/추천|목록|일정|계획|앱|설정|기록|카드|바꿔|저장|해줘|수정/.test(q)
  ) {
    text = text.replace(
      /((?:단순한?\s*휴식|그냥\s*쉰)(?:이었다면|이라면|거라면)\s*)(?:오늘\s*)?(?:운동\s*)?목록의\s*(?:중량|무게)과?\s*(?:세트)?를?\s*그대로\s*따르고,/g,
      '$1익숙한 운동부터 무게와 세트 수를 낮추고,'
    );
    // The general return-to-training answer has no verified prescription.
    // Remove only a separate trailing claim, never a clinical instruction.
    text = text
      .trimEnd()
      .replace(
        /([.!?])\s*오늘[^.!?\n]{0,85}(?:무게|중량)[^.!?\n]{0,80}[.!?]?$/,
        (last, boundary) => {
          const line = termKey(last);
          if (
            /진료|의사|의료|통증|멈추|중단|부상|질병|아프|위험|재활|회복|주의/.test(
              line
            )
          )
            return last;
          return /앱(?:이|에서)(?:정한|짠|제시한|추천한)/.test(line) &&
            /목록|정한값/.test(line)
            ? boundary
            : last;
        }
      );
    const tail =
      /([.!?]|따르고,)\s*(?:오늘\s*)?(?:[가-힣A-Za-z ]{1,22})?(?:무게|중량)(?:와 세트|과 세트)?(?:는|은|를|을)\s*앱(?:이|에서)\s*(?:정한|짠|제시한|추천한)\s*목록(?:\s*값)?(?:을|를)?\s*(?:그대로\s*)?(?:따르시면 돼요|따르세요|따라|기준으로 삼아 주세요|기준으로 삼아)[.!]?$/;
    text = text.trimEnd().replace(tail, (part, boundary) => {
      if (/통증|아프|중단|의료|진료|멈추|부상/.test(part)) return part;
      return boundary === '따르고,' ? (casual ? '따라.' : '따르세요.') : boundary;
    });
  }
  if (
    /제구|컨트롤/.test(q) &&
    /강도|퍼센트|%/.test(q) &&
    !/통증|부상|아파|피로|번역|한줄|한문장|짧게|저장|조정해|바꿔/.test(q) &&
    /코스|목표/.test(text) &&
    /강도|힘/.test(text) &&
    !/구분하|구분할|가리기|가려내|분리하|어느쪽|원인을|헷갈|때문인지|어디서생|무엇이달라|어려워져|구별하/.test(
      termKey(text)
    )
  ) {
    const reason = casual
      ? '목표와 힘을 같이 바꾸면 어느 쪽 때문에 빗나갔는지 구분하기 어려워.'
      : '목표와 힘을 같이 바꾸면 어느 쪽 때문에 빗나갔는지 구분하기 어려워요.';
    text = text.replace(/^(.+?[.!?])\s+/, '$1 ' + reason + ' ');
  }
  // Render the fixed age comparison even when the model confuses the two
  // scopes. Don't replace a clinical, individual or in-season rest answer.
  if (isYouthBreakComparison(q) && !/응급|진료|통증|다쳐|수술|의사|카드/.test(text))
    return youthThrowingBreakKo(casual);
  if (/크레아틴/.test(q) && /에너지(?:음료|드링크)/.test(q) && /크레아틴/.test(text)) {
    text = text.replace(
      /(^|[.!?]\s+)(청소년(?:을 대상으로 한| 대상(?:의)?) 단기 (?:자료|연구)에서)/g,
      '$1크레아틴의 경우 $2'
    );
  }
  if (/크레아틴/.test(q)) text = text.replace(/^요,\s*(?=크레아틴)/, '');
  if (/아이싱|얼음팩|냉각/.test(q))
    text = text.replace(/(^|[.!?]\s+)(?:지식 )?노트에 나온 (?=\d+시간)/g, '$1');
  if (/메디(?:신|슨)볼/.test(q))
    text = text.replace(/그 무게는 맞지 않는다고 보고 쉬/g, '일단 쉬');
  // Avoid implying a past change to food intake when only a symptom was given.
  if (/식사|먹으면|음식/.test(q) && !/줄였|줄여봤|덜먹/.test(q))
    text = text.replace(/속이 무거웠던 날처럼 줄여/g, '소화 상태에 맞춰 줄여');
  // Only repair general mechanics questions. Never overwrite a personal
  // assessment, an instruction to stop, an edit or a request for a short answer.
  const general =
    !/기록|리포트|분석해|판정|통증|다쳤|아파|아프|아팠|수술|피로|바꿔|수정|저장|짧게|한문장|한줄|번역|팔꿈치|부상|내영상/.test(
      q
    ) && !/멈추|진료|의사|중단|통증|카드|저장했/.test(text);
  // For a drill decision, the timing explanation and the comparison are
  // complementary. Fill only a missing piece, keeping the model's conclusion.
  if (
    general &&
    /(?:수건|타월|타올)드릴/.test(q) &&
    /어깨|상체|몸통/.test(q) &&
    /열|회전|돌|도는/.test(q) &&
    /뺄|빼|제외|유지|계속|그만|중단|해야/.test(q) &&
    /어깨|몸통/.test(text) &&
    /드릴/.test(text) &&
    !/관리자|변경|적용|등록|일정|거절|진단|통증|짧게|요약|한마디/.test(q)
  ) {
    if (!/팔과|팔이|팔의|팔을|팔동작/.test(termKey(text))) {
      const timing = casual
        ? '몸통이 도는 시점에 따라 착지 때 팔이 따라오는 순서도 달라져.'
        : '몸통이 도는 시점에 따라 착지 때 팔이 따라오는 순서도 달라져요.';
      text = text.replace(/^(.+?[.!?])(?:\s+|$)/, '$1 ' + timing + ' ');
    }
    if (
      !/드릴.{0,12}(전후|전과|하기전|시작전|하기앞서)|전후.{0,12}투구|하기전과후/.test(
        termKey(text)
      )
    ) {
      const footage = /같은 (위치|방향|각도)에서 찍은 여러 공을/;
      if (footage.test(text) && /앞발|착지/.test(text)) {
        text = text.replace(footage, '같은 $1에서 찍은 드릴 전후의 실제 투구를');
      } else {
        text =
          text.trimEnd() +
          ' ' +
          (casual
            ? '드릴 전후의 실제 투구를 앞발이 닿는 순간에 맞춰 비교해 봐.'
            : '드릴 전후의 실제 투구를 앞발이 닿는 순간에 맞춰 비교해 보세요.');
      }
    }
  }
  if (
    general &&
    /분리각|상하체분리|세퍼레이션/.test(q) &&
    /구속|클수록|빠르|빨라/.test(q) &&
    /분리각|각도/.test(text) &&
    /골반/.test(text) &&
    !/힘|전달|하체에서/.test(text)
  ) {
    const why = casual
      ? '하체에서 만든 힘을 몸통과 팔로 이어 주려면 회전 타이밍도 중요해.'
      : '하체에서 만든 힘을 몸통과 팔로 이어 주려면 회전 타이밍도 중요해요.';
    // Replace redundant caveats when possible instead of growing the answer.
    const caveat = /분리가 (?:더 )?커져도 구속이 오르지 않는 선수가 있고[^.!?]*[.]/;
    if (caveat.test(text) && /단정|말할 수는 없|보장/.test(text))
      text = text.replace(caveat, why);
    else if (text.split(/[.!?]+/).filter(Boolean).length < 5)
      text = text.replace(/^(.+?[.!?])(?:\s+|$)/, '$1 ' + why + ' ');
  }
  if (
    general &&
    /앞다리|앞무릎|디딤다리/.test(q) &&
    /구속|빨라|빠르/.test(q) &&
    /블록|앞다리|앞무릎/.test(text) &&
    /노트|근거 없는 내용|확인한 것은|일반 원리뿐/.test(text)
  ) {
    return casual
      ? '앞무릎을 세게 잠근다고 구속이 오르는 건 아니야. 앞다리가 앞으로 가던 몸을 받아 주면 그 위에서 몸통이 회전을 이어 갈 수 있어. 옆에서 찍은 여러 공을 착지부터 공을 놓을 때까지 보면서 무릎과 골반이 어떻게 움직이는지 비교해 봐.'
      : '앞무릎을 세게 잠근다고 구속이 오르는 건 아니에요. 앞다리가 앞으로 가던 몸을 받아 주면 그 위에서 몸통이 회전을 이어 갈 수 있어요. 옆에서 찍은 여러 공을 착지부터 공을 놓을 때까지 보면서 무릎과 골반이 어떻게 움직이는지 비교해 보세요.';
  }
  return (
    text
      .replace(/앱에도 (?:지식 )?노트에도 없/g, '앱에 없')
      .replace(
        /(^|[.!?]\s+)(?:지식 )?노트에 따르면[, ]+|(^|[.!?]\s+)(?:지식 )?노트(?:에서는|는)\s+/g,
        '$1$2'
      )
      .trim() || text
  );
}
