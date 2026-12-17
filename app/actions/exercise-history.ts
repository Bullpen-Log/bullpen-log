'use server';

import { allowFeature } from '@/lib/release-gate';
import { appNow } from '@/lib/clock';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/dal';
import { toDateKey } from '@/lib/pitch-stats';
import { validRecordDate } from '@/lib/workout/record-model';
import { buildExerciseHistory, type ExerciseHistory } from '@/lib/workout/history';
import { viewSetLoad } from '@/lib/workout/load/gate';
import { currentContracts, readContextsFor, readSetLoads } from '@/lib/workout/load/server';
import { resolveRecordingContract } from '@/lib/workout/load/contract';

/**
 * 운동 하나의 지난 기록 — 운동별 기록 화면(components/exercise-history.tsx)이
 * 열릴 때 부른다.
 *
 * 운동 화면·라이브러리·트레이닝의 날짜별 기록, 세 곳에서 같은 것을 연다.
 * 화면을 열 때 미리 싣지 않고 누를 때 받는다 — 운동 화면에 열 개 운동의 1년치
 * 기록을 미리 실으면 화면이 무거워지는데, 보는 것은 그중 한두 개다.
 *
 * 읽기만 하고, 로그인한 사람 자기 기록만 읽는다.
 */

/** 얼마나 옛날 것까지 볼 것인가. 1년 전 무게는 지금 기준이 되기 어렵다. */
const WINDOW_DAYS = 365;
/** 한 번에 읽는 세트 줄 수 한도 */
const SET_LIMIT = 4000;

