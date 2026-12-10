/**
 * 첫 운동 가이드 — 두 기기 · 한 계정 흐름 시험(FIRST-EXERCISE-GUIDE r2, AC1 · AC2).
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-guide-flow-selftest.mts
 *
 * 격리된 진짜 저장소(PGlite + store.ts 의 SQL) 하나를 진짜 서버 규칙(protocol.ts)이 쓰고, 그 위에 앱 쪽 관리(gate.ts)와 시작 관문(start-guard.ts)을
 * 두 벌(기기 A · B) 올린다. 운영 DB · 네트워크 · 화면은 쓰지 않는다. 기기 · 운영 확인이 아니다.
 *
 * 본다: 다른 기기의 숨김 · 다시 표시가 곧바로 이긴다(r1 의 두 결함) · 상세 길과 시작 길 · 띄우기 전 죽음 · 응답 유실 · 권리 만료 뒤 다시 ·
 * 동시에 묻기 · 숨김 사이의 늦은 확인 · 새 다시 표시 뒤의 늦은 내려놓기 · 계정 바뀜 · 로그아웃 · 시간 초과 · 저장소 없음 · 같은 요청 재전송 ·
 * 가이드 확인은 세트를 남기지 않음(0) · '운동 시작'은 옮기기를 한 번만.
 */
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { guideKeyString, type GuideItemKey } from '@/lib/workout/guide/contract';
import { createGuideServer, type GuideUser } from '@/lib/workout/guide/protocol';
import { createGuideStore, GUIDE_LEASE_MS, GUIDE_TABLE_DDL, type GuideSql, type GuideStore } from '@/lib/workout/guide/store';
import { createGuideGate, GUIDE_ACTIONS } from '~/workout/guide/gate';
import { createStartGuard, type PresentOptions } from '~/workout/guide/start-guard';

const pg = await PGlite.create();
await pg.exec(GUIDE_TABLE_DDL);
const sql: GuideSql = {
  async query<T>(text: string, params: unknown[]) {
    return (await pg.query<T>(text, params as never[])).rows;
  },
};
let clock = Date.parse('2026-12-09T03:00:00.000Z');
const store = createGuideStore(sql, { now: () => new Date(clock) });
let storeBroken = false;
const storeOf = (): GuideStore => {
  if (storeBroken) throw new Error('relation "UserItemGuide" does not exist');
  return store;
};
/** 실제 수행 기록(세트 · 드릴 기록) — 계정|열쇠 */
const performed = new Set<string>();
const server = createGuideServer({
  store: storeOf,
  performed: async (userId, keys) => new Map(keys.map((k) => [guideKeyString(k), performed.has(`${userId}|${guideKeyString(k)}`)])),
  accessible: async (keys) => new Map(keys.map((k) => [guideKeyString(k), { key: k, title: k.id, category: '하체', equipment: [], media: null }])),
  intensity: async () => ({ youth: false, painOrRehab: false, references: [] }),
  log: () => {},
});
const handlers: Record<string, (u: GuideUser, a: unknown) => Promise<unknown>> = {
  [GUIDE_ACTIONS.context]: (u, a) => server.context(u, a),
  [GUIDE_ACTIONS.claim]: (u, a) => server.claim(u, a),
  [GUIDE_ACTIONS.ack]: (u, a) => server.ack(u, a),
  [GUIDE_ACTIONS.release]: (u, a) => server.release(u, a),
  [GUIDE_ACTIONS.hide]: (u, a) => server.hide(u, a),
  [GUIDE_ACTIONS.rearm]: (u, a) => server.rearm(u, a),
};

