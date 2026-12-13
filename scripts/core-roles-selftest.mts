import { variantTaken } from '../lib/report/daily-movements.ts';
import assert from 'node:assert/strict';
import {
  coreAllowed,
  coreAllowedPower,
  coreProfiles,
  missedCore,
} from '../lib/report/core-roles.ts';
import { pickForTheme } from '../lib/report/theme.ts';

assert.equal(coreProfiles.size, 45);
assert.equal(new Set(Array.from(coreProfiles.values(), (x) => x.role)).size, 8);
const moves = Array.from(coreProfiles, ([id, p]) => ({
  id,
  name: p.family,
  category: '코어',
  role: p.role,
  intensity: '낮음',
  equipment: ['맨몸'],
  bodyParts: ['코어'],
  sets: 2,
  reps: 8,
  restSeconds: 40,
  perSide: false,
}));
const pallof = moves.filter((x) => x.name === '팔로프');
const deadbug = moves.find((x) => x.name === '데드버그')!;
const side = moves.find((x) => x.name === '사이드 플랭크')!;
const rotation = moves.find((x) => x.role === '회전')!;
const lift = moves.find((x) => x.name === '리프트')!;
const main = {
  id: 'row',
  name: 'row',
  category: '상체 스트렝스',
  movementPattern: '당기기',
  intensity: '중간',
  equipment: ['덤벨'],
  bodyParts: ['등'],
  sets: 3,
  reps: 8,
  restSeconds: 90,
  perSide: false,
};
assert.ok(!coreAllowed(pallof[1], [pallof[0]], []));
assert.ok(coreAllowed(deadbug, [pallof[0]], []));
assert.ok(!coreAllowed(lift, [rotation], []));
assert.ok(
  !coreAllowed(lift, [], [{ id: 'throw', category: '파워', movementPattern: '회전' }])
);
assert.ok(!coreAllowedPower([rotation]));
assert.ok(coreAllowedPower([deadbug]));
assert.ok(
  !coreAllowed(
    moves.find((x) => x.name === '플랭크 로우')!,
    [],
    [],
    'upperPush'
  )
);
assert.ok(!coreAllowed({ ...deadbug, id: 'unclassified' }, [pallof[0]], []));
assert.ok(
  !missedCore(
    [main, deadbug],
    new Map([
      [main.id, 0],
      [deadbug.id, 1],
    ])
  )
);
assert.ok(!missedCore([main], new Map([[main.id, 0]])));
assert.ok(
  missedCore(
    [main, { ...main, id: 'squat' }],
    new Map([
      [main.id, 0],
      ['squat', 1],
    ])
  )
);
const base = {
  theme: 'upper' as const,
  minutes: 90,
  doneIds: new Set<string>(),
  goal: '근력 향상',
  candidates: [main, deadbug, ...pallof, side],
};
function pick(
  coreDose: 'normal' | 'extra' | 'protect',
  candidates = base.candidates,
  minutes = 90
) {
  const day = pickForTheme({ ...base, candidates, coreDose, minutes });
  assert.ok(day.picks.some((x) => x.exercise.id === 'row'));
  const selected = day.picks
    .filter((x) => x.slot === 'core')
    .map((x) => coreProfiles.get(x.exercise.id)?.role);
  assert.equal(new Set(selected).size, selected.length);
  return selected.length;
}
assert.equal(pick('normal'), 2);
assert.equal(pick('extra'), 3);
assert.ok(pick('protect') <= 2);
assert.equal(pick('normal', [main, ...pallof]), 1);
assert.equal(pick('normal', [main]), 0);
assert.equal(pick('normal', base.candidates, 45), 1);
assert.ok(
  variantTaken(
    'b5e3f111-4689-41fd-b7be-427fda40fdfd',
    new Set(['392a9d7e-c945-40dd-b529-9d0246a6150d'])
  )
);
assert.ok(
  !variantTaken(
    'dd47cc19-c1a4-4202-bdee-b03d10b69b39',
    new Set(['392a9d7e-c945-40dd-b529-9d0246a6150d'])
  )
);
console.log('Core role checks passed');
