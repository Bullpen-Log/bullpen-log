/**
 * 파워 '스플릿 스탠스 발목 아이소메트릭 프레스' 지우기(2026-12-10 김민: "우리 스플릿 스탠스 발목 아이소메트릭 프레스는 삭제해.
 * 다시 새로 찾은거로 넣을거니까"). 인스타그램에서 오버커밍 아이소메트릭을 새로 찾아 넣는다.
 *
 * 참고 영상(유튜브)뿐이라 저장소 파일이 없고, 기록 · 즐겨찾기 · 메모 · 워밍업 · 세트가 0 이다(지우기 전에 다시 본다 —
 * 하나라도 있으면 아무것도 안 지운다). 촬영 체크는 '미룸' 한 줄이라 같이 지운다. 촬영 계획(lib/shoot/plan-data.json)에서는
 * 같은 커밋이 그 줄만 뺀다(번호는 그대로).
 *
 *   node --env-file=.env scripts/library-delete-2026-12-10.mjs          # 확인만
 *   node --env-file=.env scripts/library-delete-2026-12-10.mjs --apply  # 지우기(먼저 npm run backup)
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const ID = '1e3fcb6b-30af-4b33-ada2-3126395007e2';
const TITLE = '스플릿 스탠스 발목 아이소메트릭 프레스';
const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const row = await prisma.exerciseVideo.findUnique({
  where: { id: ID },
  select: {
    title: true,
    videoPath: true,
    thumbPath: true,
    _count: { select: { userLogs: true, favorites: true, notes: true, warmupItems: true, workoutSets: true } },
  },
});
const checks = await prisma.shootCheck.findMany({ where: { exerciseId: ID }, select: { status: true } });
const problems = [];
if (!row) console.log(`이미 없음 · ${TITLE}`);
else {
  if (row.title !== TITLE) problems.push(`이름이 다름: ${row.title}`);
  if (Object.values(row._count).some(Boolean)) problems.push(`쓰는 곳 있음: ${JSON.stringify(row._count)}`);
  if (row.videoPath || row.thumbPath) problems.push('저장소 파일 있음');
  if (checks.some((c) => c.status !== 'later')) problems.push(`촬영 체크가 미룸이 아님: ${checks.map((c) => c.status)}`);
}
if (problems.length) {
  console.log('멈춤 — 아무것도 안 지웠다:\n' + problems.join('\n'));
  process.exit(1);
}
if (row && !apply) console.log(`지울 것: ${TITLE} · 촬영 체크 ${checks.length}줄. --apply 로 지운다.`);
if (row && apply) {
  await prisma.$transaction([
    prisma.shootCheck.deleteMany({ where: { exerciseId: ID } }),
    prisma.exerciseVideo.delete({ where: { id: ID } }),
  ]);
  console.log(`지움: ${TITLE} · 촬영 체크 ${checks.length}줄`);
}
await prisma.$disconnect();
