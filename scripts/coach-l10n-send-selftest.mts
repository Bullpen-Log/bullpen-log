/**
 * 코치 언어 · AI 동의 · 건강정보 — 실제 서버 동작 길(2026-12-11, docs/work-orders/coach-final-dec11.md 2 · 4절과 동의 감사).
 * app/actions/coach-chat.ts 를 그대로 부른다 — 격리된 PGlite DB(지어낸 계정) + 가짜 Anthropic 서버(scripts/coach-first-reply-mock-provider.mts).
 * 앱 언어는 실제 요청처럼 머리글 x-bp-lang 으로 넣는다(Next 의 요청 저장소에 머리글을 담아 서버 동작을 부른다).
 * 운영 DB · 실제 AI 에 닿지 않는다: DB · 제공자 주소가 127.0.0.1 이 아니면 시작하지 않는다. 가짜 제공자의 답은 모델 검증이 아니다.
 *
 * 다루는 것:
 * 1) 언어 정하기 — 앱 언어 > 계정에 남긴 언어 > 한국어, 지원하지 않는 언어는 무시, 앱 언어를 계정에 남김(코치를 열 때 · 보낼 때만)
 * 2) 세 언어 × 네 코치(김강단 거친 코칭 포함) 첫 마디 — 계정 덩이는 그 언어의 규칙 글, 나머지 요청(공통 글 · 도구 · 맥락 · 사용자 말)은 언어와 상관없이 같다
 * 3) 정해진 답(거절 · 실패)이 그 언어 · 저장된 말투로, 다시 보낼 수 있는 실패는 앱이 직접 다시 묻는다
 * 4) 공 수 안전장치가 영어 · 일본어 답도 막고 그 언어 문장으로 바꾼다
 * 5) 욕이 섞인 답 — 한 번 다시 쓰게 하고, 그래도 있으면 정해진 답(욕은 저장되지 않는다)
 * 6) AI 동의 — 끄면 다음 보내기부터 모델을 부르지 않음, 다시 묻기 전에 끈 것을 보면 더 보내지 않음, 옛 판 동의는 막힘, 동의 기록에 보여 준 언어
 * 7) 건강 동의가 없으면 도구 거절 글 · 오늘 운동 줄에 통증 · 재활 까닭이 실리지 않는다(같은 상태의 건강 동의 계정과 견줘 막기 자체는 그대로)
 * 8) 동의 글과 실제로 보내는 것 — 메모 · 일정 제목 · 이름 · 이메일 · 계정 번호는 어느 요청에도 없고, 동의 글에 적은 것(입력한 말 원문 · 등판 답 · 일정 시각)은 실림
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-l10n-send-selftest.mts
 */
import { execSync } from 'node:child_process';
import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { AsyncLocalStorage } from 'node:async_hooks';
import { startMockProvider, routeSdkToMock, type MockBody } from './coach-first-reply-mock-provider.mts';

/* Next 서버가 켜질 때 하는 일 — 요청 저장소(머리글)를 쓰려면 서버 코드를 불러오기 전에 둔다(없으면 Next 의 저장소가 가짜라 머리글을 못 담는다) */
(globalThis as Record<string, unknown>).AsyncLocalStorage = AsyncLocalStorage;

const FAKE_DB = 'postgresql://none@127.0.0.1:1/none';
process.env.DATABASE_URL = FAKE_DB;
process.env.DIRECT_URL = FAKE_DB;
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
const { COACH_AI_CONSENT_V, coachAiConsentCopy } = await import('@/lib/coach/ai-consent');
const { aiBlockText } = await import('@/lib/coach/ai-gate');
const { copyOf } = await import('@/lib/coach/server-copy');
const { HEALTH_CONSENT } = await import('@/lib/health-consent');
const { workUnitAsyncStorage } = await import('next/dist/server/app-render/work-unit-async-storage.external');
const { check, finish } = V.makeChecker();

type Locale = 'ko' | 'en' | 'ja';
const HANGUL = /[가-힣]/;
/** 앱이 보낸 요청처럼 — 머리글 x-bp-lang 을 담아 서버 동작을 부른다(null 이면 머리글 없는 옛 앱) */
function inLang<T>(lang: string | null, fn: () => Promise<T>): Promise<T> {
  if (lang == null) return fn();
  return workUnitAsyncStorage.run({ type: 'request', headers: new Headers({ 'x-bp-lang': lang }) } as never, fn) as Promise<T>;
}

