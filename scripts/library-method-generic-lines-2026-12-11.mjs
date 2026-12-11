/**
 * 2026-12-11 김민: 운동 '수행 방법'에서 동작이 아닌 공통 문장을 걷어 낸다.
 *
 * 횟수 · 쉬는 시간은 화면에 숫자로 보이고, '아프면 멈춘다'는 수행 방법 밑 공통 한 줄(native/src/shell/instruction-text.tsx)로
 * 옮겼다. 그래서 운동마다 되풀이하던 '정해진 횟수를 수행하되' · '세트 사이에 충분히 쉽니다' · '통증이 생기면 운동을 중단합니다'를
 * 빼고, '정해진 횟수 뒤 손을 바꿉니다'는 '한쪽을 마치면 손을 바꿉니다'처럼 자연스럽게 바꾼다.
 * 운동마다 다른 신호(던지는 어깨가 아프면 하지 않습니다 · 허리가 말리면 무게를 줄입니다 · 속도가 떨어지면 그 세트는 멈춥니다)는 남긴다.
 * '■ 이렇게 하세요' 칸만 고친다. 백업 뒤에 돌린다.
 *
 *   node --env-file=.env scripts/library-method-generic-lines-2026-12-11.mjs          # 확인만(바뀌는 운동을 모두 보임)
 *   node --env-file=.env scripts/library-method-generic-lines-2026-12-11.mjs --apply
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

/** 통째로 빼는 문장(앞의 '운동 중'·'운동하던 중'은 떼고 견준다) */
const DROP = [
  /^(?:[가-힣]+·[가-힣]+·[가-힣]+ 등에 )?통증이 생기면 (?:운동을 )?(?:즉시 )?(?:중단합|멈춥)니다\.$/,
  /^(?:어깨나 팔꿈치|어깨)에 통증이 있으면 멈춥니다\.$/,
  /^세트 사이에/,
  /^표시된 휴식 시간이 지나도/,
  /^필요하면 무게를 낮춥니다\.$/,
];

/** 문장 안 고쳐 쓰기 — 차례대로 */
const REWRITE = [
  [/^(?:운동 중 |운동하던 중 |정상적으로 수행하던 중 )/, ''],
  [/해당 세트를 멈추고 쉽니다\./, '그 세트를 멈춥니다.'],
  [/^정해진 횟수를 (?:수행하되|반복하되),? (?:운동 중 )?/, ''],
  [/(그 세트(?:는|를)) 멈추고,? 통증이 생기면 (?:운동을 )?중단합니다\./, '$1 멈춥니다.'],
  [/그 세트를 멈추고 쉽니다\./, '그 세트를 멈춥니다.'],
  [/빠른 움직임을 유지하기 어려우면 세트를 마칩니다\./, '빠르게 밀기 어려워지면 그 세트는 멈춥니다.'],
  [/^통증이 생기거나 밴드가 미끄러지고 기둥이 흔들리면 운동을 중단합니다\./, '밴드가 미끄러지거나 기둥이 흔들리면 멈춥니다.'],
  [/^통증이 생기거나 (.+?) 운동을 중단합니다\./, '$1 멈춥니다.'],
  [/^표시된 횟수는 한쪽 기준이며,? 양쪽을 (?:모두 )?마치면 한 세트입니다\./, '한쪽을 마치면 반대쪽도 같게 합니다.'],
  [/^표시된 횟수만큼 반복하면서 /, ''],
  [/같은 방법으로 정해진 횟수만큼 실시합니다\./, '같은 방법으로 합니다.'],
  [/^바벨을 다시 제어하며 내리고 정해진 횟수만큼 반복합니다\./, '바벨을 다시 제어하며 내립니다.'],
  [/^시작 자세를 다시 잡고 정해진 횟수를 반복합니다\./, '시작 자세를 다시 잡고 다음 점프를 합니다.'],
  [/정해진 횟수(?:를 한)? 뒤 /, '한쪽을 마치면 '],
  [/정해진 세트를 한 뒤 /, '한쪽 세트를 마치면 '],
  [/정해진 걸음 뒤 /, '다 걸으면 '],
  [/ 정해진 시간(?: 동안)? (버티|버틴|버팁)/, ' $1'],
  [/시작하고 통증이 나면 멈춥니다\./, '시작합니다.'],
  [/않게 하고, 통증이 있으면 멈춥니다\./, '않게 합니다.'],
  [/^통증이 없다면 손뼉 없이 손을 띄우는 푸시업부터 연습할 수 있습니다\./, '처음에는 손뼉 없이 손만 띄우는 푸시업부터 연습합니다.'],
  [/^통증 없이 몸을 곧게 유지하고 안정적으로 착지하며 빠르게 반복할 수 있을 때 바닥 동작으로 진행합니다\./,
    '몸을 곧게 유지하며 안정적으로 착지하고 빠르게 이어갈 수 있으면 바닥에서 합니다.'],
  [/^20초 동안 이어 하고 쉬기를 반복합니다\. 자세가 흐트러지면 그 세트를 멈춥니다\./, '20초 동안 이어 하고 쉬기를 반복합니다.'],
];

