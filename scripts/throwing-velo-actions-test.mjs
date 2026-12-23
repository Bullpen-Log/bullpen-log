/**
 * 비시즌 구속 훈련 16주 일정의 서버 동작(app/actions/mechanics.ts — VELO-16W-01)을 메모리 DB 에서 실제로 부른다. 운영 DB · 계정 접근 없음.
 *   node --import ./scripts/alias-register.mjs scripts/throwing-velo-actions-test.mjs
 * 시작(검사 · 재시도) · 화면 읽기(시작 선택지 · 오늘 카드 · 시범 영상) · 미리보기 · 쓰기(같은 잠금 · 같은 요청 한 번 · 판 확인) · 접는 날 ·
 * 투구 기록(결정된 id · 재시도 한 번 · 자정 부분 기록 · 연결한 경기 기록 다시 더하지 않기 · 남의 기록 막기) · 예전 세션 막기 · 바꾸기.
 * 메모리 DB · 잠금 흉내는 scripts/throwing-velo-harness.mjs.
 */
import assert from 'node:assert/strict';
import { test, A, velo, id, isErr, isOk, PAIN, START, RUN, stepOf, START_INPUT } from './throwing-velo-harness.mjs';
const { readProgramState } = await import('../lib/mechanics/program.ts');

/* 1. 시작 전 화면 — 진행 중인 일정 없음 · 시작 선택지 */
let p = isOk(await A.loadVelocityPlan(''));
assert.equal(p.velo, null);
assert.deepEqual(p.start.starts, ['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18']);
assert.equal(p.start.drills.length, 5);
assert.deepEqual(p.start.seasons.map((s) => s.locked.length), [2, 3]);
assert.equal(p.start.gate, null);

/* 2. 미리보기(시작 전) — 고른 역할 · 시작일 · 드릴로, 시범은 검수 ID 만 */
const pre = isOk(await A.loadVelocityPreview({ n: 1, draft: true, role: 'starter', startOn: START, drills: ['step-back', 'drop-step'] }));
assert.equal(pre.plan.code, 'R');
assert.equal(pre.media['리버스 스로우'].status, 'ready');
assert.equal(pre.media['리버스 스로우'].videoPath, 'library/g1.mp4');
assert.equal(pre.media['피벗 픽오프'].status, 'pending');
isErr(await A.loadVelocityPreview({ n: 113, draft: true }));
isErr(await A.loadVelocityPreview({ n: 1, draft: true, role: 'starter', startOn: '2026-12-29', drills: ['step-back', 'drop-step'] }), /월요일/);

/* 3. 시작 — 예전 앱 · 빠진 확인 · 성인 관문, 같은 runId 재시도는 한 번 */
isErr(await A.startVelocityPlan({ ...START_INPUT, schedule: undefined }), /업데이트/);
isErr(await A.startVelocityPlan({ ...START_INPUT, confirms: ['ready'] }), /확인 항목/);
test.birthDate = new Date('2012-01-01T00:00:00Z');
isErr(await A.startVelocityPlan(START_INPUT), /18세/);
test.birthDate = new Date('1995-05-05T00:00:00Z');
const [s1, s2] = await Promise.all([A.startVelocityPlan(START_INPUT), A.startVelocityPlan(START_INPUT)]);
isOk(s1);
isOk(s2);
assert.equal(velo().startOn, START);
assert.equal(velo().rev, 0);

/* 4. 시작 전 — 카드는 시작 전, 1일차는 아직 못 연다, 판(rev) 없는 쓰기는 예전 앱 */
p = isOk(await A.loadVelocityPlan(''));
assert.equal(p.velo.card.action, 'before');
assert.equal(p.velo.hand, 'L');
isErr(await A.velocityStep({ runId: RUN, rid: id(), op: 'open', n: 1, token: 'day-000001' }), /업데이트/);
isErr(await stepOf({ op: 'open', n: 1, token: 'day-000001' }), /오늘 일정만/);

