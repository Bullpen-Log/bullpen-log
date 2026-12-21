'use server';

import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';
import { toDateKey } from '@/lib/pitch-stats';
import { loadMyVideos } from '@/lib/my-videos-load';
import { readLabPractice, type LabJourney, type LabPractice } from '@/lib/lab-journey';
import { listOwnLabMeta, loadLabPractices, saveLabPracticeOnce } from '@/lib/pitch-lab';
import { allowFeature, isRestrictedNow } from '@/lib/release-gate';
import { revalidatePath } from 'next/cache';
import { forgetCoachLab } from '@/lib/coach/records';
import { contextForAnalysis } from '@/lib/mechanics/comparison';
import { getCurrentUser, requireUser } from '@/lib/dal';
import { featureLocks, SETUP_PATH } from '@/lib/feature-locks';
import {
  createLabPreviewUploadUrls,
  createV2ResultUploadUrl,
  deleteLabSample,
  deleteUnsavedLabSample,
  findLabOwner,
  labServerFacts,
  labVideoShifts,
  seesMarkerSamples,
  shownVideoUrl,
  labVideoUrls,
  loadLabGuard,
  loadFocusProgress,
  loadLabSample,
  loadLabJob,
  loadLabMetaRaw,
  loadV2Result,
  listLabSamples,
  saveLabGuard,
  saveLabJob,
  saveLabAnalysisContext,
  saveLabMeta,
} from '@/lib/pitch-lab';
import { analysisConsentReady } from '@/lib/analysis-consent';
import { consentStateFor } from '@/lib/analysis-consent-store';
import { busyTimeout, finishRequest, guardBlock, labMetaBlock, readLabGuard, recordRequest, serverPairBlock } from '@/lib/pitch-lab-guard';
import {
  applyGpuStatus,
  canRequestV2,
  clientJob,
  engineKeyOf,
  failV2Job,
  isV2JobActive,
  isV2JobId,
  newV2Job,
  PITCH3D_V2_VERSION,
  readPitch3dV2Result,
  V2_VIDEO_FAULT,
  type GpuStatus,
  type Pitch3dV2Job,
  type Pitch3dV2Result,
} from '@/lib/pitch-3d/v2/contract';
import {
  getEngineBuild,
  getGpuStatus,
  isPitch3dV2Configured,
  startGpuJob,
} from '@/lib/pitch-3d/v2/gpu-client';
import {
  isLabId,
  LAB_VIEWS,
  forHand,
  labCardChips,
  labHandOf,
  labMetaChips,
  labViewLabel,
  LAB_EXTRA_LABEL,
  type LabGround,
  type LabHand,
  type LabShifts,
  readLabMeta,
} from '@/lib/pitch-lab-meta';
import { MECH_FOCUS_POINTS } from '@/lib/pitch-3d/v2/mech-judge';
import type { PreviousComparison } from '@/lib/pitch-3d/v2/compare-view';
import { loadPreviousComparison } from '@/lib/pitch-lab-compare';
import { LAB_FAIL_FIX, type LabGuideSection } from '@/lib/pitch-lab-guide';
import { trainingGuides } from '@/lib/library-cache';
import { createPlaybackUrls } from '@/lib/storage';
import { drillPicksFor, groupDrills, type DrillPick } from '@/lib/mechanics/drills';
import {
  buildReport,
  isYouth,
  type FocusProgress,
  jobReport,
  jobReportSummary,
  reportDrillsOf,
  reportSummary,
  summaryChip,
  type PitchReport,
} from '@/lib/pitch-3d/v2/report';
import {
  labHandNote,
  labStatusLabel,
  labTitle,
  labWhenText,
  labWaitingText,
  MECH_STATUS_TEXT,
  mechDrills,
  mechSummary,
  metricRows,
  type LabMechItem,
  type LabMetricRow,
} from '@/lib/pitch-3d/v2/lab-summary';

/**
 * 3D 동작 분석(베타, 옛 이름 투구 분석 실험실)의 서버 동작 — 로그인한 누구나(2026-10-14 일반 사용자에게 엶). 사람마다 자기 폴더만,
 * 관리자는 관리자끼리 같이 본다(lib/pitch-lab.ts ownerIds). GPU 비용은 lib/pitch-lab-guard.ts 가 지킨다. 영상은 브라우저가 이미 올렸고(app/api/pitch-lab/upload-url), 여기서는 촬영 정보 ·
 * 분석 결과 · v2 작업 상태를 다룬다. 오류 글은 해요체 한 줄(화면이 그대로 보인다).
 *
 * v2(서버 GPU, 설계 pitch-3d-quality.md 기술 D1): job.json 의 상태를 쓰는 것은 여기 둘(requestPitch3dV2 · checkPitch3dV2)뿐이다(끝난 작업에 리포트 요약만
 * 덧붙이는 backfillReport 는 도는 작업을 건드리지 않는다).
 * 화면은 열려 있는 동안 5초마다 checkPitch3dV2 를 부르고, 그때 서버 동작이 GPU 에 작업 번호로 상태를 물어 job.json 을 갱신한다.
 */

type Result = { ok: true } | { error: string };

const LAB_PATH = '/videos/lab';
const STORAGE_ERROR = '저장소에 쓰지 못했어요. 다시 해 주세요.';

/**
 * 진단 리포트 요약을 작업 기록에 붙인다(목록 꼬리표 — lib/pitch-3d/v2/report.ts). 키는 비율이라 상태에 안 쓰여 넘기지 않는다.
 * 성장기는 올린 사람이 지금 보는 사람일 때만 생년월일로(관리자가 남의 샘플을 볼 땐 성인으로).
 */
