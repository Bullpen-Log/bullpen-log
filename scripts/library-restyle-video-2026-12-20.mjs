/**
 * 운동 영상 두 개를 새로 만든 영상(같은 동작 · 다른 인물과 체육관)으로 바꾼다(2026-12-20 김민: "우선 2개 바꿔줘").
 * 대상: 덤벨 벤치 프레스 · 스탠딩 로우 투 하이 케이블 로우. 새 이름(library/<새 uuid>)으로 올리고 영상 · 썸네일 경로만 바꾼다.
 * 옛 파일은 저장소에 그대로 둔다. 한 것은 <폴더>/applied.json 에 적어 되돌릴 수 있다. 바꾼 뒤 lib/library-cache.ts 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-restyle-video-2026-12-20.mjs <폴더>            (보기만)
 *   node --env-file=.env scripts/library-restyle-video-2026-12-20.mjs <폴더> --apply    (npm run backup 먼저)
 *   node --env-file=.env scripts/library-restyle-video-2026-12-20.mjs <폴더> --restore
 *
 * <폴더>에는 bench.mp4 · bench.jpg · cable.mp4 · cable.jpg(1280×720 · 소리 없음)가 있어야 한다.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const TARGETS = { bench: '덤벨 벤치 프레스', cable: '스탠딩 로우 투 하이 케이블 로우' };
const work = process.argv[2];
if (!work || !existsSync(work)) throw new Error('영상이 든 폴더를 주세요');
const appliedFile = join(work, 'applied.json');
const applied = existsSync(appliedFile) ? JSON.parse(readFileSync(appliedFile, 'utf8')) : {};
const save = () => writeFileSync(appliedFile, JSON.stringify(applied, null, 1));

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const bucket = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
}).storage.from('pitch-videos');
const upload = async (path, file, contentType) => {
  const { error } = await bucket.upload(path, readFileSync(file), { contentType, upsert: false });
  if (error) throw new Error(`${path}: ${error.message}`);
};

try {
  if (process.argv.includes('--restore')) {
    for (const [id, a] of Object.entries(applied)) {
      const row = await prisma.exerciseVideo.findUnique({ where: { id }, select: { videoPath: true } });
      if (row?.videoPath !== a.new.videoPath) {
        console.log(`건너뜀(그새 바뀜) ${a.title}`);
        continue;
      }
      await prisma.exerciseVideo.update({ where: { id }, data: a.old });
      delete applied[id];
      save();
      console.log(`되돌림 ${a.title}`);
    }
  } else {
    for (const [name, title] of Object.entries(TARGETS)) {
      const rows = await prisma.exerciseVideo.findMany({
        where: { title },
        select: { id: true, title: true, videoPath: true, thumbPath: true, hiddenAt: true },
      });
      if (rows.length !== 1) throw new Error(`'${title}' 운동이 ${rows.length}개다`);
      const r = rows[0];
      console.log(`${r.title} · ${r.videoPath} · ${r.thumbPath} · 숨김 ${r.hiddenAt ? "예" : "아니오"}`);
      if (applied[r.id]) {
        console.log('  이미 바꿈');
        continue;
      }
      if (!process.argv.includes('--apply')) continue;
      const key = randomUUID();
      const next = { videoPath: `library/${key}.mp4`, thumbPath: `library/${key}.jpg` };
      await upload(next.videoPath, join(work, `${name}.mp4`), 'video/mp4');
      await upload(next.thumbPath, join(work, `${name}.jpg`), 'image/jpeg');
      // 새 영상이 이미 720p 라 재생용 줄인 판도 같은 파일이다.
      await upload(`library-720/${key}.mp4`, join(work, `${name}.mp4`), 'video/mp4');
      await prisma.exerciseVideo.update({ where: { id: r.id }, data: next });
      applied[r.id] = { title: r.title, old: { videoPath: r.videoPath, thumbPath: r.thumbPath }, new: next };
      save();
      console.log(`  바꿈 → ${next.videoPath}`);
    }
  }
} finally {
  await prisma.$disconnect();
}
