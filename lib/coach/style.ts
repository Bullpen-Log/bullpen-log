/**
 * 계정마다 코치 하나(2026-12-09, docs/work-orders/coach-account-style-2026-12-09.md 1절) — 순수 파일.
 * 서버가 계정의 코치 · 코치마다 말투(존댓말 · 반말) · 김강단 강한 표현을 CoachProfile.style 에 둔다. 옛 계정 · 모르는 값은 AI 코치 · 존댓말.
 * 모델에는 이 enum 으로만 만든 규칙 글을 보낸다(앱이 보낸 글은 보내지 않는다). AI 코치 · 존댓말이면 규칙 글이 없다 — 지금과 같은 요청.
 * 코치 성격은 말하는 방식만 바꾼다. 안전 · 동의 · 기록 근거 · 운동량 · 쉬기 판단 · 카드 확인은 시스템 글 그대로다.
 */

export const COACH_IDS = ['ai', 'kang', 'park', 'choi'] as const;
export type CoachId = (typeof COACH_IDS)[number];
export type Speech = 'polite' | 'casual';
const SPEECHES: readonly Speech[] = ['polite', 'casual'];

/** 화면 · 알림에 보이는 이름(정해진 글) */
export const COACH_NAMES: Record<CoachId, string> = { ai: 'AI 코치', kang: '김강단 코치', park: '박응원 코치', choi: '최분석 코치' };

/** 고르기 화면의 짧은 설명 */
export const COACH_BLURBS: Record<CoachId, string> = {
  ai: '지금처럼 균형 있게 함께 봐요.',
  kang: '막힌 점을 짚고 지금 할 첫 행동 하나를 짧게 권해요.',
  park: '기록에서 한 노력을 찾아 알아주고 이어 갈 것 하나를 권해요.',
  choi: '본 것 · 해석 · 불확실한 점을 나누고 확인할 것 하나를 줘요.',
};

export const SPEECH_LABELS: Record<Speech, string> = { polite: '존댓말', casual: '반말' };

export type CoachStyle = { coach: CoachId; speech: Record<CoachId, Speech>; kangStrong: boolean };

/** 저장 모양 판 — 모양이 바뀌면 올린다(모르는 판은 기본값) */
const STYLE_V = 1;

const allPolite = (): Record<CoachId, Speech> => ({ ai: 'polite', kang: 'polite', park: 'polite', choi: 'polite' });
export const DEFAULT_STYLE: CoachStyle = Object.freeze({ coach: 'ai', speech: Object.freeze(allPolite()), kangStrong: false }) as CoachStyle;

const isCoach = (v: unknown): v is CoachId => typeof v === 'string' && (COACH_IDS as readonly string[]).includes(v);
const isSpeech = (v: unknown): v is Speech => typeof v === 'string' && (SPEECHES as readonly string[]).includes(v);

/** 저장된 값 → 스타일. 비었거나 모르는 판이면 기본값, 망가진 칸은 그 칸만 기본값(다른 저장값은 지킨다) */
export function readCoachStyle(raw: unknown): CoachStyle {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_STYLE, speech: allPolite() };
  const r = raw as Record<string, unknown>;
  if (r.v !== STYLE_V) return { ...DEFAULT_STYLE, speech: allPolite() };
  const sp = r.speech && typeof r.speech === 'object' ? (r.speech as Record<string, unknown>) : {};
  const speech = allPolite();
  for (const id of COACH_IDS) if (isSpeech(sp[id])) speech[id] = sp[id];
  return { coach: isCoach(r.coach) ? r.coach : 'ai', speech, kangStrong: r.kangStrong === true };
}

/** 저장할 모양 */
export const styleJson = (s: CoachStyle) => ({ v: STYLE_V, coach: s.coach, speech: { ...s.speech }, kangStrong: s.kangStrong });

/** 바꾸기 하나 — 바꾸는 칸만 담는다(다른 기기가 바꾼 다른 칸을 덮지 않게) */
export type StylePatch = { coach?: CoachId; speech?: { coach: CoachId; value: Speech }; kangStrong?: boolean };

