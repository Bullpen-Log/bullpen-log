/** 첫 운동 가이드 — 이 영상의 목적만 설명한다. 운동 소개와 강도 자료는 원본 그대로 보관한다. */
import { FOCUS_POINTS, focusPointLabel, MOVEMENT_PATTERNS } from '@/lib/exercise-meta';
import type { GuideIntensityContext, GuideItemInput, GuidePlan, GuideStep } from '@/lib/workout/guide/contract';
import { drillPurposeCopy, exercisePurposeCopy, GUIDE_LABELS } from '@/lib/workout/guide/copy';
import { itemCopyFor, type ItemCopy } from '@/lib/workout/guide/item-copy';
import { referenceFor } from '@/lib/workout/guide/reference';
import { clipFor, type ApprovedClip } from '@/lib/workout/guide/assets';
import type { GuidanceOptions } from '@/lib/workout/guide/intensity';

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
  /** 화면의 목적 이름 — 드릴의 해당 순위 목적(운동은 null) */
  label: string | null;
  copy: PurposeCopy;
};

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

function rankedPurpose(point: unknown): GuidePurpose | null {
  if (typeof point !== 'string' || !(FOCUS_POINTS as readonly string[]).includes(point)) return null;
  const copy = drillPurposeCopy(point);
  return usable(copy) ? { purpose: point, label: focusPointLabel(point), copy } : null;
}

export function guidePurposeOf(item: GuideItemInput): GuidePurpose {
  if (item.key.kind === 'drill' && Array.isArray(item.focusPoints)) {
    const first = rankedPurpose(item.focusPoints[0]);
    if (first) return first;
  }
  return exercisePurpose(item);
}

/** 저장된 순위 그대로 쓴다. 1순위 글과 관찰점은 2순위로 넘기지 않는다. */
export function buildGuidePlan(item: GuideItemInput, _ctx?: GuideIntensityContext | null, opts: GuidePlanOptions = {}): GuidePlan {
  const first = guidePurposeOf(item);
  const own = itemCopyFor(item, opts.itemCopy);
  const mismatch = own?.why != null && own.copy.labelFits === false;
  const primary: GuideStep = {
    id: 'why',
    title: GUIDE_LABELS.stepWhy,
    purposeLabel: mismatch ? null : first.label,
    text: own?.why ?? first.copy.why,
    observation: own?.observation ?? first.copy.observation,
    clip: mismatch ? null : clipFor(item.key, first.purpose, opts.clips),
  };
  if (primary.purposeLabel && !primary.clip) primary.reference = referenceFor(first.purpose);
  const second = primary.purposeLabel ? rankedPurpose(item.focusPoints?.[1]) : null;
  if (!second || second.purpose === first.purpose) return { key: item.key, title: item.title, steps: [primary] };
  const secondary: GuideStep = {
    id: 'why',
    title: GUIDE_LABELS.stepWhy,
    purposeLabel: second.label,
    text: second.copy.why,
    observation: second.copy.observation,
    clip: clipFor(item.key, second.purpose, opts.clips),
  };
  if (!secondary.clip) secondary.reference = referenceFor(second.purpose);
  return { key: item.key, title: item.title, steps: [primary, secondary] };
}

/** 클립을 못 틀면 그 목적의 관찰점으로 돌아간다. */
export function shownObservation(step: GuideStep, clipFailed: boolean): string {
  return step.clip && !clipFailed ? step.clip.observation : step.observation;
}
