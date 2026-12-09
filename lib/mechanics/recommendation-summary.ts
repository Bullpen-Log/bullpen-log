/**
 * 메커니즘 추천 요약(웹 · 앱 공용, 순수) — 지금 무엇을 · 왜 한 줄 · 드릴 최대 셋 · 다음 할 일 하나.
 *
 * MECHANICS-REC-CHRISTMAS r1(2026-12-06) → r2(2026-12-09, 04 GPT 발주 · 금윤호 승인). 새 추천을 만들지 않는다 — 이미 고른 세션 칸
 * (assessMechanicsSession 이 단계 · 장비로 거른 것, 통증 날 접기를 거친 것)을 그 차례 그대로 보인다.
 *  - 3D 처방 요약은 그 처방 칸으로 들어온 드릴만 보인다: 단계 진행이면 같은 처방 목표(skill.fault), 이전 처방이면 처방 칸 꼬리표(rx).
 *    요소 이름이 같다는 것만으로는 그 처방의 드릴로 보지 않는다.
 *  - 처방 칸이 빠졌으면(장비 · 영상 없음, 통증 날 접기) 그 까닭 한 문장과 함께 '일반 드릴'로 이름을 붙여 보인다 — 일반 드릴이 그 3D 결과를
 *    고친다고 읽히지 않게.
 *  - 이전 기록처럼 연결을 알 수 없으면 일반 드릴로 보인다.
 *  - 수준 세션은 미리 보이는 드릴들의 요소와 그 수준의 한 줄.
 * 연구 · 출처 링크는 이 화면에 두지 않는다(r2 사용자 결정 — 짧은 코칭 문구만). 내부 검수 근거 기록은 그대로다.
 */
import { focusPointLabel } from '@/lib/exercise-meta';
import { josa } from '@/lib/korean';
import { mechanicsLevel, type LevelKey } from '@/lib/mechanics/levels';
import { RX_REPORT_TEXT, type AlternativeOffer, type FocusView } from '@/lib/mechanics/program';
import { SKILL_PAIN_REASON } from '@/lib/mechanics/progression';

/** 요약에 보이는 드릴 수 상한 — 전체 세션은 아래 목록 · 실행 화면이 그대로 보인다 */
export const SUMMARY_DRILLS = 3;

/* ------------------------------ 지금 세션인가 · 다음 세션인가 ------------------------------ */

export type SessionPhase = 'current' | 'next';
export const PHASE_TEXT: Record<SessionPhase, string> = { current: '오늘 훈련', next: '다음 훈련' };

/**
 * 오늘 세션을 마친 뒤 아직 열지 않은 다음 세션만 '다음 훈련'. 완료 확인을 기다리는 세션 · 이미 연 세션은 지금 세션이다(웹 · 앱이 같은 판정).
 */
export function sessionPhase({
  finishedToday,
  canFinalize,
  activeAttempt,
}: {
  finishedToday: boolean;
  canFinalize: boolean;
  activeAttempt: boolean;
}): SessionPhase {
  return finishedToday && !canFinalize && !activeAttempt ? 'next' : 'current';
}

/* ------------------------------------- 추천 요약 ------------------------------------- */

type SummaryItem = {
  guideId: string;
  title: string;
  element: string;
  skill?: { fault: string } | null;
  rx?: { element: string } | null;
};

/** 빠진 필수 칸(MissingRequirement 의 화면 몫) */
type Omission = {
  title: string;
  need: string[];
  reason: 'library' | 'gear' | 'recipe';
  element?: string;
  fault?: string;
  alternative?: AlternativeOffer | null;
};