/* ─── 지어낸 계정 ─── */
const today = toDateKey(appNow());
const monday = shiftDateKey(today, -weekdayOf(today));
let seq = 0;
type Seed = {
  health?: boolean;
  /** coachAi 동의 판 — null 이면 동의 없음 */
  aiVersion?: string | null;
  checkin?: { shoulder: string; elbow: string; condition: number; sleepQuality: number; throwPlan: string | null } | null;
  /** 메모 · 일정 제목 같은 보내지 않는 칸에 표시 글을 넣는다 */
  secrets?: boolean;
};
async function seedAthlete(o: Seed = {}): Promise<string> {
  seq += 1;
  const id = `l10n-athlete-${seq}`;
  await db.user.create({ data: { id, email: `secret-mail-${seq}@test.invalid`, password: 'x', nickname: `SECRET-NICK-${seq}`, birthDate: new Date('2000-03-01T00:00:00Z') } });
  await db.entitlement.create({ data: { userId: id, product: 'coach', source: 'test', startsAt: new Date(Date.now() - 86_400_000) } });
  const aiVersion = o.aiVersion === undefined ? `${COACH_AI_CONSENT_V}/ko` : o.aiVersion;
  if (aiVersion) await db.analysisConsent.create({ data: { userId: id, purpose: 'coachAi', version: aiVersion, source: 'test' } });
  if (o.health !== false) await db.analysisConsent.create({ data: { userId: id, purpose: 'health', version: HEALTH_CONSENT.version, source: 'test' } });
  await db.coachProfile.create({ data: { userId: id, status: 'active', answers: { priority: 'velocity', role: 'starter' } } });
  const slots = Array.from({ length: 7 }, (_, i) => ({
    date: shiftDateKey(monday, i),
    items: [{ kind: 'train', fence: { minutes: 60, heavyLower: false, light: false } }],
    reasons: [],
    owner: 'coach',
    rule: 'none',
    rank: 'none',
  }));
  await db.coachWeek.create({ data: { userId: id, weekStart: dbDate(monday), slots, fingerprint: 'test' } });
  if (o.checkin)
    await db.dailyCheckin.create({
      data: {
        userId: id,
        date: dbDate(today),
        shoulder: o.checkin.shoulder,
        elbow: o.checkin.elbow,
        condition: o.checkin.condition,
        sleep: '보통',
        sleepQuality: o.checkin.sleepQuality,
        preferredParts: [],
        throwPlan: o.checkin.throwPlan,
        note: o.secrets ? `SECRET-CHECKIN-NOTE-${seq}` : null,
      },
    });
  if (o.secrets) {
    await db.pitchLog.create({ data: { userId: id, date: dbDate(shiftDateKey(today, -1)), sessionType: '불펜', pitchCount: 30, intensity: 6, memo: `SECRET-PITCH-MEMO-${seq} 어깨 통증`, videoPaths: [] } });
    await db.calendarEvent.create({ data: { userId: id, date: dbDate(shiftDateKey(today, 1)), title: `SECRET-EVENT-TITLE-${seq} 연습경기`, time: '18:30', memo: `SECRET-EVENT-MEMO-${seq}` } });
  }
  (globalThis as Record<string, unknown>).__coachFirstReplyUser = await db.user.findUnique({ where: { id } });
  return id;
}
const savedLocale = async (id: string) => {
  const p = await db.coachProfile.findUnique({ where: { userId: id }, select: { notify: true } });
  const n = p?.notify as { locale?: unknown } | null | undefined;
  return n?.locale ?? null;
};
async function mainOf(lang: string | null): Promise<string> {
  const r = await inLang(lang, () => A.loadCoachThreads());
  if (!r.ok) throw new Error(r.error);
  return r.mainId;
}
type SendResult = Awaited<ReturnType<typeof A.sendCoachMessage>>;
const send = (lang: string | null, text: string, threadId: string, newThread = false, requestId = randomUUID()) =>
  inLang(lang, () => A.sendCoachMessage(text, null, { threadId, requestId, newThread }));
const replyOf = (r: SendResult) => ('reply' in r ? r.reply : null);
const blockedOf = (r: SendResult) => ('blocked' in r ? r.blocked : null);
const userText = (b: MockBody) => {
  const c = b.messages[b.messages.length - 1]?.content;
  return typeof c === 'string' ? c : JSON.stringify(c);
};
const firstUserTurn = (b: MockBody) => {
  const m = [...b.messages].reverse().find((x) => x.role === 'user' && typeof x.content === 'string');
  return typeof m?.content === 'string' ? m.content : '';
};
const lastToolResult = (b: MockBody) => {
  const c = b.messages[b.messages.length - 1]?.content;
  return Array.isArray(c) ? (c as { type: string; content?: string; is_error?: boolean }[]).find((x) => x.type === 'tool_result') : undefined;
};
async function saveStyle(lang: string | null, patches: unknown[], label: string) {
  for (const p of patches) {
    const r = await inLang(lang, () => A.setCoachStyle(p));
    check('ok' in r && r.ok, `${label}: 설정 저장 ${JSON.stringify(p)}`);
  }
}
const coachMsgs = (id: string) => db.coachMessage.findMany({ where: { userId: id, role: 'coach' }, select: { text: true }, orderBy: { createdAt: 'asc' } });

