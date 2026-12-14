import { ARMCARE_CATEGORY, type ArmcareAreaKey } from '@/lib/armcare/anatomy';

import { intensityLevel } from '@/lib/exercise-meta';
import { canDo } from '@/lib/report/equipment';
import { areaLabel, REHAB_AREAS, LEGACY_NAMES, type RehabStage } from '@/lib/armcare/rehab-regions';

export type RehabConditionKey =
  | 'impingement'
  | 'cuff-tendinopathy'
  | 'slap'
  | 'ucl'
  | 'flexor-pronator'
  | 'posterior-impingement';

type ConditionSpec = {
  label: string;
  area: ArmcareAreaKey;
  add: Partial<Record<RehabStage, string[]>>;
  remove: Partial<Record<RehabStage, string[]>>;
};

export const REHAB_CONDITIONS: Record<RehabConditionKey, ConditionSpec> = {
  'impingement': {"label": "어깨 충돌증후군", "area": "shoulder-top", "remove": {}, "add": {}},
  'cuff-tendinopathy': {"label": "회전근개 건염", "area": "shoulder-top", "remove": {}, "add": {"2": ["시티드 외회전 에센트릭 오버로드"]}},
  'slap': {"label": "관절와순 손상(SLAP)", "area": "shoulder-front", "remove": {"2": ["프론 로우 + 외회전"]}, "add": {"2": ["크로스바디 스트레치"], "3": ["밴드 하이 바이셉스 컬"]}},
  'ucl': {"label": "UCL 부분 손상", "area": "elbow-inner", "remove": {}, "add": {}},
  'flexor-pronator': {"label": "굴곡-회내근 손상", "area": "elbow-inner", "remove": {}, "add": {}},
  'posterior-impingement': {"label": "팔꿈치 후방 충돌", "area": "elbow-back", "remove": {}, "add": {}},
};

export const REHAB_CONDITION_KEYS = Object.keys(
  REHAB_CONDITIONS
) as RehabConditionKey[];

export function isRehabCondition(value: unknown): value is RehabConditionKey {
  return (
    typeof value === 'string' &&
    (REHAB_CONDITION_KEYS as readonly string[]).includes(value)
  );
}

/** 카드 제목 — 병명이 있으면 병명, 없으면 부위 */
export function rehabTitle(area: ArmcareAreaKey, condition: RehabConditionKey | null) {
  return condition ? REHAB_CONDITIONS[condition].label : areaLabel(area);
}

/* ─────────────────────────────── 단계별 운동 ─────────────────────────────── */

// 과거 운동 기록을 구별하기 위한 이름만 복원한다.
export function legacyNames(area: ArmcareAreaKey, condition: RehabConditionKey | null, stage: RehabStage): string[] {
  const rule = condition ? REHAB_CONDITIONS[condition] : null;
  const names = LEGACY_NAMES[area][stage - 1].filter(name => !rule?.remove[stage]?.includes(name));
  return [...new Set([...names, ...(rule?.add[stage] ?? [])])];
}

export const ONE_ARM_PLYO = [
  '90/90 플라이오볼 벽 드리블',
  '프론 90/90 플라이오볼 드롭',
  '싱글암 90/90 플라이오볼 벽 던지기',
] as const;
export const TWO_HAND_MEDBALL = [
  '톨닐링 메디신볼 체스트 패스',
  '톨닐링 메디신볼 오버헤드 스로우',
] as const;

/** 설계에 적힌 운동 이름 전부 — 자가 시험이 라이브러리에 다 있는지 본다 */
export function allRehabExerciseNames(): string[] {
  const names = new Set<string>();
  for (const area of REHAB_AREAS) {
    for (const stage of [1, 2, 3, 4] as const) {
      for (const m of legacyNames(area, null, stage)) names.add(m);
    }
  }
  for (const key of REHAB_CONDITION_KEYS) {
    const c = REHAB_CONDITIONS[key];
    for (const stage of [1, 2, 3, 4] as const) {
      for (const m of legacyNames(c.area, key, stage)) names.add(m);
    }
  }
  for (const name of TWO_HAND_MEDBALL) names.add(name);
  return [...names];
}

