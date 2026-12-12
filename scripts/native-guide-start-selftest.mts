/**
 * 실제 시작 앞의 관문(FIRST-EXERCISE-GUIDE r2) — native/src/workout/guide/start-guard.ts.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-guide-start-selftest.mts
 * 가짜 관리(gate)로 도착(arrive) · 옮기기(advance) · 수행 동작 미루기(defer) · 연타 · 늦은 답 · 화면 이탈 · 계정 바뀜 · 이어 하기를 본다.
 * 서버와 두 기기는 native-guide-flow-selftest.mts 가 본다. 기기 확인이 아니다.
 */
import assert from 'node:assert/strict';
import { createStartGuard, type PresentOptions } from '../native/src/workout/guide/start-guard.ts';

type Key = { kind: 'exercise' | 'drill'; id: string };
type Auto = { present: true; claimId: string; reason: 'first' | 'rearm' } | { present: false; reason: string };

const item = (id: string) => ({ key: { kind: 'exercise', id } as Key, title: id, category: '하체', equipment: [], media: null });

function setup(opts: { continuation?: string[] } = {}) {
  const asks: { id: string; resolve: (a: Auto) => void; valid: () => boolean }[] = [];
  const released: string[] = [];
  const presented: { id: string; claimId: string; options: PresentOptions }[] = [];
  let acct: string | null = 'A';
  let alive = true;
  let focus = true;
  let open = false;
  const started = new Set<string>();
  const cont = new Set(opts.continuation ?? []);
  const gate = {
    requestAuto: (req: { key: Key; isStillValid: () => boolean }) =>
      new Promise<Auto>((resolve) => asks.push({ id: req.key.id, resolve, valid: req.isStillValid })),
    releaseClaim: (id: string) => released.push(id),
  };
  const g = createStartGuard({
    gate: gate as never,
    scope: 'workout:1',
    account: () => acct,
    mounted: () => alive,
    focused: () => focus,
    isOpen: () => open,
    present: (it, claimId, options) => {
      presented.push({ id: it.key.id, claimId, options });
      open = true;
    },
    started,
    consumeContinuation: (k) => cont.delete(k.id),
  });
  const last = () => presented[presented.length - 1];
  return {
    g,
    asks,
    released,
    presented,
    started,
    answer: async (a: Auto, at = asks.length - 1) => {
      asks[at].resolve(a);
      await new Promise((r) => setTimeout(r, 0));
    },
    start: () => {
      open = false;
      last().options.onStart();
    },
    cancel: () => {
      open = false;
      last().options.onCancel?.();
    },
    setAccount: (a: string | null) => (acct = a),
    blur: () => {
      focus = false;
      g.clearPending();
    },
    refocus: () => (focus = true),
    unmount: () => {
      alive = false;
      g.clearPending();
    },
  };
}

let passed = 0;
const kase = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  passed++;
  console.log('✓', name);
};

await kase('도착: 서버가 처음이라 하면 가이드 — 운동 시작은 이어 하기만(동작 없음), 같은 방문에서 다시 묻지 않는다', async () => {
  const t = setup();
  t.g.arrive(item('a') as never);
  assert.equal(t.asks.length, 1, '판정은 서버에 묻는다(받아 둔 상태를 쓰지 않는다)');
  await t.answer({ present: true, claimId: 'c1', reason: 'first' });
  assert.deepEqual(
    t.presented.map((p) => [p.id, p.claimId]),
    [['a', 'c1']]
  );
  t.start();
  assert.ok(t.started.has('exercise:a'));
  t.g.arrive(item('a') as never);
  assert.equal(t.asks.length, 1, '시작한 항목은 다시 묻지 않는다');
});

await kase('도착: 닫으면 onCancel(들어온 화면으로 등) · 기록 동작 없음', async () => {
  const t = setup();
  let cancels = 0;
  t.g.arrive(item('a') as never, { onCancel: () => cancels++ });
  await t.answer({ present: true, claimId: 'c1', reason: 'first' });
  t.cancel();
  assert.equal(cancels, 1);
  assert.ok(!t.started.has('exercise:a'));
});

await kase('수행 동작(세트 완료 · 시계)은 가이드를 띄우지 않고, 판정 중이면 기다렸다 가이드가 뜨면 버린다', async () => {
  const t = setup();
  let saves = 0;
  t.g.arrive(item('a') as never);
  assert.equal(t.g.defer(item('a') as never, () => saves++), true, '판정 중 — 미룬다');
  assert.equal(t.g.defer(item('a') as never, () => saves++), true, '연타도 미룬다(마지막 하나만)');
  await t.answer({ present: true, claimId: 'c1', reason: 'first' });
  assert.equal(saves, 0, '가이드가 떴다 — 세트를 남기지 않는다');
  t.start();
  assert.equal(saves, 0, '운동 시작도 세트를 남기지 않는다');
  assert.equal(t.g.defer(item('a') as never, () => saves++), false, '판정 뒤에는 미루지 않는다(부르는 쪽이 바로 한다)');
});

