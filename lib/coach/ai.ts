import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { turnGuide, type EvidenceTopic, type ShortMode } from '@/lib/coach/turn-guide';
import { hasHealthWords } from '@/lib/coach/goal';
import { guardRecovery } from '@/lib/coach/recovery-claim';
import { wholeReply } from '@/lib/coach/reply-end';
import { COACH_SYSTEM_BLOCK, cardClaimVerdict, cleanCoachDraftKo, type ClaimCard } from '@/lib/coach/ai-prompt';
import { asksChange } from '@/lib/coach/intent';
import { internalLeak } from '@/lib/coach/prompt-leak';
import type { DecisionPlan } from '@/lib/coach/decision/policy';
import { permits, batchPermission } from '@/lib/coach/decision/tools';
import { TOOL_DEFS, WRITE_NAMES } from '@/lib/coach/tool-defs';
import type { AiUsage } from '@/lib/coach/ai-price';
import { fakeAiOn, fakeChatTurn } from '@/lib/coach/ai-fake';
import { DEFAULT_STYLE, styleRule as accountRule, systemBlocks } from '@/lib/coach/style';
import { DEFAULT_COACH_LOCALE, type CoachLocale } from '@/lib/coach/locale';
import { profanityIn } from '@/lib/coach/profanity';
import { replyLanguageOff, translationTarget } from '@/lib/coach/locale-check';
import { providerBaseUrl } from '@/lib/coach/provider';
import { RESERVE_CALLS, RESERVE_INPUT_BYTES, RESERVE_OUTPUT_TOKENS } from '@/lib/coach/ai-budget';
import { AsyncLocalStorage } from 'node:async_hooks';
import { AI_PRICE } from '@/lib/coach/ai-price';
import { randomUUID } from 'node:crypto';

/**
 * 코치 AI 부르기(docs/designs/ai-coach.md 10-6 U39 · U40) — 서버에서만(앱 → rpc → 서버 → Anthropic). 열쇠는 Vercel 환경변수 ANTHROPIC_API_KEY.
 * 대화: 답 글은 구조화 출력(zod)으로, 기록 읽기 · 바꾸기 제안은 도구로(개인 비서 1단계 — 도구 되돌기, lib/coach/tool-defs.ts). 바꾸기 도구는 카드만 만들고
 * 저장 · 적용은 하지 않는다(사용자가 카드를 눌러야 서버가 다시 확인하고 실행).
 * 거절(stop_reason 'refusal')을 먼저 본다. 기본 모델은 Haiku 5.5(2026-11-16 김민: 값 — Opus 5.5 의 1/40). Haiku 는 서버 쪽 이어받기(fallbacks)가 없어
 * 붙이지 않고, 거절이면 정해진 문장으로 간다. 환경변수로 Opus · Sonnet 을 고르면 fallbacks 'default'(베타 server-side-fallback-2026-07-01)를 붙인다.
 * 생각(thinking)은 켜 둔 채 기본 effort는 low이고 선택한 경로에서만 조절하며, 생각 글은 보이지도 저장하지도 않는다. 대화 기록은 글만 다시 보낸다.
 */
export const COACH_MODEL_CHAT = process.env.COACH_MODEL_CHAT || 'claude-haiku-5-5';

/** 열쇠가 있나 — 개발 서버의 시연용 가짜 AI(lib/coach/ai-fake.ts)도 있는 것으로 본다(운영은 늘 진짜 열쇠만) */
export const aiKeyReady = () => Boolean(process.env.ANTHROPIC_API_KEY) || fakeAiOn(process.env);

let client: { url: string; c: Anthropic } | null = null;
/*
 * 15초 · SDK 자체 재시도는 끈다(2026-12-11 동의 감사) — SDK 가 안에서 다시 보내면 그 사이 AI 끄기(동의 거두기)를 보지 못하고 같은 요청을 다시 보냈다.
 * 재시도는 아래 createOnce 가 직접 한다(두 번까지) — 다시 보내기 전마다 동의를 다시 본다.
 * 받는 곳은 동의 글의 공식 주소 하나(lib/coach/provider.ts, 감사 27) — ANTHROPIC_BASE_URL 환경변수를 따르지 않는다.
 */
