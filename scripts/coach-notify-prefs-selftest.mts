/**
 * 코치 시간 알림 설정(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 4절) — 순수 시험.
 * 기본은 꺼짐 · 조용한 시간 21:30–08:00 · 주간 리뷰 일요일 18:00 · 저녁 돌아보기 20:30 · 잠금 화면은 일반 문장. 바꾸기는 허용 목록(모르는 칸 · 값이면 아무것도 안 바꿈).
 * 거친 알림 문구는 따로 확인한 때만(강한 표현 동의만으로 켜지지 않는다).
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-notify-prefs-selftest.mts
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
const N = (await import('@/lib/coach/notify-prefs')) as typeof import('@/lib/coach/notify-prefs');

/* 1) 기본값 · 망가진 저장값 */
{
  const d = N.readNotifyPrefs(null);
  check(d.on === false && d.tz === null && d.locale === null, '기본: 꺼짐 · 시간대 없음 · 언어 없음');
  check(d.quiet.start === 1290 && d.quiet.end === 480, '기본 조용한 시간 21:30–08:00');
  check(d.weekly.day === 0 && d.weekly.minute === 1080 && d.evening === 1230, '기본 주간 리뷰 일요일 18:00 · 저녁 20:30');
  check(d.mode === 'normal' && d.preview === 'private' && d.roughPush === null && d.pausedUntil === null, '기본: 보통 상한 · 잠금 화면 일반 문장 · 거친 문구 꺼짐 · 쉬기 없음');
  check(d.start.length === 7 && d.start.every((x) => x === null), '기본: 운동 시작 시각 없음(요일 7칸)');
  check(N.readNotifyPrefs({ v: 99, on: true }).on === false, '모르는 판이면 기본(꺼짐)');
  const mixed = N.readNotifyPrefs({ v: 1, on: true, tz: 'Mars/Base', quiet: { start: 5000, end: -2 }, mode: 'loud', locale: 'fr', start: [600, 'x', null, 99999, 420, null, 1260], evening: 1230 });
  check(mixed.on === true && mixed.tz === null && mixed.quiet.start === 1290 && mixed.quiet.end === 480 && mixed.mode === 'normal' && mixed.locale === null, '망가진 칸은 그 칸만 기본(켬은 지킴)');
  check(JSON.stringify(mixed.start) === JSON.stringify([600, null, null, null, 420, null, 1260]), '시작 시각은 0~1439 분만');
  const round = N.readNotifyPrefs(N.notifyJson({ ...d, on: true, tz: 'America/New_York', locale: 'en', start: [null, 1140, 1140, null, 1140, null, null] }));
  check(round.on && round.tz === 'America/New_York' && round.locale === 'en' && round.start[1] === 1140, '저장 모양으로 쓰고 다시 읽으면 같음');
}

/* 2) 바꾸기 허용 목록 */
{
  const r = (x: unknown) => N.readNotifyPatch(x);
  check(r({ on: true, tz: 'Asia/Seoul' }) !== null, '켜기 + 확인한 시간대');
  check(r({ on: true }) !== null, '켜기만');
  check(r({ tz: 'Nowhere/City' }) === null, '모르는 시간대 → 거절');
  check(r({ on: 'yes' }) === null, '켜기는 참 · 거짓만');
  check(r({ evil: 1 }) === null && r({}) === null && r(null) === null && r([]) === null, '모르는 칸 · 빈 바꾸기 · 배열 → 거절');
  check(r({ quiet: { start: 1290, end: 480 } }) !== null && r({ quiet: { start: 1440, end: 0 } }) === null, '조용한 시간 0~1439 분');
  check(r({ start: { day: 3, minute: 1140 } }) !== null && r({ start: { day: 7, minute: 1140 } }) === null && r({ start: { day: 3, minute: null } }) !== null, '요일 하나의 시작 시각(0 일 ~ 6 토, 지우기는 null)');
  check(r({ weekly: { day: 0, minute: 1080 } }) !== null && r({ weekly: { day: 0, minute: 1500 } }) === null, '주간 리뷰 요일 · 시각');
  check(r({ evening: 1230 }) !== null && r({ evening: -5 }) === null, '저녁 돌아보기 시각');
  check(r({ mode: 'brief' }) !== null && r({ mode: 'loud' }) === null, '상한: 보통 · 간단히');
  check(r({ preview: 'summary' }) !== null && r({ preview: 'full' }) === null, '잠금 화면: 일반 문장 · 요약 숫자');
  check(r({ pause: 'week' }) !== null && r({ pause: 'off' }) !== null && r({ pause: 'year' }) === null, '일주일 쉬기 · 쉬기 끝');
  check(r({ roughPush: true, roughAck: N.ROUGH_PUSH_V }) !== null && r({ roughPush: true }) === null && r({ roughPush: true, roughAck: 0 }) === null && r({ roughPush: false }) !== null, '거친 알림 문구 켜기는 지금 판의 확인이 있어야(끄기는 그냥)');
  check(r({ habit: 'confirm' }) !== null && r({ habit: 'dismiss' }) !== null && r({ habit: 'maybe' }) === null, '습관 시각 제안: 받기 · 넘기기');
}

