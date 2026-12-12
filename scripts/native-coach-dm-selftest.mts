/**
 * COACH-DM-1212 — 코치 대화의 DM 가장자리 · 날짜 바뀜(순수 규칙 + 화면 원문 확인). 기기 · 모델 없음.
 * - 입력 알약의 둥근 윗변이 대화를 가린다(직선으로 자르지 않는다) · 대화 목록은 알약의 다 덮인 줄(T + r)까지 이어진다
 * - 머리 · 입력이 가린 몫을 뺀 한 '보이는 구역'을 읽음 · 찾은 마디로 가기 · 최신 단추 · 끝 따라가기가 같이 쓴다
 * - 기기 시간대의 달력 날짜가 바뀐 곳에만 날짜 줄(UTC 문자열 · 24시간 차이로 보지 않는다), 시각이 없으면 줄 없음
 * - 같은 사람 · 같은 날 · 카드 · 실패로 끊기는 묶음, 묶음 마지막 코치 말에만 작은 얼굴
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-dm-selftest.mts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DM,
  dmBubbleWidth,
  anchorOffset,
  boxReadable,
  chatEdges,
  composerFit,
  coachAvatar,
  dayLabel,
  headerLines,
  keepsEnd,
  localDayKey,
  pillCovers,
  pillRadius,
  pillTopAt,
  readableBand,
  timeline,
  type TimelineItem,
} from '~/coach/chat-edges';

let passed = 0;
const check = (v: unknown, label: string) => {
  assert.ok(v, label);
  passed++;
};
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

{
  check(DM.body === 16 && DM.line + 2 * DM.padY === 40 && DM.padX === 12, '16pt type in a 40pt bubble, 12pt horizontal padding');
  check(8 + DM.gutter + DM.avatarInset === 16 && DM.inlineAvatar === 28 && DM.avatarGap === 12, 'avatar starts at 16pt, text bubble at 56pt');
  for (const sheet of [304, 359, 377, 414, 700, 1024]) {
    const w = dmBubbleWidth(sheet);
    check(w !== undefined && w <= Math.min(660, sheet - 2 * DM.gutter) - 44 && w >= 200, 'one readable maximum for both sides including the avatar lane');
  }
  check(dmBubbleWidth(0) === undefined, 'first render before measurement has no zero width cap');
}

/* ───────── 1 · 알약 모양이 가린다 ───────── */
{
  check(DM.pillMin >= 44 && DM.pillMin <= 46, `one-line composer is 44–46pt (was 52): ${DM.pillMin}`);
  check(DM.pillRadiusMax === 22 && pillRadius(44) === 22 && pillRadius(120) === 22 && pillRadius(30) === 15, 'pill radius = half height, capped at 22 for multiline');
  check(DM.gutter === 4, '8pt sheet plus 4pt inner margin for composer and bubbles');
  const T = 500;
  const r = 22;
  check(near(pillTopAt(T, r, 0), T + r), 'occlusion boundary at the very end (d=0) is the pill center T + r');
  check(near(pillTopAt(T, r, r), T) && near(pillTopAt(T, r, 40), T), 'occlusion boundary in the middle (d ≥ r) is the flat top T');
  check(near(pillTopAt(T, r, 2), T + r - Math.sqrt(r * r - (r - 2) * (r - 2))), 'occlusion boundary follows T + r - sqrt(r² - (r-d)²)');
  check(pillTopAt(T, r, -1) === Infinity, 'outside the column (d < 0) nothing is covered');
  /* 둥근 어깨 — 끝에서 2pt 안쪽은 T 보다 한참 밑까지 대화가 보인다(직선으로 T 에서 자르지 않는다) */
  check(pillTopAt(T, r, 2) - T > 12, `near the shoulder the arc leaves content visible well below T (${(pillTopAt(T, r, 2) - T).toFixed(1)}pt)`);

  /* 실제 화면 배치 — 393pt 창, 머리 60, 알약 44, 밑 여백 12, 덧붙임 없음 */
  const W = 393;
  const L = DM.gutter;
  const R = W - DM.gutter;
  const e = chatEdges({ areaH: 800, headerH: 60, pillH: 44, bottomPad: 12, accessoriesH: 0 });
  const pill = { left: L, right: R, top: e.pillTop, height: 44 };
  check(e.pillTop === 800 - 12 - 44, `pill top measured from the area bottom: ${e.pillTop}`);
  /* 대화 목록은 알약의 다 덮인 줄(T + r)에서 끝난다 — 그 밑 직선 끝은 알약 뒤에 숨는다 */
  const scrollEnd = 800 - e.scrollBottom;
  check(near(scrollEnd, e.pillTop + 22), `the list continues behind the pill exactly to T + r (${scrollEnd})`);
  /* 목록 안 모든 잉크 점(열 안, 둥근 윗변 밑 ~ 목록 끝)은 알약이 덮는다 — 알약 밑으로 새는 점 없음 */
  let leaks = 0;
  let visibleArc = 0;
  for (let x = L; x <= R; x += 0.5) {
    const d = Math.min(x - L, R - x);
    const bound = pillTopAt(e.pillTop, 22, d);
    for (let y = e.pillTop - 4; y <= scrollEnd; y += 0.5) {
      const covered = pillCovers(x, y, pill);
      if (y >= bound + 1e-9 && !covered) leaks++;
      if (y < bound - 0.5 && y > e.pillTop + 1 && !covered) visibleArc++;
    }
  }
  check(leaks === 0, `no ink peeks under the pill between the rounded top and the list end (leaks ${leaks})`);
  check(visibleArc > 0, 'ink above the rounded shoulders stays visible (no straight cut across the top)');
  /* 열 밖 여백에는 잉크가 없다(대화 잉크는 열 안) — 여백은 아무것도 덮지 않아도 된다 */
  check(!pillCovers(L - 1, e.pillTop + 22, pill) && !pillCovers(R + 1, e.pillTop + 22, pill), 'the margins outside the column are not part of the pill');

  /* 쉬는 자리 — 끝까지 내리면 마지막 마디 · 카드 단추가 알약(과 덧붙임) 위 8~12pt 에 선다 */
  check(e.padBottom - e.occBottom >= 8 && e.padBottom - e.occBottom <= 12, `last message rests 8–12pt above the topmost control (${e.padBottom - e.occBottom})`);
  const viewport = 800 - e.scrollBottom;
  const lastBottomOnScreen = viewport - e.padBottom;
  check(lastBottomOnScreen <= e.pillTop - 8, `at the end, the last message bottom (${lastBottomOnScreen}) is above the pill top (${e.pillTop})`);
  /* 덧붙임(알림 · 붙인 자료)이 있으면 그 맨 위가 기준 */
  const a = chatEdges({ areaH: 800, headerH: 60, pillH: 44, bottomPad: 12, accessoriesH: 52 });
  check(a.occBottom === e.occBottom + 52 + DM.stackGap && a.padBottom === a.occBottom + DM.restGap, 'accessories stack above the pill and push the rest line up by their measured height');
  check(a.scrollBottom === e.scrollBottom, 'accessories do not cut the list — it still runs behind them to T + r');
  /* 여러 줄 입력 — 알약이 자라면 T 가 올라가고 목록 끝도 함께(반지름은 22 그대로) */
  const m = chatEdges({ areaH: 800, headerH: 60, pillH: 104, bottomPad: 12, accessoriesH: 0 });
  check(m.pillTop === 800 - 12 - 104 && near(800 - m.scrollBottom, m.pillTop + 22), 'multiline pill keeps radius 22 and the list end at T + 22');
  /* 머리 — 목록은 맨 위부터(머리 뒤로), 내용은 머리 밑에서 시작 */
  check(e.padTop >= e.occTop && e.padTop <= e.occTop + 8, 'the first message rests clear of the full header blur');
  check(e.occTop === 60 + DM.feather, 'header occlusion includes the blur transition (content there is not readable)');
  check(DM.feather >= 24 && DM.feather <= 36, `header transition is ~24–36pt (${DM.feather})`);
  check(e.latestBottom > e.occBottom && e.latestBottom <= e.occBottom + 12, 'latest control sits just above the controls, not under the pill');
}