async function withReport(
  job: Pitch3dV2Job,
  result: Extract<Pitch3dV2Result, { ok: true }>,
  owner: string,
  id: string,
  viewer: { id: string; birthDate?: Date | null }
): Promise<Pitch3dV2Job> {
  const meta = readLabMeta(await loadLabMetaRaw(owner, id).catch(() => null), new Date().toISOString());
  const report = buildReport(result, {
    heightCm: null,
    ground: meta.ground ?? 'mound',
    youth: viewer.id === owner ? isYouth(viewer.birthDate, new Date()) : false,
  });
  return { ...job, report: jobReport(result.jobId, reportSummary(report)) };
}

/**
 * 끝난 작업인데 요약이 없거나 옛 기준이면 붙여 둔다(옛 결과 · 기준 판이 바뀐 뒤) — 화면을 그릴 때 한 번. 도는 작업은 건드리지 않는다
 * (job.json 의 상태는 requestPitch3dV2 · checkPitch3dV2 만 쓴다). 못 적어도 화면은 그대로.
 */
async function backfillReport(
  owner: string,
  id: string,
  result: Extract<Pitch3dV2Result, { ok: true }>,
  viewer: { id: string; birthDate?: Date | null }
) {
  try {
    const job = await loadLabJob(owner, id);
    if (!job || job.shownJobId !== result.jobId || job.status === 'queued' || job.status === 'running') return;
    if (jobReportSummary(job)) return;
    await saveLabJob(owner, id, await withReport(job, result, owner, id, viewer));
  } catch {
    /* 다음에 다시 */
  }
}

/** 저장소 쓰기 — 한 번 다시(검토 2절 StorageError) */
async function retryOnce<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch {
    return fn();
  }
}

export async function saveLabSample(input: {
  id: string;
  meta: unknown;
}): Promise<Result> {
  allowFeature('pitch3d');
  const user = await requireUser();
  if (!isLabId(input.id)) return { error: '샘플 번호를 확인할 수 없어요.' };
  const meta = readLabMeta(input.meta, new Date().toISOString());
  if (meta.sourcePaths || meta.previousReportId) {
    const owner = await findLabOwner(input.id, user);
    if (owner && owner !== user.id) return { error: '내 분석에만 원본과 이전 분석을 연결할 수 있어요.' };
  }
  if (meta.sourcePaths && Object.keys(meta.sourcePaths).length) {
    const owned = new Set((await loadMyVideos(user.id)).filter((v) => v.sport === 'pitch').map((v) => v.path));
    if (Object.values(meta.sourcePaths).some((path) => !owned.has(path))) return { error: '내 영상에서 선택한 원본을 확인할 수 없어요.' };
  }
  if (meta.previousReportId && (meta.previousReportId === input.id || !await loadLabMetaRaw(user.id, meta.previousReportId))) return { error: '이전 분석을 확인할 수 없어요. 내 분석에서 다시 시작해 주세요.' };
  /* 화면 녹화 · 따로 찍은 짝은 받지 않는다(2026-10-15 사용자 — 화면도 막지만 옛 화면 · 직접 부름까지) */
  const block = labMetaBlock(input.meta, meta);
  if (block) {
    /*
     * 영상은 화면이 이미 올렸다 — 정보가 없는 새 폴더면 지워 목록에 빈 샘플로 남지 않게(정보가 있는 옛 샘플은 그대로).
     * 지우다 실패해도 막은 까닭은 그대로 알린다.
     */
    try {
      await deleteUnsavedLabSample((await findLabOwner(input.id, user)) ?? user.id, input.id);
    } catch {
      /* 남은 폴더는 목록에서 지울 수 있다 */
    }
    return { error: block };
  }
  try {
    await saveLabMeta(
      (await findLabOwner(input.id, user)) ?? user.id,
      input.id,
      /* 마커 샘플은 마커를 보는 계정만(lib/pitch-lab.ts seesMarkerSamples) — 다른 사람이 보낸 kind 는 늘 sample */
      seesMarkerSamples(user) ? meta : { ...meta, kind: 'sample' as const }
    );
  } catch {
    return { error: '정보를 저장하지 못했어요. 다시 해 주세요.' };
  }
  revalidatePath(LAB_PATH);
  return { ok: true };
}

export async function removeLabSample(input: { id: string }): Promise<Result> {
  allowFeature('pitch3d');
  const user = await requireUser();
  if (!isLabId(input.id)) return { error: '샘플 번호를 확인할 수 없어요.' };
  try {
    const owner = await findLabOwner(input.id, user);
    if (owner) {
      await deleteLabSample(owner, input.id);
      await prisma.notificationAnalysisWait.deleteMany({ where: { userId: owner, sampleId: input.id } }).catch(() => undefined);
      forgetCoachLab(owner);
    }
  } catch {
    return { error: '지우지 못했어요. 다시 해 주세요.' };
  }
  revalidatePath(LAB_PATH);
  return { ok: true };
}

/* ───────────────────────────── v2(서버 GPU) ───────────────────────────── */

/**
 * v2 분석을 건다(검토 2절 요청 쪽 오류 지도: Forbidden · BadId · NoConsent · NotConfigured · MissingVideo · Busy · StorageError · Gpu*).
 * 순서: 검사 → job.json 을 queued 로 먼저 쓴다(두 번 누름을 서버가 Busy 로 막게) → 서명 주소 둘 → GPU 걸기 → 번호를 적는다.
 * GPU 를 못 부르면 job 을 failed(gpu · gpu-auth)로 — 사용자는 한 줄 보고 다시 할 수 있다.
 */
