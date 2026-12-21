// Share the conversational prompts with the client. The server rebuilds the
// state from the consent-filtered main thread. No free text becomes a setting.
type Line = { role: string; text: string; spokenOn?: string };
type Field = 'scene' | 'focus';
type Step = [string, string, string[]];
type Topic = { test: RegExp; scene: Step; focus: Step; check: string };
const topics = {
  제구: {
    test: /제구|초구|첫공|볼넷|스트라이크|미트|코스|존을|공이(?:떠|높|빠)|가운데로몰/,
    scene: [
      '어떤 때 가장 많이 빗나가요?',
      '어떤 때 가장 많이 빗나가?',
      ['경기 초구', '불펜에서도', '마운드에서만'],
    ],
    focus: [
      '노린 곳에서 주로 어느 쪽으로 벗어나요?',
      '노린 곳에서 주로 어느 쪽으로 벗어나?',
      ['높게 떠요', '가운데로 몰려요', '방향이 매번 달라요'],
    ],
    check: '스트라이크 여부와 노린 곳에서 벗어난 방향을 따로 비교',
  },
  구속: {
    test: /구속|더빠르|공을빠르게/,
    scene: [
      '어떤 구속을 먼저 올리고 싶어요?',
      '어떤 구속을 먼저 올리고 싶어?',
      ['최고 구속', '평균 구속', '후반 구속 유지'],
    ],
    focus: [
      '지금 구속은 어떻게 확인해요?',
      '지금 구속은 어떻게 확인해?',
      ['같은 장비로 재요', '장비가 달라요', '아직 안 재봤어요'],
    ],
    check: '같은 조건에서 잰 최고·평균 구속을 분리하고 기록이 없으면 기준부터 확인',
  },
  체력: {
    test: /체력|후반.{0,7}힘|힘이빠|퍼져|지쳐/,
    scene: [
      '언제부터 힘이 떨어져요?',
      '언제부터 힘이 떨어져?',
      ['경기 중반', '경기 후반', '불펜 후반'],
    ],
    focus: [
      '그때 제일 먼저 달라지는 게 뭐예요?',
      '그때 제일 먼저 달라지는 게 뭐야?',
      ['다리에 힘이 빠져요', '숨이 차요', '공이 느려져요'],
    ],
    check: '처음 힘이 떨어진 시점의 투구량과 몸풀기 기록을 구분',
  },
  구종: {
    test: /구종|변화구|슬라이더|커브|체인지업|포심|투심|스플리터|커터/,
    scene: [
      '어떤 공을 먼저 볼까요?',
      '어떤 공을 먼저 볼까?',
      ['슬라이더', '커브', '체인지업'],
    ],
    focus: [
      '그 공을 던질 때 어떤 점이 아쉬워요?',
      '그 공을 던질 때 어떤 점이 아쉬워?',
      ['원하는 곳에 안 가요', '움직임이 들쭉날쭉해요', '직구와 차이가 적어요'],
    ],
    check:
      '노린 위치의 오차와 실제 공의 움직임을 구별. 그립이나 투구량 변경은 권하지 않음',
  },
  '투구 동작': {
    test: /투구동작|투구폼|메커니즘|착지|릴리스|팔이올라|상체열림/,
    scene: [
      '어느 순간이 제일 신경 쓰여요?',
      '어느 순간이 제일 신경 쓰여?',
      ['앞발 착지', '릴리스', '팔이 올라올 때'],
    ],
    focus: [
      '그 장면을 어떻게 확인했어요?',
      '그 장면을 어떻게 확인했어?',
      ['같은 각도 영상', '다른 각도 영상', '느낌만 있어요'],
    ],
    check: '같은 각도 영상에서 비교할 순간 하나. 동작 결함을 단정하지 않음',
  },
  '근력과 파워': {
    test: /근력|파워|스쿼트|벤치프레스|웨이트|점프/,
    scene: [
      '어떤 동작을 먼저 볼까요?',
      '어떤 동작을 먼저 볼까?',
      ['스쿼트', '벤치프레스', '점프'],
    ],
    focus: [
      '그 동작에서 뭐가 달라졌으면 해요?',
      '그 동작에서 뭐가 달라졌으면 해?',
      ['힘을 키우고 싶어요', '빠르게 움직이고 싶어요', '자세를 유지하고 싶어요'],
    ],
    check: '자세와 반복 여유를 비교. 바벨 이동 속도와 구속을 혼동하지 않음',
  },
  '회복 관리': {
    test: /회복|수면|잠을설/,
    scene: [
      '언제 유독 회복이 더디게 느껴져요?',
      '언제 유독 회복이 더디게 느껴져?',
      ['경기 다음 날', '운동 다음 날', '잠을 설친 날'],
    ],
    focus: [
      '어떤 걸 먼저 같이 살펴볼까요?',
      '어떤 걸 먼저 같이 살펴볼까?',
      ['수면 습관', '운동 간격', '체크인 변화'],
    ],
    check: '비슷한 일정 이후 체크인에서 달라진 점 한 가지',
  },
  '체중과 체성분': {
    test: /체중|체성분|몸무게/,
    scene: [
      '어떤 체중 변화가 궁금해요?',
      '어떤 체중 변화가 궁금해?',
      ['운동 직후 변화', '평소 체중 추세'],
    ],
    focus: [
      '보통 언제 잰 값인가요?',
      '보통 언제 잰 값이야?',
      ['기상 직후', '운동 전후', '시간이 제각각이에요'],
    ],
    check: '측정 조건과 수분 영향을 구분. 감량 목표나 섭취량 처방 금지',
  },
} satisfies Record<string, Topic>;
type Goal = keyof typeof topics;
const keys = Object.keys(topics) as Goal[];
const extra: Step = [
  '어떤 구종에서 가장 자주 그래요?',
  '어떤 구종에서 가장 자주 그래?',
  ['직구', '슬라이더', '커브'],
];
const edit: Step = [
  '어떤 부분을 고칠까요? 바뀐 내용만 말해 주세요.',
  '어떤 부분을 고칠까? 바뀐 내용만 말해 줘.',
  ['목표부터 다시', '상황부터 다시'],
];
const goal: Step = [
  '지금 가장 신경 쓰이는 건 뭐예요?',
  '지금 가장 신경 쓰이는 건 뭐야?',
  keys,
];
const confirm = ['다음에도 이 목표를 참고할까요?', '다음에도 이 목표를 참고할까?'];
const skip = '잘 모르겠어요';
const steps: Step[] = [
  goal,
  edit,
  extra,
  ...keys.flatMap((g) => [topics[g].scene, topics[g].focus]),
];
const clean = (s: string) => s.normalize('NFKC').replace(/[\s.,!?·]/g, '');
function stage(text: string) {
  if (confirm.some((q) => text.endsWith(q))) return 'review';
  const ask = steps.find((pair) => text.endsWith(pair[0]) || text.endsWith(pair[1]));
  return ask;
}
// The Korean first-session protocol shares these choices with the UI.
export const firstReviewChoice = '기억할 내용 확인';
export const otherFocusOptions = keys.slice(4);
export const initialOptions = [
  '제구가 흔들려요',
  '구속을 높이고 싶어요',
  '후반에 힘이 빠져요',
  '변화구를 다듬고 싶어요',
];
export function firstOptions(text: string) {
  const step = stage(text);
  if (!step) return null;
  if (step === 'review')
    return [firstReviewChoice, '바꿀 게 있어요', askOnce, '이번 대화만요'];
  return step === goal || step === edit ? step[2] : [...step[2], skip];
}
const keyOf = (q: string) => keys.find((k) => topics[k].test.test(q));
type Facts = { goal?: Goal; scene?: string; focus?: string; pitch?: string };
const unknown = '아직 모름';
function extract(f: Facts, source: string, previous?: Step | 'review') {
  const q =
    clean(source)
      .split(/(?:게|건|이|가)?아니라|말고/)
      .at(-1) ?? '';
  if (q === '목표부터다시') return {};
  if (q === '상황부터다시') return { goal: f.goal };
  const g = keyOf(q);
  if (
    g &&
    (!f.goal ||
      previous === goal ||
      ((previous === edit || previous === 'review') &&
        !(f.goal === '제구' && g === '구종' && !/목표|구종|변화구/.test(q))) ||
      /목표를|우선은/.test(q)) &&
    previous !== extra &&
    g !== f.goal
  )
    f = { goal: g };
  if (!f.goal) return f;
  const picked = topics[f.goal];
  const unsure = /모르겠|몰라|건너뛰/.test(q);
  for (const field of ['scene', 'focus'] as Field[]) {
    const value = picked[field][2].find((v) => q.includes(clean(v)));
    if (value) f[field] = value;
    else if (unsure && previous === picked[field]) f[field] = unknown;
  }
  const pitch = q.match(/포심|직구|슬라이더|커브|체인지업|투심|스플리터|커터/)?.[0];
  if (f.goal === '제구') {
    if (pitch) f.pitch = pitch;
    else if (unsure && previous === extra) f.pitch = unknown;
    if (/초구|첫공/.test(q))
      f.scene = /경기|시합/.test(q)
        ? '경기 초구'
        : /불펜/.test(q)
          ? '불펜 초구'
          : '초구';
    else if (/마운드/.test(q)) f.scene = '마운드';
    else if (/경기|시합/.test(q)) f.scene = '경기';
    else if (/불펜/.test(q)) f.scene = '불펜';
    if (/높|떠|위로/.test(q) && !/높지않|안높|안떠/.test(q))
      f.focus = '위쪽으로 벗어남';
    else if (/낮|아래/.test(q)) f.focus = '낮게 빠짐';
    else if (/가운데|한복판/.test(q)) f.focus = '가운데로 몰림';
    else if (/여기저기|매번달라/.test(q)) f.focus = '방향이 일정하지 않음';
    else if (/몸쪽으로|안쪽으로/.test(q)) f.focus = '몸쪽으로 빠짐';
    else if (/바깥쪽으로/.test(q)) f.focus = '바깥쪽으로 빠짐';
  } else if (f.goal === '구종' && pitch && !/직구와/.test(q)) f.scene = pitch;
  else if (f.goal === '체력' && /\d+회/.test(q)) f.scene = q.match(/\d{1,2}회/)?.[0];
  else if (f.goal === '구속') {
    if (/최고/.test(q)) f.scene = '최고 구속';
    else if (/평균/.test(q)) f.scene = '평균 구속';
    if (/같은장비/.test(q)) f.focus = '같은 장비로 측정';
    else if (/안재|재본적없/.test(q)) f.focus = '측정 전';
  }
  return f;
}
// Reconstruct only contiguous assistant questions in this conversation. A
// normal reply, safety interruption, consent cutoff or clearing ends the chain.
function resume(lines: readonly Line[]) {
  const pairs: { said: string; step: Step | 'review' }[] = [];
  for (let i = lines.length - 1; i >= 1 && pairs.length < 8; i -= 2) {
    if (lines[i].role !== 'coach' || lines[i - 1].role !== 'user') break;
    const step = stage(lines[i].text);
    if (!step) break;
    pairs.unshift({ said: lines[i - 1].text, step });
    if (step === goal) break;
  }
  let facts: Facts = {},
    previous: Step | 'review' | undefined;
  for (const p of pairs) {
    if (p.step !== edit) facts = extract(facts, p.said, previous);
    previous = p.step;
  }
  return { facts, previous, count: pairs.length };
}
export function firstMemory(lines: readonly Line[]) {
  const { facts: f, previous } = resume(lines);
  if (previous !== 'review' || !f.goal) return null;
  const note = summary(f);
  return '내 첫 목표는 ‘' + note + '’. 이 목표를 기억해 줘.';
}
function summary(f: Facts) {
  const detail =
    f.goal === '제구'
      ? [f.scene, f.pitch, f.focus]
      : f.goal === '구종' || f.goal === '근력과 파워' || f.goal === '구속'
        ? [f.scene]
        : [];
  const valid = detail.filter((x) => x && x !== unknown);
  return f.goal + (valid.length ? ' (' + valid.join(', ') + ')' : '');
}
// Compact labels belong in the editable memory draft, not in a coach's reply.
function spokenTopic(f: Facts) {
  const scene = f.scene === unknown ? undefined : f.scene;
  if (f.goal === '제구') {
    const pitch = f.pitch === unknown ? undefined : f.pitch;
    const miss: Record<string, string> = {
      '위쪽으로 벗어남': '높게 빠지는 공',
      '낮게 빠짐': '낮게 빠지는 공',
      '가운데로 몰림': '가운데로 몰리는 공',
      '몸쪽으로 빠짐': '몸쪽으로 빠지는 공',
      '바깥쪽으로 빠짐': '바깥쪽으로 빠지는 공',
    };
    const where = scene?.includes('초구')
      ? scene + '에서 '
      : scene === '경기' || scene === '불펜' || scene === '마운드'
        ? scene + '에서 '
        : '';
    const issue = miss[f.focus ?? ''];
    if (issue) return where + issue.replace(/공$/, pitch ?? '공');
    return [scene, pitch, '제구'].filter(Boolean).join(' ');
  }
  if (f.goal === '구속' && scene) return scene;
  if (f.goal === '구종' && scene) return scene;
  if (f.goal === '근력과 파워' && scene) return scene + ' 동작';
  if (f.goal === '체력' && scene) return scene + ' 체력';
  if (f.goal === '투구 동작' && scene) return scene + ' 동작';
  return f.goal;
}
const askOnce = '다음에 한 번만 물어봐 주세요';
const optedIn = [
  '내일 이후에 여기서 다시 인사하면 한 번만 물어볼게요.',
  '내일 이후에 여기서 다시 인사하면 한 번만 물어볼게.',
];
export function awaitingFirstFollowUp(text: string) {
  return optedIn.includes(text);
}
export function planFirst(
  lines: readonly Line[],
  said: string,
  casual: boolean,
  today?: string
) {
  const q = clean(said);
  const { facts, previous, count } = resume(lines);
  const form = casual ? 1 : 0;
  if (previous === 'review' && facts.goal && q === clean(askOnce))
    return { end: optedIn[form] };
  // The agreement lives only in this consent-filtered thread. Another turn,
  // even a safety interruption, supersedes it. Never infer that they tried it.
  const last = lines.at(-1);
  const user = lines.at(-2);
  if (last?.role === 'coach' && awaitingFirstFollowUp(last.text)) {
    if (
      !today ||
      !last.spokenOn ||
      last.spokenOn >= today ||
      user?.role !== 'user' ||
      clean(user.text) !== clean(askOnce) ||
      !/^(?:안녕|안녕하세요|코치님안녕하세요|코치님안녕|코치야안녕|하이|오랜만이에요|오랜만이야)$/.test(
        q
      )
    )
      return null;
    const before = resume(lines.slice(0, -2));
    if (before.previous !== 'review' || !before.facts.goal) return null;
    const topic = spokenTopic(before.facts);
    return {
      end: casual
        ? '지난번에 ' + topic + ' 얘기했지. 그 뒤로 확인해 볼 기회가 있었어?'
        : '지난번에 ' + topic + ' 얘기를 했어요. 그 뒤로 확인해 볼 기회가 있었어요?',
    };
  }
  if (previous === 'review' && q === '이번대화만요')
    return {
      end: casual ? '이번 대화에서만 참고할게.' : '이번 대화에서만 참고할게요.',
    };
  if (previous === 'review' && q === '바꿀게있어요') return { end: edit[form] };
  if (
    /기억|저장|일정|지난번|어제기록|열사|숨이안|실신|수정해|기록해|빼줘|넣어줘|바꿔줘|줄여줘|취소|삭제|추천중량|보여|조회|알려줘|공감만|번역|조언말고|그만|통증|아프|아파|아픈|아팠|다쳐|다쳤|찌릿|저려|저리|수술|부상|진료|재활|응급|어지|마비|던져도|등판해도|몇구|\d+(?:구|개|kg|분|세트)|팔이무거|팔이피곤|자도못|밤을샜/.test(
      q
    )
  )
    return null;
  if ((lines.length && !previous) || count >= 8) return null;
  if (/왜|어떻게|방법|가능해|[?？]|해줘|하려면|해도돼/.test(q) || /[?？]/.test(said))
    return null;
  if (!previous && /제구/.test(q) && /구속/.test(q) && !/먼저|우선|말고/.test(q))
    return { end: goal[form] };

  if (
    !previous &&
    (!keyOf(q) ||
      /왜|무슨뜻|어떻게|방법|얼마|몇|가능|해도|맞아|할까|뭐야|할래|해줘|[?？]/.test(
        said
      ))
  )
    return null;
  const f = extract({ ...facts }, said, previous);
  if (!f.goal) return previous === edit ? { end: goal[form] } : null;
  if (previous === 'review' && JSON.stringify(facts) === JSON.stringify(f)) return null;
  const t = topics[f.goal];
  const next = !f.scene
    ? t.scene
    : !f.focus
      ? t.focus
      : f.goal === '제구' && f.scene.includes('초구') && f.focus !== unknown && !f.pitch
        ? extra
        : null;
  if (next) {
    if (previous === next && q !== '상황부터다시') return null;
    const lead =
      next === extra && f.focus === '위쪽으로 벗어남'
        ? casual
          ? '첫 공이 높게 빠지는구나. '
          : '첫 공이 높게 빠지는군요. '
        : '';
    return { end: lead + next[form] };
  }
  const topic = summary(f);
  const end =
    spokenTopic(f) +
    (casual ? '부터 같이 볼게. ' : '부터 같이 볼게요. ') +
    confirm[form];
  return {
    summary: end,
    observation: f,
    hint:
      '첫 상담 중이다. 아래는 선수 본인의 설명으로 분류한 관심사이며 기록으로 확인된 사실이 아니다. ' +
      topic +
      '. ' +
      (f.focus?.includes('움직임')
        ? '도착 위치만 설명하지 말고 같은 각도 영상에서 꺾이는 지점과 변화 폭을 비교'
        : t.check) +
      '. 선수에게 바로 도움이 되는 관찰 방법 하나만 두 문장 안에 답한다. 별도 질문, 투구 개수, 추가 훈련, 저장·실행 약속, 도구 호출은 생략한다. 위험 신호가 있으면 중단 안내가 먼저다.',
  };
}