export type RecommendationSummary<T extends SummaryItem = SummaryItem> = {
  /** focus = 그 3D 처방 칸의 드릴 · general = 일반 드릴(수준 세션 · 처방 칸이 빠진 날 · 연결을 알 수 없는 이전 기록) */
  kind: 'focus' | 'general';
  /** 머리 한 마디 — '오늘 훈련' | '다음 훈련' */
  eyebrow: string;
  /** 무엇 — 3D 처방은 그 요소, 처방 칸이 빠진 날 · 연결을 모르는 날은 '일반 드릴', 수준 세션은 미리 보이는 드릴들의 요소 */
  focusLabel: string;
  /** 왜 — 짧은 한 문장 */
  reason: string;
  /** 세션 차례 그대로 앞에서 최대 셋 */
  drills: T[];
  /** 미리 보기 밖에 남은 세션 드릴 수(아래 목록에 있다) */
  more: number;
};

/** 진행 중인 3D 처방의 지금 목표 — 단계 진행이면 아직 안 끝난 첫 목표(labelOf 와 같은 규칙), 아니면 주 목표(rx[0]) */
function reportTarget(focus: FocusView): { element: string; fault: string | null; level: 'improve' | 'edge' } | null {
  if (focus.skill) {
    const el = focus.skill.elements.find((e) => !e.finished) ?? focus.skill.elements[0];
    if (!el) return null;
    const r = focus.rx.find((x) => x.fault === el.fault);
    return { element: el.element, fault: el.fault, level: r?.level ?? 'improve' };
  }
  const main = focus.rx[0];
  return main ? { element: main.element, fault: null, level: main.level } : null;
}

/** 그 처방 칸으로 들어온 드릴인가 — 단계 진행은 처방 목표, 이전 처방은 처방 칸 꼬리표의 요소 */
const linkedTo = (target: { element: string; fault: string | null }) => (item: SummaryItem) =>
  target.fault ? item.skill?.fault === target.fault : item.rx?.element === target.element;

/** 처방 칸이 빠진 까닭 한 문장 */
function skippedReason(label: string, omission: Omission | undefined, folded: boolean): string | null {
  if (omission?.reason === 'gear') {
    const need = omission.need.join(' · ') || '필요한 장비';
    return omission.alternative
      ? `${need}${josa(need, '이/가')} 없어 ${label} 드릴 대신 같은 목표의 대체 드릴을 고를 수 있어요.`
      : `${need}${josa(need, '이/가')} 없어 오늘은 ${label} 드릴을 건너뛰어요.`;
  }
  if (omission) return `${label} 드릴을 준비하지 못해 오늘은 건너뛰어요.`;
  if (folded) return `오늘은 몸 상태에 맞춰 ${label} 드릴을 접어 두었어요.`;
  return null;
}

/**
 * 요약을 묶는다. items 는 화면이 이미 보이는 칸(접기 뒤 open) 그대로, folded 는 접은 칸, omissions 는 빠진 필수 칸.
 * 보일 드릴이 하나도 없으면 null. 진행 중인 3D 처방도 없고 수준도 없으면(수준 고르기 전) null.
 */
export function recommendationSummary<T extends SummaryItem>({
  focus,
  level,
  items,
  folded = [],
  omissions = [],
  phase,
}: {
  focus: FocusView | null;
  level: LevelKey | null;
  items: readonly T[];
  folded?: readonly SummaryItem[];
  omissions?: readonly Omission[];
  phase: SessionPhase;
}): RecommendationSummary<T> | null {
  if (items.length === 0) return null;
  const eyebrow = PHASE_TEXT[phase];
  const preview = (list: readonly T[]) => {
    const drills = list.slice(0, SUMMARY_DRILLS);
    return { drills, more: Math.max(0, items.length - drills.length) };
  };
  const target = focus && !focus.finished ? reportTarget(focus) : null;
  if (target) {
    const label = focusPointLabel(target.element);
    const linked = items.filter(linkedTo(target));
    if (linked.length > 0) {
      const verdict = RX_REPORT_TEXT[target.level];
      return {
        kind: 'focus',
        eyebrow,
        focusLabel: label,
        reason: `3D 분석에서 ${label}${josa(label, '이/가')} ${verdict}${josa(verdict, '으로/로')} 나왔어요.`,
        ...preview(linked),
      };
    }
    const omission = omissions.find((o) => (target.fault ? o.fault === target.fault : o.element === target.element));
    const skipped = skippedReason(label, omission, folded.some(linkedTo(target)));
    return {
      kind: 'general',
      eyebrow,
      focusLabel: '일반 드릴',
      /* 연결을 알 수 없는 이전 기록이면 3D 결과의 드릴이라고 하지 않고 수준 한 줄로 */
      reason: skipped ?? (level ? mechanicsLevel(level).line : '오늘 세션의 드릴을 차례대로 해요'),
      ...preview(items),
    };
  }
  if (!level) return null;
  const { drills, more } = preview(items);
  const elements = [...new Set(drills.map((d) => d.element).filter(Boolean))];
  return {
    kind: 'general',
    eyebrow,
    focusLabel: elements.map(focusPointLabel).join(' · '),
    reason: mechanicsLevel(level).line,
    drills,
    more,
  };
}