export async function requestPitch3dV2(input: {
  id: string;
  consent: boolean;
}): Promise<{ ok: true; job: Pitch3dV2Job } | { error: string; need?: 'consent' }> {
  allowFeature('pitch3d');
  const user = await requireUser();
  if (!isLabId(input.id)) return { error: '샘플을 찾지 못했어요.' };
  if (!isPitch3dV2Configured()) return { error: '분석 서버 설정이 없어요.' };
  if (input.consent !== true)
    return { error: '영상을 분석 서버로 보내는 동의를 확인해 주세요.' };
  /* 샘플이 든 폴더 — 자기 것(관리자는 관리자끼리 같이, lib/pitch-lab.ts findLabOwner) */
  const owner = await findLabOwner(input.id, user).catch(() => null);
  if (!owner) return { error: '샘플을 찾지 못했어요.' };
  /*
   * 국외 이전 동의(2026-10-29, lib/analysis-consent.ts) — 문서가 확정되면 화면의 consent:true 만으로는 안 된다: 본인 투구는 DB 에 남은 유효한 동의가 있어야 한다.
   * 관리자가 남의 투구(관리자 폴더)를 걸 때는 요청마다 선수 쪽 동의를 받았다는 확인(consent:true)으로 — 본인 동의로 대신하지 않는다.
   * 확정 전이면 예전처럼 요청할 때마다 확인(consent:true)만.
   */
  if (user.role !== 'ADMIN' && analysisConsentReady()) {
    if (owner !== user.id) return { error: '내 투구만 분석할 수 있어요.' };
    const state = await consentStateFor(user.id).catch(() => null);
    if (!state) return { error: '동의 내역을 확인하지 못했어요. 다시 해 주세요.' };
    if (!state.valid) return { error: '3D 분석을 위한 국외 이전 동의가 필요해요.', need: 'consent' as const };
  }

  let prev: Pitch3dV2Job | null;
  let urls: Awaited<ReturnType<typeof labVideoUrls>>;
  let metaRaw: unknown;
  let build: string | null;
  try {
    /* 엔진 지문은 5분 기억하고, 못 물으면 null(던지지 않는다) — 판은 약속 판만으로 */
    [prev, urls, metaRaw, build] = await Promise.all([
      loadLabJob(owner, input.id),
      labVideoUrls(owner, input.id),
      loadLabMetaRaw(owner, input.id),
      getEngineBuild(),
    ]);
  } catch {
    return { error: STORAGE_ERROR };
  }
  if (!urls) return { error: '옆 · 뒤 영상이 다 있어야 해요.' };
  /* 관리자는 비용 상한 · 촬영 검사를 안 거친다(마커 묶음 다시 분석) — 그 밖은 촬영 정보가 꼭 있어야 한다(없으면 검사를 다 건너뛰었다) */
  const staff = user.role === 'ADMIN';
  if (!staff && metaRaw == null) return { error: '촬영 정보가 없어요. 영상을 다시 올려 주세요.' };
  const now = Date.now();
  const can = canRequestV2(prev, now);
  if ('error' in can) return can;
  /*
   * GPU 비용 지키기(lib/pitch-lab-guard.ts) — 같은 엔진 판에서 영상 탓으로 실패한 샘플 · 파일은 다시 안 돌리고, 하루 실패 10번이면 멈춘다.
   * 엔진 판이 바뀌면 같은 영상도 다시 해 볼 수 있다(고친 엔진으로는 될 수 있어서). 판 = 약속 판 + 서버 엔진 지문(engineKeyOf).
   */
  const engine = engineKeyOf(build);
  if (
    prev?.status === 'failed' &&
    prev.fail &&
    V2_VIDEO_FAULT.has(prev.fail.code) &&
    prev.engine === engine
  )
    return { error: '이 영상은 분석하지 못했어요. 같은 영상으로는 또 실패해요. 촬영 안내대로 다시 찍어 올려 주세요.' };
  const meta = readLabMeta(metaRaw, new Date(now).toISOString());
  /* 지문 · 찍은 시각은 서버가 올라간 파일에서 직접(2026-10-22 검토) — 못 읽으면 화면이 적은 값 */
  const server = await labServerFacts(owner, input.id).catch(() => null);
  const fps = server
    ? LAB_VIEWS.flatMap((v) => (server[v] ? [server[v].fp] : []))
    : Object.values(meta.files).flatMap((f) => (f?.fp ? [f.fp] : []));
  if (!staff) {
    const why = labMetaBlock(metaRaw, meta) ?? (server ? serverPairBlock(server) : null);
    if (why) return { error: why };
  }
  const guard = await loadLabGuard(user.id).catch(() => readLabGuard(null));
  const blocked = guardBlock(guard, { nowMs: now, fps, engine, staff });
  if (blocked) return { error: blocked };

  const nowIso = new Date(now).toISOString();
  let job = newV2Job(prev, {
    jobId: crypto.randomUUID(),
    requestedBy: user.id,
    consentAt: nowIso,
    now: nowIso,
    engine,
  });
  try {
    await saveLabAnalysisContext(owner, input.id, contextForAnalysis({ jobId: job.jobId, requestedAt: nowIso, engine }, meta, server));
    await retryOnce(() => saveLabJob(owner, input.id, job));
  } catch {
    return { error: STORAGE_ERROR };
  }

  let uploadUrl: string;
  try {
    uploadUrl = await retryOnce(() =>
      createV2ResultUploadUrl(owner, input.id, job.jobId)
    );
  } catch {
    job = failV2Job(job, 'upload', Date.now());
    await saveLabJob(owner, input.id, job).catch(() => undefined);
    revalidatePath(LAB_PATH);
    return { error: STORAGE_ERROR };
  }

  /*
   * 같은 샘플에 요청 둘이 같은 순간 오면 둘 다 위 검사를 지나 GPU 가 두 번 돈다 — 적은 뒤 다시 읽어 내 작업 번호가 아니면 물러난다.
   * ponytail: 저장소에 '없을 때만 쓰기'가 없어 좁은 틈은 남는다 — 동시 작업 상한(MAX_ACTIVE)과 Modal max_containers 가 두 번째 벽.
   */
  const mine = await loadLabJob(owner, input.id).catch(() => null);
  if (mine?.jobId !== job.jobId) return { error: '이미 분석하고 있어요. 잠시 뒤에 결과를 확인해 주세요.' };
  /* GPU 를 부르기 전에 센다 — 상태를 묻지 않는 요청도 하루 상한 · 동시 상한에 걸리게 */
  await saveLabGuard(user.id, recordRequest(guard, { nowMs: now, id: input.id, jobId: job.jobId, fps })).catch(() => undefined);

  /* 샘플의 촬영 정보(던지는 손 · 슬로모 · 화면 녹화 · 키, 위 meta) — 예전엔 null 로 읽어 늘 기본값(오른손 · 화면 녹화 · 슬로모 모름)이 갔다 */
  const extraKeys = (['cam3', 'cam4'] as const).filter((k) => urls.extras[k]);
  const started = await startGpuJob({
    jobId: job.jobId,
    engine: PITCH3D_V2_VERSION,
    side: { url: urls.side },
    back: { url: urls.back },
    meta: {
      hand: meta.hand,
      slowmoFps: meta.slowmoFps,
      screenRecorded: meta.screenRecorded,
      heightCm: meta.heightCm,
    },
    result: { uploadUrl },
    /* 결과 화면용 가벼운 영상(분석 서버가 GPU 없이 따로 굽는다) — 주소를 못 만들면 빼고 분석만 */
    previews: (await createLabPreviewUploadUrls(owner, input.id, extraKeys).catch(() => null)) ?? undefined,
    ...(extraKeys.length ? { extras: Object.fromEntries(extraKeys.map((k) => [k, { url: urls.extras[k]! }])) } : {}),
  });
  job =
    'error' in started
      ? failV2Job(job, started.error, Date.now())
      : { ...job, gpuCallId: started.callId };
  if (job.status === 'failed') await settleGuard(owner, input.id, job, Date.now());
  try {
    await retryOnce(() => saveLabJob(owner, input.id, job));
  } catch {
    /* GPU 는 이미 돌고 있다 — 번호를 못 적었으면 다음 물음이 gpu 실패로 돌린다(검토 2절). 글은 한 줄 */
    return { error: STORAGE_ERROR };
  }
  if (!staff && owner === user.id && job.gpuCallId && job.status !== 'failed') {
    const key = { userId: owner, sampleId: input.id };
    const requestedAt = new Date();
    await prisma.notificationAnalysisWait.upsert({
      where: { userId_sampleId: key },
      create: { ...key, jobId: job.jobId, requestedAt, seenAt: requestedAt },
      update: { jobId: job.jobId, requestedAt, seenAt: requestedAt },
    }).catch(() => undefined);
  }
  revalidatePath(LAB_PATH);
  return { ok: true, job: clientJob(job)! };
}

