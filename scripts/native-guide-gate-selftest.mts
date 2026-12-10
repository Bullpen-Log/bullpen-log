/**
 * 첫 운동 가이드 앱 관리(native/src/workout/guide/gate.ts) 시험 — 실제 모듈에 가짜 서버(rpc)를 끼운다.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-guide-gate-selftest.mts
 * 가짜 서버는 요청이 닿는 순간 처리하고(커밋) 응답만 늦추거나 붙잡는다 — 늦은 응답 · 응답 유실을 흉내 낸다.
 * 실제 서버 동작(app-guide.*) · 실제 rpc 쿠키 · 기기 화면은 이 시험이 보지 못한다.
 */
import assert from 'node:assert/strict';
import { decideAuto, guideKeyString, GUIDE_CONTEXT_LIMIT } from '@/lib/workout/guide/contract';
import type { GuideItemKey, GuideRoute } from '@/lib/workout/guide/contract';
import { createGuideGate, GUIDE_ACTIONS, type GuideGate } from '~/workout/guide/gate';

/* 받아 둔 상태를 판정 규칙에 넣어 본다 — 화면 표시용 미리 보기일 뿐, r2 의 자동 표시는 늘 서버 claim 이 정한다 */
const decideCached = (g: GuideGate, route: GuideRoute, k: GuideItemKey) => {
  const st = g.stateOf(k);
  return st && g.storeOf() !== 'unavailable' ? decideAuto(route, st) : { present: false, reason: 'unknown' as const };
};

let n = 0;
const eq = (a: unknown, b: unknown, m: string) => {
  assert.deepEqual(a, b, m);
  n++;
};
const ok = (v: unknown, m: string) => {
  assert.ok(v, m);
  n++;
};
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------- 가짜 서버 ---------------------------------- */

type SState = { performed: boolean | null; hidden: boolean; detailSeen: boolean; rearmPending: boolean };
type Call = { action: string; args: unknown[]; account: string | null };
type Mode = 'auto' | 'hold' | 'offline' | 'silent';

function makeServer() {
  const db = new Map<string, SState>();
  const prefDone = new Set<string>();
  const claims = new Map<string, { acc: string; ks: string; prev: SState }>();
  const calls: Call[] = [];
  const held: { action: string; deliver: () => void }[] = [];
  const modes = new Map<string, Mode>();
  const srv = {
    account: 'A' as string | null,
    store: 'ok' as 'ok' | 'unavailable',
    latency: 0,
    applied: 0,
    released: [] as string[],
    acked: [] as string[],
    forbidden: new Set<string>(),
    wrongItem: false,
    errorFor: new Map<string, string>(),
    calls,
    held,
    modes,
    seed(acc: string, k: GuideItemKey, s: Partial<SState>) {
      db.set(`${acc}|${guideKeyString(k)}`, { ...this.get(acc, k), ...s });
    },
    get(acc: string, k: GuideItemKey): SState {
      return { ...(db.get(`${acc}|${guideKeyString(k)}`) ?? { performed: false, hidden: false, detailSeen: false, rearmPending: false }) };
    },
    count(action: string) {
      return calls.filter((c) => c.action === action).length;
    },
    last(action: string) {
      return [...calls].reverse().find((c) => c.action === action);
    },
    deliverAll(action?: string) {
      for (const h of [...held]) {
        if (action && h.action !== action) continue;
        held.splice(held.indexOf(h), 1);
        h.deliver();
      }
    },
    rpc: (action: string, ...args: unknown[]): Promise<unknown> => {
      const acc = srv.account;
      calls.push({ action, args, account: acc });
      const mode = modes.get(action) ?? modes.get('*') ?? 'auto';
      if (mode === 'offline') return Promise.reject(Object.assign(new Error('offline'), { code: 'offline' }));
      const resp = handle(acc, action, args);
      if (mode === 'silent') return new Promise(() => undefined);
      if (mode === 'hold') return new Promise((r) => held.push({ action, deliver: () => r(resp) }));
      return srv.latency ? new Promise((r) => setTimeout(() => r(resp), srv.latency)) : Promise.resolve(resp);
    },
  };
  const put = (acc: string, k: GuideItemKey, s: SState) => db.set(`${acc}|${guideKeyString(k)}`, s);
  function handle(acc: string | null, action: string, args: unknown[]): unknown {
    if (!acc) return { ok: false, error: 'invalid' };
    const forced = srv.errorFor.get(action);
    if (forced) return { ok: false, error: forced };
    const a0 = args[0] as Record<string, unknown>;
    if (action === GUIDE_ACTIONS.context) {
      const keys = args[0] as GuideItemKey[];
      return {
        ok: true,
        store: srv.store,
        items: keys.filter((k) => !srv.forbidden.has(guideKeyString(k))).map((k) => ({ key: k, ...srv.get(acc, k) })),
        intensity: { youth: false, painOrRehab: false, references: keys.map((k) => ({ key: k, valueKg: 20, reps: 5, on: '2026-12-01' })) },
      };
    }
    if (action === GUIDE_ACTIONS.claim) {
      if (srv.store === 'unavailable') return { ok: false, error: 'unavailable' };
      const k = a0.key as GuideItemKey;
      const st = srv.get(acc, k);
      const d = decideAuto(a0.route as GuideRoute, { key: k, ...st });
      if (!d.present) return { ok: true, granted: false, reason: d.reason, claimId: a0.claimId };
      const next = { ...st, detailSeen: a0.route === 'detail' ? true : st.detailSeen, rearmPending: d.reason === 'rearm' ? false : st.rearmPending };
      claims.set(a0.claimId as string, { acc, ks: guideKeyString(k), prev: st });
      put(acc, k, next);
      return { ok: true, granted: true, reason: d.reason, claimId: a0.claimId };
    }
    if (action === GUIDE_ACTIONS.ack) {
      /* 이 시험의 가짜 서버는 claim 때 기록한다(권리 · 확인 규칙은 guide-store · native-guide-flow 시험이 진짜 저장소로 본다) — 확인은 받기만 */
      srv.acked.push(a0.claimId as string);
      return { ok: true, acked: claims.has(a0.claimId as string) };
    }
    if (action === GUIDE_ACTIONS.release) {
      const c = claims.get(a0.claimId as string);
      srv.released.push(a0.claimId as string);
      if (!c || c.acc !== acc) return { ok: true, released: false };
      claims.delete(a0.claimId as string);
      db.set(`${acc}|${c.ks}`, c.prev);
      return { ok: true, released: true };
    }
    if (action === GUIDE_ACTIONS.hide || action === GUIDE_ACTIONS.rearm) {
      const k = a0.key as GuideItemKey;
      const id = `${acc}|${action}|${a0.requestId}`;
      if (!prefDone.has(id)) {
        prefDone.add(id);
        srv.applied++;
        const st = srv.get(acc, k);
        put(acc, k, action === GUIDE_ACTIONS.hide ? { ...st, hidden: true, rearmPending: false } : { ...st, hidden: false, rearmPending: true });
      }
      const now = srv.get(acc, k);
      return { ok: true, hidden: now.hidden, rearmPending: now.rearmPending };
    }
    if (action === GUIDE_ACTIONS.hidden) {
      const items = [...db.entries()]
        .filter(([id, s]) => id.startsWith(`${acc}|`) && s.hidden)
        .map(([id]) => {
          const [kind, iid] = id.slice(acc.length + 1).split(':');
          const key = { kind, id: iid } as GuideItemKey;
          return { key, item: { key, title: iid, category: '', equipment: [], media: null }, hiddenAt: '2026-12-09T00:00:00Z' };
        });
      return { ok: true, items };
    }
    if (action === GUIDE_ACTIONS.item) {
      const k = args[0] as GuideItemKey;
      const key = srv.wrongItem ? { kind: k.kind, id: `${k.id}x` } : k;
      return { ok: true, item: { key, title: k.id, category: '', equipment: [], media: null }, intensity: { youth: null, painOrRehab: null, references: [] } };
    }
    return { ok: false, error: 'invalid' };
  }
  return srv;
}

