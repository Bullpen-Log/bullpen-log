/** node --import ./scripts/alias-register.mjs scripts/throwing-copy-selftest.mts */
import assert from 'node:assert/strict';
import { MECHANICS_LEVELS, levelSession, SESSIONS_PER_LEVEL } from '@/lib/mechanics/levels';
import { THROWING_PROGRAMS } from '@/lib/mechanics/throwing-catalog';
import { LEVEL_CAPTIONS, programCopy } from '../native/src/pitch/program-copy.ts';

const keys = [...MECHANICS_LEVELS.map(l => l.key), ...THROWING_PROGRAMS.map(p => p.id)];
const all = keys.map(programCopy);
assert.equal(new Set(all.map(p => p.overview)).size, keys.length);
assert.equal(new Set(all.map(p => p.tip)).size, keys.length);
for (const [index, entry] of all.entries()) {
  assert.equal(new Set(entry.types.map(type => type.title)).size, 3, keys[index]);
  for (const line of [entry.overview, entry.audience, entry.tip, ...entry.types.map(type => type.body)]) {
    assert.ok(line.trim().length > 0 && line.length < 110, line);
    assert.doesNotMatch(line, /요[.!]|[.] |\d+\s*(kg|구|mph|km\/h)|보장|무조건/i);
  }
}
for (const level of MECHANICS_LEVELS) {
  const drills = Array.from({length: SESSIONS_PER_LEVEL}, (_, i) => levelSession(level.key, i)!.titles).flat();
  const examples = programCopy(level.key).types.map(t => t.body);
  for (const text of examples) assert.ok(drills.some(drill => text.includes(drill)), text);
}
for (const p of THROWING_PROGRAMS.filter(p => p.gate.adult)) {
  assert.match(programCopy(p.id).audience, /만 18세 이상/);
  assert.match(programCopy(p.id).audience, /코치/);
}
assert.match(programCopy('in-season-reliever').overview, /하나/);
assert.match(programCopy('in-season-starter').overview, /등판 간격/);
assert.match(programCopy('count-command-bullpen').overview, /한 번/);
assert.match(programCopy('first-outing-ramp').audience, /15세/);
assert.match(programCopy('youth-preseason').audience, /9~18세/);
assert.throws(() => programCopy('__proto__'), RangeError);


const preview = await import('../native/src/pitch/program-preview.ts');
for (const l of MECHANICS_LEVELS) {
  assert.doesNotMatch(preview.programShareText(l.key), /요\s*$/);
}
for (const program of THROWING_PROGRAMS) {
  for (const variant of program.variants ?? []) {
    const label = preview.variantCaption(variant);
    assert.equal(label, variant.label === variant.length ? variant.label : variant.label + ' · ' + variant.length);
  }
}

const { THROWING_COMMON, THROWING_CONFIRM_TEXT } = await import('@/lib/mechanics/throwing-catalog');
function checkTone(value: unknown): void {
  if (typeof value === 'string') {
    for (const sentence of value.split(/[.\n]/)) {
      if (/[가-힣]다$/.test(sentence) && !sentence.endsWith('날마다')) assert.match(sentence, /니다$/, sentence);
      assert.doesNotMatch(sentence, /(해|어|아|워|세|봐|져|겨|려|춰|돼|가|예|에|보)요$/);
    }
  } else if (value && typeof value === 'object') Object.values(value).forEach(checkTone);
}
checkTone([LEVEL_CAPTIONS, all, THROWING_COMMON, THROWING_CONFIRM_TEXT, THROWING_PROGRAMS, MECHANICS_LEVELS.map(preview.levelSchedule)]);
for (const p of THROWING_PROGRAMS) checkTone(preview.previewSchedule(p, null));
console.log('Copy verified for ' + keys.length + ' programs, ' + all.flatMap(x => x.types).length + ' training cards.');
