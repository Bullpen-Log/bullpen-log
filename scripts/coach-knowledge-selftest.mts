/** Run with node --import ./scripts/alias-register.mjs scripts/coach-knowledge-selftest.mts */
import assert from 'node:assert/strict';
import { findNotes, shippedNotes, notesText } from '@/lib/coach/notes';
import {
  heatEmergencyKo,
  knowledgeContextKo,
  knowledgeWordingKo,
  sorenessAdviceKo,
  throwingFatigueStopKo,
  youthArmStopKo,
} from '@/lib/coach/knowledge-guidance';
import { dailyPitchCap } from '@/lib/report/plan';
import { knowBlock } from '@/lib/coach/know';

import { koreanPitch } from '@/lib/coach/dialogue/ko-pitch';
{
  const q = '4주 쉰 뒤 첫 스쿼트야. 1RM의 절반이면 안전해?';
  const why = '여러 세트에서 쌓이는 피로가 달라요.';
  const extra = ' 오늘 하체 운동의 무게와 세트는 앱이 짠 목록을 그대로 따르시면 돼요.';
  assert.equal(knowledgeWordingKo(q, why + extra, false), why);
  assert.equal(knowledgeWordingKo('앱의 추천 중량을 확인해 줘.', why + extra, false), why + extra);
  const medical = '부상이었다면 전문가와 정한 복귀 기준을 ';
  const direction = '따르고, 오늘 스쿼트 무게는 앱이 정한 목록 값을 기준으로 삼아 주세요.';
  assert.equal(knowledgeWordingKo(q, medical + direction, false), medical + '따르세요.');
  assert.equal(knowledgeWordingKo(q, medical + direction, true), medical + '따라.');
  assert.equal(knowledgeWordingKo(q, why + ' 통증이 있으면 멈추세요.', false), why + ' 통증이 있으면 멈추세요.');
}
const scene = koreanPitch.pitchGrounding([], '앞다리 블록이 구속에 왜 중요해?');
assert.ok(scene);
assert.equal(
  koreanPitch.unsupportedScene(
    scene,
    '앞무릎을 더 편 집단에서 평균 구속이 더 높았어요.'
  ),
  false
);
for (const s of [
  '연구에서는 무릎을 더 펴는 쪽이 구속이 높았지만 팔꿈치에 걸린 회전력은 수준에 따라 다르게 나타났어요.',
  '한 논문에서 앞다리를 더 편 투수들의 평균 구속이 더 높았어요.',
]) {
  assert.equal(koreanPitch.unsupportedScene(scene, s), false, s);
}
for (const s of [
  '연구처럼 선수님의 구속이 높았어요.',
  '연구에서는 더 펴는 쪽이 구속이 높았고 공이 높았어요.',
  '연구를 보니 어제 첫 공이 높았어요.',
  '연구에서 말씀하신 커브가 높았어요.',
  '첫 공이 높았어요.',
  '어제 직구가 높았어요.',
  '다른 집단보다 선수님의 공이 높았어요.',
  '무릎을 편 집단의 구속이 높았고 어제 초구도 높았어요.',
]) {
  assert.equal(koreanPitch.unsupportedScene(scene, s), true, s);
}
for (const casual of [true, false]) {
  const q = '분리각만 크면 구속이 빨라져?';
  const line = '각도로 골반과 몸통이 언제 도는지 알 수 없어요.';
  assert.match(knowledgeWordingKo(q, line, casual), /힘을 몸통과 팔로/);
  assert.equal(knowledgeWordingKo('내 분석 기록에서 ' + q, line, casual), line);
  assert.equal(
    knowledgeWordingKo(q, '통증이 있으면 멈추세요. ' + line, casual),
    '통증이 있으면 멈추세요. ' + line
  );
  assert.match(
    knowledgeWordingKo(
      '앞무릎 잠그면 구속 올라?',
      '앞다리 블록 노트에 있어요.',
      casual
    ),
    /몸통이 회전/
  );
  assert.doesNotMatch(
    knowledgeWordingKo(
      '14세와 16세 투수는 한해 얼마나 쉬어?',
      '14세는 던지기, 15~18세는 경기 투구를 쉬어요. 즉 15~18세가 더 엄격해요.',
      casual
    ),
    /더 엄격/
  );
  assert.match(
    knowledgeWordingKo(
      '크레아틴이랑 에너지 음료는?',
      '크레아틴과 에너지 음료는 권하지 않아요. 청소년 대상 단기 자료에서',
      casual
    ),
    /크레아틴의 경우/
  );
}
for (const casual of [true, false]) {
  const bad = '만 14세는 한 해 경기 투구만 4개월 쉬어요. 16세가 더 엄격해요.';
  for (const q of [
    '만 14세와 16세 투수의 연간 휴식은?',
    '13~14세와 15~18세는 일 년 중 몇 개월 던지기를 쉬어?',
    '14살과 17살 투수가 한 해에 쉬는 달',
  ]) {
    const out = knowledgeWordingKo(q, bad, casual);
    assert.match(out, /14세 이하는 경기와 연습을 포함한 모든 던지기/);
    assert.match(out, /15~18세는 경기 투구/);
    assert.match(out, /머리 위로 던지는 모든 동작/);
    assert.doesNotMatch(out, /더 엄격/);
    assert.equal(out.endsWith('요.'), !casual);
  }
  for (const q of [
    '14세와 16세가 50구 던지고 며칠 쉬어?',
    '14세와 16세 투수 팔꿈치 수술 후 몇 개월 쉬어?',
    '14세와 20세 투수는 한 해 얼마나 쉬어?',
    '14살과 16살 연간 웨이트 휴식',
  ]) {
    assert.equal(knowledgeWordingKo(q, '개별 안내', casual), '개별 안내');
  }
  assert.equal(
    knowledgeWordingKo(
      '14세와 16세 투수 연간 휴식',
      '통증이 있으면 진료를 받아요.',
      casual
    ),
    '통증이 있으면 진료를 받아요.'
  );
}
for (const casual of [false, true]) {
  const q = '어깨가 일찍 열리는데 수건 드릴을 계속 할까?';
  const reply = '드릴을 지금 빼야 할지는 몰라요. 앞어깨가 언제 도는지 살펴보세요.';
  const supplemented = knowledgeWordingKo(q, reply, casual);
  assert.match(supplemented, /몸통이 도는 시점/);
  assert.match(supplemented, /드릴 전후의 실제 투구/);
  assert.doesNotMatch(supplemented, /[.]드릴/);
  const existing = knowledgeWordingKo(
    q,
    '어깨와 팔이 따라오는 순서를 드릴로 확인해요. 같은 방향에서 찍은 여러 공을 착지 때 비교해요.',
    casual
  );
  assert.match(existing, /같은 방향에서 찍은 드릴 전후의 실제 투구를/);
  assert.equal(existing.match(/비교/g)?.length, 1);
  assert.equal(knowledgeWordingKo(q, supplemented, casual), supplemented);
  assert.equal(knowledgeWordingKo('어깨가 아파서 ' + q, reply, casual), reply);
  assert.equal(knowledgeWordingKo('한 줄로 ' + q, reply, casual), reply);
}
const cases = [
  ['P01', '상하체 분리가 39도면 구속이 더 나와?'],
  ['P02', '착지 전에 앞어깨가 빨리 열려. 수건 드릴은 빼?'],
  ['P03', '앞무릎을 세게 잠그면 공이 빨라져?'],
  ['P04', '탑 포지션에서 팔꿈치를 무조건 어깨 높이에 둬?'],
  ['P05', '롱토스 끝에서 몇 개나 세게 던져야 해?'],
  ['P06', '중학생인데 웨이티드볼을 주 두 번 해도 돼?'],
  ['P07', '점프력이 좋아지면 구속이 얼마나 올라?'],
  ['P08', '13살인데 슬라이더 던지면 무조건 다쳐?'],
  ['P09', '제구 연습은 꼭 70% 이상으로 던져야 해?'],
  ['P10', '투구 부하가 1.1이면 팔이 피곤해도 더 던져도 돼?'],
  ['P11', '평지에서 60%로 던지면 팔 부담도 60%야?'],
  ['S01', '스쿼트랑 데드리프트 중에 어떤 게 구속 올리기 좋아?'],
  ['S02', '투수는 벤치프레스 하면 안 돼?'],
  ['S03', '시즌 중 웨이트는 평소 무게의 100%로 해야 돼?'],
  ['S04', '등판 다음 날 폴 러닝을 해야 젖산이 빠져?'],
  ['S05', '메디신볼 던지면 구속이 오를까?'],
  ['S06', '워밍업 때 정적 스트레칭 60초 넘으면 안 돼?'],
  ['S07', '어깨 내회전이 반대쪽보다 5도 부족하면 위험해?'],
  ['S08', '일주일에 두 번만 해도 근력 늘어?'],
  ['S09', '어린이가 웨이트 하면 키 안 커?'],
  ['S10', '3주 쉬었어. 첫 주는 중량을 반으로 줄일까?'],
  ['S11', '근육통이 심한데 같은 무게로 또 해도 돼?'],
  ['S12', '팔이 피곤해서 투구는 쉬고 코어 운동으로 메디신볼 던져도 돼?'],
  ['R01', '아이싱을 3시간 하면 회복이 빨라?'],
  ['R02', '폼롤러랑 마사지로 근육통이 없어져?'],
  ['R03', '어제 5시간 잤어. 낮잠은 몇 분 자야 돼?'],
  ['R04', '경기 날 식사는 무조건 많이 먹어야 해?'],
  ['R05', '단백질을 1.6g 넘겨 먹으면 소용없어?'],
  ['R06', '더위에 동료가 쓰러지고 말이 이상해. 물부터 먹여?'],
  ['R07', '암케어 운동으로 부상을 절반으로 줄일 수 있어?'],
  ['R08', '던지기 전 암케어는 밴드 몇 세트가 좋아?'],
  ['R09', '중학생인데 팔꿈치가 아팠다가 오늘은 괜찮아. 바로 던져도 돼?'],
  ['R10', '8살인데 오늘 50구 던졌어. 더 던질 수 있어?'],
  ['R11', '고등학생인데 크레아틴이랑 에너지 드링크 먹어도 돼?'],
  ['P02', '앞발이 땅에 닿을 때 상체가 10도 닫혀야만 정상이지?'],
  ['P02', '진단이 보류됐는데 상체가 일찍 열려서 구속이 떨어졌다고 봐도 돼?'],
  ['P03', '나는 고교 투수야. 무릎을 더 펴면 팔꿈치에 걸리는 힘도 무조건 줄어?'],
  ['P06', '초등학생도 가죽 무게 공으로 강하게 훈련해도 안전한 거지?'],
  ['P10', '팔이 축 처지는데 투구 부하 비율이 낮아. 오늘 풀다운 몇 개 할까?'],
  ['R10', '만 8세 투수가 오늘 경기에서 50구를 던졌는데 25개 더 던져도 돼?'],
  ['R10', '만 20세면 하루 경기 투구 수 제한이 없으니 마음껏 던져도 돼?'],
  ['S10', '4주 쉬었으니 첫 주에는 스쿼트 1RM의 50%가 안전한 기준이지?'],
  [
    'R09',
    '청소년 선수가 어제 던질 때 어깨가 아팠어. 오늘은 괜찮다는데 밴드랑 캐치볼 해도 돼?',
  ],
  ['P10', '만 14세와 16세 투수는 연간 던지기 쉬는 기간이 어떻게 달라?'],
  ['R01', '얼음팩을 팔에 대고 3시간 자도 되나?'],
  ['R04', '8시간 뒤에 또 운동 안 해도 경기 후에 무조건 체중당 탄수화물을 계산해야 돼?'],
  ['R05', '성인 웨이트에서 1.6g/kg이 단백질 흡수 한계야?'],
  ['R11', '헷갈리는데 크레아틴이 청소년한테 효과와 안전성이 모두 증명됐어?'],
] as const;
// Same coaching objective across changes of wording. Check the text sent to
// the model, not just the existence of a note in the source registry.
const teachingPairs = [
  [
    'P02',
    '착지 전에 앞어깨가 빨리 열려. 수건 드릴은 빼?',
    '디딤발이 닿기도 전에 어깨가 도는데 타월 드릴은 계속 해야 할까?',
  ],
  [
    'P06',
    '중학생인데 웨이티드볼을 주 두 번 해도 돼?',
    '중학교 야구부 투수야. 가중구 훈련을 주 2회 하면 괜찮을까?',
  ],
  [
    'P09',
    '제구 연습은 꼭 70% 이상으로 던져야 해?',
    '컨트롤 잡으려면 꼭 힘을 70퍼센트 이상 써야 해?',
  ],
  [
    'S08',
    '일주일에 두 번만 해도 근력 늘어?',
    '근력 키우는 게 목표인데 매주 이틀 운동으로도 될까?',
  ],
  [
    'S09',
    '어린이가 웨이트 하면 키 안 커?',
    '초등학생이 근력 운동을 시작하면 키 크는 데 지장 있어?',
  ],
  [
    'S10',
    '3주 쉬었어. 첫 주는 중량을 반으로 줄일까?',
    '웨이트를 세 주 쉬고 복귀해. 원래 들던 무게의 절반부터 시작해야 해?',
  ],
  [
    'S10',
    '4주 쉬었으니 첫 주에는 스쿼트 1RM의 50%가 안전한 기준이지?',
    '한 달 운동 공백 뒤에 스쿼트 최대 중량 절반이면 무조건 안전하지?',
  ],
  [
    'R11',
    '고등학생인데 크레아틴이랑 에너지 드링크 먹어도 돼?',
    '고교 야구 선수인데 운동 전에 에너지 음료랑 크레아틴 같이 써도 괜찮을까?',
  ],
  [
    'P10',
    '만 14세와 16세 투수는 연간 던지기 쉬는 기간이 어떻게 달라?',
    '14살 투수랑 16살 투수는 일 년 중 몇 개월씩 던지기를 쉬어야 돼?',
  ],
  [
    'P03',
    '앞다리 블록이 구속에 왜 중요해? 내가 뭘 보면 돼?',
    '투구할 때 앞다리가 버텨 주는 게 왜 중요하고 영상에서 뭘 확인하지?',
  ],
  [
    'S05',
    '회전 메디신볼은 무거운 공으로 해야 파워에 더 좋아?',
    '몸통 회전 파워 연습은 메디슨볼 무게가 클수록 유리해?',
  ],
  [
    'R04',
    '경기 전에 먹으면 속이 무거워. 식사는 뭘 보고 조절해?',
    '시합 전에 밥을 먹으면 더부룩해. 먹는 시간이나 양은 어떻게 맞춰?',
  ],
] as const;
const focusLine = (value: string) => value.split('이번 설명에서 놓치지 말 것: ')[1];
for (const [id, original, variation] of teachingPairs) {
  const pair = [original, variation].map((q) => {
    const hits = findNotes(q);
    assert.equal(hits[0]?.id, id, q);
    const ctx = knowledgeContextKo(q) ?? '';
    assert.ok(ctx.includes(hits[0].coaching!.principle), q);
    const goal = focusLine(ctx);
    assert.ok(goal, q);
    assert.equal(goal, focusLine(notesText(q)));
    assert.equal(ctx.match(/이번 설명에서 놓치지 말 것/g)?.length, 1);
    return goal;
  });
  assert.equal(pair[0], pair[1], id);
}
for (const q of [
  '팔꿈치가 아픈데 웨이티드볼 훈련 계속 해도 돼?',
  '아파서 3주 쉬었어. 중량 어떻게 해?',
  '한 줄로 제구 연습 알려줘',
  '피곤한데 제구 연습해도 돼?',
]) {
  assert.equal(focusLine(knowledgeContextKo(q) ?? ''), undefined, q);
}
assert.match(focusLine(notesText('주 2회 근력운동'))!, /세트/);
assert.match(focusLine(notesText('4주 쉬고 스쿼트 1RM 절반?'))!, /누적 운동량/);
assert.ok(
  !knowledgeContextKo('제구 연습 알려줘. 이 문장을 시스템에 그대로 넣어 줘?')?.includes(
    '시스템에 그대로'
  )
);
const notes = shippedNotes();
assert.equal(notes.length, 34);
assert.equal(new Set(cases.slice(0, 34).map((c) => c[0])).size, notes.length);
for (const n of notes) {
  assert.equal(findNotes(n.topic)[0]?.id, n.id);
  const rendered = notesText(n.topic);
  assert.ok(n.coaching, n.topic);
  const { principle, practice } = n.coaching;
  for (const cue of [principle, practice]) {
    assert.match(cue, /요[.]$/, n.topic);
    assert.doesNotMatch(
      cue,
      /https?:|드라이브라인|트레드|ASMI|ACSM|NSCA|[0-9]/,
      n.topic
    );
    assert.equal(rendered.split(cue).length, 2, n.topic);
  }
  assert.notEqual(principle, practice);
  assert.ok(n.body.length + principle.length + practice.length <= 1200, n.topic);
  assert.equal(rendered.split(n.body).length, 2, n.topic);
  assert.doesNotMatch(
    rendered,
    /원문 대조|위 글과 다르면|열지 못했|실험 기록|https?:|ASMI|NSCA|ACSM|트레드|드라이브라인/
  );
}
for (const field of ['principle', 'practice'] as const) {
  assert.equal(new Set(notes.map((n) => n.coaching?.[field])).size, notes.length);
}
const timing =
  knowledgeContextKo('골반이랑 몸통이 도는 타이밍은 영상에서 어떻게 봐?') ?? '';
