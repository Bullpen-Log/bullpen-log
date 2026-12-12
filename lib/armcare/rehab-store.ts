import 'server-only';
import { requestCache as cache } from '@/lib/request-cache';
import { prisma } from '@/lib/prisma';
import { toDateKey } from '@/lib/pitch-stats';
import type { CachedExercise } from '@/lib/library-cache';
import { legacyExerciseIds, readRehabProgram, rehabFacts, type RehabFacts, type RehabLibraryExercise, type RehabProgramLike } from '@/lib/armcare/rehab';


const activeRow = cache(async (userId: string) => {
  // 자동 진행이 중단돼도 기존 재활 이력의 운동 제한은 유지한다.
  return prisma.userRehabProgram.findFirst({
    where: { userId, endedAt: null },
    orderBy: { startedAt: 'desc' },
  });
});

export type ActiveRehab = {
  id: string;
  program: RehabProgramLike;
};

/** 진행 중인 재활 — 없거나 모르는 값이면 null */
export async function loadActiveRehab(userId: string): Promise<ActiveRehab | null> {
  const row = await activeRow(userId);
  if (!row) return null;
  const program = readRehabProgram({
    area: row.area,
    condition: row.condition,
    severity: row.severity,
    stage: row.stage,
    stageStartedOn: row.stageStartedAt.toISOString().slice(0, 10),
    stageShortenDays: row.stageShortenDays,
    startedOn: toDateKey(row.startedAt),
  });
  return program
    ? { id: row.id, program }
    : null;
}

/** 웨이트 · 투구 계획이 보는 재활(facts.condition.rehab) — 없으면 null */
export async function loadRehabFacts(
  userId: string,
  today: Date
): Promise<RehabFacts | null> {
  const active = await loadActiveRehab(userId);
  if (!active) return null;
  const facts = rehabFacts(active.program, toDateKey(today));
  return { ...facts, stage: Math.min(2, facts.stage) as 1 | 2, throwing: 'none' as const };
}

/** 과거 체크 내역이 일반 운동으로 중복 분류되지 않도록 한다. */
export async function loadRehabExerciseIds(
  userId: string,
  library: readonly CachedExercise[],
  ownedEquipment: readonly string[]
): Promise<Set<string>> {
  const active = await loadActiveRehab(userId);
  if (!active) return new Set();
  const lib = toRehabLibrary(library);
  return new Set(
    [false, true].flatMap((lowered) =>
      legacyExerciseIds({
        ...active.program,
        lowered,
        library: lib,
        ownedEquipment,
      })
    )
  );
}

/** 라이브러리 줄 → 재활 세션이 보는 모양(근육 칸이 생기기 전에 캐시에 담긴 줄도 받는다) */
export function toRehabLibrary(
  library: readonly CachedExercise[]
): RehabLibraryExercise[] {
  return library.map((ex) => ({
    id: ex.id,
    title: ex.title,
    category: ex.category,
    intensity: ex.intensity,
    equipment: ex.equipment,
    targetMuscles: ex.targetMuscles ?? [],
  }));
}