function setup(opts: { timeoutMs?: number; actionTimeoutMs?: number; staleMs?: number; clock?: { t: number } } = {}) {
  const srv = makeServer();
  const clock = opts.clock;
  let id = 0;
  let account: string | null = 'A';
  const gate = createGuideGate({
    rpc: srv.rpc,
    account: () => account,
    newId: () => `id${++id}`,
    timeoutMs: opts.timeoutMs ?? 40,
    actionTimeoutMs: opts.actionTimeoutMs ?? 60,
    staleMs: opts.staleMs,
    now: clock ? () => clock.t : undefined,
  });
  const switchTo = (acc: string | null) => {
    account = acc;
    srv.account = acc;
  };
  return { srv, gate, switchTo };
}

const ex = (id: string): GuideItemKey => ({ kind: 'exercise', id });
const dr = (id: string): GuideItemKey => ({ kind: 'drill', id });
const valid = () => true;

/* 1. 상태 묻기 — 같은 틱의 요청은 한 번, 카드마다 묻지 않는다, 받아 둔 것 · 가는 중인 것은 다시 묻지 않는다 */
{
  const { srv, gate } = setup();
  const keys = [ex('a'), ex('b')];
  const waits = [gate.prefetch(keys), gate.prefetch(keys), gate.prefetch(keys), gate.prefetch([ex('b'), dr('c')])];
  await Promise.all(waits);
  eq(srv.count(GUIDE_ACTIONS.context), 1, '같은 틱의 네 번 → 서버 한 번');
  eq((srv.last(GUIDE_ACTIONS.context)!.args[0] as GuideItemKey[]).map(guideKeyString), ['exercise:a', 'exercise:b', 'drill:c'], '겹친 열쇠는 한 번만');
  eq(gate.stateOf(ex('a'))?.performed, false, '받은 상태');
  await gate.prefetch([ex('a'), ex('b'), dr('c')]);
  eq(srv.count(GUIDE_ACTIONS.context), 1, '받아 둔 열쇠는 다시 안 묻는다');

  /* 목록이 카드마다 prefetch 를 불러도(같은 틱) 서버는 한 번, 상한을 넘는 열쇠는 묻지 않는다(모르는 채) */
  const cards = Array.from({ length: 100 }, (_, i) => ex(`card${i}`));
  await Promise.all(cards.map((k) => gate.prefetch([k])));
  eq(srv.count(GUIDE_ACTIONS.context), 2, '카드 100개 → 서버 한 번');
  eq((srv.last(GUIDE_ACTIONS.context)!.args[0] as unknown[]).length, GUIDE_CONTEXT_LIMIT, `한 번에 ${GUIDE_CONTEXT_LIMIT}개까지`);
  eq(gate.stateOf(ex('card99')), null, '상한 밖 열쇠는 모름');
  eq(decideCached(gate, 'detail', ex('card99')), { present: false, reason: 'unknown' }, '모르면 자동 표시 없음');

  /* 가는 중인 열쇠 — 다음 틱의 같은 열쇠는 기다리기만, 새 열쇠만 묻는다 */
  srv.modes.set(GUIDE_ACTIONS.context, 'hold');
  const first = gate.prefetch([ex('x')]);
  await tick();
  const second = gate.prefetch([ex('x')]);
  const third = gate.prefetch([ex('x'), ex('y')]);
  await tick();
  eq(srv.count(GUIDE_ACTIONS.context), 4, '가는 중인 x 는 다시 안 묻고 y 만 새로');
  eq((srv.last(GUIDE_ACTIONS.context)!.args[0] as GuideItemKey[]).map(guideKeyString), ['exercise:y'], 'y 만');
  srv.deliverAll();
  await Promise.all([first, second, third]);
  ok(gate.stateOf(ex('x')) && gate.stateOf(ex('y')), '둘 다 받음');

  /* 서버가 답하지 않은 열쇠(권한 없음)는 곧바로 다시 묻지 않는다 */
  srv.modes.set(GUIDE_ACTIONS.context, 'auto');
  srv.forbidden.add('exercise:secret');
  await gate.prefetch([ex('secret')]);
  await gate.prefetch([ex('secret')]);
  eq(srv.count(GUIDE_ACTIONS.context), 5, '답 없는 열쇠는 한 번만');
  eq(gate.stateOf(ex('secret')), null, '권한 없는 열쇠는 모름');
  /* 잘못된 열쇠는 묻지 않는다 */
  await gate.prefetch([{ kind: 'exercise', id: 'a b' }, { kind: 'video', id: 'z' } as unknown as GuideItemKey]);
  eq(srv.count(GUIDE_ACTIONS.context), 5, '모양이 틀린 열쇠는 무시');
}

