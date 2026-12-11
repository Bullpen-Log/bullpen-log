/**
 * COACH-AUDIT-FIX-DEC11 — 받는 곳 · 마감 · 기록 · 값 셈(감사 27 · 13 · 5번). 실제 lib/coach/ai.ts chatTurn 을 부르되 fetch 를 가로채 네트워크에 닿지 않는다.
 * 운영(NODE_ENV production)처럼 두고 ANTHROPIC_BASE_URL 을 다른 곳으로 덮어도 공식 주소로만 가는지, 한 마디 전체가 마감 안에 끝나는지,
 * 제공자 · 도구 오류 글이 서버 기록에 남지 않는지, 값이 되돌기마다 그 모델 값으로 · 모르는 값은 조심 쪽으로 세지는지 본다. 가짜 열쇠만 쓴다.
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-provider-selftest.mts
 */
import { mock } from 'node:test';

(process.env as Record<string, string>).NODE_ENV = 'production';
process.env.ANTHROPIC_API_KEY = 'test-only-not-an-api-key';
process.env.ANTHROPIC_BASE_URL = 'https://receiver-override.example.invalid';
delete process.env.ANTHROPIC_AUTH_TOKEN;
delete process.env.COACH_AI_FAKE;
delete process.env.COACH_MODEL_CHAT;
(globalThis as Record<string, unknown>).__coachProviderTestUrl = 'http://127.0.0.1:9';

let passed = 0;
const failed: string[] = [];
const check = (ok: unknown, what: string) => (ok ? passed++ : failed.push(what));

type Step = (signal: AbortSignal | undefined) => Promise<Response>;
const steps: Step[] = [];
const seen: { origin: string; path: string; key: string | null; bearer: boolean; redirect: string | undefined }[] = [];
const MARKER = 'SYNTHETIC_REFLECTED_PROVIDER_TEXT_9f3';
globalThis.fetch = (async (request: RequestInfo | URL, options?: RequestInit) => {
  const url = new URL(request instanceof Request ? request.url : String(request));
  const h = new Headers(options?.headers ?? (request instanceof Request ? request.headers : undefined));
  seen.push({ origin: url.origin, path: url.pathname, key: h.get('x-api-key'), bearer: h.has('authorization'), redirect: options?.redirect ?? (request instanceof Request ? request.redirect : undefined) });
  const step = steps.shift();
  if (!step) throw new Error('no scripted response');
  return step(options?.signal ?? undefined);
}) as typeof fetch;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const message = (model: string, content: unknown[], stop: string, usage = { input_tokens: 1000, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }) =>
  json({ id: 'msg_x', type: 'message', role: 'assistant', model, stop_reason: stop, stop_sequence: null, content, usage });
const text = (model: string, t: string) => message(model, [{ type: 'text', text: t }], 'end_turn');
const err = (status: number, msg: string) => json({ type: 'error', error: { type: 'invalid_request_error', message: msg } }, status);

const AI = await import('@/lib/coach/ai');
const { costMicroOf } = await import('@/lib/coach/ai-price');
const B = (await import('@/lib/coach/ai-budget').catch(() => null)) as null | typeof import('@/lib/coach/ai-budget');
const box = (run?: (name: string) => Promise<{ text: string; error?: boolean }>) => ({ run: async (name: string) => (run ? run(name) : { text: 'no tools' }) });
const turn = (b = box()) => AI.chatTurn([], 'Synthetic context.', 'Synthetic question.', b, async () => true, undefined, 'en');

