/** Synthetic report items. The tests exercise coach selection and phrasing, not the 3D engine. */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import { pitchRead, pitchAnswer, type PitchEvidence } from '@/lib/coach/pitch-evidence';
import { findNotes } from '@/lib/coach/notes';
import { trainingQuestion } from '@/lib/coach/training-decision';
import { REPORT_CRITERIA, REPORT_ELEMENT_LABEL, type ElementName } from '@/lib/pitch-3d/v2/report';

const opening = '상하체 분리';
const questions: Record<ElementName, string[]> = {
  '상하체 분리': [
    '앞어깨가 빨리 열려',
    '상체가 벌써 열렸어?',
    '착지 때 내 상체 열림 어때?',
    '내 몸통이 먼저 열리나?',
    '앞쪽 어깨가 너무 일찍 열려',
  ],
  브레이크: [
    '내 앞무릎 어때?',
    '앞다리가 무너져',
    '내 브레이크 판정',
    '내 앞다리 블록',
    '착지 뒤 내 앞쪽 무릎은?',
  ],
  드리프트: [
    '내 드리프트',
    '드리프트 판정',
    '내가 다리 들 때 골반 어때',
    '내 레그리프트 때 골반',
    '내 3D 드리프트',
  ],
  드롭: ['내 드롭', '드롭 어때', '내가 내딛을 때 골반은?', '디딜 때 골반 어땠어', '내 3D 드롭은?'],
  '몸통 회전': [
    '내 릴리스 때 몸통 기울기',
    '몸통 기울기 판정',
    '내 릴리스 시 상체 기울기',
    '몸통 기울기 어때?',
    '내 3D 몸통 기울기',
  ],
  스로잉: [
    '내 탑 포지션',
    '내 착지 때 손 높이',
    '착지 시 던지는 손 높이 어때',
    '탑포지션 판정',
    '내 3D 착지 때 던지는 손 높이',
  ],
};
type Row = PitchEvidence['items'][number];
const faults: Record<ElementName, Row['fault']> = {
  '상하체 분리': 'sep.openAtPlant',
  브레이크: 'block.soft',
  스로잉: 'arm.late',
  '몸통 회전': 'trunk.upright',
  드롭: 'drop.shallow',
  드리프트: 'drift.stuck',
};
const row = (element: ElementName, status: Row['status']): Row => ({
  element,
  status,
  measurement: {
    quality: status === 'unsure' ? 'low' : 'sufficient',
    validation: status === 'note' ? 'reference' : 'supported',
    applicability: 'supported',
    confidence: 90,
  },
  prescriptionEligible: status === 'improve',
  fault: status === 'improve' ? faults[element] : null,
});
let count = 0;
for (const element of Object.keys(questions) as ElementName[])
  for (const question of questions[element]) {
    const read = pitchRead(question);
    assert.deepEqual(read, { element }, question);
    if (element === opening) assert.equal(findNotes(question)[0]?.id, 'P02', question);
    for (const status of ['improve', 'good', 'edge', 'note', 'unsure', 'missing'] as const) {
      const result = pitchAnswer(
        read!,
        status === 'missing' ? null : { day: '2026-12-01', shot: true, items: [row(element, status)] },
        count % 2 === 0,
        false
      );
      assert.ok(result.includes(REPORT_ELEMENT_LABEL[element]), question);
      assert.match(
        result,
        {
          improve: /고칠 점/,
          good: /좋아요/,
          edge: /경계/,
          note: /참고용/,
          unsure: /판정이 어려워/,
          missing: /확인할 수 없/,
        }[status]
      );
      if (status !== 'improve') assert.doesNotMatch(result, /고칠 점|이미 열려|무너져|펴지지/);
      count++;
    }
  }
