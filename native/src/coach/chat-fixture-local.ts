import type {
  checkCoachRecord,
  loadCoachThread,
  loadCoachThreads,
  sendCoachMessage,
} from '@/app/actions/coach-chat';
import { readSource, titleFromText, type ThreadSource } from '@/lib/coach/thread-rules';
import { onCoachLocalReset, type CoachLocal } from './chat-fixture';

/**
 * 개발 빌드 전용 '이 기기 안의 코치'(2026-12-08 대화 화면 검수, coach/chat-fixture.ts CoachLocal) — coach-chat 서버 동작과 같은 모양으로 답한다.
 * 이 기기 메모리에만 있고(앱을 끄면 사라진다) 공유 DB · AI 를 부르지 않는다. 진짜 대화 화면 · 목록 · 메뉴 · 기록 띠 · 보내기 · 다시 보내기가 그대로 돈다.
 * - 보낸 글에 '연결 끊김'이 있으면 첫 보내기를 신호 끊김처럼 실패시킨다(다시 보내기는 된다). 답은 약 2.4초 뒤(읽던 자리 시험).
 * - 기록: velocity · fx-velocity-1019 → '10월 19일 구속 측정 · 2구'(이 시험 기록의 값), 그 밖의 id → 확인할 수 없음.
 */
type ThreadsResult = Extract<Awaited<ReturnType<typeof loadCoachThreads>>, { ok: true }>;
type ThreadResult = Extract<Awaited<ReturnType<typeof loadCoachThread>>, { ok: true }>;
type Msg = ThreadResult['messages'][number];
type Thread = { id: string; title: string; kind: 'chat' | 'nudge'; lastActiveAt: number; source: ThreadSource | null; messages: Msg[]; unreadIds: string[] };

const CONSENT = {
  version: 'local-fixture',
  title: 'AI 대화를 시작할까요?',
  to: '시험용 — 이 기기 안의 코치(서버로 보내지 않아요)',
  when: '보내기를 누를 때',
  items: '적은 글',
  notSent: '이름 · 연락처',
  purpose: '시험 대화',
  retention: '앱을 끄면 사라져요',
  refusal: '대화를 쓸 수 없어요',
} as unknown as ThreadsResult['consent'];

const RECORD_ID = 'fx-velocity-1019';
const RECORD_LABEL = '10월 19일 구속 측정 · 2구';
const BLOCK_LIMIT = '오늘은 코치와 더 이야기할 수 없어요. 내일 다시 이어서 해요.';
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const msg = (id: string, role: 'user' | 'coach', text: string, cards: Msg['cards'] = []): Msg =>
  ({ id, role, text, adjusts: [], goal: null, act: null, cards }) as Msg;

const LONG_TITLE = '목요일 불펜에서 착지 균형 잡기와 다음 주 투구 수 조절 이야기';

