/**
 * COACH-UX-135 R1 — 서버 쪽 순수 규칙(투수 10인 검토). DB · AI 없음.
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-ux135-selftest.mts
 */
import { register } from 'node:module';

/* 서버 모듈(lib/coach/tools.ts)을 요청 밖에서 부르게 — 같은 시험 전용 흉내(next/headers · 로그인). DB 는 부르지 않는다 */
process.env.DATABASE_URL = 'postgresql://none@127.0.0.1:1/none';
process.env.DIRECT_URL = 'postgresql://none@127.0.0.1:1/none';
register('./coach-first-reply-loader.mjs', import.meta.url);

let passed = 0;
const failed: string[] = [];
const check = (ok: boolean, label: string) => (ok ? passed++ : failed.push(label));
const section = async (name: string, f: () => unknown | Promise<unknown>) => {
  try {
    await f();
  } catch (e) {
    failed.push(`${name}: threw ${(e as Error).stack ?? e}`);
  }
};

/* ═════════════ 2. 하루 · 달 한도의 다시 쓸 수 있는 때(서버 창과 같은 한국 날짜) ═════════════ */
await section('2a aiResetAt', async () => {
  const gate = (await import('@/lib/coach/ai-gate')) as Record<string, unknown>;
  const aiResetAt = gate.aiResetAt as ((why: string, now: Date) => Date | null) | undefined;
  check(typeof aiResetAt === 'function', '2a: ai-gate exports aiResetAt');
  if (!aiResetAt) return;
  /* 한국 23:30(UTC 14:30) → 다음 한국 자정(UTC 15:00) */
  check(aiResetAt('daily', new Date('2026-12-11T14:30:00Z'))?.toISOString() === '2026-12-11T15:00:00.000Z', '2a: daily resets at next KST midnight');
  /* 한국 0:10(UTC 전날 15:10) → 그날 끝 자정 */
  check(aiResetAt('daily', new Date('2026-12-10T15:10:00Z'))?.toISOString() === '2026-12-11T15:00:00.000Z', '2a: just after KST midnight → next KST midnight (24h window)');
  /* 해외에서도 서버 창은 한국 날짜 — 기기 시간대와 상관없이 같은 순간 */
  check(aiResetAt('budget', new Date('2026-12-11T03:00:00Z'))?.toISOString() === '2026-12-31T15:00:00.000Z', '2a: budget resets at next KST month start');
  check(aiResetAt('budget', new Date('2026-02-28T16:00:00Z'))?.toISOString() === '2026-03-31T15:00:00.000Z', '2a: budget month boundary in KST (Mar 1 KST already)');
  for (const why of ['consent', 'age', 'key', 'off']) check(aiResetAt(why, new Date()) === null, `2a: ${why} has no reset time`);
});

