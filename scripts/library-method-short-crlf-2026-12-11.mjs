/**
 * 2026-12-11 김민: 윈도 줄바꿈(\r\n)으로 저장된 운동 설명 40개를 \n 으로 맞추고, 그중 수행 방법이 긴 14개를 짧게 다시 쓴다.
 *
 * 앞의 두 정리(library-method-generic-lines · library-method-short)는 '■ 이렇게 하세요\n' 을 찾았는데, 이 40개는
 * 줄 끝이 \r\n 이라 걸리지 않고 빠졌다. 앱은 \r\n 을 \n 으로 읽으므로(native/src/lib/instruction-blocks.ts) 화면은 같다.
 * 기준은 library-method-short-2026-12-11.mjs 와 같다. 이 스크립트 뒤에 library-method-generic-lines 를 다시 돌려
 * 짧은 것들의 공통 문장도 걷는다. 백업 뒤에 돌린다.
 *
 *   node --env-file=.env scripts/library-method-short-crlf-2026-12-11.mjs          # 확인만
 *   node --env-file=.env scripts/library-method-short-crlf-2026-12-11.mjs --apply
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const NEW = {
  '13ef4542': [
    '1. 발을 벌리고 무릎을 살짝 굽힌 채 엉덩이를 뒤로 보내 상체를 숙이고, 메디신볼을 무릎 앞에 듭니다.',
    '2. 몸통에 힘을 주고 공을 발 앞 바닥으로 빠르게 밀어 내리칩니다.',
    '3. 허리를 둥글게 말거나 꺾지 않습니다.',
    '4. 튕겨 올라온 공을 두 손으로 받아 곧바로 다시 내리칩니다.',
    '5. 자세나 속도가 무너지면 그 세트는 멈춥니다.',
  ],
  '0349605f': [
    '1. 발을 골반너비로 벌리고 서서 팔을 머리 위로 뻗습니다.',
    '2. 팔을 빠르게 뒤로 내리며 한 발을 들고, 남은 다리의 무릎과 엉덩이를 굽혀 몸을 빠르게 낮춥니다.',
    '3. 남은 발 전체로 바닥을 누르며 주저앉지 않게 한 발로 멈춥니다.',
    '4. 무릎이 발끝을 향하고 몸이 기울지 않게 잠시 버틴 뒤, 두 발로 일어섭니다.',
    '5. 좌우를 번갈아 하며, 한 발로 멈추기 어려워지면 그 세트는 멈춥니다.',
  ],
  '63605f6f': [
    '1. 흔들리지 않는 낮은 박스 끝에 두 발로 섭니다.',
    '2. 뛰지 말고 한 발을 내밀어 몸을 내려보냅니다.',
    '3. 두 발로 바닥을 딛으며 무릎과 엉덩이를 굽혀 내려오는 몸을 받아 멈춥니다.',
    '4. 무릎이 발끝을 향하게 하고, 주저앉거나 한쪽으로 쏠리지 않게 합니다.',
    '5. 잠시 멈춘 뒤 다시 박스에 올라가며, 착지가 흔들리면 그 세트는 멈춥니다.',
  ],
  'c7fca9a6': [
    '1. 흔들리지 않는 낮은 박스 끝에 두 발로 섭니다.',
    '2. 뛰지 말고 한 발을 내밀어 몸을 내려보냅니다.',
    '3. 내민 발로 바닥을 딛으며 무릎과 엉덩이를 굽혀 한 발로 멈춥니다.',
    '4. 착지한 무릎이 발끝을 향하게 하고, 주저앉거나 한쪽으로 쏠리지 않게 합니다.',
    '5. 좌우를 번갈아 하며, 한 발로 멈추기 어려워지면 그 세트는 멈춥니다.',
  ],
  '0f9f8df6': [
    '1. 랙 안에 튼튼한 박스를 놓고, 안전바를 같은 높이로 고정해 빈 바벨로 위치를 확인합니다.',
    '2. 바벨을 어깨 뒤에 올려 걸이에서 들고, 박스 앞에 서서 발을 편하게 벌립니다.',
    '3. 무릎이 발끝을 향하게 굽히며 천천히 박스에 앉되, 털썩 주저앉지 않습니다.',
    '4. 잠시 멈춘 뒤 반동 없이 두 발로 바닥을 강하게 눌러 빠르게 일어납니다.',
    '5. 일어나는 속도가 눈에 띄게 느려지면 그 세트는 멈추고 바벨을 걸이에 겁니다.',
  ],
  'b5251f24': [
    '1. 스텝박스를 뒤에 두고 한쪽 발 앞쪽을 박스 위에 올립니다.',
    '2. 상체가 과하게 숙여지지 않게 앞다리를 굽혀 몸을 낮춥니다.',
    '3. 앞발로 바닥을 빠르게 밀어 일어나고, 앞무릎이 안쪽으로 꺾이지 않게 합니다.',
    '4. 다시 몸을 낮춰 반복하고, 한쪽을 마치면 발을 바꿉니다.',
    '5. 빠르게 일어나기 어렵거나 균형이 흔들리면 그 세트는 멈춥니다.',
  ],
  '258c0eee': [
    '1. 두 발을 나란히 두고 무릎을 살짝 굽혀 섭니다.',
    '2. 발 앞쪽으로 바닥을 눌러 낮게 뜁니다.',
    '3. 발 앞쪽으로 착지하자마자 종아리 탄력으로 곧바로 다시 뜁니다.',
    '4. 무릎과 발끝이 같은 방향을 향하게 작은 점프를 일정한 리듬으로 이어가며, 착지 한 번을 1회로 셉니다.',
    '5. 착지가 흔들리거나 리듬을 잇기 어려워지면 그 세트는 멈춥니다.',
  ],
  '6cbff91c': [
    '1. 발을 편하게 벌리고 케틀벨 손잡이를 두 손으로 잡습니다.',
    '2. 등을 곧게 편 채 엉덩이를 뒤로 보내며 케틀벨을 다리 사이로 보냅니다.',
    '3. 두 발로 바닥을 누르며 엉덩이를 빠르게 펴서, 그 힘으로 케틀벨이 앞으로 올라가게 합니다.',
    '4. 내려오는 케틀벨을 엉덩이를 뒤로 보내며 다리 사이로 받아 이어갑니다.',
    '5. 마지막에는 흔드는 폭을 줄여 내려놓으며, 케틀벨을 제어하기 어려우면 그 세트는 멈춥니다.',
  ],
  '636f4f96': [
    '1. 낮은 원판 두 개를 어깨너비로 놓고 그 위에 손을 짚어 몸을 곧게 폅니다.',
    '2. 두 손을 원판 안쪽 바닥으로 옮겨 짚으며 팔꿈치를 부드럽게 굽혀 몸을 받습니다.',
    '3. 받자마자 바닥을 빠르게 밀어 두 손을 띄우고, 다시 원판 위에 짚습니다.',
    '4. 빠르기보다 손을 안정적으로 짚는 것을 먼저 챙깁니다.',
    '5. 허리가 처지거나 손을 제대로 짚지 못하면 그 세트는 멈춥니다.',
  ],
  'ec8f099c': [
    '오른손 투수 기준입니다. 왼손 투수는 발과 방향을 반대로 합니다.',
    '1. 왼쪽에 던질 목표를 두고 메디신볼을 양손으로 몸 앞에 잡습니다.',
    '2. 오른발로 서서 왼쪽으로 뛰어 왼발로 착지하고, 다시 오른쪽으로 뛰어 오른발로 착지합니다. 여기까지가 1회 왕복입니다.',
    '3. 무릎을 가볍게 굽히고 엉덩이를 뒤로 빼 받으며 2회 왕복합니다.',
    '4. 마지막 오른발 착지에서 오른쪽 엉덩이로 체중을 받고, 멈추지 말고 왼발을 목표 쪽으로 내디디며 골반과 몸통을 돌려 공을 던집니다.',
    '5. 공을 놓은 뒤 몸과 뒷발이 따라오게 하고 균형을 잡은 다음 다시 시작합니다.',
  ],
  '986c5b6a': [
    '1. 양손에 덤벨을 들고, 한 발은 스텝박스 위, 다른 발은 뒤쪽 바닥에 둡니다.',
    '2. 앞무릎을 굽히고 머리부터 몸통까지 곧게 이은 채 몸을 앞으로 기울입니다.',
    '3. 앞으로 달려 나갈 것처럼 두 발로 박스와 바닥을 누르며 발을 움직이지 않고 버팁니다.',
    '4. 순간 세게보다 같은 힘으로 꾸준히 누르고, 앞무릎이 안쪽으로 꺾이지 않게 하며 숨은 편하게 쉽니다.',
    '5. 시간이 끝나면 천천히 풀고 다리를 바꿉니다.',
  ],
  'dc822a45': [
    '1. 철봉이나 랙 위쪽에 밴드를 단단히 묶고, 밴드 아래에서 두 손으로 잡습니다.',
    '2. 한 발은 앞, 다른 발은 뒤에 두되 좌우로도 조금 벌립니다.',
    '3. 몸을 낮췄다가 두 발로 바닥을 빠르게 밀어 뛰고, 공중에서 앞뒤 발을 바꿉니다.',
    '4. 앞무릎이 안쪽으로 꺾이지 않게 착지하고, 밴드가 당기는 힘을 이용해 곧바로 다음 점프로 이어갑니다.',
    '5. 왼발과 오른발이 앞에 온 횟수를 각각 세며, 착지가 흔들리면 그 세트는 멈춥니다.',
  ],
  '6e4874d3': [
    '1. 스플릿 자세로 내려갔을 때 뒷무릎이 바닥에 닿기 전에 바벨이 닿는 높이로 안전바를 고정하고, 빈 바벨로 확인합니다.',
    '2. 바벨을 어깨 뒤에 올리고 랙 안에서 발을 앞뒤로 벌립니다.',
    '3. 천천히 내려가 바벨을 안전바에 내려놓고 매번 잠시 멈춥니다.',
    '4. 앞발로 바닥을 강하게 눌러 몸과 바벨을 빠르게 일으키고, 앞무릎이 안쪽으로 꺾이지 않게 합니다.',
    '5. 한쪽을 마치면 발을 바꾸고, 일어나는 속도가 눈에 띄게 느려지면 그 세트는 멈춥니다.',
  ],
  'cde9adcf': [
    '1. 벽이나 파트너를 마주 보고 두 무릎을 꿇어 상체를 세웁니다.',
    '2. 메디신볼을 두 손으로 가슴 앞에 듭니다.',
    '3. 몸통에 힘을 주고 균형을 유지하며 공을 가슴 앞에서 빠르게 밀어 던집니다.',
    '4. 돌아오는 공을 받거나 주워 다시 준비합니다.',
    '5. 자세나 던지는 속도가 무너지면 그 세트는 멈춥니다.',
  ],
};

/** 수행 방법 안의 원리 설명 — '어떤 운동인가'로 옮긴다 */
const MOVE = /탄성 에너지|손을 다시 짚으면 내려오는|원판에서 바닥으로 손을 옮겨 짚으면|중력과 몸의 움직임으로|이 힘을 다리로 받아내며|발을 바닥에 둔 상태에서 시작해|그 에너지의 일부가|스냅다운에서는 다시 뛰지 않고/;
const SECTION = /(■ 이렇게 하세요\n)([\s\S]*?)(?=\n\n■ |\n■ |\n\nInstagram 참고 영상 |\nInstagram 참고 영상 |$)/;
const WHAT = /(■ 어떤 운동인가\n)([\s\S]*?)(?=\n\n■ |\n■ |$)/;

