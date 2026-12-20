import assert from 'node:assert/strict';
import {
  bindLiveWorkout,
  beginWorkoutEdit,
  positionAfterEdit,
  workoutView,
} from '../native/src/coach/live-workout.ts';
import { liveView, confirmsLive, liveIntent, liveRequest } from '@/lib/coach/dialogue/live-request';
const view = { sessionId: 'run', exerciseId: 'current', setCount: 3, ready: true };
assert.deepEqual(liveView(view), view);
for (const n of [-1, 1.5, NaN, Infinity]) assert.equal(liveView({ ...view, setCount: n }), undefined);
const args = { kind: 'live', view };
assert.ok(confirmsLive(args, { liveWorkout: view }));
for (const delta of [{ ready: false }, { exerciseId: 'other' }, { setCount: 2 }, { sessionId: 'next' }])
  assert.ok(!confirmsLive(args, { liveWorkout: { ...view, ...delta } }));
assert.ok(!confirmsLive(args, {}));
let ready = false,
  begins = 0,
  updates = 0;
const bridge = () =>
  bindLiveWorkout({
    read: () => ({ ...view, ready }),
    begin: () => {
      begins++;
      return () => {
        updates++;
      };
    },
  });
const unbind = bridge();
assert.equal(beginWorkoutEdit('run'), undefined);
ready = true;
assert.equal(beginWorkoutEdit('other'), undefined);
const job = beginWorkoutEdit('run')!;
assert.deepEqual(job.view, view);
assert.equal(workoutView()?.ready, false);
const stop = bridge();
unbind();
assert.equal(beginWorkoutEdit('run'), undefined);
job.finish();
job.finish();
assert.deepEqual([begins, updates], [1, 1]);
assert.deepEqual(workoutView(), view);
stop();
assert.equal(workoutView(), undefined);
assert.equal(positionAfterEdit(['b', 'a'], 'a', 0), 1);
assert.equal(positionAfterEdit(['b', 'a'], 'c', 2), 1);
assert.ok(liveIntent('스쿼트는 3세트로 바꿔줘', 'ko'));
assert.ok(!liveIntent('내일 운동 25분으로 바꿔줘', 'ko'));
for (const q of [
  '이미 한 스쿼트 2세트로 변경',
  '스쿼트 1번째 세트 8회로 바꿔',
  '스쿼트 마지막 세트만 6회로 바꿔줘',
  '스쿼트 2세트로 바꾸지 마',
]) {
  assert.ok('refuse' in liveRequest(q, view, [{ id: 'current', title: '스쿼트' }], [], new Map(), 30));
}
console.log('live workout bridge and request checks passed');