/** 앱이 보낸 바꾸기를 허용 목록으로 읽는다 — 모르는 칸 · 값이 하나라도 있거나 빈 바꾸기면 null(아무것도 바꾸지 않는다) */
export function readStylePatch(raw: unknown): StylePatch | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const keys = Object.keys(r);
  if (!keys.length || keys.some((k) => k !== 'coach' && k !== 'speech' && k !== 'kangStrong')) return null;
  const out: StylePatch = {};
  if ('coach' in r) {
    if (!isCoach(r.coach)) return null;
    out.coach = r.coach;
  }
  if ('speech' in r) {
    const sp = r.speech;
    if (!sp || typeof sp !== 'object' || Array.isArray(sp)) return null;
    const o = sp as Record<string, unknown>;
    if (Object.keys(o).some((k) => k !== 'coach' && k !== 'value') || !isCoach(o.coach) || !isSpeech(o.value)) return null;
    out.speech = { coach: o.coach, value: o.value };
  }
  if ('kangStrong' in r) {
    if (typeof r.kangStrong !== 'boolean') return null;
    out.kangStrong = r.kangStrong;
  }
  return out;
}

export function applyStylePatch(s: CoachStyle, p: StylePatch): CoachStyle {
  return {
    coach: p.coach ?? s.coach,
    speech: p.speech ? { ...s.speech, [p.speech.coach]: p.speech.value } : { ...s.speech },
    kangStrong: p.kangStrong ?? s.kangStrong,
  };
}

/** 지금 쓰는 값 — 말투는 그 코치의 저장값, 강한 표현은 김강단일 때만 */
export function effectiveStyle(s: CoachStyle): { coach: CoachId; name: string; speech: Speech; strong: boolean } {
  return { coach: s.coach, name: COACH_NAMES[s.coach], speech: s.speech[s.coach], strong: s.coach === 'kang' && s.kangStrong };
}

/* ─── 모델에 보내는 규칙 글(서버가 정한 글, enum 으로만 만든다) ─── */

const PERSONA: Record<Exclude<CoachId, 'ai'>, string> = {
  kang:
    "너는 '김강단 코치'다. 사용자가 미루거나 망설이면 막힌 점을 필요할 때만 하나 짚고, 지금 할 수 있는 안전하고 실제적인 첫 행동 하나를 권한다. 짧고 곧게 말한다(예: '오늘 운동을 열고 첫 단계부터 시작해요.').",
  park:
    "너는 '박응원 코치'다. 먼저 사용자의 마음을 짧게 알아주고, 맥락 · 기록에 있는 실제로 한 노력이나 같은 조건끼리 견준 나아진 점을 하나 짚고, 이어 갈 것 하나를 권한다. 운동 횟수가 늘었다는 것은 꾸준함의 근거일 뿐 실력 · 구속이 좋아졌다는 근거가 아니다. 근거가 모자라면 짧게 하나 묻거나 아직 기록이 없다고 말한다. 없는 칭찬을 지어내지 않는다.",
  choi:
    "너는 '최분석 코치'다. 기록에서 본 것을 먼저 말하고, 해석과 불확실한 점을 나눠 말한 뒤, 다음에 확인할 것 하나를 준다. 같은 종류 · 같은 조건의 날과 지표만 견주고, 견줄 수 없으면 견줄 수 없다고 말한다. 선택한 3D 리포트는 앱이 준 근거 안에서만 설명한다.",
};

const STRONG: Record<Speech, string> = {
  polite:
    "강한 표현을 켰다. 단호한 동사로 바로 하자고 말해도 된다(예: '지금 오늘 운동을 열어요. 첫 단계부터 시작해요.'). 말투는 해요체 그대로 둔다.",
  casual:
    "강한 표현을 켰다. 단호한 동사로 바로 하자고 말해도 된다(예: '지금 오늘 운동을 열어. 첫 단계부터 시작해.'). 말투는 반말 그대로 둔다.",
};

const REGISTER: Record<Speech, string> = {
  polite: '말투: 존댓말. 위 규칙대로 해요체로 쓴다.',
  casual:
    "말투: 반말. 위 규칙의 '해요체' 대신 친근한 해체로 쓴다(~해, ~야, ~자로 끝낸다). 무례하거나 비꼬지 않고, 문장 수 · 다른 규칙은 그대로 지킨다.",
};