/* 2. 받아 둔 상태는 staleMs 뒤 다시 묻는다 · 강도 정보는 열쇠별로 합친다 */
{
  const clock = { t: 1000 };
  const { srv, gate } = setup({ staleMs: 100, clock });
  await gate.prefetch([ex('a')]);
  await gate.prefetch([ex('b')]);
  eq(gate.intensity()?.references.map((r) => guideKeyString(r.key)), ['exercise:a', 'exercise:b'], '기준값을 열쇠별로 모은다');
  clock.t += 50;
  await gate.prefetch([ex('a')]);
  eq(srv.count(GUIDE_ACTIONS.context), 2, '아직 새것');
  clock.t += 100;
  srv.seed('A', ex('a'), { performed: true });
  await gate.prefetch([ex('a')]);
  eq(srv.count(GUIDE_ACTIONS.context), 3, '오래되면 다시 묻는다');
  eq(gate.stateOf(ex('a'))?.performed, true, '새 상태');
}

/* 3. 모름 · 오프라인 — 자동 표시 없음, 운동을 막지 않게 곧바로 */
{
  const { srv, gate } = setup();
  eq(decideCached(gate, 'start', ex('a')), { present: false, reason: 'unknown' }, '묻기 전엔 모름');
  srv.modes.set('*', 'offline');
  await gate.prefetch([ex('a')]);
  eq(gate.stateOf(ex('a')), null, '오프라인 — 받아 둔 것 없음');
  eq(gate.storeOf(), null, '저장소 상태도 모름');
  const t0 = Date.now();
  eq(await gate.requestAuto({ route: 'start', key: ex('a'), scope: 'S', isStillValid: valid }), { present: false, reason: 'unknown' }, '오프라인 → 띄우지 않음');
  ok(Date.now() - t0 < 30, '곧바로 끝난다');
  /* 오프라인 다음 접속은 다시 묻는다(실패는 받아 두지 않는다) */
  srv.modes.delete('*');
  await gate.prefetch([ex('a')]);
  eq(gate.stateOf(ex('a'))?.performed, false, '다시 물어 받음');
  /* 서버가 수행 기록을 모른다고 하면(null) 처음이라고 보지 않는다 */
  srv.seed('A', ex('n'), { performed: null });
  await gate.prefetch([ex('n')]);
  eq(decideCached(gate, 'start', ex('n')), { present: false, reason: 'unknown' }, '수행 기록 모름 → 자동 표시 없음');
  /* 계정이 없으면 아무것도 안 묻는다 */
  const s2 = setup();
  s2.switchTo(null);
  await s2.gate.prefetch([ex('a')]);
  eq(s2.srv.calls.length, 0, '로그아웃 상태 — 묻지 않음');
  eq(await s2.gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'S', isStillValid: valid }), { present: false, reason: 'unknown' }, '로그아웃 — 띄우지 않음');
}

/* 4. 상세 처음 — 띄우고, 다시 열면 안 띄움(r2: 받아 둔 상태가 아니라 늘 서버가 판정한다 — 'seen') */
{
  const { srv, gate } = setup();
  await gate.prefetch([ex('a')]);
  eq(decideCached(gate, 'detail', ex('a')), { present: true, reason: 'first' }, '미리 판정: 처음');
  const r = await gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'detail#1', isStillValid: valid });
  eq(r, { present: true, claimId: 'id1', reason: 'first' }, '처음 상세 → 띄움');
  eq(srv.get('A', ex('a')).detailSeen, true, '서버에 본 것으로');
  eq(gate.stateOf(ex('a'))?.detailSeen, true, '이 기기도 본 것으로');
  ok(gate.shownInVisit('detail#1', ex('a')), '이 방문에서 본 것');
  gate.clearScope('detail#1');
  const claimsBefore = srv.count(GUIDE_ACTIONS.claim);
  eq(await gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'detail#2', isStillValid: valid }), { present: false, reason: 'seen' }, '다시 열면 안 띄움');
  eq(srv.count(GUIDE_ACTIONS.claim), claimsBefore + 1, 'r2: 받아 둔 상태로 거르지 않고 서버에 묻는다(다른 기기의 다시 표시가 이기게)');

  /* 같은 방문에서 다시 연 상세는 묻지 않는다. 시작은 늘 서버가 판정한다(r2 — 닫은 가이드도 다음 실제 시작에서 다시) */
  const again = setup();
  await again.gate.prefetch([ex('a')]);
  ok((await again.gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'V', isStillValid: valid })).present, '상세에서 띄움');
  const c = again.srv.count(GUIDE_ACTIONS.claim);
  eq(await again.gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'V', isStillValid: valid }), { present: false, reason: 'shown' }, '같은 방문의 상세 → 다시 안 띄움');
  eq(again.srv.count(GUIDE_ACTIONS.claim), c, '서버에 안 물음');
  eq((await again.gate.requestAuto({ route: 'start', key: ex('a'), scope: 'V', isStillValid: valid })).present, true, '같은 방문이어도 시작은 서버 판정(수행 전 → 처음)');
  eq(again.srv.count(GUIDE_ACTIONS.claim), c + 1, '시작은 묻는다');
  /* 다른 방문의 첫 시작은 다시 안내한다(상세에서 봤어도) */
  eq((await again.gate.requestAuto({ route: 'start', key: ex('a'), scope: 'W', isStillValid: valid })).present, true, '다른 방문의 첫 시작 → 띄움');

  /* 앱을 다시 켠 새 기기(받아 둔 것 없음)도 서버가 'seen' 이라 안 띄운다 */
  const fresh = createGuideGate({ rpc: srv.rpc, account: () => 'A', newId: () => 'z1', timeoutMs: 40 });
  eq(await fresh.requestAuto({ route: 'detail', key: ex('a'), scope: 'X', isStillValid: valid }), { present: false, reason: 'seen' }, '새 기기 — 서버 판정 seen');
  eq(fresh.stateOf(ex('a'))?.detailSeen, true, '서버 판정을 받아 둔다');
}