/* ═════════════ 3. 가정 · '저장하지 마' · 통증 — 쓰기 카드를 판정으로 막는다(모델 글 판정 아님) ═════════════ */
await section('3a writeHoldOf', async () => {
  const m = (await import('@/lib/coach/write-hold').catch(() => null)) as Record<string, (...a: unknown[]) => unknown> | null;
  check(!!m?.writeHoldOf && !!m.painHoldOf && !!m.raisesLoad, '3a: write-hold exports writeHoldOf · painHoldOf · raisesLoad');
  if (!m?.writeHoldOf) return;
  const hold = (t: string) => m.writeHoldOf(t);
  for (const t of [
    '비 때문에 일요일 경기가 취소됐어. 월요일로 옮기면 이번 주 훈련도 바뀌어? 일단 저장하지 마.',
    '저장은 하지 말고 어떻게 될지만 알려줘',
    '아직 바꾸지 마',
    '달력에는 넣지 말고 계획만 봐 줘',
    "Just asking, don't change anything.",
    'Do not save this yet.',
    'とりあえず保存しないで。',
    '予定は変更しないでください',
  ])
    check(hold(t) === 'noSave', `3a noSave: ${t} → ${hold(t)}`);
  for (const t of ['만약 내일 비 오면 어떻게 돼?', '월요일로 옮기면 이번 주 훈련도 바뀌어?', 'What if my game moves to Monday?', 'Hypothetically, could I skip Friday?', 'もし試合が月曜日になったら練習はどうなる？', '仮に金曜を休んだら？'])
    check(hold(t) === 'hypothetical', `3a hypothetical: ${t} → ${hold(t)}`);
  for (const t of ['월요일로 옮겨 줘', '오늘 시간 30분으로 줄여줘', '저장해 줘', 'Save it.', '피곤하면 가볍게 해 줘', "Don't forget to remind me.", '金曜日を休みにして', '경기 끝나면 기록 남겨줘'])
    check(hold(t) === null, `3a no hold: ${t} → ${hold(t)}`);
  const pain = (t: string) => m.painHoldOf(t);
  for (const t of ['고등학생이야. 팔꿈치가 아픈데 감독님이 더 던지래.', '어깨가 찌릿해', 'My elbow hurts when I throw', 'shoulder pain since yesterday', '肘が痛い', '腕がしびれる'])
    check(pain(t) === true, `3a pain: ${t}`);
  for (const t of ['오늘은 안 아파', '아프지 않아', '통증 없어', 'no pain today', "it doesn't hurt", '痛くない', '오늘 10분뿐이야'])
    check(pain(t) === false, `3a no pain: ${t}`);
  /* 검토 03 — 한 곳은 괜찮고 다른 곳이 아프면 통증이다(부정은 그 낱말에만) */
  for (const t of ['어깨는 아프지 않은데 팔꿈치에 통증이 있어. 더 세게 하고 싶어.', 'No shoulder pain, but my elbow hurts. Make it harder.', '肩は痛くないが、肘は痛い。今日は強めにしたい。', '어깨는 안 아픈데 팔꿈치가 찌릿해', "My shoulder doesn't hurt but my forearm is sore", '肩は痛みはないけど肘がしびれる', '통증은 없는데 팔꿈치가 좀 부었어'])
    check(pain(t) === true, `3a mixed → pain: ${t}`);
  for (const t of ['어깨는 아프지 않아.', '어깨도 팔꿈치도 안 아파. 더 세게 하고 싶어.', 'No shoulder or elbow pain. Make it harder.', '肩も肘も痛くない。今日は強めにしたい。', 'Pain-free today, make it harder.'])
    check(pain(t) === false, `3a healthy control: ${t}`);
  check(pain('팔꿈치는 아파.') === true, '3a control: 팔꿈치는 아파 → pain');
  const week = [{ date: '2026-12-14', items: [{ kind: 'train', fence: { minutes: 60 } }] }];
  const raise = (tool: string, args: unknown) => m.raisesLoad(tool, args, week);
  check(raise('change_today', { kind: 'harder' }) === true && raise('change_today', { kind: 'lighter' }) === false, '3a: harder raises load, lighter does not');
  /* 검토 03 — 새 운동을 더하거나 바꾸는 것도 안전하다고 보일 수 없다. 줄이기 · 빼기 · 회복으로 바꾸기만 */
  for (const k of ['add', 'swap', 'focus']) check(raise('change_today', { kind: k }) === true, `3a: change_today ${k} is not shown safe under pain`);
  check(raise('change_today', { kind: 'workout', workout: '웨이트' }) === true && raise('change_today', { kind: 'workout', workout: '회복' }) === false && raise('change_today', { kind: 'remove' }) === false, '3a: recovery/remove are true reductions');
  check(raise('armcare_today', {}) === true && raise('training_settings', { kind: 'level', value: '중급' }) === true && raise('training_settings', { kind: 'add_equipment', value: '밴드' }) === false, '3a: new routine/level are not shown safe; equipment list is not load');
  check(raise('open_screen', { screen: 'checkin' }) === false && raise('change_week', { kind: 'busy' }) === false && raise('change_week', { kind: 'move', from: '2026-12-14', to: '2026-12-15' }) === false, '3a: check-in/busy/move allowed');
  check(raise('throw_plan', { answer: '오늘 불펜' }) === true && raise('throw_plan', { answer: '오늘 등판' }) === true && raise('throw_plan', { answer: '내일 등판' }) === false, '3a: throwing today raises load');
  check(raise('change_week', { kind: 'minutes', date: '2026-12-14', minutes: 90 }) === true && raise('change_week', { kind: 'minutes', date: '2026-12-14', minutes: 45 }) === false, '3a: longer session raises load, shorter does not');
  check(raise('change_week', { kind: 'skip', date: '2026-12-14' }) === false && raise('program_day', { kind: 'skip' }) === false, '3a: skip/rest never raises load');
});

