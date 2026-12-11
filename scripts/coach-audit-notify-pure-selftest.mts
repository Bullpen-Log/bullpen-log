/**
 * 코치 알림 감사 보완(2026-12-11, COACH-AUDIT-FIX-DEC11 — docs/work-orders/coach-postrelease-audit-dec11.md 16 · 17 · 18 · 21 · 22) — 순수 시험.
 * 진짜 시계 · DB · 푸시 · AI 를 부르지 않는다. DB 길(15 · 20 · 22 · 23 · 24 · 28 · 17 동작 · 10 답)은 scripts/coach-audit-notify-db-selftest.mts.
 *  16 — 조용한 시간 시작이 일광절약시간과 겹치면 '실제로 처음 조용해지는 때'가 버릴 때(뉴욕 가을 · 봄, 서울 · 도쿄, 30분 바뀌는 로드하우 섬 · 45분 차 카트만두)
 *  17 — 습관 제안 확인은 보인 제안의 열쇠(요일 · 분 · 시간대)를 싣고, 확인한 습관은 직접 정한 시각과 따로 둔다(직접 정한 시각이 늘 이긴다)
 *  18 — 최분석 요약은 센 단위(운동한 날)로 말하고, 지문은 주를 담아 다음 주의 같은 숫자를 다른 사건으로 본다. 주소에 비교 날짜를 싣는다
 *  21 — 김강단 시작 알림은 그 현지 날짜의 자정에 끝난다(어제 운동을 오늘 '오늘 운동'으로 재촉하지 않는다) · 시간대를 바꿔도 상한은 계정 하나
 *  22 — 보낼 때 전이면 보내기 직전 판정이 '아직(not-due)' — 줄을 건드리지 않는다(final=false)
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-audit-notify-pure-selftest.mts
 */
const failures: string[] = [];
let passed = 0;
const check = (ok: unknown, what: string) => {
  if (ok) passed += 1;
  else {
    failures.push(what);
    console.log(`  ✗ ${what}`);
  }
};

const P = await import('@/lib/coach/proactive');
const NP = await import('@/lib/coach/notify-prefs');
const T = await import('@/lib/coach/proactive-time');
/* 새 순수 모듈(18) — 없으면 그 시험들만 실패로 센다 */
let CC: typeof import('@/lib/coach/choi-compare') | null = null;
try {
  CC = await import('@/lib/coach/choi-compare');
} catch (e) {
  check(false, `18: lib/coach/choi-compare 를 불러온다 — ${e instanceof Error ? e.message.split('\n')[0] : e}`);
}

type Prefs = import('@/lib/coach/notify-prefs').NotifyPrefs;
/* 이 보완이 더하는 순수 함수 — 고치기 전(RED)에는 없으므로 있을 때만 부른다 */
const normFp = (P as unknown as { normalizeChoiFingerprint?: (fp: string | null, rowDate: string) => string | null }).normalizeChoiFingerprint;
const effStart = (NP as unknown as { effectiveStart?: (p: Prefs, day: number) => number | null }).effectiveStart;
const es = (p: Prefs, day: number) => (effStart ? effStart(p, day) : 'missing');
const hm = (h: number, m = 0) => h * 60 + m;
const NY = 'America/New_York';
const iso = (d: Date) => d.toISOString();
const base = (over: Partial<Prefs> = {}): Prefs => {
  const p = NP.readNotifyPrefs(null);
  return { ...p, on: true, tz: NY, ...over, start: over.start ?? [...p.start], quiet: over.quiet ?? { ...p.quiet }, weekly: over.weekly ?? { ...p.weekly } };
};