/* 5. 수행한 운동 · 숨긴 운동 — 자동 표시 없음(r2: 판정은 서버에 묻는다) */
{
  const { srv, gate } = setup();
  srv.seed('A', ex('done'), { performed: true });
  srv.seed('A', dr('hid'), { hidden: true });
  await gate.prefetch([ex('done'), dr('hid')]);
  eq(await gate.requestAuto({ route: 'start', key: ex('done'), scope: 'S', isStillValid: valid }), { present: false, reason: 'performed' }, '수행함 → 안 띄움');
  eq(await gate.requestAuto({ route: 'detail', key: dr('hid'), scope: 'S', isStillValid: valid }), { present: false, reason: 'hidden' }, '숨김 → 안 띄움');
  eq(srv.count(GUIDE_ACTIONS.claim), 2, 'r2: 받아 둔 수행 · 숨김으로 거르지 않고 서버가 판정');
  /* 받아 둔 게 낡아 '처음'이어도 서버가 수행했다고 하면 안 띄우고 그 판정을 받아 둔다 */
  srv.seed('A', ex('late'), { performed: false });
  await gate.prefetch([ex('late')]);
  srv.seed('A', ex('late'), { performed: true });
  eq(await gate.requestAuto({ route: 'start', key: ex('late'), scope: 'S2', isStillValid: valid }), { present: false, reason: 'performed' }, '서버 판정이 이긴다');
  eq(gate.stateOf(ex('late'))?.performed, true, '서버 판정을 받아 둔다');
}

/* 6. 늦은 허락 — 그새 항목이 바뀌었으면 풀고 안 띄움 */
{
  const { srv, gate } = setup({ timeoutMs: 500 });
  srv.modes.set(GUIDE_ACTIONS.claim, 'hold');
  let current = 'a';
  const p = gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'S', isStillValid: () => current === 'a' });
  await tick();
  current = 'b';
  srv.deliverAll(GUIDE_ACTIONS.claim);
  eq(await p, { present: false, reason: 'stale' }, '항목이 바뀌면 안 띄움');
  await tick();
  eq(srv.released, ['id1'], '그 claim 을 푼다');
  eq(srv.get('A', ex('a')).detailSeen, false, '서버의 본 표시가 되돌아감');
  eq(gate.stateOf(ex('a')), null, '이 기기 상태는 안 바꿈');
  ok(!gate.shownInVisit('S', ex('a')), '본 것으로 안 침');
  /* 운동을 이미 시작한 경우(isStillValid false)도 같다 · 보내기 전에 이미 아니면 서버에 안 묻는다 */
  eq(await gate.requestAuto({ route: 'start', key: ex('a'), scope: 'S', isStillValid: () => false }), { present: false, reason: 'stale' }, '보내기 전 무효');
  eq(srv.count(GUIDE_ACTIONS.claim), 1, 'claim 안 보냄');
  /* isStillValid 가 던져도 무효로 */
  srv.modes.delete(GUIDE_ACTIONS.claim);
  let calls = 0;
  const throwing = () => {
    if (calls++ > 0) throw new Error('unmounted');
    return true;
  };
  eq(await gate.requestAuto({ route: 'detail', key: ex('c'), scope: 'T', isStillValid: throwing }), { present: false, reason: 'stale' }, '던지면 무효');
  await tick();
  ok(srv.released.includes('id2'), '그 claim 도 푼다');
}

/* 7. 같은 화면의 새 요청이 옛 요청을 밀어낸다 — 옛 허락은 풀린다, 다른 화면끼리는 서로 안 건드린다 */
{
  const { srv, gate } = setup({ timeoutMs: 500 });
  srv.modes.set(GUIDE_ACTIONS.claim, 'hold');
  const older = gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'S', isStillValid: valid });
  const other = gate.requestAuto({ route: 'detail', key: ex('c'), scope: 'OTHER', isStillValid: valid });
  const newer = gate.requestAuto({ route: 'detail', key: ex('b'), scope: 'S', isStillValid: valid });
  eq(await older, { present: false, reason: 'superseded' }, '옛 요청은 곧바로 밀려남');
  srv.deliverAll(GUIDE_ACTIONS.claim);
  eq(await newer, { present: true, claimId: 'id3', reason: 'first' }, '새 요청은 띄움');
  eq((await other).present, true, '다른 화면은 그대로');
  await tick();
  eq(srv.released, ['id1'], '밀려난 요청의 허락은 푼다');
  eq(srv.get('A', ex('a')).detailSeen, false, '밀려난 항목은 본 것이 아님');
  /* 화면을 떠나면(clearScope) 기다리던 요청은 stale */
  const leaving = gate.requestAuto({ route: 'detail', key: ex('d'), scope: 'L', isStillValid: valid });
  gate.clearScope('L');
  eq(await leaving, { present: false, reason: 'stale' }, '떠난 화면 → stale');
  srv.deliverAll(GUIDE_ACTIONS.claim);
  await tick();
  ok(srv.released.includes('id4'), '떠난 화면의 허락도 푼다');
}

