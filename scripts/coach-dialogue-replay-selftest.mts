// Isolated PGlite + fixture provider. This checks routing and parity, not the quality of a model.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { COACH_LOCALES, type CoachLocale } from '@/lib/coach/locale';
import { dialogueScenarios } from './coach-dialogue-scenarios.mts';
import * as H from './coach-v2-harness.mts';

const replies = {
  ko: ['네가 알려 준 내용만 참고할게.', '말씀하신 내용만 참고할게요.'],
  en: ["I'll go by what you told me.", "I'll use what you told me."],
  ja: ['話してくれたことを参考にするね。', 'お話しいただいた内容を参考にします。'],
} as const;
async function run(locale: CoachLocale) {
  let turns = 0;
  for (const s of dialogueScenarios(locale)) {
    const id = await H.seedAthlete({ style: { coach: s.coach, speech: { [s.coach]: s.speech } } });
    for (const [back, type, count] of s.logs) await H.log(id, back, type, count);
    const thread = await H.mainOf(locale);
    const state = () => Promise.all([
      H.raw.coachWeek.findMany({ where: { userId: id }, select: { slots: true } }),
      H.raw.pitchLog.findMany({ where: { userId: id }, orderBy: { id: 'asc' }, select: { sessionType: true, pitchCount: true } }),
      H.raw.coachMemory.findMany({ where: { userId: id }, select: { text: true } }),
      H.raw.dailyTrainingSetup.count({ where: { userId: id } }),
    ]);
    const start = await state();
    for (const [i, text] of s.questions.entries()) {
      const fixture = replies[locale][Number(s.speech === 'polite')];
      H.provider.reset();
      H.provider.queue(H.say(fixture), H.say(fixture), H.say(fixture));
      const response = await H.sendTo(thread, text, { lang: locale });
      const reply = H.replyOf(response);
      const key = [locale, s.id, i + 1].join('/');
      assert.equal(reply, fixture, key);
      assert.equal(H.cardsOf(response).length, 0, key);
      assert.deepEqual(await state(), start, key);
      const request = H.sentToModel();
      assert.equal(H.provider.requests.length, 1, key);
      assert.ok(request.includes(text), key);
      if (locale !== 'ko') assert.ok(!request.includes('[개인 투구 장면]'), key);

      if (process.argv.includes('--snapshot')) {
        const hash = createHash('sha256').update(request).digest('hex');
        console.log(JSON.stringify([key, reply, H.provider.requests.length, hash]));
      }

      turns++;
    }
  }
  console.log('PASS dialogue routing', locale, turns);
}
try {
  for (const locale of COACH_LOCALES) await run(locale);
} finally { await H.closeDb(); }
process.exit(0);