/**
 * 상태 묻기 — 화면이 5초마다 부른다(검토 1절). 끝난 작업이면 GPU 에 묻지 않는다. GPU 가 done 이라면 결과 파일을 읽어 모양이
 * 맞을 때만 done 으로(검토 4절 '일부만' · 2절 BadResult). 지금 작업 번호의 답만 적는다(applyGpuStatus).
 */
export async function checkPitch3dV2(input: {
  id: string;
}): Promise<{ job: Pitch3dV2Job | null } | { error: string }> {
  allowFeature('pitch3d');
  const user = await requireUser();
  if (!isLabId(input.id)) return { error: '샘플을 찾지 못했어요.' };
  const owner = await findLabOwner(input.id, user).catch(() => null);
  if (!owner) return { job: null };
  const r = await refreshV2Job(owner, input.id, user);
  return 'error' in r ? r : { job: clientJob(r.job) };
}

/**
 * 돌고 있는(queued · running) 작업을 GPU 에 한 번 물어 job.json 을 갱신한다 — 화면의 5초 묻기(checkPitch3dV2)와 앱 결과 화면을 열 때(loadAppLabDetail).
 * 15분이 지난 작업도 GPU 가 끝냈으면 결과로 바뀐다(앱이 안 물어 '대기'에 멈춘 작업이 열면 풀린다 — 2026-10-24 마커 37 · 38).
 * 작업은 늘 저장소에서 새로 읽는다 — 화면용 사본(clientJob)은 GPU 호출 번호가 지워져 있어, 그것으로 물으면 2초 만에 'gpu' 실패로 적혔다
 * (2026-10-24 마커 38: 다시 분석을 걸자 앱이 다시 읽으며 실패로 덮어 GPU 가 올린 새 결과가 안 보였다).
 */
async function refreshV2Job(
  owner: string,
  id: string,
  user: Awaited<ReturnType<typeof requireUser>>
): Promise<{ job: Pitch3dV2Job | null } | { error: string }> {
  const input = { id };
  let job: Pitch3dV2Job | null;
  try {
    job = await loadLabJob(owner, id);
  } catch {
    return { error: '작업 상태를 읽지 못했어요.' };
  }
  if (!job || job.status === 'done' || job.status === 'failed') return { job };
  if (user.id === owner && job.requestedBy === owner) {
    await prisma.notificationAnalysisWait.updateMany({
      where: { userId: owner, sampleId: id, jobId: job.jobId }, data: { seenAt: new Date() },
    }).catch(() => undefined);
  }
  const now = Date.now();
  let status: GpuStatus = job.gpuCallId
    ? await getGpuStatus(job.gpuCallId)
    : { kind: 'failed', code: 'gpu' };
  let resultSaved = false;
  let saved: Pitch3dV2Result | null = null;
  if (status.kind === 'done') {
    const raw = await loadV2Result(owner, input.id, job.jobId).catch(() => null);
    if (raw != null) {
      saved = readPitch3dV2Result(raw);
      if (saved) resultSaved = true;
      else status = { kind: 'failed', code: 'internal', stages: status.stages };
    }
  }
  let next = busyTimeout(job, applyGpuStatus(job, job.jobId, status, resultSaved, now));
  /* 끝났으면 진단 리포트 요약을 같이 적는다(목록 꼬리표) — 셈이 실패해도 결과는 저장한다 */
  if (next !== job && next.status === 'done' && saved?.ok)
    next = await withReport(next, saved, owner, input.id, user).catch(() => next);
  if (next !== job) {
    try {
      await retryOnce(() => saveLabJob(owner, input.id, next));
    } catch {
      return { error: '작업 상태를 저장하지 못했어요.' };
    }
    /* 코치가 기억해 둔 3D 판정을 비운다(lib/coach/records.ts) — 다음 대화가 새 판정을 읽게 */
    if (next.status === 'done') forgetCoachLab(owner);
    if (next.status === 'done' || next.status === 'failed') {
      await settleGuard(owner, input.id, next, now);
      await prisma.notificationAnalysisWait.deleteMany({
        where: { userId: owner, sampleId: id, jobId: job.jobId },
      }).catch(() => undefined);
    }
    revalidatePath(LAB_PATH);
  }
  return { job: next };
}

