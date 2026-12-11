/**
 * 코치 AI 를 부르기 전 판정(docs/designs/ai-coach.md 10-6 U41 · U42) — 하나라도 걸리면 AI 없이 정해진 문장으로. 순수 파일(값은 서버가 모아 넘긴다).
 * 차례: 국외 이전 동의 → 만 14세 → 열쇠 → 상한 0(끔) → 이번 달 비용 → (대화만) 하루 80마디(2026-11-16 김민 — Haiku 로 바꿔 한 사람이 다 써도 월 $1.5 쯤).
 */
export const AI_DAILY_CHATS = 80;
export const AI_MIN_AGE = 14;
export const AI_DEFAULT_MONTHLY_USD = 30;

export type AiKind = 'chat' | 'explain';
export type AiBlock = 'consent' | 'age' | 'key' | 'off' | 'budget' | 'daily';
export type AiGate = { ok: true; left: number } | { ok: false; why: AiBlock };

export type AiGateInput = {
  consent: boolean;
  age: number | null;
  hasKey: boolean;
  capUsd: number;
  monthCostMicro: number;
  todayChats: number;
  /** 이번에 잡을 예약(lib/coach/ai-budget.ts) — 쓴 값 + 예약이 상한을 넘으면 막는다(감사 5) */
  reserveMicro?: number;
};

export function aiGate(kind: AiKind, i: AiGateInput): AiGate {
  if (!i.consent) return { ok: false, why: 'consent' };
  if (i.age == null || i.age < AI_MIN_AGE) return { ok: false, why: 'age' };
  if (!i.hasKey) return { ok: false, why: 'key' };
  if (!(i.capUsd > 0)) return { ok: false, why: 'off' };
  if (i.monthCostMicro >= i.capUsd * 1_000_000 || i.monthCostMicro + (i.reserveMicro ?? 0) > i.capUsd * 1_000_000) return { ok: false, why: 'budget' };
  if (kind === 'chat' && i.todayChats >= AI_DAILY_CHATS) return { ok: false, why: 'daily' };
  return { ok: true, left: Math.max(0, AI_DAILY_CHATS - i.todayChats) };
}

/** 환경변수 COACH_AI_MONTHLY_USD — 없거나 읽을 수 없으면 기본 $30, 0 이면 AI 끔(비상 스위치) */
export function capUsdOf(raw: string | undefined): number {
  if (raw == null || raw.trim() === '') return AI_DEFAULT_MONTHLY_USD;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : AI_DEFAULT_MONTHLY_USD;
}

/** 대화 칸에 보이는 한 줄 — 단추 조정은 그대로 된다. 앱 문구라 한국어는 격식체(2026-12-11) */
export const AI_BLOCK_TEXT: Record<AiBlock, string> = {
  consent: 'AI 대화는 동의한 뒤에 사용할 수 있습니다.',
  age: 'AI 대화는 만 14세부터 사용할 수 있습니다.',
  key: '지금은 AI 대화를 사용할 수 없습니다. 버튼으로는 계속 바꿀 수 있습니다.',
  off: '지금은 AI 대화를 쉬고 있습니다. 버튼으로는 계속 바꿀 수 있습니다.',
  budget: '이번 달 AI 대화 사용량이 끝났습니다. 버튼으로는 계속 바꿀 수 있습니다.',
  daily: '오늘 대화를 모두 사용했습니다. 내일 다시 이야기할 수 있습니다. 버튼으로는 계속 바꿀 수 있습니다.',
};

const AI_BLOCK_L10N: Record<'en' | 'ja', Record<AiBlock, string>> = {
  en: {
    consent: 'AI chat is available after you agree.',
    age: 'AI chat is available from age 14.',
    key: 'AI chat isn’t available right now. You can still make changes with the buttons.',
    off: 'AI chat is paused right now. You can still make changes with the buttons.',
    budget: 'This month’s AI chat allowance is used up. You can still make changes with the buttons.',
    daily: 'You’ve used today’s chats. You can talk again tomorrow. You can still make changes with the buttons.',
  },
  ja: {
    consent: 'AIチャットは同意すると使えます。',
    age: 'AIチャットは14歳から使えます。',
    key: '現在AIチャットは使えません。ボタンでの変更は引き続きできます。',
    off: '現在AIチャットは休止中です。ボタンでの変更は引き続きできます。',
    budget: '今月のAIチャットの利用枠が終わりました。ボタンでの変更は引き続きできます。',
    daily: '今日のチャットはすべて使いました。明日また話せます。ボタンでの変更は引き続きできます。',
  },
};

/** 그 언어의 막힘 한 줄 — 모르는 언어는 한국어 */
export const aiBlockText = (why: AiBlock, locale: unknown): string =>
  locale === 'en' || locale === 'ja' ? AI_BLOCK_L10N[locale][why] : AI_BLOCK_TEXT[why];

/**
 * 막힌 대화를 다시 쓸 수 있는 때(COACH-UX-135 2) — 서버가 세는 창 그대로(app/actions/coach-chat.ts windowsOf: 한국 날짜의 자정 · 그달 1일).
 * 하루 상한은 다음 한국 자정, 월 비용은 다음 달 1일 한국 자정. 그 밖의 막힘(동의 · 나이 · 열쇠 · 끔)은 정해진 때가 없다 — null.
 */
export function aiResetAt(why: AiBlock, now: Date): Date | null {
  if (why !== 'daily' && why !== 'budget') return null;
  const kst = new Date(now.getTime() + 9 * 3_600_000);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth();
  const d = kst.getUTCDate();
  /* 한국 자정 = UTC 전날 15:00 */
  return why === 'daily' ? new Date(Date.UTC(y, m, d + 1) - 9 * 3_600_000) : new Date(Date.UTC(y, m + 1, 1) - 9 * 3_600_000);
}
