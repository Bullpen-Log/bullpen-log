/**
 * 2026-12-12 김민: '케틀벨 코크스크루 로우' 설명을 원본 영상 · 글(Overtime Athletes, CKjvRFdHk_m)에 맞춘다.
 *
 * 예전 글은 손 방향을 반대로 적었다(아래 '손등이 앞' · 위 '손바닥이 몸'). 원본 글은 내회전(회내)으로 시작해 외회전(회외)하며
 * 당긴다고 한다 — 아래에서는 손등이 몸 쪽, 위에서는 손바닥이 앞. 벤치도 옆이 아니라 몸 앞에 두고 손을 뻗어 짚고,
 * 케틀벨은 발 옆 바닥 가까이까지 내린다. 백업 뒤에 돌린다.
 *
 *   node --env-file=.env scripts/library-corkscrew-row-2026-12-12.mjs          # 확인만
 *   node --env-file=.env scripts/library-corkscrew-row-2026-12-12.mjs --apply
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const ID = 'ae26e13a-be62-4fe1-8891-c26ce5179f6d';
const REF = 'Instagram 참고 영상 https://www.instagram.com/p/CKjvRFdHk_m/ | 0-6.4*';

const NEXT = [
  '■ 어떤 운동인가',
  '벤치를 짚고 몸을 숙인 채 한 팔로 케틀벨을 당기는 로우입니다. 내릴 때는 손을 안쪽으로 돌려 어깨뼈를 앞으로 끝까지 벌리고, 당길 때는 손을 바깥으로 돌리며 어깨뼈를 끝까지 모읍니다. 케틀벨은 무게가 손 아래에 있어 손을 돌려도 덜 흔들립니다.',
  '',
  '■ 이렇게 하세요',
  '· 벤치를 몸 앞에 두고 두 발을 골반 너비로 섭니다. 무릎을 살짝 굽히고 엉덩이를 뒤로 빼 숙인 뒤, 한 손을 앞으로 뻗어 벤치를 짚습니다.',
  '· 다른 손으로 케틀벨을 잡습니다. 손을 안쪽으로 끝까지 돌려 손등이 몸 쪽을 보게 하고, 발 옆 바닥 가까이까지 내립니다. 어깨가 아래로 따라 내려가게 둡니다.',
  '· 팔꿈치를 엉덩이 쪽으로 끌며 당깁니다. 올라오는 동안 손을 바깥으로 돌려, 케틀벨이 엉덩이 옆에 오면 손바닥이 앞을 보게 합니다.',
  '· 손을 다시 안쪽으로 돌리며 같은 길로 천천히 내립니다. 몸통은 돌리지 않습니다.',
  '· 한쪽을 마치면 손을 바꿉니다.',
  '',
  '■ 투수에게 왜 필요한가',
  '어깨뼈를 끝까지 벌렸다 모으는 동안 위팔이 안팎으로 돌아갑니다. 공을 던진 뒤 팔에 브레이크를 거는 어깨 뒤쪽과 등 근육을 넓은 범위에서 키웁니다.',
  '',
  REF,
].join('\n');

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  const r = await prisma.exerciseVideo.findUniqueOrThrow({ where: { id: ID }, select: { title: true, description: true } });
  if (r.title !== '케틀벨 코크스크루 로우') throw new Error(`다른 운동: ${r.title}`);
  if (!r.description.trimEnd().endsWith(REF)) throw new Error('참고 영상 줄이 다름 — 그새 바뀜');
  console.log(`--- 전\n${r.description}\n+++ 뒤\n${NEXT}`);
  if (r.description === NEXT) console.log('이미 같음');
  else if (apply) {
    await prisma.exerciseVideo.update({ where: { id: ID }, data: { description: NEXT } });
    console.log('적용함');
  }
} finally {
  await prisma.$disconnect();
}
