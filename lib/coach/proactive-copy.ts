import type { CoachLocale } from '@/lib/coach/locale';

/**
 * 코치가 먼저 보내는 시간 알림의 글(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 2 · 4절) — 순수 파일 · 검토한 고정 문장(생성 AI 0회).
 * 앱이 쓰는 글이라 한국어는 격식체(질문만 ~요, docs/designs/ui-direction-2026-10.md 0절). 잠금 화면 기본 문장에는 몸 상태 · 통증 · 목표 내용 ·
 * 기록 내용 · 거친 대사가 없다. 요약 숫자(최분석)는 사용자가 '요약 숫자'를 고른 때만, 거친 문장(김강단)은 따로 확인한 때만.
 * 운동을 안 했다고 단정하는 말은 없다 — 앱이 아는 것은 '기록이 아직 없다'뿐이다. 제목은 지금 코치의 표시 이름(lib/coach/names.ts).
 */
export type NudgeKind = 'weekly' | 'kang-start' | 'park-week' | 'park-return' | 'choi-evening' | 'rule-game' | 'rule-bullpen';
export const NUDGE_KINDS: readonly NudgeKind[] = ['weekly', 'kang-start', 'park-week', 'park-return', 'choi-evening', 'rule-game', 'rule-bullpen'];

const BODY: Record<NudgeKind, Record<CoachLocale, string>> = {
  /* 어느 주인지 말하지 않는다 — 월요일에 가면 지난주를 돌아본다(2026-12-11 최종 검수). 어느 주인지는 알림이 여는 리뷰 카드가 말한다 */
  weekly: { ko: '한 주 훈련 리뷰가 준비되었습니다.', en: 'Your weekly training review is ready.', ja: '1週間のトレーニングの振り返りができました。' },
  'kang-start': { ko: '오늘 운동을 시작할 시간입니다.', en: 'It’s time to start today’s workout.', ja: '今日のトレーニングを始める時間です。' },
  'park-week': { ko: '이번 주 훈련 목표를 달성했습니다.', en: 'You reached this week’s training goal.', ja: '今週のトレーニング目標を達成しました。' },
  'park-return': { ko: '다시 시작한 첫 훈련을 기록했습니다.', en: 'Your first workout back is on the record.', ja: '再開後の最初のトレーニングを記録しました。' },
  'choi-evening': { ko: '새 기록 요약이 준비되었습니다.', en: 'A new summary of your records is ready.', ja: '新しい記録のまとめができました。' },
  /* 맡긴 일(lib/coach/rules.ts) — 날짜 · 기록 숫자는 대화에서만 */
  'rule-game': { ko: '일정과 훈련 계획에서 확인할 내용이 있습니다.', en: 'There’s something to check between your schedule and training plan.', ja: '予定とトレーニング計画に確認したいことがあります。' },
  'rule-bullpen': { ko: '새 기록 비교가 준비되었습니다.', en: 'A new record comparison is ready.', ja: '新しい記録の比較ができました。' },
};

/** 김강단 시작 알림의 거친 문장 — 강한 표현 + 잠금 화면 거친 문구를 따로 확인한 때만(lib/coach/notify-prefs.ts ROUGH_PUSH_V). 욕 · 욕처럼 들리는 말 없음 */
export const ROUGH_START: Record<CoachLocale, string> = {
  ko: '미루기는 여기까지입니다. 첫 동작부터 시작하십시오.',
  en: 'No more putting it off. Start with the first move.',
  ja: '先延ばしはここまでです。最初の動きから始めてください。',
};

const WEEKDAY: Record<CoachLocale, string[]> = {
  ko: ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ja: ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'],
};

/** 최분석 요약 숫자(사용자가 '요약 숫자'를 고른 때만) — 비교의 기준과 사실 하나. 숫자의 차이를 실력으로 해석하지 않는다 */
export function choiSummary(locale: CoachLocale, c: { weekday: number; thisWeek: number; lastWeek: number }): string {
  const d = WEEKDAY[locale][c.weekday] ?? '';
  if (locale === 'en') return `Through ${d}: ${c.thisWeek} ${c.thisWeek === 1 ? 'session' : 'sessions'} this week · ${c.lastWeek} last week`;
  if (locale === 'ja') return `${d}まで: 今週の練習${c.thisWeek}回 · 先週${c.lastWeek}回`;
  return `이번 주 ${d}까지 훈련 ${c.thisWeek}회 · 지난주 ${c.lastWeek}회`;
}

export type NudgeText = { body: string; variant: 'default' | 'summary' | 'rough' };

/**
 * 보낼 본문 — kind · 언어 · 고른 미리보기. rough 는 김강단 시작 알림에만(보내기 직전에 효력을 다시 본 값), summary 는 최분석에만(요약 숫자를 고른 때).
 */
export function nudgeBody(kind: NudgeKind, locale: CoachLocale, opts: { rough?: boolean; summary?: { weekday: number; thisWeek: number; lastWeek: number } | null } = {}): NudgeText {
  if (kind === 'kang-start' && opts.rough) return { body: ROUGH_START[locale], variant: 'rough' };
  if (kind === 'choi-evening' && opts.summary) return { body: choiSummary(locale, opts.summary), variant: 'summary' };
  return { body: BODY[kind][locale], variant: 'default' };
}

/** 모든 언어의 기본 본문(잠금 화면 규칙 시험용) */
export const ALL_DEFAULT_BODIES: readonly string[] = Object.values(BODY).flatMap((x) => Object.values(x));