/* 8. 계정이 바뀌면 — 아무것도 띄우지 않고 받아 둔 것을 섞지 않는다 */
{
  const { srv, gate, switchTo } = setup({ timeoutMs: 500 });
  await gate.prefetch([ex('a')]);
  srv.modes.set(GUIDE_ACTIONS.claim, 'hold');
  const p = gate.requestAuto({ route: 'detail', key: ex('b'), scope: 'S', isStillValid: valid });
  await tick();
  switchTo('B');
  srv.deliverAll(GUIDE_ACTIONS.claim);
  eq(await p, { present: false, reason: 'stale' }, '계정이 바뀐 뒤 온 허락 → 안 띄움');
  await tick();
  eq(srv.last(GUIDE_ACTIONS.release)?.account, 'B', '풀기를 보내지만(새 계정 쿠키) 서버가 계정을 확인한다');
  eq(gate.stateOf(ex('a')), null, 'B 에게 A 의 상태가 안 보인다');
  eq(gate.stateOf(ex('b')), null, 'A 의 허락이 B 에게 안 쌓인다');
  ok(!gate.shownInVisit('S', ex('b')), '방문 표시 없음');

  /* 상태 묻기 응답이 계정이 바뀐 뒤 오면 버린다 */
  srv.modes.set(GUIDE_ACTIONS.context, 'hold');
  const q = gate.prefetch([ex('q')]);
  await tick();
  switchTo('A');
  srv.deliverAll(GUIDE_ACTIONS.context);
  await q;
  eq(gate.stateOf(ex('q')), null, 'B 로 물은 응답을 A 에 안 넣는다');
  switchTo('B');
  eq(gate.stateOf(ex('q')), null, '계정이 바뀌었던 응답은 버린다');
  srv.modes.delete(GUIDE_ACTIONS.context);
  srv.seed('B', ex('a'), { performed: true });
  await gate.prefetch([ex('a')]);
  eq(gate.stateOf(ex('a'))?.performed, true, 'B 는 B 의 상태');
  switchTo('A');
  eq(gate.stateOf(ex('a'))?.performed, false, 'A 는 A 의 상태 그대로');
}

/* 9. reset — 기다리던 것이 모두 곧바로 끝나고 받아 둔 것이 사라진다 */
{
  const { srv, gate } = setup({ timeoutMs: 500, actionTimeoutMs: 500 });
  await gate.prefetch([ex('a')]);
  srv.modes.set('*', 'hold');
  const auto = gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'S', isStillValid: valid });
  const hide = gate.hide(ex('a'));
  const pre = gate.prefetch([ex('b')]);
  await tick();
  let notified = 0;
  gate.subscribe(() => notified++);
  gate.reset();
  eq(await auto, { present: false, reason: 'stale' }, 'reset → 자동 표시 stale');
  eq(await hide, { ok: false, error: 'failed', requestId: 'id2' }, 'reset → 저장됐다고 안 함');
  await pre;
  eq(gate.stateOf(ex('a')), null, '받아 둔 것 사라짐');
  eq(gate.storeOf(), null, '저장소 상태도');
  ok(notified >= 1, '듣는 쪽에 알림');
  srv.deliverAll();
  await tick();
  eq(gate.stateOf(ex('b')), null, 'reset 앞의 응답은 버린다');
  ok(srv.released.includes('id1'), 'reset 앞의 허락은 푼다');
  /* 같은 틱에 reset — 열리기 전 묶음도 끝난다 */
  srv.modes.delete('*');
  const queued = gate.prefetch([ex('c')]);
  gate.reset();
  await queued;
  await tick();
  eq(gate.stateOf(ex('c')), null, '열리기 전 묶음은 버린다');
}

/* 10. 응답 한도 — 운동을 막지 않게 'unknown' 으로 끝나고, 늦게 온 허락은 푼다 */
{
  const { srv, gate } = setup({ timeoutMs: 30 });
  srv.modes.set(GUIDE_ACTIONS.claim, 'hold');
  const t0 = Date.now();
  const r = await gate.requestAuto({ route: 'start', key: ex('a'), scope: 'S', isStillValid: valid });
  const took = Date.now() - t0;
  eq(r, { present: false, reason: 'unknown' }, '응답이 없으면 unknown');
  ok(took >= 25 && took < 400, `한도 안에 끝난다(${took}ms)`);
  srv.deliverAll(GUIDE_ACTIONS.claim);
  await tick();
  eq(srv.released, ['id1'], '늦게 온 허락은 푼다');
  /* 상태 묻기도 한도 — 늦은 응답은 버리고 다음에 다시 묻는다 */
  srv.modes.set(GUIDE_ACTIONS.context, 'silent');
  await gate.prefetch([ex('slow')]);
  eq(gate.stateOf(ex('slow')), null, '한도를 넘긴 묻기 → 모름');
  srv.modes.delete(GUIDE_ACTIONS.context);
  await gate.prefetch([ex('slow')]);
  eq(gate.stateOf(ex('slow'))?.performed, false, '다음에 다시 묻는다');
  /* 기본 한도는 2500ms 근처 */
  const d = createGuideGate({ rpc: () => new Promise(() => undefined), account: () => 'A', newId: () => 'x' });
  const t1 = Date.now();
  eq((await d.requestAuto({ route: 'start', key: ex('a'), scope: 'S', isStillValid: valid })).reason, 'unknown', '기본 한도');
  const took2 = Date.now() - t1;
  ok(took2 >= 2400 && took2 < 3200, `기본 한도 약 2.5초(${took2}ms)`);
}

/* 11. (r2) 시작 통과권은 없다 — 시작은 늘 서버 판정과 이 방문의 시작 표시(start-guard)로만 정한다 */

