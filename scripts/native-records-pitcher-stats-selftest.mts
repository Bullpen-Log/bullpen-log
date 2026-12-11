/**
 * SINKER-STATS-02 — isolated fixtures for the Records pitcher stats model (no DB, no device).
 * Run: `node --import ./scripts/native-test-register.mjs scripts/native-records-pitcher-stats-selftest.mts`
 * Covers the spec's deterministic cases: same-day sessions with rest + measurement, peak/effort pairing and ties, exercise identity from
 * set rows (not day totals), missing vs rest vs zero, endpoints, partial Sunday weeks, month rollover, leap day, prior missing/zero,
 * comparisons, preference restore and the shared readout/table truth. Rendering, gestures and VoiceOver are checked on the simulator.
 */
import assert from 'node:assert/strict';
import type { RecordItem } from '@/lib/records/day-records';
import { projectExerciseRange, type ExerciseRange } from '@/lib/workout/exercise-range';
import {
  buildStatsChart, compareOptions, DEFAULT_CHOICE, exerciseModes, exerciseRanking, latestThrowing, longestStreak, nearestSlot, partialBucket,
  presentScopes, restoreStatsPrefs, scopeOfSession, setDetail, statsPrefsOf, validCompare, type StatsChoice, type StatsInput,
} from '~/records/pitcher-stats';
import { statsOverview } from '~/records/model';

let n = 0;
const eq = (a: unknown, b: unknown, m: string) => { assert.deepEqual(a, b, m); n++; };
const ok = (c: unknown, m: string) => { assert.ok(c, m); n++; };

const pitch = (id: string, date: string, title: string, pitches: number, effortPct: number | null, extra: Partial<Extract<RecordItem, { kind: 'pitch' }>> = {}): RecordItem =>
  ({ kind: 'pitch', id, date, at: `${date}T09:00:00.000Z`, title, pitches, rested: title === '휴식', maxKmh: null, videos: 0, memo: null, effortPct, ...extra });
const rest = (id: string, date: string) => pitch(id, date, '휴식', 0, null);
const measure = (id: string, date: string, kmh: number, effortPct: number | null = null): RecordItem =>
  ({ kind: 'pitch', id, date, at: `${date}T10:00:00.000Z`, title: '구속 측정', pitches: 12, rested: false, maxKmh: kmh, videos: 0, memo: null, effortPct, measurement: true });
const workout = (id: string, date: string, f: Partial<Extract<RecordItem, { kind: 'training' }>> = {}): RecordItem =>
  ({ kind: 'training', id, date, at: `${date}T12:00:00.000Z`, title: '운동', count: 2, minutes: null, active: false, status: 'finished', ...f });
const units = { speed: 'kmh', weight: 'kg' } as const;
const TODAY = '2026-12-11';
const choice = (c: Partial<StatsChoice>): StatsChoice => ({ ...DEFAULT_CHOICE, ...c });
const chart = (items: RecordItem[], c: Partial<StatsChoice> = {}, extra: Partial<StatsInput> = {}) =>
  buildStatsChart({ items, priorItems: null, period: '30', today: TODAY, choice: choice(c), compare: null, units, ...extra });

