/**
 * 2026-12-11 김민: 워밍업을 짧고 확실하게 다시 짜려고 인스타그램에서 고른 동작 일곱을 워밍업에 넣는다.
 *   · 같은 동작이 이미 있으면 넣지 않고 있는 것을 쓴다 — 90/90 회전(→ 90/90 힙 스위치), 어덕터 록백(→ 내전근 록백),
 *     밴드 디스로케이트(→ 막대 숄더 디스로케이트), 밴드 90/90 외회전(→ 하프닐링 튜빙 외회전 90도).
 *   · 워밍업은 한 세트로 바로 다음 동작으로 넘어가는 순서라 처방은 1세트, 쉬는 시간 15초.
 *   · 루틴에 담는 일은 구성이 정해진 뒤 따로 한다. 이 스크립트는 운동만 만든다.
 *   · 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4, 참고 영상 줄의 구간 끝 '*'.
 *     클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-warmup-instagram-2026-12-11.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-warmup-instagram-2026-12-11.mjs <클립 폴더> --apply
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const ig = (path, start, end) => `\n\nInstagram 참고 영상 https://www.instagram.com/${path}/ | ${start}-${end}*`;
const WHY = '\n\n■ 투수에게 왜 필요한가\n';
const BASE = {
  category: '워밍업', movementPattern: null, intensity: '매우 낮음', difficulty: '초급',
  sets: 1, holdSeconds: null, restSeconds: 15, aspectRatio: 720 / 1280,
};

const NEW = [
  {
    title: '토 터치 + 코브라',
    ...BASE, equipment: ['맨몸'], bodyParts: ['햄스트링·둔근', '코어', '어깨'], reps: 6, perSide: false,
    clip: 'toecobra.mp4',
    description:
      '■ 어떤 운동인가\n엎드려뻗친 자세에서 엉덩이를 높이 들어 한 손으로 반대 발끝을 터치하고, 다시 내려와 골반을 바닥 쪽으로 낮추며 가슴을 드는 동작을 이어 합니다. 다리 뒤쪽과 가슴 · 배 앞쪽을 번갈아 늘립니다.\n\n■ 이렇게 하세요\n' +
      '· 손을 어깨 아래에 짚고 엎드려뻗친 자세를 만듭니다.\n' +
      '· 엉덩이를 높이 들어 몸을 ㅅ자로 만들고, 한 손을 떼어 반대 발끝을 터치합니다.\n' +
      '· 엎드려뻗친 자세로 돌아와 골반을 낮추고 가슴을 들어 앞을 봅니다.\n' +
      '· 손을 바꿔 가며 번갈아 6번 합니다.' +
      WHY + '다리 뒤쪽 · 어깨 · 몸통을 한 동작으로 데워, 짧은 시간에 몸 전체를 움직일 준비를 합니다.' +
      ig('p/DgAtYX-tMzV', 3.8, 9.15),
  },
  {
    title: '흉추 열기 + 햄스트링 스트레치',
    ...BASE, equipment: ['맨몸'], bodyParts: ['전신', '햄스트링·둔근', '어깨'], reps: 5, perSide: true,
    clip: 'tspine.mp4',
    description:
      '■ 어떤 운동인가\n엎드려뻗친 자세에서 한 팔을 하늘로 돌려 가슴을 연 뒤, 손을 내리고 엉덩이를 뒤로 보내 다리 뒤쪽을 늘리는 동작입니다. 흉추 회전과 햄스트링을 한 번에 풉니다.\n\n■ 이렇게 하세요\n' +
      '· 엎드려뻗친 자세에서 한 발을 손 바깥으로 내딛습니다.\n' +
      '· 같은 쪽 팔을 하늘로 들며 가슴을 열고 손끝을 봅니다.\n' +
      '· 손을 내려 바닥을 짚고, 엉덩이를 뒤로 보내며 앞다리를 펴 다리 뒤쪽을 늘립니다.\n' +
      '· 한쪽에 5번씩 합니다.' +
      WHY + '던질 때 크게 도는 등(흉추)과 다리 뒤쪽을 함께 풀어, 상체 · 하체 어느 날에도 맞는 워밍업입니다.' +
      ig('p/DgAtYX-tMzV', 18.8, 22.15),
  },
  {
    title: '스쿼트 투 햄스트링',
    ...BASE, equipment: ['맨몸'], bodyParts: ['햄스트링·둔근', '고관절'], reps: 6, perSide: false,
    clip: 'squatham.mp4',
    description:
      '■ 어떤 운동인가\n발끝을 잡고 깊게 앉았다가, 손을 놓지 않은 채 엉덩이를 들어 다리를 펴는 동작입니다. 고관절과 다리 뒤쪽을 오가며 풉니다.\n\n■ 이렇게 하세요\n' +
      '· 발을 어깨너비로 벌리고 숙여 발끝(또는 발등)을 잡습니다.\n' +
      '· 가슴을 세우며 깊게 앉아 팔꿈치로 무릎 안쪽을 밉니다.\n' +
      '· 손을 그대로 둔 채 엉덩이를 들어 무릎을 펴고 다리 뒤쪽을 늘립니다.\n' +
      '· 천천히 6번 오갑니다.' +
      WHY + '스쿼트 · 데드리프트 전에 쪼그려 앉는 자세와 엉덩이 접기를 미리 열어 첫 세트부터 자세가 나오게 합니다.' +
      ig('p/DZwj2NvzOrd', 2.2, 5.35),
  },
  {
    title: '런지 투 햄스트링',
    ...BASE, equipment: ['맨몸'], bodyParts: ['햄스트링·둔근', '고관절'], reps: 5, perSide: true,
    clip: 'lungeham.mp4',
    description:
      '■ 어떤 운동인가\n깊은 런지 자세에서 손을 바닥에 짚고, 엉덩이를 뒤로 보내며 앞다리를 펴는 동작을 오갑니다. 뒷다리 고관절 앞쪽과 앞다리 뒤쪽을 번갈아 늘립니다.\n\n■ 이렇게 하세요\n' +
      '· 한 발을 크게 내딛어 런지 자세를 만들고 두 손을 앞발 옆 바닥에 짚습니다.\n' +
      '· 엉덩이를 낮춰 뒷다리 고관절 앞쪽을 늘립니다.\n' +
      '· 엉덩이를 뒤로 보내며 앞무릎을 펴고 발끝을 몸쪽으로 당겨 다리 뒤쪽을 늘립니다.\n' +
      '· 한쪽에 5번씩 오갑니다.' +
      WHY + '투구 때 크게 벌어지는 앞다리 · 뒷다리 자세를 미리 열어, 하체 운동과 던지기 전에 고관절을 준비합니다.' +
      ig('p/DZwj2NvzOrd', 5.4, 9.15),
  },
  {
    title: '밴드 어라운드 더 월드',
    ...BASE, intensity: '낮음', equipment: ['밴드'], bodyParts: ['어깨', '견갑'], reps: 5, perSide: true,
    clip: 'atw.mp4',
    description:
      '■ 어떤 운동인가\n한 손으로 밴드 끝을 허리 옆에 고정하고, 다른 손으로 반대쪽 끝을 잡은 채 팔을 편 상태로 앞 · 머리 위 · 옆을 지나 크게 원을 그리는 어깨 워밍업입니다. 어깨를 전 범위로 움직이며 회전근개와 날개뼈 주변을 깨웁니다.\n\n■ 이렇게 하세요\n' +
      '· 가벼운 밴드의 한쪽 끝을 한 손으로 잡아 허리 옆에 둡니다.\n' +
      '· 다른 손으로 밴드를 잡고 팔을 편 채 앞에서 머리 위로 올립니다.\n' +
      '· 머리 위를 지나 옆으로, 다시 아래로 천천히 크게 원을 그립니다.\n' +
      '· 어깨가 귀 쪽으로 으쓱 올라가지 않게 합니다. 한쪽에 5번씩 합니다.' +
      WHY + '던지기 · 머리 위로 미는 운동 전에 어깨를 끝까지 돌려 보며 회전근개를 깨웁니다. 빠르기보다 부드럽게 크게 돌리는 것이 중요합니다.' +
      ig('p/DNlHtWgI1Eo', 0, 6.85),
  },
  {
    title: '루프 밴드 풀 어파트 + 오버헤드 리치',
    ...BASE, intensity: '낮음', equipment: ['밴드'], bodyParts: ['어깨', '견갑', '등'], reps: 10, perSide: false,
    clip: 'loopover.mp4',
    description:
      '■ 어떤 운동인가\n작은 루프 밴드를 손목에 걸고 양손을 벌려 밴드를 팽팽하게 유지한 채, 팔을 머리 위로 올렸다 내리는 동작입니다. 날개뼈를 바깥으로 돌리는 힘과 회전근개를 함께 깨웁니다.\n\n■ 이렇게 하세요\n' +
      '· 작은 루프 밴드를 두 손목에 겁니다.\n' +
      '· 팔꿈치를 굽혀 손을 가슴 앞에 두고 손목을 벌려 밴드를 팽팽하게 합니다.\n' +
      '· 밴드가 느슨해지지 않게 벌린 채 천천히 머리 위로 올렸다가 내립니다.\n' +
      '· 어깨를 으쓱하지 않고 10번 합니다.' +
      WHY + '미는 운동과 던지기 전에 어깨 바깥쪽 회전근개와 날개뼈 근육을 깨워, 머리 위로 팔을 올릴 때 어깨가 안정됩니다.' +
      ig('p/Db_wsjUEZH1', 15, 22.5),
  },
  {
    title: '쿠반 프레스',
    ...BASE, intensity: '낮음', equipment: ['덤벨'], bodyParts: ['어깨', '견갑'], reps: 8, perSide: false,
    clip: 'cuban.mp4',
    description:
      '■ 어떤 운동인가\n가벼운 덤벨로 팔꿈치를 어깨 높이까지 들고, 아래팔을 위로 돌린 뒤 머리 위로 미는 세 동작을 이어 하는 어깨 워밍업입니다. 회전근개(바깥 돌림)와 어깨 위쪽을 함께 씁니다.\n\n■ 이렇게 하세요\n' +
      '· 아주 가벼운 덤벨(1~3kg)을 양손에 들고 섭니다.\n' +
      '· 팔꿈치를 옆으로 어깨 높이까지 들어 90도로 굽힙니다.\n' +
      '· 팔꿈치 높이를 지킨 채 아래팔을 위로 돌려 세웁니다.\n' +
      '· 머리 위로 밀었다가 같은 순서를 거꾸로 밟아 내립니다. 8번 합니다.' +
      WHY + '던지는 팔이 뒤로 젖혀지는 자세(외회전)와 머리 위 미는 자세를 가볍게 미리 써, 어깨 운동 날 첫 세트 전에 회전근개를 준비합니다.' +
      ig('p/Dgur8-IskTn', 4.2, 8.35),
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
