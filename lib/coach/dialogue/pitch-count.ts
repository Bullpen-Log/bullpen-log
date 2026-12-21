import type { Speech } from '@/lib/coach/style';
import { DEFAULT_COACH_LOCALE, type CoachLocale } from '@/lib/coach/locale';
import { pitchVerdicts, pitchWords } from '@/lib/coach/dialogue/pitch-language';

/** 오늘 투구 계획(앱 계산) — 범위 · 강도(1~10) · 나이별 하루 한도(성인 null). 던지면 안 되는 날은 throwing false 와 까닭 */
export type CoachAiPitchPlan = {
  throwing: boolean;
  min: number | null;
  max: number | null;
  minIntensity: number | null;
  maxIntensity: number | null;
  reason: string;
  outing: 'game' | 'bullpen' | null;
  cap: number | null;
  /** 통증 확인 전 · 멈춘 계획 — 공 수를 말하지 않는 날 */
  stop: string | null;
};

export type PitchVerdict = 'cap' | 'over' | null;

type Plan = CoachAiPitchPlan | 'no-consent';
type Decision =
  | { kind: 'noConsent' }
  | { kind: 'notToday'; reason: string }
  | { kind: 'game'; cap: number | null }
  | { kind: 'cap'; max: number }
  | { kind: 'range'; min: number; max: number };

// Only the plan determines the permitted range. The language detector reports
// whether the reply exceeded it, including cases that mentioned a ceiling only.
export function pitchCountDecision(p: Plan, inspect: (max: number) => PitchVerdict[]): Decision | null {
  const allowed = p !== 'no-consent' && p.throwing && !p.stop;
  const max = allowed ? Math.min(p.max ?? Infinity, p.cap ?? Infinity) : 0;
  const verdicts = inspect(max);
  if (!verdicts.some(Boolean)) return null;
  if (p === 'no-consent') return { kind: 'noConsent' };
  if (!allowed) return { kind: 'notToday', reason: p.stop ?? p.reason };
  if (p.max == null) return { kind: 'game', cap: p.cap };
  if (!verdicts.includes('over')) return { kind: 'cap', max };
  return { kind: 'range', min: p.min ?? Math.round(p.max * 0.7), max };
}

/**
 * 공 수 안전장치(개인 비서 2단계) — 답이 권하는 공 수가 앱이 계산한 오늘 범위 · 나이별 하루 한도를 넘거나, 공 수를 말하면 안 되는 날(던지지 않는 날 ·
 * 통증 확인 전 · 동의 없음)에 공 수를 권하면 답을 정해진 문장으로 바꾼다. 지시문이 막아도 모델이 넘길 수 있어 저장 · 보이기 전에 한 번 더 본다.
 * 지난 기록을 말하는 문장('지난 경기 95구 던졌죠')은 건드리지 않는다. 바꿀 것이 없으면 null. speech 는 보내기를 시작할 때 읽은 저장된 말투(기본 존댓말).
 */
export function guardPitchReply(
  reply: string,
  p: CoachAiPitchPlan | 'no-consent' | undefined,
  speech: Speech = 'polite',
  locale: CoachLocale = DEFAULT_COACH_LOCALE
): string | null {
  if (!p) return null;
  const decision = pitchCountDecision(p, max => pitchVerdicts(reply, max));
  if (!decision) return null;
  const words = pitchWords[locale][speech];
  // A detected ceiling may be a rest-table interval, not a request to throw.
  // Do not pass a mixed unsafe draft through or replace a stop with permission.
  if (locale === 'ko' && decision.kind !== 'noConsent' && decision.kind !== 'notToday' &&
      /던지지마|던지면안|던지지않|던지지말|쉬어야|쉬세요|쉬자|휴식이필요|휴식해야|투구를?중단|등판을?쉬/.test(reply.replace(/\s/g, ''))) {
    return speech === 'casual'
      ? '지금은 던지지 마. 마지막 경기의 투구 수와 필요한 휴식 기간을 먼저 확인하자.'
      : '지금은 던지지 마세요. 마지막 경기의 투구 수와 필요한 휴식 기간을 먼저 확인해 주세요.';
  }
  switch (decision.kind) {
    case 'noConsent': return words.noConsent;
    case 'notToday': return words.notToday(decision.reason);
    case 'game': return words.game(decision.cap);
    case 'cap': return words.cap(decision.max);
    case 'range': return words.range(decision.min, decision.max);
  }
}
