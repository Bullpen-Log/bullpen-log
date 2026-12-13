import assert from 'node:assert/strict';
import { instructionMethod } from '../native/src/lib/instruction-blocks.ts';
import { exerciseEdits } from '../native/src/library/exercise-copy-data.ts';
import { exerciseCopy } from '../native/src/library/exercise-copy.ts';

const amounts = (s: string) => s.match(/\d+(?:[.~\/]\d+)*(?:kg|회|세트|초|도|분|번|개|km|일|m|cm)?/g) ?? [];
let count = 0;
for (const [id, edits] of Object.entries(exerciseEdits)) {
  const original = Array.from({ length: edits[edits.length - 1][0] + 1 }, () => '유지할 동작입니다.');
  const expected = original.slice();
  let last = -1;
  for (const [index, before, after] of edits) {
    assert.ok(index > last && before !== after, id);
    assert.deepEqual(amounts(after), amounts(before), before);
    assert.doesNotMatch(after, /undefined|세요\.|진행합니다|어깨뼈[을이은]|아래팔으로/);
    if (/통증|아프/.test(before)) assert.match(after, /통증|아프/);
    if (/멈추|멈춥|끝내/.test(before)) assert.match(after, /멈추|멈춥|끝내|끝냅|멈춘/);
    last = index;
    original[index] = before;
    expected[index] = after;
    count++;
  }
  for (const sep of ['\n', '\r\n']) {
    const render = (steps: string[]) => [
      '■ 어떤 운동인가', '원문', '', '■ 이렇게 하세요',
      ...steps.map((s, i) => (i % 2 ? '· ' : (i + 1) + '. ') + s),
      '', '■ 주의사항', '· 통증이 있으면 멈춥니다.', '■ 중단 기준', '원래 기준',
    ].join(sep);
    const source = render(original);
    const shown = exerciseCopy(id, source);
    assert.equal(shown, render(expected));
    assert.deepEqual(instructionMethod(shown).map(l => l.text), expected);
    assert.equal(exerciseCopy('other', source), source);
    assert.equal(exerciseCopy(id, shown), shown);
    const changed = source.replace(original[last], '관리자가 바꾼 문장입니다.');
    assert.equal(exerciseCopy(id, changed), changed);
    const caution = source.replace('■ 이렇게 하세요', '■ 주의사항');
    assert.equal(exerciseCopy(id, caution), caution);
  }
}
console.log('Exercise copy OK', Object.keys(exerciseEdits).length, 'exercises,', count, 'steps');