let seq = 0;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** 한 기기 — 계정(쿠키) · 응답 유실/멈춤 주입 · 그 기기의 시작 관문 */
function device(name: string, account: string | null = 'u1') {
  const acc = { v: account };
  /** action → 남은 횟수: drop = 서버는 처리하고 응답만 잃음, hang = 서버까지 안 가고 멈춤, fail = 서버까지 안 가고 실패(연결 없음) */
  /** late = 서버는 처리하고 답이 한도(150ms)보다 늦게 온다 */
  const faults: Record<string, { drop?: number; hang?: number; fail?: number; late?: number }> = {};
  const calls: string[] = [];
  const rpc = async (action: string, ...args: unknown[]) => {
    calls.push(action);
    const f = faults[action];
    if (f?.fail) {
      f.fail--;
      throw new Error('network');
    }
    if (f?.hang) {
      f.hang--;
      return new Promise(() => {});
    }
    if (!acc.v) throw new Error('unauthorized');
    const res = await handlers[action]({ id: acc.v, birthDate: null }, args[0]);
    if (f?.late) {
      f.late--;
      await tick(300);
    }
    if (f?.drop) {
      f.drop--;
      throw new Error('response lost');
    }
    return res;
  };
  const gate = createGuideGate({ rpc, account: () => acc.v, newId: () => `${name}-claim-${String(++seq).padStart(6, '0')}`, timeoutMs: 150, actionTimeoutMs: 500 });
  /** 화면: 띄움 기록 · '운동 시작' · 닫기 */
  const shown: { key: string; claimId: string; options: PresentOptions }[] = [];
  let open = false;
  /** crash: 허락을 받고도 띄우기 전에 죽는다(확인도 내려놓기도 안 감) */
  let crash = false;
  let alive = true;
  const started = new Set<string>();
  const guard = createStartGuard({
    gate,
    scope: `${name}:workout`,
    account: () => acc.v,
    mounted: () => alive,
    isOpen: () => open,
    present: (it, claimId, options) => {
      if (crash) return;
      open = true;
      shown.push({ key: guideKeyString(it.key), claimId, options });
      /* Modal onShow — 실제로 떴다 */
      void gate.acknowledge(claimId);
    },
    started,
  });
  return {
    name,
    gate,
    guard,
    shown,
    calls,
    faults,
    started,
    login: (u: string | null) => {
      acc.v = u;
      gate.reset();
      started.clear();
    },
    crashNext: () => (crash = true),
    leave: () => {
      alive = false;
      guard.clearPending();
    },
    confirm: () => {
      open = false;
      shown[shown.length - 1].options.onStart();
    },
    close: () => {
      open = false;
      shown[shown.length - 1].options.onCancel?.();
    },
    /** 상세 화면을 연다 — 자동 표시면 띄우고(확인) true */
    detail: async (key: GuideItemKey, scope = `${name}:detail:${++seq}`) => {
      const r = await gate.requestAuto({ route: 'detail', key, scope, isStillValid: () => alive });
      if (!r.present) return r;
      if (crash) return r;
      shown.push({ key: guideKeyString(key), claimId: r.claimId, options: { onStart: () => {} } });
      await gate.acknowledge(r.claimId);
      return r;
    },
  };
}

const item = (key: GuideItemKey) => ({ key, title: key.id, category: '하체', equipment: [], media: null }) as never;
let n = 0;
const fresh = (): GuideItemKey => ({ kind: n % 2 ? 'drill' : 'exercise', id: `11111111-2222-4333-8444-${String(++n).padStart(12, '0')}` });
const row = async (user: string, key: GuideItemKey) =>
  (
    await pg.query<{ hiddenAt: string | null; rearmPending: boolean; detailSeenAt: string | null; leaseClaim: string | null }>(
      `SELECT "hiddenAt", "rearmPending", "detailSeenAt", "leaseClaim" FROM "UserItemGuide" WHERE "userId" = $1 AND "kind" = $2 AND "itemId" = $3`,
      [user, key.kind, key.id]
    )
  ).rows[0] ?? null;

let passed = 0;
const kase = async (name: string, fn: () => Promise<void>) => {
  await fn();
  passed++;
  console.log('✓', name);
};

/* ---------------------------------- r1 결함 둘 — 이제 서버 상태가 이긴다 ---------------------------------- */

