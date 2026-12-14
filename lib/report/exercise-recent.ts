import 'server-only';
import { readContextsFor } from '@/lib/workout/load/server';
import { viewSetLoad } from '@/lib/workout/load/gate';
import { prisma } from '@/lib/prisma';
import { toDateKey } from '@/lib/pitch-stats';
import { exercisesByIds } from '@/lib/library-cache';
import { ARMCARE_CATEGORY } from '@/lib/armcare/anatomy';
import type { DoneAmount } from '@/lib/exercise-meta';

/**
 * 이 운동을 지난번에 얼마나 했는가.
 *
 * 무게를 올릴지 횟수를 늘릴지는 지난번 숫자를 봐야 정할 수 있다. 매번
 * 기록 화면으로 넘어가 찾아보게 하면 아무도 안 본다 — 오늘 할 운동 옆에
 * 바로 붙여 둔다.
 */

/** 얼마나 옛날 것까지 볼 것인가. 반년 전 무게는 지금 기준이 되기 어렵다. */
const WINDOW_DAYS = 180;

/**
 * 한 운동에 몇 개까지 보여줄 것인가.
 *
 * 첫 줄에는 지난번 하나만 낸다. 펼치면 그 아래로 더 나오는데, 흐름을 보는
 * 것이 목적이라 다섯이면 충분하다. 스무 개를 늘어놓으면 읽지 않는다.
 */
const KEEP = 5;

export type PastAmount = DoneAmount & {
  /** 'YYYY-MM-DD' */
  date: string;
};

/**
 * 운동별 지난 기록. 오래된 것이 아니라 최근 것이 앞에 온다.
 *
 * 숫자를 하나도 안 적은 날은 빼고 읽는다. 체크만 하고 넘어간 날은 "했다"는
 * 것만 알 뿐 얼마나 했는지 모르는데, 그것을 '지난번 기록'이라고 보여주면
 * 증량을 정하는 데 쓸 수가 없다. 그런 날은 없는 것과 같다.
 */
export async function recentAmounts(
  userId: string,
  exerciseIds: string[],
  today: Date
): Promise<Map<string, PastAmount[]>> {
  const result = new Map<string, PastAmount[]>();
  if (exerciseIds.length === 0) return result;

  const todayKey = toDateKey(today);
  const midnight = new Date(`${todayKey}T00:00:00.000Z`);
  const from = new Date(midnight);
  from.setUTCDate(from.getUTCDate() - WINDOW_DAYS);

  const logs = await prisma.userExerciseLog.findMany({
    where: {
      userId,
      exerciseId: { in: exerciseIds },
      completed: true,
      // 오늘 것은 뺀다. 지금 적고 있는 숫자를 '지난번'이라고 보여줄 수는 없다.
      date: { gte: from, lt: midnight },
      OR: [
        { setsDone: { not: null } },
        { repsDone: { not: null } },
        { holdSecondsDone: { not: null } },
        { weightKg: { not: null } },
      ],
    },
    orderBy: { date: 'desc' },
    select: {
      exerciseId: true,
      date: true,
      setsDone: true,
      repsDone: true,
      holdSecondsDone: true,
      weightKg: true,
    },
  });

  /*
   * EX-LOAD01 — '지난번' kg 은 미리 채워도 되는 값만(lib/workout/load/gate.ts prefillKg): 같은 뜻의 자유 중량 · 같은 운동의 도구 무게.
   * 맨몸 운동에 옛 앱이 보낸 kg · 판이 없는 날의 확인 전 kg · 기구 정체를 모르는 케이블 · 머신 설정값(GPT 서브1 결정)은 null —
   * 횟수 · 시간 · 날짜는 그대로 둔다. 요약 줄의 근거는 그날 판(얼린 계약 · 장비)이다.
   */
  const days = logs.length
    ? await prisma.trainingSession.findMany({
        where: { userId, date: { in: [...new Set(logs.map((l) => l.date.getTime()))].map((t) => new Date(t)) } },
        select: { id: true, date: true },
      })
    : [];
  const sessionOfDay = new Map(days.map((d) => [d.date.getTime(), d.id]));
  const ctxOf = await readContextsFor(logs.map((l) => ({ exerciseId: l.exerciseId, sessionId: sessionOfDay.get(l.date.getTime()) ?? null })));
  const safeKg = (l: (typeof logs)[number]) =>
    l.weightKg == null ? null : viewSetLoad(ctxOf(l.exerciseId, sessionOfDay.get(l.date.getTime()) ?? null), { weightKg: l.weightKg }).prefillKg;

  /*
   * 운동별로 최근 몇 개만 남긴다.
   *
   * 조회를 운동마다 따로 하면 열다섯 번을 왕복하게 되므로 한 번에 읽고
   * 여기서 나눈다. 이미 최근 순으로 정렬돼 와서 앞에서부터 채우면 된다.
   */
  for (const log of logs) {
    const kept = result.get(log.exerciseId);
    const row = { ...log, weightKg: safeKg(log), date: toDateKey(log.date) };
    if (kept == null) {
      result.set(log.exerciseId, [row]);
    } else if (kept.length < KEEP) {
      kept.push(row);
    }
  }

  return result;
}

