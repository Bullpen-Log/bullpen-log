/**
 * 비시즌 구속 훈련 16주 일정(VELO-16W-01, 2026-12-23) — 시작 월요일 + 일차 + 역할로 그날 할 일을 정한다. 순수 파일이다.
 *
 * 근거: 승인된 설계 `싱커-16주-투구설계-1223/설계서.md` · `일자별진행표.csv`(역할별 112일, 원문 25~28쪽 일정표 대조).
 *   - 1~14주는 두 역할이 같고 15~16주만 다르다. 일정표 쪽은 1~4주 25쪽 · 5~10주 26쪽 · 11~14주 27쪽 · 15~16주 28쪽.
 *   - 코드마다 훈련 이름 · 수행 순서 · 기록 항목 · 동작 근거 쪽은 CSV 의 글을 그대로 쓴다(scripts/throwing-velo-selftest.mts 가 224줄을 대조한다).
 *   - 시작은 월요일이다. 월요일이 아니면 다음 월요일을 제안한다(설계 '등록').
 *   - 고강도(A · W · P · M)는 한 주 2회까지, 10주는 0회(설계 '제한' — 표 자체가 지키는지 시험이 본다).
 */
import { addDays, daysBetween, isDayKey } from '@/lib/mechanics/throwing-days';

export const VELO_PROGRAM_ID = 'offseason-velocity';
/** 새 일정의 판 — progress.throwing.run.velo.v 와 시작 입력 schedule 값 */
export const VELO_SCHEDULE = 'velo-16w-1';
export const VELO_DAYS = 112;
export const VELO_WEEKS = 16;
/** 15주 월요일 — 역할 · 경기일 재확인이 필요한 첫날 */
export const VELO_ROLE_CHECK_DAY = 99;
/** 재확인을 받기 시작하는 날(13주 월요일) */
export const VELO_ROLE_CHECK_OPEN = 85;
/** 적응 기간(1~4주)의 마지막 날 */
export const VELO_ADAPT_LAST_DAY = 28;

export type VeloRole = 'starter' | 'reliever';
export const VELO_ROLES: readonly { key: VeloRole; label: string; csv: string }[] = [
  { key: 'starter', label: '선발', csv: '선발' },
  { key: 'reliever', label: '구원', csv: '불펜' },
];
export const isVeloRole = (x: unknown): x is VeloRole => x === 'starter' || x === 'reliever';
export const veloRoleLabel = (r: VeloRole) => VELO_ROLES.find((x) => x.key === r)!.label;

export type VeloCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'G' | 'I' | 'K' | 'L' | 'M' | 'N' | 'O' | 'P' | 'R' | 'S' | 'T' | 'U' | 'W';
/**
 * 하루의 부하 종류 — 새 일정에만 쓰는 구분(설계 '제한').
 *   rest 완전 휴식(시작 버튼 없음 · 완료율 분모에서 뺀다) · noThrow 무투구 회복(투구 0) · recovery 회복 투구 · moderate 하이브리드 B 계열 ·
 *   high 고강도(주 2회 상한) · mound 코치 지정 마운드 과제 · game 경기 · 등판(기존 경기 기록을 연결)
 */
export type VeloLoad = 'rest' | 'noThrow' | 'recovery' | 'moderate' | 'high' | 'mound' | 'game';

export type VeloCodeDef = {
  code: VeloCode;
  /** CSV '훈련' */
  title: string;
  load: VeloLoad;
  /** CSV '수행 순서 설계' — 화면에 그대로 */
  sequence: string;
  /** CSV '기록' */
  record: string;
  /** CSV '동작 근거 쪽' */
  pages: string;
};

