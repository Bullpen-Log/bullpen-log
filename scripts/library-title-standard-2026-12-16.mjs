/**
 * 운동 이름 표기 통일(2026-12-16 김민) — 이름 검토 A · B · C 와 에센트릭.
 *
 * 같은 말을 두세 가지로 적은 것(래터럴 · 푸쉬업 · 원암 · 한 팔 · 폭발적 …), 파워의 한국어 풀이 이름, 메디신볼 크기 표기,
 * 어순, 이름만으로 갈리지 않던 둘(랜드마인 로테이션 · 박스 스쿼트), 부위 낱말 한 · 영 섞임(어깨 · 손목 · 팔꿈치 · 고관절 ·
 * 발목 · 내전근 → 영어), 암케어 에센트릭 셋(… 에센트릭 오버로드 로 끝나야 방법이 붙는다)을 바꾼다. 목록은 같은 이름의 .json.
 * 같은 날 더: 12-14 에 들어온 버티기 12개의 한국어 풀이 이름을 다른 운동처럼(… 아이소 홀드, 기본 사이드 플랭크 → 사이드 플랭크).
 * 지금 이름이 from 일 때만 바꾼다. 되돌리려면 --restore.
 *
 *   node --env-file=.env scripts/library-title-standard-2026-12-16.mjs           (보기만)
 *   node --env-file=.env scripts/library-title-standard-2026-12-16.mjs --apply
 *   node --env-file=.env scripts/library-title-standard-2026-12-16.mjs --restore
 */
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const rows = JSON.parse(readFileSync(new URL('./library-title-standard-2026-12-16.json', import.meta.url), 'utf8'));
const apply = process.argv.includes('--apply');
const restore = process.argv.includes('--restore');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

try {
  const now = await prisma.exerciseVideo.findMany({ where: { id: { in: rows.map((r) => r.id) } }, select: { id: true, title: true } });
  const byId = new Map(now.map((r) => [r.id, r.title]));
  const todo = [];
  for (const r of rows) {
    const [from, to] = restore ? [r.to, r.from] : [r.from, r.to];
    const cur = byId.get(r.id);
    if (cur === to) continue;
    if (cur !== from) throw new Error(`이름이 다름: ${r.id} 지금 '${cur}', 기대 '${from}'`);
    todo.push({ id: r.id, from, to });
  }
  for (const t of todo) console.log(`${t.from} → ${t.to}`);
  console.log(`바꿀 것 ${todo.length}개`);
  if (apply || restore) {
    await prisma.$transaction(todo.map((t) => prisma.exerciseVideo.update({ where: { id: t.id }, data: { title: t.to } })));
    console.log('바꿈');
  }
} finally {
  await prisma.$disconnect();
}
