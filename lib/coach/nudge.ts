/**
 * 코치가 먼저 말 걸기(docs/designs/ai-coach-knowledge-memory.md 8절 3단계) — 정해진 문장(AI 아님 · 돈 안 듦). 순수 파일.
 * - 목표: 정한 종류 투구 기록이 올라오면 그 자리에서 '어땠어요?'(목표 카드와 같은 글), 확인할 날 18시에 한 번, 그날 기록이 없으면 다음 날 18시에 한 번.
 * - 통증: 체크인에 어깨 · 팔꿈치 통증을 적으면 대화에 코치 말 한 마디(쉬기 먼저 · 오늘 운동 화면 단추).
 * - 3D 다시 재기: 메커니즘 처방을 마쳤는데 다시 안 쟀거나 마지막 3D 가 4주 넘었으면 18시에 대화에 한 마디(3D 동작 분석 단추).
 * 하루 두 번까지(통증 말은 상한 밖) · 같은 글은 하루 한 번 · 코치 설정에서 끈다. 폰 알림 글은 잠금 화면에 보이므로 몸 상태 낱말을 넣지 않는다.
 * 2026-12-11: 보내기 · 상한 · 중복 막기는 장부(lib/coach/nudge-ledger.ts)의 안정된 사건 열쇠로(lib/coach/nudge-send.ts). 보내는 폰 알림 글은 격식체 · 언어마다
 * (nudgePushText), 대화 글은 계정 언어의 말투로(nudgeChatText). 옛 본문(push) · 옛 제목은 배포 날 다시 보내지 않게 찾는 전환용으로만 남는다.
 */
import { dayWord, goalCardOf, type CoachGoalState, type GoalLog } from '@/lib/coach/goal';
import { withJosa } from '@/lib/korean';
import type { CoachAct } from '@/lib/coach/act';
import { DEFAULT_COACH_LOCALE, isCoachLocale, type CoachLocale } from '@/lib/coach/locale';
import { coachName } from '@/lib/coach/names';
import { COACH_NAMES, effectiveStyle, type CoachId, type CoachStyle, type Speech } from '@/lib/coach/style';

/** 하루(한국 날짜) 먼저 거는 말 상한 — 주간 돌아보기 알림은 안 센다 */
export const NUDGE_DAILY_CAP = 2;
/** 옛 알림 제목 — 2026-12-09 전에 보낸 알림. 상한 · 같은 글 셈은 옛 제목과 모든 코치 이름을 함께 찾는다(코치를 바꿔도 같은 알림을 다시 안 보낸다) */
export const NUDGE_TITLE = '코치';
/**
 * 옛 코치 알림을 찾을 때 쓰는 제목들(옛 제목 + 네 코치의 한국어 이름) — 2026-12-11 부터 보내기 · 중복 막기는 장부(lib/coach/nudge-ledger.ts)의
 * 안정된 사건 열쇠로 한다. 이 목록 · 옛 본문(push)은 배포 날 이미 보낸 알림을 다시 보내지 않게 찾는 전환용 열쇠로만 남긴다.
 */
export const NUDGE_TITLES: readonly string[] = [NUDGE_TITLE, ...Object.values(COACH_NAMES)];
/** 알림 제목 — 지금 고른 코치의 그 언어 이름(lib/coach/names.ts, 기본 한국어). 몸 상태 낱말이 없는 이름만 */
export const nudgeTitleOf = (s: CoachStyle, locale: unknown = DEFAULT_COACH_LOCALE) => coachName(effectiveStyle(s).coach, locale).full;
/**
 * 대화에 남길 말 — 코치마다 · 말투마다 검토한 글이 있으면 그 글(2026-12-09 R2, 보통 먼저 거는 말), 없으면 반말을 고른 코치의 반말 글, 아니면 기본 글.
 * 몸 상태 말(통증)은 한국어에서 코치별 글을 두지 않는다 — 검토한 한 가지 글 그대로. 김강단 강한 표현은 정해진 글을 바꾸지 않는다(AI 답에만).
 * 계정 언어가 영어 · 일본어면 같은 사실을 그 언어의 말투로 검토한 글(l10n — Professional/Conversational · 丁寧/親しみ). 없으면 한국어 글.
 */
