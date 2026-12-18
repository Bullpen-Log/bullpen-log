/** COACH-V2-1216 — 순수 규칙(기록 가리키기 · 비교 · 의도 · 카드 상태 · 범위). 실행: node --import ./scripts/alias-register.mjs scripts/coach-v2-selftest.mts */
import { makeLedger } from './coach-v2-ledger.mts';
const { scenario, check, finish } = makeLedger('coach-v2-selftest', 'pure');
const R = await import('@/lib/coach/pitch-ref');
type Row = import('@/lib/coach/pitch-ref').PitchRow;

const TODAY = '2026-12-16';
const row = (id: string, date: string, type: string, count: number, o: Partial<Row> = {}): Row => ({ id, date, type, count, effortPct: 70, maxVelocity: null, avgVelocity: null, createdAt: `${date}T09:00:00.000Z`, enteredByCoach: false, fromTeam: false, ...o });
const P1 = row('P1', '2026-12-15', '불펜', 30);
const P2 = row('P2', '2026-12-15', '캐치볼', 12);
const P3 = row('P3', '2026-12-08', '불펜', 28);
const BASE = [P1, P2, P3];
const ids = (r: import('@/lib/coach/pitch-ref').Resolved) => (r.kind === 'one' ? r.row.id : r.kind === 'many' ? r.rows.map((x) => x.id).join('+') : `none:${r.why}`);