/* ------------------------------------ 다음 할 일 하나 ------------------------------------ */

export type NextSkillStep = {
  kind: 'safety' | 'finalize' | 'session' | 'gear' | 'respond' | 'advance' | 'practice' | 'finished';
  text: string;
  /** 어느 요소의 일인가(표시 이름) — 세션 전체의 일이면 null */
  label: string | null;
};

/**
 * 단계 진행(skill) 처방의 다음 할 일 하나 — 진행 규칙(readiness)이 낸 결과를 그대로 쓰고 차례만 정한다:
 * 안전(통증 날 접기 · 통증 반응) → 세션 완료 확인 → 진행 중인 세션 → 다음 날 반응 남기기 → 단계 올리기 확인 → 지금 단계의 남은 조건.
 * 출석이나 세션 완료만으로 익혔다고 보지 않는다 — 단계 올리기는 늘 사람이 확인한다. 단계 진행 정보가 없으면 null.
 */
export function nextSkillStep({
  focus,
  canFinalize,
  safetyReason,
  omissions = [],
}: {
  focus: FocusView | null;
  canFinalize: boolean;
  /** 오늘 팔에 싣는 드릴을 접는 까닭(통증 날 접기) — 없으면 null */
  safetyReason: string | null;
  omissions?: readonly Omission[];
}): NextSkillStep | null {
  const skill = focus?.skill;
  if (!skill || skill.elements.length === 0) return null;
  const open = skill.elements.filter((e) => !e.finished);
  if (open.length === 0) return { kind: 'finished', text: '통합 단계의 자가 확인을 마쳤어요.', label: null };
  if (safetyReason) return { kind: 'safety', text: safetyReason, label: null };
  const pain = open.find((e) => e.reason === SKILL_PAIN_REASON || e.response === 'pain');
  if (pain) return { kind: 'safety', text: SKILL_PAIN_REASON, label: focusPointLabel(pain.element) };
  if (canFinalize) return { kind: 'finalize', text: '세션 완료를 확인해 주세요.', label: null };
  if (skill.blockedReason) return { kind: 'session', text: skill.blockedReason, label: null };
  const respond = open.find((e) => e.evidenceId && e.canRespond && (e.response == null || e.response === 'unknown'));
  if (respond) return { kind: 'respond', text: '다음 날 반응을 남겨 주세요.', label: focusPointLabel(respond.element) };
  const ready = open.find((e) => e.ready);
  if (ready) return { kind: 'advance', text: '다음 단계로 갈지 확인해 주세요.', label: focusPointLabel(ready.element) };
  const active = open[0];
  const blocked = omissions.find((o) => o.fault === active.fault && o.reason === 'gear');
  if (blocked) {
    const offer = omissions.every((o) => o.alternative);
    const equipment = blocked.need.join(' · ') || '필요한 장비';
    return {
      kind: 'gear',
      text: offer ? '아래에서 같은 목표의 대체 드릴을 골라 주세요.' : `${equipment}${josa(equipment, '을/를')} 준비해 주세요.`,
      label: focusPointLabel(active.element),
    };
  }
  return { kind: 'practice', text: active.reason, label: focusPointLabel(active.element) };
}