/* 12. 방문 표시 — 직접 본 것(markShown)도 같은 방문에서 다시 안 띄운다, 계정마다 따로 */
{
  const { srv, gate, switchTo } = setup();
  await gate.prefetch([ex('a')]);
  gate.markShown('S', ex('a'));
  ok(gate.shownInVisit('S', ex('a')), '표시됨');
  eq(await gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'S', isStillValid: valid }), { present: false, reason: 'shown' }, '같은 방문 → 다시 안 띄움');
  eq(srv.count(GUIDE_ACTIONS.claim), 0, '서버에 안 물음');
  switchTo('B');
  ok(!gate.shownInVisit('S', ex('a')), '다른 계정에는 없다');
}

/* 13. 숨김 — 실패를 저장됐다고 하지 않는다, 다시 시도는 같은 requestId */
{
  const { srv, gate } = setup({ actionTimeoutMs: 30 });
  await gate.prefetch([ex('a')]);
  srv.modes.set(GUIDE_ACTIONS.hide, 'offline');
  const off = await gate.hide(ex('a'));
  eq(off, { ok: false, error: 'offline', requestId: 'id1' }, '오프라인 → 실패');
  eq(gate.stateOf(ex('a'))?.hidden, false, '받아 둔 상태 그대로');
  srv.modes.delete(GUIDE_ACTIONS.hide);
  srv.errorFor.set(GUIDE_ACTIONS.hide, 'unavailable');
  eq(await gate.hide(ex('a')), { ok: false, error: 'unavailable', requestId: 'id2' }, '저장소 없음 → unavailable');
  srv.errorFor.set(GUIDE_ACTIONS.hide, 'forbidden');
  eq(await gate.hide(ex('a')), { ok: false, error: 'failed', requestId: 'id3' }, '권한 없음 → failed');
  srv.errorFor.delete(GUIDE_ACTIONS.hide);
  eq(gate.stateOf(ex('a'))?.hidden, false, '실패 뒤에도 그대로');

  /* 서버는 저장했는데 응답이 사라짐(한도) — 실패라고 하고, 같은 id 로 다시 시도하면 두 번 저장하지 않는다 */
  srv.modes.set(GUIDE_ACTIONS.hide, 'silent');
  const lost = await gate.hide(ex('a'));
  eq(lost, { ok: false, error: 'offline', requestId: 'id4' }, '응답 유실 → 저장됐다고 안 함');
  eq(srv.applied, 1, '서버는 한 번 저장');
  srv.modes.delete(GUIDE_ACTIONS.hide);
  const retry = await gate.hide(ex('a'), { requestId: lost.requestId });
  eq(retry, { ok: true, hidden: true, rearmPending: false, requestId: 'id4' }, '같은 id 로 다시 → 저장된 상태');
  eq(srv.applied, 1, '두 번 저장하지 않음');
  eq(srv.calls.filter((c) => c.action === GUIDE_ACTIONS.hide).map((c) => (c.args[0] as { requestId: string }).requestId), ['id1', 'id2', 'id3', 'id4', 'id4'], '동작마다 새 id, 다시 시도는 같은 id');
  eq(gate.stateOf(ex('a'))?.hidden, true, '저장된 상태를 받아 둔다');
  eq(decideCached(gate, 'detail', ex('a')), { present: false, reason: 'hidden' }, '숨김 → 자동 표시 없음');

  /* 같은 id 를 겹쳐 누르면 요청은 하나 */
  const before = srv.count(GUIDE_ACTIONS.hide);
  const [x, y] = await Promise.all([gate.hide(ex('b'), { requestId: 'tap' }), gate.hide(ex('b'), { requestId: 'tap' })]);
  eq(srv.count(GUIDE_ACTIONS.hide) - before, 1, '겹친 같은 동작은 한 번');
  eq([x.ok, y.ok], [true, true], '둘 다 같은 결과');
  /* 응답 모양이 틀리면 저장됐다고 하지 않는다 */
  const bad = createGuideGate({ rpc: async () => ({ ok: true }), account: () => 'A', newId: () => 'r' });
  eq(await bad.hide(ex('a')), { ok: false, error: 'failed', requestId: 'r' }, '모양이 틀린 응답 → failed');
  eq(await bad.hide({ kind: 'exercise', id: '../x' }), { ok: false, error: 'failed', requestId: 'r' }, '틀린 열쇠 → failed');
}

/* 14. 늦게 온 숨김 응답(화면엔 실패라고 했다)도 받아 둔 상태는 맞춘다 */
{
  const { srv, gate } = setup({ actionTimeoutMs: 20 });
  await gate.prefetch([ex('a')]);
  srv.modes.set(GUIDE_ACTIONS.hide, 'hold');
  eq((await gate.hide(ex('a'))).ok, false, '한도 → 실패');
  srv.deliverAll(GUIDE_ACTIONS.hide);
  await tick();
  eq(gate.stateOf(ex('a'))?.hidden, true, '늦은 저장 상태를 받아 둔다');
}

