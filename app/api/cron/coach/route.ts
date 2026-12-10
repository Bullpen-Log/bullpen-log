import { handleCoachCron } from '@/lib/coach/proactive-cron';

/**
 * 코치가 먼저 보내는 시간 알림 — 10분마다(vercel.json crons). Vercel 이 `Authorization: Bearer <CRON_SECRET>` 를 붙여 부른다.
 * CRON_SECRET 이 없거나 머리가 다르면 401 이다. 멈춘 보내기 정리 · 만료 · 알림을 켠 계정의 후보 정하기 · 보낼 때가 온 줄 보내기만 한다(lib/coach/proactive-cron.ts).
 * 생성 AI 를 부르지 않는다. COACH_NUDGE_SHADOW=1 이면 정하고 판정만 장부에 남기고 알림함 · 푸시는 만들지 않는다.
 */
export const dynamic = 'force-dynamic';
/* 정하기는 40초 예산 안에서(lib/coach/proactive-cron.ts appCoachCronRuntime budgetMs) — 보내기 · 정리까지 넉넉하게 */
export const maxDuration = 60;

export function GET(req: Request) {
  return handleCoachCron(req, process.env.CRON_SECRET);
}