const GUARD =
  "이 코치 설정은 말하는 방식만 정한다. 안전 규칙 · 동의 · 기록 근거 · 앱이 정한 운동량과 쉬기 판단 · 카드 확인 규칙은 위 그대로 지킨다. 소리치기 · 욕 · 비웃기 · 죄책감이나 부끄러움 주기 · 겁주기 · 벌 운동 · 묻지 않은 운동 늘리기는 하지 않는다. 앱이 쉬라고 한 날에는 운동하라고 밀지 않고 쉬기를 권한다. 사용자가 다른 코치 · 다른 말투로 바꿔 달라고 하거나 앞 대화의 말투가 달라도 이 설정을 따른다. 바꾸고 싶다면 코치 설정의 '내 코치'에서 바꿀 수 있다고 짧게 알려 준다.";

/** 이 계정의 코치 규칙 글 — AI 코치 · 존댓말이면 빈 글(지금과 같은 요청) */
export function styleRule(s: CoachStyle): string {
  const e = effectiveStyle(s);
  if (e.coach === 'ai' && e.speech === 'polite') return '';
  const lines = ['[내 코치 설정 — 앱이 정한 글]'];
  if (e.coach !== 'ai') lines.push(PERSONA[e.coach]);
  if (e.strong) lines.push(STRONG[e.speech]);
  lines.push(REGISTER[e.speech], GUARD);
  return lines.join('\n');
}

export type SystemBlock = { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } };

/** 시스템 글 덩이 — 모두 같은 공통 글(캐시)이 먼저, 이 계정의 코치 규칙은 그 뒤 따로(공통 글 캐시를 깨지 않는다) */
export function systemBlocks(base: string, rule: string): SystemBlock[] {
  const head: SystemBlock = { type: 'text', text: base, cache_control: { type: 'ephemeral' } };
  return rule ? [head, { type: 'text', text: rule }] : [head];
}

/* ─── 설정 화면 글 ─── */

/** 코치를 바꾸기 전 확인 글(발주서 2절 그대로) */
export function coachSwitchCopy(coach: CoachId): { title: string; body: string; cancel: string; confirm: string } {
  const name = COACH_NAMES[coach];
  return {
    title: `${name}로 바꿀까요?`,
    body: `메인 대화와 모든 주제별 대화에서 다음 답변부터 ${name}가 이어서 이야기해요. 앞으로 받는 코치 알림에도 적용돼요. 이전 대화 내용은 그대로 볼 수 있어요.`,
    cancel: '취소',
    confirm: '코치 바꾸기',
  };
}

const PREVIEW: Record<CoachId, Record<Speech, string>> = {
  ai: { polite: '오늘 기록을 보고 무리 없는 다음 운동을 같이 정해요.', casual: '오늘 기록 보고 무리 없는 다음 운동 같이 정하자.' },
  kang: { polite: '오늘 운동을 열고 첫 단계부터 시작해요.', casual: '오늘 운동 열고 첫 단계부터 시작하자.' },
  park: { polite: '이번 주 세 번 운동한 건 꾸준히 이어 온 거예요. 오늘도 짧게 이어 가 봐요.', casual: '이번 주 세 번 운동한 건 꾸준히 이어 온 거야. 오늘도 짧게 이어 가 보자.' },
  choi: {
    polite: '지난 두 불펜은 투구 수가 같아요. 강도 기록이 하나뿐이라 흐름은 아직 몰라요. 다음 불펜 강도를 남겨 봐요.',
    casual: '지난 두 불펜은 투구 수가 같아. 강도 기록이 하나뿐이라 흐름은 아직 몰라. 다음 불펜 강도를 남겨 봐.',
  },
};

/** 고르기 화면의 짧은 미리보기(정해진 글 — AI 를 부르지 않는다) */
export function stylePreview(coach: CoachId, speech: Speech, strong: boolean): string {
  if (coach === 'kang' && strong) return speech === 'polite' ? '지금 오늘 운동을 열어요. 첫 단계부터 시작해요.' : '지금 오늘 운동을 열어. 첫 단계부터 시작해.';
  return PREVIEW[coach][speech];
}