await kase('결함 1: A 가 받아 둔 "처음" 뒤 B 가 숨기면, A 의 시작에 가이드가 뜨지 않고 세트는 한 번 남는다', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  await A.gate.prefetch([X]);
  assert.equal(A.gate.stateOf(X)?.hidden, false, 'A 는 처음으로 받아 두었다');
  assert.equal((await B.gate.hide(X)).ok, true);
  let sets = 0;
  A.guard.arrive(item(X));
  assert.equal(A.guard.defer(item(X), () => sets++), true, '판정을 기다리는 동안 세트 저장은 미뤄진다');
  await tick(20);
  assert.equal(A.shown.length, 0, '숨김이 이긴다');
  assert.equal(sets, 1, '숨겼으니 세트는 한 번');
  assert.equal((await A.detail(X)).present, false, '상세에서도 안 뜬다');
});

await kase('결함 2(상세): A 가 받아 둔 "수행함" 뒤 B 가 다시 표시를 켜면, A 의 다음 상세에 한 번 뜬다', async () => {
  const X = fresh();
  performed.add(`u1|${guideKeyString(X)}`);
  const A = device('A');
  const B = device('B');
  await A.gate.prefetch([X]);
  assert.equal(A.gate.stateOf(X)?.performed, true);
  assert.equal((await B.gate.rearm(X)).ok, true);
  const d = await A.detail(X);
  assert.equal(d.present, true, '다시 표시가 이긴다');
  assert.equal((await row('u1', X))?.rearmPending, false, '띄운 뒤 확인으로 한 번 썼다');
  assert.equal((await B.detail(X)).present, false, '두 번째는 없다(한 번만)');
});

await kase('결함 2(시작): A 가 받아 둔 "수행함" 뒤 B 가 다시 표시를 켜면, A 의 다음 시작에 한 번 뜬다 · 확인은 세트를 남기지 않는다', async () => {
  const X = fresh();
  performed.add(`u1|${guideKeyString(X)}`);
  const A = device('A');
  const B = device('B');
  await A.gate.prefetch([X]);
  await B.gate.rearm(X);
  let sets = 0;
  A.guard.arrive(item(X));
  A.guard.defer(item(X), () => sets++);
  A.guard.defer(item(X), () => sets++);
  await tick(20);
  assert.equal(A.shown.length, 1, '시작 앞에 뜬다');
  A.confirm();
  await tick(10);
  assert.equal(sets, 0, '가이드 확인 · 연타는 세트를 남기지 않는다');
  assert.equal((await row('u1', X))?.rearmPending, false, '다시 표시는 띄운 뒤 썼다');
  assert.equal(A.guard.defer(item(X), () => sets++), false, '판정 뒤 세트 저장은 바로(부르는 쪽이 한다)');
  const B2 = device('B');
  B2.guard.arrive(item(X));
  await tick(20);
  assert.equal(B2.shown.length, 0, '다른 기기의 다음 시작에는 없다(수행함)');
});

/* ---------------------------------- 숨김 · 다시 표시 · 처음 ---------------------------------- */

await kase('숨김은 저장된 뒤 상세 · 시작 모두를 끈다 · 같은 요청 번호 재전송은 한 번', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  const first = await B.gate.hide(X);
  assert.equal(first.ok, true);
  const again = await B.gate.hide(X, { requestId: (first as { requestId: string }).requestId });
  assert.equal(again.ok, true, '재전송');
  assert.equal((await A.detail(X)).present, false);
  A.guard.arrive(item(X));
  await tick(20);
  assert.equal(A.shown.length, 0);
});

await kase('숨김 답을 잃고 재전송하는 사이 다른 기기가 다시 표시하면, 재전송은 숨겨지지 않았다고 답한다(화면은 숨겼다고 하지 않는다)', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  A.faults[GUIDE_ACTIONS.hide] = { drop: 1 };
  const first = await A.gate.hide(X);
  assert.equal(first.ok, false, '답을 잃음(서버에는 저장됨)');
  await B.gate.rearm(X);
  const retry = await A.gate.hide(X, { requestId: first.requestId });
  assert.equal(retry.ok, true);
  assert.equal(retry.ok && retry.hidden, false, '새 다시 표시가 이긴다 — use-guide 의 onHide 는 hidden 이 아니면 숨겼다고 하지 않는다');
  assert.equal((await A.detail(X)).present, true, '다음 상세에 다시 표시');
});

