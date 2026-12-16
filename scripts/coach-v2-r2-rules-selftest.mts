/**
 * COACH-V2-5000-R2 12번 — 코치에게 맡기기. 실제 정하기 · 보내기 · 설정 동작을 격리 DB · 지어낸 시계 · 가짜 푸시로 돌린다(실제 알림 0건).
 */
import * as H from './coach-v2-harness.mts';
import { makeLedger } from './coach-v2-ledger.mts';
process.env.COACH_RULES = 'on';
const { closeDb, dbDate, provider, raw, realPg } = H;
const { scenario, check, finish } = makeLedger('coach-v2-r2-rules-selftest', 'server-stub-model');
const { planUser } = await import('@/lib/coach/proactive-plan');
const { dispatchDue } = await import('@/lib/coach/proactive-send');
const N = await import('@/app/actions/coach-notify');
const { shiftDateKey } = await import('@/lib/pitch-stats');
const { weekdayOf } = await import('@/lib/coach/week');
const { revokeCoachAi } = await import('@/app/actions/coach-chat');
const { COACH_AI_CONSENT_V } = await import('@/lib/coach/ai-consent');
type Msg = { to: string; title: string; body: string; data: { link: string } };
const pushed: Msg[] = [];
const push = async (m: Msg[]) => { pushed.push(...m); return { ok: true as const, tickets: m.map((_, i) => ({ status: 'ok' as const, id: `t${pushed.length}-${i}` })) }; };
/** 지어낸 때 — 오늘(서울) 정오부터 */
const base = H.today;
const at = (hhmm: string, dayShift = 0) => new Date(`${shiftDateKey(base, dayShift)}T${hhmm}:00+09:00`);
const RealDate = Date;
/** 설정 동작은 new Date() 를 본다 — 그동안만 시계를 옮긴다 */
const atClock = async <T,>(t: Date, fn: () => Promise<T>): Promise<T> => {
  const skew = t.getTime() - RealDate.now();
  globalThis.Date = class extends RealDate { constructor(...a: unknown[]) { if (a.length) super(...(a as [string])); else super(RealDate.now() + skew); } static now() { return RealDate.now() + skew; } } as DateConstructor;
  try { return await fn(); } finally { globalThis.Date = RealDate; }
};
let dev = 0;
const seed = async (o: { on?: ('game' | 'bullpen')[]; tz?: string; lang?: string; style?: object; push?: boolean } = {}) => {
  const u = await H.seedAthlete({ style: o.style });
  if (o.push !== false) await raw.pushDevice.create({ data: { userId: u, token: `ExponentPushToken[r2-${++dev}]`, app: 'sinker' } as never });
  const set = (p: object) => atClock(at('09:00'), () => H.inLang(o.lang ?? 'ko', () => N.setCoachNotify(p)));
  await set({ on: true, tz: o.tz ?? 'Asia/Seoul' });
  for (const id of o.on ?? []) await set({ rule: { id, on: true } });
  return u;
};
const monday = shiftDateKey(base, -weekdayOf(base));
const gameDay = shiftDateKey(monday, 6);
const addGame = (u: string, when: Date, title = '연습경기 등판', date = gameDay) => raw.calendarEvent.create({ data: { userId: u, date: dbDate(date), title, time: '14:00', createdAt: when, updatedAt: when } });
const bullpen = (u: string, date: string, n: number, when: Date, type = '불펜') => raw.pitchLog.create({ data: { userId: u, date: dbDate(date), sessionType: type, pitchCount: n, intensity: 7, effortPct: 70, createdAt: when } });
const run = async (u: string, now: Date) => { await planUser(raw, u, now); return dispatchDue({ db: raw, now, push: push as never, clock: () => now }); };
const chat = async (u: string) => raw.coachMessage.findMany({ where: { userId: u, role: 'coach' }, orderBy: { createdAt: 'asc' } });
const rows = (u: string) => raw.coachNudge.findMany({ where: { userId: u, kind: { in: ['rule-game', 'rule-bullpen'] } } });
const slotsOf = async (u: string) => JSON.stringify((await raw.coachWeek.findFirstOrThrow({ where: { userId: u } })).slots);
const reset = () => { pushed.length = 0; };
let n = 1300;
const S = (family: Parameters<typeof scenario>[0]['family'], fixture: string, trigger: string, expected: string, fn: () => Promise<{ ok: boolean; actual?: unknown }>, o: { writes?: number; locale?: 'ko' | 'en' | 'ja'; id?: string } = {}) =>
  scenario({ id: o.id ?? `${family}-${++n}`, family, fixture, locale: o.locale ?? 'ko', trigger, expected, writes: o.writes ?? 0 }, async () => { reset(); return fn(); });