/* 27) 받는 곳 — 운영에서는 환경변수 · 시험 고리와 상관없이 공식 주소 */
{
  steps.push(async () => text('claude-haiku-5-5', 'ok'));
  const r = await turn();
  check(r.ok, '27: 답을 받음(전제)');
  check(seen[0]?.origin === 'https://api.anthropic.com' && seen[0]?.path === '/v1/messages', `27: 운영에서 ANTHROPIC_BASE_URL · 시험 고리를 덮어도 공식 주소로 — ${JSON.stringify(seen[0])}`);
  check(seen[0]?.key === process.env.ANTHROPIC_API_KEY && !seen[0]?.bearer, `27: 운영 열쇠는 x-api-key 머리로만(Authorization 없음 — 열쇠 검사와 같은 방식) — x-api-key ${seen[0]?.key === process.env.ANTHROPIC_API_KEY} · bearer ${seen[0]?.bearer}`);
  check(seen[0]?.redirect === 'error', `27: 넘겨주기(redirect)를 따르지 않음 — ${seen[0]?.redirect}`);
  const P = (await import('@/lib/coach/provider').catch(() => null)) as null | { ANTHROPIC_OFFICIAL_URL: string; providerBaseUrl(): string };
  check(P?.providerBaseUrl() === 'https://api.anthropic.com', '27: 열쇠 검사(매일 크론)도 같은 받는 곳을 쓴다');
  const route = (await import('node:fs')).readFileSync('app/api/cron/daily/route.ts', 'utf8');
  check(/providerBaseUrl\(\)/.test(route) && !/https:\/\/api\.anthropic\.com/.test(route), '27: 크론 열쇠 검사가 같은 상수를 쓴다(원문 확인)');
  check(/redirect:\s*'error'/.test(route) && /'x-api-key'/.test(route), '27: 크론 열쇠 검사도 넘겨주기를 따르지 않고 x-api-key 로');
}

/* 13) 기록 — 제공자 오류 글 · 도구 오류 글은 서버 기록에 남지 않는다 */
{
  const logged: string[] = [];
  const orig = [console.error, console.warn, console.log];
  console.error = console.warn = console.log = (...a: unknown[]) => void logged.push(a.map(String).join(' '));
  try {
    steps.push(async () => err(400, MARKER));
    await turn();
    steps.push(async () => message('claude-haiku-5-5', [{ type: 'tool_use', id: 'tu1', name: 'read_settings', input: {} }], 'tool_use'), async () => text('claude-haiku-5-5', 'done'));
    await turn(box(async () => { throw new Error(MARKER); }));
  } finally {
    [console.error, console.warn, console.log] = orig;
  }
  check(logged.length > 0, '13: 실패는 기록에 남음(전제)');
  check(!logged.some((l) => l.includes(MARKER)), `13: 제공자 · 도구 오류 글이 기록에 없음 — ${logged.join(' | ').slice(0, 300)}`);
  check(logged.some((l) => /status=400/.test(l) && /corr=[0-9a-f]{8}/.test(l)), `13: 기록은 상태 · 상관 번호 같은 정해진 칸만 — ${logged.join(' | ').slice(0, 300)}`);
}

