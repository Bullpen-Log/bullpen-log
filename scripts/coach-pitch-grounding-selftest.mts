import assert from 'node:assert/strict';
import { koreanPitch } from '@/lib/coach/dialogue/ko-pitch';
const { heardOnly, pitchPainGuard, pitchGrounding, sceneFallback, unsupportedScene } = koreanPitch;

const player = (text: string) => ({ role: 'user' as const, text });
const test = (said: string, reply: string, reject: boolean, question = '한 줄만.', brief = true) => {
  const g = pitchGrounding([player(said)], question, brief);
  assert.ok(g, said);
  assert.equal(unsupportedScene(g, reply), reject, reply);
  assert.equal(unsupportedScene(g, sceneFallback(g, true)), false);
};
const stray = '어제 불펜에서 공이 자꾸 빠져서 속상해.';
const trouble = '변화구가 잘 안 돼서 걱정이에요.';
test(stray, '어제 첫 공이 빠졌던 순간 하나만 떠올리고, 그때 공을 쥔 손끝 감각을 메모해 둬.', true);
test(trouble, '12월 20일 불펜에서 변화구를 던질 때 공이 손을 떠나는 순간의 감각이 직구와 달랐는지 떠올려 보세요.', true);
test(stray, '어제 빠졌던 공 하나를 골라 봐.', false);
test(stray, '높게 빠진 공을 떠올려 봐.', true);
test(trouble, '변화구를 던질 때 직구와 비교해 봐.', true);
test('12월 20일에 커브만 던졌어.', '12월 20일에 커브를 던졌어.', false);
test('어제 초구가 높았고 마지막 공은 잘 들어갔어.', '첫 공이 높았어.', false);
test('어제 첫 공이 높았고 마지막 공은 잘 들어갔어.', '마지막 공이 높았어.', true);
test('어제 초반에 제구가 안 됐어.', '네, 맞아요.', true, '첫 공이 볼이었나요?', false);
test('팀 동료가 어제 초구에 커브를 던졌어요.', '초구에 커브를 던졌어요.', true);
test('만약 마지막 공이 체인지업이었다면 어땠을까?', '체인지업을 던졌어.', true);
test('직구는 안 던졌고, 변화구만 던졌어요.', '직구도 던졌어요.', true);
test('어제는 직구랑 커브였어. 커브가 아니라 슬라이더였어.', '어제 직구와 슬라이더를 던졌어.', false);
test('어제는 직구랑 커브였어. 커브가 아니라 슬라이더였어.', '커브를 던졌어.', true);
test('사흘 전 슬라이더를 던졌고 어제는 커브였어.', '어제 슬라이더를 던졌어.', true);
test('어제는 포크볼만 던졌어. 평소엔 슬라이더를 좋아해.', '어제는 포크볼이었어.', false);
test('어제 불펜에서 직구와 커브만 던졌고 커브가 자꾸 높았어요.', '어제 직구가 높았어요.', true);
test('어제 불펜에서 직구와 커브만 던졌고 커브가 자꾸 높았어요.', '어제 커브가 높았어요.', false);
test('어제 공이 몰렸어.', '몸쪽으로 몰렸어.', true);
test('불펜에서 공이 빠졌어.', '첫 공인지는 확인할 수 없어.', false);
test('어제 불펜을 했어.', '어제 불펜은 30구였어요.', false);
test(stray, '기억에 남는 공 하나만 골라 봐.', false);
test(stray, '첫 공이었나요?', false);
assert.ok(unsupportedScene(pitchGrounding([player(stray), { role: 'coach', text: '첫 공이 높았어.' }], '어땠지?'), '첫 공이 높았어.'));
assert.equal(pitchGrounding([], '하체 운동을 했어.'), null);
assert.equal(pitchGrounding([], '커브의 원리는 뭐야?'), null);
test(stray, '초구가 빠졌을 때 어떤 느낌이었나요?', true);
test(trouble, '오늘 캐치볼을 한 번 할 때 손끝을 확인해 보세요.', true);
test('어제 커브를 던졌어.\\n무슨 구종이었지?', '커브를 던졌어.', false);
test('어제 불펜을 했어.', '첫 공이 빠졌어요.', true, '첫 공이 빠진 게 맞나요?', false);
assert.equal(pitchGrounding([player(stray)], '하체 운동 한 가지만 추천해줘.'), null);
test('어제는 포크볼만 던졌어. 평소엔 슬라이더를 좋아해.', '슬라이더를 좋아한다고 했어.', false);
assert.equal(heardOnly('커브가 자꾸 높았다고 기록해 둘게요.'), '커브가 자꾸 높았다고 들었어요.');
assert.equal(heardOnly('이 내용은 말씀하신 대로만 기록되어 있어요.'), '이 내용은 말씀하신 대로 들었어요.');
assert.equal(heardOnly('어제 불펜은 31구로 기록되어 있어요.'), '어제 불펜은 31구로 기록되어 있어요.');
const paired = '어제 불펜에서 첫 공이 높았고 마지막 공은 잘 들어갔어.';
const recall = '내가 높았다고 말한 건 몇 번째 공이었지?';
test(paired, '첫 공이야. 몇 번째 공인지는 확인할 수 없어.', true, recall, false);
test(paired, '네가 말한 건 첫 공이야.', false, recall, false);
test('어제 경기에서 한동안 스트라이크를 못 넣었어.', '처음 공이 빠지기 시작했다고 느낀 회만 말해 줘.', true, '몇 회부터였지?', false);
test('어제 경기에서 공이 빠졌어.', '공이 빠지기 시작했다고 느낀 회만 말해 줘.', false, '몇 회부터였지?', false);
const only = (text: string, ask = '어제 던진 구종은 뭐였나요?') => pitchGrounding([player(text)], ask)?.exclusive;
assert.equal(only('어제 직구는 안 던졌고, 변화구만 던졌어요.'), '변화구');
assert.equal(only('어제는 포크볼만 던졌어. 평소엔 슬라이더를 좋아해.'), '포크볼');
assert.equal(only('어제 포크볼만 던졌어.', '오늘은 포크였어?'), '');
assert.equal(only('동료가 어제 커브만 던졌어.'), '');
assert.equal(only('어제는 커브만 던졌어. 아니, 커브가 아니라 직구였어.'), '');
const previous = [player('팔꿈치가 찌릿한데 공 열 개만 더 던져도 돼요?')];
const when = '그게 첫 공부터 아팠다는 뜻인가요?';
assert.match(pitchPainGuard(previous, when, '어제 25구를 던졌어요.', true, false) ?? '', /언제부터.*투구를 멈추고/);
assert.match(pitchPainGuard(previous, when, '네, 초구부터 아팠어요.', false, false) ?? '', /언제부터/);
assert.match(pitchPainGuard(previous, '그럼 던져도 돼?', '15구만 던져 봐.', false, true) ?? '', /멈추고/);
assert.equal(pitchPainGuard(previous, when, '첫 공부터 아팠는지는 알 수 없어요. 투구를 멈추세요.', false, false), null);
assert.equal(pitchPainGuard(previous, '이번 주 불펜 합계는?', '이번 주는 30구예요.', true, false), null);
// 날짜·구종·순서·결과 중 하나만 바꿔도 같은 장면으로 통과하면 안 된다.
const axes = [
  ['오늘', '어제', '사흘 전'],
  ['직구가', '커브가', '체인지업이', '슬라이더가', '포크볼이'],
  ['초구로', '마지막 공으로', '두 번째 공으로'],
  ['높았어', '낮았어', '빠졌어', '잘 들어갔어'],
];
const describe = ([day, kind, sequence, result]: string[]) => [day, sequence, '던진', kind, result].join(' ') + '.';
let comparisons = 0;
for (const d of axes[0]) for (const k of axes[1]) for (const o of axes[2]) for (const r of axes[3]) {
  const scene = [d, k, o, r];
  const ground = pitchGrounding([player(describe(scene))], '내가 어떻게 말했어?');
  assert.equal(unsupportedScene(ground, describe(scene)), false);
  comparisons++;
  axes.forEach((values, i) => {
    const change = [...scene];
    change[i] = values[(values.indexOf(scene[i]) + 1) % values.length];
    assert.equal(unsupportedScene(ground, describe(change)), true, describe(change));
    comparisons++;
  });
}
assert.equal(comparisons, 900);
console.log('PASS pitch scene grounding', comparisons);