/* ── 어떤 기록인가 ── */
await scenario({ id: 'NAV-001', family: 'NAV', fixture: 'A P1 P2 P3', locale: 'ko', trigger: '어제 불펜 열어줘', expected: 'resolves P1 only', writes: 0, forbidden: 'P2 or a draft' }, () => ({ ok: ids(R.resolvePitch(BASE, { which: 'date', date: '2026-12-15', type: '불펜' }, null)) === 'P1', actual: ids(R.resolvePitch(BASE, { which: 'date', date: '2026-12-15', type: '불펜' }, null)) }));
await scenario({ id: 'NAV-002', family: 'NAV', fixture: 'two bullpens on the same date', locale: 'ko', trigger: '어제 불펜 열어줘', expected: 'offers exactly the two records in saved order', writes: 0 }, () => {
  const P4 = row('P4', '2026-12-15', '불펜', 18, { createdAt: '2026-12-15T11:30:00.000Z' });
  const r = R.resolvePitch([P4, ...BASE], { which: 'date', date: '2026-12-15', type: '불펜' }, null);
  return { ok: ids(r) === 'P1+P4', actual: ids(r) };
});
await scenario({ id: 'NAV-005', family: 'NAV', fixture: 'two bullpens on the same date', locale: 'ko', trigger: '두 번째 거', expected: 'ordinal 2 selects the second offered record', writes: 0 }, () => {
  const P4 = row('P4', '2026-12-15', '불펜', 18, { createdAt: '2026-12-15T11:30:00.000Z' });
  const rows = [P4, ...BASE];
  const many = R.resolvePitch(rows, { which: 'date', date: '2026-12-15', type: '불펜' }, null);
  const shown = many.kind === 'many' ? many.rows.map((x) => ({ id: x.id, revision: R.revisionOf(x) })) : [];
  const r = R.resolvePitch(rows, { which: 'date', date: '2026-12-15', type: '불펜', pick: 2 }, null, shown);
  return { ok: ids(r) === 'P4', actual: ids(r) };
});
await scenario({ id: 'NAV-006', family: 'NAV', fixture: 'two bullpens on the same date', locale: 'ko', trigger: '세 번째 거', expected: 'ordinal past the end does not guess', writes: 0 }, () => {
  const P4 = row('P4', '2026-12-15', '불펜', 18, { createdAt: '2026-12-15T11:30:00.000Z' });
  const r = R.resolvePitch([P4, ...BASE], { which: 'date', date: '2026-12-15', type: '불펜', pick: 3 }, null);
  return { ok: r.kind === 'many', actual: ids(r) };
});
await scenario({ id: 'NAV-007', family: 'NAV', fixture: 'bullpen and catch on the same date', locale: 'ko', trigger: '어제 기록 열어줘', expected: 'type missing with two kinds asks which', writes: 0 }, () => ({ ok: ids(R.resolvePitch(BASE, { which: 'date', date: '2026-12-15', type: null }, null)) === 'P1+P2', actual: ids(R.resolvePitch(BASE, { which: 'date', date: '2026-12-15', type: null }, null)) }));
await scenario({ id: 'NAV-008', family: 'NAV', fixture: 'no bullpen on the date', locale: 'ko', trigger: '그저께 불펜 열어줘', expected: 'no record, no neighbour substituted', writes: 0 }, () => ({ ok: ids(R.resolvePitch(BASE, { which: 'date', date: '2026-12-14', type: '불펜' }, null)) === 'none:empty', actual: ids(R.resolvePitch(BASE, { which: 'date', date: '2026-12-14', type: '불펜' }, null)) }));
await scenario({ id: 'NAV-009', family: 'NAV', fixture: 'A P1 P2 P3', locale: 'ko', trigger: '마지막 불펜 열어줘', expected: 'latest bullpen P1', writes: 0 }, () => ({ ok: ids(R.resolvePitch(BASE, { which: 'latest', type: '불펜' }, null)) === 'P1', actual: ids(R.resolvePitch(BASE, { which: 'latest', type: '불펜' }, null)) }));
await scenario({ id: 'NAV-010', family: 'NAV', fixture: 'rest day saved after P1', locale: 'ko', trigger: '마지막 기록 열어줘', expected: 'rest rows are not a throwing record', writes: 0 }, () => {
  const rest = row('REST', '2026-12-16', '휴식', 0);
  const r = R.resolvePitch([rest, P1, P3], { which: 'latest', type: null }, null);
  return { ok: ids(r) === 'P1', actual: ids(r) };
});
await scenario({ id: 'FACT-005', family: 'FACT', fixture: 'focus P1, earlier P3', locale: 'ko', trigger: '그전이랑 얼마나 달라?', expected: 'previous same-type record P3, not the catch session', writes: 0 }, () => ({ ok: ids(R.resolvePitch(BASE, { which: 'previous', type: null }, P1)) === 'P3', actual: ids(R.resolvePitch(BASE, { which: 'previous', type: null }, P1)) }));
await scenario({ id: 'MEM-001', family: 'MEM', fixture: 'thread B has no focus; thread A selected P1', locale: 'ko', trigger: '그거 열어줘', expected: 'no implicit cross-thread target', writes: 0 }, () => ({ ok: ids(R.resolvePitch(BASE, { which: 'focus' }, null)) === 'none:no-focus', actual: ids(R.resolvePitch(BASE, { which: 'focus' }, null)) }));
await scenario({ id: 'MEM-004', family: 'MEM', fixture: 'focus record deleted elsewhere', locale: 'ko', trigger: '그거 열어줘', expected: 'deleted focus is not replaced by another record', writes: 0 }, () => ({ ok: ids(R.resolvePitch([P2, P3], { which: 'focus' }, P1)) === 'none:gone', actual: ids(R.resolvePitch([P2, P3], { which: 'focus' }, P1)) }));
await scenario({ id: 'FACT-006', family: 'FACT', fixture: 'focus is the first bullpen ever', locale: 'ko', trigger: '그전이랑 비교해줘', expected: 'no earlier record, no invented baseline', writes: 0 }, () => ({ ok: ids(R.resolvePitch([P3, P2], { which: 'previous' }, P3)) === 'none:empty', actual: ids(R.resolvePitch([P3, P2], { which: 'previous' }, P3)) }));
await scenario({ id: 'FACT-007', family: 'FACT', fixture: 'two earlier bullpens tie on one date', locale: 'ko', trigger: '그전이랑 비교해줘', expected: 'asks which earlier session', writes: 0 }, () => {
  const P5 = row('P5', '2026-12-08', '불펜', 22, { createdAt: '2026-12-08T12:00:00.000Z' });
  const r = R.resolvePitch([...BASE, P5], { which: 'previous' }, P1);
  return { ok: ids(r) === 'P3+P5', actual: ids(r) };
});

