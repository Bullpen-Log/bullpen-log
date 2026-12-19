/**
 * 덤벨 레터럴 레이즈 → 사이드 레터럴 레이즈(2026-12-19 김민: "덤벨 레터럴 레이즈 이름은 사이드 레터럴 레이즈로 바꿔줘").
 * 12-16 표기 통일 때 '덤벨 …'로 바꿨던 것을 원래 이름으로 되돌린다. 지금 이름이 from 일 때만 바꾼다. 번호는 그대로라 기록은 이어진다.
 *
 *   node --env-file=.env scripts/library-side-lateral-raise-2026-12-19.mjs           (보기만)
 *   node --env-file=.env scripts/library-side-lateral-raise-2026-12-19.mjs --apply
 *   node --env-file=.env scripts/library-side-lateral-raise-2026-12-19.mjs --restore
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const ID = '37b9b6a9-5ef7-48d0-ab08-199c80c2b7b1';
const restore = process.argv.includes('--restore');
const [from, to] = restore ? ['사이드 레터럴 레이즈', '덤벨 레터럴 레이즈'] : ['덤벨 레터럴 레이즈', '사이드 레터럴 레이즈'];
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  const row = await prisma.exerciseVideo.findUnique({ where: { id: ID }, select: { title: true, category: true } });
  const clash = await prisma.exerciseVideo.count({ where: { title: to, id: { not: ID } } });
  console.log(`지금 '${row?.title}'(${row?.category}) → '${to}' · 같은 이름의 다른 운동 ${clash}개`);
  if (row?.title === to) console.log('이미 바뀜');
  else if (row?.title !== from || clash) throw new Error('이름이 기대와 다르거나 같은 이름이 이미 있다');
  else if (process.argv.includes('--apply') || restore) {
    await prisma.exerciseVideo.update({ where: { id: ID }, data: { title: to } });
    console.log('바꿈');
  }
} finally {
  await prisma.$disconnect();
}
