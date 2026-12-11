/**
 * 계정 코치 설정 읽기 · 저장(2026-12-09, lib/coach/style.ts 의 순수 규칙을 DB 에). DB 손잡이를 받는다(서버 동작은 prisma · 잠금 트랜잭션, 시험은 PGlite).
 * 저장은 바꾸는 칸만 — 부르는 쪽이 사용자 잠금(lib/coach/threads.ts lockCoachChat) 안에서 부르므로 다른 기기가 동시에 바꾼 다른 칸을 덮지 않는다.
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import { applyStylePatch, readCoachStyle, styleJson, type CoachStyle, type StylePatch } from '@/lib/coach/style';
import { readNotifyPrefs, withLocale } from '@/lib/coach/notify-prefs';
import type { CoachLocale } from '@/lib/coach/locale';

type Db = Prisma.TransactionClient | PrismaClient;

/** 그 사람의 코치 설정 — 프로필이 없거나 비었으면 기본값(AI 코치 · 존댓말) */
export async function loadStyle(db: Db, userId: string): Promise<CoachStyle> {
  const p = await db.coachProfile.findUnique({ where: { userId }, select: { style: true } });
  return readCoachStyle(p?.style);
}

/**
 * 바꾸기 하나를 저장하고 저장된 값을 돌려준다. 코치 프로필이 없으면 만들지 않고 던진다.
 * now — 거친 코칭 경고에 동의한 시각(toughAck.at, 2026-12-11). 서버 시계로 넘긴다.
 */
export async function saveStylePatch(db: Db, userId: string, patch: StylePatch, now?: string): Promise<CoachStyle> {
  const p = await db.coachProfile.findUnique({ where: { userId }, select: { style: true } });
  if (!p) throw new Error('coach profile missing');
  const next = applyStylePatch(readCoachStyle(p.style), patch, now);
  await db.coachProfile.update({ where: { userId }, data: { style: styleJson(next) } });
  return next;
}

/** 말투 설정과 알림 설정(남긴 언어)을 한 번에 — 보내기 · 열기가 이 마디의 스냅숏을 정할 때(2026-12-11) */
export async function loadVoice(db: Db, userId: string): Promise<{ style: CoachStyle; notify: unknown }> {
  const p = await db.coachProfile.findUnique({ where: { userId }, select: { style: true, notify: true } });
  return { style: readCoachStyle(p?.style), notify: p?.notify ?? null };
}

/**
 * 앱 언어를 계정에 남긴다(앱 밖 알림 · 다음 기본값용, 2026-12-11) — 바뀌었을 때만 쓴다. 부르는 쪽이 사용자 잠금(lockCoachChat) 안에서 부른다
 * (알림 설정 저장과 같은 잠금 — 다른 칸을 덮지 않게 잠금 안에서 다시 읽는다). 프로필이 없으면 아무것도 안 한다.
 */
export async function rememberLocale(db: Db, userId: string, locale: CoachLocale): Promise<boolean> {
  const p = await db.coachProfile.findUnique({ where: { userId }, select: { notify: true } });
  if (!p) return false;
  const next = withLocale(p.notify, locale);
  if (!next) return false;
  await db.coachProfile.update({ where: { userId }, data: { notify: next } });
  return true;
}

/** 저장된 알림 설정의 언어(없으면 null) */
export const savedLocaleOf = (notify: unknown): CoachLocale | null => readNotifyPrefs(notify).locale;