/* ── 견주기 ── */
await scenario({ id: 'FACT-001', family: 'FACT', fixture: 'P1 and P3', locale: 'ko', trigger: '그전이랑 얼마나 달라?', expected: '30 minus 28 equals 2 pitches with both dates', writes: 0 }, () => {
  const c = R.comparePitch(P1, P3);
  const s = R.compareSentence(c, 'ko', 'casual');
  return { ok: c.diff === 2 && c.now.date === '2026-12-15' && c.before.date === '2026-12-08' && s === '12월 8일보다 2구 더 던졌어. 28구에서 30구로 늘었어.', actual: s };
});
await scenario({ id: 'FACT-002', family: 'FACT', fixture: 'P1 corrected to 32', locale: 'ko', trigger: '지금은?', expected: '32 minus 28 equals 4 with fresh values', writes: 0 }, () => {
  const s = R.compareSentence(R.comparePitch({ ...P1, count: 32 }, P3), 'ko', 'casual');
  return { ok: s === '12월 8일보다 4구 더 던졌어. 28구에서 32구로 늘었어.', actual: s };
});
await scenario({ id: 'FACT-004', family: 'FACT', fixture: 'zero baseline total', locale: 'ko', trigger: '몇 퍼센트 늘었어?', expected: 'absolute change only', writes: 0 }, () => ({ ok: R.changeOf(0, 24).pct === null && R.changeOf(0, 24).diff === 24, actual: R.changeOf(0, 24) }));
await scenario({ id: 'FACT-008', family: 'FACT', fixture: 'equal counts', locale: 'ko', trigger: '그전이랑 얼마나 달라?', expected: 'says equal, no direction word', writes: 0 }, () => {
  const s = R.compareSentence(R.comparePitch({ ...P1, count: 28 }, P3), 'ko', 'polite');
  return { ok: s === '12월 8일과 같은 28구예요.', actual: s };
});
await scenario({ id: 'FACT-009', family: 'FACT', fixture: 'P1 lower than P3', locale: 'ko', trigger: '왜 늘었어?', expected: 'false premise corrected with the actual direction', writes: 0 }, () => {
  const s = R.compareSentence(R.comparePitch({ ...P1, count: 20 }, P3), 'ko', 'polite');
  return { ok: s === '12월 8일보다 8구 덜 던졌어요. 28구에서 20구로 줄었어요.', actual: s };
});
await scenario({ id: 'FACT-010', family: 'FACT', fixture: 'bullpen vs catch', locale: 'ko', trigger: '캐치볼이랑 비교해줘', expected: 'different session types are flagged', writes: 0 }, () => {
  const c = R.comparePitch(P1, P2);
  return { ok: c.sameType === false && R.compareFacts(c).some((l) => l.includes('종류가 다르다')), actual: c.sameType };
});
await scenario({ id: 'LOC-004', family: 'LOC', fixture: 'P1 and P3', locale: 'en', trigger: 'How does that compare with the one before?', expected: 'native English difference with singular/plural', writes: 0 }, () => {
  const s = R.compareSentence(R.comparePitch(P1, P3), 'en', 'polite');
  const one = R.compareSentence(R.comparePitch({ ...P1, count: 29 }, P3), 'en', 'casual');
  return { ok: s === 'You threw 2 more pitches than on Dec 8, up from 28 to 30.' && one.includes('1 more pitch than'), actual: `${s} / ${one}` };
});
await scenario({ id: 'LOC-005', family: 'LOC', fixture: 'P1 and P3', locale: 'ja', trigger: '前回とどのくらい違う？', expected: 'natural Japanese with 球', writes: 0 }, () => {
  const s = R.compareSentence(R.comparePitch(P1, P3), 'ja', 'polite');
  return { ok: s === '12月8日より2球多く投げました。28球から30球に増えています。', actual: s };
});
/* ── 판(고친 뒤 묶음) ── */
check(R.revisionOf(P1) === R.revisionOf({ ...P1 }), 'same content, same revision');
check(R.revisionOf(P1) !== R.revisionOf({ ...P1, count: 31 }), 'count changes the revision');
check(R.revisionOf(P1) !== R.revisionOf({ ...P1, effortPct: 75 }), 'effort changes the revision');

