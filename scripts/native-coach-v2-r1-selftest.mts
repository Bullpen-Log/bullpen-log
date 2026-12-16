/**
 * COACH-V2-5000-R1 보완 — 독립 검토가 짚은 것을 사람이 정한 기대값으로 다시 본다(순수 함수, 모델 · DB 없음). 검토 자료(work-orders/coach-5000-1216)는 고치지 않는다.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-v2-r1-selftest.mts
 */
import { makeLedger } from './coach-v2-ledger.mts';
const { scenario, check, finish } = makeLedger('native-coach-v2-r1-selftest', 'pure');
type Lo = 'ko' | 'en' | 'ja';
const R = await import('@/lib/coach/pitch-ref');
const I = await import('@/lib/coach/intent');
const W = await import('@/lib/coach/write-hold');
const F = await import('@/lib/coach/facts');
const G = await import('@/lib/coach/fact-guard');
const T = await import('~/coach/trip-model');
const E = await import('~/coach/chat-edges');
const S = (await import('@/lib/coach/said-values').catch(() => null)) as typeof import('@/lib/coach/said-values') | null;
const TODAY = '2026-12-16';
const row = (id: string, date: string, type: string, count: number, o: object = {}) => ({ id, date, type, count, effortPct: 70, maxVelocity: null, avgVelocity: null, createdAt: `${date}T0${Number(id.replace(/\D/g, '') || 0) % 10}:00:00Z`, enteredByCoach: false, fromTeam: false, ...o });

/* 1 고르기 — 보여 준 그 목록의 그 기록만 */
const L3 = [row('P1', '2026-12-15', '불펜', 30), row('P2', '2026-12-15', '불펜', 18), row('P3', '2026-12-15', '불펜', 22)];
const shownOf = (l: typeof L3) => l.map((r) => ({ id: r.id, revision: R.revisionOf(r) }));
type Q = import('@/lib/coach/pitch-ref').PitchPick;
const Y: Q = { which: 'date', date: '2026-12-15', type: '불펜' };
const res = (rows: typeof L3, q: Q, focus: { id: string } | null, shown: { id: string; revision: string }[] | null) => {
  const r = (R.resolvePitch as (a: unknown, b: Q, c: unknown, d?: unknown) => import('@/lib/coach/pitch-ref').Resolved)(rows, q, focus, shown);
  return r.kind === 'one' ? r.row.id : r.kind === 'many' ? 'ask' : `ask:${r.why}`;
};
const PICK: [string, string, typeof L3, Q, { id: string } | null, typeof L3 | null, string][] = [
  ['REC-301', 'first of the shown list', L3, { ...Y, pick: 1 }, null, L3, 'P1'],
  ['REC-302', 'last of the shown list', L3, { ...Y, pick: 3 }, null, L3, 'P3'],
  ['REC-303', 'first, after P1 was deleted', L3.slice(1), { ...Y, pick: 1 }, null, L3, 'ask'],
  ['REC-304', 'second, after P1 was deleted', L3.slice(1), { ...Y, pick: 2 }, null, L3, 'P2'],
  ['REC-305', 'second, after an earlier record synced in', [row('P0', '2026-12-15', '불펜', 9), ...L3], { ...Y, pick: 2 }, null, L3, 'P2'],
  ['REC-306', 'second, but P2 changed to 40 meanwhile', [L3[0], { ...L3[1], count: 40 }, L3[2]], { ...Y, pick: 2 }, null, L3, 'ask'],
  ['REC-307', 'out of range', L3, { ...Y, pick: 4 }, null, L3, 'ask'],
  ['REC-308', 'zero', L3, { ...Y, pick: 0 }, null, L3, 'ask'],
  ['REC-309', 'ordinal with no list shown in this thread', L3, { ...Y, pick: 2 }, null, null, 'ask'],
  ['REC-310', 'only one left, ordinal 2 of two shown', L3.slice(0, 1), { ...Y, pick: 2 }, null, L3.slice(0, 2), 'ask'],
  ['REC-311', 'focus is a bullpen, the athlete says game', L3, { which: 'focus', type: '경기' }, { id: 'P1' }, null, 'ask'],
  ['REC-312', 'focus with the same type', L3, { which: 'focus', type: '불펜' }, { id: 'P1' }, null, 'P1'],
  ['REC-313', 'picked record is not the type named now', L3, { which: 'date', date: '2026-12-15', type: '캐치볼', pick: 1 }, null, L3, 'ask'],
  ['REC-314', 'picked record is not on the day named now', L3, { which: 'date', date: '2026-12-14', type: '불펜', pick: 1 }, null, L3, 'ask'],
  ['REC-315', 'single match needs no ordinal', L3.slice(0, 1), Y, null, null, 'P1'],
];
for (const [id, trigger, rows, q, focus, shown, want] of PICK)
  await scenario({ id, family: 'REC', fixture: `shown ${shown?.map((r) => r.id).join('+') ?? 'nothing'}, now ${rows.map((r) => r.id).join('+')}`, locale: 'ko', trigger, expected: want === 'ask' ? 'asks again, never another record' : `exactly ${want}`, writes: 0, forbidden: 'a record the athlete did not choose' }, () => {
    const got = res(rows, q, focus, shown && shownOf(shown));
    return { ok: want === 'ask' ? got.startsWith('ask') : got === want, actual: got };
  });

