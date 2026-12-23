/**
 * 비시즌 구속 훈련의 시범 영상 연결(VELO-16W-01) — 검수한 목록(lib/mechanics/velocity-reviewed-media.ts, 04 메커니즘 GPT 가 관리)의
 * 정확한 ID 만 쓴다. 순수 파일이다(라이브러리 목록은 부르는 쪽이 넘긴다).
 *
 * 규칙(설계 '영상 연결 기준')
 *   - 열쇠는 원문 동작의 싱커 이름(영상대조.csv · 신체훈련-검수목록.csv 첫 칸)과 글자까지 같아야 한다. 비슷한 이름 · 같은 장비의 다른 운동으로 대신하지 않는다.
 *   - 목록에 없거나, 라이브러리에서 숨김 · 보류 · 영상 없음이면 '시범 확인 필요'(pending) — 다른 영상을 넣지 않는다.
 *   - 경기 · 실전 타자 같은 현장 과제는 시범을 요구하지 않는다(none).
 *   - 비공개 경로 · 서명 주소는 진행 기록에 저장하지 않는다(화면이 기존 재생기로 그때 받는다).
 */
import { VELOCITY_REVIEWED_MEDIA } from '@/lib/mechanics/velocity-reviewed-media';

export type VeloMediaKind = 'exercise' | 'drill';
export type VeloMediaRef = { status: 'reviewed'; id: string; kind: VeloMediaKind } | { status: 'pending' } | { status: 'none' };

export const VELO_MEDIA_PENDING = '시범 확인 필요';
export const VELO_MEDIA_PENDING_BODY = '검수된 시범 영상이 아직 없습니다.\n코치에게 동작을 확인받은 뒤 진행합니다.';
const HELD = '검수한 영상이 지금 재생할 수 없는 상태입니다.\n코치에게 동작을 확인받은 뒤 진행합니다.';

/** 한 동작의 연결 — label 이 null 이면 시범이 필요 없는 칸 */
export function veloMediaRef(label: string | null, map: Readonly<Record<string, { id: string; kind: VeloMediaKind }>> = VELOCITY_REVIEWED_MEDIA): VeloMediaRef {
  if (label == null) return { status: 'none' };
  const hit = Object.prototype.hasOwnProperty.call(map, label) ? map[label] : undefined;
  if (!hit || typeof hit.id !== 'string' || !hit.id || (hit.kind !== 'exercise' && hit.kind !== 'drill')) return { status: 'pending' };
  return { status: 'reviewed', id: hit.id, kind: hit.kind };
}

/** 라이브러리의 한 줄(운동 · 드릴 공통으로 쓰는 칸만) */
export type VeloLibraryRow = { id: string; title: string; videoPath: string | null; referenceVideoId: string | null; aspectRatio: number | null };

export type VeloMediaView =
  | { status: 'ready'; kind: VeloMediaKind; id: string; title: string; videoPath: string | null; referenceVideoId: string | null; aspectRatio: number | null }
  | { status: 'pending'; title: string; body: string }
  | { status: 'none' };

/**
 * 화면에 넘길 시범 — 검수 ID 가 지금 보이는 라이브러리 줄(exercises · guides 는 부르는 쪽이 보이는 것만 넘긴다)이고 영상이 있을 때만 ready.
 * 하나의 어댑터 — 화면 · 시험이 모두 이 함수를 쓴다.
 */
export function veloMediaView(
  label: string | null,
  lib: { exercises: readonly VeloLibraryRow[]; guides: readonly VeloLibraryRow[] },
  map?: Readonly<Record<string, { id: string; kind: VeloMediaKind }>>
): VeloMediaView {
  const ref = veloMediaRef(label, map);
  if (ref.status === 'none') return { status: 'none' };
  if (ref.status === 'pending') return { status: 'pending', title: VELO_MEDIA_PENDING, body: VELO_MEDIA_PENDING_BODY };
  const row = (ref.kind === 'exercise' ? lib.exercises : lib.guides).find((r) => r.id === ref.id);
  if (!row || (!row.videoPath && !row.referenceVideoId)) return { status: 'pending', title: VELO_MEDIA_PENDING, body: HELD };
  return {
    status: 'ready',
    kind: ref.kind,
    id: row.id,
    title: row.title,
    videoPath: row.videoPath,
    referenceVideoId: row.referenceVideoId,
    aspectRatio: row.aspectRatio,
  };
}
