import 'server-only';
/**
 * 첫 운동 가이드 — 서버 쪽(로그인한 계정만). 동작(app/actions/app-guide.ts)은 관문 · 사람 읽기만 하고 여기로 넘긴다.
 *
 * - 계정은 늘 로그인에서 온다. 앱이 보낸 계정 · 수행 여부를 믿지 않는다 — 수행 기록은 여기서 다시 읽는다(lib/workout/guide/store.ts).
 * - 항목은 지금 트레이닝이 고를 수 있는 것만(운동: 숨기지 않고 '나중에 촬영'이 아닌 것 — visibleExercises, 드릴: trainingGuides).
 *   볼 수 없는 아이디는 상태 없음(context) · forbidden(그 밖)이다.
 * - 설정 표(UserItemGuide)가 아직 없거나 DB 가 실패하면 앱에 던지지 않고 'unavailable' 이다 — 자동 표시 · 숨김 · 다시 표시를 하지 않고
 *   직접 보기는 된다. 수행 기록을 못 읽으면 '모름'(null)이다 — 처음이라고 보지 않는다.
 * - 강도: 승인된 정책이 아직 없어 기준값(references)은 늘 비어 있다. 성장기 · 통증 · 재활은 수치를 막는 데만 쓴다.
 */
import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';
import { hasPain } from '@/lib/checkin';
import { trainingGuides, visibleExercises, type CachedExercise, type CachedGuide } from '@/lib/library-cache';
import { MECHANICS_PAIN_WINDOW_DAYS } from '@/lib/mechanics/fold';
import { exerciseReferenceClipPath } from '@/lib/mechanics/reference-draft';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { ageFromBirthDate } from '@/lib/profile';
import { YOUTH_AGE_THRESHOLD } from '@/lib/report/plan';
import { guideKeyString, type GuideIntensityContext, type GuideItemInput, type GuideItemKey, type GuideMedia } from '@/lib/workout/guide/contract';
import { createGuideServer, type GuideItemResponse, type GuideUser } from '@/lib/workout/guide/protocol';
import { createGuideStore, readPerformedEvidence, type GuideSql, type GuideStore } from '@/lib/workout/guide/store';

export type { GuideItemResponse, GuideUser };

const prismaSql: GuideSql = {
  query: <T>(sql: string, params: unknown[]) => prisma.$queryRawUnsafe<T[]>(sql, ...params),
};

const guideStore = (): GuideStore => createGuideStore(prismaSql, { now: appNow });

/** 오류는 코드 · 이름만 남긴다(값 · 주소 없이) */
function logFailure(op: string, e: unknown) {
  const err = (e ?? {}) as { code?: unknown; name?: unknown };
  console.error(`[guide] ${op} failed`, String(err.code ?? err.name ?? 'error'));
}

/* ------------------------------------- 항목 ------------------------------------- */

function mediaOf(owned: string | null, referenceVideoId: string | null, aspectRatio: number | null): GuideMedia | null {
  if (owned) return { kind: 'owned', path: owned, aspectRatio };
  if (referenceVideoId) return { kind: 'reference', referenceVideoId, aspectRatio };
  return null;
}

/** 운동 → 가이드 항목. 영상은 라이브러리 상세와 같은 것(인스타그램이 막아 떠 둔 클립 포함 — lib/library-load.ts) */
function exerciseItem(ex: CachedExercise): GuideItemInput {
  return {
    key: { kind: 'exercise', id: ex.id },
    title: ex.title,
    category: ex.category,
    equipment: [...ex.equipment],
    movementPattern: ex.movementPattern ?? null,
    intensity: ex.intensity ?? null,
    media: mediaOf(ex.videoPath ?? exerciseReferenceClipPath(ex), ex.referenceVideoId, ex.aspectRatio ?? null),
  };
}

/** 드릴 → 가이드 항목. 목적은 그 드릴(영상)의 차례 그대로 — 묶음 이름으로 줄이지 않는다 */
function drillItem(g: CachedGuide): GuideItemInput {
  return {
    key: { kind: 'drill', id: g.id },
    title: g.title,
    category: g.category,
    equipment: [...g.equipment],
    focusPoints: [...g.focusPoints],
    stage: g.stage ?? null,
    media: mediaOf(g.videoPath, g.referenceVideoId, g.aspectRatio ?? null),
  };
}

