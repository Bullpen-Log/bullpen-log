/**
 * COACH-V2-1216 시연 서버 — 시뮬레이터에서 첫 통합 흐름을 손으로 본다. 임시 PostgreSQL(127.0.0.1, 끝나면 지움) · 지어낸 계정 둘 · 가짜 코치(말을 보고 정해
 * 둔 도구를 부른다) · 이 저장소의 실제 개발 서버. 운영 DB · 실제 AI · 저장소에 닿지 않는다(주소를 이 파일이 정하고 .env 를 읽지 않는다). 모델 검증이 아니다.
 * 쓰기: node --import ./scripts/alias-register.mjs scripts/coach-v2-demo.mts  ·  앱은 EXPO_PUBLIC_SITE_URL=http://localhost:3031
 * 계정: a@demo.test · b@demo.test — 비밀번호는 시작할 때 만들어 찍는다
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';

if (existsSync('.env') || existsSync('.env.local')) throw new Error('refusing to run: this checkout has an .env file');
const PORT = 3031, PG_PORT = 19831;
const dir = mkdtempSync(join(tmpdir(), 'coach-v2-demo.'));
const DB = `postgresql://demo@127.0.0.1:${PG_PORT}/postgres`;
process.env.DATABASE_URL = DB;
process.env.DIRECT_URL = DB;
const env = { ...process.env, LC_ALL: 'en_US.UTF-8' };
const run = (c: string, a: string[], input?: string) => execFileSync(c, a, { env, input, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 1 << 26 });
run('initdb', ['-D', join(dir, 'data'), '--username=demo', '--auth=trust', '--no-locale', '--encoding=UTF8']);
execFileSync('pg_ctl', ['-D', join(dir, 'data'), '-o', `-F -c listen_addresses=127.0.0.1 -c unix_socket_directories='' -p ${PG_PORT}`, '-l', join(dir, 'pg.log'), '-w', 'start'], { env, stdio: 'ignore' });
let child: ReturnType<typeof spawn> | null = null;
const stop = (e?: unknown) => {
  if (e instanceof Error) console.error(e);
  child?.kill('SIGTERM');
  try { execFileSync('pg_ctl', ['-D', join(dir, 'data'), '-m', 'fast', '-w', 'stop'], { env, stdio: 'ignore' }); } catch { /* 이미 멈춤 */ }
  rmSync(dir, { recursive: true, force: true });
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
/* 준비하다 넘어져도 임시 DB 를 남기지 않는다 */
process.on('uncaughtException', stop);
process.on('unhandledRejection', stop);