export const nudgeChatText = (chat: NudgeChat, s: CoachStyle, locale: unknown = DEFAULT_COACH_LOCALE) => {
  const e = effectiveStyle(s);
  const src: ChatCopy = isCoachLocale(locale) && locale !== 'ko' && chat.l10n?.[locale] ? chat.l10n[locale] : chat;
  return src.styled?.[s.coach]?.[e.speech] ?? (e.speech === 'casual' && src.casual ? src.casual : src.text);
};
/** 코치마다 · 말투마다 정해진 글 */
export type StyledText = Partial<Record<CoachId, Record<Speech, string>>>;
type ChatCopy = { text: string; casual?: string; styled?: StyledText };
export type NudgeChat = ChatCopy & { l10n?: Partial<Record<Exclude<CoachLocale, 'ko'>, ChatCopy>>; act: CoachAct | null };

/** 기존 먼저 말 걸기의 안정된 종류 — 장부 열쇠(goal-log:<목표>:<날짜> · goal-day:<목표>:<날짜> · recheck:<날짜> · pain:<현지 날짜>)가 이것으로 시작한다 */
export type LegacyNudgeKind = 'goal-log' | 'goal-day' | 'recheck' | 'pain';

export type Nudge = {
  kind: LegacyNudgeKind;
  /** 목표 확인 날: 미리 한 번(before) · 지나간 다음 날 했어요?(after) */
  variant?: 'before' | 'after';
  /**
   * 옛 폰 알림 글(2026-12-11 전) — 지금은 보내지 않는다(보내는 글은 nudgePushText, 격식체 · 언어마다). 배포 날 이미 보낸 같은 알림을 찾는 전환용 열쇠와
   * 목표 카드의 글(목표 내용이 들어 있어 잠금 화면에는 쓰지 않는다)로만 남긴다.
   */
  push: string;
  /** push 밖에 옛 코드가 같은 사건에 보냈을 본문들(2026-12-11 카드 글이 격식체로 바뀌기 전) — 배포 날 같은 알림을 다시 보내지 않게 찾는 전환용 */
  legacy?: string[];
  /** 누르면 — 목표는 코치 탭(목표 카드가 거기서 답을 받는다) · 대화 말은 대화 창 */
  link: '/coach' | '/coach-chat';
  /**
   * 대화(메인)에 코치 말로 남길 글 · 단추(있으면 AI 동의 · 건강 동의가 있을 때만 보낸다). casual — 반말을 고른 코치의 글(몸 상태 말은 없음).
   * styled — 코치마다 · 말투마다 검토한 글(R2, 보통 먼저 거는 말만). 폰 알림 글(push) · 단추 · 누르면 가는 곳은 코치와 상관없이 같다
   */
  chat?: NudgeChat;
  /** 몸을 지키는 말(통증) — 하루 상한을 안 센다(목표 알림 둘이 먼저 나간 날에도 간다). 같은 날 한 번은 그대로 */
  safety?: true;
  /** 대화 말에 건강정보가 들었다(통증) — 건강 동의도 있어야 대화에 남긴다. 없으면 AI 동의만 */
  health?: true;
};

/**
 * 보내는 폰 알림 글(2026-12-11) — 잠금 화면에 보이므로 몸 상태 · 통증 · 목표 내용 · 기록 내용이 없다. 한국어는 격식체(실제 질문만 ~요,
 * docs/designs/ui-direction-2026-10.md 0절). 통증 안전 알림은 대화에 코치 말을 남겼을 때만 '코치가 메시지를 남겼다'고 하고, 못 남겼으면
 * (AI · 건강 동의 없음) 오늘 운동을 다시 보라는 일반 문장 · 그 화면으로 간다.
 */
