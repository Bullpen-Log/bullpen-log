/**
 * 비동기 작업을 시작한 계정(2026-12-11 COACH-AUDIT-FIX 14) — 코치 화면이 서버 답을 기다리는 동안 계정이 바뀌면(A → B) A 의 답을 B 의 것으로
 * 쓰지 않는다. 작업을 시작할 때 계정을 잡아 두고(from), 답이 온 뒤 지금 계정이 그대로일 때만(still) 언어 · 코치 · 화면 상태를 쓴다.
 * 로그아웃 중에 시작한 작업은 쓰지 않는다. 순수 — 계정을 읽는 함수만 받는다.
 */
export type OwnerGate = { readonly from: string | null; still(): boolean };

export function ownerGate(now: () => string | null): OwnerGate {
  const from = now();
  return { from, still: () => from !== null && now() === from };
}