/**
 * 최근에 한 운동 — 가장 최근 것부터, 한 번씩만.
 *
 * 운동 중에 운동을 바꿀 때 '늘 하던 것'을 바로 집게 한다(운동 화면의 교체 창).
 * 400개를 찾아 넘기는 것보다, 지난주에 한 것을 다시 고르는 일이 훨씬 잦다.
 *
 * 오늘 것은 뺀다. 오늘 한 것은 이미 오늘 목록에 있다.
 *
 * 트레이닝 운동만 센다. 기록 표(UserExerciseLog)에는 암케어 루틴 · 재활 체크(둘 다 분류 '암케어')도 같은 모양으로 쌓이는데,
 * 그것이 '최근 한 운동'으로 교체 창에 올라왔다(2026-10-16 점검 11). 매일 일정은 암케어를 넣지 않으니(lib/report/theme.ts)
 * 일정 만들기 쪽 차례에는 영향이 없다. 운동 표에 없는 id(지운 운동)도 함께 빠진다.
 */
export async function recentExerciseIds(userId: string, today: Date, limit = 12): Promise<string[]> {
  return (await swapHistory(userId, today, limit)).recentIds;
}

// 직접 고르는 목록은 최근 순서를 유지하고, 자동 교체 후보에는 어제 마친 종목 전체를 전달한다.
export async function swapHistory(userId: string, today: Date, limit = 12) {
  const midnight = new Date(`${toDateKey(today)}T00:00:00.000Z`);
  const from = new Date(midnight);
  /* 두 달이면 '요즘 하는 운동'으로 충분하다 — 날짜로만 자른다(하루 열 줄 남짓이라 6백 줄 안, id 한 칸만 읽는다) */
  from.setUTCDate(from.getUTCDate() - 60);

  const logs = await prisma.userExerciseLog.findMany({
    where: { userId, completed: true, date: { gte: from, lt: midnight } },
    orderBy: { date: 'desc' },
    select: { exerciseId: true, date: true },
  });

  /* 분류는 캐시에서(lib/library-cache.ts) — DB 를 다시 가지 않는다 */
  const training = new Set(
    (await exercisesByIds([...new Set(logs.map((l) => l.exerciseId))]))
      .filter((ex) => ex.category !== ARMCARE_CATEGORY)
      .map((ex) => ex.id)
  );

  const ids: string[] = [];
  const seen = new Set<string>();
  for (const { exerciseId } of logs) {
    if (seen.has(exerciseId) || !training.has(exerciseId)) continue;
    seen.add(exerciseId);
    ids.push(exerciseId);
    if (ids.length >= limit) break;
  }
  const yesterday = midnight.getTime() - 86_400_000;
  const yesterdayIds = new Set(logs.filter(l =>
    l.date.getTime() === yesterday && training.has(l.exerciseId)
  ).map(l => l.exerciseId));
  return { recentIds: ids, yesterdayIds };
}

/** 지난 판의 세트 하나 — 운동 화면 세트 줄의 '지난' 값(Hevy 의 PREVIOUS 칸처럼 세트 번호끼리) */
export type PastSet = { weightKg: number | null; reps: number | null; holdSeconds: number | null };

/**
 * 운동마다 오늘 앞 가장 최근 날의 세트들(세트 번호 차례) — 운동 화면이 세트 줄마다 '지난 80kg × 5'를 보이고 누르면 그 값을 칸에 넣는다.
 * kg 을 보여도 되는지(EX-LOAD01 prefillKg)는 부르는 쪽이 요약 줄(recentAmounts)의 kg 이 있을 때만 남긴다.
 */
export async function recentSets(userId: string, exerciseIds: string[], today: Date): Promise<Map<string, PastSet[]>> {
  const result = new Map<string, PastSet[]>();
  if (exerciseIds.length === 0) return result;
  const midnight = new Date(`${toDateKey(today)}T00:00:00.000Z`);
  const from = new Date(midnight);
  from.setUTCDate(from.getUTCDate() - WINDOW_DAYS);
  const rows = await prisma.userExerciseSet.findMany({
    where: { userId, exerciseId: { in: exerciseIds }, date: { gte: from, lt: midnight }, enteredById: null },
    orderBy: [{ date: 'desc' }, { setNo: 'asc' }],
    select: { exerciseId: true, date: true, sessionId: true, weightKg: true, reps: true, holdSeconds: true },
    // ponytail: 운동 수 × 넉넉한 세트 수만 읽는다 — 한 운동의 지난 판이 이보다 길면 잘린다
    take: exerciseIds.length * 40,
  });
  const first = new Map<string, string>();
  for (const r of rows) {
    const sid = first.get(r.exerciseId) ?? r.sessionId;
    first.set(r.exerciseId, sid);
    if (r.sessionId !== sid) continue;
    const list = result.get(r.exerciseId) ?? [];
    list.push({ weightKg: r.weightKg, reps: r.reps, holdSeconds: r.holdSeconds });
    result.set(r.exerciseId, list);
  }
  return result;
}
