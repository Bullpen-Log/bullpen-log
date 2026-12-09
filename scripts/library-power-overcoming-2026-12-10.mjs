/**
 * 2026-12-10 김민: 파워에 오버커밍 아이소메트릭(움직이지 않는 것을 3~6초 최대로 밀거나 당기기)이 모자라 영어 인스타그램 후보 20칸을 모았고,
 * 그 가운데 여섯을 넣는다. 지운 '스플릿 스탠스 발목 아이소메트릭 프레스'(scripts/library-delete-2026-12-10.mjs)를 대신한다.
 *   · 1번 스플릿 스쿼트 핀 풀(첫 영상) · 3번 스플릿 스탠스 랙 프레스(랙 풀은 빼고) · 4번 쿼터 스쿼트 핀 푸시 · 5번 미드 사이 풀 ·
 *     10번 한 발 카프 레이즈 · 14번 벤치 핀 프레스.
 *   · 이름은 '오버커밍 …' 으로 맞춘다. '… 아이소메트릭 프레스' 로 끝나면 암케어 방법(lib/armcare/methods.ts)이 붙으니 쓰지 않는다.
 *   · 처방은 4세트 × 5초(최대로 밀기) · 세트 사이 90초. 설명은 원본 영상을 장면마다 보고 썼다.
 *   · 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4, 참고 영상 줄의 구간 끝 '*'.
 *     클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-power-overcoming-2026-12-10.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-power-overcoming-2026-12-10.mjs <클립 폴더> --apply
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const ig = (path, start, end) => `\n\nInstagram 참고 영상 https://www.instagram.com/${path}/ | ${start}-${end}*`;
const WHY = '\n\n■ 투수에게 왜 필요한가\n';
const TALL = 720 / 1280;
const HOLD = { sets: 4, reps: null, holdSeconds: 5, restSeconds: 90 };
const HOW =
  '· 3~6초 동안 처음부터 최대로 힘을 냅니다. 천천히 힘을 올리지 않고, 숨은 참지 말고 짧게 내쉽니다.\n' +
  '· 핀이나 바가 실제로 움직이지 않는지 먼저 확인합니다. 아픈 곳이 생기면 바로 멈춥니다.';

const NEW = [
  {
    title: '오버커밍 스플릿 스쿼트 (핀 풀)',
    bodyParts: ['고관절', '햄스트링·둔근', '전신'], movementPattern: '런지',
    intensity: '높음', difficulty: '중급', equipment: ['바벨'], ...HOLD, perSide: true,
    clip: 'splitpull.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n랙의 안전바 밑에 걸린 바벨을 손에 쥐고 스플릿 스쿼트 자세를 잡은 뒤, 앞다리로 일어서듯 최대로 미는 운동입니다. 바벨이 안전바에 막혀 몸은 움직이지 않고 힘만 냅니다.\n\n■ 이렇게 하세요\n· 안전바 높이를 스플릿 스쿼트로 앉았을 때 손에 쥔 바벨이 닿는 높이로 맞추고, 바벨을 안전바 밑에 둡니다.\n· 바벨을 어깨너비로 잡고 앞뒤로 발을 벌려 스플릿 스쿼트 자세로 내려갑니다. 팔은 곧게 펴고 상체는 세웁니다.\n· 앞발 전체로 바닥을 밀며 일어서려는 힘을 최대로 냅니다. 바벨이 안전바에 막혀 올라가지 않습니다.\n' +
      HOW + '\n· 정해진 세트를 한 뒤 앞발을 바꿉니다.' +
      WHY + '앞다리로 땅을 미는 힘을 짧은 순간에 최대로 내는 연습입니다. 무게를 움직이지 않아 관절 부담은 적고, 투구에서 앞발이 닿아 버틸 때와 비슷한 무릎 각도의 힘을 기릅니다.' +
      ig('p/Dgf25c1po0A', 0, 7.1),
  },
  {
    title: '오버커밍 스플릿 스탠스 랙 프레스',
    bodyParts: ['고관절', '햄스트링·둔근', '종아리·발목', '전신'], movementPattern: '런지',
    intensity: '높음', difficulty: '중급', equipment: ['바벨'], ...HOLD, perSide: true,
    clip: 'rackpress.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n바벨을 등에 지고 앞뒤로 선 자세에서, 랙에 막힌 바벨을 등으로 최대로 밀어 올리는 운동입니다. 몸을 앞으로 기울여 땅을 미는 자세에서 힘을 냅니다.\n\n■ 이렇게 하세요\n· 바벨을 랙의 걸이 밑, 어깨 높이보다 조금 낮게 걸어 위로 올라가지 않게 합니다.\n· 바벨 밑에 들어가 등 위에 얹고, 발을 앞뒤로 벌립니다. 앞무릎을 굽히고 몸을 살짝 앞으로 기울입니다.\n· 뒷발 앞꿈치와 앞발로 바닥을 밀어 바벨을 위로 들어 올리려는 힘을 최대로 냅니다.\n' +
      HOW + '\n· 정해진 세트를 한 뒤 앞발을 바꿉니다.' +
      WHY + '두 다리로 땅을 밀어 몸을 앞으로 보내는 자세의 힘을 기릅니다. 투구에서 뒷다리로 밀고 앞다리로 받는 동안 쓰는 힘을 관절에 무리 없이 최대로 연습합니다.' +
      ig('p/DVCnD3IFx7H', 4.4, 8.9),
  },
  {
    title: '오버커밍 쿼터 스쿼트 (핀 푸시)',
    bodyParts: ['고관절', '햄스트링·둔근', '전신'], movementPattern: '스쿼트',
    intensity: '높음', difficulty: '중급', equipment: ['바벨'], ...HOLD, perSide: false,
    clip: 'squatpush.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n바벨을 등에 지고 무릎을 4분의 1쯤 굽힌 자세에서, 랙에 막힌 바벨을 최대로 밀어 올리는 운동입니다. 점프할 때 쓰는 무릎 · 엉덩이 각도에서 힘을 냅니다.\n\n■ 이렇게 하세요\n· 무릎을 조금 굽혀 선 자세에서 바벨이 등에 닿는 높이에 걸이를 맞추고, 그 위쪽은 막아 바벨이 올라가지 않게 합니다.\n· 바벨 밑에 들어가 등 위에 얹고 발을 어깨너비로 벌립니다. 무릎과 엉덩이를 살짝 굽힌 쿼터 스쿼트 자세를 잡습니다.\n· 두 발로 바닥을 밀며 바벨을 위로 들어 올리려는 힘을 최대로 냅니다. 무릎이 안으로 모이지 않게 합니다.\n' +
      HOW + '\n· 앉는 깊이를 주마다 바꿔 여러 각도에서 할 수 있습니다.' +
      WHY + '점프 · 투구 출발에 쓰는 각도에서 하체가 낼 수 있는 가장 큰 힘을 끌어 올립니다. 이어서 점프를 하면 더 높이 뛰는 효과도 기대할 수 있습니다.' +
      ig('p/CgfuSQuph_a', 0, 11.9),
  },
  {
    title: '오버커밍 미드 사이 풀',
    bodyParts: ['고관절', '햄스트링·둔근', '등', '전신'], movementPattern: '힌지',
    intensity: '높음', difficulty: '중급', equipment: ['바벨'], ...HOLD, perSide: false,
    clip: 'imtp.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n허벅지 중간 높이에 고정한 바벨을 잡고, 엉덩이와 다리로 최대로 당겨 올리는 운동입니다. 바벨이 막혀 움직이지 않으므로 몸 전체가 낼 수 있는 가장 큰 힘을 안전하게 냅니다.\n\n■ 이렇게 하세요\n· 랙의 안전바 밑에 바벨을 두어 위로 올라가지 않게 하고, 바벨이 허벅지 중간에 오도록 높이를 맞춥니다.\n· 바벨을 어깨너비로 잡고 무릎을 조금 굽힌 채 엉덩이를 살짝 뒤로 뺍니다. 상체는 곧게, 어깨는 바벨 바로 위에 둡니다.\n· 팔은 곧게 편 채 두 발로 바닥을 밀며 바벨을 끌어 올리려는 힘을 최대로 냅니다. 팔로 당기거나 허리를 젖히지 않습니다.\n' +
      HOW +
      WHY + '땅을 미는 힘을 몸통을 거쳐 위로 한 번에 넘기는 연습입니다. 무게를 들지 않아 허리 부담이 적고, 짧은 시간에 큰 힘을 내는 능력을 기릅니다.' +
      ig('p/DTii5OQEZC6', 0, 14.8),
  },
  {
    title: '오버커밍 한 발 카프 레이즈',
    bodyParts: ['종아리·발목'], movementPattern: null,
    intensity: '중간', difficulty: '중급', equipment: ['바벨'], ...HOLD, perSide: true,
    clip: 'calf.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n바벨을 등에 지고 한 발로 서서, 랙에 막힌 바벨을 뒤꿈치를 들어 올리는 힘으로 최대로 미는 운동입니다. 종아리와 발목이 낼 수 있는 큰 힘을 관절 부담 없이 냅니다.\n\n■ 이렇게 하세요\n· 원판 위에 앞꿈치를 올리고 섰을 때 바벨이 등에 닿는 높이에 걸이를 맞추고, 그 위쪽은 막아 바벨이 올라가지 않게 합니다.\n· 바벨 밑에 들어가 등 위에 얹고 한 발 앞꿈치를 원판 위에 둡니다. 반대 발은 들어 올립니다.\n· 무릎을 곧게 둔 채 뒤꿈치를 들어 올리려는 힘을 최대로 냅니다.\n' +
      HOW + '\n· 정해진 세트를 한 뒤 발을 바꿉니다.' +
      WHY + '앞발이 땅에 닿아 버티는 순간 발목과 종아리가 크게 일합니다. 짧고 강하게 버티는 힘을 길러 착지를 단단하게 하고 아킬레스건 쪽을 튼튼하게 합니다.' +
      ig('p/DbSnMZdTC5X', 0, 9.5),
  },
  {
    title: '오버커밍 벤치 핀 프레스',
    bodyParts: ['가슴', '삼두', '어깨'], movementPattern: '밀기',
    intensity: '높음', difficulty: '중급', equipment: ['바벨', '벤치'], ...HOLD, perSide: false,
    clip: 'benchpin.mp4', aspectRatio: 720 / 900,
    description:
      '■ 어떤 운동인가\n벤치에 누워 랙의 핀 밑에 걸린 바벨을 최대로 밀어 올리는 운동입니다. 바벨이 핀에 막혀 움직이지 않으므로 무게 걱정 없이 상체의 가장 큰 힘을 냅니다.\n\n■ 이렇게 하세요\n· 랙 안에 벤치를 두고, 누웠을 때 가슴 위 한 뼘쯤에서 바벨이 핀에 막히도록 높이를 맞춥니다.\n· 벤치에 누워 바벨을 어깨너비보다 조금 넓게 잡고, 날개뼈를 모아 벤치에 붙입니다. 두 발은 바닥을 단단히 딛습니다.\n· 바벨을 위로 밀어 올리려는 힘을 최대로 냅니다. 엉덩이가 벤치에서 뜨지 않게 합니다.\n' +
      HOW + '\n· 던지는 어깨가 아프면 하지 않습니다.' +
      WHY + '상체의 미는 힘을 관절에 무리 없이 끌어 올립니다. 시즌 중처럼 무거운 벤치 프레스가 부담스러울 때 힘을 지키는 데 씁니다.' +
      ig('p/CmPe24zD5YW', 0, 6.3),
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
