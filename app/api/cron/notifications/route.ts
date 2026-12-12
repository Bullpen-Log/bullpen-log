import { prisma } from '@/lib/prisma';
import { coachCronAuthorized } from '@/lib/coach/proactive-cron';
import { runReminderBatch, collectReceipts } from '@/lib/notification-jobs';
import { checkWaitingAnalyses } from '@/lib/notification-delivery-lab';
import { notify } from '@/lib/notify';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function receipts(ids: string[]) {
  const response = await fetch('https://exp.host/--/api/v2/push/getReceipts', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ ids }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error('Receipt provider unavailable');
  const body = await response.json();
  if (!body?.data || Array.isArray(body.data) || typeof body.data !== 'object')
    throw Error('Receipt data unavailable');
  return body.data as Record<string, { status?: string }>;
}
export async function GET(req: Request) {
  if (!coachCronAuthorized(req.headers.get('authorization'), process.env.CRON_SECRET))
    return new Response(null, { status: 401 });
  const now = new Date();
  const [reminders, analysis, tickets] = await Promise.allSettled([
    runReminderBatch(prisma, now, notify),
    checkWaitingAnalyses(prisma, now),
    collectReceipts(prisma, now, receipts),
  ]);
  // Return aggregate status only. Never infer user-visible delivery from an Expo receipt.
  const ok =
    reminders.status === 'fulfilled' &&
    analysis.status === 'fulfilled' &&
    tickets.status === 'fulfilled' &&
    !reminders.value.errors;
  return Response.json(
    {
      ok,
      reminders: reminders.status === 'fulfilled' ? reminders.value : null,
      analysis: analysis.status === 'fulfilled' ? analysis.value : null,
      receiptRequests: tickets.status === 'fulfilled' ? tickets.value : null,
    },
    { status: ok ? 200 : 503 }
  );
}
