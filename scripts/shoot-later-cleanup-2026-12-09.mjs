/**
 * 2026-12-09 김민: 촬영 일정 '미룬 영상'에서 레그 리프트 모멘텀 슬라이드는 아예 지운다("뒷다리 밀면 안됌" — 가르치는 동작과 반대).
 * 라이브러리 줄 · 촬영 체크를 지운다(기록 · 즐겨찾기는 없음 — 있으면 멈춘다, 계획 · 목록은 같은 커밋의 lib/shoot/*.json).
 * 같은 커밋이 드릴 · 운동 캐시 이름을 올린다.
 *
 * 백업 뒤에 돌린다. 이미 없으면 건너뛴다.
 *
 *   node --env-file=.env scripts/shoot-later-cleanup-2026-12-09.mjs           # 확인만
 *   node --env-file=.env scripts/shoot-later-cleanup-2026-12-09.mjs --apply
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

/* [표, id, 제목] — 둘째 묶음은 같은 날 김민 "지우고 올려줘"(쓸모 적은 것 · 찍은 것과 겹치는 것, 기록 · 즐겨찾기 · 루틴 없음) */
const DELETE = [
  ['guide', '9d27c469-3aad-4f9a-95a1-f4f48ed2eafd', '레그 리프트 모멘텀 슬라이드'],
  ['guide', 'b43528c2-f197-5108-8ed5-c8656d5c0ec3', '바이퍼 한 발 골반·몸통 안정'],
  ['guide', 'dfdb1e0f-0c72-55cf-817b-d78a1e5aebef', '바이퍼 체중 이동 제어'],
  ['guide', '684a2e0a-6370-584f-acc3-f9b64de215dd', '바이퍼 레그 리프트와 드라이브'],
  ['guide', '68141282-3406-55a4-a7a9-39e2f7d13c4b', '바이퍼 회전 스윙'],
  ['guide', '35fec7b6-517f-488e-8520-bc737ac72a9e', 'Hydroball Flip Ups'],
  ['guide', '21b42b35-4574-40b2-88b9-4fecb47512bd', '리드암 외전 + 워터볼'],
  ['guide', '1ac92af0-f77c-4054-8340-efe4d1aec8a3', '어깨 밴드 앞다리 회전'],
  ['guide', '3c5bef79-469f-4392-9b60-ff8e340a6f09', '핸드홀드 힌지 + 내회전 → 흉추 신전'],
  ['guide', '33c537bc-d20d-47f5-93ee-264d01d0c2ac', '베이스 밴드 저항 고관절 내회전 + 슬라이드'],
  ['guide', 'a833eef8-07a9-433d-9b16-c33997325814', '베이스 밴드 저항 고관절 외회전 + 슬라이드'],
  ['guide', 'bd54de9f-9fb1-48e4-901f-39e271422d98', '불안정 드라이브 레그'],
  ['guide', 'e0bf4359-88e6-52ec-a6f6-b6fcc27e3cb8', '아쿠아백 허리 높이 좌우 방향 전환'],
  ['exercise', 'b7914adf-d204-4d32-86c4-6e6b9a2963bc', '래터럴 스텝다운'],
  ['exercise', 'b393c81a-a893-49fa-ad27-907ef70eef82', '글루트 햄 레이즈'],
  ['exercise', 'bdbe4522-b915-44fa-ab88-49687f1a9b64', '워터볼 마치 홀드'],
  ['exercise', '63b1fff9-be10-4f0a-99ad-8275b41e2038', '워터볼 내로우 스쿼트'],
  /* 셋째 묶음 — 같은 날 김민이 효과 미미 후보 99개 가운데 이 셋만 지우라고 골랐다 */
  ['exercise', '52471c45-886b-43c8-810a-53f86880754b', '스플릿 스탠스 싱글암 체스트 플라이'],
  ['exercise', '75a43fb1-9089-41df-b4ad-b0879ff98c9c', '리버스 토 워크'],
  ['exercise', 'bcecaaa9-2bb2-4f23-9667-35394281fa62', '토 워크'],
];

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  for (const [table, id, title] of DELETE) {
    const model = table === 'guide' ? prisma.mechanicsGuide : prisma.exerciseVideo;
    const row = await model.findUnique({ where: { id }, select: { title: true } });
    if (!row) { console.log('없음', title); continue; }
    if (row.title !== title) throw new Error(`제목이 다름: ${row.title}`);
    const used = table === 'guide'
      ? (await prisma.userDrillLog.count({ where: { guideId: id } })) + (await prisma.userDrillFavorite.count({ where: { guideId: id } }))
      : (await prisma.userExerciseLog.count({ where: { exerciseId: id } })) + (await prisma.userExerciseSet.count({ where: { exerciseId: id } })) +
        (await prisma.userExerciseFavorite.count({ where: { exerciseId: id } })) + (await prisma.warmupRoutineItem.count({ where: { exerciseId: id } }));
    if (used) throw new Error(`기록이 있음(${used}): ${title}`);
    console.log(apply ? '지움' : '지울 것', title);
    if (!apply) continue;
    await prisma.$transaction([prisma.shootCheck.deleteMany({ where: { exerciseId: id } }), model.delete({ where: { id } })]);
  }
} finally {
  await prisma.$disconnect();
}