run('psql', ['-X', '-d', DB, '-v', 'ON_ERROR_STOP=1'], run('npx', ['prisma', 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema.prisma', '--script']));
// This fresh, disposable DB already has both tables from the current schema.
// Move the empty generated copies aside to install the deployed checks and RLS.
run('psql', ['-X', '-d', DB, '-v', 'ON_ERROR_STOP=1'],
  'CREATE SCHEMA pre_memory_fixture; ALTER TABLE public."CoachMemory" SET SCHEMA pre_memory_fixture; ALTER TABLE public."CoachMemoryEvent" SET SCHEMA pre_memory_fixture;');
run('psql', ['-X', '-d', DB, '-v', 'ON_ERROR_STOP=1', '-f', 'prisma/migrations/20261216210000_coach_memory/migration.sql']);
const { PrismaClient } = await import('@prisma/client');
const { PrismaPg } = await import('@prisma/adapter-pg');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DB, max: 2 }) });
const { shiftDateKey, toDateKey } = await import('@/lib/pitch-stats');
const { dbDate } = await import('@/lib/nutrition/days');
const { weekdayOf } = await import('@/lib/coach/week');
const { COACH_AI_CONSENT_V } = await import('@/lib/coach/ai-consent');
const { HEALTH_CONSENT } = await import('@/lib/health-consent');
const today = toDateKey(new Date());
const day = (n: number) => shiftDateKey(today, -n);
const password = process.env.COACH_V2_DEMO_PASSWORD ?? randomBytes(6).toString('hex');
/* 같은 비밀번호면 같은 해시 — 로그인 표가 비밀번호 지문을 보므로, 시연 서버를 다시 켜도 시뮬레이터 로그인이 남는다 */
const salt = ['', '2b', '10', `${createHash('sha256').update(password).digest('hex').slice(0, 21)}e`].join('$');
const hash = await bcrypt.hash(password, salt);
for (const who of ['a', 'b']) {
  const id = `demo-${who}`;
  const now = new Date();
  await db.user.create({ data: { id, email: `${who}@demo.test`, password: hash, nickname: `시연${who.toUpperCase()}`, birthDate: new Date('2000-03-01T00:00:00Z'), throwingHand: 'R', pitchSetupAt: now, trainingSetupAt: now, agreedAt: now, tutorialsDone: ['tour:web', 'tour:app', 'pitch', 'training', 'nutrition'] } as never });
  await db.entitlement.create({ data: { userId: id, product: 'coach', source: 'demo', startsAt: new Date(Date.now() - 86_400_000) } });
  await db.analysisConsent.create({ data: { userId: id, purpose: 'coachAi', version: `${COACH_AI_CONSENT_V}/ko`, source: 'demo' } });
  await db.analysisConsent.create({ data: { userId: id, purpose: 'health', version: HEALTH_CONSENT.version, source: 'demo' } });
  await db.coachProfile.create({ data: { userId: id, status: 'active', answers: { priority: 'velocity', role: 'starter' }, style: { v: 1, coach: 'ai', speech: { ai: 'casual' } } } });
  const monday = shiftDateKey(today, -weekdayOf(today));
  await db.coachWeek.create({ data: { userId: id, weekStart: dbDate(monday), fingerprint: 'demo', slots: Array.from({ length: 7 }, (_, i) => ({ date: shiftDateKey(monday, i), items: [{ kind: 'train', fence: { minutes: 60, heavyLower: false, light: false } }], reasons: [], owner: 'coach', rule: 'none', rank: 'none' })) } });
  await db.dailyCheckin.create({ data: { userId: id, date: dbDate(today), condition: 7, sleepQuality: 4, shoulder: '정상', elbow: '정상', sleep: '보통' } as never });
  const log = (n: number, sessionType: string, pitchCount: number) => db.pitchLog.create({ data: { userId: id, date: dbDate(day(n)), sessionType, pitchCount, intensity: 7, effortPct: 70 } });
  if (who === 'a') { await log(1, '불펜', 30); await log(1, '캐치볼', 12); await log(8, '불펜', 28); } else { await log(1, '불펜', 77); await log(8, '불펜', 61); }
}

