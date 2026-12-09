/**
 * 2026-12-09 김민: 촬영 일정 '미룬 영상'에서 레그 리프트 모멘텀 슬라이드는 아예 지운다("뒷다리 밀면 안됌" — 가르치는 동작과 반대).
 * 라이브러리 드릴 줄 · 촬영 체크를 지운다(드릴 기록 · 즐겨찾기는 없음, 계획 · 나중에 촬영 목록은 같은 커밋의 lib/shoot/*.json).
 * 같은 커밋이 드릴 캐시 이름을 올린다.
 *
 * 백업 뒤에 돌린다. 이미 없으면 건너뛴다.
 *
 *   node --env-file=.env scripts/shoot-later-cleanup-2026-12-09.mjs           # 확인만
 *   node --env-file=.env scripts/shoot-later-cleanup-2026-12-09.mjs --apply
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

/* [표, id, 제목] */
const DELETE = [['guide', '9d27c469-3aad-4f9a-95a1-f4f48ed2eafd', '레그 리프트 모멘텀 슬라이드']];

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  for (const [table, id, title] of DELETE) {
    const model = table === 'guide' ? prisma.mechanicsGuide : prisma.exerciseVideo;
    const row = await model.findUnique({ where: { id }, select: { title: true } });
    if (!row) { console.log('없음', title); continue; }
    if (row.title !== title) throw new Error(`제목이 다름: ${row.title}`);
    console.log(apply ? '지움' : '지울 것', title);
    if (!apply) continue;
    await prisma.$transaction([prisma.shootCheck.deleteMany({ where: { exerciseId: id } }), model.delete({ where: { id } })]);
  }
} finally {
  await prisma.$disconnect();
}
