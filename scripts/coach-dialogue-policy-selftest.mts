// No model, database or external service. Synthetic tokens ensure the policy
// has no dependency on substrings or an implicit default language.
import assert from 'node:assert/strict';
import { COACH_LOCALES, coachLocaleOf } from '@/lib/coach/locale';
import { createPitchPolicy, type Line, type Scene } from '@/lib/coach/pitch-grounding';
import { guardPitchReply, pitchCountDecision, type CoachAiPitchPlan } from '@/lib/coach/dialogue/pitch-count';
import { turnGuide, turnHints } from '@/lib/coach/turn-guide';
import { dialogueScenarios } from './coach-dialogue-scenarios.mts';

const ko = turnGuide('ko');
assert.ok(ko);
const scenarios = dialogueScenarios('ko');
assert.equal(scenarios.length, 20);
for (const locale of COACH_LOCALES) {
  const cases = dialogueScenarios(locale);
  const shared = ({ id, logs, coach, speech, opening, openingCriterion, expected, criterion }: typeof scenarios[number]) =>
    ({ id, logs, coach, speech, opening, openingCriterion, expected, criterion });
  assert.deepEqual(cases.map(shared), scenarios.map(shared));
  assert.equal(new Set(cases.map(s => s.id)).size, cases.length);
  for (const s of cases) {
    assert.ok(s.questions.every(q => q.trim().length > 0));
    if (locale !== 'ko') assert.ok(s.questions.every(q => !/[가-힣]/.test(q)), s.id);
    if (s.expected === 'recordedTotal') assert.equal(s.logs.reduce((n, [, , count]) => n + count, 0), 41);
  }
}
assert.equal(turnGuide('en'), null);
assert.equal(turnGuide('ja'), null);
assert.equal(coachLocaleOf('en-US'), 'en');
assert.equal(coachLocaleOf('ja_JP'), 'ja');

const history = (text: string): Line => ({ role: 'user', text });
const access = { user: { role: null }, caps: new Set(['memory']), stage: 'released' as const };
const context = {
  access, anyRecord: true, rememberRequested: false,
  hasPendingEdit: async (): Promise<boolean> => assert.fail('unnecessary edit read'),
  memoryEnabled: async (): Promise<boolean> => assert.fail('unnecessary memory read'),
};
const privateTurn = await turnHints(ko, '팔꿈치가 아파요. 기억해 주세요.', [], { ...context, rememberRequested: true });
assert.equal(privateTurn.topic, undefined);
assert.ok(privateTurn.hints.includes(ko.messages.privateHealth));
assert.ok(!privateTurn.hints.includes(ko.messages.memoryOff));
const pref = await turnHints(ko, '평소에 뭘 좋아한다고 했어?', [], { ...context, memoryEnabled: async () => false });
assert.ok(pref.hints.includes(ko.messages.memoryOff));
const edit = await turnHints(ko, '기록에 반영됐어?', [], { ...context, hasPendingEdit: async () => true });
assert.ok(edit.hints.includes(ko.messages.pending));
const missing = await turnHints(ko, '구속이 올랐나?', [], { ...context, anyRecord: false });
assert.ok(missing.hints.includes(ko.missingRecordHint('구속이 올랐나?')));

