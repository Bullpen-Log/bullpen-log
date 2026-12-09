/**
 * 검토를 마친 대체 드릴 짝(MECHANICS-REC-CHRISTMAS r2 3번, 2026-12-09 04 GPT 발주) — 장비가 없어 빠지는 처방 칸 하나를
 * 같은 목표의 다른 드릴로 할 수 있게 한다. 순수 모듈(웹 · 앱 · 시험이 같이 쓴다).
 *
 * 규칙:
 *  - 사람이 검토해 이 표에 올린 짝만 쓴다. 같은 이름 · 같은 장비 · 보조 목적이 겹친다는 것만으로는 대신하지 않는다.
 *  - 짝은 처방 목표(fault) · 주 목적(요소) · 단계가 모두 같고, 빠지는 칸의 원래 드릴(sourceVariantIds) 가운데 하나를 가리켜야 한다.
 *  - 대체 드릴 영상의 주 목적(focusPoints 맨 앞)과 단계가 짝과 같아야 하고, 가진 장비로 할 수 있고, 재생할 영상이 있어야 한다.
 *  - 저절로 바꾸지 않는다 — 화면이 '이 드릴로 하기'를 보이고, 사람이 고른 때만(acceptedAlternatives) 세션 칸이 된다.
 *
 * 2026-12-09 기준 검토를 마친 짝이 없어 표는 비어 있다. 짝을 올리는 것은 콘텐츠 검토 담당의 일이다(코드에서 짐작해 넣지 않는다).
 */
import { drillPurposeViews } from '@/lib/mechanics/drills';
import type { MechanicsElementName } from '@/lib/mechanics/elements';

export type ReviewedAlternative = {
  /** 검토 기록 번호 — 고른 짝을 세션 · 주소에 실어 나르는 열쇠 */
  id: string;
  /** 처방 목표(ElementRx.fault) */
  fault: string;
  /** 주 목적 — 원래 칸과 대체 드릴의 첫 요소 */
  purpose: MechanicsElementName;
  /** 단계 */
  stage: string;
  /** 이 짝이 대신하는 원래 드릴 영상(variant) id */
  sourceVariantIds: readonly string[];
  /** 대신 할 드릴 영상(variant) id */
  alternativeVariantId: string;
  reviewedOn: string;
  reviewer: string;
};

export const REVIEWED_ALTERNATIVES: readonly ReviewedAlternative[] = [];

type AltVariant = {
  id: string;
  equipment?: string[];
  focusPoints?: string[];
  stage?: string | null;
  videoPath?: string | null;
  referenceVideoId?: string | null;
};
type AltDrill<V extends AltVariant> = { title: string; focusPoints: string[]; stage: string | null; variants: V[] };

/** 재생할 영상이 있나 — 영상 정보가 실리지 않은 옛 값은 없다고 본다(다른 영상을 대신 틀지 않게) */
export const playableVariant = (v: AltVariant) => !!(v.videoPath || v.referenceVideoId);

export function reviewedAlternativeFor<V extends AltVariant, D extends AltDrill<V>>({
  pairs = REVIEWED_ALTERNATIVES,
  fault,
  element,
  stage,
  sourceVariantIds,
  drills,
  canUse,
  taken,
}: {
  pairs?: readonly ReviewedAlternative[];
  fault: string;
  element: string;
  stage: string;
  sourceVariantIds: readonly string[];
  drills: readonly D[];
  canUse: (variant: V) => boolean;
  /** 이 세션에 이미 든 영상 id — 한 영상이 두 칸을 채우지 않게 */
  taken: ReadonlySet<string>;
}): { pair: ReviewedAlternative; drill: D; variant: V } | null {
  const views = drillPurposeViews([...drills]);
  for (const pair of pairs) {
    if (pair.fault !== fault || pair.purpose !== element || pair.stage !== stage) continue;
    if (!pair.sourceVariantIds.some((id) => sourceVariantIds.includes(id))) continue;
    if (pair.sourceVariantIds.includes(pair.alternativeVariantId) || taken.has(pair.alternativeVariantId)) continue;
    const drill = views.find((d) => d.variants.some((v) => v.id === pair.alternativeVariantId));
    const variant = drill?.variants.find((v) => v.id === pair.alternativeVariantId);
    if (!drill || !variant) continue;
    /* 주 목적 · 단계가 같아야 한다 — 보조 목적으로만 그 요소를 쓰는 드릴은 같은 훈련이 아니다 */
    if (drill.focusPoints[0] !== element || drill.stage !== stage) continue;
    if (!canUse(variant) || !playableVariant(variant)) continue;
    return { pair, drill: { ...drill, variants: [variant] }, variant };
  }
  return null;
}
