/**
 * 2026-12-12 김민: 암케어 운동마다 단계(강화 · 보통 · 회복)를 적고, 검토에서 맞다고 본 부위 칩(근육 목록) 29개를 고친다.
 *
 * 값은 같은 이름의 .json — 검토 시트 '암케어 운동 분류 (강화 · 보통 · 회복)'의 '주 단계'와 '부위 칩 변경'에서 뽑았다.
 * 근육은 .json 에 적힌 운동만 바꾼다(참고 영상을 봐야 하는 '박스 지지 덤벨 내회전'은 뺐다). 숨긴 운동은 단계를 비워 둔다 — 강도로 어림한다.
 * 마이그레이션 20261212180000_armcare_tier 를 건 뒤, 백업(npm run backup) 뒤에 돌린다. 캐시 이름(lib/library-cache.ts)을 올린 코드와 같이 배포한다.
 *
 *   node --env-file=.env scripts/armcare-tier-2026-12-12.mjs          # 확인만
 *   node --env-file=.env scripts/armcare-tier-2026-12-12.mjs --apply
 */
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const apply = process.argv.includes('--apply');
const TIERS = new Set(['강화', '보통', '회복']);
const rows = JSON.parse(readFileSync(new URL('./armcare-tier-2026-12-12.json', import.meta.url), 'utf8'));
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
try {
  const db = new Map(
    (
      await prisma.exerciseVideo.findMany({
        where: { id: { in: rows.map((r) => r.id) } },
        select: { id: true, title: true, category: true, armcareTier: true, targetMuscles: true },
      })
    ).map((r) => [r.id, r])
  );
  const changes = [];
  for (const r of rows) {
    const cur = db.get(r.id);
    if (!cur) throw new Error(`없는 운동: ${r.title}`);
    if (cur.title !== r.title) throw new Error(`이름이 다름: ${cur.title} ≠ ${r.title}`);
    if (cur.category !== '암케어') throw new Error(`암케어가 아님: ${r.title}(${cur.category})`);
    if (!TIERS.has(r.tier)) throw new Error(`단계 값이 이상함: ${r.title} ${r.tier}`);
    const data = {};
    if (cur.armcareTier !== r.tier) data.armcareTier = r.tier;
    if (r.muscles && !same(cur.targetMuscles, r.muscles)) data.targetMuscles = r.muscles;
    if (Object.keys(data).length > 0) changes.push({ id: r.id, title: r.title, data, before: cur });
  }
  for (const c of changes) {
    const was = c.data.targetMuscles ? ` · 근육 ${c.before.targetMuscles.join('/')} → ${c.data.targetMuscles.join('/')}` : '';
    console.log(`${c.title}: ${c.data.armcareTier ? `단계 ${c.before.armcareTier ?? '없음'} → ${c.data.armcareTier}` : '단계 그대로'}${was}`);
  }
  console.log(`단계 ${changes.filter((c) => c.data.armcareTier).length}개 · 근육 ${changes.filter((c) => c.data.targetMuscles).length}개`);
  if (apply && changes.length > 0) {
    await prisma.$transaction(changes.map((c) => prisma.exerciseVideo.update({ where: { id: c.id }, data: c.data })));
    const after = await prisma.exerciseVideo.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      select: { id: true, armcareTier: true, targetMuscles: true },
    });
    const wrong = rows.filter((r) => {
      const a = after.find((x) => x.id === r.id);
      return !a || a.armcareTier !== r.tier || (r.muscles && !same(a.targetMuscles, r.muscles));
    });
    if (wrong.length > 0) throw new Error(`다시 읽으니 다름: ${wrong.map((r) => r.title).join(', ')}`);
    console.log(`적용함 — 다시 읽어 ${rows.length}개 모두 맞음`);
  }
} finally {
  await prisma.$disconnect();
}