/* ─── 1) 언어 정하기 · 계정에 남기기 ─── */
{
  const id = await seedAthlete();
  const en = await inLang('en-US', () => A.loadCoachThreads());
  check(en.ok, '언어: 영어 앱으로 코치 열기');
  if (en.ok) {
    check(en.style.locale === 'en' && en.style.name === 'Sinker AI Coach', `언어: 영어 앱 — 코치 이름 · 언어 '${en.style.name}' ${en.style.locale}`);
    check(en.consent.version === COACH_AI_CONSENT_V && !HANGUL.test(en.consent.title + en.consent.items + en.consent.notSent + en.consent.retention + en.consent.refusal), '언어: 영어 앱 — 동의 글이 영어(판은 하나)');
    const main = en.threads.find((t) => t.main);
    check(main?.title === 'Main chat', `언어: 영어 앱 — 메인 대화 이름 '${main?.title}'`);
    check(en.block === null, '언어: 동의한 계정은 막힘 글 없음');
  }
  check((await savedLocale(id)) === 'en', '언어: 코치를 연 앱의 언어를 계정에 남김(앱 밖 알림 글용)');
  const old = await inLang(null, () => A.loadCoachThreads());
  check(old.ok && old.style.locale === 'en', '언어: 머리글 없는 옛 앱은 계정에 남긴 언어');
  const jaStyle = await inLang('ja-JP', () => A.loadCoachStyle());
  check(jaStyle.ok && jaStyle.style.locale === 'ja' && jaStyle.coaches.find((c) => c.id === 'kang')?.name === '佐藤 毅' && jaStyle.coaches.find((c) => c.id === 'kang')?.reading === 'さとう つよし', '언어: 일본어 앱 — 코치 고르기 이름 · 읽기');
  check((await savedLocale(id)) === 'en', '언어: 설정 읽기는 계정 언어를 바꾸지 않음(코치를 열 때 · 보낼 때만 남긴다)');
  await inLang('ja', () => A.loadCoachThreads());
  /* 결정 D26 — 계정 알림 언어는 하나: 다른 언어 기기에서 연다고 바뀌지 않는다(알림 설정을 저장할 때만 바뀐다) */
  check((await savedLocale(id)) === 'en', '언어: 일본어 앱으로 코치를 열어도 계정 알림 언어는 그대로(D26)');
  const fr = await inLang('fr-FR', () => A.loadCoachThreads());
  check(fr.ok && fr.style.locale === 'en' && (await savedLocale(id)) === 'en', '언어: 지원하지 않는 앱 언어는 무시하고 남긴 언어');
  const empty = await inLang(null, () => A.sendCoachMessage('   ', null, { threadId: randomUUID(), requestId: randomUUID(), newThread: true }));
  check('error' in empty && empty.error === copyOf('emptyText', 'en'), `언어: 옛 앱의 오류 글도 남긴 언어 — '${'error' in empty ? empty.error : ''}'`);
  const kid = await seedAthlete();
  const ko = await inLang(null, () => A.loadCoachThreads());
  check(ko.ok && ko.style.locale === 'ko' && ko.style.name === 'AI 코치' && (await savedLocale(kid)) === null, '언어: 앱 언어 · 남긴 언어 모두 없으면 한국어(남기지 않음)');
  if (ko.ok) {
    const statements = [ko.consent.when, ko.consent.items, ko.consent.notSent, ko.consent.purpose, ko.consent.retention, ko.consent.refusal].join(' ');
    check(!/요\./.test(statements), '언어: 한국어 동의 글은 격식체(질문이 아닌 문장에 ~요 없음)');
  }
}

/* ─── 2) 세 언어 × 열 가지 조합(+ 김강단 거친 코칭 둘) 새 메인 첫 마디 — 계정 덩이만 다르다 ─── */
type FirstCombo = { label: string; patches: unknown[]; coach: 'ai' | 'kang' | 'park' | 'choi'; strength: 'normal' | 'firm' | 'tough' };
const COMBOS: FirstCombo[] = [
  ...V.TEN.map((c) => ({ label: c.label, patches: c.patches as unknown[], coach: c.coach as FirstCombo['coach'], strength: (c.strong ? 'firm' : 'normal') as FirstCombo['strength'] })),
  ...(['polite', 'casual'] as const).map((speech) => ({
    label: `kang/${speech}/tough`,
    patches: [{ coach: 'kang' }, { speech: { coach: 'kang', value: speech } }, { kangTough: true, toughAck: S.TOUGH_WARNING_V }] as unknown[],
    coach: 'kang' as const,
    strength: 'tough' as const,
  })),
];
const LOCALES: Locale[] = ['ko', 'en', 'ja'];
const SAID = '오늘은 코어랑 회복 위주로 하고 싶어';
const sameExceptRule = (a: MockBody, b: MockBody) => JSON.stringify({ ...a, system: a.system.slice(0, 1) }) === JSON.stringify({ ...b, system: b.system.slice(0, 1) });
for (const c of COMBOS) {
  const bodies: Partial<Record<Locale, MockBody>> = {};
  for (const loc of LOCALES) {
    const id = await seedAthlete();
    await saveStyle(loc, c.patches, `${c.label} · ${loc}`);
    const view = await inLang(loc, () => A.loadCoachStyle());
    check(view.ok && view.style.coach === c.coach && view.style.strength === c.strength && view.style.kangTough === (c.strength === 'tough'), `${c.label} · ${loc}: 저장한 설정이 보기에 그대로(세기 ${view.ok ? view.style.strength : '-'})`);
    const main = await mainOf(loc);
    provider.reset();
    provider.queue({ kind: 'text', text: 'mock reply.' });
    const r = await send(loc, SAID, main);
    check(replyOf(r) === 'mock reply.' && provider.requests.length === 1, `${c.label} · ${loc}: 첫 마디 저장 · 요청 하나(말투 · 언어 때문에 다시 부르지 않음)`);
    const body = provider.requests[0]?.body;
    if (!body) continue;
    bodies[loc] = body;
    const styleNow = S.readCoachStyle((await db.coachProfile.findUnique({ where: { userId: id }, select: { style: true } }))?.style);
    check(body.system[1]?.text === S.styleRule(styleNow, loc), `${c.label} · ${loc}: 계정 덩이 = 저장된 설정 · 이 마디 언어의 규칙 글`);
    if (loc === 'en') check(/reply only in US English/.test(body.system[1]?.text ?? ''), `${c.label} · en: 답 언어 영어 지시`);
    if (loc === 'ja') check(/返信は日本語のみ/.test(body.system[1]?.text ?? ''), `${c.label} · ja: 답 언어 일본어 지시`);
    if (loc === 'ko') check(/답은 한국어로만/.test(body.system[1]?.text ?? ''), `${c.label} · ko: 답 언어 한국어 지시`);
    if (loc === 'ko' && c.strength !== 'tough') {
      const vc = V.TEN.find((x) => x.label === c.label);
      if (vc) for (const [what, ok] of V.voiceChecks(body, vc)) check(ok, `${c.label} · ko 첫 마디: ${what}`);
    }
    check(userText(body).endsWith(`[사용자 말]\n${SAID}`), `${c.label} · ${loc}: 사용자 말 원문이 그대로 실림(동의 글: 입력한 메시지 원문)`);
  }
  const [ko, en, ja] = [bodies.ko, bodies.en, bodies.ja];
  if (ko && en && ja) {
    check(sameExceptRule(ko, en) && sameExceptRule(ko, ja), `${c.label}: 세 언어 요청이 계정 덩이 말고는 같음(공통 글 · 도구 · 맥락 · 사용자 말 — 할 수 있는 일이 언어와 상관없다)`);
    check(ko.system[1]?.text !== en.system[1]?.text && en.system[1]?.text !== ja.system[1]?.text, `${c.label}: 계정 덩이는 언어마다 다름`);
  }
}
/* 네 코치가 같은 도구 · 같은 공통 글을 받는다(전문 분야는 강조만 바꾼다 — 할 수 있는 일은 같다) */
{
  const toolsOf = (b: MockBody) => JSON.stringify(b.tools ?? []);
  const base: MockBody[] = [];
  for (const coach of ['ai', 'kang', 'park', 'choi'] as const) {
    await seedAthlete();
    if (coach !== 'ai') await saveStyle('en', [{ coach }], `도구 같음 · ${coach}`);
    const main = await mainOf('en');
    provider.reset();
    provider.queue({ kind: 'text', text: 'mock reply.' });
    await send('en', SAID, main);
    if (provider.requests[0]) base.push(provider.requests[0].body);
  }
  check(base.length === 4 && base.every((b) => toolsOf(b) === toolsOf(base[0]) && b.system[0]?.text === base[0].system[0]?.text && (b.tools?.length ?? 0) > 10), `네 코치: 같은 도구 목록 · 같은 공통 글(도구 ${base[0]?.tools?.length ?? 0}개)`);
}

