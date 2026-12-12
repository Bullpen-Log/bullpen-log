import 'server-only';
import type { Prisma, PrismaClient } from '@prisma/client';
import { analysisConsentReady, consentStateOf } from '@/lib/analysis-consent';
import { consentRecordsOf } from '@/lib/analysis-consent-store';
import { waitingOutcome } from '@/lib/notification-delivery';
import { persistNotification } from '@/lib/notify';

/** The detail screen polls every five seconds while visible. Leave ample time for a slow response. */
const AWAY_MS = 90_000;
const MAX_AGE_MS = 60 * 60_000;

/**
 * Observe already submitted jobs only. Never submit, retry or mutate analysis storage.
 * A compare-and-delete claim prevents a return to the screen, deletion, a new job,
 * or another cron run from racing this poll and publishing twice.
 */
export async function checkWaitingAnalyses(db: PrismaClient, now: Date) {
  await db.notificationAnalysisWait.deleteMany({
    where: { requestedAt: { lt: new Date(+now - MAX_AGE_MS) } },
  });
  const rows = await db.notificationAnalysisWait.findMany({
    where: { seenAt: { lt: new Date(+now - AWAY_MS) } },
    orderBy: { seenAt: 'asc' },
    take: 4,
  });
  if (!rows.length) return 0;
  const [{ loadLabJob, loadV2Result }, { getGpuStatus }, { readPitch3dV2Result }] =
    await Promise.all([
      import('@/lib/pitch-lab'),
      import('@/lib/pitch-3d/v2/gpu-client'),
      import('@/lib/pitch-3d/v2/contract'),
    ]);
  const results = await Promise.all(
    rows.map(async ({ userId, sampleId, jobId, seenAt }) => {
      const where = { userId, sampleId, jobId, seenAt };
      const claim = async (client: Prisma.TransactionClient = db) =>
        (await client.notificationAnalysisWait.deleteMany({ where })).count === 1;
      const defer = async () => {
        await db.notificationAnalysisWait.updateMany({ where, data: { seenAt: now } });
        return false;
      };
      try {
        const allowed = async (client: Prisma.TransactionClient = db) =>
          !!(await client.user.findUnique({
            where: { id: userId },
            select: { id: true },
          })) &&
          (!analysisConsentReady() ||
            consentStateOf(await consentRecordsOf(userId, 'pitch3d', client)).valid);
        if (!(await allowed())) {
          await claim();
          return false;
        }
        const job = await loadLabJob(userId, sampleId);
        if (
          !job?.gpuCallId ||
          waitingOutcome(userId, jobId, job, 'unknown', false) === 'remove'
        ) {
          await claim();
          return false;
        }
        const status = await getGpuStatus(job.gpuCallId);
        if (status.kind === 'failed' && status.code === 'gpu-auth') return defer();
        const result =
          status.kind === 'done'
            ? readPitch3dV2Result(await loadV2Result(userId, sampleId, jobId))
            : null;
        const outcome = waitingOutcome(
          userId,
          jobId,
          job,
          result?.jobId === jobId && !result.ok ? 'failed' : status.kind,
          result?.jobId === jobId && result.ok
        );
        if (outcome === 'wait') return defer();
        if (
          outcome === 'remove' ||
          waitingOutcome(
            userId,
            jobId,
            await loadLabJob(userId, sampleId),
            'unknown',
            false
          ) === 'remove'
        ) {
          await claim();
          return false;
        }
        const title =
          outcome === 'ready'
            ? '3D 분석 결과가 준비되었습니다.'
            : '분석을 완료하지 못했습니다. 원본과 재시도 방법을 확인해 주세요.';
        // Commit the exact wait claim and inbox insert together. A rollback leaves
        // this job retryable. A concurrent foreground poll invalidates the claim.
        return await persistNotification(db, userId, {
          confirm: async (tx) => (await claim(tx)) && (await allowed(tx)),
          kind: 'mechanics',
          title,
          previewTitle:
            outcome === 'ready'
              ? '분석 결과가 준비되었습니다.'
              : '분석 상태를 확인해 주세요.',
          eventKey: 'lab:' + sampleId,
          revision: jobId,
          link: '/lab/' + sampleId,
        });
      } catch {
        return defer();
      }
    })
  );
  return results.filter(Boolean).length;
}