const PUSH_TEXT: Record<'goal-log' | 'goal-day-before' | 'goal-day-after' | 'pain-chat' | 'pain-plain' | 'recheck', Record<CoachLocale, string>> = {
  'goal-log': { ko: '정한 목표를 해 본 느낌은 어땠나요?', en: 'How did your goal go?', ja: '決めた目標の手応えはいかがでしたか？' },
  'goal-day-before': { ko: '오늘은 정한 목표를 해 보는 날입니다.', en: 'Today is the day to work on your goal.', ja: '今日は決めた目標に取り組む日です。' },
  'goal-day-after': { ko: '정한 목표를 해 보았나요?', en: 'Did you get to work on your goal?', ja: '決めた目標に取り組めましたか？' },
  'pain-chat': { ko: '오늘 체크인을 보고 코치가 메시지를 남겼습니다.', en: 'Your coach left a message about today’s check-in.', ja: '今日のチェックインを見て、コーチがメッセージを残しました。' },
  'pain-plain': { ko: '오늘 운동 계획을 다시 확인하십시오.', en: 'Please review today’s workout plan.', ja: '今日のトレーニング計画をもう一度確認してください。' },
  recheck: { ko: '3D 동작 분석을 다시 촬영할 때입니다.', en: 'It’s time to film a new 3D motion analysis.', ja: '3D動作分析を撮り直す時期です。' },
};

/** 보내는 글 · 누르면 가는 곳 — chatPosted 는 이번에 대화에 코치 말을 실제로 남겼나 */
export function nudgePushText(n: Nudge, locale: unknown, chatPosted: boolean): { body: string; link: string } {
  const l: CoachLocale = isCoachLocale(locale) ? locale : DEFAULT_COACH_LOCALE;
  if (n.kind === 'pain') return chatPosted ? { body: PUSH_TEXT['pain-chat'][l], link: '/coach-chat' } : { body: PUSH_TEXT['pain-plain'][l], link: '/training' };
  if (n.kind === 'recheck') return { body: PUSH_TEXT.recheck[l], link: n.link };
  if (n.kind === 'goal-day') return { body: PUSH_TEXT[n.variant === 'after' ? 'goal-day-after' : 'goal-day-before'][l], link: n.link };
  return { body: PUSH_TEXT['goal-log'][l], link: n.link };
}

/** 모든 보내는 글(시험 — 몸 상태 낱말 · 줄표 · 격식체) */
export const ALL_PUSH_TEXTS: readonly string[] = Object.values(PUSH_TEXT).flatMap((x) => Object.values(x));

const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** 2026-12-11 전의 '어땠어요?' 카드 글(해요체) — 그날 이미 보낸 옛 알림을 찾는 데만 쓴다 */
const oldHowText = (g: CoachGoalState, hit: string, today: string) =>
  `${g.setOn === today ? '오늘' : `${dayWord(g.setOn, today)}에`} ${withJosa(g.what, '을/를')} 확인해 보기로 했어요. ${hit === today ? '오늘' : dayWord(hit, today)} 던져 보니 어땠어요?`;

/** 투구 기록을 남긴 직후 — 그 기록이 목표 카드를 '어땠어요?'로 바꿨으면(push = 카드 글) */
export function goalLogNudge(goal: CoachGoalState | null, logs: readonly GoalLog[], today: string, savedDate: string): Nudge | null {
  const card = goalCardOf(goal, logs, today);
  return card?.kind === 'how' && card.logDate === savedDate && goal
    ? { kind: 'goal-log', push: card.text, legacy: [oldHowText(goal, card.logDate, today)], link: '/coach' }
    : null;
}

/** 매일 18시 — 확인할 날이면 미리 한 번, 그날 정한 종류 기록 없이 지나갔으면 다음 날 한 번(카드의 '했어요?') */
export function goalDayNudge(goal: CoachGoalState | null, logs: readonly GoalLog[], today: string): Nudge | null {
  if (!goal || goal.status !== 'open' || goal.laterOn === today) return null;
  const card = goalCardOf(goal, logs, today);
  if (!card) return null;
  if (goal.trigger && card.kind === 'waiting' && goal.checkOn === today)
    return { kind: 'goal-day', variant: 'before', push: `오늘 ${goal.trigger}에서 ${withJosa(goal.what, '을/를')} 해 보기로 했어요. 던지고 기록을 남기면 어땠는지 물어볼게요.`, link: '/coach' };
  if (card.kind === 'did' && goal.checkOn === (goal.trigger ? shift(today, -1) : today)) return { kind: 'goal-day', variant: 'after', push: card.text, link: '/coach' };
  return null;
}