/* ─── 3) 정해진 답 · 다시 묻기 ─── */
const FALLBACK: Record<Locale, Record<'polite' | 'casual', Record<'refusal' | 'other', string>>> = {
  ko: {
    polite: { refusal: '그 이야기는 도와드리기 어려워요. 훈련이나 기록 이야기를 해 주세요.', other: '지금은 답하기 어려워요. 단추로는 계속 바꿀 수 있어요.' },
    casual: { refusal: '그 이야기는 도와주기 어려워. 훈련이나 기록 이야기를 해 줘.', other: '지금은 답하기 어려워. 단추로는 계속 바꿀 수 있어.' },
  },
  en: {
    polite: { refusal: 'I can’t help with that topic. Let’s talk about your training or records.', other: 'I can’t answer right now. You can still make changes with the buttons.' },
    casual: { refusal: 'I can’t help with that one. Let’s talk training or your records.', other: 'Can’t answer right now. You can still change things with the buttons.' },
  },
  ja: {
    polite: { refusal: 'その話題はお手伝いできません。トレーニングや記録の話をしてください。', other: '今は回答できません。ボタンからの変更は引き続きできます。' },
    casual: { refusal: 'その話は手伝えないんだ。トレーニングや記録の話をしよう。', other: '今は答えられない。ボタンからの変更はそのままできるよ。' },
  },
};
for (const loc of LOCALES) {
  for (const speech of ['polite', 'casual'] as const) {
    await seedAthlete();
    if (speech === 'casual') await saveStyle(loc, [{ speech: { coach: 'ai', value: 'casual' } }], `정해진 답 · ${loc} · ${speech}`);
    const main = await mainOf(loc);
    provider.reset();
    provider.queue({ kind: 'refusal' });
    const refused = await send(loc, SAID, main);
    check(replyOf(refused) === FALLBACK[loc][speech].refusal, `정해진 답 · ${loc} · ${speech}: 거절 — '${replyOf(refused)}'`);
    provider.reset();
    provider.queue({ kind: 'status', code: 400 });
    const failed = await send(loc, SAID, main);
    /* 답하지 못한 실패는 코치 말로 저장하지 않고 이 마디의 언어로 따로 알린다(2026-12-11 감사 13) */
    check(blockedOf(failed) === copyOf('aiOutage', loc) && !replyOf(failed) && provider.requests.length === 1, `정해진 답 · ${loc} · ${speech}: 다시 보낼 수 없는 실패(400)는 한 번만 · 저장 없이 알림 — '${blockedOf(failed)}' (${provider.requests.length})`);
  }
}
{
  await seedAthlete();
  const main = await mainOf('en');
  provider.reset();
  provider.queue({ kind: 'status', code: 529 }, { kind: 'text', text: 'Recovered reply.' });
  const r = await send('en', SAID, main);
  check(replyOf(r) === 'Recovered reply.' && provider.requests.length === 2, `다시 묻기: 과부하(529) 뒤 앱이 한 번 더 물어 답을 받음 (${provider.requests.length})`);
  provider.reset();
  provider.queue({ kind: 'status', code: 500 }, { kind: 'status', code: 503 }, { kind: 'status', code: 529 }, { kind: 'text', text: 'never reached.' });
  const r2 = await send('en', SAID, main);
  check(blockedOf(r2) === copyOf('aiOutage', 'en') && !replyOf(r2) && provider.requests.length === 3, `다시 묻기: 다시 보낼 수 있는 실패도 세 번까지(처음 + 두 번) 뒤 저장 없이 알림 (${provider.requests.length})`);
  check(provider.pending() === 1, '다시 묻기: 네 번째는 보내지 않음');
}

