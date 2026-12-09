/**
 * 2026-12-10 김민: 파트별 핵심 운동 다시 보기의 넷째 파트 — 파워. 영어 인스타그램 후보 38칸 가운데 고른 여섯을 파워 운동으로 더한다.
 *   · 36번 트랩바 점프 4단계는 한 운동으로 넣고, 설명에 네 단계를 적는다(클립도 네 단계를 이어서 보인다).
 *   · 34번 플라이오 여섯 가운데 무릎 꿇고 점프 → 버티컬 점프 · 드롭 점프 · 시티드 점프 셋을 따로 넣는다.
 *   · 25번 랜드마인 회전 다섯 가운데 스탠딩 · 스플릿 스탠스 둘을 따로 넣는다.
 *   · 설명은 원본 영상을 장면마다 보고 썼다. 트랩바는 장비 목록에 따로 없어 트랩바 데드리프트처럼 '바벨'로 둔다.
 *   · 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4, 참고 영상 줄의 구간 끝 '*'.
 *     클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-power-instagram-2026-12-10.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-power-instagram-2026-12-10.mjs <클립 폴더> --apply
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const ig = (path, start, end) => `\n\nInstagram 참고 영상 https://www.instagram.com/${path}/ | ${start}-${end}*`;
const WHY = '\n\n■ 투수에게 왜 필요한가\n';
const TALL = 720 / 1280;
const PHOTO = 720 / 960;

const NEW = [
  {
    title: '트랩바 점프',
    bodyParts: ['고관절', '햄스트링·둔근', '전신'], movementPattern: '스쿼트',
    intensity: '높음', difficulty: '중급', equipment: ['바벨'],
    sets: 3, reps: 5, holdSeconds: null, restSeconds: 150, perSide: false,
    clip: 'trapbar.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n트랩바(육각 바)를 들고 두 발로 바닥을 밀어 위로 뛰는 운동입니다. 무게를 들고 뛰어 하체가 짧은 시간에 내는 힘을 키웁니다. 무거운 쪽에서 가벼운 쪽으로, 멈췄다 뛰는 것에서 이어 뛰는 것으로 네 단계를 밟습니다.\n\n■ 이렇게 하세요\n· 트랩바 가운데에 서서 손잡이를 잡고, 엉덩이를 뒤로 빼 반쯤 앉은 자세를 잡습니다.\n· 1단계 데드 스톱: 그 자세에서 1~2초 멈춘 뒤 반동 없이 위로 뜁니다. 가장 무거운 무게로 합니다.\n· 2단계 트랩바 점프: 선 자세에서 빠르게 내려앉았다가 곧바로 뜁니다.\n· 3단계 드롭 점프: 바를 든 채 발끝으로 올라섰다가 툭 떨어지듯 내려앉아, 땅에 닿자마자 다시 뜁니다.\n· 4단계 연속 점프: 착지하자마자 멈추지 않고 이어서 뜁니다. 가장 가벼운 무게로 합니다.\n· 착지는 무릎과 엉덩이를 함께 굽혀 받고, 무릎이 안으로 모이지 않게 합니다. 바가 몸에서 멀어지지 않게 팔을 펴 둡니다.' +
      WHY + '투구의 힘은 땅을 미는 하체에서 시작합니다. 무게를 들고 빠르게 뛰면 근력을 속도로 바꾸는 힘이 늘고, 뒤 단계로 갈수록 땅에 오래 머물지 않고 튀어 오르는 반응이 좋아집니다. 바벨 스쿼트보다 허리 부담이 적습니다.' +
      ig('p/CnLSo4DBSY4', 2.3, 18.4),
  },
  {
    title: '무릎 꿇고 점프 → 버티컬 점프',
    bodyParts: ['고관절', '햄스트링·둔근', '전신'], movementPattern: '스쿼트',
    intensity: '높음', difficulty: '중급', equipment: ['맨몸'],
    sets: 3, reps: 4, holdSeconds: null, restSeconds: 120, perSide: false,
    clip: 'kneeling.mp4', aspectRatio: PHOTO,
    description:
      '■ 어떤 운동인가\n두 무릎을 꿇은 자세에서 팔을 휘두르며 단번에 두 발로 일어나 착지하고, 그 자리에서 곧바로 위로 뛰는 운동입니다. 반동 없이 시작해 엉덩이를 펴는 힘만으로 몸을 띄웁니다.\n\n■ 이렇게 하세요\n· 매트 위에 두 무릎을 어깨너비로 꿇고 발등을 바닥에 댑니다. 상체를 세웁니다.\n· 팔을 뒤로 보냈다가 앞위로 세게 휘두르며 엉덩이를 앞으로 밀어 두 발바닥으로 내려앉습니다.\n· 발이 닿으면 쪼그려 앉은 자세에서 멈추지 말고 곧바로 위로 최대한 뜁니다.\n· 두 발로 착지해 멈춘 뒤 다시 무릎을 꿇고 시작합니다.\n· 무릎이 아프면 매트를 두껍게 깔고, 발로 내려앉는 것이 안 되면 내려앉기까지만 연습합니다.' +
      WHY + '반동 없이 엉덩이를 펴는 힘만으로 몸을 띄우는 연습입니다. 투구에서 뒷다리가 엉덩이로 미는 힘과 같은 방향의 힘을 짧은 순간에 쓰게 합니다.' +
      ig('p/DPTzMfbiszr', 0, 7.8),
  },
  {
    title: '드롭 점프',
    bodyParts: ['고관절', '햄스트링·둔근', '종아리·발목'], movementPattern: '스쿼트',
    intensity: '매우 높음', difficulty: '상급', equipment: ['박스'],
    sets: 3, reps: 4, holdSeconds: null, restSeconds: 180, perSide: false,
    clip: 'dropjump.mp4', aspectRatio: PHOTO,
    description:
      '■ 어떤 운동인가\n낮은 박스에서 걸어 내려와 두 발로 착지하자마자 바로 위로 뛰는 운동입니다. 뎁스 드롭이 착지에서 멈추는 것이라면, 이것은 땅에 닿는 시간을 짧게 해 튀어 오릅니다.\n\n■ 이렇게 하세요\n· 무릎 높이보다 낮은 박스 위에 섭니다. 처음에는 30cm 안팎에서 시작합니다.\n· 한 발을 앞으로 내밀어 뛰지 말고 떨어지듯 내려옵니다.\n· 두 발이 동시에 닿게 하고, 발 앞쪽으로 받으며 무릎과 엉덩이를 조금만 굽힙니다.\n· 닿자마자 팔을 위로 휘두르며 최대한 높이 뜁니다. 땅에 오래 머물지 않는 것이 핵심입니다.\n· 두 발로 착지해 멈춘 뒤 박스로 걸어 올라갑니다.\n· 착지에서 무릎이 안으로 모이거나 뒤꿈치가 쿵 닿으면 박스를 낮춥니다. 뎁스 드롭을 먼저 익힌 뒤 합니다.' +
      WHY + '앞발이 땅에 닿는 순간 다리가 버티며 힘을 되돌려 주는 반응(늘었다 줄어드는 힘)을 키웁니다. 착지 충격을 받자마자 힘을 내는 능력은 앞다리 블록과 같은 성질입니다.' +
      ig('p/DPTzMflimiw', 0, 6.6),
  },
  {
    title: '시티드 점프',
    bodyParts: ['고관절', '햄스트링·둔근', '전신'], movementPattern: '스쿼트',
    intensity: '높음', difficulty: '중급', equipment: ['박스'],
    sets: 3, reps: 4, holdSeconds: null, restSeconds: 150, perSide: false,
    clip: 'seated.mp4', aspectRatio: PHOTO,
    description:
      '■ 어떤 운동인가\n박스에 앉은 자세에서 반동 없이 곧바로 위로 뛰어 바닥에 착지하는 운동입니다. 앉아서 시작하므로 내려앉는 반동을 쓸 수 없어, 처음부터 끝까지 밀어 올리는 힘만으로 뜁니다.\n\n■ 이렇게 하세요\n· 무릎이 90도쯤 굽는 높이의 박스에 엉덩이를 걸치고 앉습니다. 두 발은 어깨너비로 바닥에 둡니다.\n· 상체를 조금 앞으로 기울이고 팔을 뒤로 보냅니다.\n· 엉덩이를 들썩이지 말고 팔을 휘두르며 두 발로 바닥을 세게 밀어 위로 뜁니다.\n· 두 발로 착지해 무릎과 엉덩이를 굽혀 받고 멈춥니다.\n· 다시 박스에 앉아 1~2초 쉰 뒤 다음 점프를 합니다.' +
      WHY + '반동 없이 멈춘 자리에서 힘을 내는 연습입니다. 투구에서 다리를 들고 버티다 홈 쪽으로 출발하는 순간처럼, 쌓아 둔 반동 없이 하체가 바로 힘을 내야 하는 때에 쓰입니다.' +
      ig('p/DPTzMhaCo-v', 0, 6.7),
  },
  {
    title: '스탠딩 랜드마인 로테이션',
    bodyParts: ['코어', '고관절', '어깨'], movementPattern: '회전',
    intensity: '높음', difficulty: '중급', equipment: ['바벨'],
    sets: 3, reps: 8, holdSeconds: null, restSeconds: 90, perSide: false,
    clip: 'lmstand.mp4', aspectRatio: PHOTO,
    description:
      '■ 어떤 운동인가\n랜드마인 고정 장치에 끼운 바벨 끝을 두 손으로 머리 앞에 들고, 골반과 몸통을 돌려 한쪽 엉덩이 옆으로 내렸다가 반대쪽으로 넘기는 운동입니다. 바벨 끝이 무지개처럼 원을 그립니다.\n\n■ 이렇게 하세요\n· 랜드마인을 앞에 두고 두 발을 어깨너비보다 조금 넓게 벌려 섭니다.\n· 바벨 끝을 두 손으로 겹쳐 잡고 팔을 펴 이마 앞 높이로 듭니다.\n· 뒷발을 돌리며 골반부터 한쪽으로 돌려 바벨 끝을 그쪽 엉덩이 옆까지 내립니다.\n· 골반을 반대로 먼저 돌리고 몸통 · 팔이 따라오게 해 바벨을 머리 위를 지나 반대쪽으로 넘깁니다.\n· 좌우를 번갈아 하며 한 번 왕복을 2회로 셉니다.\n· 팔로 휘두르지 말고, 허리를 비틀어 대신하지 않습니다. 가벼운 무게로 빠르게 합니다.' +
      WHY + '골반이 먼저 돌고 몸통과 팔이 따라오는 차례를 무게를 든 채 익힙니다. 돌리는 힘과 멈추는 힘을 함께 써 투구에서 골반 · 몸통 회전을 빠르게 하고, 공을 놓은 뒤 몸을 받는 힘도 기릅니다.' +
      ig('p/DeDDaXLgb68', 0, 4.5),
  },
  {
    title: '스플릿 스탠스 랜드마인 로테이션',
    bodyParts: ['코어', '고관절', '어깨'], movementPattern: '회전',
    intensity: '높음', difficulty: '중급', equipment: ['바벨'],
    sets: 3, reps: 6, holdSeconds: null, restSeconds: 90, perSide: true,
    clip: 'lmsplit.mp4', aspectRatio: PHOTO,
    description:
      '■ 어떤 운동인가\n앞뒤로 발을 벌린 스플릿 자세에서 랜드마인 바벨 끝을 두 손으로 들고, 골반과 몸통을 돌려 좌우로 넘기는 운동입니다. 스탠딩 랜드마인 로테이션보다 앞다리로 버티는 힘이 더 듭니다.\n\n■ 이렇게 하세요\n· 랜드마인을 앞에 두고 한 발을 앞으로, 다른 발을 뒤로 벌려 섭니다. 앞무릎은 살짝 굽힙니다.\n· 바벨 끝을 두 손으로 겹쳐 잡고 팔을 펴 이마 앞 높이로 듭니다.\n· 앞다리로 버틴 채 골반부터 돌려 바벨 끝을 한쪽 엉덩이 옆까지 내립니다.\n· 반대쪽으로 돌려 머리 위를 지나 넘깁니다. 좌우 왕복을 2회로 셉니다.\n· 정해진 횟수를 한 뒤 앞발을 바꿉니다.\n· 앞무릎이 안으로 무너지거나 몸이 앞으로 쏟아지면 무게를 줄입니다.' +
      WHY + '앞발이 땅에 닿은 투구 자세처럼 앞뒤로 선 채 골반 · 몸통을 돌립니다. 앞다리가 버티는 위에서 회전하는 힘을 기르고, 공을 놓은 뒤 몸을 멈추는 힘도 함께 씁니다.' +
      ig('p/DeDDgVaAY-b', 0, 4.4),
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
