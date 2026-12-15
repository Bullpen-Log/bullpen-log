/**
 * 밴드 에센트릭 둘을 다른 에센트릭 오버로드와 같은 강도로(2026-12-16 김민).
 *
 * 이름을 '… 에센트릭 오버로드'로 바꿔(library-title-standard-2026-12-16) 에센트릭 방법이 붙었다. 이 방법은 보조가 받아 줘야 해서
 * 맞춤 루틴이 저절로 넣지 않는다(화면에 그렇게 적었다 — 루틴은 '높음'을 빼는 것으로 지킨다). 다른 에센트릭 오버로드는 모두 높음 · 강화인데
 * 이 둘만 중간 · 보통이라 루틴에 들어갔다. 같게 맞춘다. 되돌리려면 --restore.
 *
 *   node --env-file=.env scripts/library-eccentric-band-2026-12-16.mjs [--apply | --restore]
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const TITLES = ['밴드 바이셉스 컬 에센트릭 오버로드', '밴드 트라이셉스 푸시다운 에센트릭 오버로드'];
const NEW = { intensity: '높음', armcareTier: '강화' };
const OLD = { intensity: '중간', armcareTier: '보통' };
const apply = process.argv.includes('--apply');
const restore = process.argv.includes('--restore');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

try {
  const rows = await prisma.exerciseVideo.findMany({
    where: { title: { in: TITLES }, hiddenAt: null },
    select: { id: true, title: true, intensity: true, armcareTier: true },
  });
  if (rows.length !== TITLES.length) throw new Error(`운동 수가 다름: ${rows.length}`);
  for (const r of rows) console.log(`${r.title} · ${r.intensity} · ${r.armcareTier}`);
  if (apply || restore) {
    const { count } = await prisma.exerciseVideo.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: restore ? OLD : NEW });
    console.log(`${restore ? '되돌림' : '바꿈'} ${count}개`);
  }
} finally {
  await prisma.$disconnect();
}