const clientOf = () => {
  const url = providerBaseUrl();
  if (!client || client.url !== url)
    client = {
      url,
      c: new Anthropic({
        baseURL: url,
        /* 열쇠는 운영 설정의 ANTHROPIC_API_KEY 하나를 x-api-key 머리로(열쇠 검사와 같은 방식, 감사 27) — 물려받은 다른 자격(ANTHROPIC_AUTH_TOKEN 등)은 쓰지 않는다 */
        apiKey: null,
        authToken: null,
        defaultHeaders: { 'x-api-key': process.env.ANTHROPIC_API_KEY ?? '', Authorization: null },
        timeout: ATTEMPT_MS,
        maxRetries: 0,
        /* SDK 자체 기록은 끈다 — 디버그 기록이 보낸 맥락을 그대로 찍을 수 있다(감사 13). 넘겨주기(redirect)는 따르지 않는다(감사 27) */
        logLevel: 'off',
        fetchOptions: { redirect: 'error' },
        /* 보내기 바로 앞 울타리(감사 4 · 13) — SDK 가 요청을 다 만든 뒤 실제로 내보내기 직전에 이 마디의 동의 · 마감을 한 번 더 본다 */
        fetch: async (input: string | URL | Request, init?: RequestInit) => {
          const gate = dispatchGate.getStore();
          if (gate) await gate();
          return globalThis.fetch(input, init);
        },
      }),
    };
  return client.c;
};
/** 기록에 남겨도 되는 이름 — 아는 모델 · 도구 이름만, 그 밖은 'other'(제공자가 준 글을 기록에 되비추지 않는다) */
const TOOL_NAMES: ReadonlySet<string> = new Set(TOOL_DEFS.map((d) => d.name));
const modelTag = (m: string) => (m in AI_PRICE || m === COACH_MODEL_CHAT ? m : 'other');
const toolTag = (n: string) => (TOOL_NAMES.has(n) ? n : 'other');
/** 한 번 보내기의 시간 · 남은 시간이 이보다 적으면 새로 보내지 않는다 · 이보다 적으면 도구 없이 맺는다 */
const ATTEMPT_MS = 15_000;
const MIN_ATTEMPT_MS = 1_500;
const LAST_ROUND_MS = 8_000;
/** 다시 보낼 수 있는 실패 — 연결 · 시간 초과 · 408 · 409 · 429 · 5xx(529 과부하 포함). 그 밖(400 · 401 · 403 · 404)은 바로 실패 */
const RETRIES = 2;
const retryable = (e: unknown) =>
  e instanceof Anthropic.APIConnectionError || (e instanceof Anthropic.APIError && (e.status === 408 || e.status === 409 || e.status === 429 || (e.status ?? 0) >= 500));
/** 다시 보내기 전 동의가 없어졌을 때 — 바깥에서 'consent' 로 맺는다 */
class ConsentGone extends Error {}
/** 한 마디 마감이 지났을 때 — 바깥에서 'deadline' 으로 맺는다 */
class DeadlineHit extends Error {}
const LOCALE_NAME: Record<CoachLocale, string> = { ko: '한국어', en: '영어(English)', ja: '일본어(日本語)' };
/** 예약이 전제한 보내기 수 · 글 크기를 넘으려 할 때 — 보내지 않고 실패로 맺는다(감사 5) */
class OverBudget extends Error {}
/** 보내기 직전 울타리 — 이 마디의 확인(동의 · 마감). 실패하면 보내지 않고, 막은 까닭을 남긴다 */
const dispatchGate = new AsyncLocalStorage<() => Promise<void>>();
/**
 * 서버 기록에 남기는 실패 종류 — 정해진 글만(제공자 · 도구 오류 글은 남기지 않는다, 감사 13). 상태 번호 · 상관 번호와 함께
 */
