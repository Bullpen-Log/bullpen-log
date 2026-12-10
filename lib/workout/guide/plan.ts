/**
 * 첫 운동 가이드의 내용(FIRST-EXERCISE-GUIDE r1 · r2) — 항목 하나 → 단계 둘 또는 셋. 순수 모듈.
 *
 *  1) 어떤 운동인가요? — 그 항목의 시범 영상 그대로(다른 공 크기 · 다른 운동으로 바꾸지 않는다) + 그 항목이 하는 동작 + 장비 · 단계 이름표
 *  2) 왜 하나요? — 드릴은 그 영상(variant)의 1순위 훈련 목적(focusPoints[0]) 그대로, 운동은 그 운동 자체의 목적. 승인된 구간 클립만
 *  3) 강도 선택 — guidanceFor 가 안내를 낼 때만(강도 판단이 없으면 단계를 뺀다)
 *
 * 글(r2): 항목별 설명(item-copy.ts — 그 열쇠 그대로)이 먼저, 없으면 목적 · 분류 글(copy.ts — 검증된 짧은 대체 글). 원문 설명은 붙이지 않는다.
 * 볼 점: 승인된 구간 클립이 재생되면 그 클립의 검토된 한 줄, 클립이 없거나 못 틀면 항목 · 목적의 한 줄(shownObservation).
 */
import { DRILL_STAGE_NAMES, equipmentDisplayName, FOCUS_POINTS, focusPointLabel, MOVEMENT_PATTERNS } from '@/lib/exercise-meta';
import type { GuideIntensityContext, GuideItemInput, GuidePlan, GuideStep } from '@/lib/workout/guide/contract';
import { drillPurposeCopy, exercisePurposeCopy, GUIDE_LABELS } from '@/lib/workout/guide/copy';
import { itemCopyFor, type ItemCopy } from '@/lib/workout/guide/item-copy';
import { clipFor, type ApprovedClip } from '@/lib/workout/guide/assets';
import { guidanceFor, type GuidanceOptions } from '@/lib/workout/guide/intensity';

export type GuidePlanOptions = GuidanceOptions & {
  /** 시험 · 미리보기용 클립 목록 — 없으면 운영 목록(assets.ts) */
  clips?: readonly ApprovedClip[];
  /** 시험용 항목별 설명 — 없으면 item-copy.json */
  itemCopy?: readonly ItemCopy[];
};

type PurposeCopy = { what: string; why: string; observation: string };

export type GuidePurpose = {
  /** 클립을 찾는 목적 열쇠 — 드릴은 저장된 FOCUS_POINTS 값, 운동은 'movement:힌지' · 'category:파워' · 'exercise' */
  purpose: string;
  /** 화면의 목적 이름 — 드릴의 1순위 목적만(운동은 null) */
  label: string | null;
  copy: PurposeCopy;
};

/** 드릴 단계 이름표(예: 기초 단계) */
export const stageFact = (stage: string) => `${stage} 단계`;

const MOVEMENT_NAMES: readonly string[] = MOVEMENT_PATTERNS.map((m) => m.name);
const FALLBACK_COPY = exercisePurposeCopy(null, null);
const usable = (c: unknown): c is PurposeCopy =>
  !!c && typeof (c as PurposeCopy).what === 'string' && typeof (c as PurposeCopy).why === 'string' && typeof (c as PurposeCopy).observation === 'string';

/** 운동(또는 목적이 없는 드릴)의 목적 — 동작 유형 → 분류 → 기본 순. 저장 목록 밖의 이름은 쓰지 않는다 */
function exercisePurpose(item: GuideItemInput): GuidePurpose {
  const mp = typeof item.movementPattern === 'string' && MOVEMENT_NAMES.includes(item.movementPattern) ? item.movementPattern : null;
  if (mp) {
    const c = exercisePurposeCopy(mp, null);
    if (c !== FALLBACK_COPY && usable(c)) return { purpose: `movement:${mp}`, label: null, copy: c };
  }
  const cat = typeof item.category === 'string' && !(item.category in Object.prototype) ? item.category : null;
  if (cat) {
    const c = exercisePurposeCopy(null, cat);
    if (c !== FALLBACK_COPY && usable(c)) return { purpose: `category:${cat}`, label: null, copy: c };
  }
  return { purpose: 'exercise', label: null, copy: FALLBACK_COPY };
}

/**
 * 그 항목의 목적. 드릴은 focusPoints 의 맨 앞(그 영상의 차례 그대로)만 본다 — 맨 앞을 모르면 다음 목적으로 건너뛰지 않고 운동처럼 말한다.
 */
export function guidePurposeOf(item: GuideItemInput): GuidePurpose {
  if (item.key.kind === 'drill') {
    const first = Array.isArray(item.focusPoints) ? item.focusPoints[0] : undefined;
    if (typeof first === 'string' && (FOCUS_POINTS as readonly string[]).includes(first)) {
      const c = drillPurposeCopy(first);
      if (c && usable(c)) return { purpose: first, label: focusPointLabel(first), copy: c };
    }
  }
  return exercisePurpose(item);
}

/** '어떤 운동인가요?'의 이름표 — 장비(화면 이름) · 드릴 단계 */
function factsOf(item: GuideItemInput): string[] {
  const eq = Array.isArray(item.equipment) ? item.equipment : [];
  const facts = [...new Set(eq.filter((e): e is string => typeof e === 'string' && e.trim().length > 0))].map(equipmentDisplayName);
  if (item.key.kind === 'drill' && typeof item.stage === 'string' && DRILL_STAGE_NAMES.includes(item.stage as (typeof DRILL_STAGE_NAMES)[number])) {
    facts.push(stageFact(item.stage));
  }
  return facts;
}

/** 항목 하나의 가이드. 계산만 한다 — 저장 · 재생 · 이동은 화면 몫 */
export function buildGuidePlan(item: GuideItemInput, ctx: GuideIntensityContext | null, opts: GuidePlanOptions = {}): GuidePlan {
  const p = guidePurposeOf(item);
  const own = itemCopyFor(item, opts.itemCopy);
  const steps: GuideStep[] = [
    { id: 'what', title: GUIDE_LABELS.stepWhat, media: item.media ?? null, text: own?.copy.what ?? p.copy.what, facts: factsOf(item) },
    {
      id: 'why',
      title: GUIDE_LABELS.stepWhy,
      /* 분류와 원문 이유가 맞지 않는 항목(labelFits false)은 그 이유를 보일 때 목적 이름표를 붙이지 않는다 */
      purposeLabel: own?.why && own.copy.labelFits === false ? null : p.label,
      text: own?.why ?? p.copy.why,
      observation: own?.observation ?? p.copy.observation,
      clip: clipFor(item.key, p.purpose, opts.clips),
    },
  ];
  const guidance = guidanceFor(item, ctx, opts);
  if (guidance) steps.push({ id: 'intensity', title: GUIDE_LABELS.stepIntensity, guidance });
  return { key: item.key, title: item.title, steps };
}

/**
 * '왜 하나요?'에서 보일 볼 점 한 줄 — 승인된 구간 클립이 재생 중(불러오는 중 포함)이면 그 클립의 검토된 한 줄, 클립이 없거나 못 틀면
 * 항목 · 목적의 한 줄. 화면(guide-card.tsx)과 시험이 같이 쓴다.
 */
export function shownObservation(step: Extract<GuideStep, { id: 'why' }>, clipFailed: boolean): string {
  return step.clip && !clipFailed ? step.clip.observation : step.observation;
}