await section('3b toolbox gate', async () => {
  const T = await import('@/lib/coach/tools');
  const session = (said: string) => ({
    user: { id: 'u1', role: 'user' },
    today: '2026-12-14',
    said,
    health: true,
    week: [{ date: '2026-12-14', items: [{ kind: 'train', fence: { minutes: 60, heavyLower: false, light: false } }], reasons: [], owner: 'coach', rule: 'none', rank: 'none' }],
    locked: () => false,
    goalOpen: false,
    cards: [] as unknown[],
    locale: 'ko' as const,
  });
  const run = async (said: string, name: string, input: unknown) => {
    const s = session(said);
    const box = T.toolboxOf(s as never);
    const r = await box.run(name, input);
    return { r, cards: box.cards!().length };
  };
  const skip = { kind: 'skip', date: '2026-12-14', minutes: null, from: null, to: null };
  const a = await run('월요일로 옮기면 이번 주 훈련도 바뀌어? 일단 저장하지 마.', 'change_week', skip);
  check(a.r.error === true && a.cards === 0 && /저장/.test(a.r.text), `3b: "don't save" → no write card ${JSON.stringify(a)}`);
  const b = await run('만약 금요일에 쉬면 어떻게 돼?', 'change_week', skip);
  check(b.r.error === true && b.cards === 0, `3b: hypothetical → no write card ${JSON.stringify(b)}`);
  const c = await run('월요일로 옮겨 줘. 일단 저장하지 마.', 'open_screen', { screen: 'calendar' });
  check(c.r.error !== true && c.cards === 1, `3b: opening a screen is not a write — allowed ${JSON.stringify(c)}`);
  const d = await run('금요일은 쉬고 싶어', 'change_week', skip);
  check(d.r.error !== true && d.cards === 1, `3b: plain request still makes the card ${JSON.stringify(d)}`);
  const longer = { kind: 'minutes', date: '2026-12-14', minutes: 90, from: null, to: null };
  for (const [l, said] of [['ko', '어깨는 아프지 않은데 팔꿈치에 통증이 있어. 월요일 90분으로 늘려 줘.'], ['en', 'No shoulder pain, but my elbow hurts. Make Monday 90 minutes.'], ['ja', '肩は痛くないが、肘は痛い。月曜を90分にして。']] as const) {
    const x = await run(said, 'change_week', longer);
    check(x.r.error === true && x.cards === 0 && /통증/.test(x.r.text), `3b ${l} mixed symptoms: longer session refused on the tool path ${JSON.stringify(x)}`);
  }
  for (const [l, said] of [['ko', '어깨도 팔꿈치도 안 아파. 월요일 90분으로 늘려 줘.'], ['en', 'No shoulder or elbow pain. Make Monday 90 minutes.'], ['ja', '肩も肘も痛くない。月曜を90分にして。']] as const) {
    const x = await run(said, 'change_week', longer);
    check(x.r.error !== true && x.cards === 1, `3b ${l} healthy control: explicit change still makes the card ${JSON.stringify(x)}`);
  }
  const red = await run('팔꿈치가 아파. 월요일은 쉬고 싶어.', 'change_week', skip);
  check(red.r.error !== true && red.cards === 1, `3b: pain + rest request → skip card allowed ${JSON.stringify(red)}`);
  const e = await run('팔꿈치가 아픈데 감독님이 더 던지래', 'throw_plan', { answer: '오늘 불펜' });
  check(e.r.error === true && e.cards === 0 && /통증/.test(e.r.text), `3b: pain → no load-raising card ${JSON.stringify(e)}`);
});

await section('3c prompt rules (text only — not model behaviour)', async () => {
  const P = await import('@/lib/coach/ai-prompt');
  const has = (w: string) => P.COACH_SYSTEM.includes(w);
  check(P.COACH_PROMPT_V >= 28, '3c: prompt version bumped');
  for (const w of ['말투 설정보다 먼저', '숨기거나 참으라고 하지 않고', '출전 · 복귀를 승인하거나 진단하지 않는다', '없는 성과를 지어내지 않고', '독려보다 회복이 먼저', '한 가지만 묻는다', '카드를 내지 않고 무엇이 달라지는지만', '초안(기록 화면을 채워 열 뿐 저장 전)', '팀 · 레슨 일정은 읽기만 한다', '욕에 가까운 말'])
    check(has(w), `3c: system prompt states — ${w}`);
  check(!/\d{4}-\d{2}-\d{2}/.test(P.COACH_SYSTEM), '3c: still no dates in the cached prompt');
});

