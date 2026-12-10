/**
 * 첫 운동 가이드 — 승인된 구간 클립 · 장비 사진 목록(FIRST-EXERCISE-GUIDE r1). 순수 모듈(DB · react-native · expo 없음).
 *
 * 화면과 따로 둔 자료 목록이다. 운영 목록은 비어 있다 — 권리 · 구간 · 두 속도(정상 · 절반)를 사람이 확인한 영상이 아직 없다.
 * 야마모토 요시노부 후보 영상(이미 슬로 모션 · 편집 · 재배포 권리 미확인)은 넣지 않는다. 채울 때는 검토한 사람 · 날짜와 함께 한 줄씩 적는다.
 *
 * 찾는 규칙: 그 항목의 열쇠(ExerciseVideo.id · MechanicsGuide.id) 그대로 + 목적 그대로. 다른 공 크기 · 다른 변형 · 제목이 같은 항목의
 * 클립은 돌려주지 않는다. 모양이 틀린 줄은 없는 것으로 본다(잘못된 클립을 재생하지 않는다).
 */
import { parseGuideKey, sameGuideKey, type GuideClip, type GuideItemKey } from '@/lib/workout/guide/contract';

export type AssetRights = 'first-party' | 'licensed';

/** 승인된 구간 클립 한 줄 */
export type ApprovedClip = {
  /** 안정된 영상 식별자 */
  mediaId: string;
  /** 이 클립을 보여 줄 항목 — 그 열쇠 그대로 */
  key: GuideItemKey;
  /** 드릴은 저장된 훈련 목적 열쇠(FOCUS_POINTS), 운동은 목적 id(plan.ts guidePurposeOf) */
  purpose: string;
  /** 동작 구간 이름(예: 다리 들기 → 앞발 닿음) — 검토 기록용 */
  phase: string;
  /** 검토한 구간(초) */
  start: number;
  end: number;
  /** 구간에서 볼 장면 한 줄(다로 끝나는 평서문) */
  observation: string;
  rights: AssetRights;
  /** 앱이 관리하는 영상만 — 남의 영상을 잘라 다시 올리지 않는다 */
  source: { kind: 'owned'; path: string };
  /** 바꿀 영상이 들어갈 자리(검토 메모) */
  replacement?: string;
  /** 'YYYY-MM-DD' */
  reviewedOn: string;
  reviewer: string;
};

/** 운영 목록 — 비어 있다(위 머리말) */
export const APPROVED_CLIPS: readonly ApprovedClip[] = [];

const RIGHTS: readonly string[] = ['first-party', 'licensed'];
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 한 줄이 재생해도 되는 모양인가 — 아니면 없는 것으로 본다 */
function usableClip(c: ApprovedClip): boolean {
  if (!c || typeof c !== 'object') return false;
  if (!parseGuideKey(c.key)) return false;
  if (!nonEmpty(c.mediaId) || !nonEmpty(c.purpose) || !nonEmpty(c.phase) || !nonEmpty(c.observation)) return false;
  if (!RIGHTS.includes(c.rights)) return false;
  if (!c.source || c.source.kind !== 'owned' || !nonEmpty(c.source.path)) return false;
  if (!Number.isFinite(c.start) || !Number.isFinite(c.end) || c.start < 0 || c.end <= c.start) return false;
  if (!nonEmpty(c.reviewedOn) || !DATE_RE.test(c.reviewedOn) || !nonEmpty(c.reviewer)) return false;
  return true;
}

/**
 * 그 항목 · 그 목적의 승인된 클립. 없으면 null — 화면은 설명만 보이고 다른 영상으로 바꾸지 않는다.
 * 같은 열쇠 · 같은 목적이 여러 줄이면 목록의 첫 줄(검토자가 순서를 정한다).
 */
export function clipFor(
  key: GuideItemKey,
  purpose: string | null | undefined,
  registry: readonly ApprovedClip[] = APPROVED_CLIPS
): GuideClip | null {
  if (!nonEmpty(purpose)) return null;
  for (const c of registry) {
    if (!usableClip(c)) continue;
    if (!sameGuideKey(c.key, key) || c.purpose !== purpose) continue;
    return { mediaId: c.mediaId, source: { kind: 'owned', path: c.source.path }, start: c.start, end: c.end, observation: c.observation };
  }
  return null;
}

/* ------------------------------------ 장비 사진 ------------------------------------ */

/** 장비 사진 한 장 — asset 은 앱의 require(...) 값. 그 장비를 그대로 보여 주는 사진만 */
export type EquipmentPhoto = { asset: number; rights: AssetRights; reviewedOn: string; reviewer: string };

/** 장비 이름(저장값 그대로) → 사진. 운영 목록은 비어 있다 — 승인된 사진이 없으면 화면은 글로 보인다 */
export const EQUIPMENT_PHOTOS: Readonly<Record<string, EquipmentPhoto>> = {};

/** 그 장비 이름 그대로의 사진. 비슷한 장비 · 별명으로 대신하지 않는다 */
export function photoFor(
  equipment: string | null | undefined,
  registry: Readonly<Record<string, EquipmentPhoto>> = EQUIPMENT_PHOTOS
): number | null {
  if (!nonEmpty(equipment) || !Object.prototype.hasOwnProperty.call(registry, equipment)) return null;
  const p = registry[equipment];
  if (!p || typeof p.asset !== 'number' || !RIGHTS.includes(p.rights) || !nonEmpty(p.reviewer) || !nonEmpty(p.reviewedOn)) return null;
  return p.asset;
}
