/**
 * 코치가 먼저 보내는 시간 알림 — 순수 결정 · 글 시험(2026-12-11, docs/work-orders/coach-final-dec11.md 5절 · docs/designs/2026-12-11-coach-proactive-notifications.md).
 * 진짜 시계 · DB · 푸시 · AI 를 부르지 않는다. DB 길(장부 · 정하기 · 보내기 · 크론 · 마이그레이션)은 scripts/coach-notify-db-selftest.mts.
 * 다루는 것: 네 코치의 보내는 날 · 조용한 날(김강단 시작 + 20분 · 박응원 완료 + 30분 · 최분석 저녁 · 주간 리뷰), 현지 날짜 · 일광절약시간 · 자정 넘김 ·
 * 조용한 시간 · 버릴 때, 보내기 직전 판정(끔 · 쉬기 · 코치 바뀜 · 권리 · 기기 없음 · 같은 날 일반 알림 · 상한), 습관 시각 제안, 기존 먼저 말 걸기의
 * 격식체 · 언어별 푸시 글과 대화 글, 주간 리뷰 글(격식체 · '못 했다' 없음), 알림 길이 생성 AI 모듈에 닿지 않음(가져오기 그래프).
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-proactive-selftest.mts
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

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
const C = await import('@/lib/coach/proactive-copy');
const H = await import('@/lib/coach/habit');
const N = await import('@/lib/coach/nudge');
const R = await import('@/lib/coach/review');
const NAMES = await import('@/lib/coach/names');
const { hasHealthWords } = await import('@/lib/coach/goal');

type Prefs = import('@/lib/coach/notify-prefs').NotifyPrefs;
const hm = (h: number, m = 0) => h * 60 + m;
const NY = 'America/New_York';
const base = (over: Partial<Prefs> = {}): Prefs => {
  const p = NP.readNotifyPrefs(null);
  return { ...p, on: true, tz: NY, ...over, start: over.start ?? [...p.start], quiet: over.quiet ?? { ...p.quiet }, weekly: over.weekly ?? { ...p.weekly } };
};
const startOn = (weekday: number, minute: number | null, over: Partial<Prefs> = {}) => {
  const p = base(over);
  p.start[weekday] = minute;
  return p;
};
const iso = (d: Date) => d.toISOString();
const NOW = new Date('2026-12-16T12:00:00Z'); // 수요일 07:00 뉴욕

/* ─── 1) 김강단 시작 알림 ─── */
{
  const kang = (over: Partial<Parameters<typeof P.kangStartDecision>[0]> = {}) =>
    P.kangStartDecision({ prefs: startOn(3, hm(19)), coach: 'kang', localDate: '2026-12-16', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: NOW, ...over });
  const ok = kang();
  check(ok.ok && ok.candidate.eventKey === 'kang-start:2026-12-16' && ok.candidate.localDate === '2026-12-16' && ok.candidate.timeZone === NY, '김강단: 운동하기로 한 날 · 사건 열쇠는 그 현지 날짜');
  check(ok.ok && iso(ok.candidate.dueAt) === '2026-12-17T00:20:00.000Z', `김강단: 정한 시각 19:00(뉴욕) + 20분 = 00:20Z — ${ok.ok ? iso(ok.candidate.dueAt) : ''}`);
  check(ok.ok && iso(ok.candidate.expiresAt) === '2026-12-17T02:20:00.000Z', `김강단: 버릴 때는 2시간 뒤(조용한 시간 21:30 전) — ${ok.ok ? iso(ok.candidate.expiresAt) : ''}`);
  const blocks: [string, ReturnType<typeof kang>, string][] = [
    ['다른 코치', kang({ coach: 'park' }), 'other-coach'],
    ['계획 없는 날', kang({ planned: false }), 'not-planned'],
    ['쉬는 · 통증 신호', kang({ restSignal: true }), 'rest-signal'],
    ['이미 시작 · 완료 기록', kang({ started: true }), 'started'],
    ["'이미 했음 · 오늘 건너뛰기'", kang({ replied: true }), 'replied'],
    ['시작 시각 없음', kang({ prefs: base() }), 'no-start-time'],
    ['끔', kang({ prefs: startOn(3, hm(19), { on: false }) }), 'off'],
    ['시간대 없음', kang({ prefs: startOn(3, hm(19), { tz: null }) }), 'no-tz'],
    ['일주일 쉬기', kang({ prefs: startOn(3, hm(19), { pausedUntil: '2026-12-20' }) }), 'paused'],
    ['보낼 때가 조용한 시간(21:20 + 20분)', kang({ prefs: startOn(3, hm(21, 20)) }), 'quiet'],
    ['이미 버릴 때를 넘김', kang({ now: new Date('2026-12-17T02:20:00Z') }), 'late'],
    [
      '두 번 연속 시작 · 응답 없음 → 7일 쉼',
      kang({ recentKang: [{ localDate: '2026-12-15', followed: false }, { localDate: '2026-12-14', followed: false }] }),
      'kang-rest',
    ],
  ];
  for (const [what, d, want] of blocks) check(!d.ok && d.block === want, `김강단 막힘: ${what} → ${want} — ${d.ok ? 'ok' : d.block}`);
  check(kang({ recentKang: [{ localDate: '2026-12-15', followed: true }, { localDate: '2026-12-14', followed: false }] }).ok, '김강단: 둘 중 하나라도 시작 · 응답이 있었으면 쉬지 않는다');
  check(kang({ recentKang: [{ localDate: '2026-12-08', followed: false }, { localDate: '2026-12-07', followed: false }] }).ok, '김강단: 7일이 지나면 다시 보낸다');
  /*
   * 자정 넘김(2026-12-11 감사 21 · 결정 D21) — 23:50 시작 + 20분 = 다음 날 00:10 이면 어제 운동을 오늘 '오늘 운동'으로 재촉하게 되므로 정하지 않는다.
   * 23:30 시작 + 20분 = 23:50 이면 보내되 버릴 때는 그 날짜의 자정(뉴욕 00:00 = 05:00Z — 조용한 시간 01:00 보다 먼저). 더 많은 경우는 coach-audit-notify-pure 시험
   */
  const late = kang({ prefs: startOn(3, hm(23, 50), { quiet: { start: hm(1), end: hm(6) } }) });
  check(!late.ok && late.block === 'next-day', `김강단: 시작 + 20분이 자정을 넘으면 정하지 않는다(next-day) — ${late.ok ? iso(late.candidate.dueAt) : late.block}`);
  const edge = kang({ prefs: startOn(3, hm(23, 30), { quiet: { start: hm(1), end: hm(6) } }) });
  check(
    edge.ok && edge.candidate.eventKey === 'kang-start:2026-12-16' && edge.candidate.localDate === '2026-12-16' && iso(edge.candidate.dueAt) === '2026-12-17T04:50:00.000Z' && iso(edge.candidate.expiresAt) === '2026-12-17T05:00:00.000Z',
    `김강단: 23:30 시작 — 그 운동의 날짜 · 버릴 때는 그 날짜의 자정 — ${edge.ok ? `${iso(edge.candidate.dueAt)} ${iso(edge.candidate.expiresAt)}` : edge.block}`
  );
  /* 일광절약시간 — 없는 시각 · 두 번 있는 시각은 그날 건너뛴다 */
  const gap = P.kangStartDecision({ prefs: startOn(0, hm(2, 30)), coach: 'kang', localDate: '2027-03-14', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: new Date('2027-03-14T05:00:00Z') });
  check(!gap.ok && gap.block === 'time-gap', `일광절약시간 시작(뉴욕 2027-03-14 02:30 없음) → time-gap — ${gap.ok ? 'ok' : gap.block}`);
  const amb = P.kangStartDecision({ prefs: startOn(0, hm(1, 30), { quiet: { start: hm(23), end: hm(0) } }), coach: 'kang', localDate: '2026-11-01', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: new Date('2026-11-01T04:00:00Z') });
  check(!amb.ok && amb.block === 'time-ambiguous', `일광절약시간 끝(뉴욕 2026-11-01 01:30 두 번) → time-ambiguous — ${amb.ok ? 'ok' : amb.block}`);
  /* 서머타임 다음 날은 UTC 가 한 시간 당겨진다 */
  const summer = P.kangStartDecision({ prefs: startOn(1, hm(19)), coach: 'kang', localDate: '2027-03-15', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: new Date('2027-03-15T12:00:00Z') });
  check(summer.ok && iso(summer.candidate.dueAt) === '2027-03-15T23:20:00.000Z', `서머타임 뒤 19:00(EDT) + 20분 = 23:20Z — ${summer.ok ? iso(summer.candidate.dueAt) : summer.block}`);
  /* 다른 시간대 — 같은 계산(한국 · 일본) */
  const seoul = P.kangStartDecision({ prefs: startOn(3, hm(7), { tz: 'Asia/Seoul' }), coach: 'kang', localDate: '2026-12-16', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: new Date('2026-12-15T20:00:00Z') });
  check(!seoul.ok && seoul.block === 'quiet', '서울 07:00 + 20분 = 07:20 은 기본 조용한 시간(08:00 까지) 안 → 보내지 않는다(다음 아침으로 미루지 않음)');
  const tokyo = P.kangStartDecision({ prefs: startOn(3, hm(18), { tz: 'Asia/Tokyo' }), coach: 'kang', localDate: '2026-12-16', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: new Date('2026-12-16T00:00:00Z') });
  check(tokyo.ok && iso(tokyo.candidate.dueAt) === '2026-12-16T09:20:00.000Z', '도쿄 18:00 + 20분 = 09:20Z');
}