/* 3) 바꾸기 적용 — 시간대가 없으면 켜지 않음, 쉬기는 계정 시간대의 현지 날짜, 거친 문구는 김강단 강한 표현이 켜진 때만 */
{
  const d = N.readNotifyPrefs(null);
  const ctx = { today: '2026-12-11', toughOn: true, now: '2026-12-11T10:00:00.000Z' };
  const on = N.applyNotifyPatch(d, { on: true }, ctx);
  check(!on.ok && on.error === 'needs-tz', '시간대 없이 켜면 거절(확인한 시간대가 먼저)');
  const tzOn = N.applyNotifyPatch(d, { on: true, tz: 'Asia/Tokyo' }, ctx);
  check(tzOn.ok && tzOn.prefs.on && tzOn.prefs.tz === 'Asia/Tokyo', '확인한 시간대와 함께 켬');
  const paused = N.applyNotifyPatch(tzOn.ok ? tzOn.prefs : d, { pause: 'week' }, ctx);
  check(paused.ok && paused.prefs.pausedUntil === '2026-12-17', '일주일 쉬기 — 오늘부터 7일째 날까지(12-11 ~ 12-17)');
  const resumed = N.applyNotifyPatch(paused.ok ? paused.prefs : d, { pause: 'off' }, ctx);
  check(resumed.ok && resumed.prefs.pausedUntil === null, '쉬기 끝');
  const rough = N.applyNotifyPatch(d, { roughPush: true, roughAck: N.ROUGH_PUSH_V }, { ...ctx, toughOn: false });
  check(!rough.ok && rough.error === 'needs-tough', '김강단 강한 표현이 꺼져 있으면 거친 알림 문구를 켜지 않음');
  const roughOk = N.applyNotifyPatch(d, { roughPush: true, roughAck: N.ROUGH_PUSH_V }, ctx);
  check(roughOk.ok && roughOk.prefs.roughPush?.v === N.ROUGH_PUSH_V && roughOk.prefs.roughPush.at === ctx.now, '확인하면 판 · 때를 남김');
  const day = N.applyNotifyPatch(d, { start: { day: 2, minute: 1140 } }, ctx);
  check(day.ok && day.prefs.start[2] === 1140 && day.prefs.start.filter((x) => x !== null).length === 1, '요일 하나만 바꿈');
  check(N.isPaused({ ...d, pausedUntil: '2026-12-17' }, '2026-12-17') && !N.isPaused({ ...d, pausedUntil: '2026-12-17' }, '2026-12-18'), '쉬기는 그 날까지 포함');
  check(N.effectiveRoughPush({ ...d, roughPush: { v: N.ROUGH_PUSH_V, at: ctx.now } }, false) === false && N.effectiveRoughPush({ ...d, roughPush: { v: N.ROUGH_PUSH_V, at: ctx.now } }, true) === true, '거친 알림 문구는 지금 강한 표현이 켜진 때만 효력(보내기 직전에 다시 봄)');
  check(N.effectiveRoughPush({ ...d, roughPush: { v: N.ROUGH_PUSH_V - 1, at: ctx.now } }, true) === false, '옛 판의 확인은 효력 없음');
}

console.log(failures.length ? `\ncoach notify prefs: ${failures.length} failed, ${passed} passed` : `\ncoach notify prefs: ${passed} checks passed`);
process.exit(failures.length ? 1 : 0);