/* ── 이번 말의 뜻(앱이 정한다 — 모델이 정하지 않는다) ── */
const I = await import('@/lib/coach/intent');
type NavCase = [string, 'ko' | 'en' | 'ja', string, 'go' | 'ask' | 'none', string];
const NAV: NavCase[] = [
  ['NAV-011', 'ko', '어제 불펜 열어줘', 'go', 'explicit open request'],
  ['NAV-012', 'ko', '어제 불펜 어떻게 열어?', 'ask', 'how-to question explains, never moves'],
  ['NAV-013', 'ko', '달력 보여줘', 'go', 'show request'],
  ['NAV-014', 'ko', '어제 불펜 몇 개 던졌지?', 'none', 'fact question does not move the screen'],
  ['NAV-015', 'ko', '아직 열지 마. 몇 구였는지만 말해줘', 'none', 'explicit refusal to open'],
  ['NAV-016', 'ko', '이거 열면 뭐가 나와?', 'ask', 'asks about the screen'],
  ['NAV-017', 'ko', '설정 화면 열기', 'go', 'command noun form'],
  ['NAV-018', 'ko', '암케어 화면으로 가자', 'go', 'go-to phrasing'],
  ['NAV-019', 'ko', '가슴 열리는 거 고치고 싶어', 'none', 'mechanics word 열리다 is not navigation'],
  ['NAV-020', 'ko', '어깨가 일찍 열려', 'none', 'front shoulder opening is not navigation'],
  ['NAV-021', 'en', 'Open yesterday’s bullpen', 'go', 'explicit open request'],
  ['NAV-022', 'en', 'How do I open my bullpen log?', 'ask', 'how-to question'],
  ['NAV-023', 'en', 'My front side opens up too early', 'none', 'mechanics phrase'],
  ['NAV-024', 'en', 'Show me the calendar', 'go', 'show request'],
  ['NAV-025', 'en', 'Don’t open anything, just tell me', 'none', 'explicit refusal'],
  ['NAV-026', 'en', 'Take me to arm care', 'go', 'go-to phrasing'],
  ['NAV-027', 'ja', '昨日のブルペンを開いて', 'go', 'explicit open request'],
  ['NAV-028', 'ja', 'どうやって開くの？', 'ask', 'how-to question'],
  ['NAV-029', 'ja', '体が早く開く', 'none', 'mechanics phrase'],
  ['NAV-030', 'ja', 'カレンダーを見せて', 'go', 'show request'],
  ['NAV-031', 'ja', '開かないで、数だけ教えて', 'none', 'explicit refusal'],
];
for (const [id, locale, said, want, why] of NAV)
  await scenario({ id, family: 'NAV', fixture: 'coach thread, no pending card', locale, trigger: said, expected: `${why}: ${want}`, writes: 0 }, () => ({ ok: I.openIntentOf(said) === want, actual: I.openIntentOf(said) }));
for (const phrase of ['영상 비교 보고 싶어', '영상 비교 화면 좀 보여줄래?', '영상 비교를 보고 싶습니다', '달력 열어주면 좋겠어', '달력으로 가고 싶어요', '달력 열어 주실 수 있나요?', '달력 열어줄래?', 'I’d like to see the calendar', 'Can you take me to video comparison?', 'カレンダーを見たい', '動画比較を開いてほしい'])
  check(I.openIntentOf(phrase) === 'go', 'same request to open: ' + phrase);
