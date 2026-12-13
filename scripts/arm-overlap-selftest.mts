// 암케어와 겹친 팔 운동 판정(lib/report/arm-overlap.ts) — 트레이닝 화면과 그날 기록 · 홈 운동 링이 같은 판정을 쓴다.
// node --import ./scripts/alias-register.mjs scripts/arm-overlap-selftest.mts
import assert from 'node:assert/strict';
import { armcareCovered } from '../lib/report/arm-overlap.ts';

const PUSHDOWN = '85c334b4-50b3-45ba-830c-93b3308c2dc5'; // 케이블 트라이셉스 푸시다운 — 삼두
const OVERHEAD = '57ac315c-fa82-455e-b3ac-617c4cfb64da'; // 케이블 트라이셉스 오버헤드 익스텐션 — 삼두
const CURL = '91d762a0-bfd1-4013-85d1-f605065c2aa2'; // 덤벨 컬 — 이두
const BENCH = '99672396-0335-4fb8-beb1-d02d04b0ac00'; // 덤벨 벤치 프레스 — 팔 동작 아님

// 암케어 루틴의 삼두 운동이 일정의 삼두 운동을 가린다. 이두 · 팔 아닌 운동은 그대로.
let covered = armcareCovered({ routineIds: [OVERHEAD], doneIds: [], planIds: [PUSHDOWN, CURL, BENCH], program: false });
assert.equal(covered(PUSHDOWN), true);
assert.equal(covered(CURL), false);
assert.equal(covered(BENCH), false);

// 근력 프로그램 날은 가리지 않는다.
covered = armcareCovered({ routineIds: [OVERHEAD], doneIds: [], planIds: [PUSHDOWN], program: true });
assert.equal(covered(PUSHDOWN), false);

// 일정 밖에서 이미 한 운동도 같은 팔 동작을 가린다. 일정 안에서 한 운동은 가리지 않는다.
covered = armcareCovered({ routineIds: [], doneIds: [CURL], planIds: [PUSHDOWN], program: false });
assert.equal(covered('43203508-6387-4ddc-ab44-68898ce293fc'), true); // 크로스바디 해머 컬 — 이두
covered = armcareCovered({ routineIds: [], doneIds: [PUSHDOWN], planIds: [PUSHDOWN, OVERHEAD], program: false });
assert.equal(covered(OVERHEAD), false);

// 쉬는 날(루틴 없음) · 아무것도 안 한 날은 아무것도 가리지 않는다.
covered = armcareCovered({ routineIds: [], doneIds: [], planIds: [PUSHDOWN, CURL], program: false });
assert.equal([PUSHDOWN, CURL].some(covered), false);

console.log('arm-overlap selftest OK');
