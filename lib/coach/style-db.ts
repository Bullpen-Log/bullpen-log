/**
 * 계정 코치 설정 읽기 · 저장(2026-12-09, lib/coach/style.ts 의 순수 규칙을 DB 에). DB 손잡이를 받는다(서버 동작은 prisma · 잠금 트랜잭션, 시험은 PGlite).
 * 저장은 바꾸는 칸만 — 부르는 쪽이 사용자 잠금(lib/coach/threads.ts lockCoachChat) 안에서 부르므로 다른 기기가 동시에 바꾼 다른 칸을 덮지 않는다.
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import { applyStylePatch, readCoachStyle, styleJson, type CoachStyle, type StylePatch } from '@/lib/coach/style';

type Db = Prisma.TransactionClient | PrismaClient;

/** 그 사람의 코치 설정 — 프로필이 없거나 비었으면 기본값(AI 코치 · 존댓말) */
export async function loadStyle(db: Db, userId: string): Promise<CoachStyle> {
  const p = await db.coachProfile.findUnique({ where: { userId }, select: { style: true } });
  return readCoachStyle(p?.style);
}

/** 바꾸기 하나를 저장하고 저장된 값을 돌려준다. 코치 프로필이 없으면 만들지 않고 던진다 */
export async function saveStylePatch(db: Db, userId: string, patch: StylePatch): Promise<CoachStyle> {
  const p = await db.coachProfile.findUnique({ where: { userId }, select: { style: true } });
  if (!p) throw new Error('coach profile missing');
  const next = applyStylePatch(readCoachStyle(p.style), patch);
  await db.coachProfile.update({ where: { userId }, data: { style: styleJson(next) } });
  return next;
}
