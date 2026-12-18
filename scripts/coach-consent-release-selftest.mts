/** 웹 빌드와 iOS OTA 앞에서 운영 계정이나 비밀값 없이 실행한다. */
import assert from 'node:assert/strict';
import type { ConsentRecord } from '@/lib/analysis-consent';
import { coachAiConsentCopy, coachAiConsentOf, coachAiGrantId } from '@/lib/coach/ai-consent';

// 실제 배포된 동의문 버전. 운영 코드에서 가져오면 실수로 버전을 올려도 둘 다 바뀌어 검사가 통과한다.
// 전송 항목·목적·보관 등 동의 범위가 바뀐 배포에서만 검수한 새 버전으로 함께 고친다.
const publishedPolicyVersion = '2026-12-18';
const locales = ['ko', 'en', 'ja'] as const;
const grantedAt = new Date('2026-12-18T00:00:00Z');
const active = (version: string): ConsentRecord => ({ id: 'saved-consent', version, source: 'first_use', agreedAt: grantedAt, revokedAt: null });

for (const displayLocale of locales) {
  assert.equal(coachAiConsentCopy(displayLocale).version, publishedPolicyVersion, '동의문 내용이 그대로인 배포에서는 운영 동의문 버전을 유지해야 합니다.');
}

for (const version of [publishedPolicyVersion, ...locales.map((locale) => `${publishedPolicyVersion}/${locale}`)]) {
  const saved = active(version);
  assert.equal(coachAiGrantId([saved]), saved.id, `같은 동의문에 저장된 동의를 다시 인정해야 합니다 (${version}).`);
  const state = coachAiConsentOf([saved]);
  assert.equal(state.valid, true);
  assert.equal(state.outdated, false);
  assert.equal(state.current?.agreedAt, grantedAt.toISOString());
}

assert.equal(coachAiGrantId([]), null);
assert.equal(coachAiConsentOf([]).valid, false);
const old = active('2026-12-11/ko');
assert.notEqual(old.version.split('/')[0], publishedPolicyVersion);
assert.equal(coachAiGrantId([old]), null);
assert.equal(coachAiConsentOf([old]).outdated, true);
const revoked = { ...active(`${publishedPolicyVersion}/ko`), revokedAt: new Date('2026-12-19T00:00:00Z') };
assert.equal(coachAiGrantId([revoked]), null);
assert.equal(coachAiConsentOf([revoked]).valid, false);
assert.equal(coachAiConsentOf([revoked]).outdated, false);
console.log('AI 코치 동의문 버전 · 기존 동의 유지 · 이전 버전과 철회 처리 통과');
