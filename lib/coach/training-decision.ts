import { explainPriority } from '@/lib/coach/priority';
import type { DailyPlan } from '@/lib/report/daily-plan';
import { approvedSets } from '@/lib/report/coach-set-change';
import {
  planPrescription,
  readPlanVolume,
  type VolumeSignal,
} from '@/lib/report/volume';
import { readPlanSwaps } from '@/lib/report/plan-swaps';
import type { loadSummary } from '@/lib/report/training-load-report';
import { recordedFilters, type FilterReason } from '@/lib/training/decision-trace';

type Lift = Parameters<typeof approvedSets>[1];
type Summary = ReturnType<typeof loadSummary>;
export const compact = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s()·_-]/g, '');
const dose = /강도|중량|무게|세트|운동량|볼륨|가벼|약해|약한|약하|증량|줄였|줄어/;
const missing =
  /안하는|안했|안해|빠져|왜빼|제외|빠[진졌져지]|뺀|뺐|안(?:나|들어|넣|골|뽑|보|뜬|떠|뜨)|없[어지나죠는을]|누락|빠짐|제한|대신|교체/;
const load = /부하|피로도|피로상태|피로가|피로는/;
const throwing = /던졌|투구량|투구수|등판/;
const change = /바뀌|바뀐|바꾼|바꼈|변경|조정|달라|달라진/;
const afterPitch = (q: string) => throwing.test(q) && change.test(q);

// Only elliptic, read-only questions may inherit the previous exercise.
// Do not infer a reference from an arbitrary new exercise, advice or edit request.
export function followupKind(text: string) {
  const q = compact(text)
    .replace(/[?!？.,~]+$/g, '')
    .replace(
      /^(?:그럼|그러면|근데)?(?:아까|방금)?(?:그운동|이운동|그거|그걸|그게|그건|이건|그종목)?(?:은|는|을|를|이|가)?/,
      ''
    );
  if (/^왜(?:골랐|뽑았|넣었|선택했|선정했)(?:어|지|어요|나요)?$/.test(q))
    return 'choose';
  if (
    /^왜(?:빠졌|제외됐|뺐|안나왔)(?:어|지|어요|나요)?$/.test(q) ||
    /^(?:빠진|제외된)이유(?:가장비(?:야|예요)|가뭐야|알려줘)?$/.test(q)
  )
    return 'exclude';
  if (
    /^(?:왜)?\d+(?:\.\d+)?(?:kg|키로|킬로)(?:이야|였지|이었어|인가요|이에요|야)$/.test(
      q
    ) ||
    /^(?:추천(?:무게|중량)|목표(?:무게|중량)|내가(?:정한|고른|설정한)무게)(?:는|은|도|알려줘|다시알려줘)$/.test(
      q
    ) ||
    /^왜(?:\d+(?:\.\d+)?(?:kg|키로|킬로))?(?:올린거야|내린거야|올렸어|낮췄어|올랐어|줄였어)$/.test(
      q
    ) ||
    /^\d+(?:\.\d+)?(?:kg|키로|킬로)이?내가(?:고른|정한|설정한)무게야$/.test(q) ||
    (/^(?:내가(?:정한|고른|설정한)|내)?(?:목표|추천)?(?:중량|무게)?(?:가|는|은|이)?(?:몇(?:kg|키로|킬로)(?:이야|였지|이었지|야|예요|이에요)?|얼마(?:야|였지|로하라고했지|로하랬지))$/.test(
      q
    ) &&
      /무게|중량|목표|추천|kg|키로|킬로|하라고|하랬/.test(q))
  )
    return 'weight';
  return null;
}

const ranking =
  /추천이야|추천이유|우선|뽑|선정|선택|고른|골랐|골라|넣었|넣은|추천된|추천했|추천한|추천해준|추천해줬|들어간|들어갔|들어가|나왔|메인|본운동|대신|구성|정한기준|배치|고르|포함|채택/;