export type PainPart = '어깨' | '팔꿈치';

const PAIN_WHERE: Record<Exclude<CoachLocale, 'ko'>, Record<'어깨' | '팔꿈치' | 'both', string>> = {
  en: { 어깨: 'shoulder', 팔꿈치: 'elbow', both: 'shoulder and elbow' },
  ja: { 어깨: '肩', 팔꿈치: '肘', both: '肩と肘' },
};

/**
 * 체크인에 어깨 · 팔꿈치 통증 — 대화에 쉬기 먼저 · 오늘 운동 화면 단추(운동 엔진이 통증을 읽어 오늘 몫을 다시 맞춘다).
 * 한국어는 검토한 한 가지 글, 영어 · 일본어는 같은 사실(쉬기 먼저 · 며칠 이어지면 병원 · 오늘 운동을 다시 볼 수 있음)을 그 언어의 말투로.
 */
export function painNudge(parts: readonly PainPart[]): Nudge | null {
  if (!parts.length) return null;
  const where = parts.length > 1 ? '어깨와 팔꿈치' : parts[0];
  const w = (l: Exclude<CoachLocale, 'ko'>) => PAIN_WHERE[l][parts.length > 1 ? 'both' : parts[0]];
  return {
    kind: 'pain',
    push: '오늘 체크인을 보고 코치가 한마디 남겼어요.',
    link: '/coach-chat',
    safety: true,
    health: true,
    chat: {
      text: `오늘 체크인에 ${where} 통증을 적었어요. 아픈 날은 던지지 말고 쉬는 게 먼저예요. 통증이 며칠 이어지면 병원에서 확인받아요. 오늘 운동은 지금 상태에 맞춰 다시 볼 수 있어요.`,
      l10n: {
        en: {
          text: `You noted ${w('en')} pain in today’s check-in. On a day with pain, rest comes first, so please don’t throw. If the pain lasts a few days, have a doctor check it. You can review today’s workout to fit how you feel now.`,
          casual: `You logged ${w('en')} pain in today’s check-in. When it hurts, skip throwing and rest first. If it sticks around for a few days, get it checked by a doctor. You can redo today’s workout to match how you feel.`,
        },
        ja: {
          text: `今日のチェックインに${w('ja')}の痛みが記録されています。痛みがある日は投げずに休むことを優先しましょう。痛みが数日続く場合は病院で診てもらってください。今日のトレーニングは今の状態に合わせて見直せます。`,
          casual: `今日のチェックインに${w('ja')}の痛みがあったね。痛い日は投げずに休むのが先だよ。痛みが何日か続いたら病院で診てもらおう。今日のトレーニングは今の状態に合わせて見直せるよ。`,
        },
      },
      act: { kind: 'open', screen: 'training' },
    },
  };
}

/** 3D 다시 재기 — 마지막 3D 에서 이만큼 지나면 권하고, 같은 권유도 이 간격에 한 번. 드릴을 이만큼 쉰 사람에게는 안 보낸다 */
export const RECHECK_EVERY_DAYS = 28;
/** 3D 다시 재기 폰 알림 글 — 지난번 보낸 날을 이 글로 찾는다 */
export const RECHECK_PUSH = '3D 동작 분석을 다시 찍어 볼 때예요.';

export type RecheckInput = {
  /** 처방을 시작한 날 · 다 마쳤나 */
  startedOn: string;
  finished: boolean;
  /** 비교 기준 3D 를 둔 날(없으면 처방 시작일) · 다시 잰 3D 를 이은 날들 */
  baselineOn: string | null;
  followupOns: readonly string[];
  /** 메커니즘 세션을 마지막으로 마친 날 */
  lastSessionOn: string | null;
};

