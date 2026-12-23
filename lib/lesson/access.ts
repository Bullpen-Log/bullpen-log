import 'server-only';
import type { Prisma } from '@prisma/client';
import { ageOn } from '@/lib/analysis-consent';
import { consentRecordsOf } from '@/lib/analysis-consent-store';
import { appNow } from '@/lib/clock';
import { aiKeyReady } from '@/lib/coach/ai';
import { COACH_AI_PURPOSE, coachAiGrantId } from '@/lib/coach/ai-consent';
import { aiGate, capUsdOf, type AiBlock, type AiGate } from '@/lib/coach/ai-gate';
import { coachPaid } from '@/lib/coach-access';
import type { getCurrentUser } from '@/lib/dal';
import { prisma } from '@/lib/prisma';
import { decideAccess } from '@/lib/release-access';
import { releaseStage } from '@/lib/release-gate';

/**
 * 레슨에서 AI 를 써도 되나 — 코치 대화와 같은 조건을 같은 차례로 본다(출시 단계 · 이용권 · 국외 이전 동의 · 만 14세 · 열쇠 · 월 상한 · 하루 80마디).
 * 마디 수와 값은 코치 대화와 함께 센다(CoachLog kind 'chat'). 막혀도 고민 · 동작을 직접 고르는 레슨은 그대로 쓴다.
 */
export type LessonUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
export type LessonWhy = AiBlock | 'locked' | 'paid' | 'busy' | 'outage' | 'bad';
export const LESSON_BLOCK_TEXT: Record<LessonWhy, string> = {
  locked: 'AI 질문은 아직 준비 중이에요.',
  paid: 'AI 코치를 이용하면 질문할 수 있어요.',
  consent: 'AI 대화에 동의하면 질문할 수 있어요.',
  age: 'AI 질문은 만 14세부터 쓸 수 있어요.',
  key: '지금은 AI 질문을 쓸 수 없어요.',
  off: '지금은 AI 질문을 쉬고 있어요.',
  budget: '이번 달 AI 질문을 모두 썼어요.',
  daily: '오늘 AI 질문을 모두 썼어요.',
  busy: '앞 질문에 답하고 있어요.',
  outage: '답을 받지 못했어요. 다시 보내 주세요.',
  bad: '질문을 다시 보내 주세요.',
};
/** 막힘을 풀 수 있는 화면(앱 주소) */
export const LESSON_BLOCK_TO: Partial<Record<LessonWhy, string>> = { paid: '/coach', consent: '/coach-settings' };

type Subject = Pick<LessonUser, 'role'> & { pilot?: boolean };
/** 레슨의 AI 질문이 열려 있나 — 드릴 목록(/library/mechanics)의 능력과 코치의 능력이 모두 있어야 한다. 직접 고르기는 드릴 목록의 능력만(lib/release-ops.ts) */
export const lessonOpen = (user: Subject) => (['library', 'analysis'] as const).every((cap) => decideAccess({ role: user.role, pilot: user.pilot }, cap, { stage: releaseStage() }).allowed);
export const lessonGrant = async (userId: string, db: Prisma.TransactionClient = prisma) => coachAiGrantId(await consentRecordsOf(userId, COACH_AI_PURPOSE, db));

/** 한국 날짜의 오늘 · 이번 달 시작 — 코치 대화의 창과 같다(app/actions/coach-chat.ts windowsOf) */
function windows() {
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  return { day: new Date(`${today}T00:00:00+09:00`), month: new Date(`${today.slice(0, 8)}01T00:00:00+09:00`) };
}
export async function lessonGate(user: LessonUser, reserveMicro: number, db: Prisma.TransactionClient = prisma): Promise<{ gate: AiGate; grantId: string | null }> {
  const w = windows();
  const [grantId, month, todayChats] = await Promise.all([
    lessonGrant(user.id, db),
    db.coachLog.aggregate({ where: { createdAt: { gte: w.month } }, _sum: { costMicro: true } }),
    db.coachLog.count({ where: { userId: user.id, kind: 'chat', createdAt: { gte: w.day } } }),
  ]);
  return {
    grantId,
    gate: aiGate('chat', {
      consent: grantId != null,
      age: ageOn(user.birthDate, appNow()),
      hasKey: aiKeyReady(),
      capUsd: capUsdOf(process.env.COACH_AI_MONTHLY_USD),
      monthCostMicro: month._sum.costMicro ?? 0,
      todayChats,
      reserveMicro,
    }),
  };
}

export type LessonAi = { ready: true; left: number } | { ready: false; why: LessonWhy; text: string; to: string | null };
const closed = (why: LessonWhy): LessonAi => ({ ready: false, why, text: LESSON_BLOCK_TEXT[why], to: LESSON_BLOCK_TO[why] ?? null });
export async function lessonAi(user: LessonUser, reserveMicro: number): Promise<LessonAi> {
  if (!lessonOpen(user)) return closed('locked');
  if (!(await coachPaid(user))) return closed('paid');
  const { gate } = await lessonGate(user, reserveMicro);
  return gate.ok ? { ready: true, left: gate.left } : closed(gate.why);
}
