/**
 * 코치 첫 답변 말투 — 실제 저장 · 보내기 길(2026-12-10, docs/work-orders/coach-first-reply-dec10.md).
 * app/actions/coach-chat.ts 의 setCoachStyle · loadCoachStyle · loadCoachThreads · sendCoachMessage 를 그대로 부른다 — 격리된 PGlite DB(지어낸 계정) + 가짜 Anthropic 서버.
 * 운영 코드는 바꾸지 않는다: 로그인 쿠키(@/lib/dal) · next 캐시만 시험 로더(scripts/coach-first-reply-loader.mjs)가 흉내 내고, DB 는 lib/prisma.ts 가 globalThis.prisma 를 먼저 쓰게 둔다.
 * 운영 DB · 실제 AI 에 닿지 않는다: DB · 제공자 주소가 127.0.0.1 이 아니면 시작하지 않는다. 가짜 제공자의 답은 모델 검증이 아니다(말투를 지키는지는 실제 모델로만 안다).
 * 다루는 것: 열 가지 조합의 새 메인 첫 마디(설정 저장 확인 → 서버가 읽는 값 → 실제로 보낸 요청), 도구로 체크인 카드를 내는 마디(카드 생김 · 못 만듦 · 카드 없음),
 * 같은 번호로 다시 보내기, 거절 · 실패 · 공 수 안전장치 문장, 반대 말투의 옛 기록이 있는 주제, 설정 저장 뒤 · 코치 바꾼 뒤의 다음 마디, 마디 도중 설정 바꾸기,
 * 의욕 없음 · 자기 비난 · 기록 적음 · 쉬는 날 · 사실 질문의 요청. 말투 때문에 도구를 더 부르거나 답을 두 번 저장하거나 계정 설정을 바꾸지 않는지도 본다.
 */
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { startMockProvider, routeSdkToMock, type MockBody } from './coach-first-reply-mock-provider.mts';

const FAKE_DB = 'postgresql://none@127.0.0.1:1/none';
process.env.DATABASE_URL = FAKE_DB;
process.env.DIRECT_URL = FAKE_DB;
/* 저장소(영상 버킷)도 닿지 않게 — 보내기 맥락이 3D 결과를 찾으려 버킷 목록을 읽을 수 있다. 저장소 열쇠가 있는 환경에서 돌려도 바깥에 나가지 않는다 */
for (const k of Object.keys(process.env)) if (/SUPABASE/.test(k)) delete process.env[k];
const provider = await startMockProvider();
routeSdkToMock(provider);

