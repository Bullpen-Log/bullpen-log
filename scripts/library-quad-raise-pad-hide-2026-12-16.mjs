/**
 * 같은 동작이 둘씩 있던 쿼드러펫 T · Y 레이즈 정리(2026-12-16 김민).
 *
 * '쿼드러펫 덤벨 T/Y 레이즈'(8-22 촬영, 짚는 손 밑 패드)와 '쿼드러펫 T/Y 레이즈'(8-23 촬영, 바닥)는
 * 같은 운동이다. 김민이 패드 있는 쪽을 지우라고 했다. 기록 · 지난 루틴이 운동 번호로 이어져 있을 수 있어
 * 줄은 지우지 않고 숨긴다(hiddenAt). 되돌리려면 --restore.
 *
 *   node --env-file=.env scripts/library-quad-raise-pad-hide-2026-12-16.mjs           (보기만)
 *   node --env-file=.env scripts/library-quad-raise-pad-hide-2026-12-16.mjs --apply
 *   node --env-file=.env scripts/library-quad-raise-pad-hide-2026-12-16.mjs --restore
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const TARGETS = [
  { id: 'ad977421-3082-491e-849c-9b1530fdebf6', title: '쿼드러펫 덤벨 T 레이즈' },
  { id: '9d374d76-2f51-4e64-aaab-c2a431dbb7af', title: '쿼드러펫 덤벨 Y 레이즈' },
];
const apply = process.argv.includes('--apply');
const restore = process.argv.includes('--restore');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

try {
  const rows = await prisma.exerciseVideo.findMany({
    where: { id: { in: TARGETS.map((t) => t.id) } },
    select: { id: true, title: true, hiddenAt: true },
  });
  for (const t of TARGETS) {
    const row = rows.find((r) => r.id === t.id);
    if (!row) throw new Error(`없음: ${t.title}`);
    if (row.title !== t.title) throw new Error(`이름이 다름: ${t.id} ${row.title}`);
    console.log(`${row.title} · 지금 ${row.hiddenAt ? '숨김' : '보임'}`);
  }
  if (apply || restore) {
    const { count } = await prisma.exerciseVideo.updateMany({
      where: { id: { in: TARGETS.map((t) => t.id) } },
      data: { hiddenAt: restore ? null : new Date() },
    });
    console.log(`${restore ? '되살림' : '숨김'} ${count}개`);
  }
} finally {
  await prisma.$disconnect();
}