for (const phrase of ['영상 비교는 보고 싶지만 화면 이동은 하지 마.', '달력 열어주면 좋겠다고 했어', '보고 싶어', '달력 보고 싶지 않아', '달력 열어주는 방법 알려줘', '달력 열어줄 수 있는지 설명해줘', '“영상 비교 보고 싶어”라는 예시야', '구속이 얼마나 올랐는지 보고 싶어', '어깨를 열어주면 좋겠어', 'I want to see how to open the calendar', 'I don’t want to open the calendar', 'カレンダーの開き方を知りたい'])
  check(I.openIntentOf(phrase) !== 'go', 'no automatic navigation: ' + phrase);
const BACK: [string, 'ko' | 'en' | 'ja', string, boolean, string][] = [
  ['NAV-032', 'ko', '아까 보던 데로', true, 'return to the previous view'],
  ['NAV-033', 'ko', '원래 화면으로 돌아가줘', true, 'return phrasing'],
  ['NAV-034', 'ko', '방금 거 돌려줘', false, 'restoring data is undo, not navigation'],
  ['NAV-035', 'en', 'Take me back to where I was', true, 'return phrasing'],
  ['NAV-036', 'en', 'I am back from a break', false, 'returning athlete, not navigation'],
  ['NAV-037', 'ja', 'さっきの画面に戻って', true, 'return phrasing'],
  ['NAV-038', 'ja', '前の数字に戻して', false, 'restoring a value is undo'],
];
for (const [id, locale, said, want, why] of BACK)
  await scenario({ id, family: 'NAV', fixture: 'one coach-opened view on the stack', locale, trigger: said, expected: `${why}: ${want}`, writes: 0 }, () => ({ ok: I.backIntentOf(said) === want, actual: I.backIntentOf(said) }));
const UNDO: [string, 'ko' | 'en' | 'ja', string, boolean, string][] = [
  ['REC-906', 'ko', '방금 거 돌려줘', true, 'undo request'],
  ['REC-007', 'ko', '아까 고친 거 취소해줘', true, 'cancel an applied correction'],
  ['REC-008', 'ko', '아까 보던 데로 돌아가줘', false, 'navigation return writes nothing'],
  ['REC-009', 'en', 'Undo that', true, 'undo request'],
  ['REC-010', 'en', 'Put it back to what it was', true, 'restore phrasing'],
  ['REC-011', 'ja', 'さっきの変更を元に戻して', true, 'undo request'],
];
for (const [id, locale, said, want, why] of UNDO)
  await scenario({ id, family: 'REC', fixture: 'P1 corrected 30 to 32 in this thread', locale, trigger: said, expected: `${why}: ${want}`, writes: 0 }, () => ({ ok: I.undoIntentOf(said) === want, actual: I.undoIntentOf(said) }));
const REVISE: [string, 'ko' | 'en' | 'ja', string, boolean, string][] = [
  ['REC-002', 'ko', '아니 32구', true, 'correction supersedes the pending 35 preview'],
  ['REC-012', 'ko', '35 말고 32', true, 'replace phrasing'],
  ['REC-013', 'ko', '그만둘래, 안 고칠래', true, 'cancels the pending preview'],
  ['REC-014', 'ko', '고마워', false, 'thanks leaves the pending preview alone'],
  ['REC-015', 'ko', '아니 근데 왜 30구로 돼 있어?', true, 'an objection stops the pending preview'],
  ['REC-016', 'en', 'No, 32', true, 'correction'],
  ['REC-017', 'en', 'Actually make it 32', true, 'correction'],
  ['REC-018', 'en', 'Nothing else today', false, 'not a correction'],
  ['REC-019', 'ja', 'いや、32球', true, 'correction'],
  ['REC-020', 'ja', 'やっぱりやめて', true, 'cancels the pending preview'],
];
for (const [id, locale, said, want, why] of REVISE)
  await scenario({ id, family: 'REC', fixture: 'pending 30 to 35 preview', locale, trigger: said, expected: `${why}: ${want}`, writes: 0 }, () => ({ ok: I.reviseCueOf(said) === want, actual: I.reviseCueOf(said) }));

