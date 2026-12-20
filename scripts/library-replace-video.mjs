/**
 * 운동 하나의 시범 영상을 새 파일로 바꾼다(다른 인물 · 배경으로 다시 만든 영상 넣기용).
 * 새 이름(library/<새 uuid>)으로 올리고 영상 · 썸네일 경로만 바꾼다. 옛 파일은 저장소에 그대로 둔다.
 * 한 것은 영상 옆 replaced.json 에 쌓아 되돌릴 수 있다. 바꾼 뒤 lib/library-cache.ts 캐시 이름을 올린다.
 *
 *   node --env-file=.env scripts/library-replace-video.mjs "<운동 이름>" <영상.mp4> <썸네일.jpg> [--small=<720p.mp4>]           (보기만)
 *   node --env-file=.env scripts/library-replace-video.mjs "<운동 이름>" <영상.mp4> <썸네일.jpg> [--small=<720p.mp4>] --apply   (npm run backup 먼저)
 *   node --env-file=.env scripts/library-replace-video.mjs "<운동 이름>" <영상.mp4> <썸네일.jpg> --restore
 *
 * --small 을 안 주면 같은 영상을 재생용(library-720)으로도 올린다(영상이 이미 720p 일 때).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

const [title, video, thumb] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const small = process.argv.find((a) => a.startsWith('--small='))?.slice(8) ?? video;
if (!title || !video || !thumb) throw new Error('운동 이름 · 영상 · 썸네일을 주세요');
for (const f of [video, thumb, small]) if (!existsSync(f)) throw new Error(`파일이 없다: ${f}`);
const logFile = join(dirname(video), 'replaced.json');
const log = existsSync(logFile) ? JSON.parse(readFileSync(logFile, 'utf8')) : [];

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const bucket = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
}).storage.from('pitch-videos');
const upload = async (path, file, contentType) => {
  const { error } = await bucket.upload(path, readFileSync(file), { contentType, upsert: false });
  if (error) throw new Error(`${path}: ${error.message}`);
};

try {
  const rows = await prisma.exerciseVideo.findMany({
    where: { title },
    select: { id: true, title: true, videoPath: true, thumbPath: true },
  });
  if (rows.length !== 1) throw new Error(`'${title}' 운동이 ${rows.length}개다`);
  const r = rows[0];
  console.log(`${r.title} · ${r.videoPath} · ${r.thumbPath}`);
  if (process.argv.includes('--restore')) {
    const last = log.findLast((e) => e.id === r.id && e.new.videoPath === r.videoPath);
    if (!last) throw new Error('되돌릴 기록이 없거나 그새 영상이 바뀌었다');
    await prisma.exerciseVideo.update({ where: { id: r.id }, data: last.old });
    console.log(`되돌림 → ${last.old.videoPath}`);
  } else if (process.argv.includes('--apply')) {
    const key = randomUUID();
    const next = { videoPath: `library/${key}.mp4`, thumbPath: `library/${key}.jpg` };
    await upload(next.videoPath, video, 'video/mp4');
    await upload(next.thumbPath, thumb, 'image/jpeg');
    await upload(`library-720/${key}.mp4`, small, 'video/mp4');
    await prisma.exerciseVideo.update({ where: { id: r.id }, data: next });
    log.push({ id: r.id, title: r.title, old: { videoPath: r.videoPath, thumbPath: r.thumbPath }, new: next });
    writeFileSync(logFile, JSON.stringify(log, null, 1));
    console.log(`바꿈 → ${next.videoPath}`);
  }
} finally {
  await prisma.$disconnect();
}