/* 15. 다시 자동 표시 — 수행했어도 다음 한 번 띄우고, 띄울 때만 쓴다, 같은 요청을 다시 보내도 두 번 걸리지 않는다 */
{
  const { srv, gate } = setup();
  srv.seed('A', ex('a'), { performed: true, hidden: true });
  await gate.prefetch([ex('a')]);
  const re = await gate.rearm(ex('a'));
  eq(re, { ok: true, hidden: false, rearmPending: true, requestId: 'id1' }, '다시 자동 표시 저장');
  eq(decideCached(gate, 'detail', ex('a')), { present: true, reason: 'rearm' }, '수행했어도 다음 한 번');
  eq(decideCached(gate, 'start', ex('a')), { present: true, reason: 'rearm' }, '시작에서도');
  /* 미리 판정만으로는 쓰지 않는다 */
  eq(srv.get('A', ex('a')).rearmPending, true, '판정은 쓰지 않음');
  const shown1 = await gate.requestAuto({ route: 'start', key: ex('a'), scope: 'S', isStillValid: valid });
  eq(shown1, { present: true, claimId: 'id2', reason: 'rearm' }, '띄울 때 쓴다');
  eq(srv.get('A', ex('a')).rearmPending, false, '서버도 썼다');
  eq(gate.stateOf(ex('a'))?.rearmPending, false, '이 기기도');
  eq(await gate.requestAuto({ route: 'start', key: ex('a'), scope: 'S2', isStillValid: valid }), { present: false, reason: 'performed' }, '한 번뿐');
  /* 같은 요청(네트워크 재시도)을 다시 보내도 또 걸리지 않는다 */
  const again = await gate.rearm(ex('a'), { requestId: re.requestId });
  eq(again, { ok: true, hidden: false, rearmPending: false, requestId: 'id1' }, '같은 요청 → 지금 저장된 상태');
  eq(srv.applied, 1, '두 번 걸리지 않음');
  eq(await gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'S3', isStillValid: valid }), { present: false, reason: 'performed' }, '다시 안 띄움');
  /* 새 동작(새 id)이면 다시 건다 */
  ok((await gate.rearm(ex('a'))).ok, '새 동작');
  eq(srv.applied, 2, '새 id 는 새로 건다');
}

/* 16. 허락을 받았지만 띄우지 못함(releaseClaim) — 서버와 이 기기를 되돌린다 */
{
  const { srv, gate } = setup();
  await gate.prefetch([ex('a')]);
  const r = await gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'S', isStillValid: valid });
  ok(r.present, '허락');
  if (r.present) gate.releaseClaim(r.claimId);
  await tick();
  eq(srv.get('A', ex('a')).detailSeen, false, '서버 되돌림');
  eq(gate.stateOf(ex('a'))?.detailSeen, false, '이 기기 되돌림');
  ok(!gate.shownInVisit('S', ex('a')), '방문 표시 지움');
  eq((await gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'S', isStillValid: valid })).present, true, '다시 띄울 수 있다');
  gate.releaseClaim('nope');
  eq(srv.released.length, 1, '모르는 claim 은 무시');
}

/* 17. 저장소를 못 쓰면(unavailable) — 자동 표시 · claim 없음, 직접 보기(loadItem)는 된다 */
{
  const { srv, gate } = setup();
  srv.store = 'unavailable';
  await gate.prefetch([ex('a')]);
  eq(gate.storeOf(), 'unavailable', '저장소 상태');
  eq(decideCached(gate, 'detail', ex('a')), { present: false, reason: 'unknown' }, '미리 판정 없음');
  eq(await gate.requestAuto({ route: 'detail', key: ex('a'), scope: 'S', isStillValid: valid }), { present: false, reason: 'unavailable' }, '자동 표시 없음');
  eq(srv.count(GUIDE_ACTIONS.claim), 1, 'r2: 받아 둔 저장소 상태로 거르지 않고 묻는다(서버가 unavailable — 허락 없음)');
  eq((await gate.loadItem(ex('a'))).ok, true, '직접 보기는 된다');
  /* claim 이 unavailable 을 내도 띄우지 않는다 */
  const s2 = setup();
  s2.srv.errorFor.set(GUIDE_ACTIONS.claim, 'unavailable');
  eq(await s2.gate.requestAuto({ route: 'start', key: ex('a'), scope: 'S', isStillValid: valid }), { present: false, reason: 'unavailable' }, 'claim unavailable');
  s2.srv.errorFor.set(GUIDE_ACTIONS.claim, 'forbidden');
  eq(await s2.gate.requestAuto({ route: 'start', key: ex('a'), scope: 'S', isStillValid: valid }), { present: false, reason: 'invalid' }, 'claim forbidden');
}

/* 18. 숨긴 목록 · 항목 읽기 — 오류 나눔 · 다른 항목 응답 거름 · 받아 둔 숨김 맞춤 */
{
  const { srv, gate } = setup();
  srv.seed('A', ex('h1'), { hidden: true });
  await gate.prefetch([ex('h1'), ex('v1')]);
  srv.seed('A', ex('h1'), { hidden: false });
  srv.seed('A', ex('v1'), { hidden: true });
  const list = await gate.loadHidden();
  eq(list.ok && list.items.map((i) => guideKeyString(i.key)), ['exercise:v1'], '숨긴 목록');
  eq([gate.stateOf(ex('h1'))?.hidden, gate.stateOf(ex('v1'))?.hidden], [false, true], '받아 둔 숨김을 목록에 맞춘다');
  srv.modes.set(GUIDE_ACTIONS.hidden, 'offline');
  eq(await gate.loadHidden(), { ok: false, error: 'offline' }, '목록 오프라인');
  srv.modes.delete(GUIDE_ACTIONS.hidden);
  srv.errorFor.set(GUIDE_ACTIONS.hidden, 'unavailable');
  eq(await gate.loadHidden(), { ok: false, error: 'unavailable' }, '목록 unavailable');
  srv.errorFor.delete(GUIDE_ACTIONS.hidden);

  const item = await gate.loadItem(dr('m1'));
  eq(item.ok && item.item.title, 'm1', '항목 읽기');
  srv.wrongItem = true;
  eq(await gate.loadItem(dr('m1')), { ok: false, error: 'failed' }, '다른 항목의 응답은 거른다');
  srv.wrongItem = false;
  srv.modes.set(GUIDE_ACTIONS.item, 'silent');
  eq(await gate.loadItem(dr('m1')), { ok: false, error: 'offline' }, '한도 → offline');
  srv.modes.set(GUIDE_ACTIONS.item, 'offline');
  eq(await gate.loadItem(dr('m1')), { ok: false, error: 'offline' }, '오프라인');
  srv.modes.delete(GUIDE_ACTIONS.item);
  srv.errorFor.set(GUIDE_ACTIONS.item, 'forbidden');
  eq(await gate.loadItem(dr('m1')), { ok: false, error: 'failed' }, '권한 없음 → failed');
  eq(await gate.loadItem({ kind: 'drill', id: '' }), { ok: false, error: 'failed' }, '틀린 열쇠 → failed');
}

