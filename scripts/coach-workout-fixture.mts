import * as H from './coach-v2-harness.mts';
import { measuredMinutes } from '@/lib/report/custom-workout';
import assert from 'node:assert/strict';
import { readDailyPlan } from '@/lib/report/daily-plan';
type Entry = [string, string, string, string, string?, number?, number?, number?];
const date = H.dbDate(H.today);
export async function prepare(userId: string, mode?: string) {
  const upper = mode === 'upper';
  const entries: Entry[] = [
    ['폼롤러 등 회전', '모빌리티', '등', '회전', 'mobility', 1, 6, 10],
    ['고관절 스트레칭', '모빌리티', '고관절', '기타', 'mobility', 1, 6, 10],
    ...((upper
      ? [
          ['덤벨 벤치 프레스', '상체 스트렝스', '가슴', '밀기'],
          ['덤벨 로우', '상체 스트렝스', '등', '당기기'],
          ['덤벨 숄더 프레스', '상체 스트렝스', '어깨', '밀기'],
          ['덤벨 컬', '상체 스트렝스', '팔', '당기기'],
        ]
      : [
          ['바벨 백 스쿼트', '하체 스트렝스', '하체', '스쿼트'],
          ['루마니안 데드리프트', '하체 스트렝스', '하체', '힌지'],
          ['덤벨 리버스 런지', '하체 스트렝스', '하체', '런지'],
          ['카프 레이즈', '하체 스트렝스', '종아리', '기타'],
        ]) as Entry[]),
    ['데드 버그', '코어', '복부', '코어', 'core', 3, 10, 45],
  ];
  const list = entries.map(
    ([title, category, part, movementPattern, slot = 'main', sets = 3, reps = 5, restSeconds = 90], i) => ({
      slot,
      id: '99672396-0335-4fb8-beb1-d02d04b0ac' + (i + (upper ? 20 : 10)),
      title,
      category,
      bodyParts: [part],
      movementPattern,
      description: 'test',
      intensity: i === 2 ? '높음' : slot === 'main' ? '중간' : '낮음',
      equipment: slot === 'main' ? [upper || i === 4 ? '덤벨' : '바벨'] : [],
      sets: i === 4 || i === 5 ? 2 : sets,
      reps,
      restSeconds,
    })
  );
  for (const { slot, ...data } of list) {
    assert.ok(slot);
    await H.raw.exerciseVideo.upsert({ where: { id: data.id }, create: data, update: {} });
  }
  await H.raw.user.update({ where: { id: userId }, data: { trainingLevel: '중급' } });
  await H.raw.dailyCheckin.create({
    data: { userId, date, shoulder: '정상', elbow: '정상', sleep: '보통', condition: 8, preferredParts: [] },
  });
  if (mode === 'empty') return;
  const plan = {
    version: 1,
    goal: '근력 향상',
    sourceKind: 'weight',
    sourceMinutes: 60,
    requestedMinutes: 60,
    minutes: 60,
    estimatedMinutes: 60,
    theme: { key: upper ? 'upper' : 'lower', label: upper ? '상체' : '하체', reason: 'test' },
    basis: [],
    excluded: [],
    notes: [],
    picks: list.map((x) => ({ slot: x.slot, exerciseId: x.id })),
  };
  plan.estimatedMinutes = measuredMinutes(readDailyPlan(plan)!, new Map(list.map((x) => [x.id, x])));
  await H.raw.dailyTrainingSetup.create({
    data: { userId, date, availableEquipment: ['바벨', '덤벨'], plan, generatedAt: new Date() },
  });
  if (mode === 'started')
    await H.raw.userExerciseLog.create({ data: { userId, date, exerciseId: list[2].id, completed: true } });
  return plan.estimatedMinutes;
}

export async function seedAlternatives() {
  const extra: [string, string, string, string, string[]][] = [
    ['사이드 플랭크', '코어', '복부', '코어', []],
    ['덤벨 스텝업', '하체 스트렝스', '하체', '스텝업', ['덤벨']],
    ['레그 프레스', '하체 스트렝스', '하체', '스쿼트', ['머신']],
    ['바벨 런지', '하체 스트렝스', '하체', '런지', ['바벨']],
  ];
  for (const [i, [title, category, part, movementPattern, equipment]] of extra.entries()) {
    const data = {
      id: '99672396-0335-4fb8-beb1-d02d04b0ac' + (30 + i),
      title,
      category,
      bodyParts: [part],
      movementPattern,
      equipment,
      description: 'test',
      intensity: i ? '중간' : '낮음',
      sets: 3,
      reps: 8,
      restSeconds: 60,
    };
    await H.raw.exerciseVideo.upsert({ where: { id: data.id }, create: data, update: {} });
  }
}