export const VELO_CODES: Readonly<Record<VeloCode, VeloCodeDef>> = {
  A: {
    code: 'A',
    title: '하이브리드 A',
    load: 'high',
    sequence:
      '투구 준비 → 리버스 스로우 → 피벗 픽오프 → 개인 드릴 ① → 개인 드릴 ② → 워킹 와인드업 → 거리를 늘리며 높은 궤적으로 롱토스 → 돌아오면서 낮고 강한 송구 → 마무리',
    record: '거리 · 공별 실제 투구 수 · 체감 강도',
    pages: '15–16',
  },
  B: {
    code: 'B',
    title: '하이브리드 B',
    load: 'moderate',
    sequence:
      '투구 준비 → 리버스 스로우 → 피벗 픽오프 → 개인 드릴 ① → 개인 드릴 ② → 워킹 와인드업 → 거리를 늘리며 높은 궤적으로 롱토스 → 가볍게 돌아오기 · 강한 송구 제외 → 마무리',
    record: '거리 · 공별 실제 투구 수 · 체감 강도',
    pages: '15–16',
  },
  C: {
    code: 'C',
    title: 'B + 마운드 제구',
    load: 'moderate',
    sequence:
      '투구 준비 → 리버스 스로우 → 피벗 픽오프 → 개인 드릴 ① → 개인 드릴 ② → 워킹 와인드업 → 거리를 늘리며 높은 궤적으로 롱토스 → 가볍게 돌아온 후 마운드에서 목표와 실제 위치 비교 → 마무리',
    record: '거리 · 공별 실제 투구 수 · 체감 강도 · 제구 결과',
    pages: '15–16',
  },
  D: {
    code: 'D',
    title: '구종 기준 측정',
    load: 'mound',
    sequence: '투구 준비 → 코치가 지정한 플라이오 준비 → 현재 구종별 영상과 측정값 확보 → 마무리',
    record: '구종 · 영상 · 기준값',
    pages: '16, 27–28',
  },
  E: {
    code: 'E',
    title: '구종 실전 적용',
    load: 'mound',
    sequence: '투구 준비 → 코치가 지정한 플라이오 준비 → 의도한 구질과 코스를 함께 재현 → 마무리',
    record: '목표 코스 · 실제 코스',
    pages: '16, 27–28',
  },
  G: {
    code: 'G',
    title: '선발 경기',
    load: 'game',
    sequence: '실제 등판 여부 확인 → 팀 일정 및 준비 루틴 확인 → 기존 경기 기록 연결 · 미등판 시 미등판 저장 → 등판 후 상태 확인',
    record: '경기 ID · 등판 여부 · 실제 투구 수',
    pages: '28',
  },
  I: {
    code: 'I',
    title: '구원 등판',
    load: 'game',
    sequence: '실제 등판 여부 확인 → 팀 일정 및 준비 루틴 확인 → 기존 경기 기록 연결 · 미등판 시 미등판 저장 → 등판 후 상태 확인',
    record: '경기 ID · 등판 여부 · 실제 투구 수',
    pages: '28',
  },
  K: {
    code: 'K',
    title: '불펜 투구',
    load: 'mound',
    sequence: '투구 준비 → 코치가 지정한 플라이오 준비 → 코치가 정한 불펜 진행 → 마무리',
    record: '구종별 투구 수 · 강도',
    pages: '16, 27–28',
  },
  L: {
    code: 'L',
    title: '실전 타자 상대',
    load: 'mound',
    sequence: '투구 준비 → 코치가 지정한 플라이오 준비 → 실제 타자를 상대로 투구 → 마무리',
    record: '타석 · 투구 수 · 결과',
    pages: '16, 27–28',
  },
  M: {
    code: 'M',
    title: '일반구 마운드',
    load: 'high',
    sequence: '투구 준비 → 코치가 지정한 플라이오 준비 → 일반 야구공으로 마운드 투구 → 마무리',
    record: '세트 · 실제 투구 수 · 휴식 · 구속',
    pages: '16',
  },
  N: {
    code: 'N',
    title: '무투구 회복',
    load: 'noThrow',
    sequence: '스트레칭 · 밴드 · 손목 중량 · 숄더 튜브 → 마무리 중 던지지 않는 동작만 · 위로 던지기 제외',
    record: '투구 0 · 회복 기록',
    pages: '15',
  },
  O: {
    code: 'O',
    title: '완전 휴식',
    load: 'rest',
    sequence: '오늘은 투구를 쉬고 다음 일정을 확인합니다.',
    record: '운동 시작 버튼 없음 · 완료율 분모에서 제외',
    pages: '18',
  },
  P: {
    code: 'P',
    title: '플라이오볼 구속',
    load: 'high',
    sequence: '투구 준비 → 개인 드릴 ① → 개인 드릴 ② → 워킹 와인드업 → 마무리',
    record: '드릴별 공 규격 · 실제 횟수 · 측정값 종류',
    pages: '11–13, 16',
  },
  R: {
    code: 'R',
    title: '회복 투구',
    load: 'recovery',
    sequence: '투구 준비 → 리버스 스로우 → 피벗 픽오프 → 가벼운 캐치볼 · 거리 늘리기와 강한 복귀 송구 제외 → 마무리',
    record: '실제 캐치볼 수와 체감 강도',
    pages: '15',
  },
  S: {
    code: 'S',
    title: '구종 형태 조정',
    load: 'mound',
    sequence: '투구 준비 → 코치가 지정한 플라이오 준비 → 그립과 동작 단서를 바꾸며 구질 비교 → 마무리',
    record: '그립 · 변화 · 구질',
    pages: '16, 27–28',
  },
  T: {
    code: 'T',
    title: '회복 + 짧은 불펜',
    load: 'recovery',
    sequence: '투구 준비 → 리버스 스로우 → 피벗 픽오프 → 가벼운 캐치볼 → 짧은 거리에서 가벼운 불펜 → 마무리',
    record: '거리 · 실제 투구 수 · 컨디션',
    pages: '15',
  },
  U: {
    code: 'U',
    title: '구종 설계',
    load: 'mound',
    sequence: '투구 준비 → 코치가 지정한 플라이오 준비 → 세부 목표를 코치가 확정한 후 구종 설계 진행 → 마무리',
    record: '목표 · 구종 · 결과',
    pages: '16, 27–28',
  },
  W: {
    code: 'W',
    title: '가중구 마운드',
    load: 'high',
    sequence: '투구 준비 → 코치가 지정한 플라이오 준비 → 가중 야구공 구성과 순서 확인 → 마운드에서 공별로 진행 → 마무리',
    record: '짧은 구성 또는 전체 구성 · 무게별 횟수와 구속',
    pages: '16',
  },
};