/* ─── 2) 박응원 — 완료 30분 뒤(크론이 본 때가 아니라 기록의 완료 시각) ─── */
{
  const done = new Date('2026-12-16T23:00:00Z'); // 18:00 뉴욕
  const ret = (over: Partial<Parameters<typeof P.parkReturnDecision>[0]> = {}) =>
    P.parkReturnDecision({ prefs: base(), coach: 'park', sessionId: 's1', completedAt: done, gapDays: 9, now: new Date('2026-12-16T23:10:00Z'), ...over });
  const r = ret();
  check(r.ok && r.candidate.eventKey === 'park-return:s1' && iso(r.candidate.dueAt) === '2026-12-16T23:30:00.000Z' && r.candidate.localDate === '2026-12-16', '박응원 다시 시작: 완료 + 30분 · 세션 열쇠');
  check(!ret({ gapDays: 6 }).ok && (ret({ gapDays: 6 }) as { block: string }).block === 'no-gap', '박응원: 공백 7일 미만은 다시 시작이 아니다');
  check(!ret({ gapDays: null }).ok && (ret({ gapDays: null }) as { block: string }).block === 'no-gap', '박응원: 앞선 기록이 없으면(첫 운동) 다시 시작이 아니다');
  check(!ret({ coach: 'kang' }).ok && (ret({ coach: 'kang' }) as { block: string }).block === 'other-coach', '박응원: 다른 코치면 없음');
  const quiet = ret({ completedAt: new Date('2026-12-17T02:10:00Z') }); // 21:10 뉴욕 → 21:40
  check(!quiet.ok && quiet.block === 'quiet', '박응원: 완료 + 30분이 조용한 시간이면 보내지 않는다');
  const pausedDue = ret({ prefs: base({ pausedUntil: '2026-12-16' }) });
  check(!pausedDue.ok && pausedDue.block === 'paused', '박응원: 보낼 때의 현지 날짜가 쉬는 기간이면 막는다');
  const pausedAfter = ret({ prefs: base({ pausedUntil: '2026-12-15' }) });
  check(pausedAfter.ok, '박응원: 쉬기가 끝난 날이면 보낸다');
  const wk = P.parkWeekDecision({ prefs: base(), coach: 'park', weekStart: '2026-12-14', achieved: true, achievedAt: done, now: done });
  check(wk.ok && wk.candidate.eventKey === 'park-week:2026-12-14' && iso(wk.candidate.dueAt) === '2026-12-16T23:30:00.000Z', '박응원 이번 주 목표: 달성한 운동의 완료 + 30분 · 주 열쇠');
  const notYet = P.parkWeekDecision({ prefs: base(), coach: 'park', weekStart: '2026-12-14', achieved: false, achievedAt: new Date(0), now: done });
  check(!notYet.ok && notYet.block === 'not-achieved', '박응원: 아직 달성 안 함');
  const lateWeek = P.parkWeekDecision({ prefs: base(), coach: 'park', weekStart: '2026-12-14', achieved: true, achievedAt: done, now: new Date('2026-12-17T05:31:00Z') });
  check(!lateWeek.ok && lateWeek.block === 'late', '박응원: 늦게 온 사건(버릴 때 넘음)은 보내지 않는다');
}

