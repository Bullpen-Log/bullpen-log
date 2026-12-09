/**
 * 2026-12-09 김민: 파트별 핵심 운동 다시 보기의 셋째 파트 — 회복 및 보강.
 *
 * '회복 및 보강' 카테고리가 하체 · 모빌리티와 겹쳐 갈 곳이 헷갈려 카테고리를 걷는다. 그 운동은 하체 스트렝스로 옮기고 계열을
 * '보강'으로 둔다 — 일정의 보강 구간은 이 계열만 뽑고, 본운동 · 근력 날 셈 · 무거운 하체에는 안 든다(lib/exercise-meta.ts isPrehab).
 * 덤벨 프론트랙 내로우 스쿼트만 무게를 드는 스쿼트라 계열 '스쿼트'로 본운동에 넣는다.
 *
 * 같이 영어 인스타그램 후보 30칸 가운데 고른 둘(8번 숏 레버 코펜하겐 · 17번 티비알리스 레이즈)을 같은 자리(하체 · 보강)에 더한다.
 *   · 설명은 원본 영상을 장면마다 보고 썼다. 8번은 영상이 둘인데 첫 영상(16초 버티기)을 쓴다.
 *   · 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4, 참고 영상 줄의 구간 끝 '*'.
 *     클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 더하지 않는다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-prehab-merge-2026-12-09.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-prehab-merge-2026-12-09.mjs <클립 폴더> --apply
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const OLD_CATEGORY = '회복 및 보강';
const SQUAT_TITLE = '덤벨 프론트랙 내로우 스쿼트';
const ig = (path, start, end) => `\n\nInstagram 참고 영상 https://www.instagram.com/${path}/ | ${start}-${end}*`;
const WHY = '\n\n■ 투수에게 왜 필요한가\n';

const NEW = [
  {
    title: '숏 레버 코펜하겐',
    bodyParts: ['고관절', '코어'],
    intensity: '중간', difficulty: '초급', equipment: ['벤치'],
    sets: 3, reps: null, holdSeconds: 20, restSeconds: 45, perSide: true,
    clip: 'copenhagen.mp4', aspectRatio: 720 / 900,
    description:
      '■ 어떤 운동인가\n벤치 옆에 옆으로 누워 위쪽 다리의 무릎을 벤치에 걸고, 팔꿈치와 그 무릎으로 몸을 들어 버티는 운동입니다. 발목을 거는 코펜하겐 플랭크보다 지렛대가 짧아 허벅지 안쪽(내전근)에 실리는 힘이 작아, 처음 시작하는 단계로 씁니다.\n\n■ 이렇게 하세요\n· 벤치 옆에 옆으로 누워 아래쪽 팔꿈치를 어깨 바로 아래에 짚습니다.\n· 위쪽 다리를 벤치 위에 올려 무릎 안쪽이 벤치에 닿게 하고, 정강이는 벤치 끝 밖으로 둡니다.\n· 아래쪽 다리는 곧게 펴 벤치 아래에 둡니다.\n· 위 무릎으로 벤치를 눌러 엉덩이를 들고, 머리부터 무릎까지 일직선으로 만듭니다.\n· 엉덩이가 처지거나 뒤로 빠지지 않게 정해진 시간 버틴 뒤 내려옵니다. 반대쪽도 같게 합니다.' +
      WHY + '앞발이 닿을 때 축다리 쪽 허벅지 안쪽이 늘어나며 골반을 붙잡습니다. 내전근이 약하면 사타구니를 다치기 쉽고, 버티는 힘이 모자라 골반이 일찍 열립니다. 이 단계가 쉬우면 코펜하겐 플랭크로 넘어갑니다.' +
      ig('p/DDa-mAfzaEx', 0, 16.3),
  },
  {
    title: '티비알리스 레이즈',
    bodyParts: ['종아리·발목'],
    intensity: '낮음', difficulty: '초급', equipment: ['벤치', '케틀벨'],
    sets: 2, reps: 15, holdSeconds: null, restSeconds: 45, perSide: true,
    clip: 'tibialis.mp4', aspectRatio: 720 / 1280,
    description:
      '■ 어떤 운동인가\n벤치에 앉아 한 다리를 앞으로 뻗고, 발등에 케틀벨 손잡이를 걸어 발끝을 몸 쪽으로 당겨 올리는 운동입니다. 정강이 앞 근육(전경골근)을 따로 키웁니다.\n\n■ 이렇게 하세요\n· 벤치 끝에 앉아 한 다리를 앞으로 뻗어 발목이 벤치 밖으로 나오게 둡니다.\n· 가벼운 케틀벨 손잡이를 발등 앞쪽(발가락 뿌리 근처)에 겁니다.\n· 무릎을 편 채 발끝을 정강이 쪽으로 끝까지 당겨 올립니다.\n· 위에서 1초 머문 뒤 천천히 내려 발끝이 아래로 향하게 합니다.\n· 정해진 횟수를 한 뒤 다리를 바꿉니다. 케틀벨이 미끄러지면 무게를 줄입니다.' +
      WHY + '앞발이 땅에 닿는 순간 정강이 앞 근육이 발이 툭 떨어지지 않게 붙잡고, 무릎과 발목으로 오는 충격을 나눠 받습니다. 종아리만 키우고 이쪽이 약하면 착지 때 발목이 흔들리고 무릎 앞쪽이 아프기 쉽습니다.' +
      ig('p/C2DAQ1foyn7', 4.6, 9),
  },
];

const dir = process.argv[2];
const apply = process.argv.includes('--apply');
if (!dir || dir.startsWith('--')) throw new Error('클립 폴더를 주세요');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const bucket = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY).storage.from('pitch-videos');
try {
  /* 1. 회복 및 보강 → 하체 스트렝스 · 계열 '보강' (프론트랙 스쿼트만 '스쿼트') */
  const old = await prisma.exerciseVideo.findMany({
    where: { category: OLD_CATEGORY },
    select: { id: true, title: true, movementPattern: true },
    orderBy: { title: 'asc' },
  });
  for (const ex of old) {
    const pattern = ex.title === SQUAT_TITLE ? '스쿼트' : '보강';
    console.log(`옮김 · ${ex.title} · 하체 스트렝스 · ${pattern}${ex.movementPattern ? ` (예전 계열 ${ex.movementPattern})` : ''}`);
    if (apply) {
      await prisma.exerciseVideo.update({
        where: { id: ex.id },
        data: { category: '하체 스트렝스', movementPattern: pattern },
      });
    }
  }

  /* 2. 새 운동 둘 */
  for (const { clip, ...n } of NEW) {
    const same = await prisma.exerciseVideo.findFirst({ where: { title: n.title }, select: { id: true } });
    if (same) { console.log(`${n.title} · 이미 있음`); continue; }
    if (!existsSync(join(dir, clip))) throw new Error(`${n.title} 클립 없음: ${clip}`);
    console.log(`새로 · ${n.title} · 하체 스트렝스 · 보강 · 클립`);
    if (!apply) continue;
    const row = await prisma.exerciseVideo.create({
      data: {
        ...n,
        category: '하체 스트렝스',
        movementPattern: '보강',
        source: 'REFERENCE',
        referenceVideoId: null,
        videoPath: null,
        detailsFilledAt: new Date(),
      },
      select: { id: true },
    });
    const { error } = await bucket.upload(`shoot-reference/exercises/${row.id}.mp4`, readFileSync(join(dir, clip)), { contentType: 'video/mp4', upsert: true });
    if (error) throw new Error(`${n.title} 클립 올리기 실패: ${error.message}`);
  }

  if (apply) {
    const left = await prisma.exerciseVideo.count({ where: { category: OLD_CATEGORY } });
    if (left !== 0) throw new Error(`아직 ${OLD_CATEGORY} 운동이 ${left}개 남음`);
  } else {
    console.log('--apply 로 저장한다.');
  }
} finally {
  await prisma.$disconnect();
}
