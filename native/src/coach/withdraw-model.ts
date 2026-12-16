import { reviseCueOf, withdrawsOf } from '@/lib/coach/intent';

/**
 * 거둔 제안(COACH-V2-5000-R2 P0) — 순수 파일(시험: scripts/native-coach-v2-confirm-selftest.mts).
 * "하지 마"라고 한 순간 그 카드의 단추를 닫고, 서버가 확인할 때까지 이 폰에 번호만 남긴다(글 · 값은 남기지 않는다). 답이 유실되거나 앱을 껐다 켜도 단추가 다시
 * 살아나지 않고, 연결되면 서버에 취소를 다시 부탁한다. 서버가 이미 저장된 카드라고 하면 저장됐다고 보인다(취소됐다고 하지 않는다).
 */
export type Withdrawn = { m: string; c: string; at: number };
export type Settled = { m: string; c: string; state: 'cancelled' | 'applied' | 'missing' };
/** 바꾸기 카드는 길어야 하루 산다(lib/coach/confirm.ts) — 그 뒤에는 서버가 먼저 막는다 */
const KEEP_MS = 2 * 86_400_000;
const MAX = 60;
export const keyOf = (x: { m: string; c: string }) => `${x.m}/${x.c}`;

type Closable = { id: string; done?: boolean; end?: string; open?: unknown; changes?: unknown };
/** 이 카드가 닫히나 — 고치기 · 되돌리기는 늘, 다른 바꾸기는 거두는 말 바로 앞 답의 것만. 화면 열기는 바꾸는 것이 없어 그대로 */
export const closesOnSaid = (k: { done?: boolean; end?: string; open?: unknown; changes?: unknown }, withdrawnLast: boolean): boolean => !k.done && !k.end && (!!k.changes || (withdrawnLast && !k.open));
/** 이 말로 닫히는 카드 — 서버(lib/coach/proposals.ts endBoundCards)와 같은 규칙: 고치기 · 되돌리기는 모두, 거두는 말이면 바로 앞 답의 다른 바꾸기까지 */
export function withdrawTargets(messages: readonly { id: string; role: string; cards: readonly Closable[] }[], said: string): { m: string; c: string }[] {
  const withdrawn = withdrawsOf(said);
  if (!withdrawn && !reviseCueOf(said)) return [];
  const last = messages.findLast((m) => m.role === 'coach');
  return messages.flatMap((m) => m.cards.filter((k) => closesOnSaid(k, withdrawn && m === last)).map((k) => ({ m: m.id, c: k.id })));
}

export function markWithdrawn(list: readonly Withdrawn[], add: readonly { m: string; c: string }[], now: number): Withdrawn[] {
  const have = new Set(list.map(keyOf));
  return [...list, ...add.filter((x) => !have.has(keyOf(x))).map((x) => ({ m: x.m, c: x.c, at: now }))].slice(-MAX);
}
/** 폰에 남은 값 읽기 — 모양이 다르거나 오래된 줄은 버린다 */
export function readWithdrawn(raw: unknown, now: number): Withdrawn[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const r = x as Partial<Withdrawn> | null;
    return r && typeof r === 'object' && typeof r.m === 'string' && typeof r.c === 'string' && typeof r.at === 'number' && now - r.at < KEEP_MS ? [{ m: r.m, c: r.c, at: r.at }] : [];
  }).slice(-MAX);
}

/** 서버에 하나씩 취소를 부탁한다 — 답이 없으면(끊김) 거기서 멈추고 나머지를 남긴다 */
export async function reconcile(list: readonly Withdrawn[], cancel: (m: string, c: string) => Promise<unknown>): Promise<{ left: Withdrawn[]; settled: Settled[] }> {
  const left: Withdrawn[] = [];
  const settled: Settled[] = [];
  for (const [i, x] of list.entries()) {
    const r = (await cancel(x.m, x.c)) as { ok?: unknown; code?: unknown } | null;
    if (!r || typeof r !== 'object') return { left: [...left, ...list.slice(i)], settled };
    const state = r.ok === true ? 'cancelled' : r.code === 'applied' ? 'applied' : r.code === 'missing' ? 'missing' : null;
    if (state) settled.push({ m: x.m, c: x.c, state });
    else left.push(x);
  }
  return { left, settled };
}
