import { NextResponse } from 'next/server';
import { appNow } from '@/lib/clock';
import { prisma } from '@/lib/prisma';
import { toDateKey } from '@/lib/pitch-stats';
import { weekdayOf } from '@/lib/coach/week';
import { sendWeeklyReviewNotices } from '@/lib/coach/notices';
import { sendGoalDayNudges, sendRecheckNudges } from '@/lib/coach/nudge-send';
import { pruneThreads } from '@/lib/coach/threads';
import { notifyMany } from '@/lib/notify';
import { coachCronAuthorized } from '@/lib/coach/proactive-cron';
import { providerBaseUrl } from '@/lib/coach/provider';

/**
 * 매일 18시(한국 = UTC 09:00) 정해진 시각 작업 — vercel.json crons(docs/designs/ai-coach.md 10-5). Vercel 이 `Authorization: Bearer <CRON_SECRET>` 를 붙여 부른다.
 * CRON_SECRET 이 없거나 머리가 다르면 401 — 밖에서 부를 수 없다(사용자가 Vercel 환경변수에 CRON_SECRET 을 넣어야 돈다).
 * 지금 하는 일: ① 코치 AI 대화 30일 지난 줄 · 30일 안 쓴 대화 지우기(U44) ② 일요일이면 코치 진행 중인 사람에게 주간 리뷰 알림 한 번
 *   (2026-12-11: 코치 시간 알림을 켠 계정은 /api/cron/coach 가 그 사람이 고른 요일 · 시각에 보낸다 — 여기서는 건너뛴다. 한 주 한 번은 같은 장부 열쇠로)
 * ⑤ 코치 AI 열쇠 검사(2026-12-09 — 열쇠가 무효가 되어 코치가 이틀 멈췄다): Anthropic 이 열쇠를 거절하면 대표관리자에게 알림.
 * ③ 정한 목표를 확인할 날 · 그 다음 날 코치가 먼저 한 번(자비스 3단계, lib/coach/nudge-send.ts) ④ 3D 를 다시 잴 때면 코치가 먼저 한 번.
 * (설계의 '만 14세 미만 7일 지나 지우기'는 보호자 동의 화면(B2 · B3)과 같이)
 */
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  /* 시간이 새지 않는 비교(2026-12-11 — 코치 알림 크론과 같은 검사) */
  if (!coachCronAuthorized(req.headers.get('authorization'), process.env.CRON_SECRET)) return new NextResponse('unauthorized', { status: 401 });
  const today = toDateKey(appNow());
  const oldChats = await prisma.coachMessage.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } });
  /* 30일 넘게 안 쓴 대화(2026-12-07 대화 여러 개) — 마디는 위에서 이미 지워져 빈 대화만 남는다 */
  const oldThreads = await pruneThreads(prisma, new Date());
  const reviewNotices = weekdayOf(today) === 6 ? await sendWeeklyReviewNotices() : 0;
  const goalNudges = await sendGoalDayNudges(today);
  const recheckNudges = await sendRecheckNudges(today);
  const aiKey = await checkAiKey();
  return NextResponse.json({ ok: true, today, oldChats: oldChats.count, oldThreads, reviewNotices, goalNudges, recheckNudges, aiKey });
}

/** 열쇠만 확인 — 모델 목록 읽기는 토큰을 안 쓴다. 401 · 403 일 때만 알린다(망 끊김 · 5xx 는 다음 날 다시) */
async function checkAiKey(): Promise<number | 'none' | 'error'> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return 'none';
  try {
    /* 대화가 쓰는 같은 받는 곳(lib/coach/provider.ts — 동의 글의 공식 주소, 환경변수로 바뀌지 않는다) */
    const r = await fetch(`${providerBaseUrl()}/v1/models?limit=1`, {
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      signal: AbortSignal.timeout(10_000),
      /* 넘겨주기를 따르지 않는다 — 열쇠가 다른 곳으로 가지 않게(감사 27) */
      redirect: 'error',
    });
    if (r.status === 401 || r.status === 403) {
      const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
      await notifyMany(
        admins.map((a) => a.id),
        { kind: 'coach', title: '코치 AI 열쇠가 막혔습니다', body: 'Vercel 의 ANTHROPIC_API_KEY 를 새 열쇠로 바꾸고 다시 배포해 주십시오. 그동안 코치 AI 가 답하지 못합니다.' }
      );
    }
    return r.status;
  } catch {
    return 'error';
  }
}