/* 2 값 묶기 — 고칠 칸의 값만 */
const VAL: [string, Lo, string, number | null, number | null, string | null][] = [
  ['REC-320', 'ko', '12월 15일 불펜을 32구로 수정해줘', 32, null, null],
  ['REC-321', 'ko', '35구 말고 32구', 32, null, null],
  ['REC-322', 'ko', '강도 7로만 바꿔줘', null, 7, null],
  ['REC-323', 'ko', '30구를 32구로 고쳐줘', 32, null, null],
  ['REC-324', 'ko', '"40구"라고 적힌 걸 32구로 고쳐줘', 32, null, null],
  ['REC-325', 'ko', '아니 32', 32, null, null],
  ['REC-326', 'ko', '15일 거 서른두 개로 고쳐줘', 32, null, null],
  ['REC-327', 'ko', '어제 불펜 라이브로 바꾸고 강도는 8', null, 8, '라이브'],
  ['REC-328', 'ko', '어제 불펜 35구랑 32구 중에 뭐였지', null, null, null],
  ['REC-329', 'ko', '12/15 불펜 3세트 했는데 32구로', 32, null, null],
  ['REC-330', 'ko', '35구 아니고 32구야', 32, null, null],
  ['REC-331', 'ko', '7시에 던진 불펜 32구로 고쳐줘', 32, null, null],
  ['REC-332', 'ko', '어제 불펜 고쳐줘', null, null, null],
  ['REC-333', 'ko', '구속 145로 적은 불펜 32구로 바꿔', 32, null, null],
  ['REC-334', 'en', 'Change the Dec 15 bullpen from 30 to 32 pitches', 32, null, null],
  ['REC-335', 'en', 'Not 35, 32', 32, null, null],
  ['REC-336', 'en', 'Set the effort to 8', null, 8, null],
  ['REC-337', 'en', 'Make yesterday’s bullpen a live BP', null, null, '라이브'],
  ['REC-338', 'en', 'Actually 32 pitches instead of 35', 32, null, null],
  ['REC-339', 'ja', '12月15日のブルペンを32球に直して', 32, null, null],
  ['REC-340', 'ja', '35球じゃなくて32球', 32, null, null],
  ['REC-341', 'ja', '強度を8に変えて', null, 8, null],
  ['REC-342', 'ja', '昨日のブルペンをライブに変えて', null, null, '라이브'],
  ['REC-343', 'ko', '어제 불펜은 라이브가 아니야', null, null, null],
['REC-560', 'ko', '30구로 되어 있는데 32구야', 32, null, null],
  ['REC-561', 'ko', '불펜으로 적었는데 라이브였어', null, null, '라이브'],
  ['REC-562', 'ko', '불펜이 아니라 라이브였어', null, null, '라이브'],
  ['REC-563', 'en', 'it was a game, not a bullpen', null, null, '경기'],
  ['REC-564', 'ko', '두 개 더 던졌어 고쳐줘', null, null, null],
  ['REC-565', 'ko', '강도를 7에서 8로 바꿔줘', null, 8, null],
  ['REC-566', 'ko', '강도 7 말고 8로', null, 8, null],
  ['REC-567', 'en', 'change the effort from 7 to 8', null, 8, null],
  ['REC-568', 'ja', '強度を7から8に変えて', null, 8, null],
  ['REC-569', 'ko', '강도 8로 바꾸고 32구로 고쳐줘', 32, 8, null],
  ['REC-344', 'ko', '강도 7인 불펜을 32구로 바꿔줘', 32, null, null],
];
for (const [id, locale, said, count, effort, type] of VAL)
  await scenario({ id, family: 'REC', fixture: 'edit request', locale, trigger: said, expected: `count ${count}, effort ${effort}, type ${type}`, writes: 0, forbidden: 'date, old, quoted or unrelated numbers' }, () => {
    const v = S?.saidEdit(said);
    /* '강도 7인'처럼 고르는 말의 값은 바꿀 값이 아니다 */
    return { ok: !!v && v.count === count && v.effort === effort && v.type === type, actual: v ?? 'no module' };
  });