/* ─────────── 16 · 조용한 시간과 일광절약시간 ─────────── */
const MIN = 60_000;
/** 정답 — 보낼 때부터 1분씩 훑어 처음 조용해지는 분(없으면 limit). quietStartAfter 와 따로 센다 */
function oracle(due: Date, tz: string, q: { start: number; end: number }, limit: Date): Date {
  for (let t = Math.floor(due.getTime() / MIN) * MIN + MIN; t < limit.getTime(); t += MIN) if (T.inQuietHours(T.localPartsOf(new Date(t), tz).minutes, q)) return new Date(t);
  return limit;
}
/** 박응원 이번 주 목표(버릴 때 여유 6시간) — achievedAt + 30분이 보낼 때 */
const parkWeek = (tz: string, quiet: { start: number; end: number }, achievedAt: string) =>
  P.parkWeekDecision({ prefs: base({ tz, quiet }), coach: 'park', weekStart: '2026-01-05', achieved: true, achievedAt: new Date(achievedAt), now: new Date(achievedAt) });
const GRACE_PARK = 360 * MIN;
{
  /* 뉴욕 가을(2026-11-01) — 01:30 이 두 번. 05:15Z(01:15 EDT)에 보낼 것은 05:30Z(첫 01:30)에 끝나야 한다(예전: 11:15Z) */
  const fall = parkWeek(NY, { start: hm(1, 30), end: hm(6) }, '2026-11-01T04:45:00Z');
  check(fall.ok && iso(fall.candidate.dueAt) === '2026-11-01T05:15:00.000Z', `16 뉴욕 가을: 보낼 때 05:15Z — ${fall.ok ? iso(fall.candidate.dueAt) : fall.block}`);
  check(fall.ok && iso(fall.candidate.expiresAt) === '2026-11-01T05:30:00.000Z', `16 뉴욕 가을: 처음 조용해지는 05:30Z 에 끝난다 — ${fall.ok ? iso(fall.candidate.expiresAt) : fall.block}`);
  /* 뉴욕 봄(2027-03-14) — 02:15 가 없음. 06:30Z(01:30 EST)에 보낼 것은 07:00Z(03:00 EDT — 그때 조용해짐)에 끝나야 한다(예전: 12:30Z) */
  const spring = parkWeek(NY, { start: hm(2, 15), end: hm(7) }, '2027-03-14T06:00:00Z');
  check(spring.ok && iso(spring.candidate.dueAt) === '2027-03-14T06:30:00.000Z', `16 뉴욕 봄: 보낼 때 06:30Z — ${spring.ok ? iso(spring.candidate.dueAt) : spring.block}`);
  check(spring.ok && iso(spring.candidate.expiresAt) === '2027-03-14T07:00:00.000Z', `16 뉴욕 봄: 시계가 건너뛰어 조용해지는 07:00Z 에 끝난다 — ${spring.ok ? iso(spring.candidate.expiresAt) : spring.block}`);

  /* 여러 시간대 · 바뀌는 날 — 버릴 때 = 정답(처음 조용해지는 분, 없으면 여유 끝) */
  const cases: [string, string, { start: number; end: number }, string][] = [
    ['서울(일광절약 없음) 21:00 → 기본 21:30', 'Asia/Seoul', { start: hm(21, 30), end: hm(8) }, '2026-12-16T11:30:00Z'],
    ['도쿄 20:00 → 22:00', 'Asia/Tokyo', { start: hm(22), end: hm(7) }, '2026-12-16T10:30:00Z'],
    ['카트만두(+05:45) 20:00 → 21:30', 'Asia/Kathmandu', { start: hm(21, 30), end: hm(6) }, '2026-12-16T13:45:00Z'],
    ['로드하우 섬 봄(2026-10-04 02:00→02:30, 30분) — 조용한 시작 02:10 이 없음', 'Australia/Lord_Howe', { start: hm(2, 10), end: hm(6) }, '2026-10-03T14:30:00Z'],
    ['로드하우 섬 가을(2027-04-04 02:00→01:30) — 조용한 시작 01:45 가 두 번', 'Australia/Lord_Howe', { start: hm(1, 45), end: hm(6) }, '2027-04-03T14:00:00Z'],
    ['뉴욕 봄 — 조용한 시작 02:30 이 없음(다음 날 02:30 은 여유 밖)', NY, { start: hm(2, 30), end: hm(7) }, '2027-03-14T06:00:00Z'],
    ['뉴욕 가을 — 조용한 시작 01:00 이 두 번, 보낼 때 00:40', NY, { start: hm(1), end: hm(6) }, '2026-11-01T04:10:00Z'],
    ['로스앤젤레스 봄(2026-03-08) — 조용한 시작 02:00(없음)', 'America/Los_Angeles', { start: hm(2), end: hm(8) }, '2026-03-08T09:00:00Z'],
  ];
  for (const [what, tz, quiet, achievedAt] of cases) {
    const d = parkWeek(tz, quiet, achievedAt);
    if (!d.ok) {
      check(false, `16 ${what}: 보낼 수 있는 때여야 한다 — ${d.block}`);
      continue;
    }
    const want = oracle(d.candidate.dueAt, tz, quiet, new Date(d.candidate.dueAt.getTime() + GRACE_PARK));
    check(iso(d.candidate.expiresAt) === iso(want), `16 ${what}: 버릴 때 = 처음 조용해지는 때 — ${iso(d.candidate.expiresAt)} (정답 ${iso(want)})`);
    check(!T.inQuietHours(T.localPartsOf(new Date(d.candidate.expiresAt.getTime() - MIN), tz).minutes, quiet), `16 ${what}: 버릴 때 1분 전은 조용한 시간이 아니다`);
  }
  /* 무작위에 가까운 훑기 — 바뀌는 날 앞뒤 하루, 15분마다 보낼 때 · 여러 조용한 시작(정답과 늘 같음) */
  const sweeps: [string, string][] = [
    [NY, '2026-11-01T00:00:00Z'],
    [NY, '2027-03-14T00:00:00Z'],
    ['Australia/Lord_Howe', '2026-10-03T08:00:00Z'],
    ['Australia/Lord_Howe', '2027-04-03T08:00:00Z'],
    ['Europe/London', '2026-10-25T00:00:00Z'],
  ];
  let swept = 0;
  const bad: string[] = [];
  for (const [tz, from] of sweeps)
    for (let k = 0; k < 24 * 4; k += 3)
      for (const qs of [hm(0, 30), hm(1), hm(1, 30), hm(2), hm(2, 15), hm(2, 30), hm(3)]) {
        const quiet = { start: qs, end: hm(7) };
        const at = new Date(new Date(from).getTime() + k * 15 * MIN);
        const d = parkWeek(tz, quiet, at.toISOString());
        if (!d.ok) continue;
        swept++;
        const want = oracle(d.candidate.dueAt, tz, quiet, new Date(d.candidate.dueAt.getTime() + GRACE_PARK));
        if (d.candidate.expiresAt.getTime() !== want.getTime()) bad.push(`${tz} ${iso(d.candidate.dueAt)} q${qs}: ${iso(d.candidate.expiresAt)}≠${iso(want)}`);
      }
  check(swept > 200 && bad.length === 0, `16 훑기: 바뀌는 날 앞뒤 ${swept}가지 모두 정답과 같다 — ${bad.slice(0, 4).join(' | ')}`);
}