await kase('다시 표시는 수행한 항목에도 다음 한 번 · 같은 요청 번호 재전송은 다시 켜지 않는다', async () => {
  const X = fresh();
  performed.add(`u1|${guideKeyString(X)}`);
  const A = device('A');
  const B = device('B');
  const r = await B.gate.rearm(X);
  assert.equal(r.ok, true);
  assert.equal((await A.detail(X)).present, true);
  const replay = await B.gate.rearm(X, { requestId: (r as { requestId: string }).requestId });
  assert.equal(replay.ok, true, '재전송도 성공으로 답한다');
  assert.equal((await A.detail(X)).present, false, '같은 요청은 두 번 켜지 않는다');
});

await kase('처음 항목: 시작 길은 띄울 권리 없이 한 번 — 다른 기기의 처음 상세는 그대로 한 번(본 상세는 상세 길만)', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  A.guard.arrive(item(X));
  await tick(20);
  assert.equal(A.shown.length, 1, 'A 시작 앞');
  assert.equal((await B.detail(X)).present, true, 'B 의 처음 상세');
  assert.equal((await A.detail(X)).present, false, '본 상세 뒤 다시 없음');
});

/* ---------------------------------- 띄울 권리(lease) 경계 ---------------------------------- */

await kase('동시에 묻기: 두 기기가 같은 처음 상세를 같이 열면 하나만 뜨고 다른 쪽은 busy', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  const [a, b] = await Promise.all([A.gate.requestAuto({ route: 'detail', key: X, scope: 'A:d', isStillValid: () => true }), B.gate.requestAuto({ route: 'detail', key: X, scope: 'B:d', isStillValid: () => true })]);
  assert.equal([a.present, b.present].filter(Boolean).length, 1, '하나만');
  const loser = a.present ? b : a;
  assert.equal((loser as { reason: string }).reason, 'busy');
});

await kase('다시 표시 한 번을 두 기기가 같이 쓰려 하면 하나만(한 번만 소비)', async () => {
  const X = fresh();
  performed.add(`u1|${guideKeyString(X)}`);
  const A = device('A');
  const B = device('B');
  const C = device('C');
  await C.gate.rearm(X);
  A.guard.arrive(item(X));
  B.guard.arrive(item(X));
  await tick(30);
  assert.equal(A.shown.length + B.shown.length, 1, '한 기기만 띄운다');
  assert.equal((await row('u1', X))?.rearmPending, false);
});

await kase('띄우기 전에 죽음: 권리는 만료까지 다른 기기를 막고(busy), 만료 뒤 다음 상세가 받는다', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  A.crashNext();
  const a = await A.detail(X);
  assert.equal(a.present, true, 'A 는 허락을 받았지만 띄우지 못하고 죽었다');
  assert.ok((await row('u1', X))?.leaseClaim, '권리만 있고');
  assert.equal((await row('u1', X))?.detailSeenAt, null, '본 상세는 아직 아니다(r1 은 여기서 이미 소비했다)');
  assert.equal((await B.detail(X)).present, false, '권리가 살아 있는 동안 B 는 busy');
  clock += GUIDE_LEASE_MS + 1_000;
  assert.equal((await B.detail(X)).present, true, '만료 뒤 B 가 받는다');
  assert.ok((await row('u1', X))?.detailSeenAt, 'B 의 확인으로 본 상세');
});