/**
 * 작업이 끝났다 — 요청한 사람의 기록에서 '돌고 있음'을 빼고, 실패면 센다(하루 상한 · 영상 탓이면 걸 때 서버가 읽은 지문). 못 적어도 분석 흐름은 막지 않는다.
 * ponytail: 두 화면이 같은 순간에 상태를 물으면 한 실패가 두 번 셀 수 있다 — 상한이 넉넉해(10) 둔다, 잦으면 job 에 '셌음' 표시를 둔다.
 */
async function settleGuard(owner: string, id: string, job: Pitch3dV2Job, nowMs: number) {
  try {
    const g = await loadLabGuard(job.requestedBy);
    /* 걸 때 기록이 없는 옛 작업만 촬영 정보의 지문으로 */
    const fallbackFps = g.active.some((a) => a.jobId === job.jobId)
      ? []
      : Object.values(readLabMeta(await loadLabMetaRaw(owner, id), new Date(nowMs).toISOString()).files).flatMap((f) => (f?.fp ? [f.fp] : []));
    const fail = job.status === 'failed' && job.fail ? job.fail.code : null;
    await saveLabGuard(job.requestedBy, finishRequest(g, { nowMs, jobId: job.jobId, fail, engine: job.engine, fallbackFps }));
  } catch {
    /* 기록 못 함 — 돌고 있음은 ACTIVE_TTL_MS 뒤에 저절로 빠진다 */
  }
}

/** v2 결과 읽기 — 지금 작업 또는 보여 줄 작업(shownJobId)의 것만. 없거나 모양이 틀리면 null */
export async function loadPitch3dV2(input: {
  id: string;
  jobId: string;
}): Promise<{ result: Pitch3dV2Result | null } | { error: string }> {
  allowFeature('pitch3d');
  const user = await requireUser();
  if (!isLabId(input.id) || !isV2JobId(input.jobId))
    return { error: '샘플을 찾지 못했어요.' };
  const owner = await findLabOwner(input.id, user).catch(() => null);
  if (!owner) return { result: null };
  try {
    const result = readPitch3dV2Result(await loadV2Result(owner, input.id, input.jobId));
    if (result?.ok) await backfillReport(owner, input.id, result, user);
    return { result };
  } catch {
    return { error: '분석 결과를 불러오지 못했어요.' };
  }
}

/**
 * 원본 영상 두 칸의 시각 앞머리(초, lib/pitch-lab.ts labVideoShifts) — 결과 화면(웹 lab-detail · 앱 embed)이 열린 뒤 따로 받는다.
 * 범위 요청 몇 번이라 화면 그리기를 막지 않게 서버 동작으로. 못 받으면 0(예전처럼 3D 시각 그대로).
 */
export async function loadLabVideoShifts(input: { id: string }): Promise<LabShifts> {
  allowFeature('pitch3d');
  const zero = { side: 0, back: 0 };
  const user = await getCurrentUser();
  if (!user || !isLabId(input.id)) return zero;
  const sample = await loadLabSample(input.id, user).catch(() => null);
  return sample ? labVideoShifts(sample) : zero;
}

