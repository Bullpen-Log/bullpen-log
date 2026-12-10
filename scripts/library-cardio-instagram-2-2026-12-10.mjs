/**
 * 2026-12-10 김민: 유산소 둘째 묶음 — 일립티컬 · 경사 트레드밀 걷기 · 리컴번트 자전거.
 *   · 첫 묶음(scripts/library-cardio-instagram-2026-12-10.mjs)과 같은 뜻: 인터벌이 아니라 '말은 할 수 있을 만큼'으로
 *     심박을 적당히 올리고 회복을 돕는 유산소. 처방도 같다 — 1세트 × 480초(8분), 강도 '낮음', 장비 '머신'.
 *     (회복날 유산소 칸이 30분 날에 약 7분 반 몫이라 8분으로 맞춘다.)
 *   · 일립티컬 원본은 틀린 자세 · 바른 자세가 이어져 바른 자세 구간만, 경사 걷기 원본은 손잡이를 잡는 장면 뒤 손을 놓고
 *     걷는 구간만 쓴다. 리컴번트는 손잡이도 같이 움직이는 기구다.
 *   · 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4, 참고 영상 줄의 구간 끝 '*'.
 *     클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-cardio-instagram-2-2026-12-10.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-cardio-instagram-2-2026-12-10.mjs <클립 폴더> --apply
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
  sets: 1, reps: null, perSide: false, holdSeconds: 480, restSeconds: 60, aspectRatio: NINE_SIXTEEN,
};
const EASY = '· 숨이 조금 차지만 말은 이어서 할 수 있을 만큼으로 합니다. 노래는 못 부를 정도가 알맞습니다.\n';

const NEW = [
  {
    title: '일립티컬',
    ...BASE, bodyParts: ['전신', '고관절', '햄스트링·둔근'],
    clip: 'ellip.mp4',
    description:
      '■ 어떤 운동인가\n발판과 손잡이가 함께 움직이는 머신(크로스 트레이너)에서 걷듯이 다리를 돌리는 유산소입니다. 발이 발판에서 떨어지지 않아 착지 충격이 없고, 손잡이를 밀고 당겨 팔도 같이 씁니다.\n\n■ 이렇게 하세요\n' +
      '· 발판에 발 전체를 올리고 상체를 곧게 세웁니다. 앞으로 숙이거나 손잡이에 기대지 않습니다.\n' +
      '· 엉덩이와 다리로 발판을 밀고, 손잡이는 가볍게 밀고 당깁니다.\n' +
      '· 저항은 낮게 두고 일정한 빠르기로 8~10분 이어서 합니다.\n' +
      EASY +
      '· 발뒤꿈치가 들려 발끝으로만 밟지 않게 합니다.' +
      WHY + '충격 없이 다리와 팔을 함께 움직여 심박을 고르게 올립니다. 던진 다음 날 굳은 몸을 데우고, 하체 근육통을 키우지 않고 회복을 돕습니다.' +
      ig('p/DYU5zTQNoLp', 3.3, 6.55),
  },
  {
    title: '경사 트레드밀 걷기',
    ...BASE, bodyParts: ['햄스트링·둔근', '고관절', '종아리·발목'],
    clip: 'tread.mp4',
    description:
      '■ 어떤 운동인가\n트레드밀의 경사를 높이고 걷는 속도로 올라가는 유산소입니다. 뛰지 않아 충격이 적고, 경사만큼 엉덩이 · 허벅지를 써서 심박이 오릅니다.\n\n■ 이렇게 하세요\n' +
      '· 속도는 걷는 빠르기(시속 4~5km)로 두고, 경사를 조금씩 올려 숨이 조금 찰 만큼 맞춥니다.\n' +
      '· 손잡이를 잡지 않고 팔을 자연스럽게 흔들며 걷습니다. 손잡이에 매달리면 다리가 하는 일이 줄어듭니다.\n' +
      '· 상체는 곧게 세우고 발 전체로 딛습니다.\n' +
      '· 8~10분 같은 빠르기로 이어서 걷습니다.\n' +
      EASY +
      '· 종아리나 정강이가 당기면 경사를 내립니다.' +
      WHY + '헬스장 어디에나 있는 기구로 충격 없이 심박을 올립니다. 오르막 걷기는 엉덩이를 가볍게 계속 써 하체 혈류를 돕고, 달리기보다 다음 날 다리 부담이 적습니다.' +
      ig('p/Deb-mVboQYk', 5.95, 12.85),
  },
  {
    title: '리컴번트 자전거',
    ...BASE, bodyParts: ['고관절', '햄스트링·둔근'],
    clip: 'recumb.mp4',
    description:
      '■ 어떤 운동인가\n등받이가 있는 의자에 기대 앉아 앞으로 다리를 뻗어 페달을 돌리는 자전거입니다. 허리를 받쳐 주고 체중이 실리지 않아 허리 · 무릎 부담이 가장 적은 유산소입니다.\n\n■ 이렇게 하세요\n' +
      '· 의자를 당기거나 밀어, 페달이 가장 멀 때 무릎이 살짝 굽을 만큼 맞춥니다.\n' +
      '· 등을 등받이에 붙이고 어깨에 힘을 뺍니다. 손잡이가 움직이는 기구면 팔도 가볍게 밀고 당깁니다.\n' +
      '· 저항을 낮게 두고 일정한 빠르기로 8~10분 이어서 탑니다.\n' +
      EASY +
      '· 다리가 무거워질 만큼 저항을 올리지 않습니다.' +
      WHY + '허리와 다리에 부담 없이 심박을 올려, 몸이 무거운 날이나 등판 다음 날에도 가볍게 몸을 데우고 회복을 돕습니다.' +
      ig('p/DfLFb08P1v0', 0, 8.7),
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
