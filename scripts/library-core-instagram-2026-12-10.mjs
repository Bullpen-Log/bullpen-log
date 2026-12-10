/**
 * 2026-12-10 김민: 파트별 핵심 운동 다시 보기 — 코어. 영어 인스타그램 후보 37칸 가운데 일곱을 넣는다.
 *   · 4번 TRX 폴아웃 · 6번 행잉 니 레이즈 · 9번 한 팔 로우(벤치 플랭크) · 21번 하프닐링 래터럴 틸트 ·
 *     23번 수트케이스 캐리(무릎 올리며 걷기) · 24번 웨이터 캐리(무릎 올리며 걷기) · 31번 덤벨 찹.
 *   · 23번은 걷기만 하는 '싱글암 파머스 캐리'가 이미 있어, 무릎을 배꼽까지 올리며 걷는 구간만 쓴다.
 *   · 10번 케틀벨 드래그는 '베어 플랭크 원판 드래그'와 같은 드래그라 넣지 않는다(김민: 비슷하면 넣지 마).
 *   · 처방은 기존 코어 운동처럼 2세트 · 세트 사이 60초. 설명은 원본 영상을 장면마다 보고 썼다.
 *   · 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4, 참고 영상 줄의 구간 끝 '*'.
 *     클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-core-instagram-2026-12-10.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-core-instagram-2026-12-10.mjs <클립 폴더> --apply
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const ig = (path, start, end) => `\n\nInstagram 참고 영상 https://www.instagram.com/${path}/ | ${start}-${end}*`;
const WHY = '\n\n■ 투수에게 왜 필요한가\n';
const FOUR_FIVE = 720 / 900;
const THREE_FOUR = 720 / 960;
const BASE = { movementPattern: null, intensity: '중간', difficulty: '중급', sets: 2, holdSeconds: null, restSeconds: 60 };

const NEW = [
  {
    title: '닐링 TRX 폴아웃',
    bodyParts: ['코어', '어깨'], equipment: ['TRX'], ...BASE, reps: 8, perSide: false,
    clip: 'trx.mp4', aspectRatio: FOUR_FIVE,
    description:
      '■ 어떤 운동인가\n무릎을 꿇고 TRX 손잡이를 잡은 채, 팔을 머리 위로 뻗으며 몸을 앞으로 쓰러뜨렸다 돌아오는 운동입니다. 몸이 길어질수록 허리가 꺾이려는 힘이 커지고, 복근과 광배근이 그 힘을 버팁니다.\n\n■ 이렇게 하세요\n' +
      '· TRX 길이를 무릎 꿇고 팔을 앞으로 뻗었을 때 손잡이가 허리 높이에 오게 맞춥니다.\n' +
      '· 무릎부터 머리까지 한 줄로 세우고 갈비뼈를 내립니다.\n' +
      '· 팔을 편 채 머리 위로 뻗으며 몸을 천천히 앞으로 기울입니다. 허리가 꺾이기 직전까지만 갑니다.\n' +
      '· 손잡이를 아래로 누르며 같은 길로 돌아옵니다. 엉덩이가 먼저 빠지지 않게 합니다.\n' +
      '· 몸을 세울수록 쉬워지고, 무릎을 뒤로 뺄수록 어려워집니다.' +
      WHY + '팔이 머리 위로 길게 뻗을 때 허리가 꺾이지 않게 버티는 힘을 기릅니다. 공을 놓으며 팔이 앞으로 뻗어 나가는 동안 몸통이 받쳐 주어야 허리 부담이 줄어듭니다.' +
      ig('p/CxLRSP-un5U', 0, 14.4),
  },
  {
    title: '행잉 니 레이즈',
    bodyParts: ['코어', '고관절', '손목·전완'], equipment: ['철봉'], ...BASE, reps: 10, perSide: false,
    clip: 'hanging.mp4', aspectRatio: THREE_FOUR,
    description:
      '■ 어떤 운동인가\n철봉에 매달린 채 무릎을 가슴 쪽으로 끌어올리는 운동입니다. 다리만 드는 것이 아니라 골반을 말아 올려야 복근이 일합니다.\n\n■ 이렇게 하세요\n' +
      '· 철봉을 어깨너비로 잡고 매달립니다. 어깨를 귀에서 멀리 내려 몸을 단단히 붙잡습니다.\n' +
      '· 무릎을 굽혀 가슴 쪽으로 끌어올리고, 마지막에 골반을 말아 엉덩이를 앞으로 들어 올립니다.\n' +
      '· 천천히 내려옵니다. 다리를 흔들어 반동으로 올리지 않습니다.\n' +
      '· 몸이 앞뒤로 흔들리면 잠깐 멈춘 뒤 다음 반복을 합니다.' +
      WHY + '골반을 말아 올리는 복근 힘과 매달려 버티는 악력을 함께 기릅니다. 몸통 앞쪽이 약하면 다리를 들 때 허리가 꺾이는데, 이 버릇을 잡아 줍니다.' +
      ig('p/DerI5_VkW7z', 0, 14.8),
  },
  {
    title: '벤치 플랭크 싱글암 덤벨 로우',
    bodyParts: ['코어', '등'], equipment: ['덤벨', '벤치'], ...BASE, reps: 8, perSide: true,
    clip: 'row.mp4', aspectRatio: FOUR_FIVE,
    description:
      '■ 어떤 운동인가\n한 손으로 벤치를 짚고 다리를 뒤로 뻗은 플랭크 자세에서, 다른 손으로 덤벨을 당기는 운동입니다. 한 손을 떼는 순간 몸이 돌아가려 하고, 복사근이 그 힘을 붙잡습니다.\n\n■ 이렇게 하세요\n' +
      '· 한 손으로 벤치를 짚고 두 발을 뒤로 뻗어 몸을 한 줄로 만듭니다. 발은 어깨너비보다 조금 넓게 벌립니다.\n' +
      '· 다른 손으로 덤벨을 잡고 팔꿈치를 허리 쪽으로 당겨 올립니다.\n' +
      '· 당기는 동안 골반과 어깨를 바닥과 나란하게 둡니다. 몸이 옆으로 열리지 않게 버팁니다.\n' +
      '· 천천히 내리고, 정해진 횟수 뒤 손을 바꿉니다.' +
      WHY + '등으로 당기는 힘과 몸통이 돌지 않게 버티는 힘을 함께 씁니다. 공을 던진 뒤 팔과 몸통을 멈추는 데 쓰는 등과 복사근을 기릅니다.' +
      ig('p/C0h5MVJr3GQ', 0, 5.6),
  },
  {
    title: '하프닐링 덤벨 래터럴 틸트',
    bodyParts: ['코어'], equipment: ['덤벨'], ...BASE, reps: 8, perSide: true,
    clip: 'tilt.mp4', aspectRatio: THREE_FOUR,
    description:
      '■ 어떤 운동인가\n한쪽 무릎을 꿇고 한 손에 덤벨을 든 채, 몸통을 덤벨 쪽으로 기울였다 다시 세우는 운동입니다. 덤벨 반대쪽 옆구리가 몸을 끌어 세웁니다.\n\n■ 이렇게 하세요\n' +
      '· 한쪽 무릎을 꿇고 앞무릎을 90도로 세웁니다. 한 손에 덤벨을 들고 팔을 아래로 늘어뜨립니다.\n' +
      '· 골반은 그대로 둔 채 덤벨 쪽으로 몸통을 천천히 옆으로 기울입니다. 앞이나 뒤로 숙이지 않습니다.\n' +
      '· 반대쪽 옆구리 힘으로 몸을 다시 곧게 세웁니다.\n' +
      '· 정해진 횟수 뒤 무릎과 손을 바꿉니다.' +
      WHY + '투구할 때 몸통은 옆으로 기울며 팔을 올립니다. 골반은 고정한 채 옆구리로 몸통을 옆으로 굽혔다 세우는 힘을 기릅니다.' +
      ig('p/DdUFu_vCFLZ', 0, 8.6),
  },
  {
    title: '수트케이스 캐리 마치',
    bodyParts: ['코어', '고관절', '손목·전완'], equipment: ['케틀벨'], ...BASE, reps: 10, perSide: true,
    clip: 'suitcase.mp4', aspectRatio: FOUR_FIVE,
    description:
      '■ 어떤 운동인가\n한 손에만 케틀벨을 들고, 걸음마다 무릎을 배꼽 높이까지 올리며 천천히 걷는 운동입니다. 한 발로 서는 순간마다 몸이 무게 쪽으로 기울려 하고, 반대쪽 옆구리와 엉덩이가 버팁니다. 싱글암 파머스 캐리보다 한 발로 버티는 시간이 깁니다.\n\n■ 이렇게 하세요\n' +
      '· 한 손에 케틀벨을 들고 어깨를 펴고 똑바로 섭니다.\n' +
      '· 한 발씩 무릎을 배꼽 높이까지 올렸다 내리며 앞으로 걷습니다. 올린 무릎에서 잠깐 멈춥니다.\n' +
      '· 몸이 케틀벨 쪽으로 기울거나 어깨가 처지지 않게 버팁니다.\n' +
      '· 정해진 걸음 뒤 손을 바꿉니다.' +
      WHY + '다리를 들어 한 발로 설 때 몸통이 기울지 않게 버티는 힘을 기릅니다. 투구 첫 동작에서 다리를 들고 버티는 자세와 비슷합니다.' +
      ig('p/DHXJOn7y4cB', 6.9, 12.1),
  },
  {
    title: '웨이터 캐리 마치',
    bodyParts: ['코어', '어깨', '견갑'], equipment: ['케틀벨'], ...BASE, reps: 10, perSide: true,
    clip: 'waiter.mp4', aspectRatio: FOUR_FIVE,
    description:
      '■ 어떤 운동인가\n한 손으로 케틀벨을 머리 위로 들어 올린 채, 걸음마다 무릎을 배꼽 높이까지 올리며 걷는 운동입니다. 팔을 머리 위에 세운 채 버티어 어깨 안정과 몸통 버티기를 함께 합니다.\n\n■ 이렇게 하세요\n' +
      '· 케틀벨을 한 손으로 머리 위로 밀어 올리고 팔꿈치를 곧게 폅니다. 손목은 꺾이지 않게 둡니다.\n' +
      '· 팔이 귀 옆에 오게 세우고 갈비뼈를 내립니다.\n' +
      '· 한 발씩 무릎을 배꼽 높이까지 올렸다 내리며 천천히 걷습니다.\n' +
      '· 팔이 앞으로 기울거나 허리가 젖혀지지 않게 버팁니다. 정해진 걸음 뒤 손을 바꿉니다.\n' +
      '· 던지는 어깨가 아프면 하지 않습니다.' +
      WHY + '팔을 머리 위에 둔 채 어깨뼈를 붙잡는 힘을 기릅니다. 다리를 드는 동안에도 몸통과 어깨가 흔들리지 않게 버티는 연습입니다.' +
      ig('p/DHXJP_3SrKt', 4.6, 10.5),
  },
  {
    title: '하프닐링 덤벨 찹',
    bodyParts: ['코어', '어깨'], equipment: ['덤벨'], ...BASE, reps: 8, perSide: true,
    clip: 'chop.mp4', aspectRatio: THREE_FOUR,
    description:
      '■ 어떤 운동인가\n한쪽 무릎을 꿇고 덤벨 하나를 두 손으로 잡아, 한쪽 어깨 위에서 반대쪽 무릎 바깥까지 대각선으로 내렸다 다시 들어 올리는 운동입니다. 하체가 고정돼 몸통 회전으로 덤벨을 옮깁니다.\n\n■ 이렇게 하세요\n' +
      '· 한쪽 무릎을 꿇고 앞무릎을 90도로 세웁니다. 덤벨 하나를 두 손으로 잡습니다.\n' +
      '· 덤벨을 한쪽 어깨 위로 들어 올렸다가, 몸통을 돌려 반대쪽 무릎 바깥까지 대각선으로 내립니다.\n' +
      '· 같은 길로 다시 들어 올립니다. 팔 힘보다 몸통 회전으로 움직입니다.\n' +
      '· 골반은 앞을 본 채 두고, 허리를 젖히지 않습니다.\n' +
      '· 정해진 횟수 뒤 무릎과 방향을 바꿉니다.' +
      WHY + '위에서 아래로 대각선으로 몸통을 돌리는 길은 공을 던질 때 몸통이 내려 찍는 길과 비슷합니다. 하체를 고정한 채 몸통 회전으로 힘을 옮기는 연습입니다.' +
      ig('p/DdUFukiiE8W', 0, 11.9),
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
      data: { ...n, category: '코어', source: 'REFERENCE', referenceVideoId: null, videoPath: null, detailsFilledAt: new Date() },
      select: { id: true },
    });
    const { error } = await bucket.upload(`shoot-reference/exercises/${row.id}.mp4`, readFileSync(join(dir, clip)), { contentType: 'video/mp4', upsert: true });
    if (error) throw new Error(`${n.title} 클립 올리기 실패: ${error.message}`);
  }
  if (!apply) console.log('--apply 로 저장한다.');
} finally {
  await prisma.$disconnect();
}