/* ───────── 1 · 한 '보이는 구역' ───────── */
{
  const compact = chatEdges({ areaH: 302, headerH: 83, pillH: 116, bottomPad: 12, accessoriesH: 67 });
  const obscured = readableBand({ y: 0, viewport: 302 - compact.scrollBottom }, compact);
  check(!boxReadable({ y: 61, height: 120 }, obscured), 'a multiline composer and notices leave no readable area');
  check(!boxReadable({ y: 61, height: 120 }, { top: 100, bottom: 100 }), 'zero visible height cannot count as read');
  check(!boxReadable({ y: 120, height: 0 }, { top: 100, bottom: 150 }), 'unmeasured message cannot count as read');
  const occ = { occTop: 88, occBottom: 22 };
  const band = readableBand({ y: 1000, viewport: 700 }, occ);
  check(band.top === 1088 && band.bottom === 1000 + 700 - 22, 'readable band = offset + header occlusion … offset + viewport - footer occlusion');
  check(!boxReadable({ y: 1690, height: 40 }, band), 'a message hidden behind the pill is not readable (cannot be marked read)');
  check(!boxReadable({ y: 1040, height: 40 }, band), 'a message hidden behind the floating header is not readable');
  check(boxReadable({ y: 1600, height: 200 }, band), 'a message partly in the band is readable');
  check(!boxReadable({ y: 1678, height: 40 }, { top: 1088, bottom: 1678 }), 'touching the band edge is not reading');
  check(anchorOffset(1400, 88) === 1400 - 88 - 12, 'jump to a message places it 12pt below the header occlusion, not under the header');
  check(anchorOffset(50, 88) === 0, 'jump never scrolls above the top');
}

