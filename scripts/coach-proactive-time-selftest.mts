/**
 * 코치 알림 시각(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 3 · 4절) — 순수 시험. 진짜 시계 · DB · AI 를 부르지 않는다.
 * 계정 시간대의 현지 날짜 · 시각 → UTC, 일광절약시간의 없는 시각 · 두 번 있는 시각은 건너뜀, 조용한 시간(기본 21:30–08:00), 현지 날짜 1회 · 최근 7일 상한.
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-proactive-time-selftest.mts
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
const T = (await import('@/lib/coach/proactive-time')) as typeof import('@/lib/coach/proactive-time');
const hm = (h: number, m = 0) => h * 60 + m;
const iso = (s: { ok: boolean; at?: Date; why?: string }) => (s.ok ? s.at!.toISOString() : `skip:${s.why}`);

/* 1) 현지 시각 → UTC */
for (const [date, min, tz, want] of [
  ['2026-12-11', hm(18), 'Asia/Seoul', '2026-12-11T09:00:00.000Z'],
  ['2026-12-11', hm(20, 30), 'Asia/Tokyo', '2026-12-11T11:30:00.000Z'],
  ['2026-07-01', hm(19), 'America/New_York', '2026-07-01T23:00:00.000Z'],
  ['2026-12-01', hm(19), 'America/New_York', '2026-12-02T00:00:00.000Z'],
  ['2026-03-08', hm(3, 30), 'America/New_York', '2026-03-08T07:30:00.000Z'],
  ['2026-03-08', hm(2, 30), 'America/New_York', 'skip:gap'],
  ['2026-11-01', hm(1, 30), 'America/New_York', 'skip:ambiguous'],
  ['2026-11-01', hm(8), 'America/New_York', '2026-11-01T13:00:00.000Z'],
  ['2026-03-08', hm(2, 30), 'America/Los_Angeles', 'skip:gap'],
  ['2026-03-08', hm(2, 30), 'Pacific/Honolulu', '2026-03-08T12:30:00.000Z'],
  ['2026-10-04', hm(2, 15), 'Australia/Lord_Howe', 'skip:gap'],
  ['2026-02-30', hm(18), 'Asia/Seoul', 'skip:invalid'],
  ['2026-12-11', hm(24), 'Asia/Seoul', 'skip:invalid'],
  ['2026-12-11', -1, 'Asia/Seoul', 'skip:invalid'],
  ['2026-12-11', hm(18), 'Mars/Olympus', 'skip:invalid'],
  ['12/11/2026', hm(18), 'Asia/Seoul', 'skip:invalid'],
] as const)
  check(iso(T.zonedToUtc(date, min, tz)) === want, `${tz} ${date} ${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} → ${want} — 지금 ${iso(T.zonedToUtc(date, min, tz))}`);

/* 2) UTC → 현지 날짜 · 분 · 요일 */
{
  const p = T.localPartsOf(new Date('2026-12-11T15:30:00Z'), 'Asia/Seoul');
  check(p.date === '2026-12-12' && p.minutes === 30 && p.weekday === 6, `서울 2026-12-11T15:30Z → 12-12 00:30 토 — ${JSON.stringify(p)}`);
  const q = T.localPartsOf(new Date('2026-11-01T06:30:00Z'), 'America/New_York');
  check(q.date === '2026-11-01' && q.minutes === hm(1, 30) && q.weekday === 0, `뉴욕 서머타임 끝난 날 두 번째 01:30 — ${JSON.stringify(q)}`);
}

/* 3) 조용한 시간 — 시작 포함 · 끝 제외, 자정을 넘는 창, 같으면 없음 */
{
  const q = T.DEFAULT_QUIET;
  check(q.start === hm(21, 30) && q.end === hm(8), '기본 조용한 시간 21:30–08:00');
  for (const [m, want] of [[hm(21, 30), true], [hm(23), true], [hm(0), true], [hm(7, 59), true], [hm(8), false], [hm(12), false], [hm(21, 29), false]] as const)
    check(T.inQuietHours(m, q) === want, `기본 조용한 시간 ${m}분 → ${want}`);
  check(T.inQuietHours(hm(13, 30), { start: hm(13), end: hm(14) }) && !T.inQuietHours(hm(14), { start: hm(13), end: hm(14) }), '자정을 넘지 않는 창');
  check(!T.inQuietHours(hm(3), { start: hm(9), end: hm(9) }), '시작 = 끝이면 조용한 시간 없음');
}

/* 4) 상한 — 현지 날짜 1회 · 최근 7일 3회(간단히: 7일 1회). 7일 경계는 정확히 7일 전 제외 */
{
  const tz = 'Asia/Seoul';
  const now = new Date('2026-12-11T10:00:00Z'); /* 서울 19:00 */
  const cap = { perDay: 1, perWeek: 3 };
  check(T.capsAllow([], now, tz, cap), '보낸 것이 없으면 됨');
  check(!T.capsAllow([new Date('2026-12-11T00:30:00Z')], now, tz, cap), '같은 현지 날짜(서울 09:30)에 이미 보냄 → 안 됨');
  check(T.capsAllow([new Date('2026-12-10T14:59:00Z')], now, tz, cap), '현지 전날 23:59 에 보냄 → 오늘은 됨');
  const three = [new Date('2026-12-05T10:00:01Z'), new Date('2026-12-07T10:00:00Z'), new Date('2026-12-09T10:00:00Z')];
  check(!T.capsAllow(three, now, tz, cap), '최근 7일 안 셋 → 안 됨');
  check(T.capsAllow([new Date('2026-12-04T10:00:00Z'), ...three.slice(1)], now, tz, cap), '정확히 7일 전은 창 밖 → 둘만 셈 → 됨');
  check(!T.capsAllow([new Date('2026-12-07T10:00:00Z')], now, tz, { perDay: 1, perWeek: 1 }), '간단히(7일 1회) — 나흘 전 하나 → 안 됨');
  /* 서머타임이 끝나는 25시간 날도 현지 날짜 하나 */
  check(!T.capsAllow([new Date('2026-11-01T05:30:00Z')], new Date('2026-11-01T06:30:00Z'), 'America/New_York', cap), '뉴욕 11-01 첫 01:30 에 보냄 → 두 번째 01:30 은 같은 날');
}

/* 5) 주 열쇠 — 현지 날짜의 월요일 */
check(T.mondayOf('2026-12-13') === '2026-12-07' && T.mondayOf('2026-12-14') === '2026-12-14' && T.mondayOf('2026-01-01') === '2025-12-29', 'mondayOf — 일요일은 그 주 월요일, 해를 넘김');

console.log(failures.length ? `\ncoach proactive time: ${failures.length} failed, ${passed} passed` : `\ncoach proactive time: ${passed} checks passed`);
process.exit(failures.length ? 1 : 0);