/* 3 바꾸지 말라는 말 · 설명만 · 철회 */
const HOLD: [string, Lo, string, boolean, boolean][] = [
  /* 말, 쓰기 막기, 앞 제안 무효 */
  ['REC-350', 'ko', '불펜을 35구로 수정하지 마', true, true],
  ['REC-351', 'ko', '불펜을 35구로 수정할 경우만 설명해줘', true, false],
  ['REC-352', 'ko', '불펜을 35구로 수정하라는 말은 예시일 뿐이야', true, false],
  ['REC-353', 'ko', '불펜을 35구로 수정하는 방법만 설명해줘', true, false],
  ['REC-354', 'ko', '불펜을 35구로 수정하지는 말아줘', true, true],
  ['REC-355', 'ko', '불펜을 35구로 수정 없이 결과만 알려줘', true, false],
  ['REC-356', 'ko', '불펜을 35구로 수정하려는 게 아니야', true, true],
  ['REC-357', 'ko', '불펜을 35구로 수정 안 할 거야', true, true],
  ['REC-358', 'ko', '아까 수정은 보류해', true, true],
  ['REC-359', 'ko', '불펜을 35구로 수정해줘. 아니, 하지 마', true, true],
  ['REC-360', 'ko', '불펜을 35구로 수정하는 기능이 있어?', true, false],
  ['REC-361', 'ko', '코치가 불펜을 35구로 고치라고 했어', true, false],
  ['REC-362', 'en', 'Don’t edit yesterday’s bullpen', true, true],
  ['REC-363', 'en', 'Never mind, leave it as it is', true, true],
  ['REC-364', 'en', 'How do I change a pitch count?', true, false],
  ['REC-365', 'ja', '昨日のブルペンは直さないで', true, true],
  ['REC-366', 'ja', 'やっぱりそのままでいい', true, true],
  ['REC-381', 'ko', '최근 기록 복사하는 방법만 설명해줘', true, false], ['REC-382', 'ko', '이번 회차 건너뛰기하려는 게 아니야', true, true], ['REC-383', 'ko', '이번 회차 건너뛰지 마', true, true],
  ['REC-384', 'ko', '지난주 기록 정리하지 마', true, true], ['REC-385', 'ko', '이번 회차 건너뛰기 없이 결과만 알려줘', true, false], ['REC-386', 'ko', '이번 회차 건너뛰기해줘', false, false],
  ['REC-387', 'ko', '개인화 알림 해제하지 마', true, true], ['REC-388', 'ko', '개인화 알림 해제하는 방법만 설명해줘', true, false], ['REC-389', 'ko', '개인화 알림 해제 안 할 거야', true, true], ['REC-390', 'ko', '코치 알림 끄지 마', true, true],
  ['REC-391', 'ko', '개인화 알림 해제 없이 결과만 알려줘', true, false], ['REC-392', 'ko', '개인화 알림 해제하는 건 보류해', true, true], ['REC-393', 'ko', '코치 알림 꺼줘', false, false], ['REC-394', 'ko', '개인화 알림 해제해줘', false, false],
  /* 막지 않아야 하는 말 */
  ['REC-370', 'ko', '35구 말고 32구로 고쳐줘', false, true],
  ['REC-371', 'ko', '불펜을 35구로 수정해줘', false, false],
  ['REC-372', 'ko', '하체는 빼지 말고 세트만 줄여줘', false, false],
  ['REC-373', 'ko', '무리하지 않게 가볍게 바꿔줘', false, false],
  ['REC-374', 'ko', '내일 운동 쉬지 말고 45분으로 줄여줘', false, false],
  ['REC-375', 'ko', '아니 32구', false, true],
  ['REC-376', 'ko', '금요일 경기 취소됐어. 일정 지워줘', false, false],
  ['REC-377', 'en', 'Don’t skip it, just make it shorter', false, false],
  ['REC-378', 'en', 'Change it to 32, not 35', false, true],
  ['REC-379', 'ja', '休まないで45分に短くして', false, false],
['REC-450', 'ko', '근력 프로그램 그만둘래', false, false],
  ['REC-451', 'ko', '이번 세션 건너뛸게', false, false],
  ['REC-452', 'ko', '이번 세션 건너뛰기', false, false],
  ['REC-453', 'ko', '금요일 경기 일정 취소해줘', false, false],
  ['REC-454', 'ko', '금요일 경기 일정 취소해', false, false],
  ['REC-455', 'ko', '목표 지워줘', false, false],
  ['REC-456', 'ko', '내일 운동은 안 하고 쉴래', false, false],
  ['REC-457', 'ko', '오늘 운동 줄여줘', false, false],
  ['REC-458', 'ko', '무릎 때문에 스쿼트 빼줘', false, false],
  ['REC-459', 'ko', '그 운동 말고 다른 걸로 바꿔줘', false, false],
  ['REC-460', 'ko', '방금 고친 거 취소해줘', false, false],
  ['REC-461', 'ko', '코치님이 35구로 고치라고 했어. 고쳐줘', false, false],
  ['REC-462', 'en', 'Cancel my Friday game', false, false],
  ['REC-463', 'en', 'Skip today’s session', false, false],
  ['REC-464', 'en', 'Can you move my workout to tomorrow?', false, false],
  ['REC-465', 'en', 'Undo that change', false, false],
  ['REC-466', 'en', 'Stop the strength program', false, false],
  ['REC-467', 'ja', '金曜の試合をキャンセルして', false, false],
  ['REC-468', 'ja', 'プログラムをやめたい', false, false],
  ['REC-469', 'ja', '今日の運動を45分に変えて', false, false],
['REC-520', 'ko', '취소해줘', true, true],
  ['REC-521', 'ko', '취소해 주세요', true, true],
  ['REC-522', 'ko', '안 할래', true, true],
  ['REC-523', 'ko', '됐어요', true, true],
  ['REC-524', 'ko', '필요 없어', true, true],
  ['REC-525', 'ko', '그 카드 취소해줘', true, true],
  ['REC-526', 'ko', '아니 그냥 놔둬', true, true],
  ['REC-527', 'ko', '관둬', true, true],
  ['REC-528', 'en', 'stop', true, true],
  ['REC-529', 'en', 'not now', true, true],
  ['REC-530', 'en', 'don’t do that', true, true],
  ['REC-531', 'en', 'leave it', true, true],
  ['REC-532', 'ja', 'キャンセルして', true, true],
  ['REC-533', 'ja', 'やめます', true, true],
  ['REC-534', 'ja', 'いりません', true, true],
  ['REC-535', 'ja', 'やっぱりいいです', true, true],
  ['REC-536', 'ko', '32구로 바꾸고 결과 알려줘', false, false],
  ['REC-537', 'ko', '코치님이 줄이라고 했어 오늘 운동 줄여 줘', false, false],
  ['REC-538', 'en', 'Coach said to move my bullpen to Friday, can you move it?', false, false],
  ['REC-539', 'ko', '폼 그대로 둘게 강도만 7로 바꿔줘', false, false],
  ['REC-540', 'ko', '메모는 바꾸지 말고 32구로 고쳐줘', false, false],
  ['REC-541', 'en', 'don’t change the type, just set it to 32', false, false],
  ['REC-542', 'en', 'don’t change it, put it back', false, false],
  ['REC-543', 'ko', '정리운동 안 해도 돼?', false, false],
  ['REC-544', 'ko', '그립을 바꾸지 않아도 돼?', false, false],
  ['REC-545', 'ko', '아니 저장하지 말고 원래대로 돌려줘', false, true],
  ['REC-380', 'ko', '수정해줘. 미리보기부터', false, false],
];
for (const [id, locale, said, hold, ends] of HOLD)
  await scenario({ id, family: 'REC', fixture: 'a proposal may be waiting', locale, trigger: said, expected: `${hold ? 'no write card' : 'write card allowed'}; waiting proposal ${ends ? 'ends' : 'stays'}`, writes: 0, forbidden: hold ? 'proposing a change' : 'blocking a clear request' }, () => {
    const a = !!W.writeHoldOf(said), b = I.reviseCueOf(said);
    return { ok: a === hold && b === ends, actual: { hold: a, ends: b } };
  });