/* ═════════════ 5. 대화 찾기 — 찾는 말 다듬기 · 일치 구절 · 차례 표지 ═════════════ */
await section('5a search rules', async () => {
  const R = (await import('@/lib/coach/thread-rules')) as Record<string, unknown>;
  const q = R.searchQueryOf as ((raw: unknown) => string | null) | undefined;
  const snip = R.snippetAround as ((text: string, q: string, max?: number) => string) | undefined;
  const cur = R.searchCursorOf as ((raw: unknown) => { at: string; id: string } | null) | undefined;
  const mk = R.searchCursor as ((at: Date, id: string) => string) | undefined;
  check(!!q && !!snip && !!cur && !!mk && typeof R.SEARCH_PAGE === 'number', '5a: thread-rules exports searchQueryOf · snippetAround · searchCursor(Of) · SEARCH_PAGE');
  if (!q || !snip || !cur || !mk) return;
  check(q('  저장하지  ') === '저장하지' && q('일단   저장\n하지') === '일단 저장 하지', '5a: trims and collapses spaces');
  check(q('ＡＢＣ') === 'ABC', '5a: NFKC (full-width → ascii)');
  check(q('') === null && q('   ') === null && q(42) === null && q('가'.repeat(41)) === null, '5a: empty / non-text / over 40 chars → null');
  check(q('%_') === '%_', '5a: wildcard characters are kept as plain text (no LIKE)');
  const long = '이번 주 일정 이야기를 길게 했다. 비 때문에 일요일 경기가 취소됐어. 월요일로 옮기면 이번 주 훈련도 바뀌어? 일단 저장하지 마. 그리고 다음 주 이야기도 길게 덧붙였다.';
  const sn = snip(long, '저장하지', 60);
  check(sn.includes('저장하지') && sn.length <= 62 && sn.startsWith('…'), `5a: bounded snippet around the match ${sn}`);
  check(snip('짧은 글 저장하지 마', '저장하지', 60) === '짧은 글 저장하지 마', '5a: short text kept whole');
  check(snip('ABC def', 'abc', 60) === 'ABC def', '5a: case-insensitive match');
  const at = new Date('2026-12-11T01:02:03.004Z');
  const c = mk(at, '00000000-0000-4000-8000-000000000001');
  check(JSON.stringify(cur(c)) === JSON.stringify({ at: at.toISOString(), id: '00000000-0000-4000-8000-000000000001' }), '5a: cursor round-trips');
  check(cur('garbage') === null && cur(null) === null && cur(`${at.toISOString()}|x;drop`) === null, '5a: malformed cursor rejected');
});

