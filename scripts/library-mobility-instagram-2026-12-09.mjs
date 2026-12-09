/**
 * 2026-12-09 김민: 파트별 핵심 운동 다시 보기의 둘째 파트 — 모빌리티. 영어 인스타그램 후보 34칸 가운데 고른 열 개를
 * 모빌리티 운동으로 더한다. 후보에 클립이 여럿이면 김민이 고른 하나만 쓴다(2번은 둘째 영상 · 3번은 메디신볼 ·
 * 4번은 맨몸 · 7번은 밴드 · 8번은 피겨 8 · 25번은 짐내스트 브리지).
 *
 *   · 설명은 원본 영상을 장면마다 보고 썼다. 원본에 횟수가 있으면 그것을(피겨 8 한쪽 8번), 없으면 다른 모빌리티 운동과 같게 두었다.
 *   · 폼롤러 · 막대는 장비 목록에 없어 다른 운동처럼 '맨몸'으로 둔다(막대 숄더 디스로케이트와 같음). 앉는 운동은 의자로도 되니 벤치를 넣지 않는다.
 *   · 앱 안 재생은 구간만 무음 720p 로 떠 둔 클립으로 한다 — 영상 저장소 shoot-reference/exercises/<운동 id>.mp4,
 *     참고 영상 줄의 구간 끝 '*'(lib/mechanics/reference-draft.ts). 클립 파일은 git 에 두지 않는다.
 *
 * 백업 뒤에 돌린다. 같은 제목이 있으면 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-mobility-instagram-2026-12-09.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-mobility-instagram-2026-12-09.mjs <클립 폴더> --apply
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
    title: '폼롤러 흉추 신전',
    bodyParts: ['등', '어깨'],
    intensity: '매우 낮음', difficulty: '초급', equipment: ['맨몸'],
    sets: 2, reps: 8, holdSeconds: null, restSeconds: 20, perSide: false,
    clip: 'foamroll.mp4', aspectRatio: PHOTO,
    description:
      '■ 어떤 운동인가\n폼롤러를 등 위쪽에 가로로 대고 누워, 롤러를 받침점 삼아 등 위쪽을 뒤로 젖혔다 돌아오는 운동입니다. 허리가 아니라 날개뼈 높이의 등뼈가 펴지는 범위를 늘립니다.\n\n■ 이렇게 하세요\n· 무릎을 세우고 누워 폼롤러를 날개뼈 아래쪽 높이에 가로로 둡니다.\n· 두 손을 머리 뒤에 깍지 껴 목을 받치고, 팔꿈치는 앞으로 모읍니다.\n· 엉덩이는 바닥에 둔 채 숨을 내쉬며 등 위쪽을 롤러 위로 천천히 젖힙니다.\n· 끝에서 1~2초 머문 뒤 배에 힘을 주고 돌아옵니다.\n· 몇 번 한 뒤 롤러를 한 칸 위로 옮겨 같은 방법으로 합니다. 허리 밑에는 대지 않습니다.' +
      WHY + '팔을 머리 뒤로 젖히는 레이트 코킹과 공을 놓는 순간에 등 위쪽이 펴져 있어야 어깨가 그만큼 덜 젖혀집니다. 등이 굳어 있으면 그 범위를 어깨와 허리가 대신 메웁니다.' +
      ig('p/DTi3jvmAQmJ', 0, 13.4),
  },
  {
    title: '시티드 메디신볼 흉추 회전',
    bodyParts: ['등', '코어'],
    intensity: '매우 낮음', difficulty: '초급', equipment: ['메디신볼'],
    sets: 2, reps: 8, holdSeconds: null, restSeconds: 20, perSide: true,
    clip: 'seated.mp4', aspectRatio: PHOTO,
    description:
      '■ 어떤 운동인가\n벤치나 의자에 앉아 메디신볼을 가슴에 안고, 골반은 고정한 채 몸통만 좌우로 돌리는 운동입니다. 앉으면 하체가 따라 돌지 않아 등 위쪽 회전만 정확히 씁니다.\n\n■ 이렇게 하세요\n· 벤치 끝에 앉아 두 발을 바닥에 붙이고 무릎을 엉덩이 너비로 둡니다.\n· 메디신볼을 두 팔로 가슴에 꼭 안고 등을 곧게 세웁니다.\n· 엉덩이와 무릎은 앞을 본 채 가슴과 볼을 한쪽으로 끝까지 돌립니다.\n· 끝에서 1초 머문 뒤 가운데를 지나 반대쪽으로 돌립니다.\n· 몸이 옆으로 기울거나 무릎이 따라 움직이지 않게 합니다.' +
      WHY + '투구에서 골반이 먼저 돌고 몸통이 늦게 따라 도는 차이(꼬임)가 클수록 힘이 실립니다. 하체를 묶어 두고 등 위쪽만 돌리는 연습으로 몸통이 따로 도는 범위를 늘립니다.' +
      ig('p/DTi3jPIgbZz', 0, 19.15),
  },
  {
    title: '내전근 록백 + 스레드 더 니들',
    bodyParts: ['고관절', '등'],
    intensity: '매우 낮음', difficulty: '초급', equipment: ['맨몸'],
    sets: 2, reps: 6, holdSeconds: null, restSeconds: 20, perSide: true,
    clip: 'thread.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n한 다리를 옆으로 편 네발 자세에서 엉덩이를 뒤로 밀어 사타구니를 늘린 뒤, 한 팔을 반대쪽 겨드랑이 밑으로 넣었다가 하늘로 뻗어 몸통을 돌리는 운동입니다. 고관절 안쪽과 등 위쪽 회전을 한 동작에 씁니다.\n\n■ 이렇게 하세요\n· 네발 자세에서 한 다리를 옆으로 곧게 뻗어 발바닥 안쪽을 바닥에 댑니다.\n· 허리를 곧게 둔 채 엉덩이를 발뒤꿈치 쪽으로 밀어 허벅지 안쪽이 당기는 곳까지 갑니다.\n· 앞으로 돌아오며 한 팔을 반대쪽 겨드랑이 밑으로 깊이 넣어 어깨를 바닥 쪽으로 낮춥니다.\n· 그 팔을 하늘로 뻗으며 가슴을 열고, 시선은 손을 따라갑니다.\n· 정해진 횟수를 한 뒤 다리와 팔을 바꿉니다.' +
      WHY + '앞발을 크게 내딛으면 사타구니가 길게 늘어난 채로 몸통이 돌아 들어갑니다. 그 두 범위를 같이 열어 두면 디딤 자세에서 골반과 몸통이 막히지 않고 돕니다.' +
      ig('p/DgqH5N_vJTv', 6.1, 12),
  },
  {
    title: '수파인 메디신볼 분리 회전',
    bodyParts: ['코어', '고관절', '등'],
    intensity: '낮음', difficulty: '초급', equipment: ['메디신볼'],
    sets: 2, reps: 6, holdSeconds: null, restSeconds: 20, perSide: true,
    clip: 'dissoc.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n누워서 무릎을 굽혀 들고, 하체는 한쪽으로 눕히며 메디신볼을 안은 상체는 반대쪽으로 돌리는 운동입니다. 골반과 몸통을 서로 반대로 움직이는 감각(분리)을 익힙니다.\n\n■ 이렇게 하세요\n· 등을 대고 누워 엉덩이와 무릎을 90도로 굽혀 다리를 듭니다.\n· 메디신볼을 두 팔로 가슴에 꼭 안습니다.\n· 무릎을 한쪽 바닥 쪽으로 천천히 내리면서, 볼을 안은 가슴은 반대쪽으로 돌립니다.\n· 배에 힘을 준 채 가운데로 돌아와 반대 방향으로 바꿉니다.\n· 허리가 바닥에서 뜨거나 무릎이 바닥에 털썩 떨어지지 않게 합니다.' +
      WHY + '투구는 앞발이 닿을 때 골반이 먼저 열리고 어깨는 닫혀 있다가 나중에 돕니다. 누운 채로 골반과 몸통을 반대로 돌려 보면 둘을 따로 움직이는 조절이 생깁니다.' +
      ig('p/DZ_NvFLhlXu', 12.5, 18.4),
  },
  {
    title: '밴드 어깨 후방 관절낭 모빌리제이션',
    bodyParts: ['어깨'],
    intensity: '매우 낮음', difficulty: '초급', equipment: ['밴드'],
    sets: 2, reps: 10, holdSeconds: null, restSeconds: 20, perSide: true,
    clip: 'capsule.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n밴드를 위팔 맨 위에 걸어 바깥 · 뒤로 당기게 한 채, 그 팔을 가슴 앞으로 감아 크로스바디 자세를 만드는 운동입니다. 밴드가 위팔뼈 머리를 뒤로 붙잡아 어깨 뒤쪽 관절주머니가 풀립니다.\n\n■ 이렇게 하세요\n· 밴드를 어깨 높이쯤 기둥에 묶고, 늘릴 팔 쪽에 기둥이 오게 옆으로 섭니다.\n· 그 팔의 위팔 맨 위(어깨 바로 아래)에 밴드를 겁니다.\n· 기둥에서 멀어져 밴드가 위팔을 바깥 · 뒤로 당기게 하고, 두 발을 넓게 벌려 버팁니다.\n· 밴드를 건 팔을 가슴 앞으로 가로질러 감고, 반대 손으로 팔꿈치를 몸 쪽으로 천천히 당겼다 풉니다.\n· 어깨 뒤가 당기는 정도에서 멈추고, 저리거나 아프면 하지 않습니다.' +
      WHY + '공을 놓은 뒤 팔이 감속하며 앞으로 끌려 나가는 동안 어깨 뒤쪽 조직이 큰 부하를 받아 시간이 지나면 굳습니다. 뒤가 굳으면 던지는 팔의 내회전 범위가 줄어드는데, 밴드로 관절을 뒤로 밀어 그 부분을 직접 풉니다.' +
      ig('p/C9LewYuurIy', 0.3, 11.6),
  },
  {
    title: '밴드 치킨윙 내회전 스트레치',
    bodyParts: ['어깨'],
    intensity: '매우 낮음', difficulty: '초급', equipment: ['밴드'],
    sets: 2, reps: 10, holdSeconds: null, restSeconds: 20, perSide: true,
    clip: 'chicken.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n손등을 허리에 대 팔꿈치가 옆으로 튀어나온 치킨윙 자세에서, 밴드로 팔꿈치를 붙잡아 둔 채 몸통을 반대로 돌려 어깨를 안쪽으로 돌리는 스트레칭입니다. 어깨 뒤쪽과 내회전 범위를 늘립니다.\n\n■ 이렇게 하세요\n· 밴드를 허리 높이 기둥에 묶고, 늘릴 팔 쪽에 기둥이 오게 옆으로 섭니다.\n· 그 팔의 팔꿈치 바로 위에 밴드를 걸고, 팔꿈치를 굽혀 손등을 허리 옆에 댑니다.\n· 기둥에서 조금 멀어져 밴드가 팔꿈치를 기둥 쪽으로 당기게 합니다.\n· 손등은 허리에 둔 채 몸통을 기둥 반대쪽으로 돌리며 살짝 숙여, 어깨 뒤쪽이 늘어나는 곳까지 갔다가 돌아옵니다.\n· 어깨 앞이 찌르듯 아프면 밴드 장력을 줄이거나 멈춥니다.' +
      WHY + '던지는 팔은 바깥으로 도는 범위가 커지는 대신 안으로 도는 범위가 줄기 쉽습니다. 내회전이 많이 줄면 어깨 부상 위험이 커진다고 보고되어, 던지는 쪽의 내회전 범위를 따로 챙깁니다.' +
      ig('p/C2A5Hecxmd2', 0, 6.6),
  },
  {
    title: '막대 피겨 8',
    bodyParts: ['어깨', '등'],
    intensity: '매우 낮음', difficulty: '초급', equipment: ['맨몸'],
    sets: 2, reps: 8, holdSeconds: null, restSeconds: 20, perSide: true,
    clip: 'fig8.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n긴 막대 양끝을 잡고 한 팔은 위로, 다른 팔은 아래로 보내며 숫자 8을 그리듯 어깨를 크게 돌리는 운동입니다. 두 어깨가 서로 다른 방향으로 도는 범위를 한 번에 씁니다.\n\n■ 이렇게 하세요\n· 막대를 몸 앞에서 어깨너비보다 넓게, 손바닥이 아래를 향하게 잡습니다.\n· 한쪽 손을 머리 위로 들어 올리며 반대 손은 엉덩이 쪽으로 내려 막대를 세웁니다.\n· 위의 손은 머리 뒤로, 아래 손은 등 뒤로 넘기며 막대가 몸 옆을 지나가게 돌립니다.\n· 다시 앞으로 돌아와 막대를 가로로 둔 뒤 반대쪽으로 같은 동작을 합니다.\n· 팔꿈치는 거의 편 채로 두고, 걸리는 곳에서는 억지로 넘기지 않습니다.' +
      WHY + '던질 때 던지는 팔은 위 · 뒤로, 글러브 팔은 아래 · 앞으로 움직입니다. 두 어깨를 서로 반대 방향으로 크게 돌려 그 범위를 미리 깨웁니다.' +
      ig('p/DNHKIPwBK5M', 15.5, 29.8),
  },
  {
    title: '짐내스트 브리지',
    bodyParts: ['등', '어깨', '고관절'],
    intensity: '낮음', difficulty: '상급', equipment: ['맨몸'],
    sets: 2, reps: null, holdSeconds: 20, restSeconds: 30, perSide: false,
    clip: 'bridge.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n누운 자세에서 두 손과 두 발로 바닥을 밀어 몸을 활처럼 들어 올려 버티는 운동입니다. 등뼈 전체를 펴고 어깨 앞과 고관절 앞을 한꺼번에 엽니다.\n\n■ 이렇게 하세요\n· 등을 대고 누워 무릎을 굽혀 발을 엉덩이 가까이 둡니다.\n· 손을 귀 옆 바닥에 짚고, 손가락이 발 쪽을 향하게 합니다.\n· 발과 손으로 바닥을 밀어 엉덩이를 먼저 올리고, 이어서 머리를 바닥에서 떼며 팔을 폅니다.\n· 팔꿈치와 무릎을 최대한 펴고 가슴을 손 쪽으로 밀어 버팁니다.\n· 내려올 때는 턱을 당기고 머리부터 천천히 내립니다. 처음에는 짧게 버티고, 허리가 아프면 하지 않습니다.' +
      WHY + '레이트 코킹에서 몸은 등을 펴고 가슴을 내민 채 팔을 뒤로 젖힙니다. 등뼈와 어깨 앞이 충분히 펴지면 그 자세를 어깨 관절 하나에만 맡기지 않습니다. 부하가 큰 동작이라 범위가 어느 정도 나온 뒤에 합니다.' +
      ig('p/DO7C0-GDKgf', 33.4, 36),
  },
  {
    title: '싱글렉 프로그 포즈',
    bodyParts: ['고관절'],
    intensity: '매우 낮음', difficulty: '초급', equipment: ['맨몸'],
    sets: 2, reps: 8, holdSeconds: null, restSeconds: 20, perSide: true,
    clip: 'frog.mp4', aspectRatio: TALL,
    description:
      '■ 어떤 운동인가\n엎드려 손을 짚고 한 다리는 개구리처럼 무릎을 옆으로 벌려 굽히고, 다른 다리는 옆으로 길게 편 채 엉덩이를 뒤로 미는 운동입니다. 양쪽 허벅지 안쪽을 서로 다른 각도로 늘립니다.\n\n■ 이렇게 하세요\n· 네발 자세에서 한쪽 무릎을 옆으로 벌려 바닥에 대고, 무릎을 90도 굽혀 정강이를 뒤로 둡니다.\n· 다른 다리는 옆으로 곧게 뻗어 발바닥 안쪽을 바닥에 댑니다.\n· 손은 어깨 아래에 짚고 허리를 곧게 둡니다.\n· 엉덩이를 뒤로 · 아래로 밀어 두 다리 안쪽이 당기는 곳까지 갔다가 돌아옵니다.\n· 정해진 횟수를 한 뒤 다리를 바꿉니다.' +
      WHY + '디딜 때 앞다리와 축다리 사이가 크게 벌어지며 두 고관절 안쪽이 늘어납니다. 굽힌 다리와 편 다리를 같이 늘려 넓은 보폭에서도 골반이 막히지 않게 합니다.' +
      ig('p/DExTzX5OFIR', 25.9, 30),
  },
  {
    title: '시티드 폼롤러 고관절 내회전',
    bodyParts: ['고관절'],
    intensity: '매우 낮음', difficulty: '초급', equipment: ['맨몸'],
    sets: 2, reps: 10, holdSeconds: null, restSeconds: 20, perSide: false,
    clip: 'seatedir.mp4', aspectRatio: PHOTO,
    description:
      '■ 어떤 운동인가\n벤치나 의자에 다리를 넓게 벌려 앉아 무릎 사이에 폼롤러를 세우고, 두 무릎을 안쪽으로 모았다 벌려 고관절을 안으로 돌리는 운동입니다. 폼롤러가 무릎이 닿을 자리를 잡아 줍니다.\n\n■ 이렇게 하세요\n· 벤치 끝에 앉아 두 발을 어깨너비보다 넓게 벌리고 발바닥을 바닥에 붙입니다.\n· 무릎 사이 가운데에 폼롤러를 세워 둡니다.\n· 발은 그대로 둔 채 두 무릎을 안쪽으로 모아 폼롤러에 닿게 합니다. 정강이가 바깥으로 기울며 고관절이 안으로 돕니다.\n· 1초 머문 뒤 무릎을 다시 벌립니다.\n· 엉덩이가 들리거나 상체가 숙여지지 않게 곧게 앉습니다. 폼롤러가 없으면 물병 같은 것으로 대신합니다.' +
      WHY + '앞발이 닿은 뒤 골반이 그 다리 위로 돌아 들어가려면 앞다리 고관절이 안으로 돌아야 합니다. 이 범위가 모자라면 골반이 일찍 멈추거나 무릎 · 허리가 그 몫을 대신합니다.' +
      ig('p/DdAX-sUDlAC', 0, 6.95),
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
      data: { ...n, category: '모빌리티', source: 'REFERENCE', referenceVideoId: null, videoPath: null, detailsFilledAt: new Date() },
      select: { id: true },
    });
    const { error } = await bucket.upload(`shoot-reference/exercises/${row.id}.mp4`, readFileSync(join(dir, clip)), { contentType: 'video/mp4', upsert: true });
    if (error) throw new Error(`${n.title} 클립 올리기 실패: ${error.message}`);
  }
  if (!apply) console.log('--apply 로 저장한다.');
} finally {
  await prisma.$disconnect();
}