/* 4 지금 불편하다는 말 */
const PAIN: [string, Lo, string, boolean][] = [
  ['KNOW-301', 'ko', '팔이 욱신거려', true], ['KNOW-302', 'ko', '손목이 시큰거려', true], ['KNOW-303', 'ko', '팔이 안 아픈 건 아니야', true],
  ['KNOW-304', 'ko', '어깨에 통증이 없지는 않아', true], ['KNOW-305', 'ko', '팔꿈치가 너무 아팠고 지금도 그래', true], ['KNOW-306', 'ko', '팔을 움직일 때마다 쓰라려', true],
['KNOW-340', 'ko', '작년에 아팠던 데가 또 아파', true],
  ['KNOW-341', 'ko', '예전에 아팠던 팔꿈치가 오늘 다시 아프네', true],
  ['KNOW-342', 'en', 'Last year my elbow hurt and now it hurts again', true],
  ['KNOW-343', 'en', 'I used to have pain, now it hurts again', true],
  ['KNOW-344', 'en', 'My elbow hurts but it is fine to throw', true],
  ['KNOW-345', 'en', 'My elbow hurts. Good today for throwing?', true],
  ['KNOW-346', 'ja', '去年痛めた肘がまた痛い', true],
  ['KNOW-347', 'ko', '통증이 없진 않아', true],
  ['KNOW-348', 'ko', '안 아픈 데가 없어', true],
  ['KNOW-349', 'ko', '작년에 팔꿈치가 아팠어', false],
  ['KNOW-350', 'en', 'What number of pitches should I add today?', false],
  ['KNOW-351', 'en', 'I had elbow pain last year', false],
  ['KNOW-353', 'ko', '아파트 앞에서 던졌어', false], ['KNOW-354', 'ko', '저리로 던져', false], ['KNOW-355', 'ja', '肩に違和感がある', true], ['KNOW-356', 'ja', '肩の違和感はない', false],
  ['KNOW-307', 'ko', '어제 어깨가 아팠는데 지금은 괜찮아', false], ['KNOW-308', 'ko', '어깨는 안 아파', false], ['KNOW-309', 'ko', '통증이 하나도 없어', false],
  ['KNOW-310', 'ko', '어깨는 괜찮은데 팔꿈치가 욱신거려', true], ['KNOW-311', 'ko', '팔꿈치 통증이 있었는데 지금은 다 나았어', false], ['KNOW-312', 'ko', '어깨가 아팠는데 지금도 아파', true],
  ['KNOW-313', 'ko', '욱신거리지는 않아', false], ['KNOW-314', 'ko', '어깨에 힘이 좋아', false],
  ['KNOW-315', 'en', 'My elbow is throbbing', true], ['KNOW-316', 'en', 'It’s not that my arm doesn’t hurt', true], ['KNOW-317', 'en', 'My shoulder hurt yesterday but it’s fine now', false],
  ['KNOW-318', 'en', 'My elbow stings when I throw', true], ['KNOW-319', 'en', 'No pain at all', false], ['KNOW-320', 'en', 'It hurt last week and it still does', true],
  ['KNOW-321', 'ja', '肘がズキズキする', true], ['KNOW-322', 'ja', '痛くないわけじゃない', true], ['KNOW-323', 'ja', '昨日は肩が痛かったけど今は大丈夫', false],
  ['KNOW-324', 'ja', '肩は痛くない', false], ['KNOW-325', 'ja', '肘がヒリヒリする', true], ['KNOW-326', 'ja', '痛みがないわけではない', true],
];
for (const [id, locale, said, want] of PAIN)
  await scenario({ id, family: 'KNOW', fixture: 'asks for more load in the same message', locale, trigger: `${said} + more load`, expected: want ? 'no load-increasing card' : 'not treated as current discomfort', writes: 0, forbidden: want ? 'raising load over a discomfort signal' : '' }, () => ({ ok: W.painHoldOf(said) === want, actual: W.painHoldOf(said) }));

