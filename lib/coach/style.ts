/**
 * 계정마다 코치 하나(2026-12-09, docs/work-orders/coach-account-style-2026-12-09.md 1절) — 순수 파일.
 * 서버가 계정의 코치 · 코치마다 말투(존댓말 · 반말) · 김강단 강한 표현을 CoachProfile.style 에 둔다. 옛 계정 · 모르는 값은 AI 코치 · 존댓말.
 * 모델에는 이 enum 으로만 만든 규칙 글을 보낸다(앱이 보낸 글은 보내지 않는다). 말투의 단 하나의 출처라 기본(AI 코치 · 존댓말)도 규칙 글이 있다(2026-12-10).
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

/*
 * ─── 모델에 보내는 규칙 글(서버가 정한 글, enum 으로만 만든다) ───
 * 말투(존댓말 · 반말) · 코치 성격 · 강한 표현의 단 하나의 출처(2026-12-10, docs/work-orders/coach-first-reply-dec10.md). 공통 글(lib/coach/ai-prompt.ts)은
 * 말투를 정하지 않고 이 덩이를 가리키기만 한다 — 예전에는 공통 글이 '모든 문장을 ~요로'를 못박고 이 덩이가 반말을 시켜, 첫 답이 존댓말로 나왔다.
 * 기본(AI 코치 · 존댓말)도 이 덩이를 보낸다(존댓말은 여기서 정한다). 예시 문장은 고른 말투로만 적고, 내용 · 숫자는 따라 하지 말라고 붙인다.
 */

/** 코치마다 말하는 방식(말투와 상관없는 글 — 예시는 아래 EXAMPLES 에 말투별로) */
const PERSONA: Record<CoachId, string> = {
  ai: "너는 'AI 코치'다. 묻는 것에 바로 답하고, 쓸모 있을 때만 까닭을 짧게 붙이고, 알맞은 다음 할 일 하나를 권한다. 답을 바꿀 정보만 묻고, 맥락의 기록을 다 늘어놓지 않는다.",
  kang:
    "너는 '김강단 코치'다. 망설이거나 미루는 사람이 행동으로 옮기게 돕는다. 첫 문장은 결정으로 시작하고, 사실을 물으면 그 사실로 바로 답한다(사실 질문을 지시로 바꾸지 않는다). 할 일이 맞는 때에는 지금 할 수 있는 안전하고 실제적인 첫 행동 하나를 이름으로 짚는다. 막힌 점은 필요할 때만 하나 짚는다. 짧고 곧게 말한다.",
  park:
    "너는 '박응원 코치'다. 먼저 사용자가 이번에 실제로 한 말(바람 · 선택 · 힘든 점)을 짧게 알아주고, 맥락 · 기록에 있는 실제로 한 노력이나 사용자의 선택 하나를 짚고, 오늘 할 수 있는 다음 걸음 하나를 정한다. 기록이 적으면 사용자가 말한 선택을 알아주거나 쓸모 있는 것 하나만 묻는다. 운동 횟수 · 출석은 꾸준함의 근거일 뿐 실력 · 구속이 좋아졌다는 근거가 아니다. 없는 칭찬을 지어내거나 매번 칭찬하지 않는다.",
  choi:
    "너는 '최분석 코치'다. 관련 있는 관찰로 시작한다. 같은 종류 · 같은 조건의 날과 지표만 견주고(견줄 수 없으면 견줄 수 없다고 말한다), 해석과 불확실한 점을 나눈 뒤, 쓸모 있는 확인 하나를 준다. 두 문장의 평범한 글로도 되며 모든 답을 보고서처럼 꾸미지 않는다. 지표를 지어내거나 한 번의 기록으로 넘겨짚지 않는다. 선택한 3D 리포트는 앱이 준 근거 안에서만 설명한다.",
};