await kase('claim 응답 유실: 서버는 권리를 줬지만 답을 잃으면 띄우지 않고 내려놓는다 — 다른 기기가 곧바로 받는다', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  A.faults[GUIDE_ACTIONS.claim] = { drop: 1 };
  const a = await A.gate.requestAuto({ route: 'detail', key: X, scope: 'A:d', isStillValid: () => true });
  assert.equal(a.present, false, '답을 못 받았다 — 띄우지 않는다');
  await tick(20);
  assert.equal((await row('u1', X))?.leaseClaim, null, '내려놓기가 닿았다');
  assert.equal((await B.detail(X)).present, true);
});

await kase('claim 응답 유실 + 내려놓기도 실패: 권리 만료 뒤 다시 받는다', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  A.faults[GUIDE_ACTIONS.claim] = { drop: 1 };
  A.faults[GUIDE_ACTIONS.release] = { fail: 1 };
  await A.gate.requestAuto({ route: 'detail', key: X, scope: 'A:d', isStillValid: () => true });
  await tick(20);
  assert.equal((await B.detail(X)).present, false, '권리가 남아 busy');
  clock += GUIDE_LEASE_MS + 1_000;
  assert.equal((await B.detail(X)).present, true, '만료 뒤');
});

await kase('ack 응답 유실: 같은 확인을 다시 보내도 한 번(같은 답) — 본 상세로 적히고 다음은 seen', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  A.faults[GUIDE_ACTIONS.ack] = { drop: 1 };
  const r = await A.gate.requestAuto({ route: 'detail', key: X, scope: 'A:d', isStillValid: () => true });
  assert.equal(r.present, true);
  const acked = await A.gate.acknowledge((r as { claimId: string }).claimId);
  assert.equal(acked, true, '다시 보낸 같은 확인도 acked=true(멱등) — 기록은 한 번');
  assert.ok((await row('u1', X))?.detailSeenAt, '첫 확인(응답만 잃음)으로 적혔다');
  assert.equal(((await B.detail(X)) as { reason: string }).reason, 'seen');
});

await kase('ack 가 끝내 닿지 않으면(연결 없음) 권리 만료 뒤 한 번 더 보인다(한 번뿐인 기회를 잃지 않는 쪽)', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  A.faults[GUIDE_ACTIONS.ack] = { fail: 2 };
  const r = await A.gate.requestAuto({ route: 'detail', key: X, scope: 'A:d', isStillValid: () => true });
  assert.equal(await A.gate.acknowledge((r as { claimId: string }).claimId), false);
  assert.equal((await row('u1', X))?.detailSeenAt, null);
  clock += GUIDE_LEASE_MS + 1_000;
  assert.equal((await B.detail(X)).present, true);
});

await kase('숨김 사이의 늦은 확인: 띄우는 중에 다른 기기가 숨기면 늦은 확인은 아무것도 하지 않는다 — 숨김 유지', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  const r = await A.gate.requestAuto({ route: 'detail', key: X, scope: 'A:d', isStillValid: () => true });
  assert.equal(r.present, true);
  await B.gate.hide(X);
  assert.equal(await A.gate.acknowledge((r as { claimId: string }).claimId), false, '늦은 확인 무시');
  const st = await row('u1', X);
  assert.ok(st?.hiddenAt, '숨김 그대로');
  assert.equal(st?.detailSeenAt, null);
  assert.equal(((await B.detail(X)) as { reason: string }).reason, 'hidden');
});