await kase('판정 중의 수행 동작은 띄울 일이 없거나 답이 없으면 한 번만 한다', async () => {
  for (const reason of ['performed', 'hidden', 'seen', 'busy', 'unknown', 'unavailable']) {
    const t = setup();
    let saves = 0;
    t.g.arrive(item('a') as never);
    t.g.defer(item('a') as never, () => saves++);
    t.g.defer(item('a') as never, () => saves++);
    await t.answer({ present: false, reason });
    assert.equal(saves, 1, reason);
    t.g.arrive(item('a') as never);
    assert.equal(t.asks.length, 1, `${reason}: 판정을 받은 항목은 같은 방문에서 다시 묻지 않는다`);
  }
});

await kase('판정을 기다리지 않는 수행 동작(다른 항목 · 판정 없음)은 바로 한다', () => {
  const t = setup();
  assert.equal(t.g.defer(item('a') as never, () => {}), false);
  t.g.arrive(item('a') as never);
  assert.equal(t.g.defer(item('b') as never, () => {}), false, '다른 항목은 미루지 않는다');
});

await kase('옮기기: 연타는 삼키고, 허락되면 가이드 → 운동 시작에 한 번 옮긴다 · 닫으면 그대로', async () => {
  const t = setup();
  let moves = 0;
  assert.equal(t.g.advance(item('b') as never, () => moves++), true);
  assert.equal(t.g.advance(item('b') as never, () => moves++), true, '두 번째 탭은 삼킨다');
  assert.equal(t.asks.length, 1);
  await t.answer({ present: true, claimId: 'c2', reason: 'rearm' });
  t.start();
  assert.equal(moves, 1, '한 번만');
  const t2 = setup();
  let moves2 = 0;
  t2.g.advance(item('b') as never, () => moves2++);
  await t2.answer({ present: true, claimId: 'c3', reason: 'first' });
  t2.cancel();
  assert.equal(moves2, 0, '닫으면 옮기지 않는다');
});

await kase('옮기기: 띄울 일이 없거나 답이 없으면(볼 수 없는 항목 포함) 한 번 옮긴다 · 밀리거나 늦은 답은 하지 않는다', async () => {
  for (const [reason, want] of [['performed', 1], ['hidden', 1], ['unknown', 1], ['busy', 1], ['invalid', 1], ['unavailable', 1], ['stale', 0], ['superseded', 0]] as const) {
    const t = setup();
    let moves = 0;
    t.g.advance(item('b') as never, () => moves++);
    await t.answer({ present: false, reason });
    assert.equal(moves, want, reason);
  }
});

await kase('늦은 답: 다른 항목으로 옮겼으면 띄우지도 하지도 않고 허락을 내려놓는다', async () => {
  const t = setup();
  let at = 'a';
  let moves = 0;
  t.g.advance(item('b') as never, () => moves++, { isStillValid: () => at === 'a' });
  at = 'c';
  assert.equal(t.asks[0].valid(), false, '서버에 넘긴 isStillValid 도 같은 판정');
  await t.answer({ present: true, claimId: 'c4', reason: 'rearm' });
  assert.deepEqual(t.presented, []);
  assert.deepEqual(t.released, ['c4']);
  const t2 = setup();
  let saves = 0;
  let here = 'a';
  t2.g.arrive(item('a') as never, { isStillValid: () => here === 'a' });
  t2.g.defer(item('a') as never, () => saves++);
  here = 'b';
  await t2.answer({ present: false, reason: 'unknown' });
  assert.equal(saves, 0, '옮긴 뒤에는 미뤄 둔 지난 동작을 하지 않는다');
  assert.equal(moves, 0);
});

await kase('늦은 답: 화면을 떠났거나 계정이 바뀌면 아무것도 하지 않는다', async () => {
  const t = setup();
  let moves = 0;
  t.g.advance(item('b') as never, () => moves++);
  t.unmount();
  await t.answer({ present: false, reason: 'unknown' });
  assert.equal(moves, 0);
  const t2 = setup();
  t2.g.arrive(item('a') as never);
  t2.setAccount('B');
  await t2.answer({ present: true, claimId: 'c5', reason: 'first' });
  assert.deepEqual(t2.presented, []);
  assert.deepEqual(t2.released, ['c5']);
});

