// 실행 명령은 node --import ./scripts/alias-register.mjs scripts/coach-live-review-selftest.mts
import assert from 'node:assert/strict';
import { singleObservation, evidenceTopic, exceedsEvidence, featureHint, missingRecordHint, shortMode, needsBriefRewrite } from '@/lib/coach/dialogue/ko-turn';
import { briefReminder, COACH_IDS, DEFAULT_STYLE, styleRule } from '@/lib/coach/style';
import { profanityIn } from '@/lib/coach/profanity';
import { coachArmLine, throwsOf } from '@/lib/coach/ai-prompt';

assert.match(missingRecordHint('구속이 올랐나?'), /최고·평균 구속/);
assert.match(missingRecordHint('오늘 운동 끝냈어?'), /미수행을 뜻하지 않는다/);
assert.equal(missingRecordHint('반가워'), '');
const question = '불펜 비교만 다음 한 번 맡기려면 어디서 설정해?';
const hint = (...caps: string[]) => featureHint(question, { user: { role: 'admin' }, caps: new Set(caps), stage: 'released' });
assert.match(hint('rules','view'), /코치 알림 시간 → 코치에게 맡기기/);
assert.match(hint('rules','view'), /다음 한 번/);
assert.doesNotMatch(hint('rules'), /채팅 상단/);
assert.doesNotMatch(hint('view'), /코치에게 맡기기/);
assert.equal(featureHint('어제는 어땠어?', { user: { role: null }, caps: new Set(), stage: 'released' }), '');
for (const s of ['기억 기능이 꺼져 있어요.', '지금 알림이 꺼져있어.', '코치 기억은 현재 꺼져 있습니다.']) assert.deepEqual(profanityIn(s), []);
for (const s of ['꺼져.', '너는 꺼져 있어.', '알림이 꺼져 있어. 꺼져!', '기능은 꺼져.']) assert.deepEqual(profanityIn(s), ['꺼져']);
const caution = coachArmLine('어제 88구를 세게 던져 팔이 가장 지친 날이에요.');
assert.match(caution, /88구.*주의 신호/);
assert.doesNotMatch(caution, /가장 지친/);
assert.equal(coachArmLine('오늘은 더 던지지 않아요.'), '오늘은 더 던지지 않아요.');
const pitch = { date: '2026-12-20', sessionType: '불펜', pitchCount: 30, intensity: 7, effortPct: 70 };
const daily = throwsOf([pitch, { ...pitch, sessionType: '캐치볼', pitchCount: 12 }, { ...pitch, pitchCount: 0 }]);
assert.equal(daily.length, 1);
assert.equal(daily[0].entries, 2);
assert.equal(daily[0].pitches, 42);
assert.deepEqual(daily[0].byType, [{ type: '불펜', pitches: 30 }, { type: '캐치볼', pitches: 12 }]);
assert.deepEqual(throwsOf([pitch, pitch])[0].byType, [{ type: '불펜', pitches: 60 }]);
const concern = '오늘 불펜이 잘 안 풀렸어.';
assert.equal(shortMode(concern), 'concern');
assert.equal(shortMode('지금은 내 얘기를 그냥 들어 줘.'), 'listen');
assert.equal(shortMode('오늘 신경 쓸 것 한 가지만 골라 줘.'), 'one');
for (const q of ['피로가 심해. 조언 하나만', '어깨가 아파. 한 문장으로 조언해 줘', '목표 하나만 저장해 줘', '구속 기록을 한 줄로 알려줘', '불펜이 별로였어. 원인 분석해줘']) assert.equal(shortMode(q), undefined);
assert.equal(needsBriefRewrite('one', '어제 가장 아쉬웠던 공 하나만 떠올려 봐.'), false);
assert.equal(needsBriefRewrite('one', '체크인하고 공을 던져 봐.'), true);
assert.equal(needsBriefRewrite('one', '체크인부터 해. 상태도 알려 줘.'), true);
assert.equal(needsBriefRewrite('listen', '속상했겠다. 듣고 있어.'), false);
assert.equal(needsBriefRewrite('concern', '하나. 둘. 셋.'), true);
assert.equal(needsBriefRewrite('concern', '여기서 두 문장으로 멈출게.'), true);
assert.equal(needsBriefRewrite('one', '오늘은 20구만 던져.'), true);
assert.equal(needsBriefRewrite('one', '통증이 있으면 멈춰요. 전문가에게 확인해요.'), false);
const contexts = COACH_IDS.map(coach => styleRule({ ...DEFAULT_STYLE, coach }, 'ko', 'concern'));
assert.equal(new Set(contexts).size, 4);
assert.equal(new Set(COACH_IDS.map(c => briefReminder(c, 'one'))).size, 4);
assert.equal(needsBriefRewrite('one', '한 가지 떠올려 보고 체크인해 줘.'), true);
assert.ok(contexts.every(c => !c.includes(concern) && c.includes('평소와 달랐는지')));
assert.equal(styleRule(DEFAULT_STYLE,'en','concern'), styleRule(DEFAULT_STYLE,'en'));
for (const s of [
  '어깨 돌리기와 밴드 외회전으로 준비해.', '어제 공마다 목표를 떠올려 봐.',
  '어제 던진 모든 공을 적어 보세요.', '던질 때마다 지난주와 비교해.',
  '거울을 보고 한 다음 체크인해.', '공을 던지기 전 몸을 풀어.',
]) assert.ok(needsBriefRewrite('one', s), s);
for (const q of ['오늘은 공 안 던질 거야. 그 조건에서 말해줘.', '오늘은 투구 없이 돌아보고 싶어요.', '공 안 잡을 거야. 그 전제로 하나만 알려줘.']) {
  assert.equal(shortMode(q), 'noThrow');
}
for (const q of ['팔이 아파서 공 안 던질 거야. 조언 하나만.', '공 안 던질 거야. 어제 기록 보여줘.', '안 던져도 괜찮은 거야?', '오늘은 투구 없이 어떻게 운동 계획을 바꿔?']) {
  assert.equal(shortMode(q), undefined);
}
assert.equal(shortMode('지금 바로 할 수 있는 일 딱 하나만 골라 줘.'), 'one');
assert.ok(needsBriefRewrite('noThrow', '오늘 운동을 만들면 돼.'));
assert.ok(needsBriefRewrite('noThrow', '흐름이 끊기지 않아.'));
assert.ok(!needsBriefRewrite('noThrow', '어제 목표한 곳에서 공이 어디로 빠졌는지만 떠올려 봐.'));
assert.equal(evidenceTopic('착지 때 상체가 몇 도 열렸어?'), 'angle');
assert.equal(evidenceTopic('다시 찍으면 나와?', '어깨 각도는 얼마야?'), 'angle');
assert.equal(evidenceTopic('다시 찍으면 나와?', '지난 주에 불펜 했어?'), undefined);
assert.equal(evidenceTopic('상완 운동 벤치 각도 몇 도야?'), undefined);
assert.equal(evidenceTopic('최고 구속 차이는?'), 'speed');
assert.equal(evidenceTopic('오전 운동을 선호한다고 했었나?'), 'preference');
assert.equal(evidenceTopic('내가 오늘 운동을 실제로 했어?'), 'work');
assert.equal(evidenceTopic('투구 부하가 큰 거야?'), 'load');
assert.ok(exceedsEvidence('angle', '촬영하면 정확한 도수를 확인할 수 있어요.'));
assert.ok(exceedsEvidence('angle', '지금은 17도야.'));
assert.ok(!exceedsEvidence('angle', '판정만으로 정확한 각도를 알 수 없어요.'));
assert.ok(exceedsEvidence('speed', '구속은 저장할 수 없어요.'));
assert.ok(exceedsEvidence('work', '아직 운동을 시작하지 않았어요.'));
assert.ok(exceedsEvidence('preference', '설정에서 하루 운동 시간을 바꾸세요.'));
assert.ok(exceedsEvidence('load', '오늘은 팔이 가장 지친 날이에요.'));
const extra = '가장 아쉬웠던 장면 하나만 떠올려 보세요. 다음에는 잘된 점도 적어 보세요.';
assert.equal(singleObservation('one', extra), '가장 아쉬웠던 장면 하나만 떠올려 보세요.');
for (const ending of [' 조금이라도 아프면 멈춰요.', ' 오늘은 공을 던지지 마세요.', ' 주의가 필요해요.']) {
  assert.equal(singleObservation('one', extra + ending), extra + ending);
}
assert.equal(singleObservation('concern', extra), extra);
assert.equal(singleObservation(undefined, extra), extra);
assert.ok(needsBriefRewrite('one', '손 힘을 풀고, 공을 손가락 끝에 올려 봐.'));
assert.ok(needsBriefRewrite('one', '글러브 위치와 손끝을 살펴보세요.'));
assert.ok(!needsBriefRewrite('one', '장면 하나를 떠올리고, 그때 느낌만 적어 봐.'));
assert.ok(exceedsEvidence('load', '몸이 무겁게 느껴지는 건 자연스러워.'));
assert.equal(singleObservation('one', '응, 그럼 한 장면만 보자. 좋았던 순간 하나만 떠올려 봐.'), '좋았던 순간 하나만 떠올려 봐.');
console.log('PASS coach live review rules');