/* 같은 393pt 기기의 500자 + 전송 안내 + 접근성 글자 크기. 작은 창과 자판 위로 펼친 창 모두 검사한다. */
{
  const compact = { areaH: 377, headerH: 91, bottomPad: 12, pillH: 118, accessoriesH: 161 };
  const normal = { ...compact, headerH: 71, accessoriesH: 0 };
  check(!composerFit(normal, false).expand, 'multiline alone leaves room, stay compact');
  check(!composerFit({ ...compact, areaH: 0 }, false).expand, 'no expansion during initial measurement');
  check(composerFit(compact, false).expand, 'expand on actual compact keyboard + notices geometry');
  check(!composerFit(compact, true).expand, 'never re-expand an expanded sheet');
  for (const [areaH, headerH, accessoriesH] of [[449, 91, 161], [449, 124, 327], [377, 91, 161], [302, 83, 67]]) {
    const i = { ...compact, areaH, headerH, accessoriesH };
    const f = composerFit(i, true);
    const pillH = Math.min(i.pillH, f.inputMaxH + 2);
    const settled = composerFit({ ...i, pillH }, true);
    const visible = Math.min(accessoriesH, settled.notesMaxH);
    const layout = chatEdges({ ...i, pillH, accessoriesH: visible });
    const room = areaH - layout.scrollBottom - layout.occTop - layout.occBottom;
    check(room >= 60, 'keeps real chat space under keyboard and large text: ' + room);
    check(f.inputMaxH === settled.inputMaxH && f.inputMaxH >= 60, 'stable input height after relayout');
    check(visible >= 44, 'notice scroll target remains reachable');
  }
  check(composerFit(normal, true).inputMaxH === 116, 'ordinary input keeps its usual multiline cap');
}

