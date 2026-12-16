/** Admin-maintained hold list. Remove an ID and deploy to restore the drill. */
const HELD_DRILL_IDS = new Set([
  '4fceea7b-3a12-4395-a130-a8f15f79acfb', // 레터럴 힌지 바운드
  '0dbd7386-80a6-40e5-b64e-3826619ee6d4', // 헤비 메디신볼 힌지 토스 (큰 공)
  '72ed979c-69bf-44f6-9c80-42309969a4d1', // 레터럴 힌지 풋 스톰프
  '758d684f-8c79-4e2c-8133-bf479ea4be45', // 레터럴 맥스뎁스 힌지
]);

export function isHeldDrill(id: string): boolean {
  return HELD_DRILL_IDS.has(id);
}
