/**
 * 2026-12-09 인스타그램이 앱 안 재생을 막은 암케어 운동 8개(음악 저작권 릴 6 · 퍼가기를 끈 게시물 1개의 운동 2) — 그 운동 구간만 무음 720p 로
 * 떠 둔 클립을 영상 저장소 shoot-reference/exercises/<운동 id>.mp4 에 올리고, 설명 끝 줄의 구간을 장면마다 확인한 값으로 고쳐 끝에 '*'를 붙인다
 * (lib/mechanics/reference-draft.ts exerciseReferenceClipPath — 화면이 이 클립을 영상처럼 튼다). 원본 비율도 적는다.
 *
 * 구간은 0.1초 장면으로 앞뒤 운동 · 넘김 효과가 안 섞이게 골랐다. 예전 구간 넷은 이웃 운동이 0.5~2초 섞여 있었다
 * (엘보 T 홀드 끝의 베어 크롤, 드롭 캐치 앞의 누운 덤벨 내회전, 스노우맨 · 오실레이션 끝의 다음 운동).
 * 클립 파일은 저장소에 두지 않는다(인스타그램 원본에서 뜬 것) — 만든 폴더를 인자로 준다.
 *
 * 앱 안 퍼가기로 그 구간을 되풀이하는 운동 넷도 같은 방법으로 보니 이웃 운동 · 경기 장면 · 그림이 섞여 있어 구간만 고친다(SEGMENTS).
 *
 * 백업 뒤에 돌린다. 이미 '*'인 운동 · 이미 고친 구간은 건너뛴다.
 *
 *   node --env-file=.env scripts/library-armcare-instagram-clips-2026-12-09.mjs <클립 폴더>           # 확인만
 *   node --env-file=.env scripts/library-armcare-instagram-clips-2026-12-09.mjs <클립 폴더> --apply
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

/* [운동 id, 제목, 원본 영상 안 시작 · 끝(초), 클립 가로/세로] */
const CLIPS = [
  ['b41d879c-2dd3-4ac8-b4a4-d7f32706217e', '앤티리어 엘보 T 홀드', 14.7, 27.2, 720 / 1280],
  ['c05ca65d-59e0-4b7b-865d-d0cd6a22e351', '벤치 지지 케이블 내회전 드롭 캐치', 26.2, 37.1, 720 / 1280],
  ['6de0d839-48cd-49ef-b65f-d79e8f22cf6c', '박스 지지 덤벨 내회전', 35.9, 47.4, 720 / 1280],
  ['a42ea3f6-0158-4d24-9973-6030e5992ccb', '케틀벨 윈드밀', 0, 11.7, 720 / 1280],
  ['4b511d10-e772-4a10-94f7-61231cb552be', '케이블 스노우맨', 11.8, 22.05, 720 / 1280],
  ['a4d9fc04-425e-4cf9-9d2f-e01bfe06281f', '플라이오볼 어깨 오실레이션', 16, 22.65, 720 / 1280],
  ['c0bc5d3f-f099-46b9-946d-ccd4c5eca5c5', '서브스캡 펀치', 0, 9.15, 720 / 900],
  ['b59d4984-0171-43e8-a622-787825abdf1c', '하프닐링 밴드 저항 케틀벨 바텀업 프레스', 0, 9.05, 720 / 900],
];

/* [운동 id, 제목, 고친 시작 · 끝] — 퍼가기로 트는 운동(클립 없음) */
const SEGMENTS = [
  ['da3d0f1f-af02-4465-b57d-dce613c89c01', '투 핑거 케틀벨 홀드', 9, 10.85], // 뒤 0.7초가 다음 운동(덤벨 내회전)
  ['ec8f63ac-568e-4605-b81e-1acb2cb04362', '싱글암 플랭크 로테이션 + 파이크', 14.35, 18.6], // 근육 그림 · 다른 사람 장면이 끼어 있어 끝의 한 동작 묶음만
  ['eacbad91-4d50-4027-82e8-0b6e3e2b5199', '케틀벨 암바', 2.5, 4.4], // 뒤 0.9초가 바텀업 프레스
  ['e430f90b-6a18-4f6b-b42a-34d97f8e51cc', '쿼드러펫 핑거 호버 홀드', 21.3, 29.9], // 앞 1.3초가 경기 장면
];

const dir = process.argv[2];
const apply = process.argv.includes('--apply');
if (!dir || dir.startsWith('--')) throw new Error('클립 폴더를 주세요');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const bucket = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY).storage.from('pitch-videos');
try {
  for (const [id, title, start, end, ratio] of CLIPS) {
    const file = join(dir, `${id}.mp4`);
    const ex = await prisma.exerciseVideo.findUnique({ where: { id }, select: { title: true, description: true, videoPath: true, referenceVideoId: true } });
    if (!ex || ex.title !== title || !existsSync(file)) { console.log('없음 — 건너뜀', title, existsSync(file)); continue; }
    if (ex.videoPath || ex.referenceVideoId) { console.log('영상 있음 — 건너뜀', title); continue; }
    const lines = ex.description.trimEnd().split('\n');
    const m = lines.at(-1).match(/^(Instagram 참고 영상 \S+) \| [\d.]+-[\d.]+(\*)?( \| \S+)?$/);
    if (!m) { console.log('모양 다름 — 건너뜀', title, lines.at(-1)); continue; }
    if (m[2]) { console.log('이미', title); continue; }
    lines[lines.length - 1] = `${m[1]} | ${start}-${end}*${m[3] ?? ''}`;
    console.log(apply ? '올림' : '올릴 것', title, '→', lines.at(-1));
    if (!apply) continue;
    const { error } = await bucket.upload(`shoot-reference/exercises/${id}.mp4`, readFileSync(file), { contentType: 'video/mp4', upsert: true });
    if (error) throw new Error(`${title} 올리기 실패: ${error.message}`);
    await prisma.exerciseVideo.update({ where: { id }, data: { description: lines.join('\n'), aspectRatio: ratio } });
  }
  for (const [id, title, start, end] of SEGMENTS) {
    const ex = await prisma.exerciseVideo.findUnique({ where: { id }, select: { title: true, description: true } });
    const lines = ex?.description?.trimEnd().split('\n') ?? [];
    const m = lines.at(-1)?.match(/^(Instagram 참고 영상 \S+) \| ([\d.]+-[\d.]+)( \| \S+)?$/);
    if (!ex || ex.title !== title || !m) { console.log('모양 다름 — 건너뜀', title); continue; }
    if (m[2] === `${start}-${end}`) { console.log('이미', title); continue; }
    lines[lines.length - 1] = `${m[1]} | ${start}-${end}${m[3] ?? ''}`;
    console.log(apply ? '고침' : '고칠 것', title, '→', lines.at(-1));
    if (apply) await prisma.exerciseVideo.update({ where: { id }, data: { description: lines.join('\n') } });
  }
} finally {
  await prisma.$disconnect();
}