/* ─────────── 21 · 김강단 시작 알림은 그 날짜의 자정까지 ─────────── */
{
  const startOn = (weekday: number, minute: number, over: Partial<Prefs> = {}) => {
    const p = base(over);
    p.start[weekday] = minute;
    return p;
  };
  const kang = (prefs: Prefs, now = '2026-12-16T12:00:00Z') =>
    P.kangStartDecision({ prefs, coach: 'kang', localDate: '2026-12-16', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: new Date(now) });
  /* 23:55 + 20분 = 다음 날 00:15 — 어제 운동을 오늘 재촉하게 되므로 정하지 않는다 */
  const late = kang(startOn(3, hm(23, 55), { quiet: { start: hm(1), end: hm(6) } }));
  check(!late.ok && late.block === 'next-day', `21 뉴욕 23:55 시작 + 20분이 자정을 넘으면 정하지 않는다(next-day) — ${late.ok ? iso(late.candidate.dueAt) : late.block}`);
  /* 23:30 + 20분 = 23:50 — 버릴 때는 자정(다음 날 00:00 = 05:00Z) */
  const edge = kang(startOn(3, hm(23, 30), { quiet: { start: hm(1), end: hm(6) } }));
  check(edge.ok && iso(edge.candidate.dueAt) === '2026-12-17T04:50:00.000Z' && iso(edge.candidate.expiresAt) === '2026-12-17T05:00:00.000Z', `21 뉴욕 23:30 시작: 버릴 때는 그 날짜의 자정 — ${edge.ok ? `${iso(edge.candidate.dueAt)} ${iso(edge.candidate.expiresAt)}` : edge.block}`);
  /* 조용한 시간이 없어도(시작 = 끝) 자정은 넘지 않는다 */
  const noQuiet = kang(startOn(3, hm(23), { quiet: { start: 0, end: 0 } }));
  check(noQuiet.ok && iso(noQuiet.candidate.expiresAt) === '2026-12-17T05:00:00.000Z', `21 조용한 시간 없음: 버릴 때는 자정 — ${noQuiet.ok ? iso(noQuiet.candidate.expiresAt) : noQuiet.block}`);
  /* 서울 · 도쿄도 같은 규칙 */
  const seoul = P.kangStartDecision({ prefs: startOn(3, hm(23, 50), { tz: 'Asia/Seoul', quiet: { start: hm(2), end: hm(6) } }), coach: 'kang', localDate: '2026-12-16', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: new Date('2026-12-16T00:00:00Z') });
  check(!seoul.ok && seoul.block === 'next-day', `21 서울 23:50 + 20분 → next-day — ${seoul.ok ? 'ok' : seoul.block}`);

  /* 이미 장부에 있는 옛 줄(버릴 때가 자정 뒤)도 보내기 직전에 날짜가 바뀌었으면 끝 */
  const row = { kind: 'kang-start' as const, coach: 'kang', localDate: '2026-12-16', timeZone: NY, dueAt: new Date('2026-12-17T04:55:00Z'), expiresAt: new Date('2026-12-17T06:55:00Z') };
  const v = P.dispatchVerdict({ row, prefs: startOn(3, hm(23, 35), { quiet: { start: hm(1), end: hm(6) } }), coachNow: 'kang', rights: true, hasPush: true, stillTrue: true, sent: [], generalPushToday: false, now: new Date('2026-12-17T05:05:00Z') });
  check(!v.send && v.block === 'expired' && v.final, `21 보내기 직전: 그 현지 날짜가 지났으면(00:05) 김강단 시작 알림은 expired — ${JSON.stringify(v)}`);
  const sameDay = P.dispatchVerdict({ row, prefs: startOn(3, hm(23, 35), { quiet: { start: hm(1), end: hm(6) } }), coachNow: 'kang', rights: true, hasPush: true, stillTrue: true, sent: [], generalPushToday: false, now: new Date('2026-12-17T04:56:00Z') });
  check(sameDay.send, `21 보내기 직전: 같은 날(23:56)이면 보낸다 — ${JSON.stringify(sameDay)}`);

  /* 상한은 계정 하나 — 시간대를 바꿔도 이미 보낸 순간(UTC)이 새 시간대의 같은 날 · 최근 7일에 센다 */
  const sentSeoul = [new Date('2026-12-16T15:00:00Z')]; // 서울 12-17 00:00 · 뉴욕 12-16 10:00
  check(!T.capsAllow(sentSeoul, new Date('2026-12-16T23:00:00Z'), NY, T.CAPS.normal), '21 상한: 서울에서 보낸 것이 뉴욕의 같은 현지 날짜면 하루 1회에 센다');
  check(!T.capsAllow([new Date('2026-12-11T01:00:00Z'), new Date('2026-12-13T01:00:00Z'), new Date('2026-12-15T01:00:00Z')], new Date('2026-12-17T23:00:00Z'), 'Asia/Tokyo', T.CAPS.normal), '21 상한: 다른 시간대에서 보낸 셋도 최근 7일 3회에 센다');
}

