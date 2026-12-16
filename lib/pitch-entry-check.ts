import { isRestSession, validateSessionType } from '@/lib/session-type';
import { cleanCues, isRatedSession, readSatisfaction } from '@/lib/pitch-satisfaction';
import { readEffortInput } from '@/lib/pitch-effort';

/**
 * 투구 기록 값 검사 — 남기기 · 고치기(app/api/pitch-log/route.ts)와 코치의 기록 고치기 카드(lib/pitch-log-op.ts)가 같은 규칙을 쓴다.
 * 2026-12-16 COACH-V2-1216: route.ts 에 있던 것을 글자 그대로 옮겼다(규칙은 바꾸지 않음). 순수 파일.
 */

/*
 * 값의 범위.
 *
 * 규칙으로 무엇을 하라고 시키려는 것이 아니라 오타를 잡으려는 것이다. 450 을
 * 치려다 4500 을 치면 그 하루가 부하 지수를 끌어올리는데, 지수는 28일을
 * 되돌아보므로 한 달 내내 '위험'이 뜬다. 그 숫자로 휴식일과 운동 강도가
 * 정해지니 앱이 통째로 헛돈다.
 *
 * 그래서 선은 넉넉하게 긋는다. 실제로 있을 법한 값은 하나도 막지 않고,
 * 자릿수를 잘못 친 것만 걸리는 자리다.
 *   투구수 200 — 한 번에 200구를 던지는 사람은 없다(경기 최다가 120구쯤, 2026-12-04 김민 500 → 200)
 *   구속 30~200 — 세계 기록이 169km/h 이고, 초등학생도 30km/h 는 넘는다
 */
export const MAX_PITCH_COUNT = 200;
const MIN_VELOCITY = 30;
const MAX_VELOCITY = 200;

/** 저장할 수 있는 형태로 다듬은 기록 값 */
export type CheckedEntry = {
  sessionType: string;
  pitchCount: number;
  intensity: number;
  /** 체감 강도 5~100%(2판 D2). 쉰 날 · 옛 화면이 intensity 만 보낸 기록은 null — lib/pitch-effort.ts */
  effortPct: number | null;
  maxVelocity: number | null;
  avgVelocity: number | null;
  memo: string | null;
};

/**
 * 폼에서 온 기록 값을 검사한다.
 *
 * 새로 남길 때(POST)와 고칠 때(PATCH)가 같은 규칙을 써야 하므로
 * 한 곳에 모아둔다. 따로 두면 한쪽만 고쳐져 서로 어긋난다.
 */