/* ───────── 1 · 끝을 읽던 사람은 끝에 남는다(자판 · 알약이 자라 보이는 높이가 줄 때) ───────── */
{
  /* 시뮬레이터에서 찾음: 대화를 다시 읽으면(앱 복귀 · 포커스) 처음 자리 표시가 풀리는데, 내용이 같으면 다시 서지 않아 자판이 올라와도 끝을 따라가지 않았다 */
  check(keepsEnd({ before: 655, now: 341, following: true, content: 1660 }), 'keyboard opens while reading the end: stay at the end (even after a refresh with unchanged content)');
  check(keepsEnd({ before: 655, now: 595, following: true, content: 1660 }), 'pill grows to multiline while at the end: stay at the end');
  check(!keepsEnd({ before: 655, now: 341, following: false, content: 1660 }), 'reading older replies: keep the reader anchor (top stays)');
  check(!keepsEnd({ before: 341, now: 655, following: true, content: 1660 }), 'viewport grows: nothing to do');
  check(!keepsEnd({ before: 0, now: 341, following: true, content: 1660 }), 'first layout: initial positioning decides, not this rule');
  check(!keepsEnd({ before: 655, now: 341, following: true, content: 0 }), 'no content yet: nothing to keep');
}

/* ───────── 3 · 날짜 바뀜(기기 시간대 달력) ───────── */
const at = (iso: string) => new Date(iso).toISOString();
const items = (...xs: Partial<TimelineItem>[]): TimelineItem[] => xs.map((x, i) => ({ id: `m${i}`, role: 'coach', author: 'ai', at: null, ...x }));
const dividers = (rows: ReturnType<typeof timeline>) => rows.map((r) => r.divider);
{
  process.env.TZ = 'Asia/Seoul';
  check(localDayKey(at('2026-12-12T14:59:30Z')) === '2026-12-12' && localDayKey(at('2026-12-12T15:00:20Z')) === '2026-12-13', 'Seoul local midnight is 15:00 UTC (not the UTC date)');
  check(localDayKey(null) === null && localDayKey('not a date') === null && localDayKey(undefined) === null, 'missing or invalid times have no day');
  /* 같은 날 · 1분 안의 자정 · 며칠 건너뜀 */
  let rows = timeline(items({ at: at('2026-12-12T01:00:00Z'), role: 'user' }, { at: at('2026-12-12T01:00:05Z') }, { at: at('2026-12-12T09:00:00Z'), role: 'user' }));
  check(dividers(rows).every((d) => d === null), 'same local day: no divider anywhere (not at the start of a partial history either)');
  rows = timeline(items({ at: at('2026-12-12T14:59:30Z'), role: 'user' }, { at: at('2026-12-12T15:00:20Z') }));
  check(rows[0].divider === null && rows[1].divider === '2026-12-13', 'midnight within one minute: one divider above the first message of the new day');
  rows = timeline(items({ at: at('2026-12-08T03:00:00Z') }, { at: at('2026-12-12T03:00:00Z'), role: 'user' }, { at: at('2026-12-12T03:00:01Z') }));
  check(dividers(rows).join() === ',2026-12-12,', 'several-day gap: a single divider for the new day, none for the skipped days');
  /* 24시간이 안 돼도 날짜가 바뀌면 줄, 24시간이 넘어도 같은 날이면… (하루 안에서는 24시간을 넘지 않는다) — 23:00 → 다음 날 01:00 */
  rows = timeline(items({ at: at('2026-12-12T14:00:00Z') }, { at: at('2026-12-12T16:00:00Z'), role: 'user' }));
  check(rows[1].divider === '2026-12-13', 'a 2-hour gap across local midnight still changes the day (not elapsed-24h)');
  /* 같은 UTC 날짜지만 서울에서는 다른 날, 다른 UTC 날짜지만 서울에서는 같은 날 */
  rows = timeline(items({ at: at('2026-12-12T14:00:00Z') }, { at: at('2026-12-12T16:00:00Z') }));
  check(rows[1].divider !== null, 'same UTC date, different Seoul day → divider (no UTC substring compare)');
  rows = timeline(items({ at: at('2026-12-12T16:00:00Z') }, { at: at('2026-12-13T14:00:00Z') }));
  check(rows[1].divider === null, 'different UTC dates, same Seoul day → no divider');
  /* 12월 31일 → 1월 1일 */
  rows = timeline(items({ at: at('2026-12-31T14:30:00Z') }, { at: at('2026-12-31T15:30:00Z'), role: 'user' }));
  check(rows[1].divider === '2027-01-01', 'Dec 31 → Jan 1 gets a divider');
  /* 시각 없음 · 이상한 시각 — 근거 없는 줄을 만들지 않는다 */
  rows = timeline(items({ at: at('2026-12-10T03:00:00Z') }, { at: null, role: 'user' }, { at: at('2026-12-12T03:00:00Z') }));
  check(dividers(rows).every((d) => d === null), 'a timestamp-less message between two days: no ungrounded divider on either side');
  rows = timeline(items({ at: 'garbage' }, { at: at('2026-12-12T03:00:00Z') }));
  check(rows[1].divider === null, 'invalid previous time: no divider');
  rows = timeline([]);
  check(rows.length === 0, 'empty history: no rows, no separator');

  /* 서머타임 — 뉴욕 2026-03-08 02:00 이 03:00 으로. 23시간짜리 날도 자정에서만 바뀐다 */
  process.env.TZ = 'America/New_York';
  rows = timeline(items({ at: at('2026-03-08T04:59:00Z') }, { at: at('2026-03-08T05:01:00Z') }, { at: at('2026-03-08T07:30:00Z') }, { at: at('2026-03-09T03:59:00Z') }, { at: at('2026-03-09T04:00:30Z') }));
  check(dividers(rows).join() === ',2026-03-08,,,2026-03-09', `DST spring-forward day: dividers only at the two local midnights (${dividers(rows).join()})`);
  /* 시간대가 바뀌어 돌아오면 같은 마디도 다시 셈한다(화면에 남긴 값이 없다) */
  const zoneItems = items({ at: at('2026-12-12T14:00:00Z') }, { at: at('2026-12-12T16:00:00Z') });
  process.env.TZ = 'UTC';
  check(timeline(zoneItems)[1].divider === null, 'recomputed in UTC: same day');
  process.env.TZ = 'Asia/Seoul';
  check(timeline(zoneItems)[1].divider === '2026-12-13', 'recomputed after returning to Seoul: day change appears (no stored presentation)');
}

