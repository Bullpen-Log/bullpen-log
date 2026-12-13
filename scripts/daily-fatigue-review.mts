// 비교 전용. 사용자 DB와 일정 쓰기, 채팅 발송 경로가 없다.
// node --import ./scripts/alias-register.mjs scripts/daily-fatigue-review.mts
import assert from 'node:assert/strict';
import { addOutingLog, isHardOuting, type HardOuting, type OutingTotals } from '../lib/report/facts.ts';
import { partRecovery } from '../lib/report/recovery.ts';
import { overheadPress } from '../lib/report/daily-roles.ts';
type Log = { id: string; ago: number; count: number; pct: number };
type Lift = { id: string; sets: number; part: string };
const base: Lift[] = [
  { id: '99672396-0335-4fb8-beb1-d02d04b0ac00', sets: 4, part: '가슴' },
  { id: 'bc079210-0481-4f9a-93f4-b1976c13da61', sets: 3, part: '가슴' },
  { id: 'f55d1b91-9fde-44a9-a955-88acb699c3cc', sets: 3, part: '어깨' },
  { id: '402d7bab-a25f-40cf-be66-46999ea41b9f', sets: 2, part: '코어' },
];
const initial = JSON.stringify(base);
function days(logs: Log[]): HardOuting[] {
  const totals = new Map<number, OutingTotals>();
  for (const { ago, count, pct } of new Map(logs.map((x) => [x.id, x])).values()) {
    if (
      ago < 0 ||
      ago > 2 ||
      count <= 0 ||
      !Number.isFinite(pct) ||
      pct <= 0 ||
      pct > 100
    )
      continue;
    const sum = addOutingLog(totals.get(ago) ?? null, {
      pitchCount: count,
      effortPct: pct,
      intensity: Math.round(pct / 10),
      sessionType: '경기',
    });
    if (sum) totals.set(ago, sum);
  }
  return [...totals].map(([daysAgo, total]) => ({ ...total, daysAgo }));
}
function high(throws: HardOuting[], cut: number) {
  return (
    throws.some((x) => x.daysAgo <= 1 && x.load != null && x.load >= cut) ||
    throws.filter(isHardOuting).length >= 2
  );
}
function score(sets: number, daysAgo: number) {
  return partRecovery([
    { daysAgo, items: [{ sets, intensity: '높음', bodyParts: ['가슴', '삼두'] }] },
  ]).get('가슴');
}
// 대체 운동이 없는 조건. 부위 조정과 투구에 따른 제외를 각각 한 번만 평가한다.
function adjust(
  plan: Lift[],
  recovery: number | undefined,
  limit: number,
  omit: boolean
) {
  const target = plan.find((x) => x.part === '가슴' && x.sets > 2);
  return plan
    .filter((x) => !omit || !overheadPress(x.id))
    .map((x) =>
      x === target && recovery !== undefined && recovery < limit
        ? { ...x, sets: x.sets - 1 }
        : x
    );
}
const example = { id: 'day1', ago: 1, count: 60, pct: 90 };
assert.equal(days([example, example])[0].load, 5400);
assert.equal(days([example, { ...example, count: 50 }])[0].load, 4500);
assert.equal(high(days([example]), 5400), true);
assert.equal(high(days([{ ...example, count: 59 }]), 5400), false);
assert.equal(high(days([{ ...example, ago: 2 }]), 5400), false);
assert.equal(
  high(
    days([
      { ...example, count: 30 },
      { ...example, id: 'day2', ago: 2, count: 30 },
    ]),
    5400
  ),
  true
);
assert.equal(high(days([]), 5400), false);
assert.equal(high(days([{ ...example, count: 0 }]), 5400), false);
assert.deepEqual(
  [4, 5, 6, 7].map((x) => score(x, 1)),
  [56, 43, 29, 20]
);
assert.deepEqual(adjust(base, 30, 30, false), base);
assert.deepEqual(
  adjust(base, 29, 30, true).map((x) => x.sets),
  [3, 3, 2]
);
assert.deepEqual(adjust(base, undefined, 30, false), base);
assert.deepEqual(adjust(base, undefined, 30, true), [base[0], base[1], base[3]]);
const body = [1, 2, 3, 4, 5, 6].flatMap((d) =>
  Array.from({ length: 10 }, (_, i) => score(i + 1, d))
);
// 반복 수행·주/보조 부위 차이가 경계값 사이에서 어떤 차이를 만드는지도 따로 본다.
const repeated = ['중간', '높음', '매우 높음'].flatMap((intensity) =>
  [1, 2, 3].flatMap((gap) =>
    [2, 4, 6, 8].flatMap((sets) =>
      [2, 4, 6, 8].flatMap((prior) =>
        [true, false].map((primary) =>
          partRecovery([
            { daysAgo: 1, items: [{ sets, intensity, bodyParts: ['가슴', '삼두'] }] },
            {
              daysAgo: 1 + gap,
              items: [
                {
                  sets: prior,
                  intensity,
                  bodyParts: primary ? ['가슴', '삼두'] : ['삼두', '가슴'],
                },
              ],
            },
          ]).get('가슴')
        )
      )
    )
  )
);
const pitch = [50, 70, 90, 100].flatMap((pct) =>
  Array.from({ length: 21 }, (_, i) => days([{ ...example, pct, count: 5 * i }]))
);
let comparisons = 0;
const result = [];
for (const limit of [20, 30, 40])
  for (const cut of [4500, 5400, 6300]) {
    let local = 0,
      omitted = 0,
      both = 0;
    for (const recovery of [...body, ...repeated])
      for (const throws of pitch) {
        const omit = high(throws, cut);
        const after = adjust(base, recovery, limit, omit);
        const drop = after[0].sets < base[0].sets;
        assert.deepEqual(
          after,
          adjust(base, recovery, limit, false).filter(
            (x) => !omit || !overheadPress(x.id)
          )
        );
        assert.deepEqual(
          adjust(
            base.filter((x) => !overheadPress(x.id)),
            recovery,
            limit,
            true
          ),
          adjust(
            base.filter((x) => !overheadPress(x.id)),
            recovery,
            limit,
            false
          )
        );
        local += Number(drop);
        omitted += Number(omit);
        both += Number(omit && drop);
        comparisons++;
      }
    const lowered = body.filter((x) => x !== undefined && x < limit).length;
    result.push({
      limit,
      cut,
      bodyCases: body.length,
      repeatedCases: repeated.length,
      pitchCases: pitch.length,
      lowered,
      loweredRepeated: local / pitch.length - lowered,
      pressExcluded: omitted / (body.length + repeated.length),
      both,
    });
  }
assert.equal(JSON.stringify(base), initial);
console.log(JSON.stringify({ comparisons, result }));