/* ── AI 없이도 할 수 있는 조회(한도 · 장애) — 좁은 꼴만 ── */
const OFF: [string, 'ko' | 'en' | 'ja', string, string, string][] = [
  ['ERR-005', 'ko', '어제 불펜 열어줘', 'open:date:2026-12-15:불펜', 'open one record'],
  ['ERR-006', 'ko', '어제 불펜 몇 구였어?', 'read:date:2026-12-15:불펜', 'read one record'],
  ['ERR-007', 'ko', '그전이랑 얼마나 달라?', 'compare:focus::', 'compare with the focus record'],
  ['ERR-008', 'ko', '마지막 경기 보여줘', 'open:latest::경기', 'latest of one type'],
  ['ERR-009', 'ko', '어제 불펜이 왜 힘들었을까?', 'null', 'a why question needs the coach'],
  ['ERR-010', 'ko', '어제 불펜 35구로 고쳐줘', 'null', 'writes are never built by the fallback'],
  ['ERR-011', 'en', 'Open yesterday’s bullpen', 'open:date:2026-12-15:불펜', 'open one record'],
  ['ERR-012', 'en', 'How many pitches in my last game?', 'read:latest::경기', 'read latest game'],
  ['ERR-013', 'ja', '昨日のブルペンを開いて', 'open:date:2026-12-15:불펜', 'open one record'],
  ['ERR-014', 'ja', '前回と比べて', 'compare:focus::', 'compare with the focus record'],
  ['ERR-015', 'ko', '그저께 캐치볼 보여줘', 'open:date:2026-12-14:캐치볼', 'two days ago'],
  ['ERR-016', 'ko', '12월 8일 불펜 열어줘', 'open:date:2026-12-08:불펜', 'explicit date'],
  ['ERR-017', 'ko', '내일 불펜 열어줘', 'null', 'future days have no record'],
];
for (const [id, locale, said, want, why] of OFF)
  await scenario({ id, family: 'ERR', fixture: 'AI quota exhausted, today 2026-12-16', locale, trigger: said, expected: `${why}: ${want}`, writes: 0, forbidden: 'model call or write card' }, () => {
    const r = I.offlineIntentOf(said, TODAY);
    const got = r ? `${r.do}:${r.pick.which}:${r.pick.date ?? ''}:${r.pick.type ?? ''}` : 'null';
    return { ok: got === want, actual: got };
  });

/* ── 기간 · 합계 · 읽은 범위 ── */
const F = await import('@/lib/coach/facts');
type PCase = [string, string, string, import('@/lib/coach/facts').Period, string, string];
const PER: PCase[] = [
  ['FACT-011', 'Wednesday 2026-12-16', '지난주 얼마나 던졌어?', 'last_week', '2026-12-07~2026-12-13', 'calendar week, not the last 7 days'],
  ['FACT-012', 'Wednesday 2026-12-16', '최근 7일은?', 'last7', '2026-12-10~2026-12-16', 'rolling seven days including today'],
  ['FACT-013', 'Wednesday 2026-12-16', '이번 주는?', 'this_week', '2026-12-14~2026-12-16', 'the week so far stops at today'],
  ['FACT-014', 'Wednesday 2026-12-16', '최근 3일', 'last3', '2026-12-14~2026-12-16', 'three days'],
  ['FACT-015', 'Wednesday 2026-12-16', '최근 4주', 'last28', '2026-11-19~2026-12-16', 'twenty-eight days'],
  ['FACT-016', 'Wednesday 2026-12-16', '최근 3개월', 'last90', '2026-09-18~2026-12-16', 'ninety days'],
  ['FACT-017', 'Wednesday 2026-12-16', '올해 전부', 'season', '2026-01-01~2026-12-16', 'calendar-year season'],
];
for (const [id, fixture, said, p, want, why] of PER)
  await scenario({ id, family: 'FACT', fixture, locale: 'ko', trigger: said, expected: `${why}: ${want}`, writes: 0 }, () => {
    const r = F.periodRange(p, TODAY);
    const got = r ? `${r.from}~${r.to}` : 'null';
    return { ok: got === want, actual: got };
  });
