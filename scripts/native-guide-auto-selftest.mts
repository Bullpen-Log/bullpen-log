/** 첫 운동 가이드 표시 선택 — node --import ./scripts/native-test-register.mjs scripts/native-guide-auto-selftest.mts */
import assert from 'node:assert/strict';
import { createGuideGate, GUIDE_ACTIONS } from '~/workout/guide/gate';
import { createStartGuard } from '~/workout/guide/start-guard';
import { drillGuideItem } from '~/workout/guide/items';

const key = { kind: 'drill' as const, id: 'guide-test-01' };
const request = { key, scope: 'visit', route: 'detail' as const, isStillValid: () => true };
const calls: string[] = [];
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
let enabled = false;
let owner = 'A';
let hold: (() => void) | null = null;
let waiting = false;
const gate = createGuideGate({
  account: () => owner,
  newId: () => 'guide-request-01',
  autoDisplay: { read: async () => enabled, current: () => enabled },
  rpc: async (action) => {
    calls.push(action);
    if (waiting && action === GUIDE_ACTIONS.claim) await new Promise<void>((resolve) => { hold = resolve; });
    return { ok: true, granted: true, claimId: 'guide-request-01', reason: 'rearm' };
  },
});

for (const route of ['detail', 'start'] as const) {
  assert.deepEqual(await gate.requestAuto({ ...request, route }), { present: false, reason: 'disabled' });
}
assert.deepEqual(calls, [], '꺼 둔 동안에는 숨김 해제 예약을 소모하지 않는다');
assert.equal(gate.shownInVisit(request.scope, key), false);
const raw = { id: key.id, title: '시험', category: '시험', videoPath: null, referenceVideoId: null, aspectRatio: null };
const item = drillGuideItem({ ...raw, focusPoints: ['드롭', null as never, '드리프트'] })!;
assert.notEqual(item.focusPoints?.[1], '드리프트', '잘못된 2순위를 3순위로 채우지 않는다');
let runs = 0;
const guard = createStartGuard({ gate, scope: 'start', account: () => owner, mounted: () => true, isOpen: () => false,
  started: new Set(), present: () => assert.fail('꺼 둔 상태에서 자동 표시') });
guard.arrive(item);
guard.defer(item, () => runs++);
await tick();
assert.equal(runs, 1);
guard.advance(item, () => runs++);
guard.advance(item, () => runs++);
await tick();
assert.equal(runs, 2);
assert.deepEqual(calls, []);
enabled = true;
waiting = true;
const pending = gate.requestAuto(request);
await tick();
assert.deepEqual(calls, [GUIDE_ACTIONS.claim]);
enabled = false;
(hold as (() => void) | null)?.();
assert.deepEqual(await pending, { present: false, reason: 'disabled' });
assert.deepEqual(calls, [GUIDE_ACTIONS.claim, GUIDE_ACTIONS.release]);
assert.equal(gate.shownInVisit(request.scope, key), false);
waiting = false;
enabled = true;
const eligible = await gate.requestAuto(request);
assert.ok(eligible.present && eligible.reason === 'rearm');
gate.releaseClaim(eligible.claimId);
const late = gate.requestAuto(request);
owner = 'B';
assert.equal((await late).present, false);
console.log('가이드 자동 표시 차단 · 연타 · 예약 · 늦은 응답 · 계정 변경 통과');

const { createAutoDisplay } = await import('~/workout/guide/auto-display');
const pref = createAutoDisplay();
assert.equal(await pref.read('A'), true);
assert.equal(await pref.set('A', false), true);
assert.equal(await createAutoDisplay().read('A'), false, '앱을 다시 열어도 꺼짐');
assert.equal(await pref.read('B'), true, '다른 계정은 기본값');
const broken = createAutoDisplay(undefined, async () => false);
assert.equal(await broken.read('A'), false);
assert.equal(await broken.set('A', true), false);
assert.equal(await broken.read('A'), false, '저장 실패 시 이전 선택 유지');
assert.equal(await createAutoDisplay(async () => ({ ok: false })).read('A'), null);
assert.equal(await pref.set('A', true), true);
assert.equal(await createAutoDisplay().read('A'), true);
console.log('표시 설정 기본값 · 계정 분리 · 재시작 · 저장 실패 · 다시 켜기 통과');

for (const issue of ['timeout', 'error', 'null', 'cancel'] as const) {
  let unexpectedCalls = 0;
  const uncertain = createGuideGate({
    account: () => 'A', newId: () => 'guide-test-id', timeoutMs: 20,
    autoDisplay: {
      read: async () => {
        if (issue === 'null') return null;
        if (issue === 'error') throw new Error('read failed');
        return new Promise<boolean>(() => {});
      },
      current: () => true,
    },
    rpc: async () => { unexpectedCalls++; },
  });
  const result = uncertain.requestAuto(request);
  if (issue === 'cancel') uncertain.cancelAuto(request.scope);
  assert.deepEqual(await result, { present: false, reason: issue === 'cancel' ? 'stale' : 'unknown' });
  assert.equal(unexpectedCalls, 0, '설정을 모르면 서버 허락을 요청하지 않는다');
}
console.log('설정 읽기 지연 · 실패 · 알 수 없음 · 화면 이탈 통과');
