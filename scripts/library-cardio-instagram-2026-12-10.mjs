/**
 * 2026-12-10 김민: 파트별 핵심 운동 다시 보기 — 유산소. 헬스장에서 흔히 하는, 심박을 적당히 올리고 회복을 돕는 유산소 셋을 넣는다.
 *   · 실내 자전거 · 로잉 머신 · 스텝밀. 인터벌이 목적이 아니라 '말은 할 수 있을 만큼'으로 8분 이어서 하는 것.
 *   · 8분인 까닭: 회복날 유산소 칸은 30분 날에 약 7분 반 몫이라, 10분이면 쉬는 시간까지 11분으로 그날이 36분이 된다(섀도 복싱 9분과 같게 맞춤).
 *   · 처방은 다른 유산소처럼 시간으로 — 1세트 × 480초(화면에는 8분). 강도 '낮음'이라 회복날 맨 앞의 가벼운 유산소로도 나간다
 *     (lib/report/theme.ts isRecoveryLight 가 유산소는 장비 '머신'을 보지 않게 같은 커밋에서 고쳤다).
 *   · 로잉은 원본이 위(틀린 자세) · 아래(바른 자세) 두 화면이라 아래만 잘라 쓴다.
 *   · 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4, 참고 영상 줄의 구간 끝 '*'.
 *     클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-cardio-instagram-2026-12-10.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-cardio-instagram-2026-12-10.mjs <클립 폴더> --apply
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const ig = (path, start, end) => `\n\nInstagram 참고 영상 https://www.instagram.com/${path}/ | ${start}-${end}*`;
const WHY = '\n\n■ 투수에게 왜 필요한가\n';
const NINE_SIXTEEN = 720 / 1280;
const BASE = {
  category: '유산소', movementPattern: null, equipment: ['머신'], intensity: '낮음', difficulty: '초급',
  sets: 1, reps: null, perSide: false, holdSeconds: 480, restSeconds: 60,
};
const EASY = '· 숨이 조금 차지만 말은 이어서 할 수 있을 만큼으로 합니다. 노래는 못 부를 정도가 알맞습니다.\n';

const NEW = [
  {
    title: '실내 자전거',
    ...BASE, bodyParts: ['고관절', '햄스트링·둔근'],
    clip: 'bike.mp4', aspectRatio: NINE_SIXTEEN,
    description:
      '■ 어떤 운동인가\n실내 자전거를 편한 저항으로 꾸준히 타는 유산소입니다. 체중을 싣지 않고 다리만 돌려 무릎 · 발목 부담이 적습니다.\n\n■ 이렇게 하세요\n' +
      '· 안장 높이는 페달이 가장 아래에 왔을 때 무릎이 살짝 굽을 만큼 맞춥니다.\n' +
      '· 상체는 곧게 세우고 어깨에 힘을 뺍니다.\n' +
      '· 저항을 낮게 두고 일정한 빠르기로 8~10분 이어서 탑니다.\n' +
      EASY +
      '· 다리가 무거워질 만큼 저항을 올리지 않습니다.' +
      WHY + '심박을 적당히 올려 몸을 데우고, 던진 다음 날 굳은 몸을 가볍게 풀어 줍니다. 달리기와 달리 착지 충격이 없어 다리 근육통을 키우지 않습니다.' +
      ig('p/DgkLW5ehRzP', 0, 10),
  },
  {
    title: '로잉 머신',
    ...BASE, bodyParts: ['전신', '등', '햄스트링·둔근'],
    clip: 'row.mp4', aspectRatio: 720 / 620,
    description:
      '■ 어떤 운동인가\n로잉 머신에 앉아 다리로 밀고 몸통 · 팔로 손잡이를 당기기를 이어 하는 유산소입니다. 다리 · 엉덩이 · 등을 함께 써서 전신으로 심박을 올립니다.\n\n■ 이렇게 하세요\n' +
      '· 발을 끈으로 고정하고 손잡이를 잡은 채 무릎을 굽혀 앞으로 갑니다.\n' +
      '· 다리로 먼저 밀고, 다리가 거의 펴지면 상체를 살짝 뒤로 젖히며 손잡이를 명치 쪽으로 당깁니다.\n' +
      '· 돌아올 때는 팔을 먼저 펴고, 어깨를 엉덩이보다 먼저 앞으로 보낸 뒤 무릎을 굽힙니다.\n' +
      '· 1분에 20번 안팎으로 천천히 당기며 8~10분 이어서 합니다.\n' +
      EASY +
      '· 팔로만 당기지 않습니다. 힘의 대부분은 다리에서 나옵니다.' +
      WHY + '앉아서 전신을 써 심박을 고르게 올리고, 착지 충격이 없어 회복날에도 부담이 적습니다. 등 근육을 가볍게 계속 써 던진 뒤 뭉친 몸을 풀어 줍니다.' +
      ig('p/DMswWPEotDU', 0, 6.1),
  },
  {
    title: '스텝밀',
    ...BASE, bodyParts: ['햄스트링·둔근', '고관절', '종아리·발목'],
    clip: 'stair.mp4', aspectRatio: NINE_SIXTEEN,
    description:
      '■ 어떤 운동인가\n계단이 계속 내려오는 머신(스텝밀)에서 한 계단씩 걸어 오르는 유산소입니다. 뛰지 않고 걸어서 엉덩이 · 허벅지를 쓰며 심박을 올립니다.\n\n■ 이렇게 하세요\n' +
      '· 낮은 단계에서 시작해 몸이 데워지면 한두 단계만 올립니다.\n' +
      '· 발 전체로 계단을 딛고, 상체는 곧게 세웁니다.\n' +
      '· 손잡이는 균형만 잡을 만큼 가볍게 잡고 몸무게를 싣지 않습니다.\n' +
      '· 8~10분 같은 빠르기로 이어서 오릅니다.\n' +
      EASY +
      '· 다리가 무거워지면 단계를 내립니다.' +
      WHY + '걸어 오르는 동작이라 충격 없이 심박을 올리고, 엉덩이 · 허벅지를 가볍게 계속 써 하체 혈류를 돕습니다.' +
      ig('p/C4YY1UJxvZA', 0, 10.3),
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