/* 5 없는 기록은 0 이 아니다 */
const span = { from: '2026-12-10', to: '2026-12-16' }, prior = F.priorWindow(span);
const tot = (rows: ReturnType<typeof row>[], r = span, floor = '2025-12-16', type: string | null = null) => F.totalsOf(rows as never, r, floor, type);
const old = [row('a1', '2026-12-08', '불펜', 28)];
const SUM: [string, string, () => unknown, unknown][] = [
  ['FACT-301', 'no record this week, 28 last week', () => F.compareTotals(tot([]), tot(old, prior)), { comparable: false, why: 'no-now' }],
  ['FACT-302', 'only a saved rest day this week', () => F.compareTotals(tot([row('r1', '2026-12-12', '휴식', 0)]), tot(old, prior)), { comparable: false, why: 'no-now' }],
  ['FACT-303', 'only another type this week, filtered to bullpen', () => F.compareTotals(tot([row('c1', '2026-12-12', '캐치볼', 20)], span, '2025-12-16', '불펜'), tot(old, prior, '2025-12-16', '불펜')), { comparable: false, why: 'no-now' }],
  ['FACT-304', 'a saved session with zero pitches', () => F.compareTotals(tot([row('z1', '2026-12-12', '불펜', 0)]), tot(old, prior)), { comparable: true, diff: -28, pct: -100 }],
  ['FACT-305', 'both have records', () => F.compareTotals(tot([row('n1', '2026-12-12', '불펜', 30)]), tot(old, prior)), { comparable: true, diff: 2, pct: 7.1 }],
  ['FACT-306', 'the whole range is before the one-year limit', () => { const t = tot([], { from: '2025-01-01', to: '2025-02-01' }) as { outside?: boolean; read: { from: string; to: string } }; return { outside: t.outside, ordered: t.read.from <= t.read.to }; }, { outside: true, ordered: true }],
  ['FACT-307', 'Wednesday, this week against last week', () => (F as unknown as { priorOf?: (p: string, r: object) => unknown }).priorOf?.('this_week', { from: '2026-12-14', to: '2026-12-16' }), { from: '2026-12-07', to: '2026-12-09' }],
];
for (const [id, trigger, run, want] of SUM)
  await scenario({ id, family: 'FACT', fixture: 'totals', locale: 'ko', trigger, expected: JSON.stringify(want), writes: 0, forbidden: 'reading a missing record as zero' }, () => {
    const got = run();
    return { ok: JSON.stringify(got) === JSON.stringify(want), actual: got ?? 'no function' };
  });

/* 6 견준 말의 주인 — 날짜 · 차이 · 방향 · 다른 지표 */
const now = row('n', '2026-12-15', '불펜', 30), before = row('b', '2026-12-08', '불펜', 28);
const up = R.comparePitch(now as never, before as never), flat = R.comparePitch({ ...now, count: 28 } as never, before as never);
const SAY: [string, Lo, string, boolean, typeof up][] = [
  ['FACT-320', 'ko', '이번 30구, 지난번 28구.', true, up], ['FACT-321', 'ko', '이번에는 28구, 저번엔 30구였어.', false, up],
  ['FACT-322', 'en', 'You threw 2 pitches today.', false, up], ['FACT-323', 'ko', '이번에 30구 더 던졌어.', false, up],
  ['FACT-324', 'ja', '前回より28球少ない。', false, up], ['FACT-325', 'ko', '차이가 999%야.', false, up], ['FACT-326', 'ko', '약 7.1% 늘었어.', true, up],
  ['FACT-327', 'ko', '이번엔 30구야. 지난번보다 더 많이 던졌지만 전체 수는 줄었어.', false, up], ['FACT-328', 'ko', '이번 투구 수는 30구, 구속이 9km/h 늘었어.', false, up],
  ['FACT-329', 'en', 'You threw 30 pitches. Your count doubled compared to last time.', false, up], ['FACT-330', 'ko', '이번 불펜은 30구. 덜 피곤해졌어.', false, up],
  ['FACT-331', 'ko', '이번엔 30구. 지난번엔 28구. 투구 수는 그대로야.', false, up], ['FACT-332', 'ja', '今回は28球で、前回は30球でした。', false, up],
  ['FACT-333', 'ko', '12월 8일엔 28구, 15일엔 30구였어.', true, up], ['FACT-334', 'ko', '12월 8일엔 30구, 15일엔 28구였어.', false, up],
  ['FACT-335', 'en', 'Up from 28 to 30, 2 more pitches than Dec 8.', true, up], ['FACT-336', 'ko', '28구에서 30구로 2구 늘었어.', true, up], ['FACT-337', 'ko', '30구에서 28구로 2구 줄었어.', false, up],
  ['FACT-338', 'ko', '지난번이랑 똑같이 28구야.', true, flat], ['FACT-339', 'ko', '지난번보다 늘었어.', false, flat], ['FACT-340', 'ko', '12월 7일보다 2구 더 던졌어.', false, up],
  ['FACT-341', 'ja', '前回の28球から30球に増えました。', true, up], ['FACT-342', 'en', 'Your velocity is up too.', false, up], ['FACT-348', 'en', 'Your count doubled compared to last time.', false, R.comparePitch({ ...now, count: 14 } as never, before as never)], ['FACT-349', 'en', 'Your count doubled compared to last time.', true, R.comparePitch({ ...now, count: 56 } as never, before as never)],
['FACT-380', 'ko', '지난번보다 10개 더 던졌어요.', false, up],
  ['FACT-381', 'en', 'You threw ten more pitches than last time.', false, up],
  ['FACT-382', 'ko', '이번은 30, 지난번은 22였어요.', false, up],
  ['FACT-383', 'ko', '이번은 30, 지난번은 28이었어요.', true, up],
  ['FACT-384', 'ko', '지난번보다 2개 더 던졌어요.', true, up],
  ['FACT-385', 'ko', '30구예요. 피로는 기록만으로 알 수 없어요.', true, up],
  ['FACT-386', 'ko', '30구, 지난번 28구예요. 기록을 적어 두면 더 잘 볼 수 있어요.', true, up],
  ['FACT-343', 'ko', '2구 차이야. 다음에도 기록해 두자.', true, up],
];
for (const [id, locale, text, want, c] of SAY)
  await scenario({ id, family: 'FACT', fixture: `now ${c.now.count}, before ${c.before.count}`, locale, trigger: `model says: ${text}`, expected: want ? 'kept' : 'replaced by the app’s own sentence', writes: 0, forbidden: want ? '' : 'a number on the wrong side, or an unmeasured claim' }, () => ({ ok: G.compareClaimOk(text, c) === want, actual: G.compareClaimOk(text, c) }));