/* ─── 3) 최분석 — 그날 저녁, 비교할 표본이 있고 숫자가 달라졌을 때만 ─── */
{
  const choi = (over: Partial<Parameters<typeof P.choiEveningDecision>[0]> = {}) =>
    P.choiEveningDecision({ prefs: base(), coach: 'choi', localDate: '2026-12-16', newToday: true, thisWeek: 2, lastWeek: 1, lastFingerprint: null, now: NOW, ...over });
  const c = choi();
  /* 지문은 그 주(월요일)까지 담는다 — 다음 주의 같은 숫자는 새 사건(2026-12-11 감사 18) */
  check(c.ok && iso(c.candidate.dueAt) === '2026-12-17T01:30:00.000Z' && c.candidate.fingerprint === 'train:2026-12-14:3:2:1', `최분석: 20:30(뉴욕) · 지문 — ${c.ok ? `${iso(c.candidate.dueAt)} ${c.candidate.fingerprint}` : c.block}`);
  check(c.ok && iso(c.candidate.expiresAt) === '2026-12-17T02:30:00.000Z', '최분석: 버릴 때는 1시간 뒤(조용한 시간 시작 21:30 과 같음)');
  const b = (over: Partial<Parameters<typeof P.choiEveningDecision>[0]>) => {
    const d = choi(over);
    return d.ok ? 'ok' : d.block;
  };
  check(b({ newToday: false }) === 'not-comparable', '최분석: 오늘 새 기록 없음 → 조용히');
  check(b({ lastWeek: 0 }) === 'not-comparable', '최분석: 지난주 같은 요일까지 표본 없음 → 조용히');
  check(b({ lastFingerprint: 'train:2026-12-14:3:2:1' }) === 'unchanged', '최분석: 같은 주 · 지난번 요약과 숫자가 같으면 다시 보내지 않는다');
  check(b({ lastFingerprint: 'train:2026-12-07:3:2:1' }) === 'ok', '최분석: 지난주의 같은 숫자는 다른 비교(새 사건)');
  check(b({ prefs: base({ evening: hm(22) }) }) === 'quiet', '최분석: 저녁 시각이 조용한 시간이면 보내지 않는다');
  check(b({ coach: 'ai' }) === 'other-coach', '최분석: 다른 코치면 없음');
}