/** 아이폰 앱 결과 화면(native/src/app/lab/[id].tsx)이 받는 것 — 3D 는 웹 embed 화면(app/embed/lab/[id])이 그리고, 앱은 그 둘레만 */
export type AppLabDetail = {
  ok: true;
  id: string;
  title: string;
  /** 리포트 머리의 날짜 '찍은 때 10월 16일 14:05' · '올린 때 …'(lab-summary labWhenText, 2026-10-27 — 옛 서버 응답엔 없다) */
  when?: string | null;
  chips: string[];
  status: { text: string; tone: 'sky' | 'muted' | 'warn' } | null;
  /** 원본 영상 — 옆 · 뒤(3D 시계를 따라감), 마커 샘플이면 ③ · ④ 카메라까지 최대 넷(2026-10-22 김민: "샘플에서는 최대 4개까지") */
  videos: { view: 'side' | 'back' | 'cam3' | 'cam4'; label: string; url: string | null }[];
  /** 보여 줄 결과가 있으면 그 둘레(3D 는 embed 가 같은 결과를 그린다) */
  result: {
    handNote: string | null;
    rows: LabMetricRow[];
    mech: {
      tentative: boolean;
      items: (LabMechItem & {
        /** '고칠 점' · '보통' …(앱이 계산 파일을 안 끌어오게 글로) */
        statusText: string;
        drills: { elementKey: string | null; count: number; items: DrillPick[] } | null;
      })[];
    };
    warnings: boolean;
    engineLine: string;
    /** 결과가 지금 분석 서버보다 옛 엔진 — 다시 분석은 웹에서 */
    stale: boolean;
    /** 투구 진단 리포트(무료 1구, lib/pitch-3d/v2/report.ts) — 2026-10-21 결과 화면이 리포트로. 옛 앱은 mech 를 그대로 읽는다 */
    report: PitchReport;
    /** 내 샘플 — 처방을 시작할 수 있다 */
    mine: boolean;
    /** 이 리포트의 처방이 메카닉에서 진행 중이면 n / 9(메카닉 세션 P2) */
    focus: FocusProgress;
    /** 바로 앞 내 리포트와 견주기(내 것만, 없으면 null — 2026-10-26 더함, 옛 앱은 안 읽는다) */
    previous: PreviousComparison | null;
  } | null;
  /** 결과가 없을 때 3D 칸의 글 · 다시 분석이 돌고 있을 때(active — 앱이 5초마다 묻는다) */
  waiting: ReturnType<typeof labWaitingText> | null;
  /** 보여 주는 결과의 작업 번호 — 바뀌면 앱이 3D 웹뷰를 새로 연다(다시 분석이 끝났을 때) */
  shown: string | null;
  /**
   * 분석 걸기(앱) — 서버 GPU 가 설정돼 있고 두 영상이 다 있을 때만. 영상 탓으로 실패했으면 다음에 고칠 것 한 줄 · 촬영 안내의 칸(lib/pitch-lab-guide.ts).
   * 검사 · 동의 · 비용 지키기는 웹과 같은 requestPitch3dV2 가 한다.
   */
  request: { enabled: boolean; videoFault: boolean; fix: string | null; fixSection: LabGuideSection | null };
  /**
   * 지금 작업(진행 화면 — 2026-10-29). 앱은 이 번호로 상태 답을 견준다(다른 작업의 늦은 답이 덮지 않게). 옛 앱은 안 읽는다.
   * fail.kind — 'video' 영상 탓(촬영 안내 · 영상 바꾸기) · 'timeout' 오래 걸려 멈춤 · 'server' 서버 쪽(같은 영상으로 다시 걸기)
   */
  job?: {
    id: string;
    status: Pitch3dV2Job['status'];
    requestedAt: string;
    startedAt: string | null;
    active: boolean;
    fail: { code: string; reason: string; kind: 'video' | 'timeout' | 'server' } | null;
  } | null;
  /**
   * 3D 장면 → 원본 시각(3D 를 못 불러왔을 때 원본에서 핵심 장면 보기 — lib/pitch-3d/v2/video-sync.ts sourceTimesAt). 장면마다 옆 · 뒤 트랙 시각(초, ms 반올림)
   * · 편집 목록 앞머리(shifts — 앱이 원본을 열 때 loadLabVideoShifts 로 따로 받는다). 결과가 없으면 null
   */
  sync?: { t: number[]; tBack: number[] } | null;
  /** 이번 투구의 촬영 정보(분석 정보 보기 · 결과 머리) — 옛 샘플이면 null */
  capture?: {
    ground: LabGround;
    hand: 'L' | 'R';
    heightCm: number | null;
    slowmoFps: 120 | 240 | null;
    files: { view: 'side' | 'back'; name: string; mb: number | null; sec: number | null }[];
  } | null;
};

/** 앱으로 보내는 작업 요약(진행 화면) — 실패 글의 '옆(3루 쪽)'은 던지는 손에 맞춘다(좌투는 1루) */
function appJobOf(job: Pitch3dV2Job | null, nowMs: number, hand: LabHand): AppLabDetail['job'] {
  if (!job) return null;
  const code = job.fail?.code ?? null;
  return {
    id: job.jobId,
    status: job.status,
    requestedAt: job.requestedAt,
    startedAt: job.startedAt,
    active: isV2JobActive(job, nowMs),
    fail:
      job.status === 'failed' && job.fail && code
        ? { code, reason: forHand(job.fail.reason, hand), kind: V2_VIDEO_FAULT.has(code) ? 'video' : code === 'timeout' ? 'timeout' : 'server' }
        : null,
  };
}

/**
 * 아이폰 앱 3D 동작 분석 결과 화면 — 웹 /videos/lab/[id](page.tsx · lab-detail.tsx)와 같은 샘플 · 결과 · 판정. 로그인이 없으면 { ok:false, to }.
 * 분석 걸기(GPU 비용 · 동의)는 앱에서 안 하고 웹 화면으로 보낸다. /api/rpc/pitch-lab.loadAppLabDetail 로 부른다.
 */