await kase('새 다시 표시 뒤의 늦은 확인 · 늦은 내려놓기는 그 다시 표시를 쓰지도 끄지도 않는다', async () => {
  const X = fresh();
  performed.add(`u1|${guideKeyString(X)}`);
  const A = device('A');
  const B = device('B');
  await B.gate.rearm(X);
  const old = await A.gate.requestAuto({ route: 'detail', key: X, scope: 'A:d', isStillValid: () => true });
  assert.equal(old.present, true, '첫 다시 표시를 A 가 받음(아직 확인 전)');
  await B.gate.hide(X);
  await B.gate.rearm(X);
  assert.equal(await A.gate.acknowledge((old as { claimId: string }).claimId), false, '옛 권리의 확인 무시');
  assert.equal((await row('u1', X))?.rearmPending, true, '새 다시 표시 그대로');
  /* 확인하지 않은 다른 옛 권리로 늦은 내려놓기 — 서버까지 간다 */
  await B.gate.hide(X);
  await B.gate.rearm(X);
  const old2 = await A.gate.requestAuto({ route: 'detail', key: X, scope: 'A:d2', isStillValid: () => true });
  assert.equal(old2.present, true, '새 다시 표시의 권리를 A 가 받음(띄우지 않음)');
  await B.gate.hide(X);
  await B.gate.rearm(X);
  const releases = A.calls.filter((c) => c === GUIDE_ACTIONS.release).length;
  A.gate.releaseClaim((old2 as { claimId: string }).claimId);
  await tick(10);
  assert.equal(A.calls.filter((c) => c === GUIDE_ACTIONS.release).length, releases + 1, '내려놓기가 서버에 갔다');
  assert.equal((await row('u1', X))?.rearmPending, true, '늦은 내려놓기도 새 다시 표시를 끄지 않는다');
  const C = device('C');
  C.guard.arrive(item(X));
  await tick(20);
  assert.equal(C.shown.length, 1, '새 다시 표시는 다음 시작에 한 번');
});

/* ---------------------------------- 계정 · 연결 ---------------------------------- */

await kase('계정 바뀜: 판정을 기다리던 중 계정이 바뀌면 띄우지 않고 미뤄 둔 세트도 하지 않는다 · 계정마다 상태가 따로', async () => {
  const X = fresh();
  const A = device('A');
  A.faults[GUIDE_ACTIONS.claim] = {};
  let sets = 0;
  A.guard.arrive(item(X));
  A.guard.defer(item(X), () => sets++);
  A.login('u2');
  await tick(30);
  assert.equal(A.shown.length, 0);
  assert.equal(sets, 0, '바뀐 계정에 지난 계정의 세트를 남기지 않는다');
  const B = device('B', 'u1');
  await B.gate.hide(X);
  assert.equal((await A.detail(X)).present, true, 'u2 는 u1 의 숨김과 무관 — 처음');
  const wrong = await server.ack({ id: 'u1', birthDate: null }, { key: X, claimId: A.shown[A.shown.length - 1].claimId });
  assert.deepEqual(wrong, { ok: true, acked: false }, '다른 계정의 확인은 무시');
});

await kase('로그아웃: 묻지 않고 띄우지 않는다 · 세트 저장은 막지 않는다', async () => {
  const X = fresh();
  const A = device('A', null);
  let sets = 0;
  A.guard.arrive(item(X));
  assert.equal(A.guard.defer(item(X), () => sets++), true, '판정(모름)을 기다리는 동안 미룬다');
  await tick(20);
  assert.equal(A.calls.length, 0);
  assert.equal(A.shown.length, 0);
  assert.equal(sets, 1, '세트는 정확히 한 번');
});

await kase('시간 초과: 답이 없으면 한도 안에 끝나고 미뤄 둔 세트는 한 번 · 늦게 온 허락은 띄우지 않고 서버에 내려놓는다', async () => {
  const X = fresh();
  const A = device('A');
  A.faults[GUIDE_ACTIONS.claim] = { hang: 1 };
  let sets = 0;
  const t0 = Date.now();
  A.guard.arrive(item(X));
  A.guard.defer(item(X), () => sets++);
  await tick(250);
  assert.ok(Date.now() - t0 < 1_000, '한도 안');
  assert.equal(A.shown.length, 0);
  assert.equal(sets, 1);
  /* 서버는 허락(권리)했는데 답이 한도보다 늦게 왔다 — 띄우지 않고 권리를 내려놓아 다른 기기가 곧바로 받는다 */
  const Y = fresh();
  const B = device('B');
  A.faults[GUIDE_ACTIONS.claim] = { late: 1 };
  const r = await A.gate.requestAuto({ route: 'detail', key: Y, scope: 'A:late', isStillValid: () => true });
  assert.deepEqual(r, { present: false, reason: 'unknown' }, '한도 안에 끝남');
  await tick(400);
  assert.ok(A.calls.includes(GUIDE_ACTIONS.release), '늦게 온 허락을 내려놓았다');
  assert.equal(A.shown.length, 0);
  assert.equal((await B.detail(Y)).present, true, '권리 시간을 기다리지 않고 다른 기기가 받는다');
});