function longThread(now: number): Thread {
  const id = ids(1);
  const m = (k: number, role: 'user' | 'coach', text: string, cards?: Msg['cards']) => msg(`${id}-m${k}`, role, text, cards);
  return {
    id,
    title: LONG_TITLE,
    kind: 'chat',
    lastActiveAt: now - 20 * 60_000,
    source: null,
    unreadIds: [],
    messages: [
      m(1, 'user', '이번 주 불펜은 두 번만 할래'),
      m(2, 'coach', '좋아요. 화요일과 금요일에 불펜을 두고, 사이 날은 가볍게 회복 운동으로 둘게요.\n\n바꾸고 싶은 날이 생기면 그날 아침에 말해 주세요.'),
      m(3, 'user', '목요일 불펜에서 착지 균형 신경 써 볼게'),
      m(
        4,
        'coach',
        '착지할 때 앞발 안쪽으로 무게가 실리는지만 봐 주세요. 한 번에 여러 가지를 고치려 하면 오히려 흔들려요.\n\n볼 것 세 가지:\n- 앞발이 닿는 순간 무릎이 안쪽으로 무너지지 않는지\n- 글러브 팔이 몸 쪽으로 당겨지는지\n- 던진 뒤 한 발로 1초 버틸 수 있는지\n\n끝나고 어땠는지 한 줄 남겨 주면 다음 주에 이어서 볼게요.'
      ),
      m(5, 'user', '해 봤는데 세 번째가 잘 안 돼'),
      m(
        6,
        'coach',
        '처음엔 다들 그래요. 던진 뒤 버티기가 안 되면 착지 순간 몸이 이미 앞으로 쏠린 거예요.\n\n다음 불펜 전에 한 발 착지 드릴을 10번만 먼저 해 보세요. 공 없이 해도 괜찮아요.',
        [{ id: 'c1', title: '오늘 운동에서 한 발 착지 드릴 보기', lines: ['트레이닝 화면을 열어요.'], cta: '오늘 운동 열기', open: { kind: 'screen', screen: 'training' }, done: false } as unknown as Msg['cards'][number]]
      ),
      m(7, 'user', '다음 주 투구 수는 어떻게 할까?'),
      m(
        8,
        'coach',
        '이번 주 두 번의 불펜이 무리 없이 끝났다면 다음 주에도 두 번, 한 번에 30~35구가 적당해요.\n\n1. 화요일: 30구, 착지 균형 위주\n2. 금요일: 35구, 마지막 10구만 세게\n\n팔이 무겁게 느껴지는 날은 체크인에 남겨 주면 그날 일정을 줄일게요.'
      ),
      m(9, 'user', '좋아 그렇게 하자'),
      m(10, 'coach', '정리해 둘게요. 화요일 아침에 오늘 불펜 이야기를 다시 꺼낼게요. 오늘은 가볍게 쉬어요.'),
    ],
  };
}

function scene(f: CoachLocal) {
  const now = Date.now();
  const threads: Thread[] =
    f === 'local'
      ? [
          longThread(now),
          {
            id: ids(2),
            title: '요즘 나 어때?',
            kind: 'chat',
            lastActiveAt: now - 26 * 3600_000,
            source: null,
            unreadIds: [],
            messages: [msg(`${ids(2)}-m1`, 'user', '요즘 나 어때?'), msg(`${ids(2)}-m2`, 'coach', '이번 주 투구 수는 지난주와 비슷하고, 체크인 컨디션은 조금 올랐어요. 지금 흐름이면 일정대로 가도 좋아요.')],
          },
          {
            id: ids(3),
            title: '10월 19일 구속 기록 질문',
            kind: 'chat',
            lastActiveAt: now - 3 * 86_400_000,
            source: { kind: 'velocity', id: RECORD_ID },
            unreadIds: [],
            messages: [
              msg(`${ids(3)}-m1`, 'user', '이 기록에서 최고와 평균 구속은 어떻게 봐야 해?'),
              msg(`${ids(3)}-m2`, 'coach', '두 구만 잰 날이라 평균보다 최고 구속을 참고로만 봐 주세요. 다음 측정에서 5구 넘게 재면 흐름을 같이 볼 수 있어요.'),
            ],
          },
        ]
      : [];
  return { threads, consented: f !== 'local-consent', left: f === 'local-limit' ? 1 : 12, failed: new Set<string>(), seq: 0 };
}

let state = scene('local');
onCoachLocalReset((f) => {
  state = scene(f);
});

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const find = (id: unknown) => state.threads.find((t) => t.id === id) ?? null;
const recordOf = (s: ThreadSource | null) => (s ? (s.kind === 'velocity' && s.id === RECORD_ID ? { ok: true as const, label: RECORD_LABEL } : { ok: false as const }) : null);
const general = () => ({ consented: state.consented, consent: CONSENT, block: state.left > 0 ? null : BLOCK_LIMIT, left: state.left, nudges: true });

const REPLIES = [
  '시험 답이에요. 적어 준 내용을 기준으로 오늘 훈련을 같이 볼게요.\n\n먼저 몸 상태부터 짧게 알려 주면 그에 맞춰 다음 단계를 정해요.',
  '시험 답이에요. 지난 기록과 비교하면 흐름은 괜찮아요.\n\n다음에는 한 가지만 골라 집중해 봐요.',
];

