import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import Anthropic from '@anthropic-ai/sdk';
import { COACH_MODEL_CHAT } from '@/lib/coach/ai';
import { AI_PRICE, AI_PRICE_MOST, costMicroOf, type AiUsage } from '@/lib/coach/ai-price';
import { providerBaseUrl } from '@/lib/coach/provider';
import { LESSON_SCHEMA, LESSON_SYSTEM } from '@/lib/lesson/prompt';
import { readLessonReading, type LessonReading } from '@/lib/mechanics/lesson-turn';

/**
 * 투구 레슨 AI 부르기(PITCH-FOUR-02-R1 6절) — 레슨 전용. 코치 대화(lib/coach/ai.ts)와 같은 제공자 주소 · 열쇠 · 모델(COACH_MODEL_CHAT)을 쓰되,
 * 코치의 규칙 글 · 도구 · 기억 · 대화는 쓰지 않는다. 도구 없이 정해진 칸(LESSON_SCHEMA)만 받는다.
 * 보내기 직전마다 동의를 다시 보고(stillAllowed), 연결 · 5xx 는 한 번만 다시 보낸다. 기록에는 실패 종류만 남긴다(글은 남기지 않는다).
 */
const ATTEMPT_MS = 12_000;
const MIN_ATTEMPT_MS = 1_500;
export const LESSON_CALLS = 2;
/** 한 요청의 크기 상한 — 토큰은 바이트보다 많을 수 없어 값의 위 끝이 된다 */
const INPUT_BYTES = 60_000;
/** 생각 + 답 */
const OUTPUT_TOKENS = 3_000;

const callMicro = () => {
  const p = COACH_MODEL_CHAT.includes('haiku') ? (AI_PRICE[COACH_MODEL_CHAT] ?? AI_PRICE_MOST) : AI_PRICE_MOST;
  return Math.ceil(Math.max(p.input, p.cacheWrite) * INPUT_BYTES + p.output * OUTPUT_TOKENS);
};
/** 자리 하나의 예약 — 끝나면 실제 값으로 바꾼다 */
export const lessonReserveMicro = () => LESSON_CALLS * callMicro();

class Held extends Error {
  why: 'consent' | 'deadline';
  constructor(why: 'consent' | 'deadline') {
    super(why);
    this.why = why;
  }
}
const beforeSend = new AsyncLocalStorage<() => Promise<void>>();
let client: { url: string; c: Anthropic } | null = null;
function clientOf(): Anthropic {
  const url = providerBaseUrl();
  if (client?.url !== url)
    client = {
      url,
      c: new Anthropic({
        baseURL: url,
        apiKey: null,
        authToken: null,
        defaultHeaders: { 'x-api-key': process.env.ANTHROPIC_API_KEY ?? '', Authorization: null },
        timeout: ATTEMPT_MS,
        maxRetries: 0,
        logLevel: 'off',
        fetchOptions: { redirect: 'error' },
        fetch: async (input: string | URL | Request, init?: RequestInit) => {
          await beforeSend.getStore()?.();
          return globalThis.fetch(input, init);
        },
      }),
    };
  return client!.c;
}

const again = (e: unknown) => e instanceof Anthropic.APIConnectionError || (e instanceof Anthropic.APIError && (e.status === 408 || e.status === 429 || (e.status ?? 0) >= 500));
/** 제공자가 처리했을 수 있는 실패 — 값을 한 번 몫으로 센다 */
const maybeBilled = (e: unknown) => !(e instanceof Anthropic.APIError) || e instanceof Anthropic.APIConnectionError || e.status === 408 || ((e.status ?? 0) >= 500 && e.status !== 529);
const kindOf = (e: unknown) => (e instanceof Anthropic.APIConnectionError ? 'network' : e instanceof Anthropic.APIError ? `http-${e.status ?? '-'}` : 'unknown');

export type LessonTurn = { ms: number; costMicro: number; usage: AiUsage; model: string } & (
  | { ok: true; reading: LessonReading }
  | { ok: false; why: 'refusal' | 'parse' | 'consent' | 'deadline' | 'error' }
);

export async function readLessonTurn(message: string, opt: { stillAllowed: () => Promise<boolean>; deadline: number }): Promise<LessonTurn> {
  const t0 = Date.now();
  let costMicro = 0;
  let model = COACH_MODEL_CHAT;
  let usage: AiUsage = {};
  const end = (r: { ok: true; reading: LessonReading } | { ok: false; why: Extract<LessonTurn, { ok: false }>['why'] }): LessonTurn => ({
    ...r,
    ms: Math.max(1, Date.now() - t0),
    costMicro,
    usage,
    model,
  });
  const params: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming = {
    model: COACH_MODEL_CHAT,
    max_tokens: OUTPUT_TOKENS,
    system: [{ type: 'text', text: LESSON_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: message }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: LESSON_SCHEMA } },
    ...(COACH_MODEL_CHAT.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const }),
  };
  if (Buffer.byteLength(JSON.stringify(params), 'utf8') > INPUT_BYTES) return end({ ok: false, why: 'error' });

  for (let attempt = 1; ; attempt += 1) {
    let held: Held | null = null;
    const guard = async () => {
      if (opt.deadline - Date.now() < MIN_ATTEMPT_MS) throw (held = new Held('deadline'));
      if (!(await opt.stillAllowed())) throw (held = new Held('consent'));
    };
    const budget = Math.min(ATTEMPT_MS, opt.deadline - Date.now());
    if (budget < MIN_ATTEMPT_MS) return end({ ok: false, why: 'deadline' });
    try {
      const r = await beforeSend.run(guard, () => clientOf().beta.messages.create(params, { timeout: budget }));
      model = r.model;
      usage = { ...(r.usage as AiUsage) };
      costMicro += costMicroOf(r.model, usage);
      if (r.stop_reason === 'refusal') return end({ ok: false, why: 'refusal' });
      const text = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
      const reading = r.stop_reason === 'end_turn' ? readLessonReading(text) : null;
      return end(reading ? { ok: true, reading } : { ok: false, why: 'parse' });
    } catch (e) {
      const stop = held as Held | null;
      if (stop) return end({ ok: false, why: stop.why });
      if (maybeBilled(e)) costMicro += callMicro();
      if (attempt >= LESSON_CALLS || !again(e)) {
        console.error(`[pitch-lesson] failed kind=${kindOf(e)}`);
        return end({ ok: false, why: 'error' });
      }
    }
  }
}