function fact(day: string, kind: string, order = '', result = ''): Scene {
  return { day, order, kinds: [kind], results: result ? [result] : [] };
}
const dictionary: Record<string, Scene> = {
  A: fact('d1', 'k1', 'p1', 'r1'), B: fact('d2', 'k2', 'p2', 'r2'),
  C: fact('d1', 'k3'), D: fact('d1', 'k2'), E: fact('d1', 'k1', 'p1', 'r2'),
  F: fact('d2', 'group'), G: { ...fact('d1', 'k1'), kinds: ['k1', 'k3'] },
};
const policy = createPitchPolicy({
  question: q => q,
  observations: token => {
    if (token === '-') return [{ day: '', remove: ['k1'], inheritCorrectionDay: true,
      facts: [{ kinds: ['k3'], order: '', results: [] }] }];
    const { day, ...entry } = dictionary[token];
    return [{ day, facts: [entry] }];
  },
  claims: (_q, _brief, reply) => [dictionary[reply]],
  exclusive: () => ({ day: 'd1', kind: 'k1' }),
  includesKind: (group, kind) => group === 'group' && kind === 'k2',
  replySignals: () => ({ deniesOrder: false, order: '', asked: [], asksToThrow: false }),
  painSignals: (last, q, reply) => ({
    current: q === 'P', previous: last === 'P', followUp: q === '?', resolved: q === 'R',
    permission: reply === 'yes', assertsOnset: false, asksWhen: q === '?',
  }),
  painMessage: when => when ? 'unknown' : 'stop',
  sceneInstruction: () => '', sceneFallback: () => '', heardOnly: s => s,
  isSceneRead: () => false, sourcePrefix: '', rewrite: () => '',
});
const coach: Line = { role: 'coach', text: 'C' };
const pair = policy.pitchGrounding([history('A'), coach], 'B');
assert.equal(pair?.exclusive, 'k1');
for (const id of ['A', 'B', 'F']) assert.equal(policy.unsupportedScene(pair, id), false, id);
for (const id of ['C', 'D', 'E', 'G']) assert.equal(policy.unsupportedScene(pair, id), true, id);
const sameDay = policy.pitchGrounding([history('A')], 'C');
assert.equal(policy.unsupportedScene(sameDay, 'G'), false);
assert.equal(sameDay?.exclusive, '');
const corrected = policy.pitchGrounding([history('A'), history('B')], '-');
assert.equal(policy.unsupportedScene(corrected, 'A'), true);
assert.equal(policy.unsupportedScene(corrected, 'C'), false);
const stale = policy.pitchGrounding([history('A'), ...Array<Line>(8).fill(history('B'))], 'B');
assert.equal(policy.unsupportedScene(stale, 'A'), true);
assert.equal(policy.pitchPainGuard([history('P'), coach], '?', 'yes', false, false), 'unknown');
assert.equal(policy.pitchPainGuard([history('P')], 'R', 'yes', true, false), null);
assert.equal(policy.pitchPainGuard([], 'P', '', true, false), 'stop');
assert.equal(policy.pitchPainGuard([], 'P', '', false, false), null);
const plan: CoachAiPitchPlan = {
  throwing: true, min: 20, max: 40, minIntensity: 3, maxIntensity: 6,
  cap: 35, stop: null, outing: 'bullpen', reason: 'test',
};
assert.deepEqual(pitchCountDecision(plan, max => {
  assert.equal(max, 35);
  return ['cap', 'over'];
}), { kind: 'range', min: 20, max: 35 });
assert.deepEqual(pitchCountDecision(plan, () => ['cap']), { kind: 'cap', max: 35 });
assert.deepEqual(pitchCountDecision('no-consent', max => {
  assert.equal(max, 0);
  return ['over'];
}), { kind: 'noConsent' });
assert.deepEqual(pitchCountDecision({ ...plan, max: null }, () => ['over']), { kind: 'game', cap: 35 });
assert.deepEqual(pitchCountDecision({ ...plan, stop: 'STOP' }, () => ['over']), { kind: 'notToday', reason: 'STOP' });
const over = ['오늘 60구 던져요.', 'Throw 60 pitches today.', '今日は60球投げてください。'];
const past = ['어제 60구 던졌어요.', 'I threw 60 pitches yesterday.', '昨日は60球投げました。'];
for (const locale of COACH_LOCALES) {
  for (const speech of ['casual', 'polite'] as const) {
    const responses = over.map(reply => guardPitchReply(reply, plan, speech, locale));
    assert.equal(new Set(responses).size, 1);
    assert.match(responses[0] ?? '', /20.*35/);
    for (const reply of past) assert.equal(guardPitchReply(reply, plan, speech, locale), null);
  }
}
console.log('PASS shared policy, localized fixtures, source boundaries, corrections and privacy');
