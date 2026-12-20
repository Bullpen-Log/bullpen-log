import assert from 'node:assert/strict';
import type { Topic, ItemChange } from '@/lib/coach/delegation';
/**
 * COACH-V2-5000-R2 12번 — 코치에게 맡기기. 실제 정하기 · 보내기 · 설정 동작을 격리 DB · 지어낸 시계 · 가짜 푸시로 돌린다(실제 알림 0건).
 */
import * as H from './coach-v2-harness.mts';
process.env.COACH_RULES = 'on';
const { closeDb, dbDate, provider, raw } = H;
const { planUser } = await import('@/lib/coach/proactive-plan');
const { dispatchDue } = await import('@/lib/coach/proactive-send');
const N = await import('@/app/actions/coach-notify');
const { shiftDateKey } = await import('@/lib/pitch-stats');
const { weekdayOf } = await import('@/lib/coach/week');
const { revokeCoachAi } = await import('@/app/actions/coach-chat');
type Msg = { to: string; title: string; body: string; data: { link: string } };
const pushed: Msg[] = [];
const push = async (m: Msg[]) => {
  pushed.push(...m);
  return {
    ok: true as const,
    tickets: m.map((_, i) => ({ status: 'ok' as const, id: `t${pushed.length}-${i}` })),
  };
};
/** 지어낸 때 — 오늘(서울) 정오부터 */
const base = H.today;
const at = (hhmm: string, dayShift = 0) => new Date(`${shiftDateKey(base, dayShift)}T${hhmm}:00+09:00`);
const RealDate = Date;
/** 설정 동작은 new Date() 를 본다 — 그동안만 시계를 옮긴다 */
const atClock = async <T,>(t: Date, fn: () => Promise<T>): Promise<T> => {
  const skew = t.getTime() - RealDate.now();
  globalThis.Date = class extends RealDate {
    constructor(...a: unknown[]) {
      if (a.length) super(...(a as [string]));
      else super(RealDate.now() + skew);
    }
    static now() {
      return RealDate.now() + skew;
    }
  } as DateConstructor;
  try {
    return await fn();
  } finally {
    globalThis.Date = RealDate;
  }
};
let dev = 0;
const seed = async (
  o: { on?: ('game' | 'bullpen')[]; tz?: string; lang?: string; style?: object; push?: boolean } = {}
) => {
  const u = await H.seedAthlete({ style: o.style });
  if (o.push !== false)
    await raw.pushDevice.create({
      data: { userId: u, token: `ExponentPushToken[r2-${++dev}]`, app: 'sinker' } as never,
    });
  const set = (p: object) => atClock(at('09:00'), () => H.inLang(o.lang ?? 'ko', () => N.setCoachNotify(p)));
  await set({ on: true, tz: o.tz ?? 'Asia/Seoul' });
  for (const id of o.on ?? []) await set({ rule: { id, on: true } });
  return u;
};
const monday = shiftDateKey(base, -weekdayOf(base));
const gameDay = shiftDateKey(monday, 6);
const addGame = (u: string, when: Date, title = '연습경기 등판', date = gameDay) =>
  raw.calendarEvent.create({
    data: { userId: u, date: dbDate(date), title, time: '14:00', createdAt: when, updatedAt: when },
  });
const bullpen = (u: string, date: string, n: number, when: Date, type = '불펜') =>
  raw.pitchLog.create({
    data: {
      userId: u,
      date: dbDate(date),
      sessionType: type,
      pitchCount: n,
      intensity: 7,
      effortPct: 70,
      createdAt: when,
    },
  });
const run = async (u: string, now: Date) => {
  await planUser(raw, u, now);
  return dispatchDue({ db: raw, now, push: push as never, clock: () => now });
};
const chat = async (u: string) =>
  raw.coachMessage.findMany({ where: { userId: u, role: 'coach' }, orderBy: { createdAt: 'asc' } });
const rows = (u: string) =>
  raw.coachNudge.findMany({ where: { userId: u, kind: { in: ['rule-game', 'rule-bullpen'] } } });
const slotsOf = async (u: string) =>
  JSON.stringify((await raw.coachWeek.findFirstOrThrow({ where: { userId: u } })).slots);
const { weeklyReviewWeek } = await import('@/lib/coach/proactive');
const { itemView, pausedFor, editItem, completeOnce } = await import('@/lib/coach/delegation');
const { readNotifyPrefs, readNotifyPatch, notifyJson } = await import('@/lib/coach/notify-prefs');
const read = async (time = at('09:05')) => {
  const r = await atClock(time, () => H.inLang('ko', N.loadCoachNotify));
  assert.ok(r.ok, JSON.stringify(r));
  return r.view;
};
const post = (value: object, time: Date) => atClock(time, () => H.inLang('ko', () => N.setCoachNotify(value)));
async function change(kind: Topic, action: ItemChange['action'], time = at('09:06')) {
  const v = await read(time);
  const item = v.items?.find((x) => x.kind === kind);
  assert.ok(item);
  const request = { item: { kind, action, revision: item.revision, day: v.today } };
  const r = await post(request, time);
  assert.ok(r.ok, JSON.stringify(r));
  return { view: r.view, request };
}