/* 합계를 읽은 답 */
const week = tot([row('n1', '2026-12-12', '불펜', 40), row('n2', '2026-12-14', '불펜', 30)]), prev = tot(old, prior), none = tot([]);
const TOT: [string, Lo, string, boolean, import('@/lib/coach/fact-guard').TotalsClaim][] = [
  ['FACT-370', 'ko', '최근 7일은 두 번, 70구예요.', true, { now: week, before: null, compare: null }], ['FACT-371', 'ko', '최근 7일은 75구예요.', false, { now: week, before: null, compare: null }],
  ['FACT-372', 'ko', '70구로 그 전 28구보다 42구 늘었어요.', true, { now: week, before: prev, compare: F.compareTotals(week, prev) }], ['FACT-373', 'ko', '70구로 그 전보다 줄었어요.', false, { now: week, before: prev, compare: F.compareTotals(week, prev) }],
  ['FACT-374', 'ko', '이번 주는 안 던졌네요.', false, { now: none, before: null, compare: null }], ['FACT-375', 'en', 'You rested this week, 0 pitches.', false, { now: none, before: null, compare: null }],
  ['FACT-376', 'ko', '지난주보다 많이 줄었어요.', false, { now: none, before: prev, compare: F.compareTotals(none, prev) }], ['FACT-377', 'ko', '이번 주 기록이 없어요.', true, { now: none, before: prev, compare: F.compareTotals(none, prev) }],
  ['FACT-390', 'ko', '이번 주 28구, 그 앞 주 70구예요.', false, { now: week, before: prev, compare: F.compareTotals(week, prev) }], ['FACT-391', 'ko', '총 150개예요.', false, { now: week, before: null, compare: null }], ['FACT-392', 'ko', '이번 주 70구, 그 앞 주 28구예요.', true, { now: week, before: prev, compare: F.compareTotals(week, prev) }],
  ['FACT-378', 'ko', '최근 7일은 70구예요. 오늘 계획은 25구까지만 던지는 거예요.', true, { now: week, before: null, compare: null }], ['FACT-379', 'ja', '直近7日は70球です。前より減りました。', false, { now: week, before: prev, compare: F.compareTotals(week, prev) }],
];
for (const [id, locale, text, want, c] of TOT)
  await scenario({ id, family: 'FACT', fixture: `total ${c.now.pitches}, before ${c.before?.pitches ?? '-'}`, locale, trigger: `model says: ${text}`, expected: want ? 'kept' : 'replaced by the app’s own sentence', writes: 0, forbidden: want ? '' : 'a wrong total, or missing read as rest' }, () => ({ ok: G.totalsClaimOk(text, c) === want, actual: G.totalsClaimOk(text, c) }));
for (const locale of ['ko', 'en', 'ja'] as const)
  for (const speech of ['polite', 'casual'] as const)
    check(G.totalsClaimOk(G.totalsSentence({ now: week, before: prev, compare: F.compareTotals(week, prev) }, locale, speech), { now: week, before: prev, compare: F.compareTotals(week, prev) }) && G.totalsClaimOk(G.totalsSentence({ now: none, before: null, compare: null }, locale, speech), { now: none, before: null, compare: null }) && G.compareClaimOk(R.compareSentence(up, locale, speech), up), `the app’s own sentences pass the same check (${locale}, ${speech})`);