// "절반으로 줄였다고 왜 안전하지 않아?"는 운동 원리를 묻는 말이다.
// 앱이 정한 값, 실제 변경, 기록 또는 선정 근거가 질문에 있으면 기존 조회를 우선한다.
const asksWeightPrinciple = (q: string) =>
  /중량|무게|1rm/.test(q) &&
  /안전|위험|무리|괜찮|원리/.test(q) &&
  /(?:줄였|낮췄|늘렸|바꿨|올렸)(?:다고|다면|을때|더라도|어도)|1rm|절반|반으로|퍼센트|%/.test(q) &&
  !/추천|기록|일정|계획|앱|부하|피로도|설정|저장|제안|반영|정했|정한|골랐|선정|나왔|계산|몇kg|몇키로|얼마|바꿔줬|줄여줬|왜줄였|왜바꿨/.test(q);

// A symptom, ball flight or body-weight change is not a request to explain
// an exercise selection. Keep explicit plan, load and prescription lookups.
function asksTrainingPrinciple(q: string) {
  if (/추천중량|추천무게|내부하|부하상태|피로도|부하점수|운동부하|훈련부하|일정에서|왜제외|제외된|왜뺐|왜줄였|왜낮췄|왜골랐|왜넣었|선정이유|(?:운동|스쿼트|벤치|런지|프레스|데드리프트|로우|세트)(?:가|이|는|은)?(?:왜)?빠졌/.test(q)) return false;
  if (/(?:힘|기운|체력|몸무게|체중|살|수분|구위|공)(?:이|가|은|는|도|까지)?(?:자꾸|확|쭉|많이|갑자기|너무|[0-9.]+(?:kg|키로|킬로))?빠[졌지진져짐]/.test(q)) return true;
  if (/커브|체인지업|슬라이더|변화구|구종/.test(q) && /피로|부담/.test(q) && !/부하|기록|계획|일정/.test(q)) return true;
  if (/피로|지치|퍼져/.test(q) && /후반|이닝|경기|구속|공이|구위|마운드/.test(q) && !/부하|피로수치/.test(q)) return true;
  if (/몸무게|체중|성장기|키가크|살을빼|다이어트/.test(q) && !/바벨|덤벨|스쿼트|웨이트|추천|세트|설정/.test(q)) return true;
  if (/(?:무거운|가벼운|묵직한|무게가다른)공|공의?무게|야구공/.test(q) && !/운동|세트|일정|제외/.test(q)) return true;
  if (/무게|중량|바벨/.test(q) && /동작속도|바속도|빠르게|빨리움직|움직이는속도/.test(q)) return true;
  return /언제|어느시점|무슨기준|어떨때|올릴때|올리는시점|올려도|증량시기/.test(q) && /증량|무게를?올|중량을?올/.test(q) && !/계산|추천|기록에서|계획|일정/.test(q);
}

export const weightQuery = (text: string) => {
  const q = compact(text);
  return (
    !pastRequest(q) &&
    !asksWeightPrinciple(q) && !asksTrainingPrinciple(q) &&
    !/고중량운동|고중량하체|무게운동|왜.*제외|왜.*빠졌/.test(q) &&
    (/중량|무게|증량|감량|[0-9](?:kg|키로|킬로)|몇(?:kg|키로|킬로)|얼마로(?:하라고했|하랬)/.test(
      q
    ) ||
      followupKind(q) === 'weight') &&
    !/몸무게|체중|구속|다이어트|감량식단|투구수|장비추천|공무게|야구공|메디신볼무게/.test(
      q
    )
  );
};