// Only normalized consultation fields and confirmed coaching priorities reach
// this check. Do not infer a saved goal from a provisional first interview.
export function observationReply(
  draft: string,
  topic: string,
  casual: boolean,
  facts?: Facts
) {
  const q = clean(draft);
  if (
    /진료|의료|중단|통증|멈추|아프|어지|응급|쉬세요|던지지|숨이차|호흡곤란/.test(q) ||
    facts?.focus === '숨이 차요'
  )
    return draft;
  const pitch = facts?.scene && facts.scene !== unknown ? facts.scene : '같은 구종';
  const movement = facts?.focus?.includes('움직임');
  const refusal =
    /확인할수없|확인하지못|기록이없|모르겠|목표.{0,12}(?:없|않|다시|알려|정해)|조회|저장했|바꿨|불러오지못/.test(
      q
    );
  const relevant =
    (facts || q.includes(clean(topic))) &&
    (topic !== '체력' ||
      /투구수|공수|몇구|지치|힘이|투구량|후반|이닝|구속|다리/.test(q)) &&
    (topic !== '구속' || /최고|평균|측정|스피드건|레이더/.test(q)) &&
    (facts?.focus !== '측정 전' || /다음|처음|측정할때|잴때/.test(q));
  const useful = /비교|나눠|표시|살펴|적어|확인해|맞춰|세어|체크/.test(q);
  const command = /스트라이크|존/.test(q) && /코스|방향|미트|노린|목표지점/.test(q);
  if (
    !refusal &&
    relevant &&
    useful &&
    (topic !== '제구' || command) &&
    (!movement || /꺾|휘|낙차|궤적|변화폭/.test(q)) &&
    !/\d+구(?:씩|만|를|정도)/.test(q)
  )
    return draft;

  const cue: Record<string, string> = {
    제구:
      (facts?.scene?.includes('초구') ? '타석마다 첫 공만 골라 ' : '') +
      '스트라이크 여부와 노린 코스에서 벗어난 방향을 따로 표시해',
    구속:
      facts?.focus === '측정 전'
        ? '다음에 구속을 잴 때는 같은 장비를 쓰고 최고 구속과 평균 구속을 따로 기록해'
        : '같은 장비로 비슷한 조건에서 잰 최고 구속과 평균 구속을 나눠 비교해',
    체력: '지난 경기와 이번 경기에서 처음 힘이 떨어졌을 때까지 던진 공 수를 비교해',
    구종: movement
      ? '같은 각도에서 찍은 ' +
        pitch +
        ' 영상에서 공이 꺾이기 시작한 지점과 휘는 폭을 비교해'
      : facts?.focus?.includes('원하는 곳')
        ? '노린 코스와 실제로 공이 들어간 위치를 나란히 표시해'
        : '같은 각도에서 찍은 직구와 변화구 영상을 겹쳐 공의 궤적이 갈라지는 지점을 확인해',
    '투구 동작':
      '같은 각도에서 찍은 영상들을 앞발이 처음 닿는 순간에 맞춰 몸통 방향을 비교해',
    '근력과 파워':
      '같은 무게와 횟수로 운동했을 때 자세를 유지하며 몇 번 더 할 수 있었는지 비교해',
    '회복 관리': '비슷한 양을 던진 다음 날의 체크인에서 몸의 피로가 어땠는지 비교해',
    '체중과 체성분':
      '운동 직후에는 수분 때문에 체중이 달라질 수 있으니 같은 시간대에 식사 전에 잰 값끼리 비교해',
  };
  if (!cue[topic]) return draft;
  const prefix = facts
    ? ''
    : casual
      ? '지금은 ' + topic + '에 집중하자. '
      : '지금은 ' + topic + '에 집중해 볼게요. ';
  return prefix + cue[topic] + (casual ? ' 봐.' : ' 보세요.');
}