/** 이 사람이 지금 볼 수 있는 항목만 — 열쇠 문자열 → 항목 */
async function accessibleItems(keys: readonly GuideItemKey[]): Promise<Map<string, GuideItemInput>> {
  const out = new Map<string, GuideItemInput>();
  if (keys.length === 0) return out;
  const wantEx = new Set(keys.filter((k) => k.kind === 'exercise').map((k) => k.id));
  const wantDr = new Set(keys.filter((k) => k.kind === 'drill').map((k) => k.id));
  const [exercises, guides] = await Promise.all([
    wantEx.size ? visibleExercises() : Promise.resolve([] as CachedExercise[]),
    wantDr.size ? trainingGuides() : Promise.resolve([] as CachedGuide[]),
  ]);
  for (const ex of exercises) if (wantEx.has(ex.id)) out.set(guideKeyString({ kind: 'exercise', id: ex.id }), exerciseItem(ex));
  for (const g of guides) if (wantDr.has(g.id)) out.set(guideKeyString({ kind: 'drill', id: g.id }), drillItem(g));
  return out;
}

/* ---------------------------------- 수행 기록 · 강도 ---------------------------------- */

/**
 * 오늘 통증 · 재활 중인가 — 진행 중인 재활이 있거나 오늘 체크인의 어깨 · 팔꿈치가 '통증'이면 true.
 * 오늘 체크인이 없는데 최근 7일(lib/mechanics/fold.ts 와 같은 창)에 팔 통증이 있었으면 모름(null). 읽지 못해도 null.
 * 재활은 줄이 있는지만 본다(lib/armcare/rehab-store.ts loadActiveRehab 은 모르는 값의 줄을 null 로 돌려 놓칠 수 있다).
 */
async function painOrRehabOf(userId: string): Promise<boolean | null> {
  try {
    const todayKey = toDateKey(appNow());
    const [rehab, checkins] = await Promise.all([
      prisma.userRehabProgram.findFirst({ where: { userId, endedAt: null }, select: { id: true } }),
      prisma.dailyCheckin.findMany({
        where: { userId, date: { gte: dbDate(shiftDateKey(todayKey, -(MECHANICS_PAIN_WINDOW_DAYS - 1))), lte: dbDate(todayKey) } },
        select: { date: true, shoulder: true, elbow: true },
      }),
    ]);
    if (rehab) return true;
    const armPain = (c: { shoulder: string; elbow: string }) => hasPain({ shoulder: c.shoulder, elbow: c.elbow });
    const today = checkins.find((c) => keyOfDbDate(c.date) === todayKey);
    if (today) return armPain(today);
    return checkins.some(armPain) ? null : false;
  } catch (e) {
    logFailure('pain', e);
    return null;
  }
}

async function intensityContext(user: GuideUser): Promise<GuideIntensityContext> {
  const youth = user.birthDate ? ageFromBirthDate(user.birthDate) < YOUTH_AGE_THRESHOLD : null;
  /* 승인된 수치 정책이 없다 — 기준값을 내지 않는다(그 운동 그대로의 기록만 쓰는 정책이 승인되면 여기서 채운다) */
  return { youth, painOrRehab: await painOrRehabOf(user.id), references: [] };
}

/* ------------------------------------- 동작 ------------------------------------- */

/* 판정 규칙은 protocol.ts 한 곳 — 여기서는 Prisma · 라이브러리 캐시 · 수행 기록 · 통증 판정을 넣는다(시험은 격리 PGlite 를 넣는다) */
const server = createGuideServer({
  store: guideStore,
  performed: (userId, keys) => readPerformedEvidence(prismaSql, userId, keys),
  accessible: accessibleItems,
  intensity: intensityContext,
  log: logFailure,
});

export const guideContext = server.context;
export const claimGuide = server.claim;
export const ackGuideClaim = server.ack;
export const releaseGuideClaim = server.release;
export const hideGuide = server.hide;
export const rearmGuide = server.rearm;
export const hiddenGuides = server.hidden;
export const guideItem = server.item;
