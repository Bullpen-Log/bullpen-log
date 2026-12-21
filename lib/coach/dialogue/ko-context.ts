// Rebuild from the consent-filtered thread on each turn. This is not a saved
// goal. Never treat a coach's suggested percentage as the athlete's choice.
type Plan = { pitch: string; aim: string; effort?: number };
type Turn = { role: string; text: string };
const compact = (s: string) => s.normalize('NFKC').replace(/\s/g, '');
const distinct = (a: string[]) => [...new Set(a)];
const stop =
  /아프|아팠|아파|통증|피로|다쳤|다치|부상|찌릿|재활|진료|위험|어깨|팔꿈치|경기|던졌|지난|어제|모레|내일|다음주|다른얘기|화제|메디신볼|스쿼트|웨이트|벤치프레스|식사|먹었|친구|동료|후배|선배|다른선수|코치가|네가|너가|너는|추천한|["“”‘’]/;
const example = /만약|예시|예를|가령|가정해|가정하|가정으로|라고치고/;
const speculation =
  /이라면|던지면|바꾸면|어떨|어때|좋을까|추천|정답|할까|해볼까|맞아|맞지|[?]/;
const commands =
  /저장|등록|기록해|바꿔|수정해|설정해|취소해줘|반영해|적용해|추가해|기억해둬/;
const clearEffort =
  /(?:강도|힘|세기|퍼센트|비율|숫자)(?:은|는|를|만)?(?:일단|아직)?(?:미정|보류|취소|빼|나중에|정하지않|안정|정하지말|정한게없)/;
const recap =
  /요약|정리|뭐였|어떻게되지|말해줄|다시말해|알려|뭐지|정했었|기억나|정했지/;
const field = /구종|코스|목표|강도|힘|세기|정한|정했|노리|퍼센트|세가지/;
const edit =
  /정정|말고|바꿀|바꿨어|변경할|변경했|수정할|수정했|할래|정했|할게|하기로|(?:코스|구종|목표|세기|힘|강도)만.+(?:로|쪽|데)$/;
const goal = /목표|계획|할거|볼거|던질거|던질생각|노릴거|할래|하기로|정했|할게/;
const practice = /이번|다음|오늘|불펜|피칭|연습|훈련/;

function extract(s: string, kindsOf: (s: string) => string[]) {
  const values = s.split(/말고|아니라/).at(-1)!;
  const pitches = kindsOf(values);
  const aims = distinct(
    values.match(/몸쪽|안쪽|바깥쪽|가운데|외곽|인코스|아웃코스/g) ?? []
  );
  const efforts = distinct(values.match(/\d+(?=%|퍼센트|퍼(?![가-힣]))/g) ?? []);
  const effort = efforts.length ? Number(efforts[0]) : undefined;
  if (
    pitches.length > 1 ||
    aims.length > 1 ||
    efforts.length > 1 ||
    (effort != null && (effort < 1 || effort > 100)) ||
    /[~〜–\-+]|\d[.,]\d|이상|이하|정도|쯤|전력|가볍게|강하게|약하게|반만|절반|높게|낮게|높은|낮은|또는|아니면|번갈아|빼고|하지않|안할/.test(
      values
    )
  )
    return null;
  return { pitch: pitches[0], aim: aims[0], effort };
}

function readTurn(prior: Plan | null, s: string, kindsOf: (s: string) => string[]) {
  if (
    stop.test(s) ||
    commands.test(s) ||
    /목표취소|처음부터|전부취소|계획취소|다잊어|다시시작/.test(s)
  )
    return null;
  if (example.test(s)) return prior && { plan: prior, changed: false };
  let plan = prior;
  let changed = false;
  const parts = s.split(/(?<!\d)[.!]+|[.!]+(?!\d)|(?<=\?)/).filter(Boolean);
  for (const part of parts) {
    if (
      speculation.test(part) ||
      recap.test(part) ||
      /바꾸지|변경하지|아직그대로/.test(part)
    )
      continue;
    if (clearEffort.test(part) && plan) {
      if (kindsOf(part).length || /몸쪽|바깥쪽|안쪽|가운데/.test(part)) return null;
      plan = { ...plan, effort: undefined };
      changed = true;
      continue;
    }
    const initial = practice.test(part) && goal.test(part);
    if (/체감|단계|점만점|[0-9]점|[0-9]할|%미만|%넘게/.test(part)) return null;
    if (!initial && !(plan && (edit.test(part) || (changed && field.test(part))))) {
      if (
        plan &&
        (kindsOf(part).length ||
          /몸쪽|바깥쪽|안쪽|가운데|%|퍼센트|강하게|약하게|전력|취소|철회/.test(part))
      )
        return null;
      continue;
    }
    if (plan && /말고|아니라/.test(part)) {
      const rejected = extract(part.split(/말고|아니라/)[0], kindsOf);
      if (
        !rejected ||
        (rejected.pitch && rejected.pitch !== plan.pitch) ||
        (rejected.aim && rejected.aim !== plan.aim) ||
        (rejected.effort != null && rejected.effort !== plan.effort)
      )
        return null;
    }
    const patch = extract(part, kindsOf);
    // A strike rate, target accuracy or velocity is not throwing effort.
    if (
      /스트라이크율|성공률|제구율|확률|비율로|구속|적중률|명중률|비중|비율은|정확도|회전수|[0-9]할/.test(
        part
      )
    )
      return null;
    if (!patch || (patch.effort == null && /%|\d퍼/.test(part))) return null;
    if (initial && !/그대로|유지|정정|말고/.test(part)) {
      if (!patch.pitch || !patch.aim) return null;
      plan = patch;
    } else if (plan && (patch.pitch || patch.aim || patch.effort != null)) {
      plan = {
        pitch: patch.pitch ?? plan.pitch,
        aim: patch.aim ?? plan.aim,
        effort: patch.effort ?? plan.effort,
      };
    } else continue;
    changed = true;
  }
  return plan && { plan, changed };
}

export function selectedPractice(history:readonly Turn[], kindsOf:(s:string)=>string[]) {
  let previous: Plan | null = null;
  for (const turn of history.filter((t) => t.role === 'user').slice(-8)) {
    previous = readTurn(previous, compact(turn.text), kindsOf)?.plan ?? null;
  }
  return previous;
}

export function practiceReplyKo(
  said: string,
  history: readonly Turn[],
  casual: boolean,
  kindsOf: (s: string) => string[]
) {
  const q = compact(said);
  if (
    stop.test(q) ||
    commands.test(q) ||
    example.test(q) ||
    /추천|어때|좋을까|어떻게해야|조언|왜|방법|몇구|구속|몇번째|몇회|원인|주의|도돼|괜찮|비교|말해줄까|세트|운동|메뉴|일정|무게|중량|루틴|몸상태|식단|체크인|내일은|모레/.test(
      q
    )
  )
    return null;
  // An unambiguous declaration is a conversation update, not permission to
  // create a calendar goal. Leave requests, comparisons and advice to chat.
  if (/불펜|피칭/.test(q) && /%/.test(q) && !/[?]|말고|정정|변경|그대로/.test(q)) {
    const declared = readTurn(null, q, kindsOf)?.plan;
    // Accept a plain declaration only. Any unmatched request or qualification
    // (including health details) stays on the normal conversation path.
    if (declared?.effort != null) {
      const { pitch, aim, effort } = declared;
      const extra = q
        .replace(pitch, '')
        .replace(aim, '')
        .replace(effort + '%', '')
        .replace(
          /이번|오늘|다음|불펜|피칭|연습|목표|구종|코스|강도|세기|힘|제구|던질생각이야|던질거야|노릴거야|정했어요?|정했습니다|할래요?|할게요?|예요|때|으로|로|에|은|는|을|를|야|[,.!]/g,
          ''
        );
      if (!extra)
        return (
          '이번 연습은 ' +
          pitch +
          ', 목표 코스는 ' +
          aim +
          ', 힘은 ' +
          effort +
          '%' +
          (casual
            ? '로 정했구나. 이 비율을 앱의 체감 강도 점수로 바로 바꿀 수는 없어.'
            : '로 정하셨네요. 이 비율을 앱의 체감 강도 점수로 바로 바꿀 수는 없어요.')
        );
    }
  }
  const summary = field.test(q) && recap.test(q);
  if (
    /먹|약물|병원|통증|취소해|피칭수|제구율|확률|성공률|정확도|스트라이크율|주간|목표달성/.test(
      q
    )
  )
    return null;
  if (
    !summary &&
    !edit.test(q.replace(/[.!]+$/, '')) &&
    !clearEffort.test(q) &&
    !/정정|구종만|코스만/.test(q)
  )
    return null;
  const previous = selectedPractice(history,kindsOf);
  if (!previous) return null;
  if (
    summary &&
    !edit.test(q) &&
    (kindsOf(q).length || /%|몸쪽|바깥쪽|가운데|안쪽/.test(q))
  )
    return null;
  const current = readTurn(previous, q, kindsOf);
  if (
    !current ||
    (current.changed && practice.test(q) && !/정정|그대로|유지/.test(q)) ||
    (!current.changed && !summary)
  )
    return null;
  const { pitch, aim, effort } = current.plan;
  const result = '구종은 ' + pitch + ', 목표 코스는 ' + aim;
  const particle = /가운데|코스$/.test(aim) ? '로' : '으로';
  return effort == null
    ? result +
        particle +
        (casual
          ? ' 잡았어. 강도는 아직 정하지 않았어.'
          : ' 잡으셨어요. 강도는 아직 정하지 않으셨어요.')
    : result + ', 강도는 ' + effort + '%' + (casual ? '로 정했어.' : '로 정하셨어요.');
}
