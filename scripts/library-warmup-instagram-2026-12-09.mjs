/**
 * 2026-12-09 김민: 파트별 핵심 운동 다시 보기의 첫 파트 — 워밍업. 영어 인스타그램 후보 21칸 가운데
 * 1번(폼롤러 짚는 힙 에어플레인 하나만) · 3번(스로워스 스트레치) · 7번(스파이더맨 런지 + 손 뻗기)만 워밍업 운동으로 더한다.
 *
 *   · 스파이더맨 런지 + 손 뻗기는 워밍업 루틴(공통) 계획에 이름만 있던 운동이라 lib/shoot/warmups.ts 가 미리 정해 둔 id 로 만든다.
 *     나중에 촬영 모드에서 영상을 올리면 이 줄에 붙는다(app/actions/shoot.ts attachShootClip).
 *   · 설명은 원본 영상을 장면마다 보고 썼다. 원본에 없는 횟수는 다른 워밍업 운동과 같게 두었다.
 *   · 셋 다 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립으로 한다 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4,
 *     참고 영상 줄의 구간 끝 '*'(lib/mechanics/reference-draft.ts). 클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-warmup-instagram-2026-12-09.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-warmup-instagram-2026-12-09.mjs <클립 폴더> --apply
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const ig = (path, start, end) => `\n\nInstagram 참고 영상 https://www.instagram.com/${path}/ | ${start}-${end}*`;
const WHY = '\n\n■ 투수에게 왜 필요한가\n';

const NEW = [
  {
    title: '폼롤러 힙 에어플레인',
    bodyParts: ['고관절', '햄스트링·둔근', '코어'],
    intensity: '낮음', difficulty: '초급', equipment: ['맨몸'],
    sets: 2, reps: 5, holdSeconds: null, restSeconds: 20, perSide: true,
    clip: 'airplane.mp4', aspectRatio: 720 / 960,
    description:
      '■ 어떤 운동인가\n한 발로 서서 몸통을 앞으로 숙인 채, 디딘 다리 위에서 골반을 바깥으로 열었다가 안으로 닫는 운동입니다. 허리 높이에 올린 폼롤러를 한 손으로 가볍게 짚어 균형을 잡으므로, 고관절이 도는 범위에만 집중할 수 있습니다.\n\n■ 이렇게 하세요\n· 허리 높이의 받침(선반 · 박스) 위에 폼롤러를 올리고, 디딜 다리 쪽 손으로 가볍게 짚습니다.\n· 디딘 다리 무릎을 살짝 굽히고, 등을 편 채 엉덩이를 뒤로 빼며 몸통을 숙입니다. 든 다리는 뒤로 뻗어 둡니다.\n· 디딘 발은 그대로 두고 골반과 가슴을 바깥으로 돌려 엽니다. 든 다리 쪽 엉덩이가 천장을 향합니다.\n· 다시 골반을 안으로 돌려 닫으며 반대 손을 디딘 발 쪽으로 내립니다.\n· 무릎이 안으로 무너지지 않게 하고, 폼롤러에는 손을 얹기만 합니다.' +
      WHY + '던질 때 축발 고관절은 골반이 돌기 시작할 때까지 버티고, 앞발 고관절은 디딘 뒤 골반이 그 위로 돌아 들어갑니다. 한 발로 선 채 골반을 열고 닫으며 양쪽 고관절이 체중을 받은 채 도는 범위와 조절을 깨웁니다.' +
      ig('p/DZ-52jdEkiR', 0, 5.87),
  },
  {
    title: '스로워스 스트레치',
    bodyParts: ['등', '고관절', '어깨'],
    intensity: '매우 낮음', difficulty: '초급', equipment: ['맨몸'],
    sets: 2, reps: 5, holdSeconds: null, restSeconds: 20, perSide: true,
    clip: 'throwers.mp4', aspectRatio: 720 / 1280,
    description:
      '■ 어떤 운동인가\n앞뒤로 크게 벌린 런지 자세에서 앞다리를 편 채, 반대 손으로 뒷다리 뒤꿈치를 짚고 다른 팔을 하늘로 뻗는 스트레칭입니다. 몸통 회전 · 옆굽힘 · 젖히기를 공을 놓는 자세와 비슷한 모양으로 한 번에 늘립니다.\n\n■ 이렇게 하세요\n· 앞뒤로 크게 벌려 서서 앞다리 무릎을 펴고, 뒷다리는 무릎을 굽혀 낮춥니다.\n· 앞다리와 반대쪽 손을 아래로 내려 뒷다리 뒤꿈치 쪽을 짚습니다.\n· 다른 팔을 하늘로 뻗으며 가슴을 열고 몸통을 돌립니다. 시선은 올린 손을 따라갑니다.\n· 끝에서 1~2초 머문 뒤 돌아오고, 반대쪽도 같은 횟수로 합니다.\n· 앞다리 무릎은 끝까지 편 채로 두고, 뒤꿈치에 손이 닿지 않으면 닿는 곳까지만 내립니다.' +
      WHY + '공을 놓는 순간 몸통은 크게 돌고 옆으로 굽으며 젖혀집니다. 그 세 방향을 던지는 자세 그대로 한 번에 늘려, 던지기 전에 등뼈가 써야 할 범위를 미리 열어 둡니다.' +
      ig('p/DfTLDAjRYsm', 5.95, 17.4),
  },
  {
    /* lib/shoot/warmups.ts warmup-common-06 의 운동 id — 촬영한 영상이 이 줄에 붙는다 */
    id: '72f36830-07ff-4cbf-b3e6-39f1fb1758ba',
    title: '스파이더맨 런지 + 손 뻗기',
    bodyParts: ['고관절', '등', '햄스트링·둔근'],
    intensity: '낮음', difficulty: '초급', equipment: ['맨몸'],
    sets: 2, reps: 5, holdSeconds: null, restSeconds: 20, perSide: true,
    clip: 'spiderman.mp4', aspectRatio: 720 / 960,
    description:
      '■ 어떤 운동인가\n크게 한 걸음 런지해 같은 쪽 손을 앞발 안쪽 바닥에 짚고 팔꿈치를 낮춘 뒤, 그 손을 하늘로 뻗어 몸통을 돌리는 동적 워밍업입니다. 고관절 앞뒤와 사타구니, 등 위쪽 회전을 한 동작에 깨웁니다.\n\n■ 이렇게 하세요\n· 서 있다가 한 발을 크게 앞으로 내딛어 낮은 런지 자세를 만듭니다. 뒷다리는 길게 뻗습니다.\n· 앞발과 같은 쪽 손을 앞발 안쪽 바닥에 짚고, 팔꿈치를 발 쪽으로 낮춰 엉덩이 앞과 사타구니를 늘립니다.\n· 그 손을 하늘로 뻗으며 가슴을 앞발 쪽으로 돌립니다. 시선은 손을 따라갑니다.\n· 손을 내려 바닥을 짚고 일어서며 반대 발로 다음 런지를 이어 갑니다.\n· 뒷다리 무릎은 바닥에 닿지 않게 합니다.' +
      WHY + '투구는 앞발을 크게 내딛은 자세에서 몸통이 돌아 들어갑니다. 넓은 런지에서 고관절을 열고 등 위쪽을 돌리는 연습으로 디딤 자세에 필요한 범위를 데웁니다.' +
      ig('p/DZ8Hw-LkUUm', 0, 17.41),
  },
];

