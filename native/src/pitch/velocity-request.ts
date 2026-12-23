/**
 * 16주 일정 쓰기의 요청 id(VELO-16W-01) — 응답을 잃은 뒤 다시 누르는 두 경우를 가른다. 순수(시험: scripts/throwing-velo-ui-test.mjs).
 *   같은 값   같은 id 를 다시 보낸다 — 서버가 이미 처리했으면 한 번만 남는다
 *   고친 값   새 id 를 보낸다 — 같은 id 면 서버가 '이미 처리함'으로 답해 고친 값이 조용히 사라진다.
 *             앞 요청이 처리됐으면 서버가 판(rev)이 달라졌다고 거절하고, 화면은 저장된 값을 다시 읽어 보인다(unsure)
 */
export function createRequestIds(newId: () => string) {
  const kept = new Map<string, { rid: string; body: string; unsure: boolean }>();
  return {
    take(key: string, input: Readonly<Record<string, unknown>>): { rid: string; unsure: boolean } {
      /* 판(rev)은 화면을 다시 읽으면 바뀐다 — 값이 같은지에는 넣지 않는다 */
      const body = JSON.stringify({ ...input, rev: null });
      const was = kept.get(key);
      const now = was?.body === body ? was : { rid: newId(), body, unsure: !!was };
      kept.set(key, now);
      return { rid: now.rid, unsure: now.unsure };
    },
    /** 서버가 답했다(성공 · 거절 모두) */
    settle(key: string) {
      kept.delete(key);
    },
  };
}