export async function loadAppLabDetail(input: {
  id: string;
}): Promise<AppLabDetail | { ok: false; to: string }> {
  allowFeature('pitch3d');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  /*
   * 투구 첫 설정 전이면 설정으로(웹 /videos/lab 과 같다). 출시 전 베타(2026-10-29)에는 묻지 않는다 — 그때 투구 첫 설정은 잠긴 기능이고,
   * 3D 에 필요한 것(던지는 손 · 던진 곳 · 키)은 새 분석 화면이 직접 받는다. 첫 설정 값을 채워 넘기지 않는다(pitchSetupAt 그대로).
   */
  if (featureLocks(user).pitch && !isRestrictedNow(user)) return { ok: false, to: SETUP_PATH.pitch };
  if (!isLabId(input?.id)) return { ok: false, to: LAB_PATH };
  const sample = await loadLabSample(input.id, user);
  if (!sample) return { ok: false, to: LAB_PATH };
  const meta = sample.meta;
  let job = sample.v2.job;
  /* 돌고 있으면 열 때 한 번 묻는다 — 화면이 안 물어 '대기'에 멈춘 작업도 GPU 가 끝냈으면 바로 결과로(refreshV2Job) */
  if (job && (job.status === 'queued' || job.status === 'running')) {
    const r = await refreshV2Job(sample.ownerId, sample.id, user).catch(() => null);
    if (r && 'job' in r) job = clientJob(r.job);
  }
  const now = Date.now();
  const shown = job?.shownJobId ?? null;
  const raw = shown ? await loadV2Result(sample.ownerId, sample.id, shown).catch(() => null) : null;
  const parsed = raw ? readPitch3dV2Result(raw) : null;
  const result = parsed?.ok ? parsed : null;
  const heightCm = meta?.heightCm ?? (sample.ownerId === user.id ? (user.heightCm ?? null) : null);
  const hasVideos = Boolean(sample.videos.side?.url && sample.videos.back?.url);
  const hand = meta?.hand ?? 'R';

  let summary: AppLabDetail['result'] = null;
  if (result) {
    const mine = sample.ownerId === user.id;
    const [guides, engineBuild, previous] = await Promise.all([
      trainingGuides(),
      getEngineBuild(),
      mine ? loadPreviousComparison(user, sample.id).catch(() => null) : null,
    ]);
    const ownThumbs = await createPlaybackUrls(guides.flatMap((g) => !g.referenceVideoId && g.thumbPath ? [g.thumbPath] : []));
    const drills = groupDrills(guides, undefined, ownThumbs);
    const picks = Object.fromEntries(MECH_FOCUS_POINTS.map((f) => [f, drillPicksFor(drills, f)]));
    const mech = mechSummary(result, heightCm);
    const report = buildReport(result, {
      heightCm,
      ground: meta?.ground ?? 'mound',
      youth: sample.ownerId === user.id ? isYouth(user.birthDate, new Date()) : false,
      drills: reportDrillsOf(drills),
    });
    if (!jobReportSummary(job)) await backfillReport(sample.ownerId, sample.id, result, user);
    summary = {
      handNote: labHandNote(result.hand, meta?.hand),
      rows: metricRows(result),
      mech: {
        tentative: mech.tentative,
        items: mech.items.map((it) => ({
          ...it,
          statusText: MECH_STATUS_TEXT[it.status],
          drills: mechDrills(it.focus, picks),
        })),
      },
      warnings: result.warnings.length > 0,
      engineLine: `엔진 v2 ${result.version} · 뼈 흔들림 ${result.fit.boneCvPct}% · 다시 비춤 ${result.fit.reprojPct}%`,
      stale: engineBuild != null && result.engine.build !== engineBuild,
      report,
      mine,
      previous,
      focus: await (async () => {
        if (sample.ownerId !== user.id) return null;
        const f = await loadFocusProgress(user.id).catch(() => null);
        return f?.reportId === sample.id ? { done: f.done, total: f.total, ...(f.skill ? { skill: f.skill } : {}) } : null;
      })(),
    };
  }
  return {
    ok: true,
    id: sample.id,
    title: labTitle(meta?.createdAt),
    when: labWhenText(meta),
    chips: meta ? labMetaChips(meta) : [],
    status: labStatusLabel(job, now),
    videos: [
      ...LAB_VIEWS.map((view) => ({
        view,
        label: labViewLabel(view, hand),
        url: shownVideoUrl(sample.videos[view]),
      })),
      ...sample.extras.map((x) => ({ view: x.key, label: LAB_EXTRA_LABEL[x.key], url: shownVideoUrl(x) })),
    ],
    result: summary,
    /*
     * 결과가 있어도 다시 분석이 돌거나 실패했으면 보낸다(실패면 앱이 '다시 분석이 안 됐어요 · 이전 결과예요' 띠) — 앱은 waiting.active 로 5초 묻기 · '3D 분석 중' 알약을 켠다. 예전엔 결과가 있으면 늘 비워, 다시 분석을
     * 걸면 앱이 한 번도 묻지 않아 작업이 '대기'에 멈추고 분석 중이라는 글도 안 떴다(2026-10-24 김민 마커 37 · 38). 결과가 있으면 앱은 3D 칸에 이전 결과를 그린다.
     */
    waiting: result && !isV2JobActive(job, now) && job?.status !== 'failed' ? null : labWaitingText(job, now, hasVideos),
    shown: job?.shownJobId ?? null,
    request: (() => {
      const fault = job?.status === 'failed' && job.fail && V2_VIDEO_FAULT.has(job.fail.code) ? job.fail.code : null;
      const fix = fault ? LAB_FAIL_FIX[fault] : undefined;
      return {
        enabled: isPitch3dV2Configured() && hasVideos,
        videoFault: fault != null,
        fix: fix ? forHand(fix.fix, hand) : null,
        fixSection: fix?.section ?? null,
      };
    })(),
    job: appJobOf(job, now, hand),
    sync: result ? { t: result.t.map((x) => Math.round(x * 1000) / 1000), tBack: result.tBack.map((x) => Math.round(x * 1000) / 1000) } : null,
    capture: meta
      ? {
          ground: meta.ground ?? 'mound',
          hand,
          heightCm: meta.heightCm ?? null,
          slowmoFps: meta.slowmoFps ?? null,
          files: LAB_VIEWS.map((view) => {
            const f = meta.files?.[view];
            return {
              view,
              name: f?.name ?? '',
              mb: f?.size ? Math.round((f.size / 1048576) * 10) / 10 : null,
              sec: f?.dur ?? null,
            };
          }),
        }
      : null,
  };
}

export type AppLabListItem = {
  id: string;
  /** 표시 이름 앞말 — 일반 '투구' · 마커 '마커 샘플'(번호는 화면이 센다) */
  marker: boolean;
  /** '10월 16일 14:05'(올린 시각이 없으면 null) */
  when: string | null;
  /** 올린 시각(ISO) — 앱 첫 화면이 해 · 달로 묶는다. 옛 서버엔 없다 */
  createdAt?: string | null;
  /** 올리다 멈춰 정보가 없음 — 지울 수만 있다 */
  broken: boolean;
  /** 기본값과 다른 촬영 정보(웹 카드와 같은 labCardChips) */
  chips: string[];
  memo: string | null;
  /** 누구 투구(목록이 사람별로 묶는다) — 안 적었으면 null */
  subject: string | null;
  status: ReturnType<typeof labStatusLabel>;
  /** 진단 리포트 꼬리표 — '브레이크' · '드롭 · 경계' · '좋아요' · '판정 못 함'(결과가 없거나 아직 요약 전이면 null) */
  report: ReturnType<typeof summaryChip>;
  /** 작업 단계(2026-10-29 첫 화면) — 'active' 분석 중 · 'done' 결과 있음 · 'failed' 실패 · 'none' 분석 전 · 'broken' 올리다 멈춤. 옛 서버엔 없다 */
  phase?: 'active' | 'done' | 'failed' | 'none' | 'broken';
  /** 던진 곳 · 던지는 손(첫 화면 줄) — 정보가 없으면 null */
  ground?: LabGround | null;
  hand?: 'L' | 'R' | null;
};