const dir = process.argv[2];
const apply = process.argv.includes('--apply');
if (!dir || dir.startsWith('--')) throw new Error('클립 폴더를 주세요');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const bucket = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY).storage.from('pitch-videos');
try {
  for (const { clip, ...n } of NEW) {
    const same = await prisma.exerciseVideo.findFirst({ where: n.id ? { OR: [{ id: n.id }, { title: n.title }] } : { title: n.title }, select: { id: true } });
    if (same) { console.log(`${n.title} · 이미 있음`); continue; }
    if (!existsSync(join(dir, clip))) throw new Error(`${n.title} 클립 없음: ${clip}`);
    console.log(`${n.title} · 새로 · 클립`);
    if (!apply) continue;
    const row = await prisma.exerciseVideo.create({
      data: { ...n, category: '워밍업', source: 'REFERENCE', referenceVideoId: null, videoPath: null, detailsFilledAt: new Date() },
      select: { id: true },
    });
    const { error } = await bucket.upload(`shoot-reference/exercises/${row.id}.mp4`, readFileSync(join(dir, clip)), { contentType: 'video/mp4', upsert: true });
    if (error) throw new Error(`${n.title} 클립 올리기 실패: ${error.message}`);
  }
  if (!apply) console.log('--apply 로 저장한다.');
} finally {
  await prisma.$disconnect();
}