export async function exerciseHistory(input: {
  exerciseId: string;
  /**
   * 운동 화면에서 열었으면 지금 하는 판의 번호. 그 판의 세트와 그날 요약은
   * 뺀다 — 지금 적고 있는 것을 '지난 기록'이라고 보여줄 수는 없다.
   */
  excludeSessionId?: string;
  /** Historical detail: strictly before this day. */
  beforeDate?: string;
}): Promise<{ history: ExerciseHistory; note: string | null } | { error: string }> {
  allowFeature('training');
  const user = await requireUser();
  const exerciseId = typeof input?.exerciseId === 'string' ? input.exerciseId : '';
  if (!exerciseId) return { error: '운동을 찾을 수 없어요.' };

  if (input.beforeDate != null && !validRecordDate(input.beforeDate)) return { error: '날짜를 확인해 주세요.' };
  const todayKey = input.beforeDate ?? toDateKey(appNow());
  const before = input.beforeDate ? new Date(`${input.beforeDate}T00:00:00Z`) : null;
  const from = new Date(`${todayKey}T00:00:00.000Z`);
  from.setUTCDate(from.getUTCDate() - WINDOW_DAYS);

  const session =
    typeof input.excludeSessionId === 'string' && input.excludeSessionId
      ? await prisma.trainingSession.findFirst({
          where: { id: input.excludeSessionId, userId: user.id },
          select: { id: true, date: true },
        })
      : null;

  const [allSets, logs, note, olderSet, olderLog] = await Promise.all([
    prisma.userExerciseSet.findMany({
      where: {
        userId: user.id,
        exerciseId,
        date: { gte: from, ...(before ? { lt: before } : {}) },
        ...(session && { sessionId: { not: session.id } }),
      },
      orderBy: [{ date: 'desc' }, { setNo: 'asc' }],
      select: {
        id: true,
        sessionId: true,
        date: true,
        setNo: true,
        weightKg: true,
        reps: true,
        holdSeconds: true,
      },
      /* 하루 열 세트를 1년 내내 해도 넘지 않는다. 끝없이 읽지 않게 막아 둔다 — 하나 더 읽어 넘쳤는지 안다(넘치면 옛 쪽이 빠진 것) */
      take: SET_LIMIT + 1,
    }),
    prisma.userExerciseLog.findMany({
      where: {
        userId: user.id,
        exerciseId,
        completed: true,
        date: { gte: from, ...(session ? { not: session.date } : {}), ...(before ? { lt: before } : {}) },
      },
      orderBy: { date: 'desc' },
      select: {
        date: true,
        setsDone: true,
        repsDone: true,
        holdSecondsDone: true,
        weightKg: true,
      },
    }),
    prisma.userExerciseNote.findUnique({
      where: { userId_exerciseId: { userId: user.id, exerciseId } },
      select: { body: true },
    }),
    /* 조회 기간 앞에도 기록이 있나 — 있으면 최고 기록은 '최근 1년', 신기록 날은 앞의 최고를 몰라 가리지 않는다(기록 탭 운동 상세) */
    prisma.userExerciseSet.findFirst({ where: { userId: user.id, exerciseId, date: { lt: from } }, select: { id: true } }),
    prisma.userExerciseLog.findFirst({ where: { userId: user.id, exerciseId, completed: true, date: { lt: from } }, select: { date: true } }),
  ]);

  /* 한도를 넘겼으면 가장 옛 날의 세트는 일부만 왔을 수 있다 — 그날을 통째로 빼고, 최고 · 신기록은 '최근 기록'으로 낮춰 말한다 */
  const capped = allSets.length > SET_LIMIT;
  const cutDate = capped ? allSets[SET_LIMIT].date.getTime() : null;
  const sets = cutDate == null ? allSets : allSets.slice(0, SET_LIMIT).filter((s) => s.date.getTime() !== cutDate);

  /*
   * EX-LOAD01 — 줄마다 읽기 관문(lib/workout/load/gate.ts)을 지난다. 견줌 열쇠(key) · 기구 이름(setup) · 서로 다른 무게 도구(parts)도
   * 넘긴다 — 최고 · 1RM · 양은 같은 열쇠끼리만(buildExerciseHistory), 기구 이름 · 양손 무게는 그 세트에 보인다. 세트는 그 판에 얼린 계약 · 장비로, 요약 줄은 그날 판(있으면)으로,
   * 판이 없으면 '확인 전'. 최고 · 총량 · 1RM 은 관문을 지난 값만, 화면의 kg 은 보일 값만 — 옛 화면도 같은 답(kind 는 예전 셋)을 받는다.
   */
  const logSessions = logs.length
    ? await prisma.trainingSession.findMany({
        where: { userId: user.id, date: { in: logs.map((l) => l.date) } },
        select: { id: true, date: true },
      })
    : [];
  const sessionOfDate = new Map(logSessions.map((x) => [toDateKey(x.date), x.id]));
  const [ctxOf, structuredLoads, current] = await Promise.all([
    readContextsFor([
      ...sets.map((s) => ({ exerciseId, sessionId: s.sessionId })),
      ...logSessions.map((x) => ({ exerciseId, sessionId: x.id })),
    ]),
    readSetLoads(sets.map((s) => s.id)),
    currentContracts([exerciseId]),
  ]);
  const contract = current.get(exerciseId) ?? resolveRecordingContract({ equipment: [] });
  const gatedSets = sets.map(({ id, sessionId, ...s }) => {
    const v = viewSetLoad(ctxOf(exerciseId, sessionId), { weightKg: s.weightKg, snapshot: structuredLoads.get(id) ?? null });
    return { ...s, date: toDateKey(s.date), weightKg: v.displayKg, metricKg: v.metricKg, e1rmKg: v.e1rmKg, loadStatus: v.status, rawKg: v.rawKg, band: v.band, key: v.key, setup: v.setup, parts: v.parts };
  });
  const gatedLogs = logs.map((l) => {
    const key = toDateKey(l.date);
    const v = viewSetLoad(ctxOf(exerciseId, sessionOfDate.get(key) ?? null), { weightKg: l.weightKg });
    return { ...l, date: key, weightKg: v.displayKg, metricKg: v.metricKg, e1rmKg: v.e1rmKg, loadStatus: v.status, rawKg: v.rawKg, key: v.key };
  });

  const history = buildExerciseHistory(gatedSets, gatedLogs, todayKey, contract);
  const windowLimited = olderSet != null || olderLog != null;
  return {
    history: { ...history, windowLimited, ...(capped ? { capped } : {}), ...(windowLimited || capped ? { recordDates: [], recordSets: {} } : {}) },
    note: note?.body ?? null,
  };
}