assert.equal(count, 180);
for (const q of [
  '앞어깨가 일찌감치 열려',
  '어깨선이 먼저 열렸어',
  '상체가 너무 빨리 돌아',
  '윗몸통이 일찍 열리는 이유',
  '어깨가 앞발 닿기 전에 열리면?',
  '착지 시 상체 열림',
  '상체가 일찍 열리면 어떻게 돼',
  '앞어깨가 먼저 돌면',
])
  assert.equal(findNotes(q)[0]?.id, 'P02', q);
assert.deepEqual(pitchRead('내 상체가 너무 빨리 돌아'), { clarify: 'timing' });
assert.equal(trainingQuestion('내 하체 부하가 뭐가 높아?'), true);
const knee = row('브레이크', 'improve');
knee.fault = 'block.collapse';
const collapse = pitchAnswer(
  { element: '브레이크' },
  { day: '2026-12-01', shot: false, items: [knee] },
  false,
  true
);
assert.match(collapse, /업로드.*\n.*무너져/);
assert.doesNotMatch(collapse, /촬영|펴지지/);
for (const blocked of ['low', 'invalid', 'unavailable', 'missing'] as const) {
  const item = row(opening, 'improve');
  item.measurement.quality = blocked;
  const text = pitchAnswer({ element: opening }, { day: null, shot: false, items: [item] }, false, false);
  assert.match(text, /판정이 어려워/);
  assert.doesNotMatch(text, /이미 열려|고칠 점/);
}

console.log('PASS 6 report items × 5 phrasings × 6 evidence states', count);
for (const q of [
  '앞어깨가 빨리 열리는 원리',
  '몸이 열리는 건 무슨 뜻이야?',
  '타격할 때 내 어깨가 열려',
  '앞어깨가 빨리 열려서 아파',
  '내 앞무릎 통증',
  '내 드롭 세트 어때?',
  '내가 앞다리 드릴 추가해 줘',
  '친구가 상체가 빨리 열려',
  '릴리스 때 내 몸통 회전 속도 비교해줘',
  '구속이 줄어서 공이 안 긁혀',
])
  assert.equal(pitchRead(q), null, q);
for (const q of ['문이 열린다', '몸통 회전', '어깨 외회전', '앞무릎이 펴져', '상하체 분리각'])
  assert.ok(!findNotes(q).some((n) => n.id === 'P02'), q);
for (const q of ['하체 부하가 뭐야?', '투구 부하의 원리가 뭐야?', '피로도란 무슨 뜻이야?'])
  assert.equal(trainingQuestion(q), false, q);
assert.equal(trainingQuestion('하체 부하가 높아'), true);
for (const [q, clarify] of [
  ['공이 안 긁혀', 'feel'],
  ['내 상하체 분리각 몇 도야?', 'angle'],
  ['내 회전 순서 어때?', 'timing'],
  ['어제 내 앞무릎은?', 'record'],
  ['내 앞무릎이랑 상체 열림 어때', 'which'],
])
  assert.deepEqual(pitchRead(q), { clarify }, q);