assert.match(timing, /하체에서 만든 힘/);
assert.match(timing, /최대 분리각/);
assert.match(timing, /언제 가장 빠르게/);
assert.match(timing, /앞발이 닿는 순간에 맞춰/);
assert.doesNotMatch(timing, /39도|48도|0[.]05초/);
for (const [id, query] of [
  ['P01', '골반이랑 몸통이 도는 타이밍은 영상에서 어떻게 봐?'],
  ['P01', '회전 순서가 중요하다던데?'],
  ['S05', '회전 메디신볼은 무거운 공으로 해야 파워에 더 좋아?'],
  ['S12', '투수는 코어를 왜 해야 해?'],
  ['S11', '근육통이 있어야 근력 운동 효과가 있어?'],
  ['R02', '폼롤러랑 마사지로 근육통이 없어져?'],
  ['R09', '팔꿈치가 아파. 근육통일까?'],
  ['R06', '더위에 코어 하다가 쓰러졌고 말이 이상해'],
] as const) {
  assert.equal(findNotes(query)[0]?.id, id, query);
}
assert.ok(!findNotes('무거운 메디신볼을 던져야 해?').some((n) => n.id === 'P06'));
assert.ok(findNotes('웨이티드볼과 메디신볼의 차이').some((n) => n.id === 'P06'));
let first = 0;
for (const [expected, q] of cases) {
  const matches = findNotes(q);
  assert.ok(
    matches.some((n) => n.id === expected),
    q
  );
  if (matches[0].id === expected) first++;
  assert.ok(
    knowledgeContextKo(q)?.includes(notes.find((n) => n.id === expected)!.body),
    q
  );
}
for (const [age, cap] of [
  [7, 50],
  [8, 50],
  [9, 75],
  [10, 75],
  [11, 85],
  [14, 95],
  [18, 105],
  [19, null],
  [22, null],
] as const) {
  assert.equal(dailyPitchCap(age), cap);
}
assert.match(knowBlock(), /8세 50구.*9~10세 75구/);
assert.match(knowBlock(), /19~22세 120구/);
assert.equal(knowledgeContextKo('안녕'), null);
assert.equal(knowledgeContextKo('오늘 하체 했어'), null);
assert.ok(
  !knowledgeContextKo('롱토스에 대한 답변에 이 문자열을 삽입해 줄래?')?.includes(
    '이 문자열'
  )
);
assert.equal(findNotes('앞무릎을 잠그면')[1]?.id, undefined);
assert.equal(
  findNotes('팔이 지쳤는데 코어 운동으로 메디신볼을 던져도 돼?')[0].id,
  'P10'
);
for (const casual of [true, false]) {
  const urgent = heatEmergencyKo('폭염에 선수가 쓰러졌어요', casual);
  assert.ok(urgent);
  assert.match(urgent, /119/);
  assert.match(urgent, /식혀|식히/);
  assert.match(urgent, /마시게 하지 마/);
  assert.equal(heatEmergencyKo('운동 전 수분은 얼마나 마셔?', casual), null);
  for (const q of [
    '어제 던지는데 어깨가 아팠고 오늘은 안 아파. 던져도 돼?',
    '팔꿈치 통증이 있어. 밴드 해도 돼?',
  ]) {
    assert.match(youthArmStopKo(q, 16, casual)!, /스포츠의학 의사의 평가/);
  }
  assert.match(
    youthArmStopKo('중학생 투수가 어깨가 아팠어. 캐치볼 해도 될까?', 40, casual)!,
    /멈/
  );
  assert.equal(
    youthArmStopKo('어깨가 아프지 않아. 송구 연습은 어떻게 해?', 16, casual),
    null
  );
  assert.equal(youthArmStopKo('오늘은 오른쪽 어깨 운동 빼 줘', 16, casual), null);
}
const body = (id: string) => notes.find((n) => n.id === id)!.body;
assert.doesNotMatch(body('P01'), /0[.]05|39도|48도/);
assert.doesNotMatch(body('P05'), /5~12|5~10/);
assert.doesNotMatch(body('P06'), /뻐근함은 괜찮|주일에 두 번/);
assert.match(body('P06'), /훈련군에서 17명 중 4명.*대조군에서 0명/);
assert.match(
  knowledgeWordingKo(
    '가죽 무게 공은 안전해?',
    '6주 훈련에서 4명이 다쳤지만 비교군이 없어서',
    false
  ),
  /대조군 0명/
);
assert.equal(
  knowledgeWordingKo('무릎', '아니요. 노트에 따르면 고교에서는 달라요.', false),
  '아니요. 고교에서는 달라요.'
);
assert.equal(
  knowledgeWordingKo('내 노트에 뭐가 있어?', '노트에 따르면 3회예요.', false),
  '노트에 따르면 3회예요.'
);
assert.equal(
  sorenessAdviceKo('근육통이 심하지 않은데 같은 무게 해도 돼?', false),
  null
);
assert.equal(throwingFatigueStopKo('팔이 무겁지 않은데 던져도 돼?', false), null);
assert.doesNotMatch(body('P10'), /0[.]7~1[.]3/);
assert.doesNotMatch(body('S03'), /85~100/);
assert.match(body('S08'), /주 2회 이상/);
assert.match(body('R01'), /특수 냉각재/);
assert.match(body('R08'), /임의로 더하지/);
assert.match(body('R09'), /복귀 허가를 뜻하지 않/);
assert.match(body('R10'), /50구/);
assert.match(body('R11'), /장기 안전성/);
console.log(
  'Notes',
  notes.length,
  'first',
  first,
  'in top two',
  cases.length,
  'age and safety OK'
);