/* ─────────── 22 · 보낼 때 전이면 손대지 않음 ─────────── */
{
  const p = base();
  p.start[3] = hm(19);
  const row = { kind: 'kang-start' as const, coach: 'kang', localDate: '2026-12-16', timeZone: NY, dueAt: new Date('2026-12-17T01:20:00Z'), expiresAt: new Date('2026-12-17T02:20:00Z') };
  const v = P.dispatchVerdict({ row, prefs: p, coachNow: 'kang', rights: true, hasPush: true, stillTrue: true, sent: [], generalPushToday: false, now: new Date('2026-12-17T00:21:00Z') });
  check(!v.send && v.block === 'not-due' && v.final === false, `22 보내기 직전: 보낼 때 전이면 not-due · final=false(줄을 건드리지 않는다) — ${JSON.stringify(v)}`);
}

/* ─────────── 17 · 습관 제안 확인(보인 제안 열쇠) · 직접 정한 시각과 따로 ─────────── */
{
  const patch = NP.readNotifyPatch({ habit: 'confirm', habitKey: 'h:135@420~America/New_York' });
  check(!!patch && patch.habit === 'confirm' && patch.habitKey === 'h:135@420~America/New_York', `17 바꾸기: 확인에 보인 제안 열쇠(habitKey)를 싣는다 — ${JSON.stringify(patch)}`);
  check(NP.readNotifyPatch({ habitKey: 'h:1@420~UTC' }) === null, '17 바꾸기: 제안 열쇠만 따로 보내면 거절');
  check(NP.readNotifyPatch({ habit: 'confirm', habitKey: 3 }) === null && NP.readNotifyPatch({ habit: 'confirm', habitKey: 'x'.repeat(200) }) === null, '17 바꾸기: 열쇠는 짧은 글자만');

  const pick = { key: 'h:135@420', offerKey: 'h:135@420~America/New_York', days: [1, 3, 5], minute: hm(7) };
  const manual = base({ quiet: { start: hm(22), end: hm(6) } });
  manual.start[3] = hm(18); // 수요일은 사용자가 직접 18:00 으로 정함
  const ctx = (over: Partial<Parameters<typeof NP.applyNotifyPatch>[2]> = {}) => ({ today: '2026-12-16', toughOn: false, now: '2026-12-16T12:00:00.000Z', habitPick: pick, ...over });
  const ok = NP.applyNotifyPatch(manual, { habit: 'confirm', habitKey: pick.offerKey }, ctx());
  check(ok.ok && ok.prefs.start[3] === hm(18) && ok.prefs.start[1] === null && ok.prefs.start[5] === null, `17 확인: 직접 정한 시각(start)은 건드리지 않는다 — ${ok.ok ? JSON.stringify(ok.prefs.start) : ok.error}`);
  check(ok.ok && JSON.stringify(ok.prefs.habit.confirmed?.start) === JSON.stringify([null, hm(7), null, hm(7), null, hm(7), null]) && ok.prefs.habit.confirmed?.tz === NY, `17 확인: 습관 시각은 따로 둔다(요일 · 분 · 시간대) — ${ok.ok ? JSON.stringify(ok.prefs.habit.confirmed) : ''}`);
  check(ok.ok && es(ok.prefs, 3) === hm(18) && es(ok.prefs, 1) === hm(7) && es(ok.prefs, 0) === null, '17 시작 시각: 직접 정한 시각 → 확인한 습관 → 없음');
  const stale = NP.applyNotifyPatch(manual, { habit: 'confirm', habitKey: 'h:135@450~America/New_York' }, ctx());
  check(!stale.ok && stale.error === 'habit-stale', `17 확인: 보인 제안과 지금 제안이 다르면 habit-stale(새로 보고 다시 확인) — ${JSON.stringify(stale)}`);
  const gone = NP.applyNotifyPatch(manual, { habit: 'confirm', habitKey: pick.offerKey }, ctx({ habitPick: null }));
  check(!gone.ok && gone.error === 'habit-stale', '17 확인: 보인 제안이 사라졌으면 habit-stale');
  const legacy = NP.applyNotifyPatch(manual, { habit: 'confirm' }, ctx());
  check(legacy.ok && legacy.prefs.start[3] === hm(18) && legacy.prefs.habit.confirmed?.start[1] === hm(7), '17 옛 앱(열쇠 없음): 확인해도 직접 정한 시각은 덮지 않는다(습관 칸에만)');
  check(NP.applyNotifyPatch(manual, { habit: 'confirm' }, ctx({ habitPick: null })).ok === false, '17 옛 앱: 제안이 없으면 no-suggestion 그대로');
  if (ok.ok) {
    /* 습관 요일을 직접 지우면 그 요일은 습관도 끈다(사용자가 끌 수 있게) · 직접 정하면 직접 정한 시각이 이긴다 */
    const cleared = NP.applyNotifyPatch(ok.prefs, { start: { day: 1, minute: null } }, ctx());
    check(cleared.ok && es(cleared.prefs, 1) === null && es(cleared.prefs, 5) === hm(7), '17 직접 지우기: 그 요일의 습관도 꺼진다');
    const set = NP.applyNotifyPatch(ok.prefs, { start: { day: 5, minute: hm(6, 30) } }, ctx());
    check(set.ok && es(set.prefs, 5) === hm(6, 30) && set.prefs.habit.confirmed?.start[5] === hm(7), '17 직접 정하기: 직접 정한 시각이 이기고 습관 칸은 남는다');
    /* 저장 · 읽기 왕복 */
    const round = NP.readNotifyPrefs(NP.notifyJson(ok.prefs));
    check(JSON.stringify(round.habit.confirmed) === JSON.stringify(ok.prefs.habit.confirmed), '17 저장 · 읽기: 확인한 습관이 그대로');
    const broken = NP.readNotifyPrefs({ ...NP.notifyJson(ok.prefs), habit: { shown: null, taken: [], dismissed: [], confirmed: { start: [1, 2], tz: 'Mars/Base', at: 'x' } } });
    check(broken.habit.confirmed === null, '17 읽기: 망가진 습관 칸은 없음으로');
    /* 시간대가 바뀌면 그 습관은 쓰지 않는다(확인한 시간대에서만) */
    const moved = { ...ok.prefs, tz: 'Asia/Seoul' };
    check(es(moved, 1) === null && es(moved, 3) === hm(18), '17 시간대가 바뀌면 확인한 습관은 쉬고 직접 정한 시각만');
    /* 김강단 결정: 직접 정한 시각이 없는 날 습관 시각으로 · 계획 없는 날은 습관이 있어도 보내지 않는다 */
    const k = (localDate: string, planned = true) => P.kangStartDecision({ prefs: ok.prefs, coach: 'kang', localDate, planned, restSignal: false, started: false, replied: false, recentKang: [], now: new Date('2026-12-14T05:00:00Z') });
    const mon = k('2026-12-14');
    check(mon.ok && iso(mon.candidate.dueAt) === '2026-12-14T12:20:00.000Z', `17 김강단: 월요일은 습관 07:00 + 20분 — ${mon.ok ? iso(mon.candidate.dueAt) : mon.block}`);
    const wed = P.kangStartDecision({ prefs: ok.prefs, coach: 'kang', localDate: '2026-12-16', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: new Date('2026-12-16T05:00:00Z') });
    check(wed.ok && iso(wed.candidate.dueAt) === '2026-12-16T23:20:00.000Z', `17 김강단: 수요일은 직접 정한 18:00 + 20분 — ${wed.ok ? iso(wed.candidate.dueAt) : wed.block}`);
    const unplanned = k('2026-12-14', false);
    check(!unplanned.ok && unplanned.block === 'not-planned', '17 김강단: 계획 없는 날은 습관이 있어도 보내지 않는다');
  }
}