/* 5) 값 — 되돌기마다 그 응답의 모델 값으로(대체 모델이 섞여도) · 결과 모르는 시도는 조심 쪽 */
{
  const u1 = { input_tokens: 2000, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const u2 = { input_tokens: 2500, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  steps.push(
    async () => message('claude-opus-5-5', [{ type: 'tool_use', id: 'tu2', name: 'read_settings', input: {} }], 'tool_use', u1),
    async () => message('claude-haiku-5-5', [{ type: 'text', text: 'mixed' }], 'end_turn', u2)
  );
  const r = await turn();
  const spend = (r as { spend?: { model: string; usage: unknown }[] }).spend;
  check(!!B && Array.isArray(spend), '5: 한 마디가 모델별 쓴 값을 돌려준다');
  if (B && spend) {
    const want = costMicroOf('claude-opus-5-5', u1) + costMicroOf('claude-haiku-5-5', u2);
    check(B.settleMicro(spend as never, 0) === want, `5: 섞인 모델은 되돌기마다 그 값으로 — ${B.settleMicro(spend as never, 0)} vs ${want} (예전 방식 ${costMicroOf('claude-haiku-5-5', { input_tokens: 4500, output_tokens: 500 })})`);
    check(B.settleMicro([], 1) >= B.callReserveMicro(), '5: 결과를 모르는 시도는 한 번 몫을 조심 쪽으로 센다');
    check(B.turnReserveMicro() >= 7 * B.callReserveMicro() && B.RESERVE_CALLS >= AI.MAX_TOOL_ROUNDS + 4, '5: 자리 잡기 예약은 한 마디가 부를 수 있는 모든 호출 몫');
    check(!B.admitBudget(29_999_999, B.turnReserveMicro(), 30) && B.admitBudget(0, B.turnReserveMicro(), 30) && !B.admitBudget(0, 1, 0), '5: 상한 근처 · 0 이면 막고, 여유가 있으면 들인다');
  }
  /* 예약의 전제를 코드가 지킨다 — 한 마디 시도 수 상한 · 보내는 글 크기 상한(넘으면 보내지 않음) */
  if (B) {
    check(B.turnReserveMicro() === B.RESERVE_CALLS * B.callReserveMicro(), '5: 예약 = 한 마디 시도 상한 × 한 시도 몫');
    /* 매 되돌기 500 → 다시 · 다시 → 다음 되돌기 … 시도가 상한을 넘지 않는다 */
    let calls = 0;
    for (let i = 0; i < 40; i++) steps.push(async () => (calls++, err(500, 'down')));
    const rr = await turn();
    check(!rr.ok && calls <= B.RESERVE_CALLS && (rr.unknownCalls + rr.spend.length) <= B.RESERVE_CALLS, `5: 결과 모르는 다시 보내기가 되돌기를 넘어도 시도는 상한 안 — ${calls}`);
    check(B.settleMicro(rr.spend, rr.unknownCalls) <= B.turnReserveMicro(), '5: 끝난 값이 예약을 넘지 않음');
    steps.length = 0;
    const big = 'x'.repeat(B.RESERVE_INPUT_BYTES + 10);
    calls = 0;
    steps.push(async () => (calls++, text('claude-haiku-5-5', 'should not be sent')));
    const rb = await AI.chatTurn([], big, 'q', box(), async () => true, undefined, 'en');
    check(!rb.ok && calls === 0, `5: 예약 전제보다 큰 글은 보내지 않음 — 보냄 ${calls}`);
    steps.length = 0;
  }
  /* 시간 초과(결과 모름) → 모르는 시도로 센다 · 429(받지 않음) → 세지 않는다 */
  steps.push(async () => err(400, 'bad'));
  const r400 = await turn();
  check(!r400.ok && (r400 as { unknownCalls?: number }).unknownCalls === 0, `5: 400 은 처리되지 않은 것 — ${JSON.stringify(r400)}`);
}

/* 13) 마감 — 15초짜리 시도 · 다시 보내기 · 기다림을 다 더해도 한 마디가 30초 안에 끝난다(시계를 가짜로) */
{
  let n = 0;
  const slow: Step = (signal) =>
    new Promise((resolve, reject) => {
      n += 1;
      const late = setTimeout(() => resolve(n < 3 ? err(429, 'limit') : text('claude-haiku-5-5', 'late')), n < 3 ? 14_900 : 500);
      const abort = () => {
        clearTimeout(late);
        reject(signal?.reason ?? new DOMException('aborted', 'AbortError'));
      };
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort', abort, { once: true });
    });
  steps.push(slow, slow, slow, slow, slow);
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10_000 });
  const t0 = Date.now();
  let end: { ok: boolean; why?: string; at: number; unknown?: number } | null = null;
  const p = turn().then((r) => void (end = { ok: r.ok, why: (r as { why?: string }).why, at: Date.now() - t0, unknown: (r as { unknownCalls?: number }).unknownCalls }));
  for (let i = 0; i < 1200 && !end; i++) {
    await new Promise((r) => setImmediate(r));
    mock.timers.tick(50);
  }
  if (end) await p;
  mock.timers.reset();
  const e = end as { ok: boolean; why?: string; at: number; unknown?: number } | null;
  check(!!e && e.at <= 30_100, `13: 한 마디 전체가 30초 안에 끝남 — ${e?.at}`);
  check(!!e && !e.ok && e.why === 'deadline', `13: 마감은 따로 된 실패('deadline') — ${JSON.stringify(e)}`);
  check(!!e && (e.unknown ?? 0) >= 1, '13 · 5: 마감에 끊긴 시도는 결과 모름으로 센다');
  steps.length = 0;
}

if (failed.length) {
  for (const f of failed) console.log(`  ✗ ${f}`);
  console.log(`coach provider: ${passed} passed, ${failed.length} failed`);
  process.exit(1);
}
console.log(`coach provider: ${passed} checks passed (fetch intercepted — no network)`);