await kase('새 도착이 옛 도착을 밀어내면 옛 미룬 동작은 버린다', async () => {
  const t = setup();
  let a = 0;
  t.g.arrive(item('a') as never);
  t.g.defer(item('a') as never, () => a++);
  t.g.arrive(item('b') as never);
  await t.answer({ present: false, reason: 'superseded' }, 0);
  assert.equal(a, 0);
  await t.answer({ present: false, reason: 'performed' }, 1);
  assert.equal(a, 0);
});

await kase('상세 가이드에서 넘어온 이어 하기는 한 번 — 묻지 않고 시작한 것으로 본다', () => {
  const t = setup({ continuation: ['a'] });
  t.g.arrive(item('a') as never);
  assert.equal(t.asks.length, 0);
  assert.ok(t.started.has('exercise:a'));
  let moves = 0;
  assert.equal(t.g.advance(item('a') as never, () => moves++), false, '이미 시작한 항목은 바로 옮긴다');
});

await kase('가이드가 이미 떠 있으면 옮기기는 막지 않는다(겹쳐 띄우지 않는다)', async () => {
  const t = setup();
  t.g.arrive(item('a') as never);
  await t.answer({ present: true, claimId: 'c1', reason: 'first' });
  assert.equal(t.g.advance(item('b') as never, () => {}), false);
});

/* ------------------------------------------ r2 검토 반영 ------------------------------------------ */

await kase('도착 판정 중 다른 운동으로 옮기기는 그 판정 뒤로 — 도착한 운동의 가이드가 뜨면 옮기지 않고 세트도 남기지 않는다', async () => {
  const t = setup();
  let saves = 0;
  let moves = 0;
  t.g.arrive(item('a') as never);
  t.g.defer(item('a') as never, () => saves++);
  assert.equal(t.g.advance(item('b') as never, () => moves++), true, '옮기기를 미뤘다');
  assert.equal(t.asks.length, 1, 'A 의 판정만 가는 중(A 를 밀어내지 않는다)');
  await t.answer({ present: true, claimId: 'c1', reason: 'first' });
  assert.deepEqual(t.presented.map((p) => p.id), ['a'], 'A 의 가이드');
  assert.equal(t.asks.length, 1, 'B 는 묻지 않는다');
  assert.equal(saves + moves, 0, '가이드를 지나쳐 기록 · 이동하지 않는다');
});

await kase('도착 판정이 띄울 일 없음이면 미뤄 둔 세트 → 미뤄 둔 옮기기 차례로 한 번씩(옮기기는 그때 서버에 묻는다)', async () => {
  const t = setup();
  const order: string[] = [];
  t.g.arrive(item('a') as never);
  t.g.defer(item('a') as never, () => order.push('save-a'));
  t.g.advance(item('b') as never, () => order.push('move-b'));
  await t.answer({ present: false, reason: 'performed' }, 0);
  assert.deepEqual(order, ['save-a'], '세트 먼저');
  assert.equal(t.asks.length, 2, '그다음 B 를 묻는다');
  await t.answer({ present: false, reason: 'performed' }, 1);
  assert.deepEqual(order, ['save-a', 'move-b']);
});

await kase('옮기기 가이드를 닫은 뒤 다시 옮기면 다시 묻고 다시 띄운다(같은 방문이어도 닫은 가이드를 건너뛰지 않는다)', async () => {
  const t = setup();
  let moves = 0;
  t.g.advance(item('b') as never, () => moves++);
  await t.answer({ present: true, claimId: 'c1', reason: 'first' });
  t.cancel();
  assert.equal(moves, 0);
  assert.equal(t.g.advance(item('b') as never, () => moves++), true);
  assert.equal(t.asks.length, 2, '다시 묻는다');
  await t.answer({ present: true, claimId: 'c2', reason: 'first' });
  assert.equal(t.presented.length, 2, '다시 띄운다');
  t.start();
  assert.equal(moves, 1, '운동 시작에 한 번');
});

await kase('도착에서 띄울 일 없음이던 항목도 나중에 옮겨 올 때는 다시 묻는다(그 사이 다른 기기의 다시 표시)', async () => {
  const t = setup();
  let moves = 0;
  t.g.arrive(item('x') as never);
  await t.answer({ present: false, reason: 'performed' });
  t.g.arrive(item('x') as never);
  assert.equal(t.asks.length, 1, '다시 도착은 조용히');
  assert.equal(t.g.advance(item('x') as never, () => moves++), true, '옮기기는 실제 시작 — 묻는다');
  await t.answer({ present: true, claimId: 'r1', reason: 'rearm' });
  t.start();
  assert.equal(moves, 1);
});

