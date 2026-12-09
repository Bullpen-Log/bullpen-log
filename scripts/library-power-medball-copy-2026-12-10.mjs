/**
 * 2026-12-10 김민: 파워 메디신볼 후보 24칸을 메커니즘 드릴과 맞대 본 뒤 "①②는 네 추천대로 넣고 … 여기까지 메디신볼 넣고".
 *   · ① 메커니즘에 영상이 있고 파워엔 없던 넷 — 회전 앞다리 슬램 · 힌지 홉 스로우(작은 공) · 오버헤드 메디신볼 스로우 ·
 *     레터럴 힌지 바운드 스로우(큰 공).
 *   · ② 메커니즘이 '나중에 촬영'인 다섯 — 오버헤드 앞다리 스로우 + 모멘텀(큰 공) · 싱글렉 포고 홉 → 회전 토스 · 드롭스텝 → 슬램 ·
 *     크로스오버 스텝 → 슬램 · 와이드 스트레치 스로우(큰 공).
 * 드릴 하나를 파워에도 쓰도록 복사한다(scripts/library-medball-big-2026-10-16.mjs 와 같은 방식) — 같은 영상 · 참고 영상 · 설명.
 * 나중에 드릴을 찍어 올리면 app/actions/shoot.ts 가 같은 참고 영상 · 영상 경로인 파워 복사본에도 같은 영상을 붙인다.
 * 인스타그램 후보 클립은 쓰지 않는다 — 드릴의 참고 영상이 그 드릴과 정확히 같은 동작이다.
 *
 * 같은 이름이 이미 있으면 건너뛴다. --apply 뒤 lib/library-cache.ts 의 library:exercises 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-power-medball-copy-2026-12-10.mjs           # 확인만
 *   node --env-file=.env scripts/library-power-medball-copy-2026-12-10.mjs --apply   # 넣기(먼저 npm run backup)
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const apply = process.argv.includes('--apply');

const STAGE = {
  기초: { difficulty: '초급', intensity: '중간' },
  연결: { difficulty: '중급', intensity: '높음' },
  통합: { difficulty: '상급', intensity: '높음' },
};
const TURN = { movementPattern: '회전', bodyParts: ['코어', '고관절', '전신'], perSide: false };
const OVER = { movementPattern: '당기기', bodyParts: ['코어', '등', '어깨'], perSide: false };

/* 드릴 id 앞 8자리 → 파워에서의 이름 · 동작 */
const DRILLS = {
  c0bcd6e6: { ...TURN },
  e0ad14f2: { ...TURN },
  aee35d44: { ...OVER },
  '8607fb9c': { ...TURN, title: '레터럴 힌지 바운드 스로우 (큰 공)' },
  '9e3f5bec': { ...OVER },
  c6f1b0e4: { ...TURN, title: '싱글렉 포고 홉 메디신볼 회전 토스' },
  '855fd97a': { ...TURN, title: '드롭스텝 메디신볼 슬램' },
  d927b54b: { ...TURN, title: '크로스오버 스텝 메디신볼 슬램' },
  ec08e662: { ...TURN },
};

const guides = await prisma.mechanicsGuide.findMany({
  where: { OR: Object.keys(DRILLS).map((p) => ({ id: { startsWith: p } })), hiddenAt: null },
});
if (guides.length !== Object.keys(DRILLS).length) throw new Error(`드릴 ${guides.length}/${Object.keys(DRILLS).length}개만 찾음`);

const rows = guides.map((g) => {
  const { title, ...meta } = DRILLS[g.id.slice(0, 8)];
  if (!STAGE[g.stage]) throw new Error(`${g.title}: 단계가 없음`);
  return {
    title: title ?? g.title.replace(/^P\d\s+/, ''),
    category: '파워',
    description: g.description.replace('■ 왜 하나요', '■ 투수에게 왜 필요한가'),
    source: g.source,
    videoPath: g.videoPath,
    thumbPath: g.thumbPath,
    referenceVideoId: g.referenceVideoId,
    aspectRatio: g.aspectRatio,
    ...STAGE[g.stage],
    equipment: ['메디신볼'],
    sets: 3,
    reps: 5,
    restSeconds: 90,
    ...meta,
  };
});

const have = new Set(
  (await prisma.exerciseVideo.findMany({ where: { title: { in: rows.map((r) => r.title) } }, select: { title: true } })).map((r) => r.title)
);
for (const r of rows)
  console.log(
    `${have.has(r.title) ? '있음 · 건너뜀' : '새로'} | ${r.title} | ${r.movementPattern} · ${r.intensity} · ${r.difficulty} · 영상 ${r.referenceVideoId ?? r.videoPath}`
  );
const todo = rows.filter((r) => !have.has(r.title));
if (apply && todo.length > 0) {
  const now = new Date();
  const r = await prisma.exerciseVideo.createMany({ data: todo.map((x) => ({ ...x, detailsFilledAt: now })) });
  console.log(`넣음 ${r.count}개 — lib/library-cache.ts 의 library:exercises 이름을 올릴 것`);
} else if (!apply) console.log(`확인만 — 넣으려면 --apply (${todo.length}개)`);
await prisma.$disconnect();
