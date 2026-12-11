/**
 * 인스타그램 링크로 올린 운동(videoPath · referenceVideoId 없이 설명 끝에 'Instagram 참고 영상' 줄)에 썸네일을 붙인다(2026-12-11 김민).
 * 목록 · 상세의 미리보기는 thumbPath 로만 그려져, 이 운동들은 빈 칸이었다.
 *
 * - 떠 둔 클립이 있는 운동(구간 끝 '*'): 저장소 shoot-reference/exercises/<id>.mp4 의 40% 지점 한 장.
 * - 퍼가기로만 트는 운동: 검토 때 받아 둔 원본(embed.json — { id 앞 8자: { src, t, crop? } }, 저장소에 안 올림)의 구간 가운데 한 장.
 *   떠 둔 클립도 embed.json 에 { crop } 만 적어 자를 수 있다.
 *   여러 장 게시물은 그 장의 영상(playlist_index 가 설명의 '…째' 와 같은 것)을 넣어 둔다.
 * 썸네일은 library/<새 uuid>.jpg(긴 변 720 이하)로 올리고 thumbPath 만 쓴다. 이미 thumbPath 가 있으면 건너뛴다.
 *
 * 쓰는 법: node --env-file=.env scripts/library-instagram-thumbs-2026-12-11.mjs <embed.json> <작업 폴더> [--apply]
 *   --apply 없이 돌리면 작업 폴더에 jpg 만 만든다(DB · 저장소 그대로). 적용 전 npm run backup.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';

const [embedFile, outDir] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const apply = process.argv.includes('--apply');
if (!embedFile || !outDir) throw new Error('쓰는 법: <embed.json> <작업 폴더> [--apply]');
mkdirSync(outDir, { recursive: true });
const embed = JSON.parse(readFileSync(embedFile, 'utf8'));

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const bucket = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY).storage.from('pitch-videos');

const lastLine = (d) => d.trimEnd().split('\n').pop();
const recorded = (d) => / \| \d+(?:\.\d+)?-\d+(?:\.\d+)?\*/.test(lastLine(d));
const duration = (p) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p]).toString());
/* crop 은 줄인 뒤(가로 720) 좌표 — 검은 띠 · 한 화면에 여럿 나오는 영상의 그 칸 · 말하는 얼굴 칸을 뺄 때 */
const frame = (src, t, out, crop) =>
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', src, '-frames:v', '1', '-vf', `scale='min(720,iw)':-2${crop ? `,crop=${crop}` : ''}`, '-q:v', '4', out]);

const rows = await prisma.exerciseVideo.findMany({
  where: { videoPath: null, referenceVideoId: null, thumbPath: null, description: { contains: 'Instagram 참고 영상 https://www.instagram.com/' } },
  select: { id: true, title: true, description: true },
  orderBy: { title: 'asc' },
});
console.log(`대상 ${rows.length}개 (${apply ? '적용' : '시험'})`);

const done = [];
for (const row of rows) {
  const jpg = join(outDir, `${row.id}.jpg`);
  const opt = embed[row.id.slice(0, 8)] ?? {};
  if (recorded(row.description)) {
    const { data, error } = await bucket.download(`shoot-reference/exercises/${row.id}.mp4`);
    if (error) throw new Error(`${row.title}: 클립을 못 받음 — ${error.message}`);
    const clip = join(outDir, `${row.id}.mp4`);
    writeFileSync(clip, Buffer.from(await data.arrayBuffer()));
    frame(clip, (duration(clip) * 0.4).toFixed(2), jpg, opt.crop);
  } else {
    if (!opt.src) throw new Error(`${row.title}: embed.json 에 원본이 없음`);
    frame(opt.src, opt.t, jpg, opt.crop);
  }
  done.push({ id: row.id, title: row.title, jpg });
}
writeFileSync(join(outDir, 'list.json'), JSON.stringify(done, null, 1));

if (apply) {
  for (const { id, title, jpg } of done) {
    const path = `library/${randomUUID()}.jpg`;
    const { error } = await bucket.upload(path, readFileSync(jpg), { contentType: 'image/jpeg', upsert: false });
    if (error) throw new Error(`${title}: 올리기 실패 — ${error.message}`);
    await prisma.exerciseVideo.update({ where: { id }, data: { thumbPath: path } });
  }
  console.log(`썸네일 ${done.length}개 붙임`);
}
await prisma.$disconnect();
