import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/**
 * 트랜잭션으로 나눈 쓰기 하나(2026-12-11 COACH-AUDIT-FIX 11) — 읽기 · 계산 · 검사는 이것을 만들기 전에(트랜잭션 밖) 끝내고,
 *   write(tx): 받은 tx 하나로만 쓴다(커밋 때 맞아야 하는 다시 보기도 tx 로). 공유 Prisma · 다른 서버 동작 · 캐시 · 화면 다시 그리기는 부르지 않는다.
 *   after(): 커밋된 뒤에만 — 화면 다시 그리기 같은 트랜잭션 밖 일.
 * 코치 카드(lib/coach/card-ops.ts)는 제 잠금 · 동의 울타리 트랜잭션 안에서 write 를 부르고, 손으로 쓰는 길(앱 · 웹 서버 동작)은 runTxOp 로
 * 제 트랜잭션 하나에서 부른다 — 두 길이 같은 쓰기를 쓴다.
 */
export type TxOp<R> = {
  write: (tx: Prisma.TransactionClient) => Promise<R>;
  after: () => Promise<void>;
};

/** 결과가 오류인가 — 서버 동작들의 결과 모양({ error } · { ok: false, error })을 하나로 본다 */
export const isErrorResult = (r: unknown): boolean => !!r && typeof r === 'object' && typeof (r as { error?: unknown }).error === 'string';

/** 할 일이 없는 쓰기(예: 다시 짤 일정이 없음) */
export const NOTHING_TO_WRITE: TxOp<{ ok: true }> = { write: async () => ({ ok: true }), after: async () => {} };

/** 카드 울타리와 같은 기다림 · 제한 시간 */
export const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 } as const;

/**
 * 손으로 쓰는 길 — 같은 쓰기를 제 트랜잭션 하나로. 오류 결과면 그 쓰기를 되돌리고(쓰다 만 것이 남지 않게) 결과는 그대로 돌려준다.
 * 됐으면 커밋 뒤 after.
 */
export async function runTxOp<R>(op: TxOp<R>, failed: (r: R) => boolean = isErrorResult): Promise<R> {
  class Rollback extends Error {
    out: R;
    constructor(out: R) {
      super('rollback');
      this.out = out;
    }
  }
  const r = await prisma
    .$transaction(async (tx) => {
      const out = await op.write(tx);
      if (failed(out)) throw new Rollback(out);
      return out;
    }, TX_OPTIONS)
    .catch((e: unknown) => {
      if (e instanceof Rollback) return e.out;
      throw e;
    });
  if (!failed(r)) await op.after();
  return r;
}
