/**
 * 새 대화 첫 화면 추천(COACH-UX-135 6) — 서버가 확인한 사실로만 고른다. 최대 2개, 오늘 팔 통증이 있으면 그것이 먼저.
 * 확인된 사실이 없으면 기본 질문 하나. 코치와 처음 이야기하는 사람에게는 코치가 무엇을 하는지 한 줄(intro).
 * 순수 파일(시험: scripts/coach-ux135-selftest.mts) — 글은 앱(native/src/coach/i18n-ux.ts starter*)이 언어대로 쓴다.
 */
export type StarterKey = 'pain' | 'throw' | 'week' | 'base';
export type StarterFacts = {
  /** 오늘 체크인에 어깨 · 팔꿈치 '통증' */
  armPainToday: boolean;
  /** 최근 3일 안 저장된 투구 기록(가장 최근 것) */
  lastThrow: { date: string; type: string } | null;
  /** 이번 주 코치 계획이 있다 */
  hasWeek: boolean;
  /** 코치와 주고받은 말이 아직 없다 */
  firstChat: boolean;
};
export type Starters = { keys: StarterKey[]; intro: boolean; lastThrow: { date: string; type: string } | null };

export const STARTER_MAX = 2;

export function startersOf(f: StarterFacts): Starters {
  const keys: StarterKey[] = [];
  if (f.armPainToday) keys.push('pain');
  if (f.lastThrow) keys.push('throw');
  if (f.hasWeek) keys.push('week');
  if (keys.length < STARTER_MAX) keys.push('base');
  return { keys: keys.slice(0, STARTER_MAX), intro: f.firstChat, lastThrow: f.lastThrow };
}
