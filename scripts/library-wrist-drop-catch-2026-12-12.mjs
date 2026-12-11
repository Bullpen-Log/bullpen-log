/**
 * 2026-12-12 김민: '플라이오볼 손목 드롭 캐치' 수행 방법을 원본 영상(DKMi4ZaBBpn 1단계 Forearm drop catches)대로 바로잡는다.
 *
 * 예전 글은 손바닥이 위를 보게 쥐고 튕겨 올린다고 적었다. 영상은 손바닥이 아래를 보게 공을 위에서 쥐고, 손등 쪽으로 들었다가
 * 놓고, 떨어지는 공을 다시 움켜잡는다. '■ 이렇게 하세요' 칸만 바꾼다. 백업 뒤에 돌린다.
 *
 *   node --env-file=.env scripts/library-wrist-drop-catch-2026-12-12.mjs          # 확인만
 *   node --env-file=.env scripts/library-wrist-drop-catch-2026-12-12.mjs --apply
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const KEY = 'efdb9654';
const OLD = '· 손바닥이 위를 보게 작은 플라이오볼을 쥡니다.';
const LINES = [
  '· 벤치 옆에 무릎을 꿇고 앉아, 운동하는 팔의 아래팔을 벤치 위에 올립니다. 손목은 벤치 끝 밖으로 나오게 둡니다.',
  '· 손바닥이 아래를 보게 작은 플라이오볼을 위에서 움켜쥡니다.',
  '· 손목을 손등 쪽으로 젖혀 공을 들어 올린 뒤, 손을 펴 공을 놓습니다.',
  '· 떨어지는 공을 곧바로 다시 움켜잡아, 손목이 아래로 꺾이는 것을 짧게 멈춥니다.',
  '· 아래팔은 벤치에서 떨어지지 않게 하고 손목만 움직입니다.',
];
const SECTION = /(■ 이렇게 하세요\n)([\s\S]*?)(?=\n\n■ |\n■ |\n\nInstagram 참고 영상 |\nInstagram 참고 영상 |$)/;

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  const rows = (await prisma.exerciseVideo.findMany({ select: { id: true, title: true, description: true } })).filter((r) => r.id.startsWith(KEY));
  if (rows.length !== 1 || rows[0].title !== '플라이오볼 손목 드롭 캐치') throw new Error(`${KEY}: 운동 ${rows.length}개`);
  const [r] = rows;
  const m = r.description.match(SECTION);
  if (!m) throw new Error('이렇게 하세요 칸이 없음');
  const next = r.description.replace(SECTION, `$1${LINES.join('\n')}`);
  console.log(`--- 전\n${m[2]}\n+++ 뒤\n${LINES.join('\n')}`);
  if (next === r.description) console.log('이미 같음');
  else if (!m[2].includes(OLD)) throw new Error('예전 글이 아님 — 그새 바뀜');
  else if (apply) {
    await prisma.exerciseVideo.update({ where: { id: r.id }, data: { description: next } });
    console.log('적용함');
  }
} finally {
  await prisma.$disconnect();
}