/* ─────────── 18 · 최분석 — 센 단위(날) · 주를 담은 지문 · 비교 날짜 주소 ─────────── */
{
  const choi = (localDate: string, thisWeek: number, lastWeek: number, lastFingerprint: string | null) =>
    P.choiEveningDecision({ prefs: base(), coach: 'choi', localDate, newToday: true, thisWeek, lastWeek, lastFingerprint, now: new Date(`${localDate}T12:00:00Z`) });
  const a = choi('2026-12-16', 2, 2, null);
  check(a.ok && a.candidate.fingerprint === 'train:2026-12-14:3:2:2', `18 지문: 그 주(월요일) · 요일 · 이번 주 · 지난주 — ${a.ok ? a.candidate.fingerprint : a.block}`);
  /* 다음 주 같은 요일에 같은 숫자 — 다른 사건(예전: 'unchanged' 로 막힘) */
  const b = choi('2026-12-23', 2, 2, a.ok ? (a.candidate.fingerprint ?? null) : null);
  check(b.ok && b.candidate.fingerprint === 'train:2026-12-21:3:2:2', `18 다음 주의 같은 숫자는 새 사건 — ${b.ok ? b.candidate.fingerprint : b.block}`);
  /* 같은 주 같은 숫자는 그대로 막는다 */
  const c = choi('2026-12-16', 2, 2, 'train:2026-12-14:3:2:2');
  check(!c.ok && c.block === 'unchanged', '18 같은 주 · 같은 숫자는 다시 안 보낸다');
  /* 옛 지문(주 없음)은 그 줄의 날짜로 주를 붙여 읽는다 — 배포 뒤 같은 주 같은 숫자를 다시 보내지 않게, 다른 주면 새 사건 */
  check(!!normFp && normFp('train:3:2:2', '2026-12-16') === 'train:2026-12-14:3:2:2', '18 옛 지문 → 그 줄의 주를 붙인 지문');
  check(!!normFp && normFp('train:2026-12-14:3:2:2', '2026-12-30') === 'train:2026-12-14:3:2:2', '18 새 지문은 그대로');
  check(!!normFp && normFp(null, '2026-12-16') === null, '18 지문 없음은 그대로');

  if (CC) {
    const cmp = CC.choiCompareOf('2026-12-16');
    check(cmp.from === '2026-12-14' && cmp.through === '2026-12-16' && cmp.cmpFrom === '2026-12-07' && cmp.cmpTo === '2026-12-09', `18 비교 기준: 이번 주 월~오늘 · 지난주 월~같은 요일 — ${JSON.stringify(cmp)}`);
    const link = CC.choiStatsLink('2026-12-16');
    check(
      link === '/records?cat=training&view=stats&date=2026-12-16&from=2026-12-14&cmpFrom=2026-12-07&cmpTo=2026-12-09&metric=days',
      `18 주소: 기록 통계 + 날짜 · 비교 기간 · 단위(옛 앱은 date · cat · view 만 읽는다) — ${link}`
    );
    const en = CC.choiDaysSummary('en', { weekday: 3, thisWeek: 2, lastWeek: 1 });
    const en1 = CC.choiDaysSummary('en', { weekday: 3, thisWeek: 1, lastWeek: 1 });
    const ko = CC.choiDaysSummary('ko', { weekday: 3, thisWeek: 2, lastWeek: 1 });
    const ja = CC.choiDaysSummary('ja', { weekday: 3, thisWeek: 2, lastWeek: 1 });
    check(/\bdays?\b/.test(en) && !/session|workout/i.test(en) && en.includes('2') && en.includes('1') && en.includes('Wednesday'), `18 영어: 날(day) 단위 — ${en}`);
    check(/\b1 day\b/.test(en1) && !/\b1 days\b/.test(en1), `18 영어: 하루는 단수 — ${en1}`);
    check(/일/.test(ko) && !/회/.test(ko) && ko.includes('수요일') && /2일/.test(ko) && /1일/.test(ko), `18 한국어: '…일' 단위(회 아님) — ${ko}`);
    check(/日/.test(ja) && !/回/.test(ja) && ja.includes('水曜日') && /2日/.test(ja) && /1日/.test(ja), `18 일본어: '…日' 단위(回 아님) — ${ja}`);
    check(![en, ko, ja].some((s) => /—/.test(s)), '18 요약 글에 줄표 없음');
  }
}

console.log(failures.length ? `coach audit notify pure: ${passed}개 통과, ${failures.length}개 실패` : `coach audit notify pure: ${passed} checks passed`);
process.exit(failures.length ? 1 : 0);