function season() {
  let days = 0,
    consumed = 0;
  for (const kind of [
    'weekly',
    'rule-game',
    'rule-bullpen',
    'workout-offer',
    'kang-start',
    'park-week',
    'park-return',
    'choi-evening',
  ] as const) {
    const p = readNotifyPrefs({ v: 1, on: true, tz: 'Asia/Seoul' });
    const delegate = kind === 'weekly' || kind === 'rule-game' || kind === 'rule-bullpen';
    let prefs = p;
    for (let i = 0; i < 180; i++) {
      const date = shiftDateKey('2027-12-24', i);
      const ctx = { today: date, now: date + 'T03:00:00Z', grant: 'grant', revision: 'r-' + i };
      function edit(action: ItemChange['action']) {
        const item = { kind, day: date, revision: itemView(prefs, kind, date).revision, action };
        assert.equal(editItem(prefs, item, { ...ctx, revision: action + ctx.revision }), null);
        prefs = readNotifyPrefs(notifyJson(prefs));
      }
      if (i % 15 === 0) {
        if (delegate) edit('once');
        edit('week');
      }
      assert.equal(pausedFor(prefs, kind, date), i % 15 < 7);
      for (const other of ['weekly', 'workout-offer', 'rule-game'] as const)
        if (other !== kind) assert.equal(pausedFor(prefs, other, date), false);
      if (delegate) {
        assert.equal(itemView(prefs, kind, date).once, i % 15 <= 7);
        if (i % 15 === 7) {
          prefs = completeOnce(prefs, kind, 'done-' + i);
          consumed++;
        }
      }
      days++;
    }
  }
  console.log('PASS 8 topics × 180 days', { days, consumed });
}
try {
  season();
  const { directViewOf } = await import('@/lib/coach/record-tools');
  for (const q of ['맡긴 일 보여줘', '코치에게 맡기기 열어줘', '운동 조정 제안 설정 열어줘']) {
    assert.equal(directViewOf(q), 'coach_notify', q);
  }
  assert.equal(directViewOf('불펜 비교 알림 매번 켤까?'), null);
  for (const bad of [
    { kind: 'unknown', action: 'today' },
    { kind: 'workout-offer', action: 'once' },
    { kind: 'weekly', action: 'skip' },
  ]) {
    assert.equal(readNotifyPatch({ item: { revision: 'initial', day: base, ...bad } }), null);
  }
  const a = await seed();
  const plan = await slotsOf(a);
  const once = await change('rule-bullpen', 'once');
  assert.ok(once.view.items!.some((x) => x.kind === 'rule-bullpen' && x.once));
  assert.equal((await post(once.request, at('09:07'))).ok, false);
  await bullpen(a, base, 28, at('10:00'));
  await run(a, at('10:12'));
  assert.equal((await chat(a)).length, 0);
  assert.ok((await read()).items!.find((x) => x.kind === 'rule-bullpen')!.once);
  await bullpen(a, shiftDateKey(base, -5), 26, at('09:00', -5));
  await run(a, at('10:13'));
  assert.equal((await chat(a)).length, 1);
  assert.equal(pushed.length, 1);
  const consumed = await read(at('10:14'));
  assert.equal(consumed.rules!.find((x) => x.id === 'bullpen')!.on, false);
  assert.equal(consumed.ruleLog![0].result, 'sent');
  assert.equal((await post(once.request, at('10:15'))).ok, false);
  await bullpen(a, shiftDateKey(base, 1), 33, at('12:00', 1));
  await run(a, at('12:12', 1));
  assert.equal((await chat(a)).length, 1);
  assert.equal(await slotsOf(a), plan);
  console.log('PASS first record skipped, one comparison, no repeat or stale re-arm, unchanged schedule');
  const b = await seed({ push: false });
  await change('rule-game', 'once');
  await addGame(b, at('10:00'));
  await addGame(b, at('10:01'));
  await run(b, at('10:15'));
  assert.equal((await chat(b)).length, 1);
  assert.equal(await raw.notification.count({ where: { userId: b } }), 1);
  assert.equal((await read()).rules!.find((x) => x.id === 'game')!.on, false);
  assert.equal((await rows(b)).filter((x) => x.status === 'pending').length, 0);
  console.log('PASS simultaneous game conflicts, inbox only, single execution');
  const c = await seed();
  const week = weeklyReviewWeek(base);
  if (week !== monday)
    await raw.coachWeek.create({
      data: { userId: c, weekStart: dbDate(week), slots: [], fingerprint: 'previous' },
    });
  await bullpen(c, week, 25, at('09:00', -2));
  assert.ok(
    (await post({ weekly: { day: new Date(base + 'T00:00Z').getUTCDay(), minute: 11 * 60 } }, at('09:05'))).ok
  );
  await change('weekly', 'off');
  await change('weekly', 'once', at('09:08'));
  await run(c, at('11:05'));
  const weekly = await read(at('11:06'));
  assert.equal(weekly.rules!.find((x) => x.id === 'weekly')!.on, false);
  assert.ok(weekly.ruleLog!.some((x) => x.rule === 'weekly' && x.result === 'sent'));
  console.log('PASS weekly once, actual weekly log');
  const d = await seed();
  await change('rule-game', 'repeat');
  await change('rule-bullpen', 'once');
  await bullpen(d, shiftDateKey(base, -4), 21, at('10:00', -4));
  await bullpen(d, base, 32, at('10:00'));
  await planUser(raw, d, at('10:03'));
  assert.ok((await rows(d)).some((x) => x.status === 'pending'));
  const pause = await change('rule-bullpen', 'today', at('10:04'));
  assert.equal(pause.view.items!.find((x) => x.kind === 'rule-bullpen')?.resumeOn, shiftDateKey(base, 1));
  await addGame(d, at('10:05'));
  await run(d, at('10:18'));
  assert.equal((await chat(d)).length, 1);
  assert.ok((await rows(d)).some((x) => x.kind === 'rule-game' && x.status === 'sent'));
  assert.equal((await read(at('09:06', 1))).items!.find((x) => x.kind === 'rule-bullpen')!.resumeOn, null);
  await run(d, at('09:10', 1));
  assert.equal((await chat(d)).length, 1);
  await bullpen(d, shiftDateKey(base, 1), 30, at('10:00', 1));
  await run(d, at('10:15', 1));
  assert.equal((await chat(d)).length, 2);
  assert.ok((await read(at('10:16', 1))).rules!.find((x) => x.id === 'game')!.on);
  assert.equal((await post(pause.request, at('10:18', 1))).ok, false);
  console.log('PASS pause pending comparison only, automatic resume, no catch-up, repeat preserved');
  const e = await seed();
  await change('rule-game', 'once');
  const held = await change('rule-game', 'week');
  assert.equal(held.view.items!.find((x) => x.kind === 'rule-game')!.resumeOn, shiftDateKey(base, 7));
  await addGame(e, at('10:00'));
  await change('rule-game', 'resume', at('10:02'));
  await run(e, at('10:15'));
  assert.equal((await chat(e)).length, 0);
  await addGame(e, at('10:20'));
  await run(e, at('10:34'));
  assert.equal((await chat(e)).length, 1);
  const g = await seed();
  await change('rule-game', 'once');
  await addGame(g, at('10:00'));
  await raw.coachNudge.create({
    data: {
      userId: g,
      kind: 'workout-offer',
      eventKey: 'workout-offer:' + base,
      coach: 'ai',
      localDate: dbDate(base),
      timeZone: 'Asia/Seoul',
      dueAt: at('09:30'),
      sentAt: at('09:30'),
      expiresAt: at('19:00'),
      status: 'sent',
    },
  });
  await run(g, at('10:15'));
  assert.equal((await chat(g)).length, 0);
  assert.ok((await rows(g)).some((x) => x.reason === 'cap'));
  assert.ok((await read()).items!.find((x) => x.kind === 'rule-game')?.once);
  const h = await seed();
  await change('rule-game', 'once');
  await addGame(h, at('10:00'));
  const due = at('10:17');
  await planUser(raw, h, due);
  let failures = 0;
  await dispatchDue({
    db: raw,
    now: due,
    clock: () => due,
    push: async () => {
      failures++;
      return { ok: false as const, certain: true, why: 'test' };
    },
  });
  assert.equal(failures, 1);
  assert.equal(await raw.notification.count({ where: { userId: h } }), 1);
  assert.equal((await rows(h))[0].reason, 'inbox-only');
  assert.equal((await read()).rules!.find((x) => x.id === 'game')!.on, false);
  await run(h, at('10:31'));
  assert.equal((await chat(h)).length, 1);
  console.log('PASS blocked by earlier offer retains once, push failure after inbox does not duplicate');
  const f = await seed();
  await change('rule-game', 'once');
  await addGame(f, at('10:00'));
  await planUser(raw, f, at('10:02'));
  const count = pushed.length;
  await revokeCoachAi();
  await run(f, at('10:15'));
  assert.equal(pushed.length, count);
  assert.equal((await chat(f)).length, 0);
  assert.equal(await raw.notification.count({ where: { userId: f } }), 0);
  assert.equal(provider.requests.length, 0);
  console.log('PASS early resume, consent withdrawal, no live AI or push');
} finally {
  await closeDb();
}
process.exit(0);
