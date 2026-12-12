import { type ArmcareAreaKey } from '@/lib/armcare/anatomy';

import { isRehabArea, REHAB_SEVERITIES, rehabJoint, type RehabJoint, type RehabSeverity, type RehabStage } from '@/lib/armcare/rehab-regions';
import { isRehabCondition, REHAB_CONDITIONS, rehabTitle } from '@/lib/armcare/rehab-plan';
import type { RehabProgramLike } from '@/lib/armcare/rehab-progress';


/* ─────────────────────────────── 앱의 다른 곳 ─────────────────────────────── */

/**
 * 웨이트 · 투구 계획이 보는 재활(facts.condition.rehab) — DB 를 모르는 리포트 쪽이 이것만 받는다.
 * lib/report/facts.ts · plan.ts 는 이 파일을 값으로 읽지 않는다(투구 계획은 화면 부품에도 실려, 운동 목록까지 따라오지 않게).
 */
export type RehabFacts = {
  area: ArmcareAreaKey;
  /** 카드 제목과 같은 이름 — '팔꿈치 안쪽' · 'UCL 부분 손상' */
  label: string;
  stage: RehabStage;
  severity: RehabSeverity;
  joint: RehabJoint;
  /** 기존 지문과의 호환용. 새 투구 허용값은 만들지 않는다. */
  throwing: 'light' | 'none';
  firstWeekNoThrow: boolean;
};

// 과거 상태는 운동 제한에만 사용한다. 날짜 경과로 투구를 허용하지 않는다.
export function rehabFacts(program: RehabProgramLike, legacyDate: string): RehabFacts {
  void legacyDate;
  return {
    area: program.area,
    label: rehabTitle(program.area, program.condition),
    stage: program.stage,
    severity: program.severity,
    joint: rehabJoint(program.area),
    throwing: 'none',
    firstWeekNoThrow: false,
  };
}

/** DB 줄의 값을 읽는다 — 모르는 값이면 null(재활이 없는 것으로 본다) */
export function readRehabProgram(row: {
  area: string;
  condition: string | null;
  severity: string;
  stage: number;
  stageStartedOn: string;
  stageShortenDays: number;
  startedOn: string;
}): RehabProgramLike | null {
  if (!isRehabArea(row.area)) return null;
  if (!REHAB_SEVERITIES.some((s) => s.key === row.severity)) return null;
  const stage = Math.min(4, Math.max(1, Math.round(row.stage))) as RehabStage;
  const condition = isRehabCondition(row.condition) ? row.condition : null;
  return {
    area: row.area,
    condition:
      condition && REHAB_CONDITIONS[condition].area === row.area ? condition : null,
    severity: row.severity as RehabSeverity,
    stage,
    stageStartedOn: row.stageStartedOn,
    stageShortenDays: Math.max(0, row.stageShortenDays),
    startedOn: row.startedOn,
  };
}