/* 가짜 코치 — 사용자의 마지막 말로 도구 하나를 고르고, 도구 결과를 받으면 그 글의 숫자만으로 한 줄을 쓴다 */
type Step = { tool?: [string, object]; text?: string };
const pick = { pick: null, name: null };
function plan(said: string, result: string | null): Step {
  if (result) {
    if (/못 만들었어요/.test(result)) {
      console.log(`[stub coach] refused: ${result.slice(0, 260)}`);
      return { text: '그건 지금 할 수 없어. 앱이 안내한 까닭을 봐 줘.' };
    }
    if (/앱이 두 기록|둘을 앱이/.test(result)) {
      const n = /(\d+)구[\s\S]*?(\d+)구/.exec(result);
      const d = /([+-]?\d+)구/.exec(/차이[^\n]*/.exec(result)?.[0] ?? '');
      return { text: n && d ? `${Number(day(8).slice(8))}일보다 ${Math.abs(Number(d[1]))}구 ${Number(d[1]) >= 0 ? '더' : '덜'} 던졌어.` : '견준 값을 카드에 남겼어.' };
    }
    if (/열|화면/.test(result) && /어제|불펜/.test(said)) return { text: '어제 불펜은 30구였어.' };
    return { text: '카드를 확인하고 눌러 줘. 누르기 전에는 바뀌지 않아.' };
  }
  const num = /(\d+)\s*구/.exec(said);
  const cal = { kind: 'add', date: null, eventKind: '훈련', title: null, time: null, newDate: null, repeat: null, scope: null };
  if (/기억해/.test(said)) return { tool: ['memory', { kind: 'add', text: said.replace(/[.,]?\s*기억해.*$/, ''), pick: null }] };
  if (/매주/.test(said)) return { tool: ['calendar', { ...cal, date: day(-3), title: '하체 훈련', time: '18:00', repeat: 4 }] };
  if (/일정/.test(said)) return { tool: ['calendar', { ...cal, date: day(-2), title: '하체 훈련', time: '18:00' }] };
  if (/장비/.test(said)) return { tool: ['training_settings', { kind: 'add_equipment', value: '바벨' }] };
  if (/돌려줘|되돌려/.test(said)) return { tool: ['undo_change', {}] };
  if (/보던/.test(said)) return { tool: ['go_back', {}] };
  if (num) return { tool: ['edit_pitch_log', { which: 'date', date: day(1), type: '불펜', pick: null, count: Number(num[1]), newType: null, effort: null }] };
  if (/달라|비교/.test(said)) return { tool: ['compare_pitches', { which: 'focus', date: null, type: null, pick: null, againstDate: null }] };
  if (/통계/.test(said)) return { tool: ['open_view', { view: 'stats', which: 'latest', date: null, type: null, ...pick }] };
  if (/분석/.test(said)) return { tool: ['open_view', { view: 'analysis_pitch', which: 'latest', date: null, type: null, ...pick }] };
  if (/열어|보여/.test(said)) return { tool: ['open_view', { view: 'pitch', which: 'date', date: day(1), type: '불펜', ...pick }] };
  if (/뭐.*할 수|무엇을/.test(said)) return { tool: ['list_abilities', {}] };
  return { text: '응, 듣고 있어.' };
}
let n = 0;
const stub = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const body = JSON.parse(raw || '{}') as { model: string; messages: { role: string; content: unknown }[] };
    const last = body.messages.at(-1);
    const parts = Array.isArray(last?.content) ? (last.content as { type: string; content?: unknown; text?: string }[]) : [];
    const result = parts.find((p) => p.type === 'tool_result');
    const users = body.messages.filter((m) => m.role === 'user').map((m) => (typeof m.content === 'string' ? m.content : (m.content as { type: string; text?: string }[]).filter((p) => p.type === 'text').map((p) => p.text).join('\n'))).filter(Boolean);
    /* 사용자의 말은 맥락 덩이 맨 끝에 있다 */
    const said = (users.at(-1) ?? '').split('\n').filter(Boolean).at(-1) ?? '';
    const step = plan(said, result ? JSON.stringify(result.content) : null);
    n += 1;
    const content = step.tool ? [{ type: 'tool_use', id: `toolu_demo_${n}`, name: step.tool[0], input: step.tool[1] }] : [{ type: 'text', text: step.text }];
    console.log(`[stub coach] ${said.slice(-60)} → ${step.tool ? step.tool[0] : step.text}`);
    res.writeHead(200, { 'content-type': 'application/json' });
    setTimeout(() => res.end(JSON.stringify({ id: `msg_demo_${n}`, type: 'message', role: 'assistant', model: body.model, stop_sequence: null, stop_reason: step.tool ? 'tool_use' : 'end_turn', usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, content })), Number(process.env.COACH_V2_DEMO_DELAY ?? 400));
  });
});
await new Promise<void>((ok) => stub.listen(0, '127.0.0.1', ok));
const stubUrl = `http://127.0.0.1:${(stub.address() as { port: number }).port}`;
await db.$disconnect();
console.log(`demo accounts a@demo.test / b@demo.test password ${password}`);
child = spawn('npx', ['next', 'dev', '-p', String(PORT)], {
  stdio: 'inherit',
  env: { PATH: process.env.PATH, HOME: process.env.HOME, LC_ALL: 'en_US.UTF-8', NODE_OPTIONS: `--import ${new URL('./coach-v2-demo-hook.mjs', import.meta.url).href}`, COACH_V2_DEMO_STUB: stubUrl, DATABASE_URL: DB, DIRECT_URL: DB, SESSION_SECRET: process.env.COACH_V2_DEMO_SECRET ?? randomBytes(32).toString('hex'), ANTHROPIC_API_KEY: 'demo-stub-not-a-key', COACH_RULES: 'on', COACH_MEMORY: 'on', NEXT_TELEMETRY_DISABLED: '1' } as unknown as NodeJS.ProcessEnv,
});
child.on('exit', stop);