/* ---- 1. same day: game 60@90 + bullpen 20@70 + rest + standalone measurement ---- */
const day = '2026-12-10';
const sameDay = [pitch('p:g', day, '경기', 60, 90), pitch('p:b', day, '불펜', 20, 70), rest('p:r', day), measure('p:m', day, 140, 95)];
{
  const v = chart(sameDay);
  eq(v.primary.total, 80, '투구량 80 (rest and measurement add nothing)');
  const i = v.slots.findIndex((s) => s.from === day);
  eq(v.primary.values[i], 80, 'slot 80');
  eq(v.primary.samples[i], 2, '2 sessions');
  eq(v.primary.stacks?.[i], [60, 20, 0], 'stacked 경기 60 · 불펜 20');
  eq(v.primary.mark, 'stack', 'stacked when unfiltered');
  eq(v.context, '최근 투구 12.10 · 80구', 'default context = most recent day, not the period total');
  eq(chart(sameDay, { scope: 'game' }).primary.total, 60, '경기 filter 60');
  eq(chart(sameDay, { scope: 'game' }).context, '경기 · 최근 투구 12.10 · 60구', 'isolated scope labelled');
  eq(chart(sameDay, { scope: 'game' }).primary.mark, 'bar', 'isolated scope single bar');
  eq(chart(sameDay, { metric: 'frequency', frequency: 'sessions' }).primary.total, 2, '2 sessions');
  eq(chart(sameDay, { metric: 'frequency', frequency: 'days' }).primary.total, 1, '1 throwing day');
  eq(chart(sameDay, { metric: 'effort' }).primary.total, 80, '80% unweighted session mean (measurement excluded)');
  eq(chart(sameDay, { metric: 'effort' }).primary.samples[i], 2, 'effort n = 2');
  const o = statsOverview(sameDay, { from: '2026-11-12', to: TODAY });
  eq([o.pitch.balls, o.pitch.sessions], [80, 2], 'overview agrees with the chart');
  eq(presentScopes(sameDay, { from: '2026-11-12', to: TODAY }), ['all', 'game', 'bullpen'], 'only present groups plus 전체');
  eq([scopeOfSession('라이브'), scopeOfSession('캐치볼'), scopeOfSession('옛날종류')], ['other', 'other', 'other'], 'unknown historical types → 기타');
  /* readout and table say the same number */
  eq(v.readout(i).lines[0].text, '80구', 'readout = chart value');
  eq(v.readout(i).lines[1].text, '경기 60 · 불펜 20', 'readout breakdown');
  eq(v.rows.find((r) => r.index === i)?.primary, '80구', 'table = chart value');
}

/* ---- 2. peaks and paired effort ---- */
{
  const items = [
    pitch('a', '2026-12-08', '불펜', 30, 80, { maxKmh: 142 }),
    pitch('b', '2026-12-08', '경기', 70, 95, { maxKmh: 145 }),
  ];
  const v = chart(items, { metric: 'speed' }, { compare: 'effort' });
  const i = v.slots.findIndex((s) => s.from === '2026-12-08');
  eq(v.primary.values[i], 145, 'bucket peak 145');
  eq(v.secondary?.values[i], 95, 'paired with the same session effort 95, not the mean');
  eq(v.secondary?.label, '최고 구속 시 강도', 'companion label');
  eq(v.layout, 'pair', 'two aligned mini plots');
  eq(v.context, '기간 최고 145km/h · 12.8', '기간 최고 context');
  const missing = chart([pitch('a', '2026-12-08', '불펜', 30, 80, { maxKmh: 142 }), pitch('b', '2026-12-08', '경기', 70, null, { maxKmh: 145 })], { metric: 'speed' }, { compare: 'effort' });
  eq(missing.secondary?.values[i], null, 'winner without effort → missing (no borrowed pair)');
  eq(missing.readout(i).lines[1].text, '강도 —', 'readout shows —');
  const mph = buildStatsChart({ items, priorItems: null, period: '30', today: TODAY, choice: choice({ metric: 'speed' }), compare: null, units: { speed: 'mph', weight: 'kg' } });
  eq(mph.primary.format(145), '90.1mph', 'converted once at format time');
  /* tie: later saved time wins, effort comes from the winner only */
  const tie = chart([
    pitch('t1', '2026-12-08', '불펜', 10, 70, { maxKmh: 140, at: '2026-12-08T08:00:00.000Z' }),
    pitch('t2', '2026-12-08', '경기', 10, 90, { maxKmh: 140, at: '2026-12-08T11:00:00.000Z' }),
  ], { metric: 'speed' }, { compare: 'effort' });
  eq(tie.secondary?.values[i], 90, 'deterministic tie → later session');
  /* band filter uses recorded effort only */
  eq(chart(items, { metric: 'speed', band: 'lt70' }).primary.total, null, 'no session under 70%');
  eq(chart(items, { metric: 'speed', band: 'mid' }).primary.total, 142, '70–89% → 142');
  eq(chart(items, { metric: 'speed', band: 'gte90' }).primary.total, 145, '≥90% → 145');
  /* measurements: counted for speed when the list carries them (permission already applied upstream), never for pitches */
  const withMeasure = chart([...items, measure('m', '2026-12-09', 147, 98)], { metric: 'speed' });
  eq(withMeasure.primary.total, 147, 'permitted measurement peak counts for speed');
  eq(chart([...items, measure('m', '2026-12-09', 147, 98)]).primary.total, 100, 'measurement adds no pitches');
  eq(chart([rest('r', '2026-12-09')], { metric: 'speed' }).empty, '구속 기록 없음', 'rest has no speed');
}