/* ───────── 3 · 날짜 글 ───────── */
{
  process.env.TZ = 'Asia/Seoul';
  const now = new Date('2026-12-12T03:00:00Z');
  const d = new Date('2026-12-12T03:00:00Z');
  check(dayLabel(d, 'ko', now) === '12월 12일 토요일', `ko label: ${dayLabel(d, 'ko', now)}`);
  check(dayLabel(d, 'en', now) === 'Sat, Dec 12', `en label: ${dayLabel(d, 'en', now)}`);
  check(dayLabel(d, 'ja', now) === '12月12日(土)', `ja label: ${dayLabel(d, 'ja', now)}`);
  const last = new Date('2025-12-31T03:00:00Z');
  check(dayLabel(last, 'ko', now) === '2025년 12월 31일 수요일' && dayLabel(last, 'en', now) === 'Wed, Dec 31, 2025' && dayLabel(last, 'ja', now) === '2025年12月31日(水)', 'a day from another year shows the year');
  /* 앱 언어와 상관없이 기기 시간대 — 영어 화면이어도 서울 날짜 */
  check(dayLabel(new Date('2026-12-12T15:30:00Z'), 'en', now) === 'Sun, Dec 13', 'label uses the device-zone calendar day, independent of app language');
}

/* ───────── 2 · 묶음 · 작은 얼굴 ───────── */
{
  process.env.TZ = 'Asia/Seoul';
  const t0 = Date.parse('2026-12-12T03:00:00Z');
  const s = (n: number) => new Date(t0 + n * 1000).toISOString();
  let rows = timeline([
    { id: 'u1', role: 'user', at: s(0) },
    { id: 'u2', role: 'user', at: s(5) },
    { id: 'c1', role: 'coach', author: 'ai', at: s(9) },
    { id: 'c2', role: 'coach', author: 'ai', at: s(12) },
    { id: 'c3', role: 'coach', author: 'kang', at: s(15) },
    { id: 'c4', role: 'coach', author: 'kang', at: s(16), breakAfter: true },
    { id: 'c5', role: 'coach', author: 'kang', at: s(20) },
  ]);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  check(by.u1.first && !by.u1.last && !by.u2.first && by.u2.last, 'adjacent user messages on the same day form one group');
  check(by.c1.first && !by.c1.avatar && by.c2.last && by.c2.avatar, 'coach group: avatar only on the last incoming bubble');
  check(by.c3.first && by.c2.last, 'author change breaks the group (no attribution to another coach)');
  check(by.c4.last && by.c4.avatar && by.c5.first, 'a message with cards ends its group');
  /* 누가 썼는지 모르는 옛 답은 아는 코치 답과 묶지 않는다 */
  rows = timeline([
    { id: 'a', role: 'coach', author: null, at: s(0) },
    { id: 'b', role: 'coach', author: 'ai', at: s(1) },
  ]);
  check(rows[0].last && rows[0].avatar && rows[1].first, 'unknown author is never grouped with a known coach');
  /* 날짜가 바뀌면 묶음도 끊긴다 · 시각을 모르면 묶지 않는다 */
  rows = timeline([
    { id: 'a', role: 'coach', author: 'ai', at: '2026-12-12T14:59:00Z' },
    { id: 'b', role: 'coach', author: 'ai', at: '2026-12-12T15:00:30Z' },
    { id: 'c', role: 'coach', author: 'ai', at: null },
  ]);
  check(rows[0].last && rows[1].first && rows[1].divider !== null, 'day change breaks the group');
  check(rows[1].last && rows[2].first, 'unknown time is not on a known day: not grouped');
  /* 실패한 보내기는 혼자 */
  rows = timeline([
    { id: 'a', role: 'user', at: s(0) },
    { id: 'p', role: 'user', at: s(3), failed: true },
  ]);
  check(rows[0].last && rows[1].first, 'a failed send stands alone (retry row below it)');
  check(DM.innerGap === 2 && DM.groupGap === 12, '2pt between bubbles and 12pt between turns');
  check(DM.outerRadius === 20 && DM.innerRadius === 4, '20pt outer arc and 4pt join');
}