/* 5. 1일차 — 열기 · 같은 요청 두 번은 한 번 · 늦은 판은 막기 · 접는 날 던지는 동작 막기 */
test.today = START;
p = isOk(await A.loadVelocityPlan(''));
assert.equal(p.velo.card.action, 'start');
assert.equal(p.velo.calendarDay, 1);
assert.equal(p.velo.media['리버스 스로우'].status, 'ready');
assert.equal(p.velo.media['밴드 풀 어파트'].status, 'pending', 'reviewed id but no playable video → pending, never another clip');
const open = isOk(await stepOf({ op: 'open', n: 1, token: 'day-000001' }));
assert.equal(open.token, 'day-000001');
const rev = velo().rev;
const rid = id();
const rec = { runId: RUN, rid, rev, op: 'record', token: 'day-000001', item: 'prep.band-forward', set: 's1', values: { reps: 10 } };
const [r1, r2] = await Promise.all([A.velocityStep(rec), A.velocityStep(rec)]);
isOk(r1);
isOk(r2);
assert.equal(velo().rev, rev + 1, 'same request id written once');
isErr(await A.velocityStep({ ...rec, rid: id() }), /다른 기기/);
for (const item of ['prep.band-forward', 'prep.band-reverse', 'prep.band-ir', 'prep.band-er', 'prep.band-curl', 'prep.band-ext', 'prep.wrist-pronation', 'prep.wrist-pickoff', 'prep.wrist-pick', 'prep.wrist-cuban']) {
  if (item !== 'prep.band-forward') isOk(await stepOf({ op: 'record', token: 'day-000001', item, set: 's1', values: { reps: 10 } }));
  isOk(await stepOf({ op: 'advance', token: 'day-000001', from: item }));
}
test.blocked = PAIN;
isErr(await stepOf({ op: 'record', token: 'day-000001', item: 'main.reverse', set: 'c1', values: { reps: 5 } }), /어깨/);
p = isOk(await A.loadVelocityPlan(''));
assert.match(p.velo.day.blocked.fold, /어깨/);
test.blocked = null;
isOk(await stepOf({ op: 'record', token: 'day-000001', item: 'main.reverse', set: 'c1', values: { reps: 6, effort: 55 } }));
assert.equal(test.upserts, 0, 'no PitchLog while the day is open');

/* 6. 자정 — 다음 날 첫 쓰기에서 1일차를 부분 기록으로 닫고 투구 기록 한 줄(세트 강도) */
test.today = '2026-12-29';
p = isOk(await A.loadVelocityPlan(''));
assert.equal(p.velo.calendar[0].status, 'partial');
isErr(await stepOf({ op: 'record', token: 'day-000001', item: 'main.reverse', set: 'c2', values: { reps: 5 } }), /어제/);
isOk(await stepOf({ op: 'open', n: 2, token: 'day-000002' }));
assert.equal(test.upserts, 1);
const day1Log = [...test.logs.entries()].find(([, r]) => r.date === START);
assert.ok(day1Log);
assert.deepEqual([day1Log[1].pitchCount, day1Log[1].effortPct, day1Log[1].sessionType, day1Log[1].userId], [6, 55, '캐치볼', 'test-user']);
assert.match(day1Log[1].memo, /1일차 회복 투구 · 실제 6구/);
assert.equal(velo().days[0].log.id, day1Log[0]);

