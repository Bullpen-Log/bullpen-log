/**
 * COACH-V2-5000-R2 14번 — 자료 글이 원문과 맞는지 대조한 결과를 지킨다(2026-12-16 원문 열람, docs/coach/knowledge-ledger.md). 기대값은 원문에서 손으로 옮겼다.
 * 공개 지침 표는 2026-12-16 공식 페이지 두 곳에서 읽은 값이다 — 앱 표에서 만들지 않는다.
 */
import { makeLedger } from './coach-v2-ledger.mts';
const { scenario, check, finish } = makeLedger('coach-v2-r2-sources-selftest', 'pure');
const { notesText, KNOW_NOTES, NOTE_SOURCES } = await import('@/lib/coach/notes');
const { NOTE_CHECKS, noteCheckOf } = await import('@/lib/coach/note-checks');
const { originText } = await import('@/lib/coach/rule-origins');
const P = await import('@/lib/report/plan');
let n = 700;
const S = (trigger: string, expected: string, ok: boolean, actual?: unknown, fixture = 'source text opened 2026-12-16') =>
  scenario({ id: `KNOW-${++n}`, family: 'KNOW', fixture, locale: 'ko', trigger, expected, writes: 0 }, async () => ({ ok, actual }));

/* 공식 표(나이마다 하루 최대 · 쉬는 날이 하루씩 느는 공 수) */
const GUIDE: [number, number, number[]][] = [[8, 50, [21, 36]], [9, 75, [21, 36, 51, 66]], [10, 75, [21, 36, 51, 66]], [11, 85, [21, 36, 51, 66]], [12, 85, [21, 36, 51, 66]], [13, 95, [21, 36, 51, 66]], [14, 95, [21, 36, 51, 66]], [15, 95, [31, 46, 61, 76]], [16, 95, [31, 46, 61, 76]], [17, 105, [31, 46, 61, 81]], [18, 105, [31, 46, 61, 81]]];
for (const [age, max, steps] of GUIDE) {
  const cap = P.dailyPitchCap(age)!;
  const looser = steps.flatMap((from, i) => (P.requiredRestDays(from, age) < i + 1 ? [from] : []));
  await S(`age ${age}: rest days at ${steps.join('/')}`, 'the app never rests a youth pitcher less than the public table', looser.length === 0, looser, 'public table');
  if (cap > max) await S(`age ${age}: daily limit`, `the app table (${cap}) is above the public ${max}; the coach must say the lower one`, originText('나이별 하루 한도').includes(`만 8세 이하 ${max}구`), originText('나이별 하루 한도'), 'public table');
  else await S(`age ${age}: daily limit`, 'the app limit matches or is stricter', cap <= max, { cap, max }, 'public table');
}
const cap = originText('하루 투구 한도가 왜 95구야?');
await S('성인 한도의 출처', 'the coach does not credit “no adult limit” to the guideline, which lists 120 for 19 to 22', /19~22세 120구/.test(cap) && /앱이 정한/.test(cap), cap);
await S('한도 표의 확인 상태', 'says the original was compared, with the date', /2026-12-16/.test(cap) && !/미검증/.test(cap), cap);
const rest = originText('며칠 쉬어야 해?');
await S('17~18세 쉬는 날', 'says the app is stricter than the public table at 76 pitches', /81구/.test(rest) && /더 엄격/.test(rest), rest);
/* 노트마다 원문과 달랐던 것 */
const says = (topic: string, want: RegExp[], not: RegExp[] = []) => {
  const t = notesText(topic);
  return { ok: want.every((r) => r.test(t)) && !not.some((r) => r.test(t)), t: t.slice(-420) };
};
for (const [topic, why, want] of [
  ['웨이티드볼', 'two six-week studies disagree on velocity; the one in 13 to 18 year olds also had 4 of 17 injured', [/원문 대조/, /13~18세/, /17명 중 4명/, /더 올랐/]],
  ['시즌 중 웨이트', 'the sources say 85 to 90%, not up to 100%', [/원문 대조/, /85~90%/]],
  ['많이 던지기', 'separate annual minimum from continuous rest and distinguish throwing from competitive pitching', [/원문 대조/, /14세 이하.{0,26}던지기.{0,15}최소 4개월/, /15~18세.{0,16}경기 투구.{0,16}최소 4개월/, /연속 2~3개월.{0,20}머리 위/]],
  ['투구 수 제한', 'a systematic review could not confirm yearly pitch totals', [/원문 대조/, /문헌고찰/]],
  ['크레아틴', 'organisations disagree about supervised young athletes', [/원문 대조/, /기관마다/, /의사/]],
  ['낮잠', 'the nap length was not found in the text that could be opened', [/원문 대조/, /낮잠/, /확인하지 못/]],
] as const) {
  const r = says(topic, [...want]);
  await S(topic, why, r.ok, r.t);
}
await S('연간 투구량의 근거', 'the evidence list includes the systematic review', !!NOTE_CHECKS.find((x) => x.note === 'R10')?.sources.includes('PM29630388'));
await S('롱토스', 'a note that matched its sources carries no extra warning', !/원문 대조/.test(notesText('롱토스')));
await S('어느 자료인지 묻기', 'the corrected text still names no organisation, paper or link', NOTE_CHECKS.every((c) => !/https?:|Driveline|Tread|드라이브라인|트레드|ASMI|MLB|Little League|et al/i.test(c.say)));
for (const c of NOTE_CHECKS) await S(`${c.note} check`, 'points at a real note and real sources', KNOW_NOTES.some((x) => x.id === c.note) && (c.sources.length > 0 || !!c.read) && c.sources.every((s) => s in NOTE_SOURCES) && !noteCheckOf(c.note)?.includes(c.read ?? '\0'), c);
/* 예전 이름 · 다른 화면의 이름 — 같은 항목으로 찾아야 한다(저장 열쇠 '스로잉'은 예전 화면 이름) */
const { coachReportLabel, matchingMechanicsTerms, selectedReportText } = await import('@/lib/coach/report-context');
const { captureDayOf, shotKnown } = await import('@/lib/coach/lookback');
for (const [old, now] of [['스로잉', '탑 포지션'], ['브레이크', '블록'], ['앞다리 블록', '블록'], ['몸통 회전', '로테이션'], ['상하체 분리', '세퍼레이션'], ['드리프트', '드리프트'], ['드롭', '드롭']])
  await S(`older name “${old}”`, `resolves to ${now} only`, matchingMechanicsTerms(old).map((t) => t.mechanics).join() === now, matchingMechanicsTerms(old), 'stored and earlier screen names');
