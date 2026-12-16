/**
 * 코치 첫 답변 말투 시험용 가짜 Anthropic Messages 서버(2026-12-10, docs/work-orders/coach-first-reply-dec10.md) — 시험 전용.
 * lib/coach/ai.ts 의 SDK 가 실제로 보내는 요청(system · messages · tools · tool_choice)을 그대로 받아 적고, 정해 둔 답(도구 부르기 · 글 · 거절 · 오류)을 돌려준다.
 * 진짜 AI 를 부르지 않는다 — 여기서 나온 답은 모두 '가짜 제공자(mock-provider)'가 정한 글이고 모델 검증이 아니다.
 *
 * 안전: 127.0.0.1 에서만 듣는다. routeSdkToMock() 는 SDK 클라이언트가 만들어지기 전에 ANTHROPIC_BASE_URL 을 이 서버로 덮고 가짜 열쇠를 넣는다.
 * 개발 셸에는 다른 용도의 ANTHROPIC_BASE_URL 이 있을 수 있어, 덮은 뒤 주소가 127.0.0.1 이 아니면 바로 던진다(fail closed). 사용자 자료 · 열쇠는 쓰지 않는다.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** 한 번의 정해 둔 답 */
export type MockStep = (
  | { kind: 'text'; text: string }
  | { kind: 'tool'; name: string; input: unknown; text?: string }
  | { kind: 'refusal' }
  | { kind: 'status'; code: number }
) & {
  /** 답하기 전에 부를 일(예: 되돌기 도중에 설정을 바꾼다) — 끝날 때까지 답을 미룬다 */
  before?: () => Promise<void>;
};

/** 받은 요청 하나(본문은 SDK 가 보낸 JSON 그대로) */
export type MockRequest = { path: string; hasKey: boolean; body: MockBody };
export type MockBody = {
  model: string;
  system: { type: string; text: string; cache_control?: { type: string } }[];
  messages: { role: string; content: unknown }[];
  tools?: { name: string }[];
  tool_choice?: { type: string };
  max_tokens?: number;
};

export type MockProvider = {
  url: string;
  requests: MockRequest[];
  /** 다음 요청들에 돌려줄 답(차례대로). 비면 기본 글 */
  queue(...steps: MockStep[]): void;
  /** 남은 정해 둔 답 수 — 시험이 '쓰지 않은 답이 없다'를 확인할 때 */
  pending(): number;
  reset(): void;
  close(): Promise<void>;
};

const DEFAULT_TEXT = '가짜 제공자 기본 답.';

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((ok, fail) => {
    const parts: Buffer[] = [];
    req.on('data', (c: Buffer) => parts.push(c));
    req.on('end', () => ok(Buffer.concat(parts).toString('utf8')));
    req.on('error', fail);
  });
}

let ids = 0;
function messageOf(model: string, step: Exclude<MockStep, { kind: 'status' }>): Record<string, unknown> {
  ids += 1;
  const usage = { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const base = { id: `msg_mock_${ids}`, type: 'message', role: 'assistant', model, stop_sequence: null, usage };
  if (step.kind === 'refusal') return { ...base, content: [], stop_reason: 'refusal' };
  if (step.kind === 'tool')
    return {
      ...base,
      content: [...(step.text ? [{ type: 'text', text: step.text }] : []), { type: 'tool_use', id: `toolu_mock_${ids}`, name: step.name, input: step.input }],
      stop_reason: 'tool_use',
    };
  return { ...base, content: [{ type: 'text', text: step.text }], stop_reason: (step as { cut?: boolean }).cut ? 'max_tokens' : 'end_turn' };
}

export async function startMockProvider(): Promise<MockProvider> {
  const requests: MockRequest[] = [];
  let steps: MockStep[] = [];
  const server: Server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const raw = await readBody(req);
    const path = req.url ?? '';
    if (req.method !== 'POST' || !path.startsWith('/v1/messages')) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'mock: unknown route' } }));
      return;
    }
    const body = JSON.parse(raw) as MockBody;
    requests.push({ path, hasKey: typeof req.headers['x-api-key'] === 'string', body });
    const step: MockStep = steps.shift() ?? { kind: 'text', text: DEFAULT_TEXT };
    if (step.before) await step.before();
    if (step.kind === 'status') {
      res.writeHead(step.code, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: `mock status ${step.code}` } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(messageOf(body.model, step)));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { address, port } = server.address() as AddressInfo;
  if (address !== '127.0.0.1') throw new Error('mock provider must listen on 127.0.0.1');
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    queue: (...more) => void steps.push(...more),
    pending: () => steps.length,
    reset: () => {
      requests.length = 0;
      steps = [];
    },
    close: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

/**
 * 이 프로세스의 SDK 가 가짜 서버만 부르게 한다 — lib/coach/ai.ts 가 클라이언트를 처음 만들기 전에 불러야 한다.
 * 다른 자격(ANTHROPIC_AUTH_TOKEN)은 지우고, 덮은 주소가 127.0.0.1 이 아니면 던진다.
 */
export function routeSdkToMock(p: MockProvider): void {
  process.env.ANTHROPIC_BASE_URL = p.url;
  process.env.ANTHROPIC_API_KEY = 'test-mock-provider-not-a-key';
  delete process.env.ANTHROPIC_AUTH_TOKEN;
  delete process.env.COACH_AI_FAKE;
  delete process.env.COACH_MODEL_CHAT;
  const host = new URL(process.env.ANTHROPIC_BASE_URL).hostname;
  if (host !== '127.0.0.1') throw new Error(`refusing to run: provider URL host ${host} is not 127.0.0.1`);
  /* 대화 클라이언트는 환경변수 받는 곳을 따르지 않는다(lib/coach/provider.ts, 2026-12-11 감사 27) — 운영이 아닐 때만 듣는 시험 고리로 가짜 제공자를 준다 */
  if (process.env.NODE_ENV === 'production') throw new Error('refusing to run: mock provider is test-only');
  (globalThis as Record<string, unknown>).__coachProviderTestUrl = p.url;
}
