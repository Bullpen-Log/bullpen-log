import type { CoachLocale } from '@/lib/coach/locale';
import { mondayOf } from '@/lib/coach/proactive-time';
import { shiftDateKey } from '@/lib/pitch-stats';

/**
 * 최분석 저녁 요약의 비교 기준 · 글 · 주소(2026-12-11 감사 18) — 순수 파일 · 생성 AI 0회.
 * 셈(lib/coach/proactive-plan.ts choiFacts)은 '마친 정규 운동이 있었던 서로 다른 날'의 수다 — 세션 수가 아니다. 그래서 글도 날로 말한다
 * (예전 글은 '훈련 2회 · 2 sessions · 練習2回'로 세션처럼 읽혔다). 비교는 이번 주 월요일 ~ 그날 vs 지난주 월요일 ~ 같은 요일. 숫자의 차이를 실력으로 해석하지 않는다.
 * 주소는 기록 탭 통계에 그 날짜 · 두 기간 · 단위를 싣는다 — 옛 앱은 date · cat · view 만 읽고 나머지는 무시한다(native/src/records/intent.ts).
 */
export type ChoiCompare = { from: string; through: string; cmpFrom: string; cmpTo: string };

/** 그 현지 날짜의 비교 기간 — 이번 주(월요일 ~ 그날) · 지난주(월요일 ~ 같은 요일) */
export function choiCompareOf(localDate: string): ChoiCompare {
  const from = mondayOf(localDate);
  return { from, through: localDate, cmpFrom: shiftDateKey(from, -7), cmpTo: shiftDateKey(localDate, -7) };
}

/** 알림을 누르면 가는 곳 — 기록 탭 통계 + 그 날짜 · 비교 기간 · 단위(운동한 날) */
export function choiStatsLink(localDate: string): string {
  const c = choiCompareOf(localDate);
  return `/records?cat=training&view=stats&date=${c.through}&from=${c.from}&cmpFrom=${c.cmpFrom}&cmpTo=${c.cmpTo}&metric=days`;
}

const WEEKDAY: Record<CoachLocale, string[]> = {
  ko: ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ja: ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'],
};

/** 요약 숫자(사용자가 '요약 숫자'를 고른 때만) — 운동한 날 수. 한국어는 앱 글의 격식(명사로 끝맺음) */
export function choiDaysSummary(locale: CoachLocale, c: { weekday: number; thisWeek: number; lastWeek: number }): string {
  const d = WEEKDAY[locale][c.weekday] ?? '';
  if (locale === 'en') {
    const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
    return `Through ${d}: trained ${days(c.thisWeek)} this week · ${days(c.lastWeek)} last week`;
  }
  if (locale === 'ja') return `${d}まで: 今週のトレーニング日数${c.thisWeek}日 · 先週${c.lastWeek}日`;
  return `이번 주 ${d}까지 훈련한 날 ${c.thisWeek}일 · 지난주 ${c.lastWeek}일`;
}