await kase('다른 기기가 상세 권리를 쥔 채 죽어도 처음 운동의 시작 가이드는 막히지 않는다', async () => {
  const X = fresh();
  const A = device('A');
  const B = device('B');
  B.crashNext();
  assert.equal((await B.detail(X)).present, true, 'B 는 권리를 받고 띄우기 전에 죽음');
  let sets = 0;
  A.guard.arrive(item(X));
  A.guard.defer(item(X), () => sets++);
  await tick(20);
  assert.equal(A.shown.length, 1, '수행 전 항목의 시작은 busy 가 아니라 처음');
  assert.equal(sets, 0, '가이드가 떴으니 세트는 남기지 않는다');
});

await kase('연결 없음 · 저장소 없음: 띄우지 않고 세트 저장 · 옮기기는 한 번', async () => {
  const X = fresh();
  const Y = fresh();
  const A = device('A');
  A.faults[GUIDE_ACTIONS.claim] = { fail: 1 };
  let sets = 0;
  A.guard.arrive(item(X));
  A.guard.defer(item(X), () => sets++);
  await tick(20);
  assert.equal(sets, 1, '연결 없음');
  storeBroken = true;
  let moves = 0;
  assert.equal(A.guard.advance(item(Y), () => moves++), true);
  await tick(20);
  storeBroken = false;
  assert.equal(moves, 1, '저장소 없음 — 옮긴다');
  assert.equal(A.shown.length, 0);
});

/* ---------------------------------- 시작 앞 · 옮기기 ---------------------------------- */

await kase('옮기기 연타: 한 번 묻고 한 번 띄우고, 운동 시작(연타 포함)에 한 번만 옮긴다', async () => {
  const Y = fresh();
  const A = device('A');
  let moves = 0;
  for (let i = 0; i < 3; i++) assert.equal(A.guard.advance(item(Y), () => moves++), true);
  await tick(20);
  assert.equal(A.calls.filter((c) => c === GUIDE_ACTIONS.claim).length, 1, '서버에 한 번');
  assert.equal(A.shown.length, 1);
  A.confirm();
  A.confirm();
  assert.equal(moves, 1, '한 번만 옮긴다');
  assert.equal(A.guard.advance(item(Y), () => moves++), false, '시작한 항목은 다시 묻지 않는다');
});

await kase('옮기기 닫기: 옮기지 않고 보던 운동 그대로 · 화면을 떠난 뒤 온 판정은 아무것도 하지 않는다', async () => {
  const Y = fresh();
  const Z = fresh();
  const A = device('A');
  let moves = 0;
  A.guard.advance(item(Y), () => moves++);
  await tick(20);
  A.close();
  assert.equal(moves, 0);
  A.faults[GUIDE_ACTIONS.claim] = {};
  A.guard.advance(item(Z), () => moves++);
  A.leave();
  await tick(20);
  assert.equal(moves, 0, '떠난 화면');
  assert.equal(A.shown.length, 1);
});

await kase('이 방문에서 시작했거나 세트를 남긴 항목(started — markPerformed · 운동 시작)은 다시 묻지 않는다', async () => {
  const X = fresh();
  const A = device('A');
  A.started.add(guideKeyString(X));
  const before = A.calls.length;
  A.guard.arrive(item(X));
  await tick(10);
  assert.equal(A.calls.length, before);
});

await pg.close();
console.log(`native-guide-flow: ${passed}개 통과 (격리 PGlite · 두 기기 흉내 — 실제 기기 · 운영 DB 확인 아님)`);