function rewrite(description, lines) {
  const m = description.match(SECTION);
  if (!m) throw new Error('이렇게 하세요 칸이 없음');
  const old = m[2];
  const tail = old.match(/\s*$/)[0];
  const moved = old.split('\n').map((l) => l.trim()).filter((l) => MOVE.test(l));
  let next = description.replace(SECTION, `$1${lines.join('\n')}${tail}`);
  if (moved.length) {
    const w = next.match(WHAT);
    if (!w) throw new Error('어떤 운동인가 칸이 없음');
    const indent = w[2].match(/^[ \t]*/)[0];
    const fresh = moved.filter((l) => !w[2].includes(l));
    if (fresh.length) {
      const body = w[2].replace(/\s*$/, '');
      next = next.replace(WHAT, `$1${body}\n\n${fresh.map((l) => indent + l).join('\n')}${w[2].slice(body.length)}`);
    }
  }
  return next;
}

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  const rows = await prisma.exerciseVideo.findMany({ select: { id: true, title: true, description: true } });
  const changes = [];
  for (const r of rows) {
    if (!r.description.includes('\r')) continue;
    let next = r.description.replace(/\r\n?/g, '\n');
    const key = Object.keys(NEW).find((k) => r.id.startsWith(k));
    if (key) next = rewrite(next, NEW[key]);
    changes.push({ ...r, next, rewritten: Boolean(key) });
  }
  const missing = Object.keys(NEW).filter((k) => !changes.some((c) => c.id.startsWith(k) && c.rewritten));
  if (missing.length) throw new Error(`못 찾음: ${missing.join(', ')}`);
  for (const c of changes.filter((c) => c.rewritten)) console.log(`\n=== ${c.id.slice(0, 8)} ${c.title}\n${c.next}`);
  console.log(`\n줄바꿈 맞춤 ${changes.length}개 · 그중 다시 씀 ${changes.filter((c) => c.rewritten).length}개`);
  if (apply) {
    for (const c of changes) await prisma.exerciseVideo.update({ where: { id: c.id }, data: { description: c.next } });
    console.log('적용함');
  }
} finally {
  await prisma.$disconnect();
}