// Only an explicit read. A request to change a workout still needs the usual confirmation card.
export function trainingQuestion(text: string) {
  const q = compact(text);
  if (/직구|슬라이더|체인지업|커브|구종|포심|투심|포크볼|커터|싱커볼|불펜/.test(q) &&
      /높았|낮았|빠졌|몰렸|빠진|바깥쪽|몸쪽/.test(q) && !/운동|일정|하체|상체|웨이트/.test(q)) return false;
  if (
    /화면|열어|수정해|조절해|만들어|기록해|저장해|해줘|해주[라세]|해줄|해달라/.test(
      q
    ) &&
    !/확인해|설명해|조회해|정리해/.test(q)
  )
    return false;
  if (
    /바꿔|변경해|조정해|수정해|줄여|낮춰|늘려|올려|빼줘|빼주|넣어|다시만들|생성해|해제해|열어|이동해|기록해|삭제해|추천해(?!준|줬|주었)|해도될|해도돼|괜찮을/.test(
      q.replace(/안넣어/g, '')
    )
  )
    return false;
  if (load.test(q) && /무슨뜻|뜻이|용어|정의|원리|일반적|무엇|(?:부하|피로도)(?:가|란|는)?(?:뭐(?:야|예요|에요|지|죠|니|임|$)|뭔가요|뭔지)/.test(q)) return false;
  if (followupKind(q)) return true;
  if (asksWeightPrinciple(q) || asksTrainingPrinciple(q)) return false;
  const why = /왜|이유|원인|근거|어째서|때문|어떤기준/.test(q);
  if (
    /투구강도|피칭강도|등판강도|구속|구종|투구분석|타격|구독|결제/.test(q) &&
    !load.test(q) &&
    !/운동|세트/.test(q)
  )
    return false;
  const workout =
    /운동|오늘일정|하체|상체|스쿼트|벤치|프레스|데드리프트|런지|컬|로우|풀업|푸시업|웨이트|스트렝스|파워|플랭크|어깨|코어|덤벨|바벨|맨몸|케틀벨|점프|풀다운|레이즈|플라이|회복운동|힙쓰러스트|데드버그|스텝업|사이드레터럴|스윙|로테이션|브릿지|브리지|푸쉬업|친업|딥스|스프린트|트라이셉스|푸시다운/.test(
      q
    );
  if (/통증|다쳤|아파|아픈/.test(q) && !missing.test(q) && !/세트|강도/.test(q))
    return false;
  if (/먼저해|첫번째|마지막순서|운동순서|수행순서/.test(q) && !/우선순위|선정/.test(q))
    return false;
  if (
    weightQuery(q) &&
    (why ||
      /몇|어떻게|알려|확인|계산|얼마|추천중량|추천무게|내가(?:고른|정한|설정한)무게/.test(
        q
      ))
  )
    return true;
  if (
    (workout || /우선순위|본운동|메인운동|선정|선택|골랐|뽑았/.test(q)) &&
    ranking.test(q) &&
    (why || /기준|어떻게|알려|설명|우선순위/.test(q))
  )
    return true;
  if (why && afterPitch(q)) return true;
  if (workout && why && /추천이야|추천이유|우선이야|이걸|이거야/.test(q)) return true;
  if (
    load.test(q) &&
    (why ||
      /얼마|어때|어떻|높|낮|상태|알려|보여|확인|조회|어느|정도|어디|어떤|[?？]|부하$|피로도$/.test(
        q
      ))
  )
    return true;
  if (
    /기록|캘린더|알림|코치버튼|투구분석|결제|구독|사용권|동의/.test(q) &&
    !dose.test(q)
  )
    return false;
  return (
    (why &&
      (dose.test(q) ||
        (workout && (missing.test(q) || change.test(q))) ||
        /제외|뺀거|뺐어|빠졌/.test(q))) ||
    (workout && /빠졌|안나왔|안나와|안떠|안보여|없는데|안들어갔|제외됐/.test(q))
  );
}