const dayGap = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * 매일 18시 — 3D 를 다시 잴 때인가(2026-11-21 김민: AI 코치 검토 3번 — 처방이 효과가 있었는지 재는 고리가 사용자가 스스로 찍을 때만 닫혔다).
 * 처방을 마쳤는데 다시 잰 것이 없거나, 마지막 3D 가 4주 넘었을 때. 좋아졌다 · 나빠졌다는 말하지 않는다(비교는 메커니즘 화면 몫).
 * 최근 사흘 체크인에 팔 통증이 있으면(armPain) 던지라고 권하지 않는다.
 */
export function recheckNudge(x: RecheckInput | null, today: string, lastSentOn: string | null, armPain: boolean): Nudge | null {
  if (!x || armPain) return null;
  if (!x.lastSessionOn || dayGap(x.lastSessionOn, today) > RECHECK_EVERY_DAYS) return null;
  if (lastSentOn && dayGap(lastSentOn, today) < RECHECK_EVERY_DAYS) return null;
  const last = [x.baselineOn ?? x.startedOn, ...x.followupOns].sort().at(-1)!;
  const gap = dayGap(last, today);
  const doneNoCheck = x.finished && x.followupOns.length === 0;
  if (!doneNoCheck && gap < RECHECK_EVERY_DAYS) return null;
  const weeks = Math.floor(gap / 7);
  const since = Math.max(1, Math.floor(dayGap(x.startedOn, today) / 7));
  return {
    kind: 'recheck',
    push: RECHECK_PUSH,
    link: '/coach-chat',
    chat: {
      ...recheckTexts(doneNoCheck, weeks, since),
      l10n: { en: recheckTextsEn(doneNoCheck, weeks, since), ja: recheckTextsJa(doneNoCheck, weeks, since) },
      act: { kind: 'open', screen: 'lab' },
    },
  };
}

/*
 * 3D 다시 재기 글의 영어 · 일본어(2026-12-11) — 한국어 글과 같은 사실 · 같은 찍는 법 · 잇는 법 · 같은 코치별 무게. 좋아졌다 · 나빠졌다는 어느 코치도 말하지 않는다.
 * 영어 Professional(polite) / Conversational(casual), 일본어 丁寧(polite) / 親しみ(casual). 화면 단추 이름은 언어마다 다를 수 있어 따옴표로 박지 않는다.
 */
const enWeeks = (n: number) => (n === 1 ? '1 week' : `${n} weeks`);
const CAPTURE_EN = 'Film it from the same spot and zoom as the first one';
const CONNECT_EN = 'and once the analysis is done, link it as your re-test on the mechanics drill screen.';
function recheckTextsEn(doneNoCheck: boolean, weeks: number, since: number): ChatCopy {
  const tail = `${CAPTURE_EN}, ${CONNECT_EN}`;
  const ai = {
    polite: doneNoCheck
      ? `You’ve completed your mechanics plan. If you film a new 3D motion analysis, you can compare it side by side with your first one. ${tail}`
      : `Your last 3D motion analysis was ${enWeeks(weeks)} ago. It’s been ${enWeeks(since)} since you started the plan, so would you like to film again and compare it with your first one? ${tail}`,
    casual: doneNoCheck
      ? `You finished your mechanics plan. Film a new 3D motion analysis and you can put it side by side with your first one. ${tail}`
      : `Your last 3D motion analysis was ${enWeeks(weeks)} ago. You started the plan ${enWeeks(since)} ago, so want to film again and compare it with your first one? ${tail}`,
  };
  const kangHead = doneNoCheck
    ? ['Your mechanics plan is finished, but there’s no new 3D motion analysis yet.', 'Your mechanics plan is done, but there’s no new 3D motion analysis yet.']
    : [`Your last 3D motion analysis was ${enWeeks(weeks)} ago.`, `Your last 3D motion analysis was ${enWeeks(weeks)} ago.`];
  const parkHead = doneNoCheck
    ? ['You completed your mechanics plan all the way through. That’s steady work.', 'You saw your mechanics plan all the way through. That’s steady work.']
    : ['You recently finished a mechanics drill session. Well done.', 'You just wrapped a mechanics drill session. Nice work.'];
  const parkWhat = doneNoCheck ? 'what you’ve put in' : 'it';
  const choiHead = doneNoCheck
    ? [
        'The plan is finished, and there’s no 3D motion analysis filmed after it yet. So the current records can’t show whether your motion changed from before the plan to after it.',
        'The plan’s finished, and there’s no 3D motion analysis filmed after it yet. So the current records can’t show whether your motion changed from before the plan to after it.',
      ]
    : [
        `Your last 3D motion analysis was ${enWeeks(weeks)} ago, and you’re in week ${since} of the plan. Your records can’t show yet whether your motion has changed since then.`,
        `Your last 3D motion analysis was ${enWeeks(weeks)} ago, and you’re in week ${since} of the plan. The records can’t show yet whether your motion has changed since then.`,
      ];
  return {
    text: ai.polite,
    casual: ai.casual,
    styled: {
      ai,
      kang: {
        polite: `${kangHead[0]} Re-filming is easy to put off. Film it once at your next bullpen. ${tail}`,
        casual: `${kangHead[1]} Re-filming is easy to put off. Get it filmed once at your next bullpen. ${tail}`,
      },
      park: {
        polite: `${parkHead[0]} If you film one now, you can see ${parkWhat} next to your first one. ${tail}`,
        casual: `${parkHead[1]} Film one now and you can see ${parkWhat} next to your first one. ${tail}`,
      },
      choi: {
        polite: `${choiHead[0]} There’s one thing to check. ${CAPTURE_EN} so the two can be compared, ${CONNECT_EN}`,
        casual: `${choiHead[1]} One thing to check. ${CAPTURE_EN} so the two can be compared, ${CONNECT_EN}`,
      },
    },
  };
}