/* ---- 3. exercise identity from set rows ---- */
const view = (metricKg: number | null, key: string | null, displayKg = metricKg) => ({ metricKg, key, displayKg, setup: null });
const exercises = [
  { id: 'sq', title: '바벨 백 스쿼트', category: '하체', perHand: false, perSide: false, inMinutes: false },
  { id: 'row', title: '덤벨 로우', category: '등', perHand: true, perSide: false, inMinutes: false },
  { id: 'plank', title: '플랭크', category: '코어', perHand: false, perSide: false, inMinutes: false },
  { id: 'band', title: '밴드 외회전', category: '암케어', perHand: false, perSide: false, inMinutes: false },
  { id: 'lunge', title: '런지', category: '하체', perHand: false, perSide: false, inMinutes: false },
];
const setRow = (id: string, date: string, exerciseId: string, setNo: number, reps: number | null, v = view(null, null), holdSeconds: number | null = null) =>
  ({ id, date, exerciseId, setNo, reps, holdSeconds, view: v });
const range: ExerciseRange = projectExerciseRange({
  from: '2026-11-12', to: TODAY, exercises,
  sets: [
    setRow('s1', '2026-12-01', 'sq', 1, 5, view(80, 'bar')), setRow('s2', '2026-12-01', 'sq', 2, 5, view(80, 'bar')), setRow('s3', '2026-12-01', 'sq', 3, 5, view(80, 'bar')),
    setRow('s4', '2026-12-01', 'row', 1, 10, view(20, 'db')), setRow('s5', '2026-12-01', 'row', 2, 8, view(22.5, 'db')),
    setRow('s5', '2026-12-01', 'row', 2, 8, view(22.5, 'db')), // duplicate id once
    setRow('s6', '2026-12-03', 'sq', 1, 5, view(100, 'machine:A')), // other equipment
    setRow('s7', '2026-12-04', 'sq', 1, 3, view(null, null, 90)), // older unknown load: shown, never compared
    setRow('s8', '2026-12-05', 'plank', 1, null, view(null, null), 45), setRow('s9', '2026-12-05', 'plank', 2, null, view(null, null), 60),
    setRow('s10', '2026-12-05', 'band', 1, 15),
  ],
  checks: [{ date: '2026-12-06', exerciseId: 'lunge' }, { date: '2026-12-01', exerciseId: 'sq' }, { date: '2026-12-06', exerciseId: 'band' }],
});
{
  eq(range.sets.length, 9, 'duplicate id once, 암케어 excluded');
  eq(range.checks, [{ date: '2026-12-06', exerciseId: 'lunge' }], 'check-only kept, checks on days with sets dropped');
  const rank = exerciseRanking(range);
  eq(rank.map((r) => [r.id, r.sets]), [['sq', 5], ['row', 2], ['plank', 2], ['lunge', 0]], 'ranked by actual saved sets; check-only never ranked as sets');
  /* the day total repeated across two rows stays 5 for the day, attributed 3 and 2 by identity */
  const dayTotal = [workout('w1', '2026-12-01', { setCount: 5 }), workout('training:2026-12-01', '2026-12-01', { setCount: 5, status: 'logged' })];
  eq(chart(dayTotal, { metric: 'workload', workload: 'sets' }).primary.total, 5, 'repeated day total counted once');
  const d1 = range.sets.filter((s) => s.date === '2026-12-01');
  eq([d1.filter((s) => s.exerciseId === 'sq').length, d1.filter((s) => s.exerciseId === 'row').length], [3, 2], 'identity attributes 3 and 2');
  const sq = chart([], { metric: 'exercise', exercise: 'sq', exerciseMode: 'weight' }, { exercise: range });
  eq(sq.primary.total, 80, 'max weight uses the latest comparable key only (machine 100 kg excluded, unknown 90 kg never compared)');
  ok(sq.context.includes('다른 기구'), 'excluded other-equipment sets are named');
  const sqDay = sq.slots.findIndex((s) => s.from === '2026-12-01');
  eq(sq.readout(sqDay).lines[1].text, '80 kg × 5 · 3세트', 'exact compact set detail only when sets match');
  eq(setDetail(range.sets.filter((s) => s.exerciseId === 'row'), exercises[1], units), { text: '2세트 · 최고 22.5 kg (한 손)', exact: false }, 'mismatched sets → summary');
  eq(setDetail(range.sets.filter((s) => s.exerciseId === 'row'), exercises[1], { speed: 'kmh', weight: 'lb' }).text, '2세트 · 최고 49.6 lb (한 손)', 'weight unit converted');
  eq(exerciseModes(exercises[2], range.sets.filter((s) => s.exerciseId === 'plank')), ['sets', 'hold'], 'timed exercise: no weight, keeps hold');
  eq(chart([], { metric: 'exercise', exercise: 'plank', exerciseMode: 'hold' }, { exercise: range }).primary.total, 105, 'hold seconds summed');
  eq(chart([], { metric: 'exercise', exercise: 'lunge', exerciseMode: 'weight' }, { exercise: range }).context, '중량 기록 없음', 'completion-only → 중량 기록 없음');
  eq(chart([], { metric: 'exercise', exercise: 'sq', exerciseMode: 'reps' }, { exercise: range }).primary.total, 23, 'reps summed from actual sets');
  eq(compareOptions(choice({ metric: 'exercise', exercise: null })), [], 'ranking has no comparison');
  /* an exercise removed from the library keeps its sets under the placeholder name */
  const orphan = projectExerciseRange({ from: '2026-12-01', to: '2026-12-01', exercises: [], checks: [], sets: [setRow('o1', '2026-12-01', 'gone', 1, 8)] });
  eq([orphan.exercises.map((e) => e.title), orphan.sets.length], [['운동'], 1], 'deleted library exercise → 운동, sets kept');
  eq(exerciseRanking(orphan).map((r) => r.sets), [1], 'and still ranked by its saved sets');
  /* partial data failure: exercise data missing stays loading/empty, never complete */
  eq(chart([], { metric: 'exercise', exercise: 'sq' }, { exercise: null }).primary.total, null, 'no data → nothing invented');
}