/* ─── 4) 주간 리뷰 — 고른 요일 · 시각, 돌아보는 주에 기록 · 목표가 있을 때만 ─── */
{
  const sun = P.weeklyDecision({ prefs: base(), coach: 'ai', dueDate: '2026-12-20', hasRecordsOrGoal: true, now: new Date('2026-12-20T12:00:00Z') });
  check(sun.ok && sun.candidate.eventKey === 'weekly:2026-12-14' && iso(sun.candidate.dueAt) === '2026-12-20T23:00:00.000Z', '주간: 일요일 18:00(뉴욕) · 그 주(월 12-14)');
  const mon = P.weeklyDecision({ prefs: base({ weekly: { day: 1, minute: hm(9) } }), coach: 'kang', dueDate: '2026-12-21', hasRecordsOrGoal: true, now: new Date('2026-12-21T12:00:00Z') });
  check(mon.ok && mon.candidate.eventKey === 'weekly:2026-12-14' && mon.candidate.coach === 'kang', '주간: 월요일에 보내면 바로 앞의 다 끝난 주 · 같은 열쇠(한 주 한 번) · 지금 코치');
  check(
    /* 2026-12-11: 주간 알림의 본문은 어느 주인지 말하지 않는다(월요일에 가면 지난주를 돌아본다). 주소는 coach-notify-db 시험이 실제 보내기로 본다 */
    ['ko', 'en', 'ja'].every((l) => !/이번 주|지난주|this week|last week|今週|先週/i.test(C.nudgeBody('weekly', l as 'ko').body)) &&
    P.weeklyReviewWeek('2026-12-20') === '2026-12-14' && P.weeklyReviewWeek('2026-12-19') === '2026-12-14' && P.weeklyReviewWeek('2026-12-17') === '2026-12-14' && P.weeklyReviewWeek('2026-12-15') === '2026-12-14' && P.weeklyReviewWeek('2026-12-21') === '2026-12-14',
    '주간: 화~일은 그 주, 월요일만 바로 앞의 다 끝난 주 · 본문은 어느 주인지 말하지 않음'
  );
  const wrongDay = P.weeklyDecision({ prefs: base(), coach: 'ai', dueDate: '2026-12-21', hasRecordsOrGoal: true, now: NOW });
  check(!wrongDay.ok && wrongDay.block === 'not-planned', '주간: 고른 요일이 아니면 없음');
  const empty = P.weeklyDecision({ prefs: base(), coach: 'ai', dueDate: '2026-12-20', hasRecordsOrGoal: false, now: NOW });
  check(!empty.ok && empty.block === 'no-records', '주간: 기록 · 목표가 없는 주는 보내지 않는다');
}