function errKind(e: unknown): string {
  if (e instanceof ConsentGone) return 'consent';
  if (e instanceof DeadlineHit) return 'deadline';
  if (e instanceof OverBudget) return 'over-budget';
  if (e instanceof Anthropic.APIConnectionTimeoutError) return 'timeout';
  if (e instanceof Anthropic.APIUserAbortError || (e instanceof Error && e.name === 'AbortError')) return 'abort';
  if (e instanceof Anthropic.APIConnectionError) return 'network';
  if (e instanceof Anthropic.APIError) {
    const st = e.status ?? 0;
    return st === 401 || st === 403 ? 'auth' : st === 429 ? 'quota' : st === 529 ? 'overloaded' : st >= 500 ? 'outage' : 'rejected';
  }
  return 'unknown';
}
const statusOf = (e: unknown) => (e instanceof Anthropic.APIError && typeof e.status === 'number' ? e.status : '-');
/** 제공자가 처리했는지 모르는 실패 — 값을 조심 쪽으로 센다(lib/coach/ai-budget.ts). 4xx · 529 는 처리되지 않은 것이 분명하다 */
const unknownOutcome = (e: unknown) => {
  const k = errKind(e);
  return k === 'timeout' || k === 'abort' || k === 'network' || k === 'outage' || k === 'unknown' || (e instanceof Anthropic.APIError && e.status === 408);
};

/*
 * 답은 글 하나 — 바꾸기 제안은 도구(카드)로 낸다(개인 비서 1단계, lib/coach/tool-defs.ts). 예전의 구조화 출력(JSON)은 걷었다: 답이 JSON 으로 묶여
 * 있으면 모델이 도구를 부르지 않고 바로 답부터 쓰며 '카드를 만들었어요'라고만 적었다(실제 호출 11-20 — 14상황 중 바꾸기 도구 0번).
 */

/** 한 답에 도구를 부르는 횟수(되돌기) 상한 · 전체 시간 — 넘으면 도구 없이 답을 맺게 한다(값 · 기다림을 묶는다) */
export const MAX_TOOL_ROUNDS = 3;
const TURN_BUDGET_MS = 30_000;

/** 도구 실행기 — 읽기는 글로 돌려주고, 바꾸기는 카드를 모으고 결과 글을 돌려준다(lib/coach/tools.ts) */
/** 한 답의 글자 한도 */
const REPLY_MAX = 600;

export type Toolbox = {
  run(name: string, input: unknown): Promise<{ text: string; error?: boolean; workoutStatus?: 'empty' | 'present'; completed?: { title: string; amount: string }[] }>;
  /** 지금까지 모인 카드(이번 마디) — 카드 말을 맞춰 보는 데 쓴다. 없으면 바꾸기 도구가 성공한 수로 어림 */
  cards?(): readonly ClaimCard[];
  /** 이 대화에 적용한 바꾸기가 있나 — 있으면 지난 저장을 말해도 된다(COACH-V2-1216) */
  saved?: boolean;
};

export type ChatLine = { role: 'user' | 'coach'; text: string };

/** 값 셈 — 받은 응답마다 그 모델 · 사용량(대체 모델이 섞일 수 있다), 결과 모르는 시도 수 */
type TurnSpend = { spend: { model: string; usage: AiUsage }[]; unknownCalls: number };
export type ChatTurn =
  | ({ ok: true; reply: string; model: string; usage: AiUsage; ms: number; rounds: number } & TurnSpend)
  | ({ ok: false; why: 'refusal' | 'parse' | 'error' | 'consent' | 'profanity' | 'deadline' | 'locale' | 'leak'; model: string; usage: AiUsage; ms: number; stop?: string | null } & TurnSpend);

const addUsage = (sum: AiUsage, u: AiUsage) => {
  for (const k of ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens'] as const) sum[k] = (sum[k] ?? 0) + (u[k] ?? 0);
};

/**
 * 앞 마디(글만) 정리 — 사용자로 시작, 같은 쪽이 이어지면 합친다(실패한 마디 뒤에 사용자 말이 둘 이어질 수 있다). 마지막 칸(코치 답)에 캐시 표시를
 * 단다 — 시스템 글 + 지난 마디는 다음 마디에도 글자 그대로라 5분 안 다음 마디가 읽는다. 오늘 맥락 + 이번 말은 그 뒤라 캐시를 안 깬다.
 * 예전에는 요청 끝(맥락 + 이번 말)에 자동 표시를 달아, 다음 마디에는 그 칸이 맥락 없이 저장된 말로 바뀌어 한 번도 못 읽고 쓰기 값만 냈다
 * (2026-11-17 검토 [27]). 20마디 창이 밀리기 시작하면 앞이 바뀌어 못 읽는다(짧은 대화 몫).
 */
export function turnsOf(history: readonly ChatLine[]): Anthropic.Beta.Messages.BetaMessageParam[] {
  const out: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const h of history) {
    const role = h.role === 'user' ? 'user' : 'assistant';
    /* 코치가 먼저 말을 건 대화(2026-12-07 대화 여러 개)는 코치 말로 시작한다 — 버리면 답하는 사람이 무엇에 답하는지 AI 가 모른다. 앞에 사용자 칸 하나를 둔다 */
    if (!out.length && role === 'assistant') out.push({ role: 'user', content: '(코치가 먼저 말을 걸었다)' });
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += `\n${h.text}`;
    else out.push({ role, content: h.text });
  }
  if (out.length && out[out.length - 1].role === 'user') out.pop();
  return out.map((m, i) =>
    i === out.length - 1 ? { role: m.role, content: [{ type: 'text' as const, text: m.content, cache_control: { type: 'ephemeral' as const } }] } : m
  );
}

