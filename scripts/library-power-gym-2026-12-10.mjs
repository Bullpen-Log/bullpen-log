/**
 * 2026-12-10 김민: 파워 파트에 헬스장에서 하는 파워를 더한다. 영어 인스타그램 후보 33칸 가운데 고른 다섯.
 *   · 1번 덤벨 스내치 · 3번 행 클린 · 5번 바벨 푸시 프레스 · 15번 케이블 회전 프레스 · 21번의 둘째 영상(바벨 시티드 박스 스쿼트 점프).
 *   · 19번(덤벨 점프 스쿼트)은 '덤벨 스쿼트 점프'(파워, 직접 찍은 영상)가 이미 있어 넣지 않는다.
 *   · 설명은 원본 영상을 장면마다 보고 썼다.
 *   · 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4, 참고 영상 줄의 구간 끝 '*'.
 *     클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-power-gym-2026-12-10.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-power-gym-2026-12-10.mjs <클립 폴더> --apply
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const ig = (path, start, end) => `\n\nInstagram 참고 영상 https://www.instagram.com/${path}/ | ${start}-${end}*`;
const WHY = '\n\n■ 투수에게 왜 필요한가\n';
const TALL = 720 / 1280;
const SQUARE = 1;

const NEW = [
  {
    title: '덤벨 스내치 (한 팔)',
    bodyParts: ['고관절', '햄스트링·둔근', '어깨', '전신'], movementPattern: '힌지',
    intensity: '높음', difficulty: '중급', equipment: ['덤벨'],
    sets: 3, reps: 4, holdSeconds: null, restSeconds: 120, perSide: true,
    clip: 'dbsnatch.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n바닥에 둔 덤벨 하나를 엉덩이를 펴는 힘으로 끌어올려 한 번에 머리 위까지 받는 운동입니다. 바벨 없이 하는 올림픽 리프트로, 바닥을 미는 힘을 온몸으로 빠르게 넘깁니다.\n\n■ 이렇게 하세요\n· 덤벨을 두 발 사이에 두고 어깨너비로 섭니다. 엉덩이를 뒤로 빼 등을 곧게 편 채 한 손으로 덤벨을 잡습니다.\n· 다리로 바닥을 밀며 엉덩이를 세게 펴서 덤벨을 띄웁니다. 팔로 들어 올리지 않습니다.\n· 덤벨이 떠오르면 팔꿈치를 높이 당겨 몸 가까이로 올리고, 그 밑으로 손을 돌려 넣어 팔을 편 채 머리 위에서 받습니다.\n· 받을 때 무릎을 살짝 굽혀 충격을 흡수하고, 팔은 귀 옆에 곧게 둡니다.\n· 어깨 앞으로 내렸다가 엉덩이를 접어 바닥으로 돌려놓고 다음 회를 합니다. 정해진 횟수 뒤 손을 바꿉니다.\n· 덤벨이 몸에서 멀어지면 무게를 줄입니다. 던지는 어깨나 팔꿈치가 아프면 하지 않습니다.' +
      WHY + '투구는 땅을 민 힘이 엉덩이 · 몸통을 거쳐 팔로 빠르게 넘어가는 동작입니다. 스내치는 같은 순서로 아래에서 위로 힘을 한 번에 넘기는 연습이고, 한 팔로 해 좌우 힘의 차이도 드러납니다.' +
      ig('p/C2pXlnhr-fR', 0, 15),
  },
  {
    title: '행 클린',
    bodyParts: ['고관절', '햄스트링·둔근', '등', '전신'], movementPattern: '힌지',
    intensity: '높음', difficulty: '상급', equipment: ['바벨'],
    sets: 3, reps: 3, holdSeconds: null, restSeconds: 150, perSide: false,
    clip: 'hangclean.mp4', aspectRatio: SQUARE,
    description:
      '■ 어떤 운동인가\n바벨을 허벅지 높이에 든 자세에서 엉덩이를 폭발적으로 펴 바벨을 띄운 뒤, 그 밑으로 들어가 어깨 앞에서 받는 운동입니다. 바닥에서 시작하는 클린보다 배우기 쉽습니다.\n\n■ 이렇게 하세요\n· 바벨을 어깨너비보다 조금 넓게 잡고 섭니다. 팔은 곧게 폅니다.\n· 엉덩이를 뒤로 빼 바벨이 무릎 위 허벅지까지 내려오게 합니다. 등은 곧게, 어깨는 바벨 위에 둡니다.\n· 다리로 바닥을 밀며 엉덩이를 세게 펴서 바벨을 위로 띄웁니다. 팔로 당기지 않습니다.\n· 바벨이 떠오르는 순간 몸을 바벨 밑으로 내리며 팔꿈치를 앞으로 빠르게 돌려, 쇄골 위 어깨 앞에서 받습니다.\n· 무릎을 굽혀 받은 뒤 일어서고, 바벨을 허벅지로 내려 다음 회를 합니다.\n· 처음에는 빈 바로 동작을 익히고, 팔꿈치가 늦게 돌거나 바벨이 몸에서 멀어지면 무게를 줄입니다. 손목이 아프면 하지 않습니다.' +
      WHY + '엉덩이를 펴는 힘을 짧은 순간에 최대로 내는 연습입니다. 투구에서 뒷다리로 밀어 낸 힘이 몸통으로 넘어가는 빠르기와 같은 성질의 힘을 기릅니다.' +
      ig('p/Bw3yScCnShu', 2.6, 9),
  },
  {
    title: '바벨 푸시 프레스',
    bodyParts: ['어깨', '고관절', '전신'], movementPattern: '밀기',
    intensity: '높음', difficulty: '중급', equipment: ['바벨'],
    sets: 3, reps: 4, holdSeconds: null, restSeconds: 120, perSide: false,
    clip: 'pushpress.mp4', aspectRatio: SQUARE,
    description:
      '■ 어떤 운동인가\n바벨을 어깨 앞에 얹고 무릎을 살짝 굽혔다 빠르게 펴는 힘으로 바벨을 머리 위로 밀어 올리는 운동입니다. 다리가 만든 힘이 팔까지 이어지게 합니다.\n\n■ 이렇게 하세요\n· 바벨을 쇄골 위 어깨 앞에 얹고, 팔꿈치는 바벨보다 조금 앞에 둡니다. 발은 골반 너비로 섭니다.\n· 상체를 곧게 세운 채 무릎만 짧게 굽힙니다. 스쿼트처럼 깊게 앉지 않습니다.\n· 굽히자마자 다리를 세게 펴며 그 힘으로 바벨을 머리 위로 밀어 올립니다.\n· 팔을 다 펴면 머리를 바벨 밑으로 살짝 내밀어 귀 옆에서 받습니다.\n· 어깨 앞으로 천천히 내린 뒤 다음 회를 합니다.\n· 허리가 젖혀지거나 갈비뼈가 들리면 무게를 줄입니다. 던지는 어깨가 아프면 하지 않습니다.' +
      WHY + '무릎을 굽혔다 펴는 짧은 반동으로 하체의 힘을 위로 보내는 연습입니다. 다리에서 만든 힘을 팔까지 끊기지 않게 넘기는 순서를 익힙니다.' +
      ig('p/ByYtt3hAXoA', 2, 11.8),
  },
  {
    title: '케이블 회전 프레스',
    bodyParts: ['코어', '고관절', '어깨'], movementPattern: '회전',
    intensity: '중간', difficulty: '중급', equipment: ['케이블'],
    sets: 3, reps: 6, holdSeconds: null, restSeconds: 90, perSide: true,
    clip: 'cablepress.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n케이블을 등 뒤쪽에 두고 한 손으로 손잡이를 가슴 옆에 잡은 채, 뒷다리 · 골반 · 몸통을 차례로 돌리며 손잡이를 앞으로 밀어내는 운동입니다.\n\n■ 이렇게 하세요\n· 케이블 높이를 가슴 정도로 맞춥니다. 케이블을 등 뒤에 두고 서서, 케이블 쪽 손으로 손잡이를 가슴 옆에 잡습니다.\n· 두 발을 어깨너비보다 넓게 벌리고, 케이블 쪽으로 몸을 살짝 감아 뒷다리에 체중을 싣습니다.\n· 뒷발로 바닥을 밀며 골반을 먼저 돌리고, 몸통이 따라 돌 때 손잡이를 앞으로 빠르게 밀어냅니다.\n· 다 밀었을 때 체중은 앞발에 있고, 뒷발 뒤꿈치는 돌아가는 방향으로 들립니다.\n· 손잡이를 천천히 가슴 옆으로 되돌리며 다시 감습니다. 정해진 횟수 뒤 방향을 바꿉니다.\n· 팔로만 밀거나 허리만 비틀지 않습니다.' +
      WHY + '골반이 먼저 돌고 몸통 · 팔이 따라오는 차례를 무게를 걸고 익힙니다. 회전으로 만든 힘을 팔 끝까지 이어 보내는 연습입니다.' +
      ig('p/Deg8JPoxRbx', 0.6, 10),
  },
  {
    title: '바벨 시티드 박스 스쿼트 점프',
    bodyParts: ['고관절', '햄스트링·둔근', '전신'], movementPattern: '스쿼트',
    intensity: '높음', difficulty: '상급', equipment: ['바벨', '박스'],
    sets: 3, reps: 3, holdSeconds: null, restSeconds: 150, perSide: false,
    clip: 'seatedjump.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n가벼운 바벨을 등에 지고 박스에 앉았다가, 반동 없이 곧바로 위로 뛰는 운동입니다. 시티드 점프에 무게를 더한 판입니다.\n\n■ 이렇게 하세요\n· 무릎이 90도쯤 굽는 높이의 박스를 랙 앞에 둡니다. 바벨은 스쿼트 최대 무게의 20~30% 정도로 가볍게 합니다.\n· 바벨을 등 위에 지고 박스에 엉덩이를 걸치고 앉습니다. 두 발은 어깨너비로 바닥에 둡니다.\n· 상체를 곧게 세운 채 1~2초 멈춥니다.\n· 엉덩이를 들썩이지 말고 두 발로 바닥을 세게 밀어 바벨을 진 채 위로 뜁니다.\n· 두 발로 착지해 무릎과 엉덩이를 굽혀 받고, 다시 박스에 앉아 다음 회를 합니다.\n· 바벨이 어깨에서 들썩이면 무게를 줄입니다. 처음에는 옆에서 봐 주는 사람을 둡니다.' +
      WHY + '반동 없이 멈춘 자리에서 무게를 띄우는 힘을 기릅니다. 다리를 들고 버티다 홈 쪽으로 출발하는 순간처럼, 쌓아 둔 반동 없이 하체가 바로 힘을 내야 하는 때에 쓰입니다.' +
      ig('p/Dadg41cytKa', 0, 15.6),
  },
];

const dir = process.argv[2];
const apply = process.argv.includes('--apply');
if (!dir || dir.startsWith('--')) throw new Error('클립 폴더를 주세요');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const bucket = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY).storage.from('pitch-videos');
try {
  for (const { clip, ...n } of NEW) {
    const same = await prisma.exerciseVideo.findFirst({ where: { title: n.title }, select: { id: true } });
    if (same) { console.log(`${n.title} · 이미 있음`); continue; }
    if (!existsSync(join(dir, clip))) throw new Error(`${n.title} 클립 없음: ${clip}`);
    console.log(`${n.title} · 새로 · 클립`);
    if (!apply) continue;
    const row = await prisma.exerciseVideo.create({
      data: { ...n, category: '파워', source: 'REFERENCE', referenceVideoId: null, videoPath: null, detailsFilledAt: new Date() },
      select: { id: true },
    });
    const { error } = await bucket.upload(`shoot-reference/exercises/${row.id}.mp4`, readFileSync(join(dir, clip)), { contentType: 'video/mp4', upsert: true });
    if (error) throw new Error(`${n.title} 클립 올리기 실패: ${error.message}`);
  }
  if (!apply) console.log('--apply 로 저장한다.');
} finally {
  await prisma.$disconnect();
}
