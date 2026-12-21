import type { PitchEvidence } from '@/lib/coach/pitch-evidence';
import { decideAccess } from '@/lib/release-access';
import { releaseStage } from '@/lib/release-gate';
import { selectedReportText } from '@/lib/coach/report-context';
import { prisma } from '@/lib/prisma';
import { loadReportSummaries, loadLabJob, loadLabMetaRaw, loadV2Result } from '@/lib/pitch-lab';
import { isLabId, readLabMeta } from '@/lib/pitch-lab-meta';
import { isV2JobId, readPitch3dV2Result } from '@/lib/pitch-3d/v2/contract';
import { jobReportSummary, buildReport, isYouth } from '@/lib/pitch-3d/v2/report';
import { distanceMismatch } from '@/lib/velocity-analysis';
import { summarize } from '@/lib/velocity-meta';
import type { DaySlot } from '@/lib/coach/week';
import { readSource } from '@/lib/coach/thread-rules';
import { reportRecordLabel, velocityRecordLabel, weekRecordLabel } from '@/lib/coach/record-label';
import type { Db } from '@/lib/coach/threads';
import { recentReports, captureDayOf, shotKnown, withinLookback } from '@/lib/coach/lookback';
import { toDateKey } from '@/lib/pitch-stats';
import { appNow } from '@/lib/clock';

type Athlete = { id: string; role: string | null | undefined; pilot?: boolean; heightCm: number | null; birthDate: Date | null };
export type SelectedEvidence = { report?: PitchEvidence };

/** Reopen only the latest current-criteria report in the same window as read_3d_history.
 * An unjudged item is never filled from another pitch. */
export async function latestPitchEvidence(user: Athlete, today: string): Promise<PitchEvidence | null> {
  if (!decideAccess(user, 'pitch3d', { stage: releaseStage() }).allowed) return null;
  const [top] = recentReports(await loadReportSummaries(user.id), today);
  if (!top) return null;
  const target: SelectedEvidence = {};
  await selectedRecord(user, { kind: 'report', id: top.reportId }, [], target, top.finishedAt);
  return target.report ?? null;
}

/** Resolve each question against the displayed record, including the displayed analysis revision. */
export async function selectedRecord(user: Athlete, source: unknown, week: DaySlot[], target?: SelectedEvidence, latestAt?: string | null) {
  const userId = user.id;
  if (!source || typeof source !== 'object' || !('kind' in source) || !('id' in source)) return null;
  const { kind, id } = source;
  if (kind === 'week' && week.length > 0 && id === week[0].date) {
    return id + '부터 시작하는 이번 주 훈련 계획. 위 7일 일정의 날짜별 계획과 진행 상태를 사용한다.';
  }
  if (kind === 'report' && isLabId(id)) {
    if (!decideAccess(user, 'pitch3d', { stage: releaseStage() }).allowed) return null;
    const [job, meta] = await Promise.all([loadLabJob(userId, id), loadLabMetaRaw(userId, id)]);
    if (!job || (meta && typeof meta === 'object' && 'kind' in meta && meta.kind === 'marker')) return null;
    if (latestAt !== undefined && (!jobReportSummary(job) || latestAt !== (job.finishedAt ?? job.requestedAt))) return null;
    const jobId = latestAt !== undefined ? job.shownJobId : 'jobId' in source ? source.jobId : null;
    if (!isV2JobId(jobId) || job.shownJobId !== jobId) return null;
    if (!withinLookback(captureDayOf(meta), toDateKey(appNow()))) return 'too-old' as const;
    const result = readPitch3dV2Result(await loadV2Result(userId, id, jobId));
    if (!result?.ok || result.jobId !== jobId) return null;
    const setup = readLabMeta(meta, '');
    const report = buildReport(result, {
      heightCm: setup.heightCm ?? user.heightCm,
      ground: setup.ground ?? 'mound',
      youth: isYouth(user.birthDate, new Date()),
    });
    if (target) target.report = { day: captureDayOf(meta), shot: shotKnown(meta), items: report.items };
    return selectedReportText(captureDayOf(meta), report.items, shotKnown(meta));
  }
  if (kind !== 'velocity' || typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) return null;
  const session = await prisma.velocitySession.findFirst({
    where: { id, userId, mode: 'pitch' },
    select: { date: true, pitches: { where: { userId }, select: { kmh: true, analysis: true, releaseDxCm: true, releaseDyCm: true, result: true } } },
  });
  if (!session) return null;
  const pitches = session.pitches.map(p => ({ ...p, excluded: distanceMismatch(p.analysis) != null }));
  const sum = summarize(pitches);
  if (!sum) return null;
  return session.date.toISOString().slice(0, 10) + ' 구속 측정 · ' + pitches.length + '구 · 최고 ' + sum.max + ' km/h · 평균 ' + sum.avg + ' km/h. 앱 측정 추정값.';
}

/**
 * 기록 입구로 코치를 열 때 띠에 보이는 이름표(2026-12-07 대화 여러 개) — 지금도 그 기록을 볼 수 있을 때만, DB 값으로.
 * 리포트는 selectedRecord 와 같은 확인(지금 보이는 분석 번호 · 결과가 있음 · 마커 시험 아님)을 거친다. 확인 못 하면 null.
 */
/** locale(2026-12-11) — 이름표는 앱 문구라 요청 언어로(안 주면 한국어). 자료 확인은 언어와 상관없다 */
export async function selectedRecordLabel(user: { id: string }, source: unknown, week: DaySlot[], db: Db = prisma, locale?: unknown): Promise<string | null> {
  const s = readSource(source);
  if (!s) return null;
  if (s.kind === 'week') return weekRecordLabel(s.id, week, locale);
  if (s.kind === 'velocity') return velocityRecordLabel(db, user.id, s.id, locale);
  if (!isLabId(s.id) || !isV2JobId(s.jobId)) return null;
  const [job, meta] = await Promise.all([loadLabJob(user.id, s.id), loadLabMetaRaw(user.id, s.id)]);
  if (!job || job.shownJobId !== s.jobId || (meta && typeof meta === 'object' && 'kind' in meta && meta.kind === 'marker')) return null;
  const result = readPitch3dV2Result(await loadV2Result(user.id, s.id, s.jobId));
  if (!result?.ok || result.jobId !== s.jobId) return null;
  return reportRecordLabel(`${captureDayOf(meta) ?? ''}T00:00:00+09:00`, locale);
}