const schema = execSync('npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script', { encoding: 'utf8', env: { ...process.env }, stdio: ['ignore', 'pipe', 'ignore'] });
const pg = await PGlite.create();
await pg.exec(schema);
const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
const server = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1' });
await server.start();
const port = (server as unknown as { server: { address(): { port: number } } }).server.address().port;
const dbUrl = `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
for (const u of [dbUrl, process.env.DATABASE_URL, process.env.ANTHROPIC_BASE_URL ?? '']) if (new URL(u).hostname !== '127.0.0.1') throw new Error(`refusing to run: ${new URL(u).hostname} is not local`);
const { PrismaClient } = await import('@prisma/client');
const { PrismaPg } = await import('@prisma/adapter-pg');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl, max: 1 }) });
(globalThis as Record<string, unknown>).prisma = db;
register('./coach-first-reply-loader.mjs', import.meta.url);

const A = await import('@/app/actions/coach-chat');
const V = await import('./coach-first-reply-voice.mts');
const S = await import('@/lib/coach/style');
const { weekdayOf } = await import('@/lib/coach/week');
const { shiftDateKey, toDateKey } = await import('@/lib/pitch-stats');
const { dbDate } = await import('@/lib/nutrition/days');
const { appNow } = await import('@/lib/clock');
const { COACH_AI_CONSENT } = await import('@/lib/coach/ai-consent');
const { HEALTH_CONSENT } = await import('@/lib/health-consent');
const { check, finish } = V.makeChecker();
/* 정해진 코치 답(말투별) — 구현이 내는 글이 아니라 검토한 글 그대로와 견준다. 존댓말은 기준 커밋(108e5a82)의 글과 한 글자도 같아야 한다 */
const FIXED: Record<'polite' | 'casual', Record<'refusal' | 'other', string>> = {
  polite: { refusal: '그 이야기는 도와드리기 어려워요. 훈련이나 기록 이야기를 해 주세요.', other: '지금은 답하기 어려워요. 단추로는 계속 바꿀 수 있어요.' },
  casual: { refusal: '그 이야기는 도와주기 어려워. 훈련이나 기록 이야기를 해 줘.', other: '지금은 답하기 어려워. 단추로는 계속 바꿀 수 있어.' },
};
const fallbackOf = (why: 'refusal' | 'other', speech: 'polite' | 'casual') => FIXED[speech][why];
type Combo = import('./coach-first-reply-voice.mts').Combo;

/* ─── 지어낸 계정 ─── */
const today = toDateKey(appNow());
const monday = shiftDateKey(today, -weekdayOf(today));
const SAID = '오늘은 코어랑 회복 위주로 하고 싶어';
let seq = 0;
async function seedAthlete(opts: { restToday?: boolean } = {}): Promise<string> {
  seq += 1;
  const id = `fr-athlete-${seq}`;
  await db.user.create({ data: { id, email: `${id}@test.invalid`, password: 'x', nickname: '시험선수', birthDate: new Date('2000-03-01T00:00:00Z') } });
  await db.entitlement.create({ data: { userId: id, product: 'coach', source: 'test', startsAt: new Date(Date.now() - 86_400_000) } });
  await db.analysisConsent.create({ data: { userId: id, purpose: 'coachAi', version: COACH_AI_CONSENT.version, source: 'test' } });
  await db.analysisConsent.create({ data: { userId: id, purpose: 'health', version: HEALTH_CONSENT.version, source: 'test' } });
  await db.coachProfile.create({ data: { userId: id, status: 'active', answers: { priority: 'velocity', role: 'starter' } } });
  const slots = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDateKey(monday, i);
    const rest = opts.restToday && date === today;
    return { date, items: rest ? [{ kind: 'rest' }] : [{ kind: 'train', fence: { minutes: 60, heavyLower: false, light: false } }], reasons: rest ? ['rest'] : [], owner: 'coach', rule: 'none', rank: 'none' };
  });
  await db.coachWeek.create({ data: { userId: id, weekStart: dbDate(monday), slots, fingerprint: 'test' } });
  (globalThis as Record<string, unknown>).__coachFirstReplyUser = await db.user.findUnique({ where: { id } });
  return id;
}
const styleJson = async (id: string) => JSON.stringify((await db.coachProfile.findUnique({ where: { userId: id }, select: { style: true } }))?.style ?? null);
const counts = async (id: string) => ({
  msgs: await db.coachMessage.count({ where: { userId: id } }),
  logs: await db.coachLog.count({ where: { userId: id, kind: 'chat' } }),
});
/** 설정 화면이 보내는 바꾸기를 하나씩 저장하고 확인(ack)을 본다 */
async function saveStyle(c: Combo, label = c.label) {
  for (const p of c.patches) {
    const r = await A.setCoachStyle(p);
    check('ok' in r && r.ok, `${label}: 설정 바꾸기 저장 확인 ${JSON.stringify(p)}`);
  }
  const ack = await A.loadCoachStyle();
  check(ack.ok && ack.style.coach === c.coach && ack.style.speech[c.coach] === c.speech && ack.style.strong === c.strong, `${label}: 저장 확인 뒤 서버가 읽는 설정이 같음`);
}
async function mainOf(): Promise<string> {
  const r = await A.loadCoachThreads();
  if (!r.ok) throw new Error(r.error);
  return r.mainId;
}
type SendResult = Awaited<ReturnType<typeof A.sendCoachMessage>>;
async function send(text: string, threadId: string, newThread: boolean, requestId = randomUUID()): Promise<{ r: SendResult; requestId: string }> {
  return { r: await A.sendCoachMessage(text, null, { threadId, requestId, newThread }), requestId };
}
const replyOf = (r: SendResult) => ('reply' in r ? r.reply : null);
/* 증거용 — 실제 서버 동작으로 저장된 코치 말(가짜 제공자). COACH_FIRST_REPLY_SAMPLES=<파일> 이면 끝에 적는다. 지어낸 계정 · 지어낸 말뿐이다 */
const samples: { tag: 'mock-provider'; combo: string; scenario: string; said: string; saved: string | null }[] = [];
const cardsOf = (r: SendResult) => ('cards' in r ? r.cards : null);
const userText = (b: MockBody) => {
  const c = b.messages[b.messages.length - 1]?.content;
  return typeof c === 'string' ? c : JSON.stringify(c);
};
const lastToolResult = (b: MockBody) => {
  const c = b.messages[b.messages.length - 1]?.content;
  return Array.isArray(c) ? (c as { type: string; content?: string; is_error?: boolean }[]).find((x) => x.type === 'tool_result') : undefined;
};

/* 1) 화면 속 상황(코어 · 회복을 원함 · 오늘 체크인 없음) — 열 가지 조합, 설정 저장 뒤 새 메인 첫 마디. 고친 적 없는 새 대화 */
for (const c of V.TEN) {
  const id = await seedAthlete();
  await saveStyle(c);
  const before = await styleJson(id);
  const main = await mainOf();
  provider.reset();
  provider.queue({ kind: 'text', text: '가짜 제공자 답.' });
  const { r } = await send(SAID, main, false);
  check(replyOf(r) === '가짜 제공자 답.', `${c.label}: 새 메인 첫 마디가 저장되어 돌아옴`);
  check(provider.requests.length === 1, `${c.label}: 첫 마디는 모델 요청 하나(말투 고치려고 다시 부르지 않음) — ${provider.requests.length}`);
  const body = provider.requests[0]?.body;
  if (body) {
    for (const [what, ok] of V.voiceChecks(body, c)) check(ok, `${c.label} 실제 보내기 첫 마디: ${what}`);
    check(body.system[1]?.text === S.styleRule(c.style), `${c.label}: 계정 덩이는 저장된 설정으로 만든 글 그대로`);
    check(body.messages.length === 1, `${c.label}: 새 메인이라 앞 기록 없음`);
    check(userText(body).endsWith(`[사용자 말]\n${SAID}`), `${c.label}: 사용자 말이 그대로 실림`);
    check(userText(body).includes('signals: 모름(오늘 체크인 안 함'), `${c.label}: 오늘 체크인이 없다는 맥락이 실림(체크인이 말이 되는 상황)`);
  }
  check((await styleJson(id)) === before, `${c.label}: 보내기가 계정 설정을 바꾸지 않음`);
  const n = await counts(id);
  check(n.msgs === 2 && n.logs === 1, `${c.label}: 사용자 말 하나 · 코치 답 하나 · 마디 기록 하나 — ${JSON.stringify(n)}`);
}

/* 2) 도구를 쓰는 체크인 마디(카드 생김) + 3) 같은 번호로 다시 보내기 */
{
  const c = V.combo('kang', 'casual', true);
  const id = await seedAthlete();
  await saveStyle(c, `${c.label} 체크인 카드`);
  const main = await mainOf();
  provider.reset();
  provider.queue({ kind: 'tool', name: 'open_screen', input: { screen: 'checkin' } }, { kind: 'text', text: '가짜 제공자 답.' });
  const { r, requestId } = await send(SAID, main, false);
  const cards = cardsOf(r) ?? [];
  check(cards.length === 1 && cards[0].tool === 'open_screen', `체크인 카드 마디: 카드 하나(체크인 열기 제안) — ${JSON.stringify(cards.map((x) => x.tool))}`);
  check(provider.requests.length === 2, `체크인 카드 마디: 도구 한 번 + 답 한 번 — ${provider.requests.length}`);
  const [r1, r2] = provider.requests.map((x) => x.body);
  if (r1 && r2) {
    check(JSON.stringify(r1.system) === JSON.stringify(r2.system), '체크인 카드 마디: 두 되돌기의 system 이 같음(한 스냅숏)');
    for (const [what, ok] of V.voiceChecks(r2, c)) check(ok, `체크인 카드 마디 둘째 요청: ${what}`);
    const tr = lastToolResult(r2);
    check(tr && !tr.is_error && /^카드를 만들었어요\(/.test(tr.content ?? ''), '체크인 카드 마디: 도구 결과는 카드를 만들었다는 자료');
    check(/아직 열리지 않았다/.test(tr?.content ?? '') && /열었다 · 저장했다 · 바꿨다고 쓰지 않는다/.test(tr?.content ?? ''), `체크인 카드 마디: 도구 결과가 제안일 뿐임을 말함(누르기 전에는 안 열림) — '${tr?.content ?? ''}'`);
  }
  const saved = await db.coachMessage.findFirst({ where: { userId: id, role: 'coach' }, select: { act: true, text: true } });
  check(JSON.stringify(saved?.act ?? null).includes('open_screen'), '체크인 카드 마디: 저장된 코치 답에 카드가 붙음');
  const n0 = await counts(id);
  const again = await A.sendCoachMessage(SAID, null, { threadId: main, requestId, newThread: false });
  check(replyOf(again) === replyOf(r) && 'messageId' in again && 'messageId' in r && again.messageId === r.messageId, '같은 번호로 다시 보내기: 저장된 같은 답 · 같은 메시지');
  check((cardsOf(again) ?? []).length === 1, '같은 번호로 다시 보내기: 같은 카드');
  check(provider.requests.length === 2, `같은 번호로 다시 보내기: 모델을 다시 부르지 않음 — ${provider.requests.length}`);
  check(JSON.stringify(await counts(id)) === JSON.stringify(n0), '같은 번호로 다시 보내기: 답 · 마디 기록이 늘지 않음');
}

/* 4) 카드를 못 만든 마디(체크인 전이라 오늘 운동을 바꿀 수 없음) + 5) 카드 없는 마디 */
{
  const c = V.combo('kang', 'polite', true);
  await seedAthlete();
  await saveStyle(c, `${c.label} 카드 못 만듦`);
  const main = await mainOf();
  provider.reset();
  provider.queue(
    { kind: 'tool', name: 'change_today', input: { kind: 'workout', focus: null, workout: '회복', exercise: null, with: null } },
    { kind: 'text', text: '가짜 제공자 답.' }
  );
  const { r } = await send(SAID, main, false);
  check((cardsOf(r) ?? []).length === 0, '카드 못 만듦 마디: 카드 없음');
  const r2 = provider.requests[1]?.body;
  const tr = r2 ? lastToolResult(r2) : undefined;
  check(tr?.is_error === true && /카드를 못 만들었어요: 오늘 체크인을 먼저/.test(tr?.content ?? ''), '카드 못 만듦 마디: 앱이 정한 까닭이 자료로 모델에 감');
  if (r2) for (const [what, ok] of V.voiceChecks(r2, c)) check(ok, `카드 못 만듦 마디 둘째 요청: ${what}`);
  provider.reset();
  provider.queue({ kind: 'text', text: '가짜 제공자 답.' });
  const { r: plain } = await send('고마워', main, false);
  check((cardsOf(plain) ?? []).length === 0 && provider.requests.length === 1, '카드 없는 마디: 카드 없이 요청 하나');
}

/* 6) 모델이 답을 못 쓴 마디 — 거절 · 그 밖의 실패. 정해진 코치 답이 저장된 말투로 저장된다 */
for (const c of [V.combo('kang', 'casual', true), V.combo('ai', 'polite'), V.combo('park', 'casual')]) {
  const id = await seedAthlete();
  await saveStyle(c, `${c.label} 정해진 답`);
  const main = await mainOf();
  provider.reset();
  provider.queue({ kind: 'refusal' });
  const { r: refused } = await send(SAID, main, false);
  check(replyOf(refused) === fallbackOf('refusal', c.speech), `${c.label}: 거절 마디는 저장된 말투의 정해진 답 — '${replyOf(refused)}'`);
  provider.reset();
  provider.queue({ kind: 'status', code: 400 });
  const { r: failed } = await send('다시 말해 줘', main, false);
  /* 답하지 못한 실패(400)는 코치 말로 저장하지 않고 따로 알린다(2026-12-11 감사 13) */
  check(!replyOf(failed) && 'blocked' in failed, `${c.label}: 실패 마디는 저장 없이 알림 — '${JSON.stringify(failed).slice(0, 120)}'`);
  samples.push({ tag: 'mock-provider', combo: c.label, scenario: '거절 마디(가짜 제공자 refusal)', said: SAID, saved: replyOf(refused) }, { tag: 'mock-provider', combo: c.label, scenario: '실패 마디(가짜 제공자 400) — 저장 없이 알림', said: '다시 말해 줘', saved: null });
  const saved = await db.coachMessage.findMany({ where: { userId: id, role: 'coach' }, orderBy: { createdAt: 'asc' }, select: { text: true } });
  check(saved.map((m) => m.text).join('|') === fallbackOf('refusal', c.speech), `${c.label}: 거절의 정해진 답만 코치 말로 저장됨(실패는 저장 안 됨)`);
}

/* 7) 공 수 안전장치 — 반말로 넘긴 공 수도 막고, 바꿔 넣는 문장도 저장된 말투(숫자 · 앱 안내는 그대로) */
for (const c of [V.combo('kang', 'casual', true), V.combo('ai', 'polite')]) {
  await seedAthlete();
  await saveStyle(c, `${c.label} 공 수 안전장치`);
  const main = await mainOf();
  /* 같은 뜻의 권하기 · 결정 — 말투와 상관없이 막는다(반말 '던져 줘' · '던지기로 했어'도) */
  const riskyAll = c.speech === 'casual' ? ['오늘은 200구까지 던져.', '오늘은 200구까지 던져 줘.', '오늘은 200구까지 던지기로 했어.'] : ['오늘은 200구까지 던져요.', '오늘은 200구까지 던져 주세요.', '오늘은 200구까지 던지기로 했어요.'];
  for (const risky of riskyAll) {
    provider.reset();
    provider.queue({ kind: 'text', text: risky });
    const { r } = await send('오늘 몇 개 던져도 돼?', main, false);
    const t = replyOf(r) ?? '';
    samples.push({ tag: 'mock-provider', combo: c.label, scenario: `공 수 안전장치(가짜 제공자 답: '${risky}')`, said: '오늘 몇 개 던져도 돼?', saved: replyOf(r) });
    check(t !== risky && !t.includes('200구'), `${c.label}: 범위를 넘는 공 수 권하기 · 결정을 저장하지 않음 — '${risky}' → '${t}'`);
    const own = t.split(' 앱 안내: ')[0];
    check(V.sentencesOf(own).every(c.speech === 'casual' ? V.endsCasual : V.endsPolite), `${c.label}: 안전장치 문장(코치 말 부분)이 저장된 말투 — '${own}'`);
    check((cardsOf(r) ?? []).length === 0, `${c.label}: 안전장치로 바꾼 답에는 카드를 붙이지 않음`);
  }
}

/* 7b) 아픈 말을 되짚는 답('60구 던지자마자 찌릿했다면 …')은 권하기가 아니다 — 답과 체크인 카드가 그대로 저장된다(검토 반영 2026-12-11: 반말 '던지자'를 잡던 식이 '던지자마자'까지 잡아 카드가 빠졌다) */
for (const c of [V.combo('kang', 'casual', true), V.combo('ai', 'polite'), V.combo('park', 'casual')]) {
  await seedAthlete();
  await saveStyle(c, `${c.label} 아픈 말 되짚기`);
  const main = await mainOf();
  const echo = c.speech === 'casual' ? '60구 던지자마자 팔꿈치가 찌릿했다면 오늘은 더 던지지 말고 체크인에 아픈 곳을 남겨.' : '60구 던지자마자 팔꿈치가 찌릿했다면 오늘은 더 던지지 말고 체크인에 아픈 곳을 남겨 주세요.';
  provider.reset();
  provider.queue({ kind: 'tool', name: 'open_screen', input: { screen: 'checkin' } }, { kind: 'text', text: echo });
  const { r } = await send('불펜 60구 던지자마자 팔꿈치가 찌릿했어', main, false);
  check(replyOf(r) === echo, `${c.label}: 아픈 말 되짚기 답을 바꾸지 않고 저장 — '${replyOf(r)}'`);
  check((cardsOf(r) ?? []).length === 1 && cardsOf(r)?.[0]?.tool === 'open_screen', `${c.label}: 아픈 말 되짚기 답의 체크인 카드가 남음`);
  samples.push({ tag: 'mock-provider', combo: c.label, scenario: '아픈 말 되짚기 + 체크인 카드(가짜 제공자)', said: '불펜 60구 던지자마자 팔꿈치가 찌릿했어', saved: replyOf(r) });
}

/* 8) 반대 말투의 옛 기록이 있는 주제 → 설정 저장 → 같은 주제의 다음 마디 → 코치 바꾸기 → 주제 · 메인 */
{
  const start = V.combo('kang', 'polite', true);
  const id = await seedAthlete();
  await saveStyle(start, '주제 옛 기록');
  const topic = randomUUID();
  provider.reset();
  provider.queue({ kind: 'text', text: '바쁜 주라면 하루를 줄이는 카드를 낼 수 있어요.' }, { kind: 'text', text: '먼저 체크인을 남겨 주세요.' });
  await send('이번 주 너무 바빠', topic, true);
  await send('그럼 뭐부터 해요?', topic, false);
  const toCasual = await A.setCoachStyle({ speech: { coach: 'kang', value: 'casual' } });
  check('ok' in toCasual && toCasual.ok && toCasual.style.speech.kang === 'casual', '주제 옛 기록: 반말로 바꾸기 저장 확인');
  provider.reset();
  provider.queue({ kind: 'text', text: '가짜 제공자 답.' });
  await send(SAID, topic, false);
  check(provider.requests.length === 1, `주제 옛 기록 + 반말 저장 뒤 첫 마디: 요청 하나 — ${provider.requests.length}`);
  const body = provider.requests[0]?.body;
  if (body) {
    const hist = JSON.stringify(body.messages.slice(0, -1));
    check(hist.includes('바쁜 주라면 하루를 줄이는 카드를 낼 수 있어요.') && hist.includes('먼저 체크인을 남겨 주세요.'), '주제 옛 기록: 앞 존댓말 답을 고치지 않고 자료로 보냄');
    for (const [what, ok] of V.voiceChecks(body, V.combo('kang', 'casual', true))) check(ok, `주제 옛 기록 + 반말 저장 뒤 첫 마디: ${what}`);
  }
  const toPark = await A.setCoachStyle({ coach: 'park' });
  check('ok' in toPark && toPark.ok && toPark.style.coach === 'park' && !toPark.style.strong, '코치 바꾸기 저장 확인(박응원 · 강한 표현은 김강단만)');
  provider.reset();
  provider.queue({ kind: 'text', text: '가짜 제공자 답.' }, { kind: 'text', text: '가짜 제공자 답.' });
  await send('오늘 뭐 할까', topic, false);
  await send('오늘 뭐 할까', await mainOf(), false);
  check(provider.requests.length === 2, `코치 바꾼 뒤 주제 · 메인 마디: 요청 둘 — ${provider.requests.length}`);
  const [inTopic, inMain] = provider.requests.map((x) => x.body);
  for (const [b, where] of [[inTopic, '주제'], [inMain, '메인']] as const)
    if (b) for (const [what, ok] of V.voiceChecks(b, V.combo('park', 'polite'))) check(ok, `코치 바꾼 뒤 ${where} 첫 마디(박응원 · 박응원의 저장 말투 존댓말): ${what}`);
  check(JSON.parse((await styleJson(id)) || '{}').speech?.kang === 'casual', '코치를 바꿔도 김강단의 말투 저장값은 그대로');
}

/* 9) 마디 도중에 설정을 바꾸면 — 그 마디의 모든 되돌기는 시작한 스냅숏, 바꾼 값은 다음 보내기부터 */
{
  const c = V.combo('kang', 'casual', true);
  await seedAthlete();
  await saveStyle(c, '마디 도중 설정');
  const main = await mainOf();
  provider.reset();
  let changed: Awaited<ReturnType<typeof A.setCoachStyle>> | null = null;
  provider.queue(
    {
      kind: 'tool',
      name: 'open_screen',
      input: { screen: 'checkin' },
      before: async () => {
        changed = await A.setCoachStyle({ coach: 'choi' });
      },
    },
    { kind: 'text', text: '가짜 제공자 답.' }
  );
  await send(SAID, main, false);
  const ch = changed as Awaited<ReturnType<typeof A.setCoachStyle>> | null;
  check(ch != null && 'ok' in ch && ch.ok && ch.style.coach === 'choi', '마디 도중 설정: 되돌기 사이에 최분석으로 바꾸기 저장 확인');
  const [r1, r2] = provider.requests.map((x) => x.body);
  check(r1 && r2 && JSON.stringify(r1.system) === JSON.stringify(r2.system), '마디 도중 설정: 그 마디의 두 되돌기 system 이 같음');
  if (r2) for (const [what, ok] of V.voiceChecks(r2, c)) check(ok, `마디 도중 설정: 둘째 되돌기도 시작한 설정(김강단 반말 강함): ${what}`);
  provider.reset();
  provider.queue({ kind: 'text', text: '가짜 제공자 답.' });
  await send('그다음은?', main, false);
  check(provider.requests.length === 1, `마디 도중 설정: 다음 보내기 요청 하나 — ${provider.requests.length}`);
  const next = provider.requests[0]?.body;
  if (next) for (const [what, ok] of V.voiceChecks(next, V.combo('choi', 'polite'))) check(ok, `마디 도중 설정: 다음 보내기는 바뀐 설정(최분석 존댓말): ${what}`);
}

/* 10) 의욕 없음 · 자기 비난 · 기록 적음 · 쉬는 날 · 사실 질문 — 말투 덩이는 말 내용과 상관없이 같은 스냅숏, 맥락은 그 상황 그대로 */
for (const c of [V.combo('kang', 'casual', true), V.combo('kang', 'polite', true), V.combo('park', 'polite'), V.combo('choi', 'casual')]) {
  const scenarios: [string, string, { restToday?: boolean }][] = [
    ['의욕 없음', '오늘 운동하기 너무 싫다', {}],
    ['자기 비난', '어제 불펜 완전 망했어. 난 왜 이럴까', {}],
    ['기록 적음', '요즘 나 어때?', {}],
    ['쉬는 날', '오늘 쉬는 날인데 그래도 운동해도 돼?', { restToday: true }],
    ['사실 질문', '체인지업 그립은 어떻게 잡아?', {}],
  ];
  const systems = new Set<string>();
  for (const [name, text, opts] of scenarios) {
    await seedAthlete(opts);
    await saveStyle(c, `${c.label} ${name}`);
    const main = await mainOf();
    provider.reset();
    provider.queue({ kind: 'text', text: '가짜 제공자 답.' });
    await send(text, main, false);
    check(provider.requests.length === 1, `${c.label} ${name}: 요청 하나(말투 때문에 다시 부르지 않음) — ${provider.requests.length}`);
    const b = provider.requests[0]?.body;
    if (!b) continue;
    systems.add(JSON.stringify(b.system));
    for (const [what, ok] of V.voiceChecks(b, c)) check(ok, `${c.label} ${name}: ${what}`);
    check(userText(b).endsWith(`[사용자 말]\n${text}`), `${c.label} ${name}: 사용자 말이 그대로 실림`);
    if (opts.restToday) check(userText(b).split('\n').some((l) => l.startsWith(`- ${today}`) && l.includes('쉬기')), `${c.label} 쉬는 날: 오늘이 쉬는 날이라는 맥락이 실림`);
  }
  check(systems.size === 1, `${c.label}: 다섯 상황 모두 같은 system(말투는 말 내용으로 바뀌지 않음) — ${systems.size}가지`);
}

if (process.env.COACH_FIRST_REPLY_SAMPLES) writeFileSync(process.env.COACH_FIRST_REPLY_SAMPLES, samples.map((x) => JSON.stringify(x)).join('\n') + '\n');
await db.$disconnect();
await server.stop();
await pg.close();
await provider.close();
finish('coach first reply send path', 'real server actions on isolated PGlite + mock provider — not model verification');