/** 1~14주(두 역할 같다) — 한 주 일곱 글자, 월요일부터 */
const COMMON_WEEKS = [
  'RBRBRBO',
  'RBRARBO',
  'RARBRAO',
  'RARBRAO',
  'RARBRWO',
  'RPRBRWO',
  'RPRBRWO',
  'RMRBRWO',
  'RMRBRWO',
  'RBRBRBO',
  'RDRCRUO',
  'RSRCRSO',
  'RLRBREO',
  'RLRBRLO',
] as const;
/** 15~16주(역할마다) */
const ROLE_WEEKS: Record<VeloRole, readonly [string, string]> = {
  starter: ['NKRBTGR', 'NKRBTGR'],
  reliever: ['TIRBTIR', 'TIRBTIR'],
};

export const VELO_WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] as const;
export const HIGH_CODES: ReadonlySet<VeloCode> = new Set<VeloCode>(['A', 'W', 'P', 'M']);
export const GAME_CODES: ReadonlySet<VeloCode> = new Set<VeloCode>(['G', 'I']);

/** 원문 일정표 쪽 */
export const veloWeekPage = (week: number) => (week <= 4 ? 25 : week <= 10 ? 26 : week <= 14 ? 27 : 28);

/** 역할 · 일차(1~112) → 코드 */
export function veloCodeOf(role: VeloRole, n: number): VeloCode {
  if (!Number.isInteger(n) || n < 1 || n > VELO_DAYS) throw new Error(`velo day out of range: ${n}`);
  const week = Math.ceil(n / 7);
  const row = week <= 14 ? COMMON_WEEKS[week - 1] : ROLE_WEEKS[role][week - 15];
  return row[(n - 1) % 7] as VeloCode;
}

export type VeloCalendarDay = {
  /** 일차 1~112 */
  n: number;
  week: number;
  /** 0 월 … 6 일 */
  weekday: number;
  weekdayLabel: string;
  code: VeloCode;
  page: number;
  /** YYYY-MM-DD */
  date: string;
};

export function veloCalendarDay(role: VeloRole, startOn: string, n: number): VeloCalendarDay {
  const week = Math.ceil(n / 7);
  const weekday = (n - 1) % 7;
  return { n, week, weekday, weekdayLabel: VELO_WEEKDAYS[weekday], code: veloCodeOf(role, n), page: veloWeekPage(week), date: addDays(startOn, n - 1) };
}

/** 112일 전체(미리보기 · 달력) */
export function veloCalendar(role: VeloRole, startOn: string): VeloCalendarDay[] {
  return Array.from({ length: VELO_DAYS }, (_, i) => veloCalendarDay(role, startOn, i + 1));
}

/** 날짜 → 일차(시작 전이면 0 이하, 끝난 뒤면 113 이상) */
export const veloDayNumber = (startOn: string, date: string) => daysBetween(startOn, date) + 1;

/** 월요일인가(UTC 날짜 키 — 서버 날짜 키와 같은 셈) */
export function isMonday(key: string): boolean {
  if (!isDayKey(key)) return false;
  return new Date(`${key}T00:00:00Z`).getUTCDay() === 1;
}

/** 시작일로 고를 수 있는 월요일 — 오늘이 월요일이면 오늘부터, 아니면 다음 월요일부터 count 개 */
export function veloStartChoices(today: string, count = 4): string[] {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const first = addDays(today, (8 - dow) % 7);
  return Array.from({ length: count }, (_, i) => addDays(first, i * 7));
}

/** 시작일 검사 — 월요일 · 오늘 이후 · 8주 안 */
export const VELO_START_AHEAD_WEEKS = 8;
export function veloStartError(startOn: unknown, today: string): string | null {
  if (!isDayKey(startOn) || !isMonday(startOn)) return '시작일은 월요일로 선택합니다.';
  if (startOn < today) return '시작일은 오늘이나 그 뒤 월요일로 선택합니다.';
  if (daysBetween(today, startOn) > VELO_START_AHEAD_WEEKS * 7) return `시작일은 ${VELO_START_AHEAD_WEEKS}주 안의 월요일로 선택합니다.`;
  return null;
}

/** 표 검사(시험과 화면이 같이 쓴다) — 한 주 고강도 수 */
export function veloHighCount(role: VeloRole, week: number): number {
  let count = 0;
  for (let d = 1; d <= 7; d++) if (HIGH_CODES.has(veloCodeOf(role, (week - 1) * 7 + d))) count++;
  return count;
}
