/**
 * 2026-12-09 암케어 인스타그램 참고 영상을 앱 안에서 틀게 하면서(native/src/armcare/parts.tsx — 인스타그램 퍼가기 화면) 여러 장 게시물의
 * 주소를 그 장의 주소로 바꾼다. 퍼가기 화면은 몇째 장을 고르지 못하고 첫 장만 보인다. 장의 주소는 퍼가기에서 그 영상 하나만 보이고,
 * 인스타그램에서 열면 원래 게시물로 넘어간다. 설명 끝 한 줄의 주소만 바꾸고 구간 · 칸 글은 그대로 둔다.
 *
 * 서브스캡 펀치 · 하프닐링 밴드 저항 케틀벨 바텀업 프레스(DEhttBWvKKY)는 게시자가 퍼가기를 꺼 그대로 둔다(앱이 원본 열기 단추로 바꾼다).
 *
 * 백업 뒤에 돌린다. 이미 바뀐 운동은 건너뛴다. 같은 커밋이 운동 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-armcare-instagram-embed-2026-12-09.mjs           # 확인만
 *   node --env-file=.env scripts/library-armcare-instagram-embed-2026-12-09.mjs --apply
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const IG = 'https://www.instagram.com/p/';
const SLIDES = [
  ['밴드에 매단 케틀벨 레이즈', 'DNPR7GBuHzg', 'DNPQ_wEu_G5'],
  ['끝범위 90/90 리프트 오프', 'DggkrwpDXpr', 'DggkWsgDX3J'],
  ['90/90 스캡 푸시오프', 'DaO8THkjRSj', 'DaO70r6DRzi'],
  ['벤치 지지 케이블 에센트릭 레이백', 'DVBoNEZDehW', 'DVBoGNljdzk'],
  ['사이드라잉 엠티 캔 아이소 홀드', 'DZTtIfQjt1o', 'DZTtGg6DvVP'],
  ['하프닐링 케이블 감속 에센트릭 오버로드', 'DaO8THkjRSj', 'DaO8B9-DfGy'],
  ['미니밴드 플랭크 3방향 리치', 'C6lrU-XLvrH', 'C6lrSZKLxsT'],
];

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  for (const [title, from, to] of SLIDES) {
    const ex = await prisma.exerciseVideo.findFirst({ where: { title, category: '암케어' }, select: { id: true, description: true } });
    if (!ex?.description) { console.log('없음', title); continue; }
    const lines = ex.description.trimEnd().split('\n');
    const last = lines.at(-1);
    if (last.includes(`${IG}${to}/`)) { console.log('이미', title); continue; }
    if (!last.startsWith(`Instagram 참고 영상 ${IG}${from}/`)) { console.log('모양 다름 — 건너뜀', title, last); continue; }
    lines[lines.length - 1] = last.replace(`${IG}${from}/`, `${IG}${to}/`);
    console.log(apply ? '바꿈' : '바꿀 것', title, '→', lines.at(-1));
    if (apply) await prisma.exerciseVideo.update({ where: { id: ex.id }, data: { description: lines.join('\n') } });
  }
} finally {
  await prisma.$disconnect();
}