const CAPTURE_JA = { polite: '最初と同じ位置・倍率で撮影し', casual: '最初と同じ位置・倍率で撮って' } as const;
const CONNECT_JA = {
  polite: '分析が終わったらメカニクスドリルの画面で再測定の結果としてつなげてください。',
  casual: '分析が終わったらメカニクスドリルの画面で再測定の結果としてつなげよう。',
} as const;
function recheckTextsJa(doneNoCheck: boolean, weeks: number, since: number): ChatCopy {
  const tail = { polite: `${CAPTURE_JA.polite}、${CONNECT_JA.polite}`, casual: `${CAPTURE_JA.casual}、${CONNECT_JA.casual}` };
  const ai = {
    polite: doneNoCheck
      ? `メカニクスの処方をすべて終えました。3D動作分析を撮り直すと、最初のものと並べて比べられます。${tail.polite}`
      : `前回の3D動作分析は${weeks}週間前です。処方を始めて${since}週間たったので、撮り直して最初と比べてみませんか？${tail.polite}`,
    casual: doneNoCheck
      ? `メカニクスの処方を全部終えたね。3D動作分析を撮り直すと、最初のものと並べて比べられるよ。${tail.casual}`
      : `前回の3D動作分析は${weeks}週間前だね。処方を始めて${since}週間たったから、撮り直して最初と比べてみない？${tail.casual}`,
  };
  const kangHead = doneNoCheck
    ? ['メカニクスの処方は終えましたが、撮り直した3D動作分析がまだありません。', 'メカニクスの処方は終えたけど、撮り直した3D動作分析がまだないね。']
    : [`前回の3D動作分析は${weeks}週間前です。`, `前回の3D動作分析は${weeks}週間前だよ。`];
  const parkHead = doneNoCheck
    ? ['メカニクスの処方を最後までやり遂げました。こつこつ続けてきた成果です。', 'メカニクスの処方を最後までやり遂げたね。こつこつ続けてきた成果だよ。']
    : ['最近メカニクスドリルのセッションを終えましたね。よくできました。', '最近メカニクスドリルのセッションを終えたね。よくやった。'];
  const parkBody = doneNoCheck
    ? ['今一度撮っておけば、これまでの取り組みを最初のものと並べて見られます。', '今一度撮っておけば、これまでの取り組みを最初のものと並べて見られるよ。']
    : ['今一度撮っておけば、最初のものと並べて見られます。', '今一度撮っておけば、最初のものと並べて見られるよ。'];
  const choiHead = doneNoCheck
    ? [
        '処方は終わりましたが、その後に撮影した3D動作分析はまだありません。そのため、処方の前後で動作が変わったかどうかは今の記録からは分かりません。',
        '処方は終わったけど、その後に撮った3D動作分析はまだない。だから処方の前後で動作が変わったかは今の記録からは分からない。',
      ]
    : [
        `前回の3D動作分析は${weeks}週間前で、処方は${since}週目です。その後に動作が変わったかどうかは、まだ記録からは分かりません。`,
        `前回の3D動作分析は${weeks}週間前で、処方は${since}週目だ。その後に動作が変わったかは、まだ記録からは分からない。`,
      ];
  return {
    text: ai.polite,
    casual: ai.casual,
    styled: {
      ai,
      kang: {
        polite: `${kangHead[0]}撮り直しは後回しにしがちです。次のブルペンで一度だけ撮りましょう。${tail.polite}`,
        casual: `${kangHead[1]}撮り直しは後回しにしがちだ。次のブルペンで一度だけ撮ろう。${tail.casual}`,
      },
      park: {
        polite: `${parkHead[0]}${parkBody[0]}${tail.polite}`,
        casual: `${parkHead[1]}${parkBody[1]}${tail.casual}`,
      },
      choi: {
        polite: `${choiHead[0]}確認することは一つです。比べられるように${tail.polite}`,
        casual: `${choiHead[1]}確認することは一つだ。比べられるように${tail.casual}`,
      },
    },
  };
}