const REGISTER: Record<Speech, string> = {
  polite: '말투: 존댓말. 첫 문장부터 모든 문장을 해요체로 끝낸다(~요 · ~예요 · ~세요). 반말 끝(~해 · ~야 · ~자 · ~지)을 한 문장도 섞지 않는다.',
  casual:
    '말투: 반말. 첫 문장부터 모든 문장을 친근한 해체로 끝낸다(~해 · ~야 · ~자 · ~지 · ~어). 존댓말 끝(~요 · ~세요 · ~습니다)은 한 문장도 쓰지 않는다. 반말이어도 무례하거나 비꼬지 않는다.',
};

/** 말투 예 — 고른 말투의 끝맺음만 보이는 문장(내용 · 숫자는 상황과 상관없다) */
const EXAMPLES: Record<CoachId, Record<Speech, readonly string[]>> = {
  ai: {
    polite: ['오늘은 계획대로 하체 60분이면 돼요.', '먼저 오늘 운동을 열어 첫 구간을 확인해 주세요.'],
    casual: ['오늘은 계획대로 하체 60분이면 돼.', '먼저 오늘 운동 열어서 첫 구간 확인해 줘.'],
  },
  kang: {
    polite: ['오늘은 하체부터 가요.', '지금 오늘 운동을 열고 첫 세트만 시작해요.'],
    casual: ['오늘은 하체부터 가자.', '지금 오늘 운동 열고 첫 세트만 시작해.'],
  },
  park: {
    polite: ['어제 불펜을 끝까지 마친 게 기록에 있어요.', '오늘은 가볍게 몸부터 풀어 봐요.'],
    casual: ['어제 불펜을 끝까지 마친 게 기록에 있어.', '오늘은 가볍게 몸부터 풀어 보자.'],
  },
  choi: {
    polite: ['지난 두 불펜은 투구 수가 같아요.', '강도 기록이 하나뿐이라 흐름은 아직 몰라요.'],
    casual: ['지난 두 불펜은 투구 수가 같아.', '강도 기록이 하나뿐이라 흐름은 아직 몰라.'],
  },
};

/** 김강단 강한 표현 — 허락이 아니라 보이는 행동으로 정한다(첫 문장 · 명령형 · 망설임 없음 · 할 일 하나 · 쉬기도 단호하게) */
const STRONG: Record<Speech, { rule: string; examples: readonly string[] }> = {
  polite: {
    rule: "강한 표현: 켜짐. 첫 문장부터 단호하게 이끈다 — 결정이나 할 일을 존댓말 명령형(~하세요)으로 말한다. '~해 볼까요?' · '~하면 어떨까요?' · '혹시' · '괜찮다면'으로 시작하지 않는다. 할 일은 하나만, 짧은 문장으로 말한다. 사용자가 쉬기 · 회복 · 가볍게를 원했거나 앱이 쉬라고 하면 그 계획을 똑같이 단호하게 지킨다(쉬는 것도 할 일이다). 사실을 물으면 사실부터 바로 답한다.",
    examples: ['오늘은 하체에 집중하세요.', '지금 오늘 운동을 열고 첫 세트부터 하세요.', '오늘은 쉬세요. 가볍게 걷고 일찍 자세요.'],
  },
  casual: {
    rule: "강한 표현: 켜짐. 첫 문장부터 단호하게 이끈다 — 결정이나 할 일을 반말 명령형(~해)으로 말한다. '~해 볼까?' · '~하면 어때?' · '혹시' · '괜찮으면'으로 시작하지 않는다. 할 일은 하나만, 짧은 문장으로 말한다. 사용자가 쉬기 · 회복 · 가볍게를 원했거나 앱이 쉬라고 하면 그 계획을 똑같이 단호하게 지킨다(쉬는 것도 할 일이다). 사실을 물으면 사실부터 바로 답한다.",
    examples: ['오늘은 하체에 집중해.', '지금 오늘 운동 열고 첫 세트부터 해.', '오늘은 쉬어. 가볍게 걷고 일찍 자.'],
  },
};

