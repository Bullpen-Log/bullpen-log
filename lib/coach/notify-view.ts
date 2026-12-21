import type { ItemView } from '@/lib/coach/delegation';
import type { CoachLocale } from '@/lib/coach/locale';
import type { NudgeKind } from '@/lib/coach/proactive-copy';
import type { RuleId } from '@/lib/coach/rules';
import type { CoachId } from '@/lib/coach/style';

/**
 * 코치 알림 시간 설정 화면에 주는 값(2026-12-11, 약속 — 서버 app/actions/coach-notify.ts 가 만들고 앱 native/src/coach/notify-settings.tsx 가 그린다). 순수 파일.
 * 시각은 하루의 분(0~1439), 요일은 0 일 ~ 6 토, 날짜는 계정 시간대의 현지 날짜(YYYY-MM-DD).
 */
export type CoachNotifyView = {
  /** 기존 '코치가 먼저 말 걸기'(우산 스위치) — 끄면 모든 코치 알림이 멈춘다 */
  nudges: boolean;
  /** 시간 알림 — 사용자가 따로 켠 뒤에만 */
  on: boolean;
  /** 확인한 계정 시간대 · 이 요청 기기의 시간대(켤 때 확인받는 값) */
  tz: string | null;
  deviceTz: string | null;
  locale: CoachLocale;
  quiet: { start: number; end: number };
  mode: 'normal' | 'brief';
  pausedUntil: string | null;
  weekly: { day: number; minute: number };
  /**
   * 김강단 시작 시각 — 요일마다 실제로 쓰는 값(직접 정한 시각, 없으면 확인한 습관 시각 — lib/coach/notify-prefs.ts effectiveStart). 한 요일을 바꾸면
   * 직접 정한 시각이 되고, 지우면 그 요일은 직접 · 습관 모두 꺼진다(2026-12-11 감사 17).
   */
  start: (number | null)[];
  evening: number;
  preview: 'private' | 'summary';
  roughPush: boolean;
  /** 지금 코치가 김강단이고 거친 코칭이 켜져 있어 잠금 화면 거친 문구를 고를 수 있나 */
  roughAvailable: boolean;
  /** 거친 문구 확인의 판(lib/coach/notify-prefs.ts ROUGH_PUSH_V) · 보여 줄 거친 문구(lib/coach/proactive-copy.ts ROUGH_START) */
  roughAckV: number;
  roughSample: string;
  /**
   * 확인 전 습관 시각 제안(lib/coach/habit.ts) — 받으면 그 요일들의 습관 시작 시각이 된다(직접 정한 시각은 그대로). 직접 정한 요일은 빠져 있다. 없으면 null.
   * key 는 보인 제안의 열쇠(요일 · 분 · 시간대) — 확인 · 넘기기 때 habitKey 로 그대로 돌려보낸다. 그새 기록 · 설정 · 시간대가 바뀌어 제안이 달라졌으면
   * setCoachNotify 가 code 'habit-stale' 과 새 화면(view)을 돌려준다(2026-12-11 감사 17).
   */
  habit: { key: string; days: number[]; minute: number } | null;
  /** 싱커 앱 푸시를 받을 기기가 있나 */
  hasPush: boolean;
  coach: CoachId;
  /** 지금 코치가 보내는 알림 종류 */
  kinds: NudgeKind[];
  /** 오늘 '이미 했음' · '오늘 건너뛰기'를 눌렀나 */
  todayReply: 'done' | 'skip' | null;
  today: string;
  /** 코치에게 맡기기 — 서버가 열었을 때만(없으면 화면에 안 보인다). stale: 동의가 바뀌어 다시 켜야 한다 */
  items?: ItemView[];
  rules?: { id: RuleId; on: boolean; stale: boolean; since: string | null }[];
  /** 맡긴 일의 최근 기록(새것부터) — 종류 · 날 · 결과 코드만 */
  ruleLog?: { id: string; rule: RuleId; on: string; result: 'sent' | 'waiting' | 'stopped' }[];
};

/** 코치마다 먼저 보내는 알림 — 주간 리뷰는 모든 코치(기존 주간 리뷰와 하나로 합친다), 나머지는 코치마다 다르다(설계 2절) */
export const NUDGE_KINDS_OF: Record<CoachId, NudgeKind[]> = {
  ai: ['weekly'],
  kang: ['weekly', 'kang-start'],
  park: ['weekly', 'park-week', 'park-return'],
  choi: ['weekly', 'choi-evening'],
};