/* 7. 2일차 — 어제 던져서 던지는 동작은 코치 확인 전 보류, 확인 뒤 진행, 마침 강도 필수 · 재시도에도 투구 기록 한 줄 */
p = isOk(await A.loadVelocityPlan(''));
assert.ok(p.velo.day.blocked.consecutive);
/* 2일차는 하이브리드 날 — 시작 때 강도를 정하지 않아 코치 확인 없이 정하려 하면 막고, 확인하면 한 번 정한다 */
assert.match(p.velo.day.blocked.hybrid, /하이브리드/);
isErr(await stepOf({ op: 'hybridB', value: '70-80' }), /업데이트/);
isErr(await stepOf({ op: 'hybridB', value: '70-80', coach: false }), /코치/);
isOk(await stepOf({ op: 'hybridB', value: '70-80', coach: true }));
assert.equal(velo().hybridB, '70-80');
for (const it of p.velo.day.plan.blocks.flatMap((b) => b.items)) {
  if (it.throwing && !velo().days.find((d) => d.n === 2).consecutiveOk) isOk(await stepOf({ op: 'consecutive', token: 'day-000002' }));
  for (const set of it.sets) {
    const inputs = set.inputs ?? it.inputs;
    isOk(await stepOf({ op: 'record', token: 'day-000002', item: it.id, set: set.key, values: inputs.includes('reps') ? { reps: 3 } : {} }));
  }
  isOk(await stepOf({ op: 'advance', token: 'day-000002', from: it.id }));
}
isErr(await stepOf({ op: 'finish', token: 'day-000002' }), /체감 강도/);
const fin = { runId: RUN, rid: id(), rev: velo().rev, op: 'finish', token: 'day-000002', effort: 70 };
isOk(await A.velocityStep(fin));
isOk(await A.velocityStep(fin));
assert.equal(test.upserts, 2, 'finish retry does not write a second PitchLog');
assert.equal([...test.logs.values()].filter((r) => r.date === '2026-12-29').length, 1);
p = isOk(await A.loadVelocityPlan(''));
assert.equal(p.velo.card.action, 'done');
assert.equal(p.velo.next.n, 3);

/* 8. 예전 앱 — 새 일정 run 에 예전 세션 동작은 업데이트 안내 */
isErr(await A.startThrowingSession({ runId: RUN, stepKey: 'adapt', token: 'tok-legacy-1', guided: true }), /업데이트/);
const legacy = isOk(await A.loadThrowingPlan(''));
assert.match(legacy.active.blocked, /업데이트/);

/* 9. 경기 연결 — 오늘 남긴 경기 기록만, 남의 기록 · 다른 날 기록은 막고, 연결한 기록에 다시 더하지 않는다 */
const cur = readProgramState(test.row.progress);
cur.throwing.run.velo.roleChecks = [{ at: 'x', from: 99, role: 'starter', same: true, games: [], coachAt: null }];
/* 채운 날은 투구 기록까지 남긴 날로(강도 미기록이 남으면 바꾸기 · 마치기가 막힌다 — 그 규칙은 10번에서 따로 본다) */
for (let n = 3; n <= 103; n++) {
  const d2 = structuredClone(cur.throwing.run.velo.days[1]);
  cur.throwing.run.velo.days.push({ ...d2, n, on: '2027-01-01', token: `fill-${String(n).padStart(6, '0')}`, log: { id: `fill-log-${n}`, kind: 'own', pitches: d2.throws } });
}
test.row.progress = JSON.parse(JSON.stringify({ ...test.row.progress, throwing: cur.throwing }));
test.today = '2027-04-10'; // 104일차 — 선발 경기
p = isOk(await A.loadVelocityPlan(''));
assert.equal(p.velo.card.code, 'G');
isOk(await stepOf({ op: 'open', n: 104, token: 'day-000104' }));
isErr(await stepOf({ op: 'game', token: 'day-000104', appeared: true }), /먼저 남긴/);
test.logs.set('game-other', { userId: 'other-user', date: '2027-04-10', sessionType: '경기', pitchCount: 80 });
isErr(await stepOf({ op: 'game', token: 'day-000104', appeared: true, logId: 'game-other' }), /다시 선택/);
test.logs.set('bullpen-mine', { userId: 'test-user', date: '2027-04-10', sessionType: '불펜', pitchCount: 30 });
isErr(await stepOf({ op: 'game', token: 'day-000104', appeared: true, logId: 'bullpen-mine' }), /다시 선택/);
test.logs.set('game-mine', { userId: 'test-user', date: '2027-04-10', sessionType: '경기', pitchCount: 77 });
p = isOk(await A.loadVelocityPlan(''));
assert.deepEqual(p.velo.logsToday.map((l) => l.id).sort(), ['bullpen-mine', 'game-mine']);
isOk(await stepOf({ op: 'game', token: 'day-000104', appeared: true, logId: 'game-mine' }));
for (const it of p.velo.day.plan.blocks.flatMap((b) => b.items)) {
  isOk(await stepOf({ op: 'record', token: 'day-000104', item: it.id, set: 's1', values: { note: '괜찮음' } }));
  isOk(await stepOf({ op: 'advance', token: 'day-000104', from: it.id }));
}
const before = test.upserts;
isOk(await stepOf({ op: 'finish', token: 'day-000104' }));
assert.equal(test.upserts, before, 'linked game log is not added again');
assert.equal(test.logs.get('game-mine').pitchCount, 77);
assert.equal(velo().days.find((d) => d.n === 104).game.pitches, 77);