/* ───────── 2 · 얼굴 · 머리 글 ───────── */
{
  check(coachAvatar('ai', 'ko').kind === 'mark', 'default coach keeps the existing S mark');
  const k = coachAvatar('kang', 'ko');
  const p = coachAvatar('park', 'ko');
  const c = coachAvatar('choi', 'ko');
  check(k.kind === 'mono' && k.glyph === '강' && p.kind === 'mono' && p.glyph === '응' && c.kind === 'mono' && c.glyph === '분', 'named coaches use restrained monograms from their short name');
  check(k.kind === 'mono' && p.kind === 'mono' && c.kind === 'mono' && new Set([k.accent, p.accent, c.accent]).size === 3, 'each named coach has a distinct accent');
  check(coachAvatar('kang', 'en').kind === 'mono' && (coachAvatar('kang', 'en') as { glyph: string }).glyph === 'F' && (coachAvatar('kang', 'ja') as { glyph: string }).glyph === '毅', 'monogram follows the app language name');
  check(coachAvatar(null, 'ko').kind === 'neutral', 'unknown identity stays neutral (no invented portrait)');

  let h = headerLines({ coach: 'ai', title: '메인 대화', isDraft: false, main: true, locale: 'ko' });
  check(h.primary === 'AI 코치' && h.secondary === '메인 대화', 'main thread: coach name first, main title second');
  h = headerLines({ coach: 'kang', title: '착지 균형 이야기', isDraft: false, main: false, locale: 'ko' });
  check(h.primary === '김강단 코치' && h.secondary === '착지 균형 이야기', 'topic thread: coach name first, topic title second');
  h = headerLines({ coach: 'ai', title: 'AI 코치', isDraft: true, main: false, locale: 'ko' });
  check(h.primary === 'AI 코치' && h.secondary === null, 'draft: the coach name is not repeated');
  h = headerLines({ coach: null, title: '새 대화', isDraft: true, main: false, locale: 'ko' });
  check(h.primary === '새 대화' && h.secondary === null && h.avatar.kind === 'neutral', 'unknown coach: neutral header, thread title only');
}