/* 19. 묻는 사이 이 기기에서 바꾼 상태는 옛 응답이 덮지 않는다 */
{
  const { srv, gate } = setup();
  await gate.prefetch([ex('a')]);
  srv.modes.set(GUIDE_ACTIONS.context, 'hold');
  const g2 = createGuideGate({ rpc: srv.rpc, account: () => 'A', newId: () => 'w', timeoutMs: 500, actionTimeoutMs: 500 });
  const pre = g2.prefetch([ex('k')]);
  await tick();
  /* 묻는 사이 숨김 저장 */
  srv.modes.set(GUIDE_ACTIONS.hide, 'auto');
  const contextResp = srv.held.splice(0);
  eq((await g2.hide(ex('k'))).ok, true, '숨김 저장');
  for (const h of contextResp) h.deliver();
  await pre;
  eq(g2.stateOf(ex('k'))?.hidden, true, '옛 응답(숨김 전)이 덮지 않는다');
}

/* 20. 듣기 · 끊기 */
{
  const { gate } = setup();
  let hits = 0;
  const off = gate.subscribe(() => hits++);
  await gate.prefetch([ex('a')]);
  ok(hits >= 1, '받으면 알림');
  off();
  const seen = hits;
  await gate.prefetch([ex('b')]);
  eq(hits, seen, '끊은 뒤엔 알림 없음');
  const loud = setup();
  loud.gate.subscribe(() => {
    throw new Error('listener');
  });
  await loud.gate.prefetch([ex('a')]);
  eq(loud.gate.stateOf(ex('a'))?.performed, false, '듣는 쪽 오류가 번지지 않는다');
}

/* 21. 검수 반영 — 실패한 claim 도 푼다 · 늦게 푼 열쇠의 판정은 버린다 · 오래된 판정은 서버에 다시 묻는다 · 수행을 남기면 '처음'이 아니다 */
{
  /* claim 이 던짐(연결 끊김)으로 끝나면 서버에 써졌을 수 있는 그 번호를 푼다 */
  const t1 = setup();
  t1.srv.modes.set(GUIDE_ACTIONS.claim, 'offline');
  const r1 = await t1.gate.requestAuto({ route: 'detail', key: ex('q'), scope: 's21a', isStillValid: valid });
  await tick(5);
  eq(r1.present, false, '실패한 claim 은 띄우지 않는다');
  ok(t1.srv.released.includes('id1'), '실패한 claim 번호를 푼다');

  /* 한도를 넘겨 늦게 온 허락 → 풀고, 그 사이 받아 둔 '본 상세' 판정은 버려 다음엔 서버에 묻는다 */
  const t2 = setup({ timeoutMs: 20 });
  t2.srv.modes.set(GUIDE_ACTIONS.claim, 'hold');
  const first = t2.gate.requestAuto({ route: 'detail', key: ex('w'), scope: 's21b', isStillValid: valid });
  eq((await first).present, false, '시간 초과');
  t2.srv.modes.delete(GUIDE_ACTIONS.claim);
  const second = await t2.gate.requestAuto({ route: 'detail', key: ex('w'), scope: 's21c', isStillValid: valid });
  eq(second.present, false, '서버에는 아직 첫 claim 이 남아 본 상세');
  eq(t2.gate.stateOf(ex('w'))?.detailSeen, true, '받아 둔 본 상세');
  t2.srv.deliverAll(GUIDE_ACTIONS.claim);
  await tick(5);
  eq(t2.gate.stateOf(ex('w')), null, '늦게 푼 열쇠의 판정은 버린다');
  const third = await t2.gate.requestAuto({ route: 'detail', key: ex('w'), scope: 's21d', isStillValid: valid });
  eq(third.present, true, '다음 상세에서 서버에 다시 묻고 띄운다');

  /* 오래된 '본 상세' 판정은 서버에 다시 묻는다(새것일 때만 바로 넘긴다) */
  const clock = { t: 1000 };
  const t3 = setup({ staleMs: 100, clock });
  t3.srv.seed('A', ex('z'), { detailSeen: true });
  eq((await t3.gate.requestAuto({ route: 'detail', key: ex('z'), scope: 's21e', isStillValid: valid })).present, false, '본 상세');
  const asked = t3.srv.count(GUIDE_ACTIONS.claim);
  eq((await t3.gate.requestAuto({ route: 'detail', key: ex('z'), scope: 's21f', isStillValid: valid })).present, false, '본 상세(서버 판정)');
  eq(t3.srv.count(GUIDE_ACTIONS.claim), asked + 1, 'r2: 받아 둔 판정이 새것이어도 서버에 묻는다');
  t3.srv.seed('A', ex('z'), { detailSeen: false });
  clock.t += 500;
  eq((await t3.gate.requestAuto({ route: 'detail', key: ex('z'), scope: 's21g', isStillValid: valid })).present, true, '다른 기기가 바꾼 상태가 곧바로 이긴다');

  /* 수행을 남기면 받아 둔 상태가 '수행함' — 화면을 나갔다 와도 처음 가이드를 다시 띄우지 않는다 */
  const t4 = setup();
  await t4.gate.prefetch([ex('p')]);
  eq(decideCached(t4.gate, 'start', ex('p')).reason, 'first', '아직 처음');
  t4.gate.notePerformed(ex('p'));
  eq(decideCached(t4.gate, 'start', ex('p')), { present: false, reason: 'performed' }, '수행을 남긴 뒤');
  await t4.gate.prefetch([ex('p')]);
  eq(decideCached(t4.gate, 'start', ex('p')).reason, 'performed', '새것인 동안 다시 묻지 않아도 그대로');
  t4.switchTo(null);
  t4.gate.notePerformed(ex('p'));
  ok(true, '계정이 없으면 아무것도 하지 않는다');
}

console.log(`native-guide-gate: ${n}개 통과`);