export function checkEntry(
  body: Record<string, unknown>
): { error: string } | { entry: CheckedEntry; legacyEffort: boolean } {
  /* 투구 종류는 꼭 — 비면 '불펜'으로 넣던 것을 없앴다(2026-10-18 사용자). 캐치볼이 불펜 날로 셈됐다 */
  if (String(body.sessionType ?? '').trim() === '') return { error: '투구 종류를 골라 주세요.' };
  const checkedType = validateSessionType(String(body.sessionType ?? ''));
  if ('error' in checkedType) return checkedType;

  /*
   * 쉰 날은 투구수와 강도가 0이다.
   *
   * 화면에서 그 칸을 감추므로 값이 아예 안 오거나 빈 값으로 온다.
   * 여기서 0으로 못박아, 부하에 아무것도 더하지 않게 한다.
   */
  const resting = isRestSession(checkedType.value);

  const pitchCount = resting ? 0 : Number.parseInt(String(body.pitchCount), 10);

  if (!resting) {
    if (Number.isNaN(pitchCount)) {
      return { error: '투구수를 올바르게 입력해 주세요' };
    }
    if (pitchCount < 1) {
      return {
        error: '투구수는 1개 이상이어야 해요. 안 던진 날은 종류에서 휴식을 고르세요',
      };
    }
    if (pitchCount > MAX_PITCH_COUNT) {
      return {
        error: `투구수가 ${MAX_PITCH_COUNT}구를 넘어요. 자릿수를 잘못 누르지 않았는지 확인해 주세요. 나눠 던졌다면 따로 나눠 남겨 주세요`,
      };
    }
  }

  /*
   * 체감 강도 — 새 화면은 effortPct(5~100%)를, 옛 화면(배포 직전에 열어 둔 탭 · 옛 앱)은 intensity(1~10)를 보낸다.
   * 둘 다 같은 규칙으로 읽어 두 칸을 채운다(lib/pitch-effort.ts). 쉰 날은 effortPct null · intensity 0.
   */
  const effort = readEffortInput(body, resting);
  if ('error' in effort) return effort;

  /*
   * 구속은 둘 다 선택 항목이다.
   *
   * 스피드건이 없는 선수가 훨씬 많은데, 구속을 필수로 두면 그 선수들은 기록을
   * 아예 못 남긴다. 기록이 없으면 부하 지수도 트레이닝도 돌지 않으므로
   * 앱이 통째로 멈춘다. 부하는 투구수 × 강도라서 구속 없이도 계산된다.
   */
  const readVelocity = (
    raw: unknown,
    label: string
  ): { error: string } | { value: number | null } => {
    if (raw === '' || raw == null) return { value: null };
    const value = Number.parseFloat(String(raw));
    if (Number.isNaN(value) || value <= 0) {
      return { error: `${label}을 숫자로 입력해 주세요` };
    }
    if (value < MIN_VELOCITY || value > MAX_VELOCITY) {
      return {
        error: `${label}은 ${MIN_VELOCITY}~${MAX_VELOCITY} km/h 사이로 입력해 주세요. 단위가 mph 라면 km/h 로 바꿔서 넣어 주세요`,
      };
    }
    return { value };
  };

  const max = resting ? { value: null } : readVelocity(body.maxVelocity, '최고 구속');
  if ('error' in max) return max;
  const avg = resting ? { value: null } : readVelocity(body.avgVelocity, '평균 구속');
  if ('error' in avg) return avg;

  const maxVelocity = max.value;
  const avgVelocity = avg.value;

  // 최고 구속이 없으면 견줄 대상이 없으므로 이 검사도 건너뛴다.
  if (maxVelocity != null && avgVelocity != null && avgVelocity > maxVelocity) {
    return { error: '평균 구속이 최고 구속보다 클 수 없어요' };
  }

  return {
    entry: {
      sessionType: checkedType.value,
      pitchCount,
      intensity: effort.intensity,
      effortPct: effort.effortPct,
      maxVelocity,
      avgVelocity,
      memo: String(body.memo ?? '').trim() || null,
    },
    legacyEffort: effort.legacy,
  };
}

/**
 * 투구 만족도 · 좋았던 것 · 아쉬웠던 것을 검사한다.
 *
 * 보낼 때만 손댄다(data 가 null 이면 그대로 둔다) — 영상 목록과 같은 까닭이다. 이 칸이 생기기 전 화면은
 * 값을 안 보내서, 없을 때 비운다고 치면 그 화면에서 메모만 고쳐도 매겨 둔 만족도가 날아간다.
 * 만족도를 받지 않는 종류(캐치볼 · 휴식)면 늘 비운다.
 */
export function checkSatisfaction(
  body: Record<string, unknown>,
  sessionType: string
):
  | { error: string }
  | { data: { satisfaction: number | null; cuesGood: string[]; cuesBad: string[] } | null } {
  if (!isRatedSession(sessionType)) {
    return { data: { satisfaction: null, cuesGood: [], cuesBad: [] } };
  }
  if (body.satisfaction === undefined) return { data: null };
  const read = readSatisfaction(body.satisfaction);
  if ('error' in read) return read;
  return { data: { satisfaction: read.value, ...cleanCues(body.cuesGood, body.cuesBad) } };
}