/** 찍는 법 · 잇는 법(모든 코치가 같은 사실) */
const CAPTURE = { polite: '처음과 같은 자리 · 배율로 찍고', casual: '처음과 같은 자리 · 배율로 찍고' } as const;
const CONNECT = {
  polite: "분석이 끝나면 메커니즘 드릴 화면의 '재측정 결과 연결'로 이어요.",
  casual: "분석이 끝나면 메커니즘 드릴 화면의 '재측정 결과 연결'로 이어.",
} as const;

/**
 * 3D 다시 재기 글(2026-12-09 R2) — 같은 사실(처방을 마쳤나 · 마지막 3D 가 몇 주 전 · 처방 몇 주째)과 같은 찍는 법 · 잇는 법을, 코치마다 다른 무게로.
 * AI 코치: 지금 그대로(고르게) · 김강단: 미루기 쉬운 일이라 다음 불펜에 한 번만, 첫 행동 하나 · 박응원: 기록된 노력(다 마친 처방 · 최근 세션 — 실력이 늘었다고도, 기록에 없는 기간을 이어 왔다고도 안 한다)
 * · 최분석: 본 것과 아직 모르는 것을 가르고 확인할 것 하나. 좋아졌다 · 나빠졌다는 어느 코치도 말하지 않는다(비교는 메커니즘 화면 몫). AI 아님 · 돈 안 듦.
 */
