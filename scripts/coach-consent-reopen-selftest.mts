/** 현재 서버의 대화 진입 경로를 격리 DB에서 확인한다. 운영 DB와 실제 AI는 사용하지 않는다. */
import assert from 'node:assert/strict';
import { COACH_AI_CONSENT_V } from '@/lib/coach/ai-consent';

// 배포 빌드의 NODE_ENV를 그대로 받더라도 이 검사의 격리 실행기에만 test를 사용한다.
Object.assign(process.env, { NODE_ENV: 'test' });
const H = await import('./coach-v2-harness.mts');

const account = await H.seedAthlete();
const where = { userId: account, purpose: 'coachAi' };
const active = () => H.raw.analysisConsent.findMany({
  where: { ...where, revokedAt: null },
  orderBy: { id: 'asc' },
  select: { id: true, version: true, agreedAt: true },
});

async function openCoach(lang: string, expected: { consented: boolean; renewal: boolean }) {
  await H.inLang(lang, async () => {
    const list = await H.A.loadCoachThreads();
    assert.equal(list.ok, true);
    assert.equal(list.consented, expected.consented, '코치 입구에 표시할 동의 상태');
    assert.equal(list.renewalPending, expected.renewal);
    assert.equal(list.consent.version, COACH_AI_CONSENT_V);
    const chat = await H.A.loadCoachThread(list.mainId);
    assert.equal(chat.ok, true);
    assert.equal(chat.consented, expected.consented, '메인 대화에 표시할 동의 상태');
  });
}

try {
  await H.raw.analysisConsent.deleteMany({ where });
  await openCoach('ko', { consented: false, renewal: false });
  assert.deepEqual(await H.inLang('ko', () => H.A.agreeCoachAi(COACH_AI_CONSENT_V, 'ko')), { ok: true });
  const saved = await active();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].version, `${COACH_AI_CONSENT_V}/ko`);

  // 캐시나 앱 언어가 바뀌어도 대화 목록·메인 대화가 같은 계정의 서버 기록을 다시 읽는다.
  for (const lang of ['ko', 'en', 'ja', 'ko']) {
    await H.asUser(account);
    await openCoach(lang, { consented: true, renewal: false });
  }
  assert.deepEqual(await H.inLang('ja', () => H.A.agreeCoachAi(COACH_AI_CONSENT_V, 'ja')), { ok: true });
  assert.deepEqual(await active(), saved, '다시 열거나 같은 동의 요청을 재시도해도 새 동의 기록을 만들지 않는다.');

  await H.raw.analysisConsent.updateMany({ where, data: { version: '2026-12-11/ko' } });
  await openCoach('ko', { consented: false, renewal: true });
  assert.deepEqual(await H.inLang('ko', () => H.A.revokeCoachAi()), { ok: true });
  await openCoach('ko', { consented: false, renewal: false });
  assert.equal((await active()).length, 0);
  console.log('AI 코치 계정 동의 저장 · 언어 변경 후 다시 열기 · 재시도 · 이전 동의문 · 철회 검사 통과');
} finally {
  await H.closeDb();
}

// 다른 코치 DB 검사와 같이 연결을 정리한 후 성공 코드로 끝낸다.
process.exit(0);