/* ---- 4. missing vs rest vs zero, endpoints, buckets ---- */
{
  const items = [pitch('z', '2026-11-12', '캐치볼', 0, 30), rest('r', '2026-11-13'), pitch('e', TODAY, '불펜', 25, 60)];
  const v = chart(items);
  eq([v.primary.values[0], v.primary.rest[0]], [0, false], 'start endpoint: saved zero stays 0');
  eq([v.primary.values[1], v.primary.rest[1]], [null, true], 'recorded rest is rest, not 0');
  eq([v.primary.values[2], v.primary.rest[2]], [null, false], 'silence is missing');
  eq(v.primary.values[v.slots.length - 1], 25, 'end endpoint included');
  eq(v.readout(1).lines[0].text, '휴식 기록', 'rest readout');
  eq(v.readout(2).lines[0].text, '기록 없음', 'missing readout');
  eq(v.rows.map((r) => r.primary), ['25구', '휴식 기록', '0구'], 'table keeps zero and rest, drops silence');
  /* 90 days: Sunday–Saturday weeks, clipped first/last */
  const w = buildStatsChart({ items, priorItems: null, period: '90', today: TODAY, choice: DEFAULT_CHOICE, compare: null, units });
  eq(w.size, 'week', '90 days weekly');
  ok(new Date(`${w.slots[1].from}T00:00:00Z`).getUTCDay() === 0, 'weeks start on Sunday');
  const last = w.slots.length - 1;
  eq([w.slots[last].from, w.slots[last].to, partialBucket(w.slots[last], 'week')], ['2026-12-06', TODAY, true], 'last Sunday week clipped at today');
  ok(w.readout(last).lines.some((l) => l.text === '기간 일부'), 'partial coverage marked in the readout');
  ok(w.rows[0].label.endsWith(' *') && w.summary?.includes('* 기간 일부'), 'and in the table');
  const custom = buildStatsChart({ items, priorItems: null, period: { from: '2026-11-11', to: TODAY }, today: TODAY, choice: DEFAULT_CHOICE, compare: null, units });
  eq([custom.size, partialBucket(custom.slots[0], 'week')], ['week', true], '31 custom days weekly, first week clipped (Wednesday start)');
  /* month rollover + leap day (custom long range → months) */
  const leap = buildStatsChart({ items: [pitch('l', '2028-02-29', '불펜', 33, 70)], priorItems: null, period: { from: '2027-12-15', to: '2028-04-10' }, today: '2028-04-10', choice: DEFAULT_CHOICE, compare: null, units });
  eq(leap.size, 'month', '>90 days monthly');
  eq(leap.slots.map((s) => [s.from, s.to]), [['2027-12-15', '2027-12-31'], ['2028-01-01', '2028-01-31'], ['2028-02-01', '2028-02-29'], ['2028-03-01', '2028-03-31'], ['2028-04-01', '2028-04-10']], 'clipped months, leap February');
  eq(leap.primary.values[2], 33, 'leap day lands in February');
  eq(leap.readout(2).title, '2028년 2월', 'whole month named');
  /* sparse: single point */
  const one = chart([pitch('o', '2026-12-01', '불펜', 40, 75, { maxKmh: 130 })], { metric: 'speed' });
  eq(one.primary.values.filter((x) => x != null).length, 1, 'one sample is one dot');
}

