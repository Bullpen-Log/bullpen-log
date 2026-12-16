import type { NotifyPrefs } from '@/lib/coach/notify-prefs';
import type { NudgeKind } from '@/lib/coach/proactive-copy';
import type { DaySlot } from '@/lib/coach/week';

/**
 * 코치에게 맡기기(COACH-V2-5000-R2 12번) — 주간 요약 · 경기 일정 충돌 확인 · 불펜 등록 후 비교. 순수 파일.
 * - 하나씩 켠다. 새 규칙 둘은 처음에 모두 꺼져 있고, 시간 알림(켬 · 계정 시간대 확인)이 켜져 있어야 한다. 주간 요약은 이미 있던 알림이라 끄기만 따로 둔다.
 * - 켤 때의 AI 동의(grant)에 묶는다 — 동의를 거두면 꺼진 것으로 보고, 다시 동의해도 저절로 켜지지 않는다.
 * - 켠 뒤에 생긴 일만 본다(at). 하루 1건 · 7일 3건 상한과 조용한 시간은 다른 코치 알림과 함께 센다(lib/coach/proactive.ts).
 * - 알림은 알리기만 한다. 기록 · 일정 · 계획을 바꾸지 않는다.
 * 서버 스위치(COACH_RULES)가 꺼져 있으면 화면에도 나오지 않고 아무것도 정하지 않는다.
 */
export const RULE_IDS = ['weekly', 'game', 'bullpen'] as const;
export type RuleId = (typeof RULE_IDS)[number];
export type RuleOn = { at: string; grant: string };
export type CoachRules = { weeklyOff: boolean; game: RuleOn | null; bullpen: RuleOn | null };
export const NO_RULES: Readonly<CoachRules> = Object.freeze({ weeklyOff: false, game: null, bullpen: null });
export const RULE_KIND = { game: 'rule-game', bullpen: 'rule-bullpen' } as const satisfies Record<Exclude<RuleId, 'weekly'>, NudgeKind>;
export const RULE_KINDS: readonly NudgeKind[] = Object.values(RULE_KIND);
export const rulesReady = (env: Record<string, string | undefined> = process.env) => (env.COACH_RULES ?? (env.VERCEL_ENV === 'production' ? 'on' : 'off')) === 'on';
export const isRuleId = (v: unknown): v is RuleId => (RULE_IDS as readonly unknown[]).includes(v);

const one = (v: unknown): RuleOn | null => {
  const r = v as Partial<RuleOn> | null | undefined;
  return r && typeof r === 'object' && typeof r.at === 'string' && Number.isFinite(Date.parse(r.at)) && typeof r.grant === 'string' && r.grant ? { at: r.at, grant: r.grant } : null;
};
export function readRules(raw: unknown): CoachRules {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  return { weeklyOff: r.weeklyOff === true, game: one(r.game), bullpen: one(r.bullpen) };
}
/** 지금 효력이 있는 규칙인가 — 켤 때의 동의가 지금 동의와 같을 때만 */
export const ruleLive = (p: Pick<NotifyPrefs, 'rules'>, id: 'game' | 'bullpen', grant: string | null): RuleOn | null => {
  const r = p.rules?.[id] ?? null;
  return r && grant && r.grant === grant ? r : null;
};

/** 그날 계획에 경기와 겹치는 운동이 있나 — 코치 계획이 이미 경기 · 쉬는 날로 본 날은 겹치지 않는다 */
export function clashOf(slot: DaySlot | undefined): DaySlot['items'] {
  if (!slot || slot.items.some((x) => (x.kind === 'fixed' && x.what === 'game') || x.kind === 'rest')) return [];
  return slot.items.filter((x) => x.kind === 'train' || x.kind === 'program');
}