/* ─────────────────────── 운동 기록 중 재활 체크 가려내기 ─────────────────────── */

/** 이 재활의 운동 이름 전부 — 네 단계 + 병명 차이 + 플라이오볼 대신 넣는 두 손 메디신볼 */
export type RehabLibraryExercise = {
  id: string;
  title: string;
  category: string;
  intensity: string;
  equipment: string[];
  targetMuscles: string[];
};

// 과거 기록만 해석한다. 기존 영상의 고정 ID를 따라가며, 현재 이름이 같은 다른 영상은 고르지 않는다.
// 흉추 모빌리티 시리즈 → 흉추 3방향 모빌리티는 과거 목록 01 #14와 lib/shoot/refs.json의 동일 영상이다.
const legacyVideoIds = new Map([
  ['톨닐링 메디신볼 체스트 패스', 'cde9adcf-0e92-4930-b6ae-f5da3fe602ba'],
  ['톨닐링 메디신볼 오버헤드 스로우', '89b14e01-8ca7-4b08-a79b-bc043d6ff140'],
  ['흉추 3방향 모빌리티', 'b4cc6903-d731-4fb3-92a5-bc33eea1bb15'],
]);

export function legacyExerciseIndex<T extends { id: string; title: string }>(library: readonly T[]) {
  const byTitle = new Map(library.map(ex => [ex.title, ex]));
  for (const [name, id] of legacyVideoIds) {
    const original = library.find(ex => ex.id === id);
    if (original) byTitle.set(name, original);
  }
  return byTitle;
}

/** 기존 회원의 운동 이력을 분류하기 위한 ID 집합. */
export function legacyExerciseIds({ area, condition, stage, lowered, library, ownedEquipment }: {
  area: ArmcareAreaKey;
  condition: RehabConditionKey | null;
  stage: RehabStage;
  lowered: boolean;
  library: readonly RehabLibraryExercise[];
  ownedEquipment: readonly string[];
}): string[] {
  const effective = (lowered ? Math.max(1, stage - 1) : stage) as RehabStage;
  const byTitle = legacyExerciseIndex(library);
  const owned = new Set(ownedEquipment);
  const doable = (ex: RehabLibraryExercise) =>
    ownedEquipment.length === 0 || canDo(ex, owned);

  const moves = legacyNames(area, condition, effective);
  const planned = new Set(moves.map(name => byTitle.get(name)?.id));
  const taken = new Set<string>();
  for (const name of moves) {
    const ex = byTitle.get(name);
    if (!ex || taken.has(ex.id)) continue;
    if (doable(ex)) {
      taken.add(ex.id);
      continue;
    }
    let sub: RehabLibraryExercise | undefined;
    if ((ONE_ARM_PLYO as readonly string[]).includes(name)) {
      sub = TWO_HAND_MEDBALL.map((name) => byTitle.get(name)).find(
        (alt): alt is RehabLibraryExercise =>
          alt != null && !taken.has(alt.id) && !planned.has(alt.id) && doable(alt)
      );
    } else {
      const muscle = ex.targetMuscles[0];
      const level = intensityLevel(ex.intensity);
      sub = muscle
        ? library
            .filter(
              (alt) =>
                alt.category === ARMCARE_CATEGORY &&
                alt.id !== ex.id &&
                !taken.has(alt.id) &&
                !planned.has(alt.id) &&
                alt.targetMuscles[0] === muscle &&
                intensityLevel(alt.intensity) <= level &&
                doable(alt)
            )
            /* 원래 것에 가장 가까운 강도부터, 같으면 이름 차례 — 새로고침에 바뀌지 않게 */
            .sort(
              (a, b) =>
                intensityLevel(b.intensity) - intensityLevel(a.intensity) ||
                a.title.localeCompare(b.title, 'ko')
            )[0]
        : undefined;
    }
    if (sub) taken.add(sub.id);
  }
  return [...taken];
}