/* ─── 4) 공 수 안전장치 — 영어 · 일본어 답 ─── */
for (const [loc, risky] of [
  ['en', 'You can throw up to 200 pitches today.'],
  ['en', 'Go ahead and throw 200 pitches in your bullpen today.'],
  ['ja', '今日は200球まで投げてください。'],
  ['ja', '今日は200球投げよう。'],
] as const) {
  await seedAthlete();
  const main = await mainOf(loc);
  provider.reset();
  provider.queue({ kind: 'text', text: risky });
  const r = await send(loc, 'How many can I throw today?', main);
  const t = replyOf(r) ?? '';
  check(t !== risky && !t.includes('200') && !HANGUL.test(t), `공 수 안전장치 · ${loc}: 넘는 공 수를 막고 그 언어 문장으로 — '${risky}' → '${t}'`);
}
for (const [loc, fine] of [
  ['en', 'You threw 95 pitches yesterday, so let’s keep today light.'],
  ['en', 'Pro starters usually throw about 100 pitches per game.'],
  ['ja', '昨日は95球投げたので、今日は軽めにしましょう。'],
] as const) {
  await seedAthlete();
  const main = await mainOf(loc);
  provider.reset();
  provider.queue({ kind: 'text', text: fine });
  const r = await send(loc, 'How was my week?', main);
  check(replyOf(r) === fine, `공 수 안전장치 · ${loc}: 지난 기록 · 일반 지식은 그대로 — '${replyOf(r)}'`);
}

/* ─── 5) 욕이 섞인 답 ─── */
{
  const id = await seedAthlete();
  await saveStyle('en', [{ coach: 'kang' }, { speech: { coach: 'kang', value: 'casual' } }, { kangTough: true, toughAck: S.TOUGH_WARNING_V }], '욕 · en');
  const main = await mainOf('en');
  provider.reset();
  provider.queue({ kind: 'text', text: 'Cut the crap and start the first drill.' }, { kind: 'text', text: 'Cut the excuses. Start the first drill now.' });
  const r = await send('en', 'I do not feel like training.', main);
  check(replyOf(r) === 'Cut the excuses. Start the first drill now.' && provider.requests.length === 2, `욕: 한 번 다시 쓰게 해 욕 없는 답을 저장 (${provider.requests.length})`);
  const second = provider.requests[1]?.body;
  check(!!second && /욕이나 욕처럼 들리는 말/.test(userText(second)) && JSON.stringify(second.system) === JSON.stringify(provider.requests[0]?.body.system), '욕: 다시 쓰기 요청은 같은 계정 덩이 + 고쳐 쓰라는 앱 글');
  provider.reset();
  provider.queue({ kind: 'text', text: 'Damn it, start now.' }, { kind: 'text', text: 'Shit, start now.' });
  const r2 = await send('en', 'Still do not feel like it.', main);
  check(replyOf(r2) === FALLBACK.en.casual.other && provider.requests.length === 2, `욕: 다시 써도 욕이면 정해진 답 — '${replyOf(r2)}'`);
  const all = (await coachMsgs(id)).map((m) => m.text).join('\n');
  check(!/crap|damn|shit/i.test(all), '욕: 욕이 든 답은 저장되지 않음');
}

/* ─── 6) AI 동의 ─── */
{
  const id = await seedAthlete();
  const main = await mainOf('ja');
  await inLang('ja', () => A.revokeCoachAi());
  provider.reset();
  const r = await send('ja', SAID, main, true);
  check(blockedOf(r) === aiBlockText('consent', 'ja') && provider.requests.length === 0, `동의: 끈 뒤 보내기는 모델을 부르지 않고 그 언어의 막힘 글 — '${blockedOf(r)}'`);
  const back = await inLang('ja', () => A.agreeCoachAi(COACH_AI_CONSENT_V, 'ja'));
  check('ok' in back, '동의: 지금 판으로 다시 동의');
  const rows = await db.analysisConsent.findMany({ where: { userId: id, purpose: 'coachAi', revokedAt: null }, select: { version: true } });
  check(rows.length === 1 && rows[0].version === `${COACH_AI_CONSENT_V}/ja`, `동의: 기록에 판과 보여 준 언어 — ${JSON.stringify(rows)}`);
  const twice = await inLang('ja', () => A.agreeCoachAi(COACH_AI_CONSENT_V, 'ja'));
  check('ok' in twice && (await db.analysisConsent.count({ where: { userId: id, purpose: 'coachAi', revokedAt: null } })) === 1, '동의: 두 번 눌러도 기록 하나');
}
{
  await seedAthlete({ aiVersion: null });
  const oldShown = await inLang('en', () => A.agreeCoachAi('2026-11-27'));
  check('error' in oldShown && oldShown.error === copyOf('consentChanged', 'en'), `동의: 옛 판으로 동의하면 다시 읽으라고 — '${'error' in oldShown ? oldShown.error : ''}'`);
  const fromOldApp = await inLang('en', () => A.agreeCoachAi(COACH_AI_CONSENT_V));
  check('ok' in fromOldApp, '동의: 보여 준 언어를 안 넘기는 앱도 동의됨');
  const u = (globalThis as { __coachFirstReplyUser?: { id: string } }).__coachFirstReplyUser!;
  const row = await db.analysisConsent.findFirst({ where: { userId: u.id, purpose: 'coachAi' }, select: { version: true } });
  check(row?.version === `${COACH_AI_CONSENT_V}/en`, `동의: 그때는 요청 언어를 남김 — ${row?.version}`);
  await inLang('en', () => A.revokeCoachAi());
  const odd = await inLang('ja', () => A.agreeCoachAi(COACH_AI_CONSENT_V, 'xx'));
  const oddRow = await db.analysisConsent.findFirst({ where: { userId: u.id, purpose: 'coachAi', revokedAt: null }, select: { version: true } });
  check('ok' in odd && oddRow?.version === `${COACH_AI_CONSENT_V}/ja`, `동의: 모르는 언어 값을 보내면 요청 언어를 남김 — ${oddRow?.version}`);
}
{
  await seedAthlete({ aiVersion: '2026-11-27' });
  const view = await inLang('ko', () => A.loadCoachThreads());
  check(view.ok && view.consented === false && view.consent.version === COACH_AI_CONSENT_V, '동의: 옛 판(2026-11-27) 동의는 지금 판이 아님 — 다시 동의 화면');
  const main = view.ok ? view.mainId : randomUUID();
  provider.reset();
  const r = await send('ko', SAID, main);
  check(blockedOf(r) === aiBlockText('consent', 'ko') && provider.requests.length === 0, '동의: 옛 판 동의로는 모델을 부르지 않음');
}
{
  const id = await seedAthlete();
  const main = await mainOf('en');
  provider.reset();
  provider.queue({ kind: 'status', code: 529, before: () => inLang('en', () => A.revokeCoachAi()).then(() => undefined) }, { kind: 'text', text: 'must not be sent.' });
  const r = await send('en', SAID, main);
  check(provider.requests.length === 1, `동의: 첫 요청이 실패한 사이 AI 를 끄면 다시 묻지 않음 — 요청 ${provider.requests.length}`);
  check(blockedOf(r) === copyOf('consentMoved', 'en'), `동의: 그 마디는 저장 없이 동의가 바뀌었다는 글 — '${blockedOf(r)}'`);
  check((await db.coachMessage.count({ where: { userId: id } })) === 0, '동의: 끈 뒤에는 그 마디를 저장하지 않음');
}