/* ─── 5) 보내기 직전 판정 ─── */
{
  const row = { kind: 'kang-start' as const, coach: 'kang', localDate: '2026-12-16', timeZone: NY, dueAt: new Date('2026-12-17T00:20:00Z'), expiresAt: new Date('2026-12-17T02:20:00Z') };
  const at = new Date('2026-12-17T00:25:00Z');
  const v = (over: Partial<Parameters<typeof P.dispatchVerdict>[0]> = {}) => {
    const r = P.dispatchVerdict({ row, prefs: startOn(3, hm(19)), coachNow: 'kang', rights: true, hasPush: true, stillTrue: true, sent: [], generalPushToday: false, now: at, ...over });
    return r.send ? 'send' : r.block;
  };
  check(v() === 'send', '보내기: 모두 맞으면 보낸다');
  const cases: [string, string, string][] = [
    ['버릴 때 지남', v({ now: row.expiresAt }), 'expired'],
    ['끔', v({ prefs: startOn(3, hm(19), { on: false }) }), 'off'],
    ['계정 시간대 바뀜', v({ prefs: startOn(3, hm(19), { tz: 'Asia/Seoul' }) }), 'tz-changed'],
    ['쉬기', v({ prefs: startOn(3, hm(19), { pausedUntil: '2026-12-16' }) }), 'paused'],
    ['코치 바꿈', v({ coachNow: 'park' }), 'coach-changed'],
    ['권리 없음', v({ rights: false }), 'no-rights'],
    ['사건이 바뀜(늦게 온 기록)', v({ stillTrue: false }), 'stale'],
    ['조용한 시간', v({ now: new Date('2026-12-17T02:35:00Z'), row: { ...row, expiresAt: new Date('2026-12-17T03:00:00Z') } }), 'quiet'],
    ['푸시 기기 없음(행동 알림)', v({ hasPush: false }), 'no-push'],
    ['같은 날 일반 코치 푸시가 이미 감', v({ generalPushToday: true }), 'general-push-today'],
    ['현지 날짜 1회', v({ sent: [new Date('2026-12-16T15:00:00Z')] }), 'cap'],
    ['최근 7일 3회', v({ sent: ['2026-12-11T15:00:00Z', '2026-12-13T15:00:00Z', '2026-12-15T15:00:00Z'].map((x) => new Date(x)) }), 'cap'],
    ['간단히: 최근 7일 1회', v({ prefs: startOn(3, hm(19), { mode: 'brief' }), sent: [new Date('2026-12-12T15:00:00Z')] }), 'cap'],
  ];
  for (const [what, got, want] of cases) check(got === want, `보내기 막힘: ${what} → ${want} — ${got}`);
  check(v({ sent: ['2026-12-13T15:00:00Z', '2026-12-15T15:00:00Z'].map((x) => new Date(x)) }) === 'send', '보내기: 최근 7일 2회면 보낸다');
  check(v({ sent: ['2026-12-09T15:00:00Z', '2026-12-13T15:00:00Z', '2026-12-15T15:00:00Z'].map((x) => new Date(x)) }) === 'send', '보내기: 7일 밖의 것은 세지 않는다');
  const weekly = { ...row, kind: 'weekly' as const, coach: 'ai' };
  check(v({ row: weekly, hasPush: false, coachNow: 'park' }) === 'send', '보내기: 주간 리뷰는 기기가 없어도 알림함에 · 코치와 상관없이 하나');
  check(v({ row: weekly, generalPushToday: true }) === 'send', '보내기: 주간 리뷰는 같은 날 일반 알림이 있어도 간다(기존 주간 리뷰와 하나)');
}