await S('NAV', 'a new account', '알림 설정 열기', 'the two new rules start off', async () => {
  await H.seedAthlete();
  const r = await N.loadCoachNotify();
  const v = r.ok ? r.view.rules : null;
  return { ok: JSON.stringify(v?.map((x) => [x.id, x.on])) === '[["weekly",false],["game",false],["bullpen",false]]', actual: v };
});
await S('PRIV', 'notifications off', '맡기기 켜기', 'refused until notifications and a time zone are confirmed', async () => {
  await H.seedAthlete();
  const r = await N.setCoachNotify({ rule: { id: 'game', on: true } });
  return { ok: !r.ok && r.code === 'needs-on', actual: r };
});
await S('PRIV', 'server switch off', '맡기기 켜기', 'refused and hidden', async () => {
  const u = await seed();
  delete process.env.COACH_RULES;
  const r = await N.setCoachNotify({ rule: { id: 'game', on: true } });
  const v = await N.loadCoachNotify();
  process.env.COACH_RULES = 'on';
  return { ok: !r.ok && v.ok && v.view.rules === undefined && !(await rows(u)).length, actual: r };
});
await S('CAL', 'rules off', '경기 추가', 'nothing is planned or sent', async () => {
  const u = await seed();
  await addGame(u, at('10:00'));
  const r = await run(u, at('10:20'));
  return { ok: !(await rows(u)).length && !pushed.length && !r.length, actual: r };
});
await S('CAL', 'game rule on; training is planned that day', '경기 추가', 'one private notice, one chat message with the facts, and no change to the plan', async () => {
  const u = await seed({ on: ['game'] });
  const plan = await slotsOf(u);
  await addGame(u, at('10:00'));
  const early = await run(u, at('10:05'));
  const r = await run(u, at('10:12'));
  const again = await run(u, at('10:22'));
  const c = await chat(u);
  const day = `${Number(gameDay.slice(5, 7))}월 ${Number(gameDay.slice(8))}일`;
  return { ok: !early.length && r.length === 1 && 'result' in r[0] && r[0].result === 'sent' && !again.length && pushed.length === 1 && !/경기|\d/.test(pushed[0].body) && pushed[0].data.link === '/coach-chat' && c.length === 1 && c[0].text.includes(day) && /60분/.test(c[0].text) && /바꾸지 않았/.test(c[0].text) && (await slotsOf(u)) === plan, actual: { early, r, again, pushed, text: c[0]?.text } };
}, { writes: 1 });
await S('CAL', 'the game was on the calendar before the rule was turned on', '규칙 켜기', 'old events do not trigger it', async () => {
  const u = await seed();
  await addGame(u, at('08:00'));
  await atClock(at('09:30'), () => N.setCoachNotify({ rule: { id: 'game', on: true } }));
  await run(u, at('10:12'));
  return { ok: !pushed.length && !(await chat(u)).length, actual: pushed };
});
await S('CAL', 'the coach plan already rests that day', '경기 추가', 'no conflict, no notice', async () => {
  const u = await seed({ on: ['game'] });
  const w = await raw.coachWeek.findFirstOrThrow({ where: { userId: u } });
  await raw.coachWeek.update({ where: { id: w.id }, data: { slots: (w.slots as { date: string }[]).map((s) => (s.date === gameDay ? { ...s, items: [{ kind: 'rest' }] } : s)) } });
  await addGame(u, at('10:00'));
  await run(u, at('10:12'));
  return { ok: !pushed.length, actual: pushed };
});
await S('CAL', 'the game is removed before the notice goes out', '경기 삭제', 'the waiting notice is dropped', async () => {
  const u = await seed({ on: ['game'] });
  const g = await addGame(u, at('10:00'));
  await planUser(raw, u, at('10:05'));
  await raw.calendarEvent.delete({ where: { id: g.id } });
  const r = await run(u, at('10:12'));
  return { ok: !pushed.length && !(await chat(u)).length && (await rows(u))[0]?.status === 'cancelled', actual: r };
});
await S('CAL', 'the game is edited again before the notice goes out', '시각 바꾸기', 'still one notice, after the last edit', async () => {
  const u = await seed({ on: ['game'] });
  const g = await addGame(u, at('10:00'));
  await planUser(raw, u, at('10:05'));
  await raw.calendarEvent.update({ where: { id: g.id }, data: { time: '16:00', updatedAt: at('10:08') } });
  await run(u, at('10:12'));
  const first = pushed.length;
  await run(u, at('10:19'));
  return { ok: first === 0 && pushed.length === 1, actual: { first, total: pushed.length } };
}, { writes: 1 });
await S('CAL', 'a game added at 23:00', '조용한 시간', 'held until quiet hours end, not lost', async () => {
  const u = await seed({ on: ['game'] });
  await addGame(u, at('23:00'));
  await run(u, at('23:12'));
  const night = pushed.length;
  await run(u, at('08:05', 1));
  return { ok: night === 0 && pushed.length === 1, actual: { night, total: pushed.length } };
}, { writes: 1 });
await S('FACT', 'bullpen rule on; 28 eight days ago', '불펜 30구 저장', 'the comparison is the app’s own arithmetic, with both records as evidence', async () => {
  const u = await seed({ on: ['bullpen'] });
  await bullpen(u, shiftDateKey(base, -8), 28, at('12:00', -8));
  const log = await bullpen(u, base, 30, at('11:00'));
  await run(u, at('11:12'));
  const c = (await chat(u))[0];
  const act = c?.act as { evidence?: { ref: { id: string } }[]; focus?: { id: string } } | undefined;
  return { ok: pushed.length === 1 && !/\d/.test(pushed[0].body) && /30구/.test(c?.text ?? '') && /2구/.test(c?.text ?? '') && act?.evidence?.length === 2 && act.focus?.id === log.id, actual: { pushed, text: c?.text } };
}, { writes: 1 });
await S('FACT', 'the first bullpen on record', '불펜 저장', 'nothing to compare, so silence', async () => {
  const u = await seed({ on: ['bullpen'] });
  await bullpen(u, base, 30, at('11:00'));
  await run(u, at('11:12'));
  return { ok: !pushed.length && !(await chat(u)).length, actual: pushed };
});
await S('FACT', 'catch play saved, bullpen rule on', '캐치볼 저장', 'a different type does not trigger it', async () => {
  const u = await seed({ on: ['bullpen'] });
  await bullpen(u, shiftDateKey(base, -8), 28, at('12:00', -8));
  await bullpen(u, base, 40, at('11:00'), '캐치볼');
  await run(u, at('11:12'));
  return { ok: !pushed.length, actual: pushed };
});
await S('FACT', 'the count is corrected before the notice goes out', '30구를 32구로', 'the message uses the corrected count', async () => {
  const u = await seed({ on: ['bullpen'] });
  await bullpen(u, shiftDateKey(base, -8), 28, at('12:00', -8));
  const log = await bullpen(u, base, 30, at('11:00'));
  await planUser(raw, u, at('11:05'));
  await raw.pitchLog.update({ where: { id: log.id }, data: { pitchCount: 32 } });
  await run(u, at('11:12'));
  const t = (await chat(u))[0]?.text ?? '';
  return { ok: /32구/.test(t) && /4구/.test(t) && !/30구/.test(t), actual: t };
}, { writes: 1 });
await S('PRIV', 'a waiting notice', '규칙 끄기 → 보내기', 'turning the rule off stops it at once', async () => {
  const u = await seed({ on: ['bullpen'] });
  await bullpen(u, shiftDateKey(base, -8), 28, at('12:00', -8));
  await bullpen(u, base, 30, at('11:00'));
  await planUser(raw, u, at('11:05'));
  const off = await atClock(at('11:06'), () => N.setCoachNotify({ rule: { id: 'bullpen', on: false } }));
  const status = (await rows(u))[0];
  await run(u, at('11:12'));
  return { ok: off.ok && status.status === 'cancelled' && status.reason === 'rule-off' && !pushed.length && !(await chat(u)).length, actual: status };
}, { id: 'PRIV-003' });
await S('PRIV', 'a waiting notice', 'AI 동의 거두기 → 보내기 → 다시 동의', 'no alert, no provider call, and agreeing again does not revive the rule', async () => {
  const u = await seed({ on: ['bullpen'] });
  await bullpen(u, shiftDateKey(base, -8), 28, at('12:00', -8));
  await bullpen(u, base, 30, at('11:00'));
  await planUser(raw, u, at('11:05'));
  provider.reset();
  await revokeCoachAi();
  await run(u, at('11:12'));
  const after = { pushed: pushed.length, chat: (await chat(u)).length };
  await raw.analysisConsent.create({ data: { userId: u, purpose: 'coachAi', version: `${COACH_AI_CONSENT_V}/ko`, source: 'test' } });
  await bullpen(u, base, 33, at('12:00'));
  await run(u, at('12:12'));
  const v = await atClock(at('12:15'), () => N.loadCoachNotify());
  const rule = v.ok ? v.view.rules?.find((x) => x.id === 'bullpen') : null;
  return { ok: after.pushed === 0 && after.chat === 0 && pushed.length === 0 && provider.requests.length === 0 && rule?.on === false && rule.stale === true, actual: { after, rule } };
});
await S('PRIV', 'two athletes, one with the rule on', 'B가 불펜 저장', 'A hears nothing about B', async () => {
  const a = await seed({ on: ['bullpen', 'game'] });
  const b = await seed();
  await bullpen(b, shiftDateKey(base, -8), 28, at('12:00', -8));
  await bullpen(b, base, 30, at('11:00'));
  await addGame(b, at('11:00'));
  await run(a, at('11:12'));
  await run(b, at('11:12'));
  return { ok: !pushed.length && !(await chat(a)).length && !(await chat(b)).length, actual: pushed };
});
await S('ERR', 'two workers at the same minute', '크론 둘', 'one message and one push', async () => {
  const u = await seed({ on: ['bullpen'] });
  await bullpen(u, shiftDateKey(base, -8), 28, at('12:00', -8));
  await bullpen(u, base, 30, at('11:00'));
  const now = at('11:12');
  await Promise.all([planUser(raw, u, now), planUser(raw, u, now)]);
  await Promise.all([1, 2].map(() => dispatchDue({ db: raw, now, push: push as never, clock: () => now })));
  return { ok: pushed.length === 1 && (await chat(u)).length === 1, actual: { pushed: pushed.length, chat: (await chat(u)).length } };
}, { writes: 1 });
await S('ERR', 'game and bullpen on the same day', '하루 상한', 'one personal notice that day, the other is not sent', async () => {
  const u = await seed({ on: ['bullpen', 'game'] });
  await bullpen(u, shiftDateKey(base, -8), 28, at('12:00', -8));
  await bullpen(u, base, 30, at('11:00'));
  await addGame(u, at('11:30'));
  await run(u, at('11:12'));
  await run(u, at('11:42'));
  return { ok: pushed.length === 1 && (await chat(u)).length === 1, actual: pushed.length };
}, { writes: 1 });
await S('ERR', 'the push provider rejects the first try', '다시 보내기', 'the chat message is not repeated', async () => {
  const u = await seed({ on: ['bullpen'] });
  await bullpen(u, shiftDateKey(base, -8), 28, at('12:00', -8));
  await bullpen(u, base, 30, at('11:00'));
  await planUser(raw, u, at('11:12'));
  const t1 = at('11:12'), t2 = at('11:22');
  await dispatchDue({ db: raw, now: t1, clock: () => t1, push: (async () => ({ ok: false, certain: true, why: 'http-429', retryable: true })) as never });
  await dispatchDue({ db: raw, now: t2, clock: () => t2, push: push as never });
  return { ok: (await chat(u)).length === 1 && pushed.length === 1, actual: { chat: (await chat(u)).length, pushed: pushed.length } };
}, { writes: 1 });
await S('ERR', 'New York, the repeated hour in November', '같은 시각 두 번', 'at most one notice', async () => {
  const u = await seed({ on: ['bullpen'], tz: 'America/New_York' });
  await raw.coachProfile.update({ where: { userId: u }, data: { notify: { ...((await raw.coachProfile.findUniqueOrThrow({ where: { userId: u } })).notify as object), quiet: { start: 180, end: 181 }, rules: { weeklyOff: false, bullpen: { at: '2027-11-01T00:00:00Z', grant: ((await raw.coachProfile.findUniqueOrThrow({ where: { userId: u } })).notify as { rules: { bullpen: { grant: string } } }).rules.bullpen.grant }, game: null } } } });
  await bullpen(u, '2027-10-30', 28, new Date('2027-10-30T16:00:00Z'));
  await bullpen(u, '2027-11-07', 30, new Date('2027-11-07T05:20:00Z'));
  for (const t of ['2027-11-07T05:31:00Z', '2027-11-07T05:40:00Z', '2027-11-07T06:31:00Z', '2027-11-07T06:40:00Z']) await run(u, new Date(t));
  return { ok: pushed.length === 1 && (await chat(u)).length === 1, actual: pushed.length };
}, { writes: 1, id: 'ERR-004' });
await S('NAV', 'weekly summary turned off on its own', '주간 요약 끄기', 'only the weekly summary stops', async () => {
  const u = await seed({ on: ['bullpen'] });
  const r = await atClock(at('09:10'), () => N.setCoachNotify({ rule: { id: 'weekly', on: false } }));
  const v = r.ok ? r.view : null;
  const day = new Date(`${base}T12:00:00Z`).getUTCDay();
  await atClock(at('09:11'), () => N.setCoachNotify({ weekly: { day, minute: 18 * 60 } }));
  await bullpen(u, base, 30, at('11:00'));
  await planUser(raw, u, at('18:01'));
  const weekly = await raw.coachNudge.findMany({ where: { userId: u, kind: 'weekly', status: 'pending' } });
  return { ok: v?.on === true && v.rules?.find((x) => x.id === 'weekly')?.on === false && v.rules.find((x) => x.id === 'bullpen')?.on === true && !weekly.length, actual: { rules: v?.rules, weekly } };
});
for (const [lang, casual] of [['ko', true], ['en', false], ['en', true], ['ja', false], ['ja', true]] as const)
  await S('LOC', `${casual ? 'casual' : 'polite'} style`, '경기 충돌 알림', 'the notice and the chat message use the account language', async () => {
    const u = await seed({ on: ['game'], lang, style: { coach: 'ai', speech: { ai: casual ? 'casual' : 'polite' } } });
    await addGame(u, at('10:00'), '경기');
    await run(u, at('10:12'));
    const t = (await chat(u))[0]?.text ?? '';
    const ok = lang === 'ko' ? /[가-힣]/.test(t) && (casual ? /있어\./.test(t) : /있어요/.test(t)) : !/[가-힣]/.test(t + (pushed[0]?.body ?? '')) && t.length > 20;
    return { ok, actual: { t, push: pushed[0]?.body } };
  }, { locale: lang, writes: 1 });
check(provider.requests.length === 0, 'no model call from any rule');
await closeDb();
finish(`${realPg ? 'isolated PostgreSQL' : 'isolated PGlite'}, synthetic clock, fake push — nothing was delivered`);