const reasons: Record<FilterReason, string> = {
  heavyLower: '코치 설정에서 무거운 하체 운동을 피하도록 정해 둬서 제외했어요.',
  overhead: '코치 설정에서 머리 위로 미는 동작을 피하도록 정해 둬서 제외했어요.',
  throwing: '코치 설정에서 던지는 동작을 피하도록 정해 둬서 제외했어요.',
  jump: '코치 설정에서 점프 동작을 피하도록 정해 둬서 제외했어요.',
  equipment: '운동을 만들 때 필요한 장비를 선택하지 않았어요.',
  level: '등록한 운동 경력으로는 이 동작의 난이도나 강도 기준을 충족하지 못했어요.',
  posture: '당시 몸 상태에 따라 피하도록 한 자세가 포함돼 제외했어요.',
  pendingPain: '체크인에서 통증 여부를 더 확인해야 해서 회복 수준으로 제한했어요.',
  rehab: '재활 중인 부위에 큰 힘이 실리는 운동을 제외했어요.',
  nextDay: '등판 다음 날이라 팔로 빠르게 던지는 동작을 제외했어요.',
  pain: '통증 관련 안전 기준에 걸려 제외했어요.',
  discomfort: '불편한 부위에 큰 힘이 실리는 동작을 거르는 기준에 걸렸어요.',
  arm: '팔 피로 때문에 강한 밀기나 던지기 동작을 제한했어요.',
  outing: '등판을 앞두고 무거운 하체 운동을 제외했어요.',
  load: '그때 적용된 부하 구간의 강도 상한을 넘었어요.',
  age: '성장기 선수에게 적용하는 운동 제한에 걸렸어요.',
  condition: '체크인 컨디션을 반영한 강도 상한을 넘었어요.',
  soreness: '전신 근육통을 반영한 강도 상한을 넘었어요.',
  sleep: '수면 부족을 반영한 강도 상한을 넘었어요.',
  safety: '안전 기준에 걸렸어요. 세부 사유는 확인할 수 없어요.',
  lowerBudget: '그날은 무거운 하체 운동을 제한하는 일정이었어요.',
  armBudget: '그날은 팔로 빠르게 던지는 운동을 제한하는 일정이었어요.',
  never: '추천에서 제외하도록 설정해 둔 운동이에요.',
  eligible: '기본 조건은 통과했어요. 최종 구성에 들지 않은 세부 이유는 기록에 없어요.',
  picked: '처음 만든 일정에는 들어 있었어요. 이후에 빠진 이유는 확인할 수 없어요.',
};
const signal: Record<VolumeSignal, string> = {
  belowUsual: '체크인에서 컨디션이 평소보다 낮았어요.',
  sleepShort: '오늘 체크인에 수면 부족으로 기록돼 있었어요.',
  soreHigh: '전신 근육통이 심하다고 기록했어요.',
  effortSpike: '최근 운동에서 느낀 힘듦이 평소보다 높았어요.',
};
const noReason = '만들 당시의 근거가 남아 있지 않아 이유를 확인할 수 없어요.';
function volumeLine(plan: DailyPlan, lifts: Lift[], target?: Lift) {
  const v = readPlanVolume(plan.volume);
  if (!v) return '오늘 일정에 별도로 세트 수나 강도 상한을 조정한 기록은 없어요.';
  if (target && v.exerciseId && v.exerciseId !== target.id)
    return '세트 조정은 다른 운동에만 적용됐어요.';
  const changed = (target ? [target] : lifts).flatMap((ex) => {
    if (!plan.picks.some((p) => p.exerciseId === ex.id && !p.manual)) return [];
    const before = planPrescription(ex, { goal: plan.goal }).sets;
    const after = planPrescription(ex, plan).sets;
    return before && after && before !== after ? [{ ex, before, after }] : [];
  });
  const held = v.intensityStep === -1 ? '오늘 운동의 최대 강도를 낮췄어요.' : '';
  if (v.exerciseId) {
    const row = changed.find((r) => r.ex.id === v.exerciseId);
    if (!row) return noReason;
    const accepted = approvedSets(plan, row.ex);
    const action =
      row.ex.title + '만 ' + row.before + '세트에서 ' + row.after + '세트로 줄였어요.';
    if (accepted) {
      const reason = plan.coachSetChange?.reason;
      const why =
        reason === 'pitch'
          ? '투구 부하를 보고 '
          : reason === 'local'
            ? '해당 부위의 운동 부하를 보고 '
            : '';
      return why + '코치가 제안했고, 동의한 뒤에 ' + action;
    }
    const match =
      /^([가-힣·]{1,18})의 최근 운동량을 고려해 해당 운동만 한 세트 줄였어요\.$/.exec(
        v.why
      );
    return plan.sourceKind === 'custom' && match
      ? match[1] + '의 최근 운동량을 고려해 ' + action
      : noReason;
  }
  if (!changed.length && !held)
    return target
      ? '이 운동의 세트 수는 그대로예요.'
      : '현재 목록에서 세트가 바뀐 운동을 확인할 수 없어요.';
  const signals = plan.decisionIndex?.v === 1 ? plan.decisionIndex.signals : null;
  const why = Array.isArray(signals)
    ? signals
        .filter((k) => Object.hasOwn(signal, k))
        .map((k) => signal[k])
        .join(' ')
    : '';
  const cause = why
    ? why
    : plan.coachVolume === (v.setDelta === 1 ? 'harder' : 'lighter') &&
        signals?.length === 0
      ? '코치와 정한 운동량을 반영했어요.'
      : noReason;
  const sets = changed
    .slice(0, 3)
    .map(
      ({ ex, before, after }) => ex.title + ' ' + before + '세트 → ' + after + '세트'
    );
  return [cause, held, ...sets].filter(Boolean).join('\n');
}

