/**
 * 첫 운동 가이드 계정 설정 · 수행 기록 시험 — 격리된 PGlite 에서만(공유 DB 에 붙지 않는다).
 * 실행: node --import ./scripts/alias-register.mjs scripts/guide-store-selftest.mts
 *
 * PGlite 는 연결이 하나라 Promise.all 도 문장 단위로 차례가 정해진다 — 여기서 보는 것은 '한 문장으로 판정하고 바꾸니 어느 차례든 하나만 허락'이다.
 * 진짜 두 연결의 행 잠금은 PostgreSQL 의 ON CONFLICT DO UPDATE 가 맡는다(운영 DB 시험은 이 주문 밖).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { decideAuto, guideKeyString, type GuideItemKey, type GuideRoute } from '@/lib/workout/guide/contract';
import {
  createGuideStore,
  GUIDE_TABLE_DDL,
  GuideStoreInputError,
  isGuideToken,
  isMissingGuideTableError,
  performedEvidenceQuery,
  readPerformedEvidence,
  type GuideSql,
} from '@/lib/workout/guide/store';

let passed = 0;
const check = (v: unknown, label: string) => {
  assert.ok(v, label);
  passed++;
};
const eq = (a: unknown, b: unknown, label: string) => {
  assert.deepEqual(a, b, label);
  passed++;
};
const rejects = async (p: Promise<unknown>, label: string) => {
  await assert.rejects(p, GuideStoreInputError, label);
  passed++;
};

const adapt = (pg: PGlite): GuideSql => ({
  async query<T>(text: string, params: unknown[]) {
    return (await pg.query<T>(text, params as never[])).rows;
  },
});

/* 시험용 시계 — 부를 때마다 1초씩(숨긴 차례를 가르려고) */
let clock = Date.parse('2026-12-09T00:00:00.000Z');
const now = () => new Date((clock += 1000));

const tok = (s: string) => `${s}-token-0001`.slice(0, 64);
const EX: GuideItemKey = { kind: 'exercise', id: '11111111-1111-4111-8111-111111111111' };
const EX2: GuideItemKey = { kind: 'exercise', id: '22222222-2222-4222-8222-222222222222' };
const DR: GuideItemKey = { kind: 'drill', id: '33333333-3333-4333-8333-333333333333' };
const A = 'user-a';
const B = 'user-b';

