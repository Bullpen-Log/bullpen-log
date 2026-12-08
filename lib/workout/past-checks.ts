import type { PrismaClient } from '@prisma/client';

/**
 * RECORDS-HOME-QUICK-ENTRY-STATS — 기록 달력에서 지난 날(어제 ~ 7일 전)에 빠뜨린 운동을 '했어요'로 체크한다.
 *
 * 순수 모듈이라 앱(React Native)도 같은 규칙(날짜 창 · 묶음)을 읽는다 — 'server-only' · 런타임 prisma · Next · 라이브러리 캐시를 부르지 않는다.
 * 쓰기는 기존 완료 표시(UserExerciseLog, 열쇠 userId_exerciseId_date · completed)만 쓴다. 세션 · 프로그램 · 운동 메모 · 세트 · 계획은 만들지도
 * 바꾸지도 않는다. 그날 진행 중인 운동(ACTIVE)이 있으면 묶음 전체를 거절한다(트레이닝 화면에서 이어서).
 * 고를 수 있는 운동(allowed)은 서버만 정한다(app/actions/app-training-parts.ts) — 앱이 보낸 계획 · 목록은 믿지 않는다.
 */

export const PAST_CHECK_DAYS = 7;
export const PAST_CHECK_MAX = 30;

const ARMCARE = '암케어';
const DAY_MS = 86400000;
const WINDOW_TEXT = '어제부터 7일 전까지만 기록할 수 있어요.';

function dayMs(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  /* Date 는 2026-02-30 을 조용히 3월로 넘긴다 — 되돌려 찍어 같은지 본다 */
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) return null;
  return ms;
}

/** 어제 ~ 7일 전(포함)의 바른 날짜만. 오늘 · 미래 · 8일 전 · 없는 날짜는 아니다. */
export function pastCheckDate(date: unknown, today: string): date is string {
  const d = dayMs(date);
  const t = dayMs(today);
  if (d == null || t == null) return false;
  const diff = Math.round((t - d) / DAY_MS);
  return diff >= 1 && diff <= PAST_CHECK_DAYS;
}

export type PastExercise = { id: string; title: string };
export type PastCatalogExercise = { id: string; title: string; category: string };
export type PastWorkout = {
  date: string;
  active: boolean;
  /** 이미 한 것(완료 체크 또는 세트가 있는 것) — 화면에서 읽기만 */
  recorded: PastExercise[];
  /** 그날 기록에 있지만 아직 안 한 것 — 먼저 고를 칸, 기록 차례 그대로 */
  plan: PastExercise[];
  /** 보이는 운동 목록(암케어 뺌), 받은 차례 그대로 · 같은 것은 한 번 */
  catalog: PastCatalogExercise[];
};

type RecordRow = { id: string; title: string; category: string; done: boolean; sets: readonly unknown[] | null; method?: string };

export function pastWorkoutOf(input: {
  date: string;
  active: boolean;
  record: RecordRow[];
  catalog: { id: string; title: string; category: string }[];
}): PastWorkout & { allowed: ReadonlySet<string> } {
  const order: string[] = [];
  const rows = new Map<string, { title: string; recorded: boolean }>();
  for (const r of input.record) {
    if (r.category === ARMCARE || r.method === 'drill') continue;
    const recorded = r.done || (r.sets?.length ?? 0) > 0;
    const seen = rows.get(r.id);
    if (seen) seen.recorded ||= recorded;
    else {
      rows.set(r.id, { title: r.title, recorded });
      order.push(r.id);
    }
  }
  const recorded: PastExercise[] = [];
  const plan: PastExercise[] = [];
  for (const id of order) {
    const row = rows.get(id)!;
    (row.recorded ? recorded : plan).push({ id, title: row.title });
  }
  const catalog: PastCatalogExercise[] = [];
  const inCatalog = new Set<string>();
  for (const c of input.catalog) {
    if (c.category === ARMCARE || inCatalog.has(c.id)) continue;
    inCatalog.add(c.id);
    catalog.push({ id: c.id, title: c.title, category: c.category });
  }
  return {
    date: input.date,
    active: input.active,
    recorded,
    plan,
    catalog,
    allowed: new Set([...order, ...inCatalog]),
  };
}

export type PastGateUser = { trainingSetupAt: Date | null } | null;