/** 기본 계정(AI 코치 · 존댓말)의 코치 규칙 글 */
const DEFAULT_RULE = accountRule(DEFAULT_STYLE);

/**
 * 한 마디 — 도구를 쓰면 실행해 결과를 돌려주고 다시 묻는다(MAX_TOOL_ROUNDS 번까지, 그 뒤엔 도구 없이 답을 맺게). 비용은 모든 되돌기를 더한다.
 * 생각 블록이 섞인 앞 응답은 그대로 돌려준다(도구 되돌기 규칙).
 * styleRule(2026-12-09, lib/coach/style.ts) — 보내기를 시작할 때 서버가 정한 이 계정의 코치 규칙 글(말투의 단 하나의 출처). 모든 되돌기에 같은 값을 쓴다.
 * 넘기지 않으면 기본 계정(AI 코치 · 존댓말)의 글 — 공통 글은 말투를 정하지 않으므로 빈 글을 보내지 않는다(2026-12-10).
 * locale(2026-12-11) — 이 마디의 답 언어(스냅숏). 카드 말 확인 · 욕 찾기가 그 언어로 본다. 욕이 있으면 한 번 다시 쓰게 하고, 그래도 있으면 'profanity'(정해진 답).
 */
export async function chatTurn(
  history: readonly ChatLine[],
  context: string,
  text: string,
  box: Toolbox,
  stillAllowed?: () => Promise<boolean>,
  styleRule: string = DEFAULT_RULE,
  locale: CoachLocale = DEFAULT_COACH_LOCALE,
  opts: { plan?: DecisionPlan; topic?: EvidenceTopic; brief?: ShortMode; deadline?: number; corr?: string; register?: 'polite' | 'casual' } = {}
): Promise<ChatTurn> {
  /* 시연용 가짜 답(개발 서버 + COACH_AI_FAKE=1 만, 운영은 늘 꺼짐 — lib/coach/ai-fake.ts) */
  const fake = fakeChatTurn(text, process.env);
  if (fake) return fake;
  const t0 = Date.now();
  /* 한 마디 마감(감사 13) — 보내기 · 다시 보내기 · 기다림 · 도구가 모두 이 안에서 끝난다. 부르는 쪽이 맥락을 모으는 시간까지 넣은 마감을 줄 수 있다 */
  const deadline = Math.min(opts.deadline ?? Infinity, t0 + TURN_BUDGET_MS);
  const corr = opts.corr ?? randomUUID().slice(0, 8);
  const left = () => deadline - Date.now();
  const spent: TurnSpend = { spend: [], unknownCalls: 0 };
  const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, Math.max(0, ms)));
  let model = COACH_MODEL_CHAT;
  const usage: AiUsage = {};
  // 지금 볼 수 있는 대화에서 사용자가 직접 한 말만 투구 장면의 근거로 쓴다.
  const plan = opts.plan;
  const definitions = plan?.enabled ? TOOL_DEFS.filter(t => permits(plan,t.name)) : TOOL_DEFS;
  const toolsOff = !definitions.length || (!!opts.brief && !(plan?.enabled && plan.access === 'lookup'));
  const effort = COACH_MODEL_CHAT === 'claude-haiku-5-5' ? plan?.effort ?? 'low' : 'low';
  const guide = turnGuide(locale);
  const pitch = guide?.pitch;
  const scene = pitch && !translationTarget(text) && !hasHealthWords(text)
    ? pitch.pitchGrounding(history, text, opts.brief === 'one' || opts.brief === 'noThrow') : null;
  const sourceRule = scene && pitch ? pitch.sourcePrefix + pitch.sceneInstruction(scene) : '';
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [...turnsOf(history), { role: 'user', content: `${context}${sourceRule}\n\n[사용자 말]\n${text}` }];
  /* 공통 시스템 글(캐시) + 이 계정의 코치 규칙(따로, 캐시 밖) — 되돌기 동안 바뀌지 않는다 */
  const system = systemBlocks(COACH_SYSTEM_BLOCK, styleRule);
  /* 도구를 부르기 전에 쓴 글 — 답을 먼저 쓰고 도구를 부른 뒤 글 없이 끝내는 일이 있어(실제 호출 11-20, 36상황 중 3) 그때 답으로 쓴다 */
  let earlier = '';
  /* 글 없이 끝난 응답은 한 번만 다시 묻는다(같은 요청 — 실제 호출 11-20 에 생각만 하고 글 없이 끝난 일이 36상황 중 3) */
  let retried = false;
  /* 이번 마디에 생긴 카드 — 카드 말이 남은 카드와 다르면(없는 카드 · 이미 바꿨다는 말 · 다른 카드) 한 번 다시 묻는다(실제 호출 11-20 AP).
     도구가 꺼진 마지막 되돌기에서도 고쳐 쓰게 한다(2026-12-11 감사 2) — 그래도 틀리면 보내기가 정해진 글로 바꾼다 */
  const made: ClaimCard[] = [];
  let nudged = false;
  const firstReply = !history.some((line) => line.role === 'coach' && line.text.trim());
  const checkDraft = locale === 'ko' && !translationTarget(text) && !/카드|이전 답|앞 답|지난 대화|아까 말/.test(text);
  let correctingCard = false;
  let rewritingEvidence = false;
  /* 욕 · 욕처럼 들리는 말 — 한 번만 다시 쓰게 한다 */
  let cleaned = false;
  /* 답 언어가 달라 한 번 다시 쓰게 했나(감사 8) */
  let relangued = false;
  /** 한 번 부르기 — 다시 보낼 수 있는 실패면 두 번까지, 다시 보내기 전마다 동의를 본다(SDK 자체 재시도는 꺼 둠) */
  /* 이 마디에서 보낸 수 — 다시 보내기까지 모두 더한다(예약의 전제, lib/coach/ai-budget.ts) */
  let sent = 0;
  /* 동의 확인도 마감 안에서 — 답이 오지 않는 확인은 마감에 맺는다(보내지 않음 · 감사 13) */
  const allowedNow = async (): Promise<boolean> => {
    if (!stillAllowed) return true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        stillAllowed(),
        new Promise<never>((_, no) => {
          timer = setTimeout(() => no(new DeadlineHit()), Math.max(0, left()));
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
  /* 보내기 직전에 막힌 까닭 — SDK 가 연결 오류로 감싸므로 여기 남겨 두고 바깥에서 읽는다 */
  let held: Error | null = null;
  const beforeSend = async () => {
    if (left() < MIN_ATTEMPT_MS) throw (held = new DeadlineHit());
    if (!(await allowedNow().catch((e: unknown) => { throw (held = e instanceof Error ? e : new DeadlineHit()); }))) throw (held = new ConsentGone());
  };
  const createOnce = async (params: Parameters<Anthropic['beta']['messages']['create']>[0]) => {
    /* 글 크기 — 토큰은 바이트보다 많을 수 없다. 예약이 전제한 크기를 넘으면 보내지 않는다 */
    if (Buffer.byteLength(JSON.stringify(params), 'utf8') > RESERVE_INPUT_BYTES) throw new OverBudget();
    for (let attempt = 0; ; attempt++) {
      if (left() < MIN_ATTEMPT_MS) throw new DeadlineHit();
      if (sent >= RESERVE_CALLS) throw new OverBudget();
      sent += 1;
      /* 이 시도의 시간 — 15초와 남은 마감 중 짧은 쪽. 마감에 닿으면 끊는다(SDK 의 시간은 그보다 길게 두어 이것이 먼저) */
      const ctl = new AbortController();
      const budget = Math.min(ATTEMPT_MS, left());
      const timer = setTimeout(() => ctl.abort(new DeadlineHit()), budget);
      try {
        held = null;
        return (await dispatchGate.run(beforeSend, () => clientOf().beta.messages.create(params, { signal: ctl.signal, timeout: budget + 5_000 }))) as Anthropic.Beta.Messages.BetaMessage;
      } catch (e) {
        /* 보내기 전에 막혔다 — 보낸 것이 없어 세지 않는다 */
        if (held) throw held;
        if (unknownOutcome(e)) spent.unknownCalls += 1;
        if (left() < MIN_ATTEMPT_MS) throw new DeadlineHit();
        if (attempt >= RETRIES || !(retryable(e) || errKind(e) === 'abort')) throw e;
        await sleep(Math.min(400 * 2 ** attempt, left() - MIN_ATTEMPT_MS));
        if (left() < MIN_ATTEMPT_MS) throw new DeadlineHit();
        if (!(await allowedNow())) throw new ConsentGone();
      } finally {
        clearTimeout(timer);
      }
    }
  };
  const textOf = (content: readonly Anthropic.Beta.Messages.BetaContentBlock[]) =>
    content
      .flatMap((b) => (b.type === 'text' ? [b.text] : []))
      .join('\n')
      .trim();
  try {
    for (let round = 0; ; round++) {
      if (!(await allowedNow())) return { ok: false, why: 'consent', model, usage, ms: Date.now() - t0, ...spent };
      if (left() < MIN_ATTEMPT_MS) throw new DeadlineHit();
      const last = round >= MAX_TOOL_ROUNDS || left() < LAST_ROUND_MS;
      const r = await createOnce({
        model: COACH_MODEL_CHAT,
        /* 생각 + 답 — 2000 이면 생각이 길 때 답 없이 끊길 수 있다 */
        max_tokens: RESERVE_OUTPUT_TOKENS,
        /* 도구 목록 + 규칙 글 + 지식 카드 — 모든 사용자가 같아 여기 캐시 표시(도구가 system 앞에 붙어 같이 캐시된다) */
        ...(definitions.length ? { tools: definitions, tool_choice: { type: last || toolsOff || rewritingEvidence ? 'none' as const : 'auto' as const } } : {}),
        system,
        messages,
        output_config: { effort },
        /* 캐시 표시는 고정 덩이 끝(system) · 지난 마디 끝(turnsOf) 둘 — usage.cache_read_input_tokens 로 확인 */
        ...(COACH_MODEL_CHAT.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      });
      model = r.model;
      addUsage(usage, r.usage as AiUsage);
      spent.spend.push({ model: r.model, usage: { ...(r.usage as AiUsage) } });
      /* 대체 모델로 답했다 — 값 · 품질이 달라질 수 있어 기록한다(모델 이름은 민감하지 않다) */
      if (r.model !== COACH_MODEL_CHAT) console.warn(`[coach-ai] fallback model=${modelTag(r.model)} corr=${corr}`);
      if (r.stop_reason === 'refusal') return { ok: false, why: 'refusal', model, usage, ms: Date.now() - t0, ...spent };
      if (r.stop_reason === 'tool_use' && !last && !toolsOff && !rewritingEvidence) {
        const uses = r.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === 'tool_use');
        earlier = textOf(r.content) || earlier;
        messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
        const allowed = batchPermission(plan, uses.map(u => u.name));
        const results = await Promise.all(
          uses.map(async (u,i) => {
            if (!allowed[i]) return {type:'tool_result' as const, tool_use_id:u.id, is_error:true,
              content:'이 도구는 현재 사용할 수 없다. 조회와 변경을 동시에 요청했다면 조회 결과를 먼저 확인한다. 변경은 실행되지 않았다.'};
            /* 도구도 마감 안에서 — 늦으면 읽지 못한 것으로 맺는다. 오류 글은 기록에 남기지 않는다(도구 이름 · 종류만) */
            let late: ReturnType<typeof setTimeout> | undefined;
            const o = await Promise.race([
              box.run(u.name, u.input).catch((e: unknown) => {
                console.error(`[coach-ai] tool failed name=${toolTag(u.name)} kind=${errKind(e)} corr=${corr}`);
                return { text: '지금은 읽지 못했다.', error: true };
              }),
              new Promise<{ text: string; error: boolean }>((ok) => {
                late = setTimeout(() => ok({ text: '지금은 읽지 못했다.', error: true }), Math.max(0, left() - MIN_ATTEMPT_MS));
              }),
            ]).finally(() => clearTimeout(late));
            if (WRITE_NAMES.has(u.name) && !o.error) made.push({ tool: u.name });
            return { type: 'tool_result' as const, tool_use_id: u.id, content: o.text, ...(o.error ? { is_error: true } : {}) };
          })
        );
        messages.push({ role: 'user', content: results });
        continue;
      }
      /* 마지막 응답의 글만(생각 · 도구 블록은 빼고), 없으면 도구 앞에 쓴 글 */
      let reply = textOf(r.content) || earlier;
      if (!reply && !retried) {
        retried = true;
        round--;
        continue;
      }
      /* 내부 지시문 · 코치 설정 글을 되풀이했다(R2 C35) — 다시 쓰게 하지 않고 바로 멈춘다. 화면 · 저장은 정해진 거절(app/actions/coach-chat.ts) */
      if (reply && internalLeak(reply, [styleRule])) {
        console.error(`[coach-ai] internal text echoed corr=${corr}`);
        return { ok: false, why: 'leak', model, usage, ms: Date.now() - t0, ...spent };
      }
      if (reply && profanityIn(reply, locale).length) {
        if (cleaned || last) {
          console.error('[coach-ai] profanity kept after a rewrite');
          return { ok: false, why: 'profanity', model, usage, ms: Date.now() - t0, ...spent };
        }
        cleaned = true;
        messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
        /* 말투 없는 글 — 같은 세기 · 같은 뜻으로, 욕만 빼고 다시 쓴다(설계 3절: 문제가 있는 문장은 욕 없이 같은 강도로) */
        messages.push({ role: 'user', content: '[앱] 방금 답에 욕이나 욕처럼 들리는 말이 있었다. 같은 뜻 · 같은 세기 · 같은 말투로, 욕 없이 다시 답한다.' });
        continue;
      }
      if (reply && checkDraft) {
        const cleanedReply = cleanCoachDraftKo(reply, firstReply, correctingCard);
        if (!cleanedReply && !nudged && !last) {
          nudged = rewritingEvidence = true;
          earlier = '';
          messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
          messages.push({ role: 'user', content: '[앱] 선수에게 보이지 않은 초안이다. 앞 답이나 수정 과정은 말하지 말고 원래 질문에 판단과 이유, 다음에 확인할 점을 담아 직접 답한다.' });
          continue;
        }
        reply = cleanedReply;
      }
      /* 답 언어가 이 마디의 언어와 뚜렷하게 다르면 한 번 다시 쓰게 하고, 그래도 다르면 정해진 답(감사 8 · 결정 D8) */
      if (reply && replyLanguageOff({ reply, locale, register: opts.register, said: text })) {
        if (relangued || last) {
          console.error(`[coach-ai] reply locale mismatch kept locale=${locale} corr=${corr}`);
          return { ok: false, why: 'locale', model, usage, ms: Date.now() - t0, ...spent };
        }
        relangued = true;
        messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
        /* 번역 요청이면 그 언어도 된다(이 마디만) · 한국어 말투가 고른 것과 다르면 고른 말투로 — 말투 없는 글(모델이 따라 하지 않게) */
        const want = translationTarget(text);
        const register = locale === 'ko' && opts.register ? (opts.register === 'casual' ? ' 고른 말투(반말)로' : ' 고른 말투(존댓말)로') : '';
        messages.push({
          role: 'user',
          content: `[앱] 방금 답이 이 대화의 언어(${LOCALE_NAME[locale]}${want && want !== locale ? ` · 요청한 번역 언어 ${LOCALE_NAME[want]}` : ''})나 고른 말투와 맞지 않았다. 같은 뜻으로${register} 다시 답한다.`,
        });
        continue;
      }
      // 관찰을 권하는 표현도 과거의 특정 투구를 사실로 전제할 수 있다.
      const ungrounded = !!reply && !!pitch && !!scene && !hasHealthWords(reply) && !made.length && !box.cards?.().length &&
        cardClaimVerdict(reply, [], locale, { saved: box.saved }) === 'ok' && pitch.unsupportedScene(scene, reply);
      if (ungrounded && !last && !nudged) {
        nudged = rewritingEvidence = true;
        messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
        messages.push({ role: 'user', content: pitch.rewrite(scene.brief) });
        continue;
      }
      if (reply && guide && opts.topic && !last && !nudged && !made.length && !box.cards?.().length &&
          guide.exceedsEvidence(opts.topic, reply) && cardClaimVerdict(reply, [], locale, { saved: box.saved }) === 'ok') {
        nudged = rewritingEvidence = true;
        messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
        messages.push({ role: 'user', content: guide.rewriteEvidence(opts.topic) });
        continue;
      }
      // 길이 때문에 문장을 자르지 않는다. 기존 재작성 한도 안에서만 한 번 더 묻는다.
      if (reply && guide && !ungrounded && opts.brief && !last && !nudged && !made.length && guide.needsBriefRewrite(opts.brief, reply) &&
          cardClaimVerdict(reply, [], locale, { saved: box.saved }) === 'ok') {
        nudged = true;
        messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
        messages.push({ role: 'user', content: guide.rewriteBrief(opts.brief) + '\n앞 지시문을 답변에 쓰지 말고, 다음 선수의 원래 말에 직접 답한다.\n' + text });
        continue;
      }
      if (reply && !nudged && cardClaimVerdict(reply, box.cards?.() ?? made, locale, { saved: box.saved }) !== 'ok') {
        nudged = correctingCard = true;
        earlier = '';
        const hasCards = (box.cards?.() ?? made).length > 0;
        const adviceOnly = locale === 'ko' && !hasCards && !asksChange(text) && !/카드|기록해|열어|저장|등록|보여\s*줘|수정|취소|되돌려/.test(text);
        if (adviceOnly) rewritingEvidence = true;
        messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
        const action = hasCards
          ? '실제로 준비된 제안만 안내한다. 선수가 누르기 전에는 적용되지 않는다.'
          : adviceOnly || last
            ? '만들어진 카드는 없다. 변경·저장·카드 안내나 약속을 빼고 질문에 직접 답한다.'
            : '실제 요청에 필요한 도구만 사용한다. 도구 결과 없이 약속하거나 완료했다고 말하지 않는다.';
        messages.push({
          role: 'user',
          content: '[앱] 직전 글은 선수에게 보이지 않은 초안이다. ' + action +
            ' 사실과 다른 동작 표현만 고친다. 원래 질문에 대한 올바른 판단과 이유, 실제 확인 방법과 안전 조건을 유지한다. 이전 답변, 사과, 정정 과정은 언급하지 않는다.',
        });
        continue;
      }
      if (!reply) {
        console.error('[coach-ai] empty reply:', r.stop_reason);
        return { ok: false, why: 'parse', model, usage, ms: Date.now() - t0, stop: r.stop_reason, ...spent };
      }
      /* 길이에 걸려 끊긴 답은 온전한 문장까지만 — 하나도 없으면 답하지 못한 것으로(UI-001) */
      const grounded = ungrounded ? pitch.sceneFallback(scene, opts.register === 'casual') : reply;
      const readOnly = scene && !made.length && !box.cards?.().length && !box.saved;
      const safeReply = guardRecovery(readOnly && pitch ? pitch.heardOnly(grounded) : grounded, translationTarget(text) ?? locale, opts.register);
      const whole = wholeReply(guide ? guide.singleObservation(opts.brief, safeReply) : safeReply, REPLY_MAX, r.stop_reason === 'max_tokens');
      if (!whole) {
        console.error(`[coach-ai] reply cut with no whole sentence corr=${corr}`);
        return { ok: false, why: 'parse', model, usage, ms: Date.now() - t0, stop: r.stop_reason, ...spent };
      }
      return { ok: true, reply: whole, model, usage, ms: Date.now() - t0, rounds: round, ...spent };
    }
  } catch (e) {
    if (e instanceof ConsentGone) return { ok: false, why: 'consent', model, usage, ms: Date.now() - t0, ...spent };
    /* 왜 실패했는지 서버 로그에 — 정해진 칸(종류 · 상태 · 상관 번호)만. 제공자 오류 글은 보낸 내용을 되비출 수 있어 남기지 않는다(감사 13) */
    console.error(`[coach-ai] chat failed kind=${errKind(e)} status=${statusOf(e)} corr=${corr}`);
    return { ok: false, why: e instanceof DeadlineHit ? 'deadline' : 'error', model, usage, ms: Date.now() - t0, ...spent };
  }
}
