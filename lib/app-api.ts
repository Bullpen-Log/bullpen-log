/**
 * 아이폰 앱(native/, Expo)과 서버가 맞추는 약속 번호.
 *
 * 앱은 요청마다 `x-bullpen-app: <APP_API_LEVEL>` 머리를 보낸다. 서버(/api/rpc)는 MIN_APP_API 보다 낮으면 426 을 돌려주고,
 * 앱은 '업데이트해 주세요' 화면을 띄운다(2026-10-17 엔지니어링 검토 D7). 지금 앱은 사이트를 불러와 늘 최신이지만, Expo 앱은
 * 사람마다 다른 판이 깔려 있어 서버 액션의 인자 · 돌려주는 모양을 바꾸면 업데이트 안 받은 앱이 깨진다.
 *
 * - 서버 액션의 인자나 돌려주는 모양을 앱이 못 알아듣게 바꾸면: APP_API_LEVEL 을 올리고, 옛 앱이 다 업데이트받기 전이라도
 *   막아야 하면 MIN_APP_API 도 올린다.
 * - 머리는 사이트 밖에서 쿠키만으로 /api/rpc 를 부르는 것(CSRF)도 막는다 — 브라우저는 남의 사이트에서 이런 머리를 못 붙인다.
 *
 * 순수 파일이다(웹 · 앱이 같이 쓴다). 앱 묶음에는 만들 때의 APP_API_LEVEL 이 박힌다.
 */
export const APP_API_HEADER = 'x-bullpen-app';

/** 이 코드가 말하는 약속 번호 — 앱은 이 값을 보낸다 */
export const APP_API_LEVEL = 9; // 오늘 암케어를 만들 때 선택한 단계와 장비를 보낸다.

/**
 * 출시 전 베타(2026-10-29, lib/release-gate.ts)를 아는 가장 낮은 번호 — 베타 제한을 받는 사람의 앱이 이보다 낮으면 RPC 가 426(업데이트)으로 답한다.
 * 그 앱은 베타 홈 · 잠금 안내를 그리지 못하고 잠긴 화면마다 일반 오류만 냈다. 정식 출시 · 대표관리자에게는 상관없다.
 */
export const BETA_APP_API = 8;

/** 서버가 받는 가장 낮은 번호 */
export const MIN_APP_API = 1;

/** 머리 값 → 번호(없거나 숫자가 아니면 0 — 앱이 아니거나 아주 옛 판) */
export function appApiLevelOf(header: string | null | undefined): number {
  const n = Number.parseInt(header ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** 변경된 기능의 화면에서만 업데이트를 안내한다. */
export function minAppApiForAction(action: string): number {
  // 예전 앱은 장비를 선택할 수 없다. 새로 만드는 요청에만 업데이트를 안내한다.
  if (action === 'armcare.makeArmcareRoutine') return 9;
  /* 팀 훈련 개정(계약 11절) — 참석 동작을 걷고 일정 · 오늘 화면 모양이 바뀌었다 */
  if (action.startsWith('app-team.') || action === 'app-org.loadOrgToday') return 7;
  if (
    action.startsWith('mechanics-review.') ||
    [
      'app-training-parts.loadAppMechanics',
      'mechanics.startMechanicsFocus',
      'mechanics.endMechanicsFocus',
      'mechanics.loadMechanicsFocusOffer',
    ].includes(action)
  )
    return 6;
  if (
    [
      'app-mechanics.loadAppMechanicsPlay',
      'mechanics.recordMechanicsDrill',
      'mechanics.finishMechanicsSession',
      'mechanics.saveMechanicsEquipment',
      'mechanics.convertMechanicsFocus',
      'mechanics.recordMechanicsNextDay',
      'mechanics.advanceMechanicsStage',
      'pitch-lab.loadAppLabDetail',
    ].includes(action)
  )
    return 5;
  return MIN_APP_API;
}