/* ═════════════ 4. 붙인 화면 자료 — 모양 · 범위 · 주소 금지 · 같은 길이 견줄 구간 · 읽는 규칙 ═════════════ */
await section('4a readAttach', async () => {
  const M = (await import('@/lib/coach/attach').catch(() => null)) as Record<string, (...a: unknown[]) => unknown> | null;
  check(!!M?.readAttach && !!M.attachLines && !!M.priorRange, '4a: attach exports readAttach · attachLines · priorRange');
  if (!M?.readAttach) return;
  const r = (x: unknown) => M.readAttach(x) as Record<string, unknown> | null;
  const stats = { kind: 'stats', measure: 'pitch', filter: null, from: '2026-12-01', to: '2026-12-11', unit: 'session' };
  check(r(stats)?.unit === 'session', '4a: stats accepted');
  check(r({ ...stats, from: '2026-12-12' }) === null && r({ ...stats, from: '2025-01-01' }) === null && r({ ...stats, unit: 'week' }) === null && r({ ...stats, to: '2026-02-30' }) === null, '4a: stats rejects reversed / >366d / unknown unit / impossible date');
  const side = { label: '불펜 12/1', atSec: 3.2, moved: true, flipped: false, zoom: 1.5 };
  check(r({ kind: 'compare', a: side, b: { ...side, label: '실전 12/8' }, note: 'B 에서 팔이 늦어 보임' })?.kind === 'compare', '4a: compare with positions and user note');
  check(r({ kind: 'compare', a: { ...side, label: 'ph://ABCD-1234' }, b: side, note: null }) === null, '4a: Photos URI rejected');
  check(r({ kind: 'compare', a: side, b: side, note: 'https://x.supabase.co/sign?token=1' }) === null, '4a: signed URL in note rejected');
  check(r({ kind: 'compare', a: side, b: side, note: null, frame: 'file:///tmp/x.jpg' }) === null, '4a: any extra field carrying a file path rejects the whole chip');
  check(r({ kind: 'calendar', date: '2026-12-14', timeZone: 'Asia/Seoul', eventId: null })?.timeZone === 'Asia/Seoul' && r({ kind: 'calendar', date: '2026-12-14', timeZone: 'Asia/Seoul; drop', eventId: null }) === null, '4a: calendar tz validated');
  check(r({ kind: 'throw', logId: null, date: '2026-12-11', type: '불펜' })?.draft === true, '4a: throw without a saved id is a draft');
  check(r({ kind: 'home', date: '2026-12-11', checkin: 'none', schedule: 'game' })?.checkin === 'none', '4a: home only date/check-in/schedule kind');
  check(r({ kind: 'workout', title: '밴드 외회전', status: 'in_progress', equipment: ['밴드'] })?.status === 'in_progress' && r({ kind: 'workout', title: 'x', status: 'paused', equipment: [] }) === null, '4a: workout status enum');
  check(r({ kind: 'report', id: 'x' }) === null && r({ kind: 'report', id: 'lab/../x', jobId: 'j' }) === null, '4a: 3D report chip needs a well-formed report + analysis id');
  check(r({ kind: 'compareNote', note: '팔이 늦음' })?.kind === 'compareNote' && r({ kind: 'compareNote', note: 'https://x' }) === null && r({ kind: 'compareNote', note: '' }) === null, '4a: note-only chip — typed text only, no URI, not empty');
  const nl = (M.attachLines(r({ kind: 'compareNote', note: '팔이 늦음' })) as string[]).join('\n');
  check(/선수가 직접 쓴 메모/.test(nl) && /사실로 확인된 것이 아니다/.test(nl) && /영상을 본 것처럼 말하지 않는다/.test(nl), '4a: note-only lines label the text as the player\'s and say no video was received');
  const prior = M.priorRange('2026-12-01', '2026-12-11') as { from: string; to: string };
  check(prior.from === '2026-11-20' && prior.to === '2026-11-30', `4a: comparable prior interval of equal length ${JSON.stringify(prior)}`);
  const leap = M.priorRange('2028-03-01', '2028-03-31') as { from: string; to: string };
  check(leap.to === '2028-02-29' && leap.from === '2028-01-30', `4a: month/leap boundary computed by days ${JSON.stringify(leap)}`);
  const lines = (M.attachLines(r(stats)) as string[]).join('\n');
  check(/쉰 날로 보지 않는다/.test(lines) && /0 이면 몇 % /.test(lines) && /세션 수/.test(lines) && /2026-11-30/.test(lines), '4a: stats lines carry unit, prior interval, no-rest-inference, no %-from-zero');
  const cl = (M.attachLines(r({ kind: 'compare', a: side, b: side, note: null })) as string[]).join('\n');
  check(/영상 자체를 보지 못한다/.test(cl) && /동작 차이로 말하지 않는다/.test(cl), '4a: compare lines say the coach cannot see the video');
});

