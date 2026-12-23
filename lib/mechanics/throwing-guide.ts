/**
 * 스로잉 프로그램 세션의 단계 안내(THROWING-R6, 2026-12-23) — 세션을 열면 화면이 이 순서대로 하나씩 보이고, 서버가 순서를 지킨다
 * (lib/mechanics/throwing.ts advanceCue · completeSession). 순수 파일이다.
 *
 * 규칙
 *   - 원문 목록(lib/mechanics/throwing-catalog.ts)의 문장만 쓴다. 투구 수 · 공 무게 · 거리 · 드릴 · 안전 지침을 새로 만들지 않는다.
 *   - 카운트별 제구(single)는 목록의 네 칸을 그 순서 그대로.
 *   - 팔을 쓰는 칸은 준비 확인 → 그날 할 일(원문 문장 그대로 — 조건 · 선택 문구도 그대로) → 몸 상태 확인.
 *     준비 확인은 그 프로그램 · 갈래 · 칸에 맞는 원문 '시작 전 확인' 문장만 고른다.
 *   - 회복 · 휴식 · 경기 자체(load 'none')는 그날 할 일 한 칸뿐 — 던지는 안내를 더하지 않는다.
 *   - 접는 날 기록만 남기는 세션(annotation)은 기록 한 칸뿐.
 */
import { THROWING_COMMON, type ThrowingProgram, type ThrowingStep } from '@/lib/mechanics/throwing-catalog';

export type ThrowingCue = {
  key: string;
  /** 원문 시점(카운트별 제구의 '초구' 같은) — 준비 · 확인 칸은 null */
  when: string | null;
  title: string;
  body: string;
  /** 이 칸에서 공을 던진다 — 접는 날에는 이 칸으로 넘어가지 못한다 */
  throwing: boolean;
};

export const RECORD_ONLY_CUE = '오늘은 추가 투구 없이 기록만 남깁니다.';
const PREP_TITLE = '준비 확인';
const CHECK_TITLE = '몸 상태 확인';

/** THROWING_COMMON.record 의 둘째 줄('투구 수는 투구 기록에 따로 남깁니다.') */
const RECORD_LINE = THROWING_COMMON.record.split('\n')[1];

const YOUTH_YOUNG = new Set(['9-10', '11-12']);

/** 준비 확인에 쓰는 원문 문장 — 프로그램 · 갈래 · 칸마다 고른다(없으면 준비 칸을 만들지 않는다) */
function prepLines(p: ThrowingProgram, variant: string | null, step: ThrowingStep): string[] {
  const r = p.readiness;
  switch (p.id) {
    case 'youth-preseason':
      return [r[1], ...(variant && YOUTH_YOUNG.has(variant) ? [r[2]] : []), p.load];
    case 'offseason-velocity':
      return [r[1], r[0]];
    case 'weighted-ball-intro':
      return [r[1], ...(step.key === 'flat' ? [r[0]] : [])];
    case 'in-season-starter':
      return [r[0], r[1], ...(step.key.startsWith('bullpen-') ? [p.load] : [])];
    case 'in-season-reliever':
      return [r[0], r[1]];
    case 'first-outing-ramp':
      return [p.load];
    default:
      return [...r];
  }
}

/** 그 세션의 안내 순서 */
export function guideCues(p: ThrowingProgram, variant: string | null, step: ThrowingStep, o: { annotation: boolean }): ThrowingCue[] {
  if (o.annotation) return [{ key: 'record', when: null, title: step.title, body: RECORD_ONLY_CUE, throwing: false }];
  if (p.mode === 'single') return p.steps.map((s) => ({ key: s.key, when: s.when, title: s.title, body: s.body, throwing: s.key === 'first' || s.key === 'two-strike' }));
  const work: ThrowingCue = { key: step.key, when: step.when, title: step.title, body: step.body, throwing: step.load === 'arm' };
  if (step.load !== 'arm') return [work];
  const prep = prepLines(p, variant, step).filter(Boolean);
  return [
    ...(prep.length ? [{ key: 'prep', when: null, title: PREP_TITLE, body: prep.join('\n'), throwing: false }] : []),
    work,
    { key: 'check', when: null, title: CHECK_TITLE, body: `${THROWING_COMMON.painStop}\n${RECORD_LINE}`, throwing: false },
  ];
}