/* ---- 5. prior period: missing, zero, unequal months ---- */
{
  const cur = [pitch('c', '2026-12-05', '불펜', 50, 80)];
  const prior0 = [pitch('p0', '2026-11-05', '캐치볼', 0, 30)];
  const p = buildStatsChart({ items: cur, priorItems: prior0, period: '30', today: TODAY, choice: DEFAULT_CHOICE, compare: 'prior', units });
  eq(p.priorRange, { from: '2026-10-13', to: '2026-11-11' }, 'equal inclusive 30 days before');
  eq(p.delta, '+50구', 'signed absolute delta');
  eq(p.layout, 'overlay', 'prior on the same plot');
  const pm = buildStatsChart({ items: cur, priorItems: [], period: '30', today: TODAY, choice: DEFAULT_CHOICE, compare: 'prior', units });
  eq(pm.delta, '—', 'absent prior → —');
  const eff = buildStatsChart({ items: cur, priorItems: [pitch('q', '2026-11-01', '불펜', 30, 70)], period: '30', today: TODAY, choice: choice({ metric: 'effort' }), compare: 'prior', units });
  eq(eff.delta, '+10%p', 'effort in percentage points');
  const feb = buildStatsChart({ items: [], priorItems: [], period: { from: '2026-03-01', to: '2026-03-31' }, today: TODAY, choice: DEFAULT_CHOICE, compare: 'prior', units });
  eq(feb.priorRange, { from: '2026-01-29', to: '2026-02-28' }, 'unequal month lengths: same 31 days before, not "last month"');
  const i = p.slots.findIndex((s) => s.from === '2026-12-05');
  ok(p.readout(i).lines.some((l) => l.text.startsWith('이전 ')), 'readout names the exact compared slot');
}

/* ---- 6. comparisons limited to meaningful pairs ---- */
{
  eq(compareOptions(choice({ metric: 'volume' })).map((o) => o.value), ['prior', 'effort'], '투구량 + 투구 강도');
  eq(compareOptions(choice({ metric: 'workload' })).map((o) => o.value), ['prior', 'volume'], '운동량 + 투구량');
  eq(compareOptions(choice({ metric: 'frequency' })).map((o) => o.value), ['prior'], 'frequency prior only');
  eq(validCompare(choice({ metric: 'frequency' }), 'effort'), null, 'changing metric clears an incompatible comparison');
  const v = chart([pitch('a', '2026-12-08', '불펜', 30, 80), workout('w', '2026-12-08', { setCount: 4 })], { metric: 'workload' }, { compare: 'volume' });
  eq([v.primary.total, v.secondary?.total], [1, 30], '운동량 days + 투구량 on shared dates');
}