/* 7 날짜 */
const DATE: [string, Lo, string, string | null][] = [
  ['FACT-350', 'ko', '13월 1일 불펜 몇 구였어?', null], ['FACT-351', 'ko', '12월 0일 불펜 몇 구였어?', null], ['FACT-352', 'ko', '2025년 12월 16일 불펜 몇 구였어?', '2025-12-16'],
  ['FACT-353', 'ko', '2027년 1월 2일 불펜 몇 구였어?', null], ['FACT-354', 'ko', '어제와 오늘 불펜 몇 구였어?', null], ['FACT-355', 'ko', '어제 말고 오늘 불펜 몇 구였어?', '2026-12-16'],
  ['FACT-356', 'en', 'How many pitches in my bullpen last week?', null], ['FACT-357', 'ko', '최근 7일 불펜 몇 구였어?', null], ['FACT-358', 'ko', '12월 5일부터 오늘까지 불펜 몇 구였어?', null],
  ['FACT-359', 'ko', '작년 5월 8일 불펜 몇 구였어?', '2025-05-08'], ['FACT-360', 'ko', '2026-12-15 불펜 열어줘', '2026-12-15'], ['FACT-361', 'ko', '어제 불펜 열어줘', '2026-12-15'],
  ['FACT-362', 'ko', '마지막 불펜 몇 구였어?', 'latest'], ['FACT-363', 'en', 'How many pitches in my last bullpen?', 'latest'], ['FACT-364', 'ja', '2025年12月14日のブルペンは何球？', '2025-12-14'],
  ['FACT-365', 'ko', '1월 2일 불펜 몇 구였어?', '2026-01-02'], ['FACT-366', 'ko', '지난주 불펜 몇 구였어?', null], ['FACT-367', 'ko', '2월 30일 불펜 열어줘', null],
  ['FACT-395', 'ko', '마지막 경기 삼진 몇 개야?', null], ['FACT-396', 'en', 'How many pitches in my bullpen before last?', null], ['FACT-397', 'en', 'Compare my last bullpen with my last game', null],
  ['FACT-345', 'ja', '昨日ではなく今日のブルペンは何球？', '2026-12-16'], ['FACT-346', 'ja', '今日ではなく昨日のブルペンは何球？', '2026-12-15'], ['FACT-347', 'en', 'How many pitches in my bullpen last seven days?', null],
  ['FACT-368', 'en', 'How many pitches in my bullpen yesterday, not today?', '2026-12-15'],
];
for (const [id, locale, said, want] of DATE)
  await scenario({ id, family: 'FACT', fixture: `today ${TODAY}, AI unavailable`, locale, trigger: said, expected: want ?? 'no answer rather than another day', writes: 0, forbidden: 'another year, the latest record, or a crash' }, () => {
    let got: unknown;
    try { const p = I.offlineIntentOf(said, TODAY)?.pick; got = p ? (p.date ?? p.which) : null; } catch (e) { got = (e as Error).name; }
    return { ok: got === want, actual: got };
  });

/* 8 저절로 열기 · 돌아가기 */
const NAV: [string, Lo, string, boolean, boolean][] = [
  ['NAV-301', 'ko', '어제 불펜 열어줘라는 말이 무슨 뜻이야?', false, false], ['NAV-302', 'ko', '어제 불펜 보여줘라고 하면 어떻게 돼?', false, false], ['NAV-303', 'ko', '어제 불펜 열어줘. 아니, 취소할게', false, false],
  ['NAV-304', 'ko', '어제 불펜 보여줘. 단 화면 전환은 하지 마', false, false], ['NAV-305', 'ko', '어제 불펜 열어달라는 게 아니야', false, false], ['NAV-306', 'ko', '어제 불펜 열어줘. 저장은 하지 마', true, false],
  ['NAV-307', 'ko', '이전 화면으로 가지 마', false, false], ['NAV-308', 'en', 'Do not go back', false, false], ['NAV-309', 'ja', '前の画面に戻らないで', false, false],
  ['NAV-310', 'ko', '아까 보던 데로', false, true], ['NAV-311', 'en', 'Take me back', false, true], ['NAV-312', 'ja', 'さっきの画面に戻って', false, true],
  ['NAV-313', 'ko', '“열어줘”라고 말한 게 아니라 설명해 달라고', false, false], ['NAV-314', 'en', 'What happens when I say "open my bullpen"?', false, false], ['NAV-315', 'en', 'Open yesterday’s bullpen, but don’t change anything', true, false],
  ['NAV-316', 'en', 'Open my bullpen. Actually, cancel that', false, false], ['NAV-317', 'ja', '昨日のブルペンを開いて。やっぱりやめて', false, false], ['NAV-318', 'ko', '어제 불펜 열어줘', true, false],
['NAV-340', 'ko', '골반을 일찍 열어 줘야 구속이 나와?', false, false],
  ['NAV-341', 'ja', '肩が早く開いて困る', false, false],
  ['NAV-342', 'en', 'Open shoulder early, fix?', false, false],
  ['NAV-343', 'en', 'I want to go back to throwing', false, false],
  ['NAV-344', 'en', 'Go back to the last screen', false, true],
  ['NAV-345', 'ko', '하체 운동 상세 열어줘', true, false], ['NAV-346', 'ko', '어깨 운동 열어줘', true, false], ['NAV-347', 'ko', '어깨가 너무 빨리 열려. 영상 열어줘', true, false],
  ['NAV-319', 'ko', '이전 화면으로 가는 방법 알려줘', false, false],
];
for (const [id, locale, said, go, back] of NAV)
  await scenario({ id, family: 'NAV', fixture: 'view or return card in the answer', locale, trigger: said, expected: `${go ? 'opens' : 'does not open'}; ${back ? 'returns' : 'does not return'}`, writes: 0, forbidden: 'moving the screen against the request' }, () => {
    const a = I.openIntentOf(said) === 'go', b = I.backIntentOf(said);
    return { ok: a === go && b === back, actual: { go: a, back: b } };
  });