/** coach-chat 서버 동작 하나 — 같은 이름 · 같은 인자 · 같은 모양 */
export async function localCoachCall(action: string, args: unknown[]): Promise<unknown> {
  const name = action.replace(/^coach-chat\./, '');
  await wait(name === 'sendCoachMessage' ? 0 : 180);
  switch (name) {
    case 'loadCoachInboxStatus':
      return { active: true, unread: 0 };
    case 'loadCoachThreads':
      return {
        ok: true,
        ...general(),
        threads: [...state.threads]
          .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
          .map((t) => ({ id: t.id, title: t.title, kind: t.kind, lastActiveAt: new Date(t.lastActiveAt).toISOString(), unread: t.unreadIds.length, record: t.source != null })),
      } satisfies ThreadsResult;
    case 'loadCoachThread': {
      const t = find(args[0]);
      if (!t) return { ok: false, error: '이 대화는 지워졌어요.' };
      return {
        ok: true,
        ...general(),
        messages: t.messages,
        unreadIds: t.unreadIds,
        thread: { id: t.id, title: t.title, source: t.source },
        record: recordOf(t.source),
        savedRequests: [],
      } satisfies ThreadResult;
    }
    case 'checkCoachRecord': {
      const s = readSource(args[0]);
      const r = recordOf(s);
      if (!r || !r.ok) return { ok: false, error: '이 기록을 확인할 수 없어요.' } satisfies Awaited<ReturnType<typeof checkCoachRecord>>;
      const t = state.threads.find((x) => x.source?.kind === s?.kind && x.source?.id === s?.id);
      return { ok: true, label: r.label, threadId: t?.id ?? null } satisfies Awaited<ReturnType<typeof checkCoachRecord>>;
    }
    case 'readCoachMessages': {
      const read = Array.isArray(args[0]) ? (args[0] as string[]) : [];
      for (const t of state.threads) t.unreadIds = t.unreadIds.filter((x) => !read.includes(x));
      return undefined;
    }
    case 'renameCoachThread': {
      const t = find(args[0]);
      if (!t) return { error: '이 대화는 지워졌어요.' };
      t.title = String(args[1]);
      return { ok: true };
    }
    case 'deleteCoachThread':
      state.threads = state.threads.filter((t) => t.id !== args[0]);
      return { ok: true };
    case 'clearCoachThreadRecord': {
      const t = find(args[0]);
      if (t) t.source = null;
      return { ok: true };
    }
    case 'agreeCoachAi':
      state.consented = true;
      return { ok: true };
    case 'setCoachNudges':
    case 'applyCoachCard':
    case 'applyCoachGoal':
      return { ok: true };
    case 'revokeCoachAi':
      state.consented = false;
      return { ok: true };
    case 'clearCoachChat':
      state.threads = [];
      return { ok: true };
    case 'sendCoachMessage':
      return send(args);
    default:
      throw new Error(`local coach: ${action}`);
  }
}

type SendResult = Awaited<ReturnType<typeof sendCoachMessage>>;

async function send(args: unknown[]): Promise<SendResult> {
  const said = typeof args[0] === 'string' ? args[0].trim() : '';
  const opts = (args[2] ?? {}) as { threadId?: string; requestId?: string; newThread?: boolean };
  if (!said) return { error: '할 말을 적어 주세요.' };
  if (said.length > 500) return { error: '500자 안으로 적어 주세요.' };
  await wait(2400);
  if (said.includes('연결 끊김') && opts.requestId && !state.failed.has(opts.requestId)) {
    state.failed.add(opts.requestId);
    throw new Error('network');
  }
  if (state.left <= 0) return { ok: true, blocked: BLOCK_LIMIT };
  const now = Date.now();
  let t = find(opts.threadId);
  if (!t) {
    t = { id: opts.threadId ?? ids(900 + ++state.seq), title: titleFromText(said), kind: 'chat', lastActiveAt: now, source: readSource(args[1]), messages: [], unreadIds: [] };
    state.threads.push(t);
  }
  const reply = REPLIES[state.seq++ % REPLIES.length];
  const messageId = `${t.id}-r${state.seq}`;
  t.messages = [...t.messages, msg(`${t.id}-u${state.seq}`, 'user', said), msg(messageId, 'coach', reply)];
  t.lastActiveAt = now;
  state.left = Math.max(0, state.left - 1);
  return { ok: true, reply, adjusts: [], goal: null, act: null, cards: [], messageId, left: state.left, threadId: t.id };
}
