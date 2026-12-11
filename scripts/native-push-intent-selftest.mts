/**
 * 알림 누름 붙잡기(2026-12-11 COACH-AUDIT-FIX 6) — 앱을 켜는 중(출시 정책을 아직 모름)에 누른 알림은 막지 않고 붙잡았다가, 정해지면 한 번 연다.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-push-intent-selftest.mts
 */
import { createTapGate, pushPlan } from '../native/src/shell/push-intent.ts';

let failed = 0;
let passed = 0;
const check = (ok: boolean, label: string) => {
  if (ok) passed++;
  else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
};

{
  const g = createTapGate();
  check(g.tap('n1', '/coach?review=2026-12-07', false, 'u1') === 'held', '켜는 중 누름은 붙잡는다');
  check(g.resolve('u1') === '/coach?review=2026-12-07', '정해지면 그 주소를 한 번 준다');
  check(g.resolve('u1') === null, '두 번 주지 않는다');
}
{
  const g = createTapGate();
  check(g.tap('n2', '/training', true) === 'open', '정해진 뒤 누름은 바로 연다');
  check(g.tap('n2', '/training', true) === 'dup', '같은 알림(처음 켠 응답 + 듣개)은 한 번만');
  check(g.tap('n3', '/training', true) === 'open', '다른 알림은 연다');
}
{
  const g = createTapGate();
  g.tap('n4', '/coach', false);
  check(g.tap('n4', '/coach', false) === 'dup', '켜는 중 같은 알림 두 번도 하나');
  g.drop();
  check(g.resolve('u1') === null, '로그아웃 · 계정 바꾸기면 버린다');
}
{
  const g = createTapGate();
  g.tap('n5', '/coach', false, 'u1');
  check(g.resolve('u2') === null, '누른 계정과 정해진 계정이 다르면 버린다');
  g.tap('n6', '/coach', false, null);
  check(g.resolve('u2') === null, '누른 때 믿을 앞 계정이 없으면 새로 로그인한 계정에 넘기지 않는다');
  g.tap('n6b', '/coach', false, 'u2');
  check(g.resolve('u2') === '/coach', '앞 계정(이 폰에 남은 계정)과 같은 계정으로 정해지면 연다 — 보통 켜기');
}
{
  const g = createTapGate();
  g.tap('n7', '/a', false, 'u1');
  g.tap('n8', '/b', false, 'u1');
  check(g.resolve('u1') === '/b', '켜는 중 여러 번 눌렀으면 마지막 것만');
}
/* 푸시 등록 판정(감사 25) — 같은 계정이라도 다시 볼 때마다 허락 · 토큰을 본다 */
{
  const P = pushPlan as (a: { user: string; granted: boolean; token: string | null; last: { user: string; token: string } | null }) => { kind: string; token?: string; unregisterOld?: string };
  const j = (x: unknown) => JSON.stringify(x);
  check(j(P({ user: 'u', granted: true, token: 't1', last: null })) === j({ kind: 'register', token: 't1' }), '허락 · 처음 → 등록');
  check(P({ user: 'u', granted: true, token: 't1', last: { user: 'u', token: 't1' } }).kind === 'keep', '허락 · 같은 계정 · 같은 토큰 → 그대로(서버 안 부름)');
  check(j(P({ user: 'u', granted: false, token: null, last: { user: 'u', token: 't1' } })) === j({ kind: 'unregister', token: 't1' }), '허락을 거둠 → 서버 토큰을 지운다');
  check(P({ user: 'u', granted: false, token: null, last: null }).kind === 'keep', '거절 · 등록한 적 없음 · 기기 토큰도 모름 → 할 일 없음');
  check(j(P({ user: 'u', granted: false, token: 't0', last: null })) === j({ kind: 'unregister', token: 't0' }), '거절 · 기록 전(옛 앱)에 등록된 기기 토큰 → 지운다');
  check(j(P({ user: 'u', granted: true, token: 't2', last: { user: 'u', token: 't1' } })) === j({ kind: 'register', token: 't2', unregisterOld: 't1' }), '토큰이 바뀜 → 새 것 등록 · 옛 것 지움');
  check(j(P({ user: 'v', granted: true, token: 't1', last: { user: 'u', token: 't1' } })) === j({ kind: 'register', token: 't1' }), '다른 계정 · 같은 토큰 → 새 계정으로 등록(서버가 옮긴다)');
  check(P({ user: 'u', granted: true, token: null, last: { user: 'u', token: 't1' } }).kind === 'keep', '토큰을 못 받음(꺼진 망 등) → 그대로 · 다음에');
}
/* 등록 · 지우기 차례(감사 25) — 앞 작업이 끝난 뒤에 다음이 돈다 · 그새 새 작업이 오면 앞 작업은 보내기 전에 그만둔다 */
{
  const { createPushQueue } = (await import('../native/src/shell/push-intent.ts')) as unknown as { createPushQueue?: () => { run: (op: (stale: () => boolean) => Promise<void>) => Promise<void> } };
  check(typeof createPushQueue === 'function', '등록 차례 큐가 있다');
  if (createPushQueue) {
    const q = createPushQueue();
    const log: string[] = [];
    let release!: () => void;
    const held = new Promise<void>((ok) => (release = ok));
    const first = q.run(async (stale) => {
      await held;
      if (stale()) return void log.push('first-cancelled');
      log.push('first-registered');
    });
    const second = q.run(async (stale) => {
      log.push(stale() ? 'second-stale' : 'second-ran');
    });
    release();
    await Promise.all([first, second]);
    check(log.join(',') === 'first-cancelled,second-ran', `앞 작업은 새 작업이 오면 보내기 전에 그만두고, 새 작업은 그 뒤에 돈다 — ${log}`);
  }
}
console.log(failed ? `native push intent: ${failed} failed, ${passed} passed` : `native push intent: ${passed} checks passed`);
process.exitCode = failed ? 1 : 0;