await S('an unknown item name', 'is not mapped to something close', matchingMechanicsTerms('레이백').length === 0 && coachReportLabel('레이백') === '레이백', undefined, 'stored and earlier screen names');
const late = { createdAt: '2026-12-10T03:00:00.000Z', files: { side: { at: '2026-11-02T03:00:00.000Z' }, back: { at: '2026-11-02T03:00:01.000Z' } } };
const bare = { createdAt: '2026-12-10T03:00:00.000Z', files: { side: {} } };
await S('a November video uploaded in December', 'the coach is given the filming day, not the upload day', selectedReportText(captureDayOf(late), [], shotKnown(late)).includes('촬영일 2026-11-02'), selectedReportText(captureDayOf(late), [], shotKnown(late)), '3D metadata');
await S('a video without a filming time', 'the upload day is called the upload day', /올린 날 2026-12-10 · 촬영일은 모름/.test(selectedReportText(captureDayOf(bare), [], shotKnown(bare))), selectedReportText(captureDayOf(bare), [], shotKnown(bare)), '3D metadata');
await S('no date at all', 'says it is unknown', selectedReportText(captureDayOf({}), []).includes('모름'), undefined, '3D metadata');
check(KNOW_NOTES.filter((x) => x.review.by).length === KNOW_NOTES.length, 'the human-reviewed bodies are unchanged and still marked by their reviewer');
finish('source facts copied by hand from the opened pages');