const pg = await PGlite.create();
try {
  await pg.exec(GUIDE_TABLE_DDL);
  const sql = adapt(pg);
  const store = createGuideStore(sql, { now });

  /* ── 상세 · 시작 표시 — claim 은 띄울 권리, ack 가 기록(FIRST-EXERCISE-GUIDE r2) ─────────── */
  {
    const empty = await store.read(A, [EX, DR, EX]);
    eq(empty.size, 2, '같은 열쇠는 한 번만 읽는다');
    eq(empty.get(guideKeyString(EX)), { hidden: false, detailSeen: false, rearmPending: false }, '줄이 없으면 기본 상태');

    eq(await store.claim(A, EX, 'detail', false, tok('d1')), { granted: true, reason: 'first' }, '처음 연 상세는 띄울 권리를 준다');
    eq((await store.read(A, [EX])).get(guideKeyString(EX))?.detailSeen, false, '띄우기 전에는 봄으로 적지 않는다');
    eq(await store.claim(A, EX, 'detail', false, tok('d2')), { granted: false, reason: 'busy' }, '다른 기기가 띄우는 중이면 주지 않는다');
    eq(await store.claim(A, EX, 'detail', false, tok('d1')), { granted: true, reason: 'first' }, '같은 표시 번호 재전송은 같은 답');
    eq(await store.ack(A, EX, tok('d1')), true, '띄운 뒤 확인하면 기록한다');
    eq(await store.ack(A, EX, tok('d1')), true, '확인 재전송은 그대로');
    eq((await store.read(A, [EX])).get(guideKeyString(EX))?.detailSeen, true, '상세에서 봄이 남는다');
    eq(await store.claim(A, EX, 'detail', false, tok('d2b')), { granted: false, reason: 'seen' }, '다시 연 상세는 띄우지 않는다');
    eq(await store.claim(A, EX, 'detail', false, tok('d1')), { granted: true, reason: 'first' }, '기록한 번호의 재전송도 같은 답');
    eq(await store.claim(A, EX, 'start', false, tok('s1')), { granted: true, reason: 'first' }, '상세에서 봤어도 첫 수행 때는 띄운다');
    eq(await store.claim(A, EX, 'start', false, tok('s2')), { granted: true, reason: 'first' }, '아직 안 했으면 시작마다 띄운다(취소해도 기회가 남는다)');
    eq(await store.ack(A, EX, tok('s1')), false, '처음 시작은 권리가 없어 기록할 것도 없다');
    eq(await store.claim(A, EX, 'start', true, tok('s3')), { granted: false, reason: 'performed' }, '한 뒤에는 시작에서 띄우지 않는다');
    eq(await store.claim(A, EX2, 'detail', true, tok('d3')), { granted: false, reason: 'performed' }, '한 적 있으면 상세에서도 띄우지 않는다');
    eq((await store.read(A, [EX2])).get(guideKeyString(EX2))?.detailSeen, false, '거절된 상세는 봄으로 적지 않는다');
  }

  /* ── 두 기기가 같이 처음 상세를 연다 ───────────────────────────── */
  {
    const results = await Promise.all([
      store.claim(A, DR, 'detail', false, tok('cc1')),
      store.claim(A, DR, 'detail', false, tok('cc2')),
      store.claim(A, DR, 'detail', false, tok('cc3')),
    ]);
    eq(results.filter((r) => r.granted).length, 1, '같이 열어도 한 번만 띄운다');
    check(results.filter((r) => !r.granted).every((r) => r.reason === 'busy'), '나머지는 다른 기기가 띄우는 중');
    const winner = ['cc1', 'cc2', 'cc3'][results.findIndex((r) => r.granted)];
    eq(await store.ack(A, DR, tok(winner)), true, '이긴 기기가 띄우고 확인');
    eq(await store.claim(A, DR, 'detail', false, tok('cc4')), { granted: false, reason: 'seen' }, '그 뒤에는 봄');
  }

  /* ── 숨김 · 다시 자동 표시 ─────────────────────────────────────── */
  const H = { kind: 'exercise' as const, id: '44444444-4444-4444-8444-444444444444' };
  {
    eq(await store.hide(A, H, tok('h1')), { hidden: true, rearmPending: false }, '숨김 저장');
    const first = (await store.listHidden(A)).find((r) => r.key.id === H.id)?.hiddenAt;
    eq(await store.hide(A, H, tok('h1')), { hidden: true, rearmPending: false }, '같은 숨김 재전송은 그대로');
    eq(await store.hide(A, H, tok('h1b')), { hidden: true, rearmPending: false }, '다른 기기의 숨김도 그대로 숨김');
    eq((await store.listHidden(A)).find((r) => r.key.id === H.id)?.hiddenAt, first, '처음 숨긴 때를 지킨다');
    for (const route of ['detail', 'start'] as GuideRoute[])
      for (const performed of [false, true])
        eq(await store.claim(A, H, route, performed, tok(`hc${route}${performed}`)), { granted: false, reason: 'hidden' }, `숨기면 ${route} · 수행 ${performed} 모두 안 띄운다`);

    eq(await store.rearm(A, H, tok('r1')), { hidden: false, rearmPending: true }, '다시 자동 표시는 숨김을 풀고 한 번을 허락');
    eq(await store.hide(A, H, tok('h1')), { hidden: false, rearmPending: true }, '다시 표시 뒤에 온 옛 숨김 재전송은 숨김을 되살리지 않는다');
    eq(await store.rearm(A, H, tok('r1')), { hidden: false, rearmPending: true }, '같은 다시 표시 재전송은 그대로');
    eq(await store.claim(A, H, 'start', true, tok('rc1')), { granted: true, reason: 'rearm' }, '한 운동도 다시 표시를 쓸 권리를 받는다');
    eq(await store.claim(A, H, 'detail', true, tok('rc2')), { granted: false, reason: 'busy' }, '그 사이 다른 길은 기다린다');
    eq(await store.ack(A, H, tok('rc1')), true, '띄우고 확인하면 다시 표시를 쓴다');
    eq(await store.claim(A, H, 'start', true, tok('rc2')), { granted: false, reason: 'performed' }, '다시 표시는 한 번만 쓴다');
    eq(await store.rearm(A, H, tok('r1')), { hidden: false, rearmPending: false }, '다 쓴 뒤 같은 요청 재전송은 두 번째 허락이 아니다');
    eq(await store.claim(A, H, 'detail', true, tok('rc3')), { granted: false, reason: 'performed' }, '재전송 뒤에도 띄우지 않는다');
    eq(await store.rearm(A, H, tok('r2')), { hidden: false, rearmPending: true }, '새 요청은 다시 한 번 허락');
    const twice = await Promise.all([store.claim(A, H, 'start', true, tok('rc4')), store.claim(A, H, 'detail', true, tok('rc5'))]);
    eq(twice.filter((r) => r.granted).length, 1, '같이 와도 다시 표시는 하나만 받는다');
    eq(await store.ack(A, H, tok(twice[0].granted ? 'rc4' : 'rc5')), true, '받은 쪽이 확인');
    eq((await store.read(A, [H])).get(guideKeyString(H))?.rearmPending, false, '한 번 썼다');
    eq(await store.hide(A, H, tok('h2')), { hidden: true, rearmPending: false }, '다시 숨김');
    eq(await store.rearm(A, H, tok('r2')), { hidden: true, rearmPending: false }, '그 뒤 숨김이 있으면 옛 다시 표시 재전송은 숨김을 풀지 않는다');
  }

  /* ── 기기 둘이 번갈아 누르고 늦은 재전송이 온다 ───────────────────── */
  {
    const M = { kind: 'drill' as const, id: '66666666-6666-4666-8666-666666666666' };
    eq(await store.hide(A, M, tok('ha')), { hidden: true, rearmPending: false }, '기기 1 숨김');
    eq(await store.rearm(A, M, tok('ra')), { hidden: false, rearmPending: true }, '기기 2 다시 표시');
    eq(await store.rearm(A, M, tok('rb')), { hidden: false, rearmPending: true }, '기기 1 다시 표시');
    eq(await store.claim(A, M, 'start', true, tok('mc1')), { granted: true, reason: 'rearm' }, '권리 받음');
    eq(await store.ack(A, M, tok('mc1')), true, '한 번 씀');
    eq(await store.rearm(A, M, tok('ra')), { hidden: false, rearmPending: false }, '다른 요청 뒤에 온 옛 다시 표시 재전송도 두 번째 허락이 아니다');
    eq(await store.hide(A, M, tok('hb')), { hidden: true, rearmPending: false }, '다시 숨김');
    eq(await store.rearm(A, M, tok('rc')), { hidden: false, rearmPending: true }, '새 다시 표시');
    eq(await store.hide(A, M, tok('ha')), { hidden: false, rearmPending: true }, '다른 숨김 뒤에 온 옛 숨김 재전송도 되살리지 않는다');
    const N = { kind: 'drill' as const, id: '77777777-7777-4777-8777-777777777777' };
    for (let i = 0; i < 12; i++) await store.hide(A, N, tok(`mem${i}`));
    const kept = (await pg.query<{ r: string }>(`SELECT "hideRequest" AS r FROM "UserItemGuide" WHERE "userId" = $1 AND "itemId" = $2`, [A, N.id])).rows[0].r.split(' ');
    eq(kept.length, 8, '요청 번호는 최근 여덟만 기억한다');
    eq(kept.at(-1), tok('mem11'), '가장 최근 번호가 끝');
  }

  /* ── 띄우지 못함(release) · 늦은 확인(ack) ───────────────────────── */
  {
    const R = { kind: 'drill' as const, id: '55555555-5555-4555-8555-555555555555' };
    eq(await store.claim(A, R, 'detail', false, tok('rl1')), { granted: true, reason: 'first' }, '상세 권리');
    eq(await store.release(A, R, tok('other')), false, '다른 표시 번호는 내려놓지 않는다');
    eq((await store.read(A, [R])).get(guideKeyString(R))?.detailSeen, false, '띄우기 전이라 봄이 아니다');
    eq(await store.release(A, R, tok('rl1')), true, '그 권리를 내려놓는다');
    eq(await store.release(A, R, tok('rl1')), false, '두 번 내려놓지 않는다');
    eq(await store.ack(A, R, tok('rl1')), false, '내려놓은 권리로는 기록하지 않는다');
    eq(await store.claim(A, R, 'detail', false, tok('rl2')), { granted: true, reason: 'first' }, '다음에 다시 띄운다');
    eq(await store.ack(A, R, tok('rl2')), true, '띄우고 확인');
    eq(await store.release(A, R, tok('rl2')), false, '띄운 뒤의 기록은 무르지 않는다');
    eq((await store.read(A, [R])).get(guideKeyString(R))?.detailSeen, true, '봄 그대로');

    /* 다시 표시로 받은 권리를 내려놓으면 다시 표시는 그대로 남는다 */
    eq(await store.rearm(A, R, tok('rr1')), { hidden: false, rearmPending: true }, '다시 표시');
    eq(await store.claim(A, R, 'detail', false, tok('rl3')), { granted: true, reason: 'rearm' }, '다시 표시 권리');
    eq(await store.release(A, R, tok('rl3')), true, '내려놓음');
    eq((await store.read(A, [R])).get(guideKeyString(R)), { hidden: false, detailSeen: true, rearmPending: true }, '다시 표시 그대로 · 봄도 그대로');

    /* 늦은 확인이 그 사이의 숨김을 덮지 않는다 */
    eq(await store.claim(A, R, 'start', true, tok('rl4')), { granted: true, reason: 'rearm' }, '다시 표시 권리');
    eq(await store.hide(A, R, tok('rh1')), { hidden: true, rearmPending: false }, '그 사이 다른 기기가 숨김');
    eq(await store.ack(A, R, tok('rl4')), false, '늦은 확인은 아무것도 적지 않는다');
    eq(await store.release(A, R, tok('rl4')), false, '늦은 내려놓기도 아무것도 하지 않는다');
    eq((await store.read(A, [R])).get(guideKeyString(R)), { hidden: true, detailSeen: true, rearmPending: false }, '숨김 그대로');

    /* 늦은 확인이 그 사이의 새 다시 표시를 써 버리지 않는다 */
    eq(await store.rearm(A, R, tok('rr2')), { hidden: false, rearmPending: true }, '다시 표시');
    eq(await store.claim(A, R, 'start', true, tok('rl5')), { granted: true, reason: 'rearm' }, '권리');
    eq(await store.rearm(A, R, tok('rr3')), { hidden: false, rearmPending: true }, '그 사이 다른 기기가 새로 다시 표시');
    eq(await store.ack(A, R, tok('rl5')), false, '늦은 확인은 새 다시 표시를 쓰지 않는다');
    eq((await store.read(A, [R])).get(guideKeyString(R))?.rearmPending, true, '새 다시 표시가 남는다');
    eq(await store.claim(A, R, 'detail', true, tok('rl6')), { granted: true, reason: 'rearm' }, '다음 길에서 띄운다');
  }

  /* ── 권리가 끝나는 시간 — 답을 잃거나 앱이 꺼져도 기회를 잃지 않는다 ───────────── */
  {
    let t = Date.parse('2026-12-10T00:00:00.000Z');
    const timed = createGuideStore(sql, { now: () => new Date(t), leaseMs: 30_000 });
    const L = { kind: 'exercise' as const, id: '88888888-8888-4888-8888-888888888888' };
    eq(await timed.claim(A, L, 'detail', false, tok('l1')), { granted: true, reason: 'first' }, '권리를 받고 앱이 꺼짐(확인 없음)');
    t += 10_000;
    eq(await timed.claim(A, L, 'detail', false, tok('l2')), { granted: false, reason: 'busy' }, '권리 시간 안에는 다른 요청이 기다린다');
    t += 25_000;
    eq(await timed.claim(A, L, 'detail', false, tok('l2')), { granted: true, reason: 'first' }, '시간이 지나면 다음 요청이 받는다');
    eq(await timed.ack(A, L, tok('l1')), false, '빼앗긴 옛 권리의 늦은 확인은 기록하지 않는다');
    eq(await timed.ack(A, L, tok('l2')), true, '새 권리로 기록');
    eq((await timed.read(A, [L])).get(guideKeyString(L))?.detailSeen, true, '한 번만 봄');

    const Q = { kind: 'drill' as const, id: '99999999-9999-4999-8999-999999999999' };
    await timed.rearm(A, Q, tok('qr1'));
    eq(await timed.claim(A, Q, 'start', true, tok('q1')), { granted: true, reason: 'rearm' }, '다시 표시 권리 받고 답을 잃음');
    t += 31_000;
    eq(await timed.claim(A, Q, 'start', true, tok('q2')), { granted: true, reason: 'rearm' }, '시간이 지나면 다시 표시를 다시 받는다');
    eq(await timed.ack(A, Q, tok('q2')), true, '띄우고 확인');
    eq(await timed.claim(A, Q, 'start', true, tok('q3')), { granted: false, reason: 'performed' }, '그 뒤에는 한 번 쓴 것');

    const Z = { kind: 'exercise' as const, id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' };
    eq(await timed.claim(A, Z, 'detail', false, tok('z1')), { granted: true, reason: 'first' }, '권리');
    t += 25_000;
    eq(await timed.claim(A, Z, 'detail', false, tok('z1')), { granted: true, reason: 'first' }, '같은 번호 재전송은 권리를 늘린다');
    t += 25_000;
    eq(await timed.claim(A, Z, 'detail', false, tok('z2')), { granted: false, reason: 'busy' }, '늘린 권리 시간 안에는 다른 요청이 기다린다');

    const F = { kind: 'exercise' as const, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
    eq(await timed.claim(A, F, 'start', false, tok('f1')), { granted: true, reason: 'first' }, '처음 시작');
    eq(await timed.claim(A, F, 'start', false, tok('f2')), { granted: true, reason: 'first' }, '처음 시작은 권리를 쥐지 않아 다른 기기도 띄운다');

    /* 다른 기기가 상세 · 다시 표시 권리를 쥔 동안에도 처음 시작은 막히지 않는다(r2 검토) */
    const G = { kind: 'exercise' as const, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' };
    eq(await timed.claim(A, G, 'detail', false, tok('g1')), { granted: true, reason: 'first' }, '다른 기기의 상세 권리(확인 전)');
    eq(await timed.claim(A, G, 'start', false, tok('g2')), { granted: true, reason: 'first' }, '처음 시작은 busy 가 아니다');
    eq(await timed.claim(A, G, 'start', true, tok('g3')), { granted: false, reason: 'busy' }, '수행한 항목의 시작은 기다린다');
    eq(await timed.ack(A, G, tok('g1')), true, '상세 권리의 확인은 그대로');
    eq((await timed.read(A, [G])).get(guideKeyString(G))?.detailSeen, true, '본 상세');

    /* 상세에서 다시 표시를 쓰면 본 상세도 적는다 — 같은 상세가 두 번 뜨지 않는다(r2 검토) */
    const R2 = { kind: 'drill' as const, id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' };
    eq(await timed.claim(A, R2, 'start', false, tok('r2s')), { granted: true, reason: 'first' }, '처음 시작에서 가이드');
    await timed.hide(A, R2, tok('r2h'));
    await timed.rearm(A, R2, tok('r2r'));
    eq(await timed.claim(A, R2, 'detail', false, tok('r2d1')), { granted: true, reason: 'rearm' }, '다시 표시를 상세에서');
    eq(await timed.ack(A, R2, tok('r2d1')), true, '띄우고 확인');
    const r2 = (await timed.read(A, [R2])).get(guideKeyString(R2));
    eq([r2?.detailSeen, r2?.rearmPending], [true, false], '본 상세 · 다시 표시 씀 둘 다');
    eq(await timed.claim(A, R2, 'detail', false, tok('r2d2')), { granted: false, reason: 'seen' }, '두 번째 상세는 없다');
    eq(await timed.claim(A, R2, 'detail', false, tok('r2d1')), { granted: true, reason: 'rearm' }, '같은 번호 재전송은 같은 답');

    /* 새 다시 표시 뒤의 늦은 내려놓기는 아무것도 바꾸지 않는다 */
    const R3 = { kind: 'drill' as const, id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' };
    await timed.rearm(A, R3, tok('r3r1'));
    eq(await timed.claim(A, R3, 'start', true, tok('r3c')), { granted: true, reason: 'rearm' }, '다시 표시 권리');
    await timed.hide(A, R3, tok('r3h'));
    await timed.rearm(A, R3, tok('r3r2'));
    eq(await timed.release(A, R3, tok('r3c')), false, '옛 권리의 늦은 내려놓기');
    eq((await timed.read(A, [R3])).get(guideKeyString(R3))?.rearmPending, true, '새 다시 표시 그대로');
  }

  /* ── 계정 둘 ─────────────────────────────────────────────────── */
  {
    eq((await store.read(B, [EX, H])).get(guideKeyString(H)), { hidden: false, detailSeen: false, rearmPending: false }, '다른 계정 설정은 안 보인다');
    eq(await store.claim(B, EX, 'detail', false, tok('b1')), { granted: true, reason: 'first' }, '다른 계정은 따로 처음');
    eq(await store.release(B, EX, tok('d1')), false, '다른 계정의 표시 번호로 내려놓을 수 없다');
    eq(await store.ack(B, EX, tok('d1')), false, '다른 계정의 표시 번호로 기록할 수 없다');
    eq(await store.ack(A, EX, tok('b1')), false, 'B 의 권리를 A 가 기록할 수 없다');
    eq((await store.read(A, [EX])).get(guideKeyString(EX))?.detailSeen, true, 'A 의 봄 그대로');
    eq((await store.read(B, [EX])).get(guideKeyString(EX))?.detailSeen, false, 'B 는 아직 띄우기 전');
    eq((await store.listHidden(B)).length, 0, '다른 계정 숨김 목록은 비어 있다');
  }

  /* ── 숨긴 목록 차례 ──────────────────────────────────────────── */
  {
    const C = 'user-c';
    await store.hide(C, EX, tok('lh1'));
    await store.hide(C, DR, tok('lh2'));
    await store.hide(C, EX2, tok('lh3'));
    await store.rearm(C, DR, tok('lr1'));
    const list = await store.listHidden(C);
    eq(list.map((r) => r.key.id), [EX2.id, EX.id], '최근 숨긴 것부터 · 다시 표시한 것은 빠진다');
    check(list.every((r) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.hiddenAt)), '숨긴 때는 ISO 글자');
    check(Date.parse(list[0].hiddenAt) > Date.parse(list[1].hiddenAt), '앱 시계(UTC)를 그대로 적는다');
  }

  /* ── decideAuto 와 같은 답 — 상태 16가지 × 길 둘 ─────────────────── */
  {
    let n = 0;
    for (const hidden of [false, true])
      for (const rearmPending of [false, true])
        for (const detailSeen of [false, true])
          for (const performed of [false, true])
            for (const route of ['detail', 'start'] as GuideRoute[]) {
              const key = { kind: 'exercise' as const, id: `matrix-${n++}` };
              await pg.query(
                `INSERT INTO "UserItemGuide" ("userId","kind","itemId","hiddenAt","rearmPending","detailSeenAt") VALUES ($1,$2,$3,$4,$5,$6)`,
                ['user-m', key.kind, key.id, hidden ? '2026-12-01 00:00:00' : null, rearmPending, detailSeen ? '2026-12-01 00:00:00' : null]
              );
              const got = await store.claim('user-m', key, route, performed, tok(`m${n}`));
              const want = decideAuto(route, { key, performed, hidden, detailSeen, rearmPending });
              eq({ granted: got.granted, reason: got.reason }, { granted: want.present, reason: want.reason }, `판정 ${JSON.stringify({ hidden, rearmPending, detailSeen, performed, route })}`);
            }
  }

  /* ── 잘못된 값 ───────────────────────────────────────────────── */
  {
    await rejects(store.read(A, [{ kind: 'exercise', id: 'bad id!' }]), '모양이 틀린 열쇠');
    await rejects(store.read(A, [{ kind: 'video', id: 'abc' }]), '모르는 종류');
    await rejects(store.hide(A, null, tok('x1')), '빈 열쇠');
    await rejects(store.hide(A, EX, 'short'), '짧은 요청 번호');
    await rejects(store.rearm(A, EX, 'has space here'), '요청 번호의 빈칸');
    await rejects(store.claim(A, EX, 'list' as GuideRoute, false, tok('x2')), '모르는 길');
    await rejects(store.claim('', EX, 'detail', false, tok('x3')), '계정 없음');
    await rejects(store.release(A, EX, 'x'.repeat(65)), '긴 표시 번호');
    await rejects(store.ack(A, EX, 'bad'), '짧은 확인 번호');
    check(isGuideToken('abcdefgh') && isGuideToken('A_b-0'.repeat(12)) && !isGuideToken('abc') && !isGuideToken(12345678), '번호 모양');
    eq((await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM "UserItemGuide" WHERE "itemId" = 'bad id!'`)).rows[0].n, 0, '잘못된 값은 아무것도 쓰지 않는다');
  }
} finally {
  await pg.close();
}

/* ── 수행 기록 ─────────────────────────────────────────────────────── */
{
  /* 실제 표 이름 · 칸 이름이 schema.prisma 와 같은지(@@map 없음) — 시험 표가 앱과 어긋나지 않게 */
  const schema = readFileSync('prisma/schema.prisma', 'utf8');
  const model = (name: string) => schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? '';
  for (const [name, cols] of [
    ['UserExerciseSet', ['userId', 'exerciseId', 'reps', 'holdSeconds', 'weightKg', 'enteredById']],
    ['UserExerciseLog', ['userId', 'exerciseId', 'completed']],
    ['UserDrillLog', ['userId', 'guideId', 'done']],
  ] as const) {
    const body = model(name);
    check(body && !/@@map/.test(body), `${name} 표 이름 그대로`);
    for (const c of cols) check(new RegExp(`^\\s+${c}\\s`, 'm').test(body), `${name}.${c} 칸`);
  }

  const pg2 = await PGlite.create();
  try {
    await pg2.exec(`
      CREATE TABLE "UserExerciseSet" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "exerciseId" TEXT NOT NULL, "weightKg" DOUBLE PRECISION, "reps" INTEGER, "holdSeconds" INTEGER, "enteredById" TEXT);
      CREATE TABLE "UserExerciseLog" ("userId" TEXT NOT NULL, "exerciseId" TEXT NOT NULL, "date" DATE NOT NULL, "completed" BOOLEAN NOT NULL DEFAULT false, PRIMARY KEY ("userId","exerciseId","date"));
      CREATE TABLE "UserDrillLog" ("userId" TEXT NOT NULL, "guideId" TEXT NOT NULL, "date" DATE NOT NULL, "done" BOOLEAN NOT NULL DEFAULT false, PRIMARY KEY ("userId","guideId","date"));
      INSERT INTO "UserExerciseSet" VALUES
        ('s1','u1','ex-empty',NULL,NULL,NULL,NULL),
        ('s2','u1','ex-zero',40,0,0,NULL),
        ('s3','u1','ex-timed',NULL,NULL,30,NULL),
        ('s4','u1','ex-bodyweight',NULL,8,NULL,NULL),
        ('s5','u1','ex-coach',20,5,NULL,'coach-1'),
        ('s6','u2','ex-other',20,5,NULL,NULL);
      INSERT INTO "UserExerciseLog" VALUES
        ('u1','ex-old','2025-03-01',true),
        ('u1','ex-planned','2026-12-09',false),
        ('u2','ex-old2','2025-03-01',true);
      INSERT INTO "UserDrillLog" VALUES
        ('u1','dr-picked','2026-12-09',false),
        ('u1','dr-done','2026-12-01',true),
        ('u1','dr-done','2026-12-02',true);
    `);
    const sql = adapt(pg2);
    const ids = ['ex-empty', 'ex-zero', 'ex-timed', 'ex-bodyweight', 'ex-coach', 'ex-other', 'ex-old', 'ex-planned', 'ex-old2', 'ex-none'];
    const keys = [...ids.map((id) => ({ kind: 'exercise' as const, id })), { kind: 'drill' as const, id: 'dr-picked' }, { kind: 'drill' as const, id: 'dr-done' }];
    const got = await readPerformedEvidence(sql, 'u1', keys);
    const want: Record<string, boolean> = {
      'exercise:ex-empty': false,
      'exercise:ex-zero': false,
      'exercise:ex-timed': true,
      'exercise:ex-bodyweight': true,
      'exercise:ex-coach': true,
      'exercise:ex-other': false,
      'exercise:ex-old': true,
      'exercise:ex-planned': false,
      'exercise:ex-old2': false,
      'exercise:ex-none': false,
      'drill:dr-picked': false,
      'drill:dr-done': true,
    };
    eq(Object.fromEntries(got), want, '빈 세트 · 0 · 계획 · 골라 담기만 · 다른 계정은 빼고, 시간 · 무게 없는 · 코치가 남긴 세트 · 옛 완료 · 한 드릴은 센다');
    eq((await readPerformedEvidence(sql, 'u1', [])).size, 0, '빈 열쇠는 묻지 않는다');

    const q = performedEvidenceQuery('drill', 'u1', ['a1', 'a1', 'b2']);
    eq(q?.params, ['u1', 'a1', 'b2'], '같은 아이디는 한 번만 묻는다');
    check(q && /IN \(\$2::text, \$3::text\)/.test(q.sql), '자리표시 하나씩');
    eq(performedEvidenceQuery('exercise', 'u1', []), null, '아이디가 없으면 묻지 않는다');
    assert.throws(() => performedEvidenceQuery('exercise', 'u1', ["x'; DROP TABLE x;--"]), GuideStoreInputError);
    passed++;
  } finally {
    await pg2.close();
  }
}

/* ── 표가 없을 때 ──────────────────────────────────────────────────── */
{
  const pg3 = await PGlite.create();
  try {
    const store = createGuideStore(adapt(pg3), { now });
    let caught: unknown = null;
    await store.read(A, [EX]).catch((e) => (caught = e));
    check(caught && isMissingGuideTableError(caught), 'PostgreSQL 표 없음(42P01)을 알아본다');
    check(isMissingGuideTableError({ code: 'P2021' }), 'Prisma 표 없음');
    check(isMissingGuideTableError({ code: 'P2010', meta: { driverAdapterError: { cause: { kind: 'TableDoesNotExist' } } } }), '드라이버 어댑터가 옮긴 표 없음');
    check(isMissingGuideTableError({ code: 'P2010', meta: { driverAdapterError: { cause: { originalCode: '42P01' } } } }), '드라이버 원래 코드');
    check(!isMissingGuideTableError({ code: 'P2010', meta: { driverAdapterError: { cause: { originalCode: '23505' } } } }), '다른 날 SQL 오류는 표 없음이 아니다');
    check(!isMissingGuideTableError(new Error('connect ECONNREFUSED')) && !isMissingGuideTableError(null), '연결 오류는 표 없음이 아니다');
  } finally {
    await pg3.close();
  }
}

/* 마이그레이션(prisma/migrations) — 구조 문장(CREATE TABLE · CREATE INDEX)이 시험에 쓴 GUIDE_TABLE_DDL 과 같아야 한다(주석 · 빈 줄 빼고).
   보호(RLS · 권한 거두기) · 스키마 일치 · 실제 서버 길 · 계정 지우기는 scripts/guide-migration-db-selftest.mts 가 본다 */
{
  const creates = (sql: string) =>
    sql
      .split(/;\s*\n/)
      .map((st) =>
        st
          .split('\n')
          .filter((l) => l.trim() && !l.trim().startsWith('--'))
          .map((l) => l.trim())
          .join('\n')
      )
      .filter((st) => /^CREATE (TABLE|INDEX)/.test(st))
      .map((st) => st.replace(/;$/, ''))
      .join('\n');
  const migration = readFileSync(new URL('../prisma/migrations/20261210130000_user_item_guide/migration.sql', import.meta.url), 'utf8');
  check(creates(migration) === creates(GUIDE_TABLE_DDL), '마이그레이션의 표 정의 = 시험한 표 정의');
  check(!/DROP|RENAME|ALTER TABLE "(?!UserItemGuide)/.test(migration), '마이그레이션은 표 하나를 더하고 그 표만 바꾼다');
}

console.log(`guide store: ${passed} checks passed (isolated PGlite only)`);