export function exerciseNames<T extends { title: string }>(
  q: string,
  library: readonly T[]
) {
  const names = library.filter(
    (e) => compact(e.title).length >= 2 && q.includes(compact(e.title))
  );
  // Distinguish two questions from a short name embedded in a longer one.
  const exact = names.filter((e) => {
    const title = compact(e.title);
    const longer = names.filter(
      (n) => compact(n.title) !== title && compact(n.title).includes(title)
    );
    return longer
      .reduce((s, n) => s.replaceAll(compact(n.title), ' '), q)
      .includes(title);
  });
  return exact;
}

function planLine(
  q: string,
  plan: DailyPlan,
  library: Lift[],
  shown: Set<string>,
  generatedAt: number
) {
  if (plan.program || plan.programFallback)
    return '프로그램 일정은 오늘 운동의 선택 근거로 설명할 수 없어요.';
  const filters = recordedFilters(plan.decisionIndex, library);
  const lifts = library.filter((e) => shown.has(e.id));
  const exact = exerciseNames(q, library);
  if (
    exact.length === 2 &&
    exact[0].id !== exact[1].id &&
    compact(exact[0].title) === compact(exact[1].title)
  )
    return '같은 이름의 운동이 여러 개라 어느 운동인지 확인할 수 없어요.';
  if (exact.length === 2 && /대신|보다|우선|비교|차이|말고/.test(q)) {
    const edit = plan.loadChange;
    if (
      edit?.replacementId &&
      exact.some((e) => e.id === edit.removedId) &&
      exact.some((e) => e.id === edit.replacementId) &&
      shown.has(edit.replacementId) &&
      !shown.has(edit.removedId)
    ) {
      return (
        '맞춤 운동에서 최근 운동량을 고려해 ' +
        exact.find((e) => e.id === edit.removedId)!.title +
        ' 대신 ' +
        exact.find((e) => e.id === edit.replacementId)!.title +
        ' 동작을 넣었어요.'
      );
    }
    const absent = exact.find((e) => !shown.has(e.id));
    if (
      absent &&
      !plan.picks.some((p) => p.exerciseId === absent.id) &&
      filters.get(absent.id) !== 'eligible'
    ) {
      const reason = filters.get(absent.id);
      if (reason && reason !== 'picked')
        return (
          absent.title +
          ' · ' +
          reasons[reason] +
          ' 그래서 두 운동을 따로 비교하지 않았어요.'
        );
    }
    if (
      absent &&
      (filters.get(absent.id) === 'picked' ||
        plan.picks.some((p) => p.exerciseId === absent.id))
    ) {
      return planLine(
        compact(absent.title) + '왜빠졌어',
        plan,
        library,
        shown,
        generatedAt
      );
    }
    const comparison = explainPriority(
      plan,
      library,
      shown,
      exact.map((e) => e.id)
    );
    if (comparison) return comparison;
    return '두 운동이 같은 자리에서 경쟁한 기록이 없어 어느 쪽을 우선했는지 단정할 수 없어요.';
  }
  const family = q.match(
    /스쿼트|프레스|데드리프트|런지|풀업|플랭크|로우|푸시업|풀다운|레이즈|암컬/
  );
  const choices = exact.length
    ? exact
    : family
      ? library.filter((e) => compact(e.title).includes(family[0]))
      : [];
  const present = choices.filter((e) => shown.has(e.id));
  if (
    !exact.length &&
    family &&
    !/바벨|덤벨|스미스|케틀벨|밴드|머신/.test(q) &&
    present.length === 1 &&
    !missing.test(q) &&
    load.test(q) &&
    /있어|있는|나왔|포함|들어/.test(q)
  ) {
    exact.push(present[0]);
  }
  if (exact.length > 1 || (!exact.length && family)) {
    const examples = choices
      .slice(0, 3)
      .map((e) => e.title)
      .join(', ');
    return '어떤 운동인지 알려 주세요.' + (examples ? '\n' + examples : '');
  }
  const ex = exact[0];
  const specified = q.match(/바벨|덤벨|스미스|케틀벨|밴드|머신/);
  if (
    ex &&
    specified &&
    family &&
    !compact(ex.title).includes(specified[0]) &&
    !(specified[0] === '바벨' && ex.title === '벤치 프레스')
  ) {
    return '장비까지 일치하는 운동 이름을 확인할 수 없어요. 목록에 나온 이름으로 다시 물어봐 주세요.';
  }
  if (!ex) {
    if (afterPitch(q) || (change.test(q) && !missing.test(q) && !dose.test(q))) {
      const removed =
        plan.sourceKind === 'custom' &&
        plan.omitOverhead &&
        plan.pitchBackup?.picks.find(
          (p) =>
            !p.manual &&
            !shown.has(p.exerciseId) &&
            !plan.picks.some((row) => row.exerciseId === p.exerciseId)
        );
      const lift = removed && library.find((e) => e.id === removed.exerciseId);
      if (lift)
        return (
          '현재 투구 부하가 높아 맞춤 운동에서 머리 위로 미는 ' +
          lift.title +
          ' 동작을 뺐어요.'
        );
      if (readPlanVolume(plan.volume)) return volumeLine(plan, lifts);
      return '어떤 운동이 바뀌었는지 이름을 알려주세요. 지금 기록만으로는 변경 원인을 알 수 없어요.';
    }
    if (/하체/.test(q) && /무거|고중량|강한|약한|가벼|고강도|스트렝스/.test(q)) {
      const hit = library.find((e) => filters.get(e.id) === 'heavyLower');
      if (hit)
        return (
          '당시 코치 설정에 무거운 하체 운동 제한이 있어 ' +
          hit.title +
          ' 같은 운동을 뺐어요.'
        );
    }
    if (dose.test(q) && !missing.test(q)) return volumeLine(plan, lifts);
    if (
      ranking.test(q) &&
      /본운동|메인|우선순위|운동구성|선정기준|선택기준|오늘운동.*(고른|골랐|뽑|선정|선택|추천)/.test(
        q
      )
    )
      return (
        explainPriority(plan, library, shown, []) ??
        '본운동을 고른 세부 근거가 남아 있지 않아요.'
      );
    return ranking.test(q) && !missing.test(q)
      ? '어떤 운동을 고른 이유가 궁금한가요?'
      : '어떤 운동이 빠졌는지 알려 주세요.';
  }
  if (shown.has(ex.id)) {
    if (!plan.picks.some((p) => p.exerciseId === ex.id && !p.manual))
      return (
        ex.title + ' 동작은 지금 목록에 있어요. 자동 추천으로 들어갔다는 근거는 없어요.'
      );
    if (dose.test(q) && !missing.test(q)) return volumeLine(plan, lifts, ex);
    if (ranking.test(q) && !missing.test(q) && !load.test(q)) {
      if (
        plan.loadChange?.replacementId === ex.id &&
        !shown.has(plan.loadChange.removedId)
      ) {
        const from = library.find((e) => e.id === plan.loadChange?.removedId);
        if (from)
          return (
            '맞춤 운동에서 최근 운동량을 고려해 ' +
            from.title +
            ' 대신 ' +
            ex.title +
            ' 동작을 넣었어요.'
          );
      }
      return (
        explainPriority(plan, library, shown, [ex.id]) ??
        ex.title +
          ' 동작은 오늘 일정에 있지만 선택 순위를 정한 근거는 남아 있지 않아요.'
      );
    }
    const rule =
      load.test(q) && (plan.sourceKind === 'weight' || plan.sourceKind === 'power')
        ? ' 직접 만든 웨이트와 파워 일정에서는 부위별 운동 부하만으로 자동 제외하지 않아요.'
        : '';
    return ex.title + ' 동작은 오늘 일정에 포함돼 있어요.' + rule;
  }
  if (plan.picks.some((p) => p.exerciseId === ex.id))
    return (
      ex.title +
      ' 동작은 저장된 일정에 있어요. 지금 화면에 보이지 않는 이유는 확인할 수 없어요.'
    );
  const swap = readPlanSwaps(plan).find(
    (s) => s.from === ex.id && s.kind !== 'add' && Date.parse(s.at) >= generatedAt
  );
  if (swap)
    return (
      ex.title +
      ' 동작은 일정을 만든 뒤 ' +
      (swap.kind === 'remove' ? '삭제했어요.' : '다른 운동으로 교체했어요.')
    );
  if (plan.sourceKind === 'custom') {
    if (
      plan.omitOverhead &&
      plan.pitchBackup?.picks.some((p) => p.exerciseId === ex.id && !p.manual)
    )
      return (
        '현재 투구 부하가 높아서 맞춤 운동에서 머리 위로 미는 ' +
        ex.title +
        ' 동작을 뺐어요.'
      );
    const edit = plan.loadChange;
    if (edit?.removedId === ex.id && /^[가-힣·]{1,18}$/.test(edit.group)) {
      const to = lifts.find((e) => e.id === edit.replacementId);
      return (
        edit.group +
        '의 최근 운동량을 고려해 ' +
        ex.title +
        ' 동작을 ' +
        (to ? to.title + ' 동작으로 교체했어요.' : '뺐어요.')
      );
    }
  }
  const reason = filters.get(ex.id);
  if (reason === 'eligible') {
    const evidence = explainPriority(plan, library, shown, [ex.id]);
    if (evidence) return evidence;
  }
  return ex.title + ' · ' + (reason ? reasons[reason] : noReason);
}

