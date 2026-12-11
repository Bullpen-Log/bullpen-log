/**
 * 2026-12-11 김민: 워밍업 루틴 다섯을 짧게 다시 짜고, 안 쓰는 워밍업 운동 아홉을 지운다.
 *
 * 예전 루틴은 동작마다 2~3세트 · 쉬는 시간 최대 180초라 공통 + 그날 루틴이 30~38분 걸렸다. 이제 모든 동작이 1세트이고
 * 바로 다음 동작으로 넘어가 공통(약 2분) + 그날(약 2~3분) = 4~5분이다. 횟수는 루틴 줄의 안내(note)에 적는다 — 다른 분류에서
 * 가져온 운동(90/90 힙 스위치 · 내전근 록백 · 막대 숄더 디스로케이트 · 하프닐링 튜빙 외회전 90도)의 라이브러리 처방(2세트)은
 * 하루 일정에서 그대로 쓰기 때문이다.
 *
 * 지우는 아홉은 기록 · 세트 · 즐겨찾기 · 메모가 0 일 때만 지운다(하나라도 있으면 아무것도 안 바꾼다). 저장소의 영상 파일은 남긴다.
 * 촬영 계획(lib/shoot/plan-data.json) · 촬영 체크는 그대로 둔다 — 아홉 모두 이미 찍었고(2주차 '찍음'), 번호판 번호가 찍은 영상
 * 파일 이름이라 빼고 번호를 다시 매기면 찍은 영상과 어긋난다. 운동이 없는 계획 줄은 촬영 화면이 계획의 이름으로 보인다.
 *
 * 백업 뒤에 돌린다.
 *
 *   node --env-file=.env scripts/library-warmup-routines-2026-12-11.mjs          # 확인만
 *   node --env-file=.env scripts/library-warmup-routines-2026-12-11.mjs --apply
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const side = (n) => `${n}회 (좌우 각각)`;
const ROUTINES = {
  COMMON: {
    description: '몸 데우기 · 전신 풀기 — 날마다 같아요',
    items: [['잭 점프', '30초'], ['토 터치 + 코브라', '6회'], ['흉추 열기 + 햄스트링 스트레치', side(5)]],
  },
  LOWER: {
    description: '고관절 · 다리 뒤쪽 풀기',
    items: [['스쿼트 투 햄스트링', '6회'], ['런지 투 햄스트링', side(5)], ['90/90 힙 스위치', '8회'], ['내전근 록백', side(6)]],
  },
  UPPER_PUSH: {
    description: '어깨 · 회전근개 깨우기',
    items: [['밴드 어라운드 더 월드', side(5)], ['루프 밴드 풀 어파트 + 오버헤드 리치', '10회'], ['쿠반 프레스', '8회']],
  },
  UPPER_PULL: {
    description: '어깨 · 날개뼈 깨우기',
    items: [['막대 숄더 디스로케이트', '10회'], ['밴드 Y · T · W', '6회'], ['하프닐링 튜빙 외회전 90도', side(10)]],
  },
  FULL: {
    description: '고관절 · 어깨 함께 풀기',
    items: [['런지 투 햄스트링', side(5)], ['내전근 록백', side(6)], ['밴드 어라운드 더 월드', side(5)]],
  },
};

const DELETE = {
  '4eb42b69-a230-44b3-ac06-66b9aae7d25f': '하이 니',
  '322817c1-52ce-41a1-a392-4a31f1df1b83': '버트 킥',
  'fde1663c-0ba2-4c3a-8307-c127c82e5f1e': '카리오카',
  'be1893af-9ef5-4a9d-a00d-c4e4db3410d0': 'A-스킵',
  '752f043d-e7a3-4044-a79e-1f404893e0eb': '워킹 니 허그',
  'd51aa4fd-9880-45cc-9c2c-1d850098d81b': '프랑켄슈타인 워크',
  '8e01b87a-c198-46d9-9b75-687cfd310ff0': '크로스 바디 암 스윙',
  '92e76d49-d807-4f68-99e7-c6167dadb755': '레그 스윙 좌우',
  'acfefd8f-fdd5-4ce0-9571-4fa74219ff61': '워킹 쿼드 풀',
};

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const problems = [];
try {
  /* 루틴 — 제목으로 운동을 찾는다(같은 제목이 둘이면 멈춘다) */
  const titles = [...new Set(Object.values(ROUTINES).flatMap((r) => r.items.map(([t]) => t)))];
  const found = await prisma.exerciseVideo.findMany({ where: { title: { in: titles } }, select: { id: true, title: true } });
  const idOf = new Map();
  for (const t of titles) {
    const hits = found.filter((f) => f.title === t);
    if (hits.length !== 1) problems.push(`운동 ${hits.length}개: ${t}`);
    else idOf.set(t, hits[0].id);
  }
  const routines = await prisma.warmupRoutine.findMany({ select: { id: true, kind: true, name: true } });
  for (const kind of Object.keys(ROUTINES)) if (!routines.some((r) => r.kind === kind)) problems.push(`루틴 없음: ${kind}`);

  /* 지우기 — 쓰는 곳이 없어야 한다 */
  const ids = Object.keys(DELETE);
  const rows = await prisma.exerciseVideo.findMany({
    where: { id: { in: ids } },
    select: { id: true, title: true, _count: { select: { userLogs: true, favorites: true, prefs: true, notes: true, workoutSets: true } } },
  });
  for (const id of ids) {
    const r = rows.find((x) => x.id === id);
    if (!r) { console.log(`이미 없음 · ${DELETE[id]}`); continue; }
    if (r.title !== DELETE[id]) problems.push(`이름이 다름: ${r.title} ≠ ${DELETE[id]}`);
    const used = Object.values(r._count).reduce((a, b) => a + b, 0);
    if (used) problems.push(`쓰는 곳 있음: ${r.title} ${JSON.stringify(r._count)}`);
  }
  if (problems.length) {
    console.log('멈춤 — 아무것도 안 바꿨다:\n' + problems.join('\n'));
    process.exit(1);
  }

  for (const r of routines) {
    const plan = ROUTINES[r.kind];
    if (!plan) continue;
    console.log(`${r.name} · ${plan.items.map(([t, n]) => `${t} ${n}`).join(' → ')}`);
  }
  console.log(`지울 운동 ${rows.length}개 · ${rows.map((r) => r.title).join(', ')}`);
  if (!apply) {
    console.log('--apply 로 바꾼다.');
  } else {
    await prisma.$transaction(async (tx) => {
      for (const r of routines) {
        const plan = ROUTINES[r.kind];
        if (!plan) continue;
        await tx.warmupRoutineItem.deleteMany({ where: { routineId: r.id } });
        await tx.warmupRoutineItem.createMany({
          data: plan.items.map(([t, note], i) => ({ routineId: r.id, exerciseId: idOf.get(t), sortOrder: i, note })),
        });
        await tx.warmupRoutine.update({ where: { id: r.id }, data: { description: plan.description } });
      }
      const gone = await tx.exerciseVideo.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
      console.log(`루틴 ${Object.keys(ROUTINES).length}개 바꿈 · 운동 ${gone.count}개 지움`);
    });
  }
} finally {
  await prisma.$disconnect();
}