/* ---- 7. frequency extras, workload and recovery rules ---- */
{
  const items = [pitch('a', '2026-12-09', '불펜', 20, 60), pitch('b', '2026-12-10', '경기', 30, 90), pitch('c', '2026-12-11', '캐치볼', 15, 40), pitch('d', '2026-12-05', '불펜', 9, 50)];
  const seven = buildStatsChart({ items, priorItems: null, period: '7', today: TODAY, choice: choice({ metric: 'frequency' }), compare: null, units });
  eq(seven.primary.mark, 'strip', '7 days → day strip');
  eq(seven.context, '최근 3일 65구 · 마지막 투구 12.11', 'trailing three-day total + last throwing date');
  eq(longestStreak(items, { from: '2026-12-05', to: TODAY }).days, 3, 'longest consecutive recorded throwing days');
  eq(longestStreak([...items, rest('r', '2026-12-06')], { from: '2026-12-05', to: TODAY }).days, 3, 'a rest entry is not a throwing day');
  ok(chart(items, { metric: 'frequency' }).summary?.includes('최장 연속 투구 3일'), 'streak in the table summary');
  eq(latestThrowing(items, { from: '2026-12-05', to: TODAY }, 'game')?.pitches, 30, 'latest in scope');
  const work = [
    workout('w1', '2026-12-01', { seconds: 1800, minutes: 30, setCount: 6 }),
    workout('w2', '2026-12-02', { seconds: 90, minutes: 2, setCount: 2 }),
    workout('w3', '2026-12-03', { active: true, status: 'active', seconds: 600, setCount: 3 }), // started: counts as a day, no time
    workout('w4', '2026-12-04', { count: 0, setCount: 0, status: 'note', title: '운동 메모' }), // memo-only: nothing
    workout('w5', '2026-12-05', { count: 1, status: 'logged' }), // completion-only: a day, no time or sets
  ];
  eq(chart(work, { metric: 'workload', workload: 'days' }).primary.total, 4, 'workout days');
  eq(chart(work, { metric: 'workload', workload: 'minutes' }).primary.total, 31.5, 'seconds summed, minutes once');
  eq(chart(work, { metric: 'workload', workload: 'sets' }).primary.total, 11, 'saved sets, none for completion-only');
  const rec = [
    { kind: 'armcare', id: 'armcare:2026-12-01', date: '2026-12-01', at: null, count: 2 },
    { kind: 'armcare', id: 'armcare:2026-12-01b', date: '2026-12-01', at: null, count: 1 },
    { kind: 'drill', id: 'drill:2026-12-02', date: '2026-12-02', at: null, count: 1 },
  ] as RecordItem[];
  eq(chart(rec, { metric: 'recovery', recovery: 'armcare' }).primary.total, 1, '암케어 once per date');
  eq(chart(rec, { metric: 'recovery' }).context, '암케어 1일 · 드릴 1일', 'both categories in context');
}

/* ---- 8. preferences, scrubbing, rapid switches ---- */
{
  const saved = statsPrefsOf({ from: '2026-10-01', to: '2026-10-31' }, choice({ metric: 'speed', band: 'gte90', exercise: 'sq' }));
  eq(Object.keys(saved.choice).includes('exercise'), false, 'selected exercise is not persisted');
  eq(restoreStatsPrefs(JSON.parse(JSON.stringify(saved)), TODAY), { period: { from: '2026-10-01', to: '2026-10-31' }, choice: statsPrefsOf('30', choice({ metric: 'speed', band: 'gte90' })).choice }, 'round trip');
  eq(restoreStatsPrefs({ period: { from: '2026-12-20', to: '2026-12-25' } }, TODAY).period, '30', 'future custom dates rejected');
  eq(restoreStatsPrefs({ period: { from: '2026-02-30', to: '2026-03-01' } }, TODAY).period, '30', 'invalid date rejected');
  eq(restoreStatsPrefs({ choice: { metric: 'bogus', scope: 'xx' } }, TODAY).choice.metric, 'volume', 'unknown metric → default');
  eq(restoreStatsPrefs(null, TODAY).period, '30', 'default 30일 + 투구량');
  eq([nearestSlot(0, 300, 30), nearestSlot(299, 300, 30), nearestSlot(-5, 300, 30), nearestSlot(400, 300, 30), nearestSlot(150, 300, 30)], [0, 29, 0, 29, 15], 'nearest bucket clamps');
  /* rapid switching: every chart is a pure function of its inputs (no stale cross-talk) */
  const a = chart(sameDay, { metric: 'effort' });
  chart(sameDay, { metric: 'speed', band: 'gte90' });
  eq(chart(sameDay, { metric: 'effort' }).primary.total, a.primary.total, 'repeatable');
}

console.log(`native-records-pitcher-stats: ${n} checks passed`);