const levels = {
  unknown: '기록 부족',
  normal: '보통',
  elevated: '다소 높음',
  high: '높음',
};
export function loadLine(text: string, summary: Summary) {
  const q = compact(text);
  const lower = /하체|다리/.test(q);
  const upper = /상체/.test(q);
  const pitchOnly =
    /투구|던지|던졌|등판/.test(q) &&
    !lower &&
    !upper &&
    !/부위|웨이트|운동부하/.test(q);
  const part = q
    .match(
      /어깨|삼두|이두|전완|가슴|허벅지|햄스트링|둔근|종아리|발목|내전근|코어|광배|등부하/
    )?.[0]
    .replace('등부하', '등');
  const rows = summary.parts.filter((p) =>
    part
      ? p.name.includes(part)
      : lower
        ? /허벅지|햄스트링|둔근|종아리|발목|내전근/.test(p.name)
        : upper
          ? /어깨|가슴|등|삼두|이두|전완|광배/.test(p.name)
          : true
  );
  const bySource = new Map<string, string[]>();
  if (!pitchOnly || part) {
    for (const p of rows.slice(0, 4)) {
      const top = p.sources[0];
      const source = top
        ? top.when + ' ' + top.exercise + ' ' + top.sets + '세트'
        : p.when + ' ' + p.exercise;
      bySource.set(source, [
        ...(bySource.get(source) ?? []),
        p.name + ' ' + levels[p.level],
      ]);
    }
  }
  const lines = [...bySource].map(
    ([source, parts]) => parts.join(' · ') + '\n' + source
  );
  if (!lines.length && !pitchOnly)
    lines.push('해당 부위의 부하를 판단할 운동 기록이 부족해요.');
  const pitch = summary.pitch;
  if (pitchOnly || (!lower && !upper && !part) || q.includes('투구')) {
    if (!pitch && !pitchOnly && !rows.length && !part && !upper && !lower)
      return '아직 운동과 투구 기록이 부족해서 오늘 부하를 판단하기 어려워요.';
    if (!pitch) lines.push('투구 부하를 판단할 기록이 부족해요.');
    else {
      const reason = pitch.reason;
      const day =
        reason?.kind === 'day' ? pitch.recent.find((d) => d.ago === reason.ago) : pitch;
      const evidence =
        reason?.kind === 'repeated'
          ? '최근 3일 중 ' + reason.count + '일 동안 강하게 던졌어요.'
          : reason?.kind === 'nearMax'
            ? '최근 3일 동안 높은 강도로 던진 공이 ' + reason.count + '구예요.'
            : day
              ? day.when + ' ' + day.count + '구 · 평균 강도 ' + day.intensity + '%'
              : '';
      const status = {
        unknown: '투구 기록이 부족해요.',
        normal: '투구 부하는 보통이에요.',
        elevated: '투구 부하가 다소 높아요.',
        high: '투구 부하가 높아요.',
      };
      lines.push([status[pitch.level], evidence].filter(Boolean).join('\n'));
    }
  }
  return lines.join('\n');
}