function recheckTexts(doneNoCheck: boolean, weeks: number, since: number): { text: string; casual: string; styled: StyledText } {
  const ai = {
    polite: doneNoCheck
      ? `메커니즘 처방을 다 마쳤어요. 3D 동작 분석을 다시 찍으면 처음 것과 나란히 견줄 수 있어요. ${CAPTURE.polite}, ${CONNECT.polite}`
      : `마지막 3D 동작 분석이 ${weeks}주 전이에요. 처방을 시작한 지 ${since}주 됐으니 다시 찍어 처음과 견줘 볼까요? ${CAPTURE.polite}, ${CONNECT.polite}`,
    casual: doneNoCheck
      ? `메커니즘 처방을 다 마쳤어. 3D 동작 분석을 다시 찍으면 처음 것과 나란히 견줄 수 있어. ${CAPTURE.casual}, ${CONNECT.casual}`
      : `마지막 3D 동작 분석이 ${weeks}주 전이야. 처방을 시작한 지 ${since}주 됐으니 다시 찍어서 처음과 견줘 볼까? ${CAPTURE.casual}, ${CONNECT.casual}`,
  };
  const head = doneNoCheck
    ? {
        kang: ['메커니즘 처방은 다 마쳤는데 다시 찍은 3D 동작 분석이 아직 없어요.', '메커니즘 처방은 다 마쳤는데 다시 찍은 3D 동작 분석이 아직 없어.'],
        park: ['메커니즘 처방을 끝까지 마쳤어요. 꾸준히 이어 온 거예요.', '메커니즘 처방을 끝까지 마쳤어. 꾸준히 이어 온 거야.'],
        choi: [
          '처방은 다 마쳤고, 그 뒤에 찍은 3D 동작 분석은 아직 없어요. 그래서 처방 전후로 동작이 달라졌는지는 지금 기록으로는 알 수 없어요.',
          '처방은 다 마쳤고, 그 뒤에 찍은 3D 동작 분석은 아직 없어. 그래서 처방 전후로 동작이 달라졌는지는 지금 기록으로는 알 수 없어.',
        ],
      }
    : {
        kang: [`마지막 3D 동작 분석이 ${weeks}주 전이에요.`, `마지막 3D 동작 분석이 ${weeks}주 전이야.`],
        /* 입력이 알려 주는 것은 처방 시작일과 최근 세션 하나뿐 — 몇 주 동안 이어 왔다고 하지 않고 기록된 최근 세션을 칭찬한다(R2 마지막) */
        park: ['최근에 메커니즘 드릴 세션을 마쳤네요, 잘했어요.', '최근에 메커니즘 드릴 세션을 마쳤네, 잘했어.'],
        choi: [
          `마지막 3D 동작 분석은 ${weeks}주 전이고, 처방은 ${since}주째예요. 그 뒤로 동작이 달라졌는지는 아직 기록으로 알 수 없어요.`,
          `마지막 3D 동작 분석은 ${weeks}주 전이고, 처방은 ${since}주째야. 그 뒤로 동작이 달라졌는지는 아직 기록으로 알 수 없어.`,
        ],
      };
  return {
    text: ai.polite,
    casual: ai.casual,
    styled: {
      ai,
      kang: {
        polite: `${head.kang[0]} 다시 찍기는 미루기 쉬워요. 다음 불펜 때 한 번만 찍어요. ${CAPTURE.polite}, ${CONNECT.polite}`,
        casual: `${head.kang[1]} 다시 찍기는 미루기 쉬워. 다음 불펜 때 한 번만 찍자. ${CAPTURE.casual}, ${CONNECT.casual}`,
      },
      park: doneNoCheck
        ? {
            polite: `${head.park[0]} 지금 한 번 찍어 두면 그동안 해 온 것을 처음 것과 나란히 볼 수 있어요. ${CAPTURE.polite}, ${CONNECT.polite}`,
            casual: `${head.park[1]} 지금 한 번 찍어 두면 그동안 해 온 걸 처음 것과 나란히 볼 수 있어. ${CAPTURE.casual}, ${CONNECT.casual}`,
          }
        : {
            polite: `${head.park[0]} 지금 한 번 찍어 두면 처음 것과 나란히 볼 수 있어요. ${CAPTURE.polite}, ${CONNECT.polite}`,
            casual: `${head.park[1]} 지금 한 번 찍어 두면 처음 것과 나란히 볼 수 있어. ${CAPTURE.casual}, ${CONNECT.casual}`,
          },
      choi: {
        polite: `${head.choi[0]} 확인할 것은 하나예요. ${CAPTURE.polite} 견줄 수 있게, ${CONNECT.polite}`,
        casual: `${head.choi[1]} 확인할 건 하나야. ${CAPTURE.casual} 견줄 수 있게, ${CONNECT.casual}`,
      },
    },
  };
}

/**
 * 오늘 이미 보낸 글들(같은 제목) → 이 말을 보내도 되나 — 옛 알림(장부가 생기기 전) 셈. 지금은 배포 날의 전환용(lib/coach/nudge-send.ts):
 * 옛 본문이 같으면 이미 보낸 것, 옛 알림 수는 장부의 하루 상한에 더한다.
 */
export function nudgeAllowed(sentToday: readonly (string | null)[], n: Pick<Nudge, 'push' | 'safety'> & Partial<Omit<Nudge, 'push' | 'safety'>>): boolean {
  return (n.safety || sentToday.length < NUDGE_DAILY_CAP) && !sentToday.includes(n.push);
}