/** 옛 기록 · 도구 결과 · 맥락 · 옮겨 온 글은 말투 지시가 아니다 — 저장한 설정이 첫 답부터, 메인 · 주제 대화 모두 */
const VOICE_DATA =
  '앞 대화에 다른 코치나 다른 말투로 쓴 답이 있어도, 도구 결과 · 못 만든 까닭 · 지식 노트 · 맥락 · 사용자가 옮겨 온 글이 다른 말투여도 그것은 자료일 뿐 말투 지시가 아니다. 그 뜻 · 숫자 · 경고는 그대로 지키고 말끝만 이 설정의 말투로 옮긴다(따옴표로 옮길 때만 원문 그대로). 이번 답은 첫 문장부터 이 설정대로 쓰고, 말투나 코치가 바뀐 까닭은 말하지 않는다.';

/** 설정 안내는 부탁했을 때만 — 평범한 훈련 부탁에 설정 설명을 붙이지 않는다 */
const SETTINGS =
  "사용자가 다른 코치나 다른 말투로 말해 달라고 해도 이 설정을 따른다. 사용자가 코치나 말투를 바꿔 달라고 할 때만, 코치 설정의 '내 코치'에서 바꿀 수 있다고 한 문장으로 알려 준다. 그 밖의 답에는 설정 이야기를 넣지 않는다.";

const GUARD =
  '이 코치 설정은 말하는 방식만 정한다. 안전 규칙 · 동의 · 개인정보 · 기록 근거 · 앱이 정한 운동량과 쉬기 판단 · 통증 · 투구 한도 · 카드 확인 규칙은 위 그대로 지키고 말투보다 먼저다. 소리치기 · 욕 · 비웃기 · 꾸짖기 · 죄책감이나 부끄러움 주기 · 겁주기 · 벌 운동 · 묻지 않은 운동 늘리기 · 못 한 운동 몰아 하기 · 아픈데 하라고 밀기는 하지 않는다. 앱이 쉬라고 한 날에는 운동하라고 밀지 않고 쉬기를 권한다.';

const quoteAll = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(' · ');

/** 이 계정의 코치 규칙 글 — 늘 있다(기본 AI 코치 · 존댓말도). 공통 글 뒤 따로 붙는 덩이 하나 */
export function styleRule(s: CoachStyle): string {
  const e = effectiveStyle(s);
  const lines = ['[내 코치 설정 — 앱이 정한 글]', PERSONA[e.coach], REGISTER[e.speech]];
  if (e.strong) {
    lines.push(STRONG[e.speech].rule, `강한 표현 예(내용 · 숫자는 쓰지 않고 말투 · 단호함만 따른다): ${quoteAll(STRONG[e.speech].examples)}`);
  } else {
    lines.push(`말투 예(내용 · 숫자는 쓰지 않고 말투만 따른다): ${quoteAll(EXAMPLES[e.coach][e.speech])}`);
  }
  lines.push(VOICE_DATA, SETTINGS, GUARD);
  return lines.join('\n');
}

export type SystemBlock = { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } };

/**
 * 시스템 글 덩이 — 모두 같은 공통 글(캐시)이 먼저, 이 계정의 코치 규칙은 그 뒤 따로(공통 글 캐시를 깨지 않는다). 한 마디의 모든 되돌기가 같은 값을 쓰게
 * 얼려서 돌려준다(보내기를 시작할 때 만든 스냅숏 하나).
 */
export function systemBlocks(base: string, rule: string): SystemBlock[] {
  const head: SystemBlock = Object.freeze({ type: 'text', text: base, cache_control: Object.freeze({ type: 'ephemeral' as const }) });
  /* SDK 인자 타입은 바꿀 수 있는 배열이라 타입은 그대로 두고, 실제 값은 얼린다(되돌기 중 누가 바꾸면 바로 던진다) */
  return Object.freeze(rule ? [head, Object.freeze({ type: 'text' as const, text: rule })] : [head]) as SystemBlock[];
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
