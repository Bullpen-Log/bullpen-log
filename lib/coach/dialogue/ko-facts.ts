import {
  resolveActivity,
  interpretation,
  type Report,
  type Finding,
  type Observation,
} from '@/lib/coach/decision/facts';
import { shiftDateKey } from '@/lib/pitch-stats';
import type { Line } from '@/lib/coach/pitch-grounding';
import type { CoachAiPitchPlan } from '@/lib/coach/dialogue/pitch-count';

type DatedLine = Line & { spokenOn: string };
type Input = {
  said: string;
  today: string;
  history: readonly DatedLine[];
  pitch: Observation['status'];
  count?: number;
  plan?: CoachAiPitchPlan | 'no-consent';
  workout?: Observation['status'];
  yesterday?: Observation['status'];
};
const otherPerson =
  /친구|상대|동생|후배|아들|딸이|다른선수|선배|팀원|누가|다른사람|동료|투수(?:가|는|도)|선수(?:가|는|도)|코치(?:가|님이)|형이|그사람/;
const conditional =
  /만약|가정|예를|예시|했을까|했나|던졌나|던졌는지|기억안|모르겠|라고(?:하면|가정)|던졌다면|했더라면|안했으면|계획대로라면/;

// Keep an explicit assertion before a follow-up question, but never treat
// the question itself (or a quoted example) as an activity report.
function statements(text: string) {
  const q = text
    .replace(/[^\S\n]/g, '')
    .replace(/(정정(?:할게요?|합니다)?)[.!。\n]+(?=(?:오늘(?:은)?)?\d+구)/g, '$1');
  if (/["“”‘’']|예시|예를들|가정/.test(q)) return [];
  const result: string[] = [];
  for (const raw of q.match(/[^.!?。？\n]+[?？]?/g) ?? []) {
    if (otherPerson.test(raw)) continue;
    const part = /[?？]$/.test(raw)
      ? raw.match(/^(.+?(?:던졌|투구했|운동했|먹었)는데)(?=.+[?？]$)/)?.[1]
      : raw;
    if (
      part &&
      !conditional.test(part) &&
      !/앱에기록|기록에는|기록상|기록에따르면|기록을보니|기록된|던졌다고해|던진걸로/.test(
        part
      )
    )
      result.push(part);
  }
  return result;
}
function reportKo(q: string, day: string): Report[] {
  const result: Report[] = [];
  for (const part of q.split(/(?=어제|오늘)/)) {
    if (
      !/^(?:오늘|어제|방금)/.test(part) ||
      /내일|모레|지난주|예정|할거|듯|아마|같아|라면|자는게|했더라도|먹었다면|먹었다고|했다고|하지않을|던질|던진다면|던졌으면|던졌지|던졌을|했다면|했으면|했지|했을|기록상|기록에는|앱에는|이틀|그저께/.test(
        part
      )
    )
      continue;
    const date = part.startsWith('어제') ? shiftDateKey(day, -1) : day;
    const neg =
      /안던졌|못던졌|던지지않았|한구도안|투구(?:는|를)?(?:안|못)했|아직안던졌|투구하지않았/;
    const amount = part.match(/(?<![\d.,~\-])(\d{1,3})구(?:를|만)?(?:던졌|투구했)/);
    if (
      neg.test(part) &&
      /(?:아침|저녁|오전|오후|점심|불펜|캐치볼|전력|경기에서|[1-9]\d*구)/.test(part)
    )
      continue;
    if (neg.test(part)) result.push({ activity: 'pitch', day: date, done: false });
    else if (
      /던졌(?:어|습니다|는데|고|다|어요)|투구했(?:어|습니다|는데|고|다)/.test(part) &&
      !/메디신|수건|공을놓|안던|못던|던졌다고|던졌다는|던졌을|던졌지만아니|던졌어요\?/.test(
        part
      )
    ) {
      // A session count isn't a daily total if multiple numbers appear.
      const n =
        amount && part.match(/\d+구/g)?.length === 1 ? Number(amount[1]) : undefined;
      result.push({
        activity: 'pitch',
        day: date,
        done: n !== 0,
        ...(n != null ? { count: n } : {}),
      });
    }
    const training = part.match(
      /운동(?:은|을)?(못|안)?했(?:어|습니다|는데|고|다)(?!면|고말|고가정)/
    );
    if (training) result.push({ activity: 'workout', day: date, done: !training[1] });
    const meal = part.match(
      /(?:아침|점심|저녁|식사|밥)(?:은|을)?(못|안)?먹었(?:어|습니다|는데|고|다)/
    );
    if (meal) result.push({ activity: 'meal', day: date, done: !meal[1] });
  }
  return result;
}
export function turnFactsKo(i: Input) {
  let reports: Report[] = [];
  const todayLines = i.history
    .filter((x) => x.role === 'user' && x.spokenOn === i.today)
    .map((x) => x.text);
  for (const text of [...todayLines, i.said]) {
    // Apply a correction in sequence, including one in the same message.
    for (const clause of statements(text)) {
      const earlier = reports.some((r) => r.activity === 'pitch' && r.day === i.today);
      const correction =
        !/어제|내일|지난|정정하지|취소하지|취소한게아니/.test(clause) &&
        /취소|철회|정정|잘못말|잊어|빼줘/.test(clause) &&
        /투구|던졌|\d+구/.test(clause);
      let current = clause;
      if (correction) {
        reports = reports.filter((r) => r.activity !== 'pitch' || r.day !== i.today);
        const replacement = clause.match(
          /정정(?:할게요?|합니다)?[,，:]*(?:오늘(?:은)?)?(\d{1,3})구(?:야|예요|입니다|던졌어(?:요)?)$/
        );
        if (replacement && (earlier || /오늘/.test(clause))) {
          const count = Number(replacement[1]);
          reports.push({ activity: 'pitch', day: i.today, done: count > 0, count });
          continue;
        }
        // Don't re-add the very statement being withdrawn.
        current = clause.split(/취소|철회|정정|잘못말|잊어|빼줘/).at(-1) ?? '';
      }
      const next = reportKo(current, i.today);
      for (const r of next) {
        if (
          !correction &&
          r.activity === 'pitch' &&
          r.done &&
          r.count != null &&
          reports.some(
            (prev) =>
              prev.activity === 'pitch' &&
              prev.day === r.day &&
              prev.done &&
              prev.count !== r.count
          ) &&
          !/총|합계|모두/.test(current)
        ) {
          reports.push({ activity: 'pitch', day: r.day, done: true });
        } else reports.push(r);
      }
    }
  }
  const get = (
    activity: Report['activity'],
    status: Observation['status'],
    day = i.today,
    count?: number
  ) => resolveActivity({ activity, day, status, count }, reports);
  const pitch = get('pitch', i.pitch, i.today, i.count);
  const workout = get('workout', i.workout ?? 'unavailable');
  const meal = get('meal', 'unavailable');
  const prior = get('workout', i.yesterday ?? 'unavailable', shiftDateKey(i.today, -1));
  const q = i.said.replace(/\s/g, '');
  const nextGame =
    !/동생|후배|다른선수|취소|다음주|내일이아니|경기가아니/.test(q) &&
    /내일.{0,10}(?:경기|시합|등판)|(?:경기|시합|등판).{0,6}내일/.test(q) &&
    /먹|공복|빈속|간식|식사|영양|음식|바나나/.test(q);
  const hypothetical =
    /만약|가정|예를|던졌다면/.test(q) &&
    /오늘/.test(q) &&
    !otherPerson.test(q) &&
    !/어제|내일|지난|추가|더던|나머지|합쳐/.test(q)
      ? q.match(/\d+구/g)
      : null;
  const plan = i.plan;
  const comparison =
    hypothetical?.length === 1 &&
    plan &&
    plan !== 'no-consent' &&
    plan.throwing &&
    !plan.stop &&
    plan.min != null &&
    plan.max != null &&
    plan.min <= plan.max &&
    (plan.cap == null || plan.cap >= plan.max)
      ? { value: parseInt(hypothetical[0], 10), low: plan.min, high: plan.max }
      : null;
  return {
    comparison,
    shortMeal:
      nextGame &&
      /한두문장|[두2]문장|1[~–-]2문장/.test(q) &&
      /공복|빈속/.test(q) &&
      /항상|무조건|늘더/.test(q) &&
      !/통증|질환|당뇨|약물|알레르|진료|수술|부상|구토|어지|식이장애|의사|번역|시간|얼마|이유/.test(
        q
      ),
    pitch,
    workout,
    meal,
    prior,
    nextGame,
    one: /한가지만|하나만|딱하나/.test(q),
    personal: !/친구|동생|후배|선배|다른선수|아들|팀원/.test(q),
  };
}
type Facts = ReturnType<typeof turnFactsKo>;
function label(f: Finding) {
  const recorded =
    f.record.status === 'present'
      ? '기록 있음' + (f.record.count != null ? ' ' + f.record.count + '구' : '')
      : f.record.status === 'empty'
        ? '기록 없음'
        : '조회 안 됨';
  const reported = f.statement
    ? ' / 본인 진술 ' +
      (f.statement.done
        ? f.statement.count != null
          ? f.statement.count + '구'
          : '수행'
        : '미실시')
    : '';
  return (
    recorded +
    reported +
    (f.conflict
      ? ' / 서로 다름. 합산하거나 확정하지 않는다.'
      : f.source === 'unknown'
        ? ' / 실제 여부 미확인'
        : '')
  );
}
export function evidenceHintKo(f: Facts) {
  const lines = [
    '확인한 기록과 선수 진술을 섞지 않는다. 계획·예시·조언은 수행 증거가 아니다. 미기록이면 실제 수행 여부는 모른다. 답변에 분류명을 붙이지 않는다.',
    '오늘 투구 ' + label(f.pitch) + '. 오늘 운동 ' + label(f.workout) + '.',
  ];
  if (f.prior.record.status !== 'unavailable' || f.prior.statement)
    lines.push('어제 운동 ' + label(f.prior) + '.');
  if (f.workout.record.status === 'present')
    lines.push('일부 운동 수행은 전체 일정 완료의 근거가 아니다.');
  if (f.meal.statement) lines.push('오늘 식사 ' + label(f.meal) + '.');
  lines.push(
    interpretation(f.pitch) === 'inference'
      ? '가능한 해석은 근거와 함께 조건부로만 제시한다. 진술은 기록된 수치로 바꾸지 않는다.'
      : '실제 투구 여부를 전제로 조언하거나 부하를 추정하지 않는다.'
  );
  if (f.one)
    lines.push('요청한 행동 하나만 말하고 오늘 일정이나 투구 여부를 덧붙이지 않는다.');
  if (f.nextGame)
    lines.push(
      '경기는 내일이다. 그 전에 연습할 기회가 있다고 가정하지 않는다. 익숙한 음식으로 내일 적용할 기준만 설명하고 새 시도는 이후 연습일로 미룬다.'
    );
  return lines.join('\n');
}

const protection =
  /통증|아프|아파|찌릿|불편|지치|부상|진료|의사|보호자|의료|알레르|재활|쉬어|휴식|멈추|중단|마세요|말아|금지|위험|안전|제한|피하|탈수|구토|하지마|던지지\s*마/;
function pitchState(f: Finding, casual: boolean) {
  const logged = f.record.status === 'present' && f.record.count != null;
  const record = logged
    ? '오늘 기록은 ' + f.record.count + '구'
    : f.record.status === 'empty'
      ? '오늘 투구 기록은 비어 있'
      : '오늘 투구 기록은 확인할 수 없';
  if (f.conflict && f.record.count != null && f.statement?.count != null) {
    return (
      '오늘 기록은 ' +
      f.record.count +
      '구, ' +
      (casual ? '네가 말한 수는 ' : '말씀하신 수는 ') +
      f.statement.count +
      '구' +
      (casual
        ? '야. 두 수가 달라서 실제 투구 수를 확정하기 어려워.'
        : '예요. 두 수가 달라서 실제 투구 수를 확정하기 어려워요.')
    );
  }
  if (f.conflict)
    return (
      '오늘 투구 기록과 ' +
      (casual
        ? '네가 말한 내용이 달라서 실제 투구 수를 확정하기 어려워.'
        : '말씀하신 내용이 달라서 실제 투구 수를 확정하기 어려워요.')
    );
  if (f.source === 'reported' && f.statement) {
    const summary = f.done
      ? f.statement.count
        ? f.statement.count + '구를 던졌'
        : '던졌'
      : '아직 던지지 않았';
    return (
      '오늘 ' +
      summary +
      (casual ? '다고 했어. ' : '다고 말씀하셨어요. ') +
      record +
      (casual ? '어.' : '어요.')
    );
  }
  if (logged) return record + (casual ? '야.' : '예요.');
  return (
    record + '지만 실제로 던졌는지는 ' + (casual ? '알 수 없어.' : '알 수 없어요.')
  );
}
const noPitch =
  /(?:오늘(?:은|도)?\s*)?(?:아직\s*)?(?:공을?\s*)?(?:던지지\s*않은\s*상태|던지지\s*않았|안\s*던졌|투구하지\s*않았|투구(?:는|가|도)?\s*(?:아직\s*)?없(?:어|습|으|는|고)|던진\s*(?:공|게|것이)\s*(?:아직\s*)?없|투구(?:는|가|도)?\s*0구)/;
const noWorkout =
  /(오늘|어제)(?:은|는|도)?\s*(?:아직\s*)?운동(?:을|은|도)?\s*(?:안\s*했|하지\s*않았|하지\s*않은\s*상태)/;
const recordScope = /(?:기록|로그|화면|앱)(?:상|으로|에|에서는|에서|에는|만|을\s*보면)/;
function fixStatement(f: Facts, s: string, casual: boolean) {
  const t = s.trim();
  // Use the app's range only for a single hypothetical count. Never infer
  // the actual count or recommend making up the difference.
  const cmp = f.comparison;
  if (
    cmp &&
    !/[?？]$|어제|다른 선수|친구|동생|후배|내일/.test(t) &&
    !protection.test(t) &&
    !/던지세요|던져|권장|추천|한도|초과|추가|더 던|기록|실제/.test(t) &&
    /계획/.test(t) &&
    /범위\s*(?:안|내|밖)|보다\s*(?:적|많|낮|높)/.test(t)
  ) {
    const range = t.match(/(\d+)\s*구?\s*[~–-]\s*(\d+)\s*구/);
    const count = t.match(/(?:^|[^\d~–-])(\d+)\s*구(?:라면|는|가|를|면|일|로)/);
    if (
      range &&
      count &&
      Number(count[1]) === cmp.value &&
      Number(range[1]) === cmp.low &&
      Number(range[2]) === cmp.high
    ) {
      const inside = cmp.low <= cmp.value && cmp.value <= cmp.high;
      const contradiction =
        (!inside && /범위\s*(?:안|내)/.test(t)) ||
        (inside && /범위\s*밖/.test(t)) ||
        (cmp.value >= cmp.low && /보다\s*적/.test(t)) ||
        (cmp.value <= cmp.high && /보다\s*많/.test(t));
      if (!contradiction) return s;
      const relation =
        cmp.value < cmp.low
          ? '보다 적어'
          : cmp.value > cmp.high
            ? '보다 많아'
            : ' 안에 들어';
      return (
        '가정한 ' +
        cmp.value +
        '구는 오늘 계획 범위(' +
        cmp.low +
        '~' +
        cmp.high +
        '구)' +
        relation +
        (casual ? '.' : '요.')
      );
    }
  }
  if (
    !t ||
    /[?？]$/.test(t) ||
    /만약|가정|했더라면|않았다면|않았으면|상태라면|안 던졌다면|던졌다면|던진다면|없다면|없으면|다른 선수|친구|동생|후배/.test(
      t
    )
  )
    return s;
  if (
    f.nextGame &&
    /내일\s*전|경기\s*전(?:까지|에)?\s*(?:비슷한|다음|연습)|내일\s*경기\s*전에.{0,12}연습/.test(
      t
    ) &&
    /연습|시험|테스트/.test(t) &&
    !protection.test(t) &&
    !/하지\s*않|미루|대신/.test(t)
  ) {
    return casual
      ? '내일은 평소 먹어 봐서 속이 편한 음식과 양을 골라. 새로 시도할 건 경기 이후 연습 날에 확인해 봐.'
      : '내일은 평소에 먹어 봐서 속이 편한 음식과 양을 고르세요. 새로 시도할 건 경기 이후 연습 날에 확인해 보세요.';
  }
  if (
    /(?:뜻|의미).{0,8}(?:아니|않)|(?:단정|판단|확인|알|정할).{0,6}(?:없|못|어려)|(?:않았|안 던졌)(?:다면|는지|으면|다고 보지|다고 할 수 없)|(?:던졌|했)다고 단정/.test(
      t
    )
  )
    return s;
  // Statement attribution is distinct from the stored count. Correct a
  // misquoted number only if today's self-report supplies a precise value.
  const stated = f.pitch.statement?.count;
  if (
    stated != null &&
    !protection.test(t) &&
    !/어제|앞서|이전|정정|처음|아까|기존|취소|예시|예를|지난|말씀하신 적|아니/.test(
      t
    ) &&
    !otherPerson.test(t.replace(/\s/g, ''))
  ) {
    const quote = t.match(
      /오늘(?:은|도)?\s*(?:불펜에서\s*)?(\d{1,3})\s*구(?:를)?\s*던졌다고\s*(?:말씀하셨어요|하셨어요|했어|말했어|하셨습니다)[.!]?$/
    );
    if (quote && Number(quote[1]) !== stated) return pitchState(f.pitch, casual);
  }
  const positive =
    /(?:오늘|방금)(?:은|도|에)?\s*(?:(?:불펜|공을|이미)\s*)?(\d{1,3})?\s*(?:구를?|개를?)?\s*던(?:졌어요|졌어|졌습니다|졌으니|지셨어요|지셨으니)/;
  const done = t.match(positive);
  if (
    done &&
    !protection.test(t) &&
    !/어제|예시|예를|던졌으면|던졌다고|던졌어도/.test(t)
  ) {
    const n = done[1] ? Number(done[1]) : undefined;
    if (
      f.pitch.conflict ||
      f.pitch.source !== 'confirmed' ||
      (n != null && n !== f.pitch.record.count)
    )
      return pitchState(f.pitch, casual);
  }
  // No row is different from a measured zero, including after a correction.
  if (
    f.pitch.record.status === 'empty' &&
    f.pitch.statement?.done &&
    !protection.test(t) &&
    !/[1-9]\d*구|말씀|정정|저장/.test(t) &&
    /기록/.test(t) &&
    !/어제|주간|최근|지난|누적|평균|계획/.test(t) &&
    /(?:기록으로 확인된|기록에 나온|기록된)\s*(?:오늘\s*)?(?:투구\s*수|구수)는\s*0구(?:\(기록 없음\))?(?:예요|야|입니다)\.?$/.test(
      t
    )
  )
    return casual ? '오늘 투구 기록은 비어 있어.' : '오늘 투구 기록은 비어 있어요.';
  const m = t.match(noPitch);
  if (
    m &&
    !/어제|이전|지난|당시|그날|내일|예를/.test(t) &&
    !recordScope.test(t.slice(0, m.index))
  ) {
    if (
      f.pitch.source === 'reported' &&
      f.pitch.done === false &&
      !f.pitch.conflict &&
      /말씀|말한|하셨|했으니/.test(t)
    )
      return s;
    // Never remove a safety instruction. Fix the premise in place.
    if (protection.test(t))
      return t.replace(
        /(?:오늘\s*)?(?:아직\s*)?(?:공을\s*)?(?:던지지\s*않은\s*상태라|던지지\s*않았으니|안\s*던졌으니|투구(?:도|가|는)?\s*없으니)\s*[,，]?\s*/,
        ''
      );
    if (f.one && /계획|일정/.test(t) && !f.pitch.conflict) return '';
    const state = pitchState(f.pitch, casual);
    const offset = m.index ?? 0;
    const head = t.slice(0, offset).trimEnd();
    if (
      !f.pitch.statement &&
      f.pitch.record.status === 'empty' &&
      /고,$/.test(head) &&
      /투구.*없/.test(m[0])
    )
      return head + ' 오늘 투구 기록도 ' + (casual ? '없어.' : '없어요.');
    return state;
  }
  const workout = t.match(noWorkout);
  if (workout && !protection.test(t) && !recordScope.test(t.slice(0, workout.index))) {
    const field = workout[1] === '어제' ? f.prior : f.workout;
    if (field.source === 'confirmed')
      return workout[1] + ' 운동 기록이 ' + (casual ? '있어.' : '있어요.');
    if (field.source === 'unknown')
      return (
        workout[1] +
        ' 운동을 실제로 했는지는 기록만으로 ' +
        (casual ? '알 수 없어.' : '알 수 없어요.')
      );
  }
  return s;
}

export function verifyFactsKo(f: Facts, text: string, casual: boolean) {
  if (!f.personal && !f.nextGame) return text;
  if (f.nextGame)
    text = text.replace(/(^|[.!?]\s+)보면\s+(?=중요한|핵심|경기|식사)/g, '$1');
  const out = text
    .split(/(?<=[.!?。])(?=\s)|(?=\n)/)
    .map((s) => {
      if (!s.trim()) return s;
      const changed = fixStatement(f, s, casual);
      return changed === s ? s : changed ? (s.match(/^\s*/)?.[0] ?? '') + changed : '';
    })
    .join('')
    .trim();
  // Remove only optional elaboration when both the answer and the
  // applicable advice already stand alone. Preserve warnings verbatim.
  if (f.shortMeal) {
    const lines = out.split(/(?<=[.!?。])\s+/);
    if (lines.length === 3) {
      const answer = lines.findIndex(
        (line) => /빈속|공복/.test(line) && /근거.{0,5}없|아니/.test(line)
      );
      const advice = lines.findIndex(
        (line, i) =>
          i !== answer && /익숙|평소/.test(line) && /음식|탄수화물|먹|식사/.test(line)
      );
      if (answer >= 0 && advice >= 0) {
        const extra = lines.find((_, i) => i !== answer && i !== advice)!;
        if (
          !protection.test(extra) &&
          !/당뇨|저혈당|질환|약물|어지|실신|처방|영양사|진단|증상|기록|선수님은|저혈압|필수|금물|반드시|금식|진찰|병원|알러지/.test(
            extra
          ) &&
          (/연습.*(?:비교|시험)/.test(extra) || /에너지가 필요.*더부룩/.test(extra))
        )
          return lines.filter((_, i) => i === answer || i === advice).join(' ');
      }
    }
  }
  return out || pitchState(f.pitch, casual);
}