// Replace only storage and decoded report fixtures inside selected-record. Run actual chat actions.
const wrappers = {
  '@/lib/pitch-lab': `
 const fixtures=()=>globalThis.__pitchTest;
 const get=(uid,id)=>fixtures().get(uid)?.find(r=>r.reportId===id);
 export const loadReportSummaries=async uid=>fixtures().get(uid)??[];
 export const loadLabMetaRaw=async(uid,id)=>get(uid,id)?.meta;
 export const loadLabJob=async(uid,id)=>get(uid,id)?.job;
 export const loadV2Result=async(uid,id)=>get(uid,id)?.result;
 `,
  '@/lib/pitch-3d/v2/contract': 'export const readPitch3dV2Result = x=>x;',
  '@/lib/pitch-3d/v2/report': 'export const buildReport = x=>x;',
};
const loader = `
const wrappers=${JSON.stringify(wrappers)};
export async function resolve(specifier,ctx,next){
 if(ctx.parentURL?.endsWith('/lib/coach/selected-record.ts') && Object.hasOwn(wrappers,specifier)){
   const original=await next(specifier,ctx);
   const code='export * from '+JSON.stringify(original.url)+';\\n'+wrappers[specifier];
   return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(code)};
 }
 return next(specifier,ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(loader), import.meta.url);
const H = await import('./coach-v2-harness.mts');
const fixtures = new Map();
Object.assign(globalThis, { __pitchTest: fixtures });
function sample(back: number, status: Row['status']) {
  const jobId = randomUUID(),
    reportId = randomUUID(),
    capturedOn = H.day(back),
    finishedAt = capturedOn + 'T12:00:00Z';
  return {
    reportId,
    capturedOn,
    finishedAt,
    meta: { createdAt: finishedAt, files: { side: { at: finishedAt } } },
    job: {
      shownJobId: jobId,
      finishedAt,
      report: {
        jobId,
        v: 1,
        criteria: REPORT_CRITERIA,
        judged: true,
        coverage: { evaluated: 6, total: 6, reference: 0, unavailable: 0 },
      },
    },
    result: { ok: true, jobId, items: [row(opening, status), row('브레이크', 'improve')] },
    source: { kind: 'report', id: reportId, jobId },
  };
}
try {
  const a = await H.seedA();
  const latest = sample(1, 'unsure'),
    old = sample(4, 'improve');
  fixtures.set(a.id, [latest, old]);
  const before = await H.raw.coachWeek.findMany({ where: { userId: a.id } });
  async function ask(q: string, expected: RegExp, attach?: unknown, threadId = a.main) {
    H.provider.reset();
    H.provider.queue(H.say('판정 근거 없는 답변'));
    const sent = await H.inLang('ko', () =>
      H.A.sendCoachMessage(q, null, { threadId, newThread: false, requestId: randomUUID(), attach })
    );
    const text = H.replyOf(sent);
    console.log(q, text ?? sent);
    assert.match(text ?? '', expected);
    assert.equal(H.provider.requests.length, 0);
    assert.equal(H.cardsOf(sent).length, 0);
    return text!;
  }
  await ask('공이 안 긁혀', /구속.*제구.*구위/);
  await ask('내 상하체 분리각 몇 도야?', /등급이나 교정/);
  await ask('앞어깨가 빨리 열려', /판정이 어려워/);
  await ask('내 앞무릎은 어때?', /펴지지 않아/);
  const chosen = await ask('내 앞어깨가 빨리 열려?', /선택한.*\n.*이미 열려/, old.source);
  assert.ok(chosen.includes(old.capturedOn));
  await ask('앞어깨가 빨리 열려', /판정이 어려워/);
  const stale = await H.inLang('ko', () =>
    H.A.sendCoachMessage('내 앞무릎 어때?', null, {
      threadId: a.main,
      newThread: false,
      requestId: randomUUID(),
      attach: { ...old.source, jobId: randomUUID() },
    })
  );
  assert.ok('why' in stale && stale.why === 'source');
  latest.job.report.criteria = 'old';
  await ask('내 앞무릎 어때?', /확인할 수 없/);
  fixtures.set(a.id, [sample(400, 'improve')]);
  await ask('내 앞무릎 어때?', /확인할 수 없/);
  assert.deepEqual(await H.raw.coachWeek.findMany({ where: { userId: a.id } }), before);
  const b = await H.seedA();
  await ask('내 앞어깨가 빨리 열려', /확인할 수 없/, undefined, b.main);
  const cross = await H.inLang('ko', () =>
    H.A.sendCoachMessage('내 앞어깨가 빨리 열려?', null, {
      threadId: b.main,
      newThread: false,
      requestId: randomUUID(),
      attach: old.source,
    })
  );
  assert.ok('why' in cross && cross.why === 'source');
  console.log(
    'PASS read-only chat, selected vs latest, unavailable, no older fallback, no cross-account attachment'
  );
} finally {
  await H.closeDb();
}

// PGlite can set its own shutdown status. Only reached after every assertion and cleanup.
process.exit(0);