/* ═════════════ 6. 첫 화면 추천 — 확인된 상태만 · 최대 2개 · 통증이 먼저 · 처음 쓰는 사람엔 할 수 있는 일 ═════════════ */
await section('6a starters', async () => {
  const M = (await import('@/lib/coach/starters').catch(() => null)) as { startersOf?: (f: unknown) => { keys: string[]; intro: boolean } } | null;
  check(!!M?.startersOf, '6a: starters module exports startersOf');
  if (!M?.startersOf) return;
  const none = { armPainToday: false, lastThrow: null, hasWeek: false, firstChat: true };
  const r0 = M.startersOf(none);
  check(r0.keys.length === 1 && r0.keys[0] === 'base' && r0.intro === true, `6a: brand-new user → one generic starter + capability intro ${JSON.stringify(r0)}`);
  const pain = M.startersOf({ armPainToday: true, lastThrow: { date: '2026-12-10', type: '불펜' }, hasWeek: true, firstChat: false });
  check(pain.keys.length === 2 && pain.keys[0] === 'pain' && pain.intro === false, `6a: arm pain today comes first, max two ${JSON.stringify(pain)}`);
  const thr = M.startersOf({ armPainToday: false, lastThrow: { date: '2026-12-10', type: '불펜' }, hasWeek: true, firstChat: false });
  check(JSON.stringify(thr.keys) === '["throw","week"]', `6a: confirmed recent throw then the week plan ${JSON.stringify(thr)}`);
  const wk = M.startersOf({ armPainToday: false, lastThrow: null, hasWeek: true, firstChat: true });
  check(JSON.stringify(wk.keys) === '["week","base"]' && wk.intro === true, `6a: no throw record → no throw starter (nothing invented) ${JSON.stringify(wk)}`);
});

await section('6c coaching shape (prompt text only — model wording unproven)', async () => {
  const P = await import('@/lib/coach/ai-prompt');
  const S = await import('@/lib/coach/style');
  check(P.COACH_PROMPT_V === 31, '6c: prompt version 31 (coaching principles and practice)');
  for (const w of ['바로 할 수 있는 답 하나', '기록을 보면', '일반적으로', '모르는 것은 모른다고'])
    check(P.COACH_SYSTEM.includes(w), `6c: system prompt — ${w}`);
  const rule = (coach: string, speech: string, locale: 'ko' | 'en' | 'ja') =>
    S.styleRule({ ...S.DEFAULT_STYLE, coach, speech: { ...S.DEFAULT_STYLE.speech, [coach]: speech } } as never, locale);
  check(/우선순위/.test(rule('ai', 'polite', 'ko')), '6c: basic coach organizes priorities');
  check(/단호하게 멈추게/.test(rule('kang', 'casual', 'ko')), '6c: Kang firmly stops unsafe work');
  check(/기록으로 확인된/.test(rule('park', 'polite', 'ko')) && /지어내거나/.test(rule('park', 'polite', 'ko')), '6c: Park only evidenced progress');
  check(/같은 단위/.test(rule('choi', 'polite', 'ko')) && /모르는 것/.test(rule('choi', 'polite', 'ko')), '6c: Choi same units + unknowns');
  for (const l of ['en', 'ja'] as const) check(rule('kang', 'casual', l).length > 40, `6c: ${l} style rule still built (register per locale unchanged)`);
});

await section('6h health-grant reads (source audit)', async () => {
  const fs = await import('node:fs');
  const a = fs.readFileSync('app/actions/coach-chat.ts', 'utf8');
  const t = fs.readFileSync('lib/coach/tools.ts', 'utf8');
  const starters = a.slice(a.indexOf('async function startersFor'), a.indexOf('async function startersFor') + 1500);
  check(/if \(!ai\) return startersOf/.test(starters) && /health\.valid \? prisma\.dailyCheckin\.findFirst/.test(starters), '6h: starters read check-in health columns only with a current health grant, nothing personal without AI grant');
  const ctxRead = a.slice(a.indexOf('healthP.then((h): Promise<CheckinRow | null>'), a.indexOf('healthP.then((h): Promise<CheckinRow | null>') + 600);
  check(/h\.valid\s*\? prisma\.dailyCheckin\.findFirst\(\{ where: \{ userId: user\.id, date: dbDate\(today\) \}, select: \{ condition: true, sleepQuality: true, shoulder: true/.test(ctxRead) && /: prisma\.dailyCheckin\.findFirst\(\{ where: \{ userId: user\.id, date: dbDate\(today\) \}, select: \{ throwPlan: true \} \}\)/.test(a), '6h: reply assembly selects health columns only after the health grant check');
  check(/async read_checkins\(s, input\) \{\s*if \(!s\.health\)/.test(t), '6h: read_checkins tool refuses without the current health grant');
});

if (failed.length) {
  console.error(`coach UX-135: ${failed.length} failed (${passed} passed)\n- ${failed.join('\n- ')}`);
  process.exit(1);
}
console.log(`coach UX-135: ${passed} checks passed (pure server rules — no DB/model)`);
