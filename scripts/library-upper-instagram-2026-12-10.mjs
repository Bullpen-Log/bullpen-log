/**
 * 2026-12-10 김민: 파트별 핵심 운동 다시 보기 — 상체 스트렝스. 영어 인스타그램 후보 35칸 가운데 셋을 넣는다.
 *   · 1번 코크스크루 로우 · 10번 랫을 노린 한 팔 케이블 가운데 수평 로우 · 13번 플랭크 케이블 로우.
 *   · 13번은 김민이 코어에 넣으라고 해 분류를 코어로 둔다(처방도 다른 코어 운동처럼 2세트 · 60초).
 *   · 10번은 서서 하는 '싱글암 케이블 로우'가 이미 있어, 앞무릎을 벤치에 대고 버티는 판으로 이름을 가른다.
 *   · 설명은 원본 영상을 장면마다 보고 썼다.
 *   · 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4, 참고 영상 줄의 구간 끝 '*'.
 *     클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-upper-instagram-2026-12-10.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-upper-instagram-2026-12-10.mjs <클립 폴더> --apply
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const ig = (path, start, end) => `\n\nInstagram 참고 영상 https://www.instagram.com/${path}/ | ${start}-${end}*`;
const WHY = '\n\n■ 투수에게 왜 필요한가\n';
const THREE_FOUR = 720 / 960;
const NINE_SIXTEEN = 720 / 1280;
const UPPER = { category: '상체 스트렝스', movementPattern: '당기기', intensity: '중간', difficulty: '중급', sets: 3, holdSeconds: null, restSeconds: 90 };

const NEW = [
  {
    title: '케틀벨 코크스크루 로우',
    ...UPPER, bodyParts: ['등', '견갑', '어깨'], equipment: ['케틀벨', '벤치'], reps: 8, perSide: true,
    clip: 'corkscrew.mp4', aspectRatio: 1,
    description:
      '■ 어떤 운동인가\n한 손으로 벤치를 짚고 몸을 숙인 채, 케틀벨을 엄지가 몸 안쪽을 보게 돌려 내렸다가 바깥으로 돌리며 당겨 올리는 한 팔 로우입니다. 아래에서는 어깨뼈가 앞으로 더 벌어지고, 위에서는 더 깊이 모입니다.\n\n■ 이렇게 하세요\n' +
      '· 벤치 옆에 서서 한 손으로 벤치를 짚고 등을 곧게 펴 숙입니다. 두 발은 바닥에 둡니다.\n' +
      '· 다른 손으로 케틀벨을 잡고 팔을 늘어뜨립니다. 손등이 앞을 보게 안쪽으로 돌립니다.\n' +
      '· 팔꿈치를 허리 쪽으로 당기면서 손을 바깥으로 돌려, 위에서는 손바닥이 몸을 보게 합니다.\n' +
      '· 같은 길로 손을 다시 안쪽으로 돌리며 천천히 내립니다. 어깨뼈가 앞으로 따라 나가게 둡니다.\n' +
      '· 케틀벨을 쓰면 무게가 손 아래에 있어 돌릴 때 손목이 덜 흔들립니다. 정해진 횟수 뒤 손을 바꿉니다.' +
      WHY + '어깨뼈가 벌어졌다 모이는 길을 끝까지 쓰고, 그동안 위팔이 안팎으로 돌아갑니다. 공을 던진 뒤 팔을 멈추는 어깨 뒤쪽과 등 근육을 넓은 범위에서 기릅니다.' +
      ig('p/CKjvRFdHk_m', 0, 6.4),
  },
  {
    title: '니 서포티드 싱글암 케이블 로우',
    ...UPPER, bodyParts: ['등', '견갑'], equipment: ['케이블', '벤치'], reps: 10, perSide: true,
    clip: 'lat.mp4', aspectRatio: THREE_FOUR,
    description:
      '■ 어떤 운동인가\n케이블 앞에 벤치 등받이를 세워 두고, 앞무릎을 등받이에 댄 채 몸을 숙여 한 팔로 손잡이를 수평으로 당기는 운동입니다. 무릎을 대면 몸이 흔들리지 않아 등 옆쪽 광배근에 힘이 모입니다.\n\n■ 이렇게 하세요\n' +
      '· 케이블 손잡이를 가슴 높이에 걸고, 벤치 등받이를 세워 케이블 쪽에 둡니다.\n' +
      '· 한 발을 앞으로 내딛어 앞무릎을 등받이에 대고, 뒷다리는 뒤로 뻗어 버팁니다.\n' +
      '· 한 손으로 손잡이를 잡고 팔을 앞으로 길게 뻗어 등을 늘입니다.\n' +
      '· 팔꿈치를 엉덩이 쪽으로 끌어 옆구리를 스치듯 당깁니다. 몸통이 돌아가지 않게 둡니다.\n' +
      '· 천천히 팔을 다시 뻗고, 정해진 횟수 뒤 손과 다리를 바꿉니다.' +
      WHY + '몸통을 고정한 채 팔꿈치를 몸 쪽으로 당기는 힘을 기릅니다. 광배근은 공을 던진 뒤 팔을 끌어내려 멈추는 근육이라, 좌우를 따로 길러 두면 던지는 쪽이 약해지지 않습니다.' +
      ig('p/DYAyFi_E54C', 0, 13.5),
  },
  {
    title: '플랭크 케이블 로우',
    category: '코어', movementPattern: null, bodyParts: ['코어', '등'], equipment: ['케이블'],
    intensity: '중간', difficulty: '중급', sets: 2, reps: 8, perSide: true, holdSeconds: null, restSeconds: 60,
    clip: 'plank.mp4', aspectRatio: NINE_SIXTEEN,
    description:
      '■ 어떤 운동인가\n플랭크 자세로 버틴 채 한 팔로 낮게 건 케이블을 당기는 운동입니다. 한 손이 바닥에서 떨어지는 순간 몸이 돌아가려 하고, 몸통이 그 힘을 붙잡습니다. 팔꿈치 플랭크에서 시작해 푸시업 자세, 한 발 들기 순으로 어렵게 합니다.\n\n■ 이렇게 하세요\n' +
      '· 케이블 손잡이를 바닥 높이에 걸고, 케이블 쪽으로 머리를 두고 엎드립니다.\n' +
      '· 팔꿈치 플랭크로 몸을 한 줄로 만들고, 발은 어깨너비보다 조금 넓게 벌립니다.\n' +
      '· 한 손으로 손잡이를 잡아 팔꿈치를 허리 쪽으로 당깁니다. 골반과 어깨가 바닥과 나란하게 둡니다.\n' +
      '· 천천히 팔을 다시 뻗고, 정해진 횟수 뒤 손을 바꿉니다.\n' +
      '· 익숙해지면 손으로 짚는 푸시업 자세로, 그다음 한 발을 든 채로 합니다.' +
      WHY + '등으로 당기는 힘과 몸통이 돌지 않게 버티는 힘을 함께 씁니다. 한 팔로 버티며 몸통을 고정하는 힘이 있어야 던지는 팔의 힘이 몸에서 새지 않습니다.' +
      ig('p/DS2V8R-jKkv', 0, 9.4),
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
    console.log(`${n.title} · 새로 · ${n.category} · 클립`);
    if (!apply) continue;
    const row = await prisma.exerciseVideo.create({
      data: { ...n, source: 'REFERENCE', referenceVideoId: null, videoPath: null, detailsFilledAt: new Date() },
      select: { id: true },
    });
    const { error } = await bucket.upload(`shoot-reference/exercises/${row.id}.mp4`, readFileSync(join(dir, clip)), { contentType: 'video/mp4', upsert: true });
    if (error) throw new Error(`${n.title} 클립 올리기 실패: ${error.message}`);
  }
  if (!apply) console.log('--apply 로 저장한다.');
} finally {
  await prisma.$disconnect();
}
