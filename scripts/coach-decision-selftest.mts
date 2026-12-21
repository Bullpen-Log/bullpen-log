import assert from 'node:assert/strict';
import { resolveWorkoutRequest, responseRoute } from '@/lib/coach/decision/route';
import { decisionMode, planTurn, type Mode } from '@/lib/coach/decision/policy';
import { signalsKo } from '@/lib/coach/decision/ko';
import { batchPermission, permits, permitsInput } from '@/lib/coach/decision/tools';
import { gatherContextKo } from '@/lib/coach/decision/evidence';
import { WRITE_NAMES, READ_NAMES } from '@/lib/coach/tool-defs';
import { shortMode } from '@/lib/coach/dialogue/ko-turn';

const rows = [
  { id: 'a', title: '바벨 백 스쿼트' },
  { id: 'b', title: '덤벨 로우' },
];
const route = (said: string) =>
  resolveWorkoutRequest({
    said,
    locale: 'ko',
    rows,
    history: [],
    minutes: 60,
    library: rows,
    resolveReference: true,
  });
const plan = (q: string, mode: Mode = 'adaptive') =>
  planTurn(signalsKo(q, route(q).kind, false, shortMode(q)), mode);
assert.equal(decisionMode('other'), 'legacy');
assert.equal(decisionMode(undefined), 'read');
assert.equal(decisionMode('legacy'), 'legacy');
assert.equal(responseRoute('stop', true, 'keep', false).decision, 'stop');
assert.equal(responseRoute(null, true, 'keep', false).source, 'clarification');
assert.equal(responseRoute(null, false, 'ok', false).decision, 'ok');
const recall = '어제 운동 기록 보고 딱 한 줄로 알려줘.';
const compare = '어제 운동 기록과 오늘 계획을 비교하고 남은 운동 중 하나만 골라줘.';
for (const mode of ['legacy', 'observe', 'effort', 'read', 'adaptive'] as const) {
  const p = plan(compare, mode);
  assert.equal(p.enabled, mode === 'read' || mode === 'adaptive');
  assert.equal(p.effort, mode === 'adaptive' || mode === 'effort' ? 'high' : 'low');
  assert.equal(permits(p, 'goal'), !p.enabled);
}
for (const q of [
  '오늘 힘들어. 그냥 들어만 줘.',
  '기록 보지 마. 내 얘기를 들어만 줘.',
]) {
  const p = plan(q);
  assert.equal(p.access, 'none');
  assert.ok([...READ_NAMES, ...WRITE_NAMES].every((n) => !permits(p, n)));
}
const advice = plan(recall);
assert.ok(advice.concise && advice.preload && permits(advice, 'read_workouts'));
assert.ok([...WRITE_NAMES].every((n) => !permits(advice, n)));
const held = plan('오늘 운동 25분으로 줄이면 뭐가 빠져? 아직 바꾸지는 마.');
assert.ok(!permits(held, 'change_today'));
const edit = plan('오늘 바벨 백 스쿼트 3세트로 바꿔줘.');
assert.equal(edit.access, 'today');
assert.deepEqual(batchPermission(edit, ['read_workouts', 'change_today']), [
  true,
  false,
]);
assert.deepEqual(batchPermission(edit, ['change_today', 'change_today']), [
  false,
  false,
]);
assert.ok(permits(edit, 'change_today') && !permits(edit, 'change_week'));
assert.equal(plan('동생은 어제 무슨 운동을 했는지 보여줘.').preload, false);
const input = {
  today: '2026-03-01',
  said: recall,
  history: [],
  pending: async () => false,
};
let calls = 0;
const record = await gatherContextKo(advice, {
  ...input,
  run: async (name, args) => {
    calls++;
    assert.equal(name, 'read_workouts');
    assert.deepEqual(args, { from: '2026-02-28', to: '2026-02-28' });
    return { text: '확인된 운동 없음', workoutStatus: 'empty' };
  },
});
assert.equal(record.performance.status, 'empty');
assert.equal(calls, 1);
const failed = await gatherContextKo(advice, {
  ...input,
  run: async () => {
    throw new Error('db');
  },
});
assert.equal(failed.performance.status, 'unavailable');
const listen = await gatherContextKo(plan('들어만 줘'), {
  ...input,
  run: async () => {
    calls++;
    return { text: 'no' };
  },
});
assert.deepEqual(listen.hints, []);
assert.equal(calls, 1);
const goal = '그럼 제구는 어떤 걸 비교해?';
const grounded = await gatherContextKo(plan(goal), {
  ...input,
  said: goal,
  history: [
    { role: 'user', text: '이번 불펜 목표는 커브 몸쪽, 힘은 65%야.' },
    { role: 'coach', text: '힘을 80%로 해봐.' },
    { role: 'user', text: '퍼센트는 일단 정하지 않을게.' },
    { role: 'user', text: '구종만 커터로.' },
  ],
  run: async () => ({ text: 'no' }),
});
assert.match(grounded.hints.join(' '), /커터 몸쪽.*미정/);
assert.doesNotMatch(grounded.hints.join(' '), /65%|80%/);
const checkin = plan('불펜 60구 던지자마자 팔꿈치가 찌릿했어');
assert.ok(permitsInput(checkin, 'open_screen', { screen: 'checkin' }));
assert.ok(!permitsInput(checkin, 'open_screen', { screen: 'settings' }));
assert.ok(!permitsInput(checkin, 'change_today', {}));
const screen = plan('달력 화면 열어 줘.');
assert.ok(permits(screen, 'open_screen') && !permits(screen, 'goal'));
console.log('PASS turn routing, isolation, evidence provenance and tool permissions');
