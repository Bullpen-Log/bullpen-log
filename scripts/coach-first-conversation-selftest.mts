import assert from 'node:assert/strict';
import { firstMemory, firstOptions, planFirst } from '@/lib/coach/first-conversation';
import { askedToRemember, checkMemory } from '@/lib/coach/memory';
type Line = { role: 'user' | 'coach'; text: string };
const journeys = [
  ['제구가 흔들려요', '경기 초구', '높게 떠요', '직구'],
  ['평균 구속을 올리고 싶어요', '같은 장비로 재요'],
  ['후반에 힘이 빠져요', '경기 후반', '숨이 차요'],
  ['변화구를 다듬고 싶어요', '커브', '움직임이 들쭉날쭉해요'],
  ['투구 동작', '앞발 착지', '다른 각도 영상'],
  ['근력과 파워', '스쿼트', '자세를 유지하고 싶어요'],
  ['회복 관리', '운동 다음 날', '체크인 변화'],
  ['체중과 체성분', '평소 체중 추세', '운동 전후'],
];
for (const casual of [false, true]) {
  function talk(lines: Line[], said: string) {
    const plan = planFirst(lines, said, casual);
    assert.ok(plan, said);
    const text = plan.end ?? plan.summary;
    assert.ok(text);
    assert.ok(firstOptions(text), text);
    lines.push({ role: 'user', text: said }, { role: 'coach', text });
    return text;
  }
  for (const path of journeys) {
    const l: Line[] = [];
    for (const [j, said] of path.entries()) {
      const text = talk(l, said);
      assert.equal(!!firstMemory(l), j === path.length - 1, text);
    }
    const draft = firstMemory(l)!;
    assert.ok(askedToRemember(draft));
    assert.ok(checkMemory('제구', draft).ok === draft.includes('제구'));
    assert.doesNotMatch(draft, /숨이|팔꿈치|체크인 변화|운동 전후/);
    assert.equal(planFirst(l, draft, casual), null);
    const yes = '다음에 한 번만 물어봐 주세요';
    const end = planFirst(l, yes, casual)?.end;
    assert.ok(end);
    const pending = [
      ...l,
      { role: 'user', text: yes },
      { role: 'coach', text: end, spokenOn: '2026-12-10' },
    ];
    assert.equal(planFirst(pending, '안녕', casual, '2026-12-10'), null);
    assert.equal(planFirst(pending, '팔이 아파', casual, '2026-12-11'), null);
    const one = planFirst(pending, '안녕', casual, '2026-12-11')?.end;
    assert.match(one ?? '', /기회가/);
    assert.equal(
      planFirst(
        [...pending, { role: 'user', text: '안녕' }, { role: 'coach', text: one! }],
        '안녕',
        casual,
        '2026-12-12'
      ),
      null
    );
    assert.equal(planFirst(pending.slice(-2), '안녕', casual, '2026-12-12'), null);
    assert.match(planFirst(l, '이번 대화만요', casual)?.end ?? '', /이번 대화/);
  }
  const lines: Line[] = [];
  assert.match(talk(lines, '불펜은 괜찮은데 경기만 가면 초구가 높아'), /어떤 구종/);
  assert.match(talk(lines, '직구'), /경기 초구에서 높게 빠지는 직구/);
  talk(lines, '바꿀 게 있어요');
  talk(lines, '높은 게 아니라 가운데로 몰려요');
  assert.match(firstMemory(lines)!, /경기 초구, 직구, 가운데/);
  assert.doesNotMatch(firstMemory(lines)!, /위쪽/);
  talk(lines, '바꿀 게 있어요');
  talk(lines, '슬라이더');
  assert.match(firstMemory(lines)!, /제구 .경기 초구, 슬라이더, 가운데/);
  talk(lines, '바꿀 게 있어요');
  talk(lines, '목표부터 다시');
  assert.match(talk(lines, '구속'), /어떤 구속/);
  for (const q of [
    '오늘 운동을 25분으로 바꿔줘',
    '체력 늘리는 방법 알려줘',
    '제구가 안 되는데 팔꿈치가 찌릿해',
    '어제 경기 80구였어',
    '오늘 구속 훈련 해도 돼?',
    '기억하지 마',
    '구종 추천해줘',
  ]) {
    assert.equal(planFirst([], q, casual), null, q);
    assert.equal(planFirst(lines, q, casual), null, q);
  }
  const prior: Line[] = [
    { role: 'user', text: '안녕' },
    { role: 'coach', text: '반가워요.' },
  ];
  assert.equal(planFirst(prior, '제구가 안 돼', casual), null);
  assert.equal(firstMemory(prior), null);
  assert.match(talk([], '제구랑 구속 둘 다'), /신경 쓰이는/);
  const unknown: Line[] = [];
  talk(unknown, '제구가 흔들려요');
  talk(unknown, '잘 모르겠어요');
  talk(unknown, '잘 모르겠어요');
  assert.doesNotMatch(firstMemory(unknown)!, /모름|경기/);
}
console.log(
  'PASS 8 topics x 2 voices, corrections, active turns, safety, consent and scope'
);