function fixSentence(s) {
  let t = s;
  for (const [re, to] of REWRITE) t = t.replace(re, to);
  const bare = t.replace(/^(?:운동 중 |운동하던 중 )/, '');
  return DROP.some((re) => re.test(bare)) ? '' : t;
}

const fixBody = (body) => body.split(/(?<=[.!?])\s+/).map(fixSentence).filter(Boolean).join(' ');

/** '■ 이렇게 하세요' 칸의 줄들 → 고친 줄들. 번호 줄이 비면 이어지는 줄이 번호를 물려받고, 끝에 번호를 다시 매긴다. */
export function cleanMethod(whole) {
  const tail = whole.match(/\s*$/)[0];
  const lines = whole.slice(0, whole.length - tail.length).split('\n');
  const out = [];
  let carry = null;
  for (const raw of lines) {
    if (!raw.trim()) { carry = null; out.push(''); continue; }
    const m = raw.match(/^(\s*)(\d{1,2}\.\s+|·\s+)?(.*)$/);
    const [, indent, marker, body] = m;
    const fixed = fixBody(body);
    if (marker) {
      if (fixed) { out.push(indent + marker + fixed); carry = null; } else carry = marker;
      continue;
    }
    if (!fixed) continue;
    if (carry) { out.push(carry + fixed); carry = null; } else out.push(indent + fixed);
  }
  // 빈 줄 겹침 · 끝 빈 줄 정리, 번호 다시 매기기
  const tidy = out.filter((l, i) => l || (i > 0 && out[i - 1] && i < out.length - 1));
  let n = 0;
  return tidy.map((l) => l.replace(/^(\d{1,2})\.(\s+)/, (_, __, sp) => `${++n}.${sp}`)).join('\n') + tail;
}

const SECTION = /(■ 이렇게 하세요\n)([\s\S]*?)(?=\n\n■ |\n■ |\n\nInstagram 참고 영상 |\nInstagram 참고 영상 |$)/;

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  const rows = await prisma.exerciseVideo.findMany({ select: { id: true, title: true, description: true } });
  const changes = [];
  for (const r of rows) {
    const m = r.description.match(SECTION);
    if (!m) continue;
    const next = cleanMethod(m[2]);
    if (next === m[2]) continue;
    changes.push({ ...r, before: m[2], after: next, description: r.description.replace(SECTION, `$1${next}`) });
  }
  for (const c of changes) console.log(`\n=== ${c.id.slice(0, 8)} ${c.title}\n--- 전\n${c.before}\n+++ 뒤\n${c.after}`);
  console.log(`\n바뀌는 운동 ${changes.length}개`);
  if (apply) {
    for (const c of changes) await prisma.exerciseVideo.update({ where: { id: c.id }, data: { description: c.description } });
    console.log('적용함');
  }
} finally {
  await prisma.$disconnect();
}