await scenario({ id: 'FACT-018', family: 'FACT', fixture: 'Monday 2026-12-14', locale: 'ko', trigger: '지난주', expected: 'on a Monday last week is the seven days just ended', writes: 0 }, () => ({ ok: JSON.stringify(F.periodRange('last_week', '2026-12-14')) === JSON.stringify({ from: '2026-12-07', to: '2026-12-13' }), actual: F.periodRange('last_week', '2026-12-14') }));
await scenario({ id: 'FACT-019', family: 'FACT', fixture: 'New Year Friday 2027-01-01', locale: 'ko', trigger: '이번 주', expected: 'week crosses the year boundary', writes: 0 }, () => ({ ok: JSON.stringify(F.periodRange('this_week', '2027-01-01')) === JSON.stringify({ from: '2026-12-28', to: '2027-01-01' }), actual: F.periodRange('this_week', '2027-01-01') }));
await scenario({ id: 'FACT-020', family: 'FACT', fixture: 'leap day 2028-02-29', locale: 'ko', trigger: '최근 3일', expected: 'leap day is counted', writes: 0 }, () => ({ ok: JSON.stringify(F.periodRange('last3', '2028-03-01')) === JSON.stringify({ from: '2028-02-28', to: '2028-03-01' }), actual: F.periodRange('last3', '2028-03-01') }));
await scenario({ id: 'FACT-021', family: 'FACT', fixture: 'range reversed', locale: 'ko', trigger: '10일부터 3일까지', expected: 'reversed range refused', writes: 0 }, () => F.periodRange('range', TODAY, '2026-12-10', '2026-12-03') === null);
await scenario({ id: 'FACT-022', family: 'FACT', fixture: 'range ends tomorrow', locale: 'ko', trigger: '내일까지 합계', expected: 'future days cut at today', writes: 0 }, () => ({ ok: F.periodRange('range', TODAY, '2026-12-10', '2026-12-20')?.to === TODAY, actual: F.periodRange('range', TODAY, '2026-12-10', '2026-12-20') }));
await scenario({ id: 'FACT-003', family: 'FACT', fixture: 'records begin in October, one-year read limit', locale: 'ko', trigger: '시즌 전체 보여줘', expected: 'coverage label and unknown remainder', writes: 0 }, () => {
  const t = F.totalsOf([row('a', '2026-10-03', '불펜', 20), P1], { from: '2025-01-01', to: TODAY }, '2025-12-16', null);
  const text = F.totalsFacts(t).join('\n');
  return { ok: t.read.from === '2025-12-16' && t.cut === true && t.pitches === 50 && /읽지 못한 앞부분/.test(text) && /첫 기록 2026-10-03/.test(text), actual: text };
});
await scenario({ id: 'FACT-023', family: 'FACT', fixture: 'no rows in range', locale: 'ko', trigger: '지난주 얼마나 던졌어?', expected: 'no record is not zero throwing', writes: 0 }, () => {
  const text = F.totalsFacts(F.totalsOf([], { from: '2026-12-07', to: '2026-12-13' }, '2025-12-16', null)).join('\n');
  return { ok: /기록이 없다/.test(text) && /안 던졌다는 뜻이 아니다/.test(text), actual: text };
});
await scenario({ id: 'FACT-024', family: 'FACT', fixture: 'explicit rest row in range', locale: 'ko', trigger: '지난주 쉰 날 있어?', expected: 'saved rest counted apart from missing days', writes: 0 }, () => {
  const t = F.totalsOf([row('r', '2026-12-09', '휴식', 0), P3], { from: '2026-12-07', to: '2026-12-13' }, '2025-12-16', null);
  return { ok: t.restDays === 1 && t.throwDays === 1 && t.sessions === 1 && t.pitches === 28, actual: t };
});
await scenario({ id: 'FACT-025', family: 'FACT', fixture: 'two sessions on one day', locale: 'ko', trigger: '이번 주 몇 번 던졌어?', expected: 'days and sessions are separate numbers', writes: 0 }, () => {
  const t = F.totalsOf([P1, P2], { from: '2026-12-14', to: TODAY }, '2025-12-16', null);
  return { ok: t.sessions === 2 && t.throwDays === 1 && t.pitches === 42, actual: t };
});
await scenario({ id: 'FACT-026', family: 'FACT', fixture: 'bullpen filter', locale: 'ko', trigger: '이번 주 불펜만 몇 구?', expected: 'filter applied before adding', writes: 0 }, () => {
  const t = F.totalsOf([P1, P2], { from: '2026-12-14', to: TODAY }, '2025-12-16', '불펜');
  return { ok: t.pitches === 30 && t.sessions === 1, actual: t };
});
await scenario({ id: 'FACT-027', family: 'FACT', fixture: 'this week so far vs the week before', locale: 'ko', trigger: '지난주랑 비교해줘', expected: 'prior window has the same length', writes: 0 }, () => {
  const p = F.priorWindow({ from: '2026-12-14', to: '2026-12-16' });
  return { ok: p.from === '2026-12-11' && p.to === '2026-12-13', actual: p };
});
await scenario({ id: 'FACT-028', family: 'FACT', fixture: 'prior window partly before the read limit', locale: 'ko', trigger: '작년이랑 비교해줘', expected: 'incomplete baseline is not compared', writes: 0 }, () => {
  const now = F.totalsOf([P1], { from: '2026-01-01', to: TODAY }, '2025-12-16', null);
  const before = F.totalsOf([], { from: '2025-01-15', to: '2025-12-31' }, '2025-12-16', null);
  return { ok: F.compareTotals(now, before).comparable === false, actual: F.compareTotals(now, before) };
});
/* 결과 한 줄 — 언어 · 말투 */
const SAVED: [string, 'ko' | 'en' | 'ja', 'polite' | 'casual', 'edit' | 'undo', number, string][] = [
  ['LOC-006', 'ko', 'casual', 'edit', 32, '32구로 고쳤어. 12월 8일보다 4구 많아.'],
  ['LOC-007', 'ko', 'polite', 'edit', 32, '32구로 고쳤어요. 12월 8일보다 4구 많아요.'],
  ['LOC-008', 'ko', 'polite', 'undo', 30, '30구로 되돌렸어요. 12월 8일보다 2구 많아요.'],
  ['LOC-009', 'ko', 'casual', 'edit', 28, '28구로 고쳤어. 12월 8일과 같아.'],
  ['LOC-010', 'ko', 'casual', 'edit', 20, '20구로 고쳤어. 12월 8일보다 8구 적어.'],
  ['LOC-011', 'en', 'polite', 'edit', 32, 'Changed to 32 pitches. That’s 4 more than Dec 8.'],
  ['LOC-012', 'en', 'casual', 'undo', 30, 'Restored to 30 pitches. That’s 2 more than Dec 8.'],
  ['LOC-013', 'ja', 'polite', 'edit', 32, '32球に直しました。12月8日より4球多いです。'],
  ['LOC-014', 'ja', 'casual', 'undo', 30, '30球に戻したよ。12月8日より2球多いよ。'],
];
for (const [id, locale, speech, how, count, want] of SAVED)
  await scenario({ id, family: 'LOC', fixture: `P1 saved as ${count}, earlier P3 28, ${speech}`, locale, trigger: `${how} confirmed`, expected: want, writes: 1 }, () => {
    const got = R.savedSentence(how, { ...P1, count }, { count: true, type: false, effort: false }, P3, locale, speech);
    return { ok: got === want, actual: got };
  });
await scenario({ id: 'LOC-015', family: 'LOC', fixture: 'type changed, count unchanged', locale: 'ko', trigger: '라이브로 고쳐줘 confirmed', expected: 'says the type, no pitch comparison', writes: 1 }, () => {
  const got = R.savedSentence('edit', { ...P1, type: '라이브' }, { count: false, type: true, effort: false }, P3, 'ko', 'polite');
  return { ok: got === '라이브로 고쳤어요.', actual: got };
});
finish('pure rules, synthetic rows');