/* ─── 6) 습관 시각 제안 ─── */
{
  const TZ = 'Asia/Seoul';
  const at = (date: string, h: number, m = 0) => new Date(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`);
  const none = { taken: [], dismissed: [] };
  const evenings = [at('2026-12-01', 18, 55), at('2026-12-03', 19), at('2026-12-08', 19), at('2026-12-10', 19, 5)];
  const s = H.habitSuggestion(evenings, TZ, '2026-12-11', Array(7).fill(null), none);
  check(s?.minute === hm(19) && JSON.stringify(s.days) === '[2,4]' && s.key === 'h:24@1140', `습관: 평일 저녁 4번(2주) → 화 · 목 19:00 — ${JSON.stringify(s)}`);
  check(H.habitSuggestion(evenings.slice(0, 3), TZ, '2026-12-11', Array(7).fill(null), none) === null, '습관: 표본 4개 미만이면 제안하지 않는다');
  check(H.habitSuggestion([at('2026-12-01', 7), at('2026-12-03', 19), at('2026-12-08', 7), at('2026-12-10', 19)], TZ, '2026-12-11', Array(7).fill(null), none) === null, '습관: 아침 · 저녁으로 갈리면 제안하지 않는다');
  check(H.habitSuggestion([at('2026-12-07', 19), at('2026-12-08', 19), at('2026-12-09', 19), at('2026-12-10', 19)], TZ, '2026-12-11', Array(7).fill(null), none) === null, '습관: 한 주 안의 표본뿐이면(서로 다른 2주 미만) 제안하지 않는다');
  check(H.habitSuggestion([...evenings, at('2026-12-01', 21), at('2026-12-01', 22)], TZ, '2026-12-11', Array(7).fill(null), none)?.minute === hm(19), '습관: 같은 날 여러 번 연 운동은 그날 가장 이른 한 번만(늦은 두 번을 따로 세면 70% 밑)');
  const start = Array(7).fill(null) as (number | null)[];
  start[2] = hm(19);
  check(JSON.stringify(H.habitSuggestion(evenings, TZ, '2026-12-11', start, none)?.days) === '[4]', '습관: 이미 같은 시각으로 정한 요일은 뺀다');
  start[4] = hm(19);
  check(H.habitSuggestion(evenings, TZ, '2026-12-11', start, none) === null, '습관: 모두 이미 정했으면 제안할 것이 없다');
  check(H.habitSuggestion(evenings, TZ, '2026-12-11', Array(7).fill(null), { taken: [], dismissed: ['h:24@1140'] }) === null, '습관: 넘긴 제안은 다시 내밀지 않는다');
  check(H.habitSuggestion(evenings, TZ, '2027-02-01', Array(7).fill(null), none) === null, '습관: 6주 넘은 표본은 쓰지 않는다');
  const rounded = H.habitSuggestion([at('2026-12-01', 19, 7), at('2026-12-03', 19, 8), at('2026-12-08', 19, 8), at('2026-12-10', 19, 9)], TZ, '2026-12-11', Array(7).fill(null), none);
  check(rounded?.minute === hm(19, 15), `습관: 가운데 값을 15분 단위로(19:08 → 19:15) — ${rounded?.minute}`);
}

/* ─── 7) 기존 먼저 말 걸기 — 보내는 푸시 글(격식체 · 언어별 · 몸 상태 없음) · 대화 글(계정 언어) ─── */
{
  const pain = N.painNudge(['어깨'])!;
  const both = N.painNudge(['어깨', '팔꿈치'])!;
  const formal = (t: string) => /(니다|십시오)\.$/.test(t) || /\?$/.test(t);
  for (const t of N.ALL_PUSH_TEXTS) {
    check(!t.includes('—'), `푸시 글 줄표 없음: ${t}`);
    check(!/통증|아프|어깨|팔꿈치|병원|pain|shoulder|elbow|doctor|痛|肩|肘|病院/i.test(t), `푸시 글(잠금 화면)에 몸 상태 낱말 없음: ${t}`);
  }
  const ko = (['goal-log', 'goal-day', 'pain', 'recheck'] as const).flatMap((k) => {
    const n = k === 'pain' ? pain : k === 'recheck' ? { kind: 'recheck' as const, push: N.RECHECK_PUSH, link: '/coach-chat' as const } : { kind: k, variant: 'before' as const, push: '', link: '/coach' as const };
    return [N.nudgePushText(n, 'ko', true).body, N.nudgePushText(n, 'ko', false).body];
  });
  for (const t of ko) check(formal(t) && (!/요[.]$/.test(t)), `한국어 푸시 글은 격식체(질문만 ~요): ${t}`);
  check(N.nudgePushText(pain, 'ko', true).link === '/coach-chat' && N.nudgePushText(pain, 'ko', true).body.includes('메시지를 남겼습니다'), '통증: 대화에 남겼을 때만 코치 메시지를 말하고 대화로 간다');
  const plain = N.nudgePushText(pain, 'en', false);
  check(plain.link === '/training' && !/message/i.test(plain.body), '통증(동의 없음): 대화 말을 못 남기면 일반 문장 · 오늘 운동 화면으로');
  check(N.nudgePushText({ kind: 'goal-day', variant: 'after', push: '', link: '/coach' }, 'ja', false).body.endsWith('？'), '목표 확인 다음 날: 일본어 질문');
  check(N.nudgePushText(pain, 'xx', true).body === N.nudgePushText(pain, 'ko', true).body, '모르는 언어는 한국어');
  /* 제목 = 지금 코치의 그 언어 이름 */
  const kang = { coach: 'kang' as const, speech: { ai: 'polite', kang: 'polite', park: 'polite', choi: 'polite' } as const, kangStrong: false };
  check(N.nudgeTitleOf(kang) === '김강단 코치' && N.nudgeTitleOf(kang, 'en') === 'Frank Davis' && N.nudgeTitleOf(kang, 'ja') === '佐藤 毅', '제목: 그 언어의 코치 이름(id 로 고르고 이름은 보이기만)');
  /* 대화 글 — 한국어는 그대로, 영어 · 일본어는 그 언어의 말투 */
  const casual = { ...kang, speech: { ...kang.speech, kang: 'casual' as const } };
  check(N.nudgeChatText(pain.chat!, kang) === pain.chat!.text, '통증 대화 글: 한국어는 검토한 한 가지 글 그대로');
  check(N.nudgeChatText(pain.chat!, kang, 'en').includes('shoulder pain') && N.nudgeChatText(pain.chat!, kang, 'en').includes('rest comes first'), '통증 대화 글(영어 · 존댓말): 같은 사실(쉬기 먼저)');
  check(N.nudgeChatText(both.chat!, casual, 'en').includes('shoulder and elbow pain') && /doctor/.test(N.nudgeChatText(both.chat!, casual, 'en')), '통증 대화 글(영어 · 친근): 두 곳 · 병원');
  check(N.nudgeChatText(pain.chat!, kang, 'ja').includes('肩の痛み') && N.nudgeChatText(pain.chat!, casual, 'ja').includes('休むのが先だよ'), '통증 대화 글(일본어): 丁寧 · 親しみ');
  const re = N.recheckNudge({ startedOn: '2026-10-01', finished: false, baselineOn: '2026-10-05', followupOns: ['2026-11-02'], lastSessionOn: '2026-12-07' }, '2026-12-09', null, false)!;
  const coaches = (['ai', 'kang', 'park', 'choi'] as const).map((coach) => ({ ...kang, coach }));
  for (const loc of ['en', 'ja'] as const) {
    const texts = coaches.map((s) => N.nudgeChatText(re.chat!, s, loc));
    check(new Set(texts).size === 4, `3D 다시 재기(${loc}): 네 코치가 다른 글`);
    check(texts.every((t) => !/better|worse|improv|良くな|悪くな|上達/.test(t)), `3D 다시 재기(${loc}): 좋아졌다 · 나빠졌다 없음`);
    check(texts.every((t) => (loc === 'en' ? t.includes('same spot and zoom') : t.includes('同じ位置・倍率'))), `3D 다시 재기(${loc}): 찍는 법(같은 자리 · 배율)`);
  }
  check(N.nudgeChatText(re.chat!, coaches[1], 'en') !== N.nudgeChatText(re.chat!, { ...coaches[1], speech: { ...kang.speech, kang: 'casual' } }, 'en'), '3D 다시 재기(영어): 말투마다 다른 글');
  check(!N.ALL_PUSH_TEXTS.some((t) => hasHealthWords(t)), '푸시 글: 건강 낱말 검사기 통과');
  /* 전환 보호 — 배포 날 이미 보낸 옛 '어땠어요?' 카드 글(해요체 · '월요일에')을 같은 사건으로 알아본다 */
  const g = { what: '착지 균형', trigger: '불펜' as const, checkOn: '2026-11-19', watchFrom: '2026-11-16', status: 'open' as const, feel: null, result: null, setOn: '2026-11-16', laterOn: null, answeredOn: null };
  const how = N.goalLogNudge(g, [{ date: '2026-11-18', sessionType: '불펜', pitchCount: 40 }], '2026-11-18', '2026-11-18');
  check(how?.kind === 'goal-log' && JSON.stringify(how.legacy) === JSON.stringify(['월요일에 착지 균형을 확인해 보기로 했어요. 오늘 던져 보니 어땠어요?']), `전환 보호: 옛 '어땠어요?' 글 — ${JSON.stringify(how?.legacy)}`);
  check(N.goalDayNudge(g, [], '2026-11-19')?.kind === 'goal-day' && N.goalDayNudge(g, [], '2026-11-19')?.variant === 'before' && N.goalDayNudge(g, [], '2026-11-20')?.variant === 'after', '목표 확인: 사건 종류 · 미리 · 다음 날');
}

/* ─── 8) 시간 알림 글 · 거친 문구 ─── */
{
  for (const t of C.ALL_DEFAULT_BODIES) check(!/통증|아프|병원|목표:|pain|痛/.test(t) && !t.includes('—'), `시간 알림 기본 글(잠금 화면): ${t}`);
  check(C.nudgeBody('kang-start', 'ko', { rough: true }).variant === 'rough' && C.nudgeBody('kang-start', 'ko').variant === 'default', '거친 문구는 rough 를 준 때만');
  check(C.nudgeBody('choi-evening', 'en', { summary: { weekday: 3, thisWeek: 2, lastWeek: 1 } }).body === 'Through Wednesday: 2 sessions this week · 1 last week', '최분석 요약 숫자는 요약을 고른 때만');
  const tough = { coach: 'kang' as const, speech: { ai: 'polite', kang: 'polite', park: 'polite', choi: 'polite' } as const, kangStrong: true, kangTough: true };
  const prefs = base({ roughPush: { v: NP.ROUGH_PUSH_V, at: '2026-12-11T00:00:00Z' } });
  check(NP.effectiveRoughPush(prefs, true) && !NP.effectiveRoughPush(prefs, false) && !NP.effectiveRoughPush(base(), true), '거친 문구: 따로 확인 + 지금 거친 코칭이 켜져 있을 때만');
  check(NP.effectiveRoughPush({ ...prefs, roughPush: { v: NP.ROUGH_PUSH_V - 1, at: 'x' } }, true) === false, '거친 문구: 옛 판의 확인은 효력 없음');
  void tough;
  check(NAMES.coachName('park', 'en').full === 'Hope Miller' && NAMES.coachName('choi', 'ja').full === '山本 考太', '코치 이름(표시용)');
}

/* ─── 9) 주간 리뷰 글 — 격식체 · '못 했다' 없음 · 언어별 ─── */
{
  const ws = '2026-11-02';
  const slot = (i: number, train: boolean) => ({ date: `2026-11-0${2 + i}`, items: train ? [{ kind: 'train' as const, fence: { minutes: 60, heavyLower: false, light: false } }] : [], reasons: [], owner: 'coach' as const, rule: 'none', rank: 'none' }) as unknown as import('@/lib/coach/week').DaySlot;
  const slots = [0, 1, 2, 3, 4, 5, 6].map((i) => slot(i, i % 2 === 0));
  const states = ['missed', 'off', 'missed', 'off', 'done', 'off', 'done'] as const;
  const efforts = { '2026-11-02': 5, '2026-11-06': 8 };
  for (const locale of ['ko', 'en', 'ja'] as const) {
    const r = R.buildReview({ weekStart: ws, slots, states: [...states], efforts, discomfort: {}, locale });
    check(r.lines.length >= 3, `리뷰(${locale}): 줄이 있다`);
    check(r.lines.every((l) => !l.includes('—')), `리뷰(${locale}): 줄표 없음`);
    check(r.lines.every((l) => !/못 했|못 한 날|didn't train|skipped|missed|サボ|しなかった/.test(l)), `리뷰(${locale}): 기록 없는 날을 '못 했다'고 단정하지 않음 — ${r.lines.join(' / ')}`);
    if (locale === 'ko') check(r.lines.every((l) => /(니다|시오)\.$/.test(l)), `리뷰(ko): 격식체 — ${r.lines.join(' / ')}`);
  }
  const g = R.growthLineOf({ weekStart: ws, lifts: [{ date: '2026-10-28', name: 'Squat', weightKg: 60, reps: 5 }, { date: '2026-11-03', name: 'Squat', weightKg: 65, reps: 5 }], pitches: [], rechecked: false, unit: 'kg', locale: 'en' });
  check(g === 'Squat 65kg×5, up 5kg from your last record of 60kg×5.', `늘어난 것(영어) — ${g}`);
  const gko = R.growthLineOf({ weekStart: ws, lifts: [], pitches: [], rechecked: true, unit: 'kg' });
  check(!!gko && /니다\.$/.test(gko) && !gko.includes('이번 주'), `늘어난 것(한국어): 격식체 · '이번 주' 없음 — ${gko}`);
}

/* ─── 10) 알림 길은 생성 AI 모듈에 닿지 않는다(가져오기 그래프) ─── */
{
  const ROOTS = [
    'lib/coach/nudge-ledger.ts',
    'lib/coach/proactive-plan.ts',
    'lib/coach/proactive-send.ts',
    'lib/coach/proactive-cron.ts',
    'lib/coach/nudge-send.ts',
    'lib/coach/notices.ts',
    'lib/coach/habit.ts',
    'app/actions/coach-notify.ts',
    'app/api/cron/coach/route.ts',
  ];
  const BANNED_FILES = new Set(['lib/coach/ai.ts', 'lib/coach/ai-prompt.ts', 'lib/coach/tools.ts', 'lib/coach/tool-defs.ts']);
  const seen = new Set<string>();
  const banned: string[] = [];
  const resolve = (from: string, spec: string): string | null => {
    let base: string;
    if (spec.startsWith('@/')) base = spec.slice(2);
    else if (spec.startsWith('.')) base = join(dirname(from), spec);
    else {
      if (/^@anthropic-ai\//.test(spec) || spec === 'openai') banned.push(`${from} → ${spec}`);
      return null;
    }
    for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`]) if (existsSync(c) && statSync(c).isFile()) return c;
    return null;
  };
  const walk = (file: string) => {
    if (seen.has(file) || !/\.tsx?$/.test(file)) return;
    seen.add(file);
    if (BANNED_FILES.has(file)) banned.push(file);
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/g)) {
      if (/^\s*(?:import|export)\s+type\b/.test(m[0])) continue;
      const r = resolve(file, m[1]);
      if (r) walk(r);
    }
    for (const m of src.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const r = resolve(file, m[1]);
      if (r) walk(r);
    }
  };
  for (const r of ROOTS) walk(r);
  check(seen.size > 40 && seen.has('lib/coach/notify-prefs.ts') && seen.has('lib/coach/ai-consent.ts') && seen.has('lib/prisma.ts'), `가져오기 그래프를 끝까지 읽음(${seen.size}개 파일)`);
  check(banned.length === 0, `알림 길이 생성 AI · Anthropic SDK 에 닿지 않음 — ${banned.join(', ')}`);
}

console.log(failures.length ? `coach proactive: ${passed}개 통과, ${failures.length}개 실패` : `coach proactive: ${passed} checks passed`);
if (failures.length) process.exit(1);