export function decisionLine(
  text: string,
  plan: DailyPlan | null,
  library: Lift[],
  ids: string[],
  generatedAt: number
) {
  const q = compact(text);
  if (pastRequest(q)) return '지금은 오늘 만든 운동의 근거만 확인할 수 있어요.';
  if (
    load.test(q) &&
    !missing.test(q) &&
    !dose.test(q) &&
    !change.test(q) &&
    !/나왔|들어갔|선정|포함|왜.*있/.test(q)
  )
    return '';
  if (!plan) return '오늘 만든 운동이 없어 선택 이유를 확인할 수 없어요.';
  const line = planLine(q, plan, library, new Set(ids), generatedAt);
  return /중량|무게|증량/.test(q) && !missing.test(q)
    ? line + '\n추천 중량의 계산 근거는 이 기록만으로 알 수 없어요.'
    : line;
}
const pastRequest = (q: string) =>
  /어제|지난|내일(?!정(?:에서|에|의|이|을|은|상|대로|$))|그제|그저께|지난주|저번|전날/.test(q) &&
  !q.includes('오늘') &&
  !/어제.*던졌.*(오늘|는데)/.test(q);
export const asksLoad = (s: string) =>
  !pastRequest(compact(s)) && (load.test(compact(s)) || afterPitch(compact(s)));