export function pastCheckGate(
  user: PastGateUser,
  date: unknown,
  today: string
): { error: string; code: 'auth' | 'locked' | 'window'; to?: string } | null {
  if (!user) return { error: '로그인이 필요해요.', code: 'auth', to: '/login' };
  if (user.trainingSetupAt == null) return { error: '트레이닝 첫 설정을 먼저 마쳐 주세요.', code: 'locked', to: '/training/setup' };
  if (!pastCheckDate(date, today)) return { error: WINDOW_TEXT, code: 'window' };
  return null;
}

export type PastCheckResult =
  | { ok: true; added: string[]; already: string[] }
  | { error: string; code: 'invalid' | 'window' | 'active' | 'conflict'; rejected?: string[] };

const ATTEMPTS = 3;

/** 직렬화 충돌(P2034 · 40001) · 동시에 같은 줄을 만든 유일값 충돌(P2002)만 다시 해 본다 */
function retryable(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; message?: unknown; meta?: { code?: unknown } };
  if (e.code === 'P2034' || e.code === 'P2002' || e.code === '40001' || e.meta?.code === '40001') return true;
  return typeof e.message === 'string' && /40001|could not serialize/i.test(e.message);
}

type Outcome = { ok: true; added: string[]; already: string[] } | { error: string; code: 'active' };

export async function savePastChecks(
  db: PrismaClient,
  userId: string,
  date: string,
  ids: unknown,
  allowed: ReadonlySet<string>,
  today: string
): Promise<PastCheckResult> {
  if (!pastCheckDate(date, today)) return { error: WINDOW_TEXT, code: 'window' };
  if (Array.isArray(ids) && ids.length > PAST_CHECK_MAX) return { error: `한 번에 ${PAST_CHECK_MAX}개까지 저장할 수 있어요.`, code: 'invalid' };
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.some((id) => typeof id !== 'string') ||
    new Set(ids).size !== ids.length
  )
    return { error: '운동을 다시 골라 주세요.', code: 'invalid' };
  /* 그새 고를 수 없게 된 운동(숨김 · 암케어로 옮김 등) — 무엇인지 알려 앱이 빼고 다시 저장하게 한다(쓰기 없음) */
  const rejected = (ids as string[]).filter((id) => !allowed.has(id));
  if (rejected.length) return { error: '고를 수 없게 된 운동을 뺐어요. 다시 저장해 주세요.', code: 'invalid', rejected };
  const list = ids as string[];
  const at = new Date(`${date}T00:00:00Z`);

  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction(
        async (tx): Promise<Outcome> => {
          const session = await tx.trainingSession.findUnique({
            where: { userId_date: { userId, date: at } },
            select: { status: true },
          });
          if (session?.status === 'ACTIVE')
            return { error: '진행 중인 운동이 있어요. 트레이닝에서 이어서 기록해 주세요.', code: 'active' };
          const [sets, logs] = await Promise.all([
            tx.userExerciseSet.findMany({
              where: { userId, date: at, exerciseId: { in: list } },
              select: { exerciseId: true },
              distinct: ['exerciseId'],
            }),
            tx.userExerciseLog.findMany({
              where: { userId, date: at, exerciseId: { in: list } },
              select: { exerciseId: true, completed: true },
            }),
          ]);
          const setBacked = new Set(sets.map((s) => s.exerciseId));
          const logOf = new Map(logs.map((l) => [l.exerciseId, l.completed]));
          const added: string[] = [];
          const already: string[] = [];
          for (const exerciseId of list) {
            const completed = logOf.get(exerciseId);
            if (completed === true || setBacked.has(exerciseId)) {
              already.push(exerciseId);
              continue;
            }
            const key = { userId, exerciseId, date: at };
            /* 적어 둔 양(setsDone · weightKg …)은 그대로 두고 완료만 켠다 */
            if (completed === false) await tx.userExerciseLog.update({ where: { userId_exerciseId_date: key }, data: { completed: true } });
            else await tx.userExerciseLog.create({ data: { ...key, completed: true } });
            added.push(exerciseId);
          }
          return { ok: true, added, already };
        },
        { isolationLevel: 'Serializable' }
      );
    } catch (err) {
      if (!retryable(err)) throw err;
      if (attempt >= ATTEMPTS) return { error: '저장하지 못했어요. 다시 시도해 주세요.', code: 'conflict' };
    }
  }
}