/* 10. 바꾸기 — 열린 날을 부분 기록으로 닫고(세트 강도 있으면 투구 기록 한 줄) 다른 프로그램으로 */
test.today = '2027-04-11'; // 105일차 R
isOk(await stepOf({ op: 'open', n: 105, token: 'day-000105' }));
isOk(await stepOf({ op: 'consecutive', token: 'day-000105' }));
for (const item of ['prep.band-forward', 'prep.band-reverse', 'prep.band-ir', 'prep.band-er', 'prep.band-curl', 'prep.band-ext', 'prep.wrist-pronation', 'prep.wrist-pickoff', 'prep.wrist-pick', 'prep.wrist-cuban']) {
  isOk(await stepOf({ op: 'record', token: 'day-000105', item, set: 's1', values: { reps: 10 } }));
  isOk(await stepOf({ op: 'advance', token: 'day-000105', from: item }));
}
isOk(await stepOf({ op: 'record', token: 'day-000105', item: 'main.reverse', set: 'c1', values: { reps: 4, effort: 50 } }));
const beforeSwap = test.upserts;
isErr(await A.startThrowingPlan({ runId: 'other-run-01', programId: 'count-command-bullpen' }), /바꿀지/);
/* 오늘 연 훈련이 있으면 바꾸지 않는다 — 멈춤으로 기록한 뒤(강도는 세트에 적은 50%) 바꾼다 */
isErr(await A.startThrowingPlan({ runId: 'other-run-01', programId: 'count-command-bullpen', expectedRunId: RUN }), /오늘 훈련/);
isErr(await stepOf({ op: 'skip', token: 'day-000105', item: 'main.reverse', why: 'pain' }), /멈춤/);
isOk(await stepOf({ op: 'stop', token: 'day-000105', why: 'pain' }));
assert.equal(test.upserts, beforeSwap + 1);
isOk(await A.startThrowingPlan({ runId: 'other-run-01', programId: 'count-command-bullpen', expectedRunId: RUN }));
assert.equal(test.upserts, beforeSwap + 1, 'the stopped day was logged once, not again on switching');
const after = readProgramState(test.row.progress).throwing;
assert.equal(after.run.programId, 'count-command-bullpen');
assert.equal(after.runs.at(-1).reason, 'replaced');
assert.ok(after.history.some((e) => e.id === 'day-000105' && e.load === 'arm' && e.annotation));
assert.equal((await A.loadVelocityPlan('')).velo, null, 'the 16-week view is gone after switching');
isErr(await A.velocityStep({ runId: RUN, rid: id(), rev: 0, op: 'open', n: 106, token: 'day-000106' }), /변경/);

console.log(
  'throwing-velo actions test passed: start checks/retry, start info, previews, media adapter, ordered writes, request id once, rev check, fold, midnight partial + one PitchLog, consecutive gate, hybrid intensity by coach, finish effort, game link rules, legacy block, replace (no production DB)'
);