const LIST_WHEN = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * 아이폰 앱 3D 동작 분석 목록 — 웹 /videos/lab(page.tsx · lab-client.tsx)과 같은 샘플(사람마다 자기 것, 관리자는 관리자끼리).
 * 올리기는 앱이 영상을 저장소에 바로 올리고(app/api/pitch-lab/upload-url) saveLabSample 을 부른다 · 지우기는 removeLabSample.
 * /api/rpc/pitch-lab.loadAppLabList 로 부른다.
 */
export async function loadAppLabList(scope?: string): Promise<
  | { ok: true; samples: AppLabListItem[]; heightCm: number | null; hand: 'L' | 'R'; isAdmin: boolean }
  | { ok: false; to: string }
> {
  allowFeature('pitch3d');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  /*
   * 투구 첫 설정 전이면 설정으로(웹 /videos/lab 과 같다). 출시 전 베타(2026-10-29)에는 묻지 않는다 — 그때 투구 첫 설정은 잠긴 기능이고,
   * 3D 에 필요한 것(던지는 손 · 던진 곳 · 키)은 새 분석 화면이 직접 받는다. 첫 설정 값을 채워 넘기지 않는다(pitchSetupAt 그대로).
   */
  if (featureLocks(user).pitch && !isRestrictedNow(user)) return { ok: false, to: SETUP_PATH.pitch };
  const all = await listLabSamples(user);
  /*
   * 'mine' = 사용자 화면(앱 /lab) — 관리자도 자기 투구만(마커 빼고). 없으면 관리자 샘플 화면(앱 /lab/samples) · 옛 앱 — 관리자끼리 · 마커 포함 그대로.
   * 2026-10-21 김민: "샘플 · 마커 샘플은 관리자 전용, 사용자가 실제로 쓰는 페이지는 따로"
   */
  const samples =
    scope === 'mine'
      ? all.filter((s) => s.ownerId === user.id && s.meta?.kind !== 'marker')
      : /* 내 리포트 전용(meta.personal)은 관리자 샘플 목록에 안 보인다 */ all.filter((s) => !s.meta?.personal);
  const now = Date.now();
  return {
    ok: true,
    isAdmin: user.role === 'ADMIN',
    heightCm: user.heightCm ?? null,
    hand: labHandOf(user.throwingHand),
    samples: samples.map((s) => ({
      id: s.id,
      marker: s.meta?.kind === 'marker',
      when: s.meta?.createdAt ? LIST_WHEN.format(new Date(s.meta.createdAt)) : null,
      createdAt: s.meta?.createdAt ?? null,
      broken: !s.meta,
      chips: s.meta && s.meta.kind !== 'marker' ? labCardChips(s.meta) : [],
      memo: s.meta?.memo ?? null,
      subject: s.meta?.subject ?? null,
      status: labStatusLabel(s.v2.job, now),
      report: summaryChip(jobReportSummary(s.v2.job)),
      phase: !s.meta
        ? ('broken' as const)
        : isV2JobActive(s.v2.job, now)
          ? ('active' as const)
          : s.v2.job?.status === 'failed'
            ? ('failed' as const)
            : s.v2.job?.shownJobId
              ? ('done' as const)
              : ('none' as const),
      ground: s.meta ? (s.meta.ground ?? 'mound') : null,
      hand: s.meta?.hand ?? null,
    })),
  };
}



export async function loadMyVideoReports(path: string): Promise<{ id: string; createdAt: string; view: 'side' | 'back' }[]> {
  allowFeature('pitch3d');
  const user = await requireUser();
  if (typeof path !== 'string' || !(await loadMyVideos(user.id)).some((v) => v.path === path)) return [];
  return (await listOwnLabMeta(user.id)).flatMap(({ id, meta }) => LAB_VIEWS.flatMap((view) => meta.sourcePaths?.[view] === path ? [{ id, createdAt: meta.createdAt, view }] : []));
}

export async function loadLabJourney(id: string): Promise<LabJourney> {
  allowFeature('pitch3d');
  const user = await requireUser();
  if (!isLabId(id)) throw new Error('분석을 확인할 수 없어요.');
  const raw = await loadLabMetaRaw(user.id, id);
  if (!raw) throw new Error('내 분석을 찾지 못했어요.');
  const meta = readLabMeta(raw, '');
  const [practices, all] = await Promise.all([loadLabPractices(user.id, id), listOwnLabMeta(user.id)]);
  const prev = meta.previousReportId && all.find((x) => x.id === meta.previousReportId);
  return {
    practices, sourcePaths: meta.sourcePaths ?? {},
    previous: prev ? { id: prev.id, practices: (await loadLabPractices(user.id, prev.id)).filter((p) => p.savedAt <= meta.createdAt) } : null,
    retakes: all.filter((x) => x.meta.previousReportId === id).map((x) => ({ id: x.id, createdAt: x.meta.createdAt })),
  };
}

export async function recordLabPractice(id: string, input: unknown): Promise<{ ok: true } | { error: string }> {
  allowFeature('pitch3d');
  const user = await requireUser();
  const practice = readLabPractice(input);
  if (!isLabId(id) || !practice) return { error: '날짜·연습 목표·메모를 확인해 주세요.' };
  if (practice.date > toDateKey(appNow()) || practice.date < '2000-01-01') return { error: '연습한 날짜는 오늘 이전으로 골라 주세요.' };
  if (!await loadLabMetaRaw(user.id, id)) return { error: '내 분석을 찾지 못했어요.' };
  await saveLabPracticeOnce(user.id, id, { ...practice, savedAt: new Date().toISOString() } satisfies LabPractice);
  return { ok: true };
}
