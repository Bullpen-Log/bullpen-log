// 승인된 비식별 평가용 JSON 배열만 읽는다. API 호출, 계정 조회, 일정 변경, 임계값 자동 변경 없음.
// node --import ./scripts/alias-register.mjs scripts/fatigue-calibration.mts /path/to/evaluation.json
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { heavyPitch, LOCAL_CUT, PITCH_CUT } from '../lib/report/custom-workout.ts';
import type { HardOuting } from '../lib/report/facts.ts';
type Label = 'adjust' | 'keep' | 'unknown';
type Case = {
  // 같은 날짜 기준으로 과거 자료만 집계. 오늘 일정과 관련 없는 부위는 null.
  score: number | null;
  local: Label;
  hasOverhead: boolean;
  days: HardOuting[] | null;
  pitch: Label;
  rir: number | null;
};
const valid = (v: unknown, max: number) =>
  Number.isInteger(v) && Number(v) >= 0 && Number(v) <= max;
function check(c: Case) {
  assert(c && typeof c === 'object');
  assert(c.score === null || valid(c.score, 100));
  assert(c.rir === null || valid(c.rir, 4));
  assert(
    ['adjust', 'keep', 'unknown'].includes(c.local) &&
      ['adjust', 'keep', 'unknown'].includes(c.pitch)
  );
  assert(typeof c.hasOverhead === 'boolean');
  assert(c.days === null || Array.isArray(c.days));
  const days = new Set();
  for (const d of c.days ?? []) {
    assert(valid(d.daysAgo, 2) && !days.has(d.daysAgo));
    days.add(d.daysAgo);
    assert(
      valid(d.pitches, 10000) &&
        valid(d.load, d.pitches * 100) &&
        valid(d.nearMaxPitches, d.pitches)
    );
    assert((d.nearMaxPitches ?? 0) * 85 <= (d.load ?? 0));
  }
}
function ratio(k: number, n: number) {
  if (!n) return null;
  const p = k / n,
    z = 1.96,
    scale = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / scale;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / scale;
  return {
    count: k,
    denominator: n,
    rate: p,
    interval95: [Math.max(0, center - half), Math.min(1, center + half)],
  };
}
function evaluate(rows: Case[], axis: 'local' | 'pitch', cut: number) {
  let kept = 0,
    needed = 0,
    excess = 0,
    missed = 0;
  for (const r of rows) {
    const label = r[axis];
    if (label === 'unknown') continue;
    const change =
      axis === 'local'
        ? r.score === null
          ? null
          : r.score < cut
        : !r.hasOverhead || r.days === null
          ? null
          : heavyPitch(r.days, cut);
    if (change == null) continue;
    if (label === 'keep') {
      kept++;
      excess += Number(change);
    } else {
      needed++;
      missed += Number(!change);
    }
  }
  return {
    axis,
    cut,
    excluded: rows.length - kept - needed,
    excess: ratio(excess, kept),
    missed: ratio(missed, needed),
  };
}
const sample: Case[] = [
  {
    score: 29,
    local: 'adjust',
    rir: 1,
    hasOverhead: true,
    days: [{ daysAgo: 1, pitches: 60, load: 5400, nearMaxPitches: 60 }],
    pitch: 'adjust',
  },
  {
    score: 30,
    local: 'keep',
    rir: 3,
    hasOverhead: true,
    days: [{ daysAgo: 1, pitches: 59, load: 5310, nearMaxPitches: 59 }],
    pitch: 'keep',
  },
  {
    score: null,
    local: 'unknown',
    rir: null,
    hasOverhead: false,
    days: null,
    pitch: 'unknown',
  },
];
assert.equal(evaluate(sample, 'local', LOCAL_CUT).excess?.count, 0);
assert.equal(evaluate(sample, 'pitch', PITCH_CUT).missed?.count, 0);
assert.equal(evaluate(sample, 'local', 20).missed?.count, 1);
assert.equal(evaluate(sample, 'pitch', 4500).excess?.count, 1);
assert.equal(evaluate([], 'local', 30).missed, null);
const path = process.argv[2];
const rows: Case[] = path ? JSON.parse(readFileSync(path, 'utf8')) : sample;
assert(Array.isArray(rows));
rows.forEach(check);
const local = (r: Case[]) =>
  [20, LOCAL_CUT, 40].map((cut) => evaluate(r, 'local', cut));
console.log(
  JSON.stringify(
    {
      source: path ? 'provided' : 'synthetic',
      n: rows.length,
      local: local(rows),
      byRir: ['0-1', '2', '3-4', 'unknown'].map((bucket) => ({
        bucket,
        comparisons: local(
          rows.filter(
            (r) =>
              (r.rir == null
                ? 'unknown'
                : r.rir <= 1
                  ? '0-1'
                  : r.rir === 2
                    ? '2'
                    : '3-4') === bucket
          )
        ),
      })),
      pitch: [4500, PITCH_CUT, 6300].map((cut) => evaluate(rows, 'pitch', cut)),
    },
    null,
    2
  )
);