await kase('화면이 가려진 뒤 온 도착 판정은 띄우지 않고 내려놓는다 · 돌아와 다시 도착하면 다시 묻는다 · onSettled 는 판정을 받은 때만', async () => {
  const t = setup();
  let settled = 0;
  t.g.arrive(item('a') as never, { onSettled: () => settled++ });
  t.blur();
  await t.answer({ present: true, claimId: 'c1', reason: 'first' });
  assert.deepEqual(t.presented, [], '가려진 화면 뒤에서 띄우지 않는다');
  assert.deepEqual(t.released, ['c1']);
  assert.equal(settled, 0, '버려진 도착');
  t.refocus();
  t.g.arrive(item('a') as never, { onSettled: () => settled++ });
  assert.equal(t.asks.length, 2, '돌아오면 다시 묻는다');
  await t.answer({ present: true, claimId: 'c2', reason: 'first' });
  assert.equal(t.presented.length, 1);
  assert.equal(settled, 1, '띄운 도착은 판정을 받은 것');
});

await kase('바로 옮겨 맞지 않게 된 도착 판정은 다음 옮기기를 막지 않는다(다른 항목 · 같은 항목 모두 새로 묻는다)', async () => {
  for (const target of ['b', 'x']) {
    const t = setup();
    let current = 'x';
    let moves = 0;
    t.g.arrive(item('x') as never, { isStillValid: () => current === 'x' });
    current = 'c'; // 세트가 있는 운동으로 목록에서 바로 옮김(관문을 거치지 않는다)
    assert.equal(t.g.advance(item(target) as never, () => moves++), true);
    assert.equal(t.asks.length, 2, `${target}: 옮기기는 자기 판정을 묻는다(맞지 않는 도착에 묶이지 않는다)`);
    await t.answer({ present: false, reason: 'performed' }, 1);
    assert.equal(moves, 1, `${target}: 옮긴다`);
    await t.answer({ present: true, claimId: 'late', reason: 'first' }, 0);
    assert.deepEqual(t.presented, [], '늦은 옛 도착은 띄우지 않는다');
    assert.ok(t.released.includes('late'), '늦은 옛 허락은 내려놓는다');
  }
});

await kase('연결 확인(생산 소스 읽기 — 화면을 띄우지 않는다): 운동 · 메커니즘 화면이 도착 · 옮기기 · 수행 동작을 관문에 맞게 잇는다', async () => {
  const { readFileSync } = await import('node:fs');
  const w = readFileSync('native/src/app/workout.tsx', 'utf8');
  const m = readFileSync('native/src/app/mechanics.tsx', 'utf8');
  const h = readFileSync('native/src/workout/guide/use-guide.tsx', 'utf8');
  const has = (src: string, re: RegExp, what: string) => assert.ok(re.test(src), what);
  has(w, /if \(!restored \|\| hasSetsFor\(ex\.id\)\) return;/, 'workout: 보던 운동을 되살린 뒤 · 세트가 있는 운동은 묻지 않는다');
  has(w, /\[ex\.id, restored, startGuide\.focusGen\]/, 'workout: 운동이 바뀔 때 · 되살린 뒤 · 돌아올 때 다시 도착');
  has(w, /startGuide\.arrive\(exerciseGuideItem\(ex\), \{ isStillValid: \(\) => guideAt\.current === here \}\)/, 'workout: 첫 도착 닫기는 운동 화면 그대로(트레이닝으로 나가지 않는다)');
  has(w, /!hasSetsFor\(target\.id\)[\s\S]{0,200}startGuide\.advance\(/, 'workout: 옮기기는 세트가 없는 운동만 묻는다');
  has(w, /const afterGuide = \(act: \(\) => void\) => !hasSetsFor\(ex\.id\) && startGuide\.defer\(/, 'workout: 수행 동작은 미루기만');
  has(w, /if \(!editing && afterGuide\(save\)\) return;/, 'workout: 세트 저장은 판정 뒤로만(가이드를 띄우지 않는다)');
  has(w, /beforeStart=\{\(begin\) => afterGuide\(begin\)\}/, 'workout: 버티기 시계도');
  has(m, /if \(done\[index\] \|\| setsDone > 0\)/, 'mechanics: 한 드릴 · 세트를 체크한 드릴은 묻지 않는다');
  has(m, /startGuide\.focusGen\]/, 'mechanics: 돌아올 때 다시 도착');
  has(m, /!startGuide\.defer\(guideItemOfView\(view\), act\)/, 'mechanics: 세트 체크 · 드릴 마치기는 미루기만');
  assert.equal((w + m).match(/startGuide\.guard\(/g), null, 'r1 의 첫 세트 관문이 남지 않았다');
  has(h, /if \(res\.ok && !res\.hidden\)/, 'use-guide: 재전송한 숨김이 졌으면 숨겼다고 하지 않는다');
});

console.log(`native-guide-start: ${passed}개 통과 (가짜 관리 · 기기 확인 아님)`);