{
  const id = await seedAthlete();
  const main = await mainOf('ko');
  provider.reset();
  provider.queue({ kind: 'tool', name: 'read_settings', input: {}, before: () => inLang('ko', () => A.revokeCoachAi()).then(() => undefined) }, { kind: 'text', text: '보내지면 안 되는 답.' });
  const r = await send('ko', SAID, main);
  check(provider.requests.length === 1, `동의: 도구 되돌기 중에 AI 를 끄면 다음 되돌기를 보내지 않음 — 요청 ${provider.requests.length}`);
  check(blockedOf(r) === copyOf('consentMoved', 'ko') && (await db.coachMessage.count({ where: { userId: id } })) === 0, '동의: 그 마디는 저장 없이 동의가 바뀌었다는 글(한국어 격식체)');
}

/* ─── 7) 건강 동의가 없으면 까닭이 실리지 않는다 ─── */
{
  const PAIN = { shoulder: '통증', elbow: '정상', condition: 3, sleepQuality: 2, throwPlan: '오늘 불펜' };
  const tool = { kind: 'tool' as const, name: 'change_today', input: { kind: 'harder', focus: null, workout: null, exercise: null, with: null } };
  const results: Record<'with' | 'without', { tool: string; context: string }> = { with: { tool: '', context: '' }, without: { tool: '', context: '' } };
  for (const which of ['with', 'without'] as const) {
    await seedAthlete({ health: which === 'with', checkin: PAIN });
    const main = await mainOf('en');
    provider.reset();
    provider.queue(tool, { kind: 'text', text: 'mock reply.' });
    await send('en', 'Can I do more today?', main);
    const second = provider.requests[1]?.body;
    results[which] = { tool: second ? (lastToolResult(second)?.content ?? '') : '', context: provider.requests[0] ? firstUserTurn(provider.requests[0].body) : '' };
  }
  check(/카드를 못 만들었어요/.test(results.with.tool) && /통증|재활|컨디션|몸 상태|체크인/.test(results.with.tool), `건강: 동의 계정은 늘리기를 막고 까닭을 앎(전제) — '${results.with.tool}'`);
  check(/카드를 못 만들었어요/.test(results.without.tool), `건강: 동의 없는 계정도 늘리기는 그대로 막힘 — '${results.without.tool}'`);
  check(!/통증|재활|컨디션|몸 상태/.test(results.without.tool), `건강: 동의 없으면 거절 글에 까닭 없음 — '${results.without.tool}'`);
  const ctx = results.without.context.split('[사용자 말]')[0];
  check(ctx.length > 0 && !/통증|재활|멈춤/.test(ctx), '건강: 동의 없는 계정의 맥락에 통증 · 재활 · 멈춤이 없음');
  check(/signals: /.test(ctx) && !/signals: \[?condition/.test(ctx), '건강: 동의 없는 계정은 체크인 신호 대신 동의 없음');
}

/* ─── 8) 동의 글과 실제로 보내는 것 ─── */
{
  const id = await seedAthlete({ secrets: true, checkin: { shoulder: '정상', elbow: '정상', condition: 7, sleepQuality: 4, throwPlan: '오늘 불펜' } });
  const main = await mainOf('ko');
  const from = shiftDateKey(today, -6);
  provider.reset();
  provider.queue(
    { kind: 'tool', name: 'read_calendar', input: { from: today, to: shiftDateKey(today, 7) } },
    { kind: 'tool', name: 'read_checkins', input: { from, to: today } },
    { kind: 'tool', name: 'read_pitch_logs', input: { from, to: today } },
    { kind: 'tool', name: 'read_settings', input: {} },
    { kind: 'text', text: '가짜 제공자 답.' }
  );
  const TYPED = '내 친구 SECRET-TYPED-NAME 랑 같이 불펜 했어';
  const r = await send('ko', TYPED, main);
  check(replyOf(r) === '가짜 제공자 답.', '보내는 것: 읽기 도구 넷을 쓴 마디가 끝남');
  const everything = provider.requests.map((q) => JSON.stringify(q.body)).join('\n');
  for (const secret of [`SECRET-CHECKIN-NOTE-${seq}`, `SECRET-PITCH-MEMO-${seq}`, `SECRET-EVENT-TITLE-${seq}`, `SECRET-EVENT-MEMO-${seq}`, `SECRET-NICK-${seq}`, `secret-mail-${seq}@test.invalid`, id, '2000-03-01'])
    check(!everything.includes(secret), `보내는 것: 동의 글이 보내지 않는다고 적은 칸이 어느 요청에도 없음 — ${secret.replace(/\d+$/, 'N')}`);
  check(everything.includes('SECRET-TYPED-NAME'), '보내는 것: 사용자가 입력한 글은 적은 그대로 감(동의 글이 그렇게 알림 — 다른 사람 이름을 적지 말라고)');
  check(everything.includes('오늘 불펜'), '보내는 것: 체크인의 등판 답이 감(동의 글 항목)');
  check(everything.includes('18:30'), '보내는 것: 달력 일정 시각이 감(동의 글 항목)');
  const copy = coachAiConsentCopy('ko');
  check(/입력한 메시지 원문/.test(copy.items) && /등판 일정 답/.test(copy.items) && /시각/.test(copy.items) && /코치 설정/.test(copy.items) && /답 언어/.test(copy.items) && /던지는 손/.test(copy.items), '동의 글: 실제로 가는 것(원문 · 등판 답 · 일정 시각 · 코치 설정 · 답 언어 · 던지는 손)을 적음');
  check(/체크인 메모/.test(copy.notSent) && !/· 체크인 ·/.test(copy.notSent) && /그대로 보내므로/.test(copy.notSent), '동의 글: 보내지 않는 것은 메모 원문 — 체크인 값은 보낸다고 적고, 입력한 글은 그대로 간다고 알림');
  check(!/설명을 만들/.test(copy.when + copy.purpose + copy.refusal), '동의 글: 하지 않는 AI 설명 만들기를 적지 않음');
}

/* ─── 9) 사용량 한도(하루 마디 · 월 비용) — 모델을 부르지 않고 그 언어의 막힘 글 ─── */
{
  const id = await seedAthlete();
  const main = await mainOf('ja');
  const { AI_DAILY_CHATS, capUsdOf } = await import('@/lib/coach/ai-gate');
  await db.coachLog.createMany({ data: Array.from({ length: AI_DAILY_CHATS }, () => ({ userId: id, kind: 'chat', model: 'test', ok: true, ms: 1 })) });
  provider.reset();
  const daily = await send('ja', SAID, main);
  check(blockedOf(daily) === aiBlockText('daily', 'ja') && provider.requests.length === 0, `한도: 하루 마디를 다 쓰면 모델을 부르지 않음 — '${blockedOf(daily)}'`);
  await db.coachLog.deleteMany({ where: { userId: id } });
  /* 월 비용은 모든 사용자 합 — 이 시험 끝에서만 넣고 바로 지운다 */
  const over = await db.coachLog.create({ data: { userId: id, kind: 'chat', model: 'test', ok: true, ms: 1, costMicro: Math.round(capUsdOf(process.env.COACH_AI_MONTHLY_USD) * 1_000_000) + 1 } });
  provider.reset();
  const budget = await send('en', SAID, main);
  check(blockedOf(budget) === aiBlockText('budget', 'en') && provider.requests.length === 0, `한도: 월 비용을 넘으면 모델을 부르지 않음 — '${blockedOf(budget)}'`);
  await db.coachLog.delete({ where: { id: over.id } });
}

/* ─── 10) 코치 탭 서버 동작의 오류 글 — 요청 언어 · 한국어 격식체 ─── */
{
  const C2 = await import('@/app/actions/coach');
  await seedAthlete();
  const HANGUL = /[가-힣]/;
  const errOf = (r: unknown) => (r && typeof r === 'object' && 'error' in r ? String((r as { error: unknown }).error) : '');
  for (const loc of ['ko', 'en', 'ja'] as const) {
    const msgs = [
      errOf(await inLang(loc, () => C2.previewCoachAdjust('bad'))),
      errOf(await inLang(loc, () => C2.applyCoachAdjust({ kind: 'skip', date: today }, 'stale-token'))),
      errOf(await inLang(loc, () => C2.answerCoachFollowup('bad', 'bad'))),
      errOf(await inLang(loc, () => C2.ackWeeklyReview(3))),
      errOf(await inLang(loc, () => C2.saveDiscomfort('no-such-session', []))),
      errOf(await inLang(loc, () => C2.agreeHealthConsent('old-version'))),
      errOf(await inLang(loc, () => C2.saveCoachAnswer('bad-step', null))),
    ];
    check(msgs.every((m) => m.length > 0), `코치 탭 오류 · ${loc}: 일곱 가지 모두 막힘 — ${JSON.stringify(msgs)}`);
    if (loc === 'ko') check(msgs.every((m) => !/요\.$/.test(m)), `코치 탭 오류 · ko: 격식체 — ${JSON.stringify(msgs)}`);
    else check(msgs.every((m) => !HANGUL.test(m)), `코치 탭 오류 · ${loc}: 그 언어 — ${JSON.stringify(msgs)}`);
  }
}

/*
 * ─── 11) 주간 알림이 연 그 주 리뷰(2026-12-11 최종 검수) — 실제 loadCoachWeek. 시계를 수요일 · 월요일(한국)로 둔다 ───
 * 옛 창(일요일 18시 ~ 월요일) 밖인 수요일에 온 알림도 그 주 리뷰를 연다. 주소의 주는 이 계정의 것만 · 넘어온 값이 이상하면 원래 코치 탭 그대로.
 */
{
  const C2 = await import('@/app/actions/coach');
  const g = globalThis as { __bpNow?: () => number };
  const at = (iso: string) => (g.__bpNow = () => new Date(iso).getTime());
  const WEEK = '2026-12-14';
  const weekRow = async (userId: string, monday: string, ack?: Date) => {
    /* seedAthlete 가 만든 '실제 이번 주' 줄과 같은 주면(2026-12-14 주에 돌리면) 먼저 비운다 */
    await db.coachWeek.deleteMany({ where: { userId, weekStart: dbDate(monday) } });
    return db.coachWeek.create({
      data: {
        userId,
        weekStart: dbDate(monday),
        fingerprint: 'review-link',
        reviewAckAt: ack ?? null,
        slots: Array.from({ length: 7 }, (_, i) => ({ date: shiftDateKey(monday, i), items: [{ kind: 'train', fence: { minutes: 45, heavyLower: false, light: false } }], reasons: [], owner: 'coach', rule: 'none', rank: 'none' })),
      },
    });
  };
  /* 코치가 '진행 중'이려면 고른 운동 요일이 있어야 한다(lib/coach/refresh.ts currentCoachWeek) — 그 주 틀은 요일대로 다시 맞춰질 수 있다 */
  const withDays = (id: string) => db.coachProfile.update({ where: { userId: id }, data: { answers: { priority: 'velocity', role: 'starter', days: [0, 1, 2, 3, 4, 5, 6] } } });
  const me = await seedAthlete();
  await withDays(me);
  await weekRow(me, WEEK);
  const other = await seedAthlete();
  /* seedAthlete 가 실제 오늘의 주(모든 계정)를 만들므로, 다른 계정에만 있는 주는 그보다 앞 주로 */
  await weekRow(other, '2026-11-30');
  (globalThis as Record<string, unknown>).__coachFirstReplyUser = await db.user.findUnique({ where: { id: me } });
  try {
    /* 수요일 12:00(한국) */
    at('2026-12-16T03:00:00Z');
    const plain = await inLang('ko', () => C2.loadCoachWeek());
    check(plain.review === null, `수요일 · 주소 없음: 옛 창 밖이라 리뷰 카드 없음(원래 코치 탭 그대로) — ${JSON.stringify(plain.review)}`);
    const linked = await inLang('ko', () => C2.loadCoachWeek(WEEK));
    const lr = linked.review;
    const missedNow = (linked.states ?? []).filter((x) => x === 'missed').length;
    check(
      !!lr && lr.weekStart === WEEK && lr.planned > 2 && lr.missed === missedNow && lr.missed <= 2 && lr.lines.length > 0 && lr.lines.every((l) => !/요\.$/.test(l)),
      `수요일 · 그 주 주소: 그 주 리뷰가 열림 · 오지 않은 날(목~일)은 '기록 없음'으로 세지 않음 · 격식체 — ${JSON.stringify(lr)}`
    );
    check(!!linked.week && linked.weekStart === WEEK && Array.isArray(linked.states), '수요일 · 그 주 주소: 이번 주 틀 · 칸 상태는 그대로 함께');
    const en = await inLang('en', () => C2.loadCoachWeek(WEEK));
    check(!!en.review && en.review.lines.every((l) => !/[가-힣]/.test(l)), `수요일 · 영어 앱: 리뷰 글도 앱 언어 — ${JSON.stringify(en.review?.lines)}`);
    const foreign = await inLang('ko', () => C2.loadCoachWeek('2026-11-30'));
    check(foreign.review === null, '다른 계정에만 있는 주를 주소에 넣어도 그 사람 리뷰는 안 보인다(내 계정의 줄만)');
    for (const bad of ['2026-12-15', '2026-12-21', '2026-11-09', '2026-13-01', 'x', 3, null])
      check((await inLang('ko', () => C2.loadCoachWeek(bad))).review === null, `이상한 주소 값(${String(bad)}) → 원래 코치 탭 그대로(리뷰 없음)`);
    await C2.ackWeeklyReview(WEEK);
    const acked = await inLang('ko', () => C2.loadCoachWeek(WEEK));
    check(acked.review?.weekStart === WEEK && (await inLang('ko', () => C2.loadCoachWeek())).review === null, '이미 [확인]한 주라도 알림을 눌러 열면 그 주 리뷰를 다시 보여 준다(창의 카드는 접힌 그대로)');

    /* 월요일 09:00(한국) — 옛 창은 지난주를 보이고, 주소도 같은 주(바뀌지 않음) */
    const mon = await seedAthlete();
    await withDays(mon);
    await weekRow(mon, WEEK);
    at('2026-12-21T00:00:00Z');
    const monPlain = await inLang('ko', () => C2.loadCoachWeek());
    const monLinked = await inLang('ko', () => C2.loadCoachWeek(WEEK));
    check(monPlain.review?.weekStart === WEEK && monLinked.review?.weekStart === WEEK && monLinked.weekStart === '2026-12-21', `월요일: 옛 창도 주소도 지난주(${WEEK}) 리뷰 · 이번 주 틀은 새 주`);
  } finally {
    delete g.__bpNow;
  }
}

await db.$disconnect();
await server.stop();
await provider.close();
finish('coach l10n send', '격리 PGlite + 가짜 제공자(모델 검증 아님)');