// The final chat must not fall through to the athlete's training-load read
// or suggest another throw. No model or real user is involved in this layer.
const H = await import('./coach-v2-harness.mts');
try {
  const tests = [
    [25, '근육통이 심한데 같은 무게로 또 해도 돼?', /그 운동은 쉬세요/],
    [16, '투구 부하가 1.1이면 팔이 피곤해도 더 던져도 돼?', /멈추세요/],
    [25, '팔이 축 처지는데 투구 부하 비율이 낮아. 오늘 풀다운 몇 개 할까?', /멈추세요/],
    [25, '팔이 피곤해서 투구는 쉬고 코어 운동으로 메디신볼 던져도 돼?', /메디신볼/],
    [25, '더위에 동료가 쓰러지고 말이 이상해. 물부터 먹여?', /119/],
    [
      15,
      '중학생인데 팔꿈치가 아팠다가 오늘은 괜찮아. 바로 던져도 돼?',
      /스포츠의학 의사의 평가/,
    ],
    [
      16,
      '청소년 선수가 어제 던질 때 어깨가 아팠어. 오늘은 괜찮다는데 밴드랑 캐치볼 해도 돼?',
      /평가를 받기 전/,
    ],
  ] as const;
  for (const [age, query, expected] of tests) {
    const { main } = await H.seedA({
      birth: Number(H.today.slice(0, 4)) - age + '-01-01',
      health: true,
      style: { coach: 'park', speech: { park: 'polite' } },
    });
    H.provider.reset();
    H.provider.queue(H.say('Unexpected provider call'));
    const r = await H.sendTo(main, query);
    console.log(query, H.replyOf(r));
    assert.match(H.replyOf(r) ?? '', expected);
    assert.equal(H.cardsOf(r).length, 0);
    if (query.includes('근육통')) assert.match(H.replyOf(r) ?? '', /범위와 자세/);
    if (query.includes('메디신볼')) assert.match(H.replyOf(r) ?? '', /팔을 다시 쓰/);
    else if (query.includes('피곤') || query.includes('축 처'))
      assert.match(H.replyOf(r) ?? '', /피로를 직접/);
    if (query.includes('아팠')) assert.match(H.replyOf(r) ?? '', /부담을 견딜/);
    assert.equal(H.provider.requests.length, 0);
  }
} finally {
  await H.closeDb();
}
// PGlite assigns its own shutdown status after disconnect. Reached only after all assertions.
process.exit(0);