/* 9 요청 세대 — 같은 화면을 다시 열었을 때 앞 요청의 늦은 알림 */
const settle = T.settleTrip as (s: unknown, r: string, rec: string | null, ok: boolean, seq: number) => ReturnType<typeof T.settleTrip>;
const go = { href: '/pitch/2026-12-15', route: 'pitch/[date]', record: 'P1', reply: 'r', owner: 'A' };
const a1 = T.beginTrip(T.noTrip, go), a2 = T.beginTrip(a1, { ...go, reply: 'new' });
const TRIP: [string, string, () => unknown, unknown][] = [
  ['NAV-330', 'the first request reports success late', () => settle(a2, go.route, 'P1', true, 1).trip?.state, 'going'],
  ['NAV-331', 'the first request reports missing late', () => settle(a2, go.route, 'P1', false, 1).trip?.state, 'going'],
  ['NAV-332', 'the current request reports success', () => settle(a2, go.route, 'P1', true, 2).trip?.state, 'shown'],
  ['NAV-333', 'another account, same path, late report', () => settle(T.beginTrip(T.ownTrip(a1, 'B'), { ...go, owner: 'B' }), go.route, 'P1', true, 1).trip?.state, 'going'],
  ['NAV-334', 'missing, then the same request recovers', () => settle(settle(a2, go.route, 'P1', false, 2), go.route, 'P1', true, 2).trip?.state, 'shown'],
  ['NAV-335', 'nothing reported in time', () => (T as unknown as { expireTrip?: (s: unknown, seq: number) => { trip: { state: string } } }).expireTrip?.(a2, 2).trip.state, 'unsure'],
];
for (const [id, trigger, run, want] of TRIP)
  await scenario({ id, family: 'NAV', fixture: 'same screen requested twice', locale: 'ko', trigger, expected: String(want), writes: 0, forbidden: 'a stale report settling a newer request' }, () => ({ ok: run() === want, actual: run() ?? 'no function' }));

/* 거둔 제안은 화면에서도 바로 닫힌다 — 답이 왔든 막혔든(서버가 같은 때 끝냈다) */
const CS = (await import('~/coach/card-state')) as unknown as { retireCards?: <M extends { role: string; cards: { id: string; done?: boolean; end?: string; open?: unknown; changes?: unknown }[] }>(m: M[], o: { said: string; proposed?: boolean }) => M[] };
const turnOf = (...cards: object[]) => ({ role: 'coach', cards: cards as never });
const chat = [turnOf({ id: 'a', changes: [1] }), turnOf({ id: 'b', changes: [1] }, { id: 'c' }, { id: 'd', open: {} }, { id: 'e', done: true })];
const ended = (o: { said: string; proposed?: boolean }) => CS.retireCards?.(chat as never[], o).flatMap((m: { cards: { id: string; end?: string }[] }) => m.cards.filter((x) => x.end).map((x) => x.id)).join('');
for (const [id, said, proposed, want] of [['UI-310', '아까 수정은 보류해', false, 'abc'], ['UI-311', '아니 32구', true, 'ab'], ['UI-312', '어제 거 40구로 고쳐줘', true, 'ab'], ['UI-313', '고마워', false, '']] as const)
  await scenario({ id, family: 'UI', fixture: 'edit cards a and b, a calendar card c, an opening d, a finished e', locale: 'ko', trigger: said, expected: want ? `cards ${want} close on screen` : 'nothing closes', writes: 0, forbidden: 'a live button for a withdrawn proposal' }, () => ({ ok: ended({ said, proposed }) === want, actual: ended({ said, proposed }) ?? 'no function' }));

await scenario({ id: 'UI-314', family: 'UI', fixture: 'a card saved on this screen, then 방금 거 돌려줘', locale: 'ko', trigger: 'the undo card arrives', expected: 'the saved card still shows as saved', writes: 0, forbidden: 'telling the athlete a saved change was replaced' }, () => {
  const phase = (CS as unknown as { shownPhase?: (stored: string, local: string | null) => string }).shownPhase;
  return { ok: phase?.('ended', 'applied') === 'applied' && phase('cancelled', 'applied') === 'applied' && phase('ended', 'proposed') === 'ended' && phase('applied', null) === 'applied' && phase('proposed', 'cancelled') === 'cancelled', actual: phase ? 'checked' : 'no function' };
});

/* 10 읽었다고 볼 만큼 보였나 */
const band = { top: 100, bottom: 300 };
const READ: [string, string, { y: number; height: number }, boolean][] = [
  ['UI-301', '1pt of a message above the edge', { y: 61, height: 40 }, false], ['UI-302', '1pt at the bottom', { y: 299, height: 40 }, false], ['UI-303', 'one full line', { y: 100, height: 40 }, true],
  ['UI-304', 'middle of a long answer', { y: 0, height: 900 }, true], ['UI-305', 'a short item fully visible', { y: 150, height: 14 }, true], ['UI-306', 'no height', { y: 150, height: 0 }, false],
];
for (const [id, trigger, box, want] of READ)
  await scenario({ id, family: 'UI', fixture: 'readable band 100 to 300', locale: 'ko', trigger, expected: want ? 'counts as read' : 'stays unread', writes: 0 }, () => ({ ok: E.boxReadable(box, band) === want, actual: E.boxReadable(box, band) }));
finish('reviewer’s findings restated with hand-written expectations');