/* ───────── 3 · 보내는 중 · 다시 보내기 · 받아 둔 대화 · 다시 주기 ───────── */
{
  process.env.TZ = 'Asia/Seoul';
  const { threadStore } = await import('~/coach/thread-store');
  /* 보내는 중 줄은 처음 누른 때 하나 — 실패하고 다시 보내도 그대로(날짜 줄이 흔들리지 않는다) */
  const st = threadStore('dm-owner');
  const k = st.newDraft();
  const { requestId } = st.startSend(k, '자정 넘어 보낸 말');
  const first = st.pending(k)[0].at;
  check(typeof first === 'string' && localDayKey(first) !== null, 'pending send carries a stable optimistic time');
  st.failSend(requestId);
  const again = st.retry(requestId, k);
  check(!!again && st.pending(k)[0].at === first, 'retry keeps the original optimistic time (no new date on retry)');
  /* 자정 뒤 보내는 중 줄 — 앞 마디와 날이 다르면 그 줄 위에 날짜 줄, 확인되면 서버 시각으로 같은 자리 */
  const before = timeline([
    { id: 'c', role: 'coach', author: 'ai', at: '2026-12-12T14:58:00Z' },
    { id: requestId, role: 'user', at: '2026-12-12T15:00:05Z' },
  ]);
  const after = timeline([
    { id: 'c', role: 'coach', author: 'ai', at: '2026-12-12T14:58:00Z' },
    { id: 'me-x', role: 'user', at: '2026-12-12T15:00:06Z' },
    { id: 'r', role: 'coach', author: 'ai', at: '2026-12-12T15:00:06.001Z' },
  ]);
  check(before[1].divider === '2026-12-13' && after[1].divider === '2026-12-13' && after[2].divider === null, 'pending after midnight shows the new day; the confirmed pair keeps one divider (no duplicate)');
  /* 다시 주기(끊긴 뒤 저장된 답) — 저장된 시각이 자정 앞이면 그날 줄 그대로(지금 시각으로 지어내지 않는다) */
  const replay = timeline([
    { id: 'u', role: 'user', at: '2026-12-12T14:59:00Z' },
    { id: 'r', role: 'coach', author: 'ai', at: '2026-12-12T14:59:00.001Z' },
    { id: 'n', role: 'user', at: '2026-12-12T15:10:00Z' },
  ]);
  check(replay[1].divider === null && replay[2].divider === '2026-12-13', 'replayed reply keeps its stored pre-midnight time; the next day starts after it');
  /* 받아 둔 대화(다시 열 때 먼저 그린다) — 마디 시각을 그대로 들고 있다 */
  /* (chat-cache 는 rpc 를 끌어와 이 실행기로 직접 못 읽는다 — 원문으로: 마디를 통째로 둔다, 동의 없을 때만 비운다) */
  const cache = readFileSync('native/src/coach/chat-cache.ts', 'utf8');
  check(/threads\.byKey\.set\(key, data\)/.test(cache) && /messages: \[\], unreadIds: \[\]/.test(cache) && !/messages\.map\(/.test(cache), 'cached thread keeps whole message objects (time included) for the next open');
  /* 날짜 줄은 마디가 아니다 — 묶음 계산에 마디 수 · 번호를 더하지 않는다 */
  const rows = timeline([
    { id: 'a', role: 'user', at: '2026-12-11T03:00:00Z' },
    { id: 'b', role: 'user', at: '2026-12-12T03:00:00Z' },
  ]);
  check(rows.length === 2 && rows.map((r) => r.id).join() === 'a,b', 'dividers are not rows: message count and ids unchanged');
}

/* ───────── 화면 원문 — 층 순서 · 한 구역 · 막힘 ───────── */
{
  const screen = readFileSync('native/src/app/coach-chat.tsx', 'utf8');
  check(/Math.min\(bar.accessoriesH, fit.notesMaxH\)/.test(screen), 'only the visible part of the accessory stack occludes the timeline');
  check(/fit.expand[\s\S]*?moveDetent\(1, reduceMotion \? 0 :/.test(screen), 'automatic expansion respects reduced motion');
  const veil = readFileSync('native/src/coach/chat-veil.tsx', 'utf8');
  check(/quiet .*\[1, 1\].*blur .*\[0.94, 0.64\].*\[0.98, 0.94\]/.test(veil), 'translucent iOS header, opaque high contrast and dense fallback');
  check(/paddingHorizontal: DM.headerGutter/.test(screen), 'header keeps its original touch clearance');
  const composer = readFileSync('native/src/coach/chat-composer.tsx', 'utf8');
  check(!/zIndex:\s*-1/.test(screen), 'the interactive composer bar is no longer stacked behind the list (no zIndex -1)');
  check(/chatEdges\(/.test(screen), 'screen derives its layout from the measured edges model');
  check(/readableBand\(/.test(screen) && /boxReadable\(/.test(screen), 'read receipts use the shared visible region');
  check((screen.match(/anchorOffset\(/g) ?? []).length >= 2, 'unread and search jumps both use the shared anchor offset');
  check(/scrollIndicatorInsets=/.test(screen), 'scroll indicator stays inside the visible region');
  check(/keepsEnd\(\{ before: before\.viewport, now: h, following: follow\.current\.following, content: before\.content \}\)/.test(screen) && !/positioned\.current && before\.viewport > 0/.test(screen), 'viewport shrink keeps the end via the shared rule, not gated on the initial-position flag');
  check(/timeline\(/.test(screen) && /dayLabel\(/.test(screen), 'screen renders day dividers from the timeline model');
  check(/<ComposerGlow[^>]*\/>/.test(screen) && !/<ComposerGlow/.test(composer.replace(/export function ComposerGlow[\s\S]*$/, '')), 'composer glow is rendered behind the list, not inside the interactive bar');
  check(/pointerEvents="none"/.test(composer.slice(composer.indexOf('export function ComposerGlow'))), 'decorative glow never takes touches');
  check(/scrollEnabled=\{stackH > notesMaxH\}/.test(composer), 'long notices remain reachable');
  check(/st.noteBackdrop/.test(composer), 'the covered messages cannot leak between notices');
  check(/MIN_H = DM\.pillMin/.test(composer) && /pillRadius\(/.test(composer), 'composer height and radius come from the shared model');
  check(/hitSlop|sendHit/.test(composer) && /width: 44, height: 44/.test(composer), 'send keeps a 44×44 hit area');
  /* 알림이 사라지면 덧붙임 칸이 빠진다 — 마지막으로 잰 높이를 들고 있으면 대화가 빈 띠만큼 떠 있다(시뮬레이터에서 찾음) */
  check(/const noteCount = notes\.length;/.test(composer) && /accessoriesH: noteCount \? stackH : 0/.test(composer), 'accessory height drops to 0 when the last note disappears (unmounted stack never reports 0)');
}

console.log(`coach DM edges: ${passed} checks passed (pure rules · extracted source — no device/model)`);
