import { contractNeedsWeight, contractUsesWeight } from '@/lib/workout/load/contract';
import { formatWeight, type WeightUnit } from '@/lib/units';
import { equipmentName } from '@/lib/equipment-requirements';

/**
 * 운동·드릴에 붙이는 분류 항목.
 *
 * 설명 글은 사람만 읽을 수 있어서, 나중에 "어깨가 뻐근할 때 할 운동"을
 * 코드로 추려내려면 이렇게 값이 정해진 항목이 따로 있어야 한다.
 *
 * 여기 목록을 바꾸면 이미 등록된 영상의 태그와 어긋날 수 있으므로,
 * 값을 지우거나 이름을 바꿀 때는 기존 데이터를 함께 손봐야 한다.
 */

/* --------------------------------- 트레이닝 -------------------------------- */

/** 운동이 목표로 하는 신체 부위 */
/** 부위 이름 하나. 이 목록 밖의 이름은 어디서도 쓸 수 없다. */
export type BodyPart = (typeof BODY_PARTS)[number];

export const BODY_PARTS = [
  '어깨',
  '견갑',
  '가슴',
  '등',
  '이두',
  '삼두',
  '팔꿈치',
  '손목·전완',
  '코어',
  '고관절',
  '햄스트링·둔근',
  /**
   * 종아리와 발목.
   *
   * 처음에는 이 항목이 없어서 카프 레이즈·발목 안정성 운동을 모두 '고관절'로
   * 넣어 두었는데, 그러면 하체 운동을 부위로 골라낼 때 엉뚱한 것이 섞인다.
   * 투수는 앞발로 착지해 버티는 순간 발목이 크게 일하므로 따로 둔다.
   */
  '종아리·발목',
  '전신',
] as const;

/**
 * 화면에 보일 큰 부위 — 체크인 아픈 자리의 넷(어깨 · 팔꿈치 · 몸통 · 하체, lib/body-spots SPOT_GROUPS)과 전신.
 * 저장 값(BODY_PARTS)과 거르기는 그대로 두고 보일 때만 묶는다(2026-11-06 김민: 운동 설명도 같은 부위로 단순화).
 * 이두 · 삼두는 팔꿈치 — 암케어 부위도 이두근을 팔꿈치 앞쪽, 삼두근을 팔꿈치 뒤쪽에 둔다(lib/armcare/anatomy).
 */
const BODY_GROUP: Record<BodyPart, '어깨' | '팔꿈치' | '몸통' | '하체' | '전신'> = {
  어깨: '어깨',
  견갑: '어깨',
  가슴: '몸통',
  등: '몸통',
  이두: '팔꿈치',
  삼두: '팔꿈치',
  팔꿈치: '팔꿈치',
  '손목·전완': '팔꿈치',
  코어: '몸통',
  고관절: '하체',
  '햄스트링·둔근': '하체',
  '종아리·발목': '하체',
  전신: '전신',
};
const BODY_GROUP_ORDER = ['어깨', '팔꿈치', '몸통', '하체', '전신'] as const;

/** 저장된 부위들 → 큰 부위(겹침 없이, 어깨 · 팔꿈치 · 몸통 · 하체 · 전신 차례). 모르는 이름은 뺀다 */
export function bodyGroups(parts: readonly string[]): string[] {
  const got = new Set(parts.map((p) => BODY_GROUP[p as BodyPart]).filter(Boolean));
  return BODY_GROUP_ORDER.filter((g) => got.has(g));
}

/**
 * 운동 강도 다섯 단계.
 *
 * 이 값은 안전 필터가 직접 쓴다. 부하가 높거나 몸이 안 좋은 날에는
 * 위쪽 단계를 후보에서 빼기 때문에, 올릴 때 정확히 매기는 것이 중요하다.
 *
 * `level` 숫자를 함께 두는 이유가 있다. 규칙을 이름으로 쓰면
 * ("'높음'이 아니면 통과") 나중에 단계를 늘렸을 때 새 이름이 그 조건을
 * 그냥 통과해버린다. 숫자로 비교하면 그런 구멍이 생기지 않는다.
 */
export const INTENSITY_LEVELS = [
  /*
   * desc 는 단계를 고르는 사람(관리자 등록 폼)을 위한 '대략 어떤 운동인가' 설명이다.
   * 안전을 약속하는 말('매일 해도 된다' · '던진 날에도 된다')은 쓰지 않는다(EX-RX01, 2026-11-13) —
   * 몸 상태 · 통증 · 등판 일정에 따른 판단은 일정 엔진과 사용자 몫이다. name · level 은 저장값이라 그대로.
   */
  { level: 1, name: '매우 낮음', desc: '스트레칭·가동성 위주의 가벼운 운동' },
  { level: 2, name: '낮음', desc: '회복·이완 위주의 가벼운 운동' },
  { level: 3, name: '중간', desc: '평소 훈련일에 하는 정도의 운동' },
  { level: 4, name: '높음', desc: '무게를 다루는 근력 운동. 다음 날 근육이 뻐근할 수 있음' },
  { level: 5, name: '매우 높음', desc: '최대 근력·전력 점프. 회복에 시간이 더 걸릴 수 있어 등판 일정과 함께 봄' },
] as const;

/** 이름 → 단계 숫자. 목록에 없는 값은 가장 위험한 쪽으로 본다. */
export function intensityLevel(name: string): number {
  const found = INTENSITY_LEVELS.find((l) => l.name === name);
  /*
   * 모르는 이름이 오면 최고 단계로 친다.
   * 안전 쪽에서 틀리는 편이 맞다 — 잘못 들어온 값이 필터를 통과해
   * 몸이 안 좋은 날 고강도 운동이 추천되는 것보다는, 빠지는 쪽이 낫다.
   */
  return found ? found.level : MAX_INTENSITY_LEVEL;
}

export const MAX_INTENSITY_LEVEL = 5;

/** 이 단계까지만 허용한다는 뜻 — 규칙을 읽기 쉽게 이름을 붙여 둔다. */
/**
 * 무게를 싣는 장비 — 회복날 · 통증날에 이 장비가 드는 운동을 뺀다(lib/report/theme.ts 의 isRecoveryLight,
 * lib/armcare/routine.ts). 2026-10-09 전에는 두 파일에 같은 목록이 따로 있었다.
 */
export const HEAVY_EQUIPMENT: readonly string[] = ['덤벨', '바벨', '케틀벨', '원판', '케이블', '머신'];

export const INTENSITY_CAP = {
  /** 스트레칭·가동성만 */
  MOBILITY_ONLY: 1,
  /** 가벼운 회복까지 */
  RECOVERY: 2,
  /** 평소 훈련까지 — 무게 드는 것은 제외 */
  MODERATE: 3,
  /** 근력까지 — 최대 강도만 제외 */
  STRENGTH: 4,
  /** 제한 없음 */
  ALL: 5,
} as const;

export const DIFFICULTY_LEVELS = [
  /* 기술 난이도 설명이다 — '누구나 할 수 있다'는 약속처럼 읽히지 않게 쓴다(EX-RX01). name 은 저장값이라 그대로 */
  { name: '초급', desc: '동작이 비교적 단순함' },
  { name: '중급', desc: '기본 동작에 익숙하면 좋음' },
  { name: '상급', desc: '동작이 복잡하거나 숙련이 필요함' },
] as const;

/**
 * 운동에 필요한 도구. 성격이 비슷한 것끼리 묶어 두었고,
 * 화면의 뱃지도 이 순서로 나온다.
 *
 * 여기 없는 이름은 등록 폼에서 걸러져 저장되지 않는다(pickMany).
 * 새 도구를 쓰는 운동이 생기면 반드시 여기에 먼저 넣어야 한다.
 *
 * 쓰는 운동이 하나도 없는 이름은 두지 않는다. 목록에 있어도 후보를 넓힐 뿐
 * 좁히지는 않아 해가 없지만, 가진 장비를 고르는 화면에서 "이걸 켜면 뭐가
 * 나오나" 하고 켜 봐도 아무것도 안 늘어난다 — 고를 것이 없는 칸이 남는다.
 * 야구공·폼롤러·마사지볼·머신을 그래서 뺐다(2026-09-01).
 */
export const EXERCISE_EQUIPMENT = [
  // 맨몸과 몸을 거는 것
  '맨몸',
  '밴드',
  'TRX',
  /*
   * 철봉.
   *
   * 처음에는 목록에 없었다. 그래서 풀업·친업·데드행이 '맨몸'으로 등록됐고,
   * 철봉이 없는 사람에게도 그 운동이 나왔다. 몸만 있으면 되는 것이 아니라
   * 매달릴 봉이 있어야 하는 운동이다.
   *
   * 없으면 상체 당기기가 크게 비는 것도 이유다. 등 운동의 대표가 풀업·친업·
   * 인버티드 로우인데, 봉을 못 쓰면 밴드 로우와 TRX 로우 정도만 남는다.
   * 학교 웨이트장과 공원 철봉은 흔하다.
   */
  '철봉',
  // 무게
  '덤벨',
  '바벨',
  '원판',
  '케틀벨',
  // 공
  '메디신볼',
  /*
   * 플라이오볼 — 0.5~1kg 남짓한 작은 공(2026-10-04 사용자분이 목록에 넣기로 정함).
   *
   * 한 팔 90/90 벽 던지기 · 벽 드리블 · 볼 드롭 · 손목 플립은 투수 재활에서 이 공으로 한다. 흔한 메디신볼(2kg 이상)로
   * 한 팔 던지기를 하면 무거워 오히려 위험해서, '메디신볼'로 적어 두면 그 공만 가진 사람에게도 나왔다.
   * 메카닉 드릴(DRILL_EQUIPMENT)도 같은 이름을 쓴다 — 예전 '웨이티드볼'을 2026-10-04 이 이름으로 맞췄다(사용자분).
   */
  '플라이오볼',
  '짐볼',
  /*
   * 물이 든 도구 — 메카닉 드릴(DRILL_EQUIPMENT)에만 있었는데, 코어 · 파워 운동 7개도
   * 쓴다. 이 목록에 없어서 가진 장비를 고른 사람에게는 그 7개가 아예 안 나왔다
   * (2026-09-27, 사용자분이 목록에 넣기로 정함).
   */
  '워터볼',
  '워터백',
  // 기구
  '케이블',
  /*
   * 헬스장 머신(레그 프레스 · 레그 컬 · 핵 스쿼트 · 힙 어덕션 …) — 기구마다 나누지 않고 하나로 묶는다(2026-11-08 김민: "장비는 그냥
   * 머신으로 통일"). 장비 판정이 '모두 있어야 함'이라 잘게 나누면 헬스장에 가도 후보가 빠진다. 2026-09-01 에 뺀 것은 쓰는 운동이 없어서였다.
   * 근력 프로그램(lib/program/program.ts isWeighted)은 머신을 안 쓴다 — 본운동 · 보조는 바벨 · 덤벨 · 케이블로 그대로.
   */
  '머신',
  /*
   * 실내 자전거 · 로잉머신 · 악력기는 넣었다가 뺐다(2026-09-27). 트레이닝 설정의 장비에
   * 없는 도구라, 그것을 쓰는 운동은 숨기고 이 목록 안의 도구로만 채우기로 했다(사용자분).
   */
  // 받침
  '벤치',
  '박스',
  '스텝박스',
] as const;

/**
 * 무게를 숫자로 적을 수 있는 장비.
 *
 * 맨몸 스트레칭에 "몇 kg 들었나요"를 물으면 답할 것이 없다. 밴드는 무게가
 * 아니라 장력이라 kg으로 적을 수 없고, 메디신볼·짐볼은 무게가 고정이라
 * 매번 적을 값어치가 없다.
 */
const WEIGHTED_EQUIPMENT: readonly string[] = ['덤벨', '바벨', '원판', '케틀벨', '머신'];

/**
 * 무게를 반드시 적어야 하는 장비.
 *
 * 무게 칸이 뜨는 다섯 중 둘만이다. 바벨과 덤벨은 몇 kg 을 들었는지가 곧 그날의
 * 운동이라, 안 적으면 그 기록으로 할 수 있는 말이 없다. 원판과 케틀벨은
 * 무게가 정해진 물건 하나를 집어 드는 쪽이라 매번 적게 하면 성가시기만 하다.
 */
const REQUIRED_WEIGHT_EQUIPMENT: readonly string[] = ['덤벨', '바벨'];

/** 이 운동에 무게 칸을 낼 것인가 */
/* ------------------------------- 동작 패턴 ------------------------------- */

/**
 * 몸을 어떤 방식으로 쓰는가.
 *
 * BODY_PARTS 와 다른 축이다. 저쪽은 '어느 근육을 쓰나'이고 이쪽은 '어떻게
 * 움직이나'다. 데드리프트와 스쿼트는 둘 다 하체인데 몸을 쓰는 방식이 다르다.
 *
 * 하루 구성을 짤 때 필요한 축이다. 카테고리만 맞으면 무엇이든 들어가던 때는
 * 60일 중 25일이 본운동을 무릎 계열로만 채웠다.
 *
 * 빠른 동작을 따로 두지 않는다. 박스 점프는 빠른 스쿼트이지 다른 계열이
 * 아니다 — 관절이 하는 일로 가른다. 그래야 "스쿼트 하고 나서 점프"가
 * 겹친다는 것이 드러난다.
 */
export const MOVEMENT_PATTERNS = [
  { name: '힌지', desc: '고관절을 접었다 편다 — 데드리프트·RDL·브리지' },
  { name: '스쿼트', desc: '두 발로 무릎을 굽혔다 편다 — 스쿼트·레그프레스' },
  { name: '런지', desc: '한 발에 실어 무릎을 굽힌다 — 런지·스텝업·스플릿' },
  { name: '밀기', desc: '몸에서 밀어낸다 — 프레스·푸쉬업·딥스' },
  { name: '당기기', desc: '몸쪽으로 당긴다 — 로우·풀업(컬은 고립)' },
  { name: '회전', desc: '몸통을 돌리거나 돌아가지 않게 버틴다' },
  { name: '운반', desc: '무게를 들고 버티거나 걷는다' },
  /*
   * 종아리를 따로 둔다.
   *
   * 무릎을 굽히는 것도 고관절을 접는 것도 아니라서 스쿼트·힌지 어디에도 못
   * 넣는다. 그렇다고 비워 두었더니 겹침 판정을 아예 안 받아서, 하체 근력 날
   * 본운동의 32%가 카프 레이즈로 채워졌다 — 하루에 네 개가 나온 날도 있었다.
   * 따로 두면 다른 계열과 똑같이 '하루에 하나'로 걸린다.
   */
  { name: '카프', desc: '발목으로 밀어낸다 — 카프 레이즈' },
  /*
   * 한 근육만 따로 키우는 보조 운동 — 컬 · 레이즈 · 삼두 익스텐션(2026-10-04).
   *
   * 암케어에 있던 고립 운동 스무 개를 상체 스트렝스로 옮기면서 따로 두었다. 상체날 본운동은 밀기 · 당기기를 하나씩 먼저
   * 고르는데(theme.ts 의 clashes), 운동의 무게를 따지지 않고 돌려 가며 고른다. 컬을 '당기기', 레이즈를 '밀기'로 적으면
   * 로우 · 벤치프레스 자리를 레이즈가 차지하는 날이 생긴다. 따로 두면 카프처럼 '하루에 하나'로 걸리고 밀기 · 당기기는 그대로 남는다.
   */
  { name: '고립', desc: '한 근육만 따로 키운다 — 컬 · 레이즈 · 삼두 익스텐션' },
  /*
   * 보강 — 약해지기 쉬운 곳(고관절 · 내전근 · 무릎 · 발목)을 지키는 보조 운동(2026-12-09).
   *
   * 예전에는 '회복 및 보강'이라는 카테고리였다. 하체 · 모빌리티와 겹쳐 라이브러리에서 갈 곳이 헷갈려 카테고리를 걷고, 하체
   * 스트렝스 안의 계열로 옮겼다. 본운동 · 근력 날 셈 · 무거운 하체에는 안 들고 일정의 '보강' 구간만 이 계열을 뽑는다(isPrehab).
   */
  { name: '보강', desc: '약해지기 쉬운 곳을 지킨다 — 밴드 · 버티기 · 내전근' },
] as const;

/** 보강 계열인가 — 일정의 보강 구간에만 들고, 본운동 · 근력 날 · 무거운 하체 셈에서는 빠진다 */
export const PREHAB_PATTERN = '보강';
export function isPrehab(ex: { movementPattern?: string | null }): boolean {
  return ex.movementPattern === PREHAB_PATTERN;
}

/*
 * EX-LOAD01 — 두 판단은 이제 장비 기록 계약(lib/workout/load/contract.ts)의 투영이다. 따로 장비 목록을 들고 셈하지 않는다
 * (예전에는 usesWeight 가 머신을 받고 케이블을 안 받았고, next-weight 의 weightKindOf 는 반대였다). 위 두 목록은 뜻 설명으로만 남긴다.
 */
void WEIGHTED_EQUIPMENT;
void REQUIRED_WEIGHT_EQUIPMENT;

/** 무게 숫자를 받는 장비인가 — 자유 중량 · 케이블 · 머신 · 도구 무게. 맨몸 · 받침 · 밴드 · 섞여 정하지 못한 것은 아니다 */
export function usesWeight(equipment: readonly string[]): boolean {
  return contractUsesWeight(equipment);
}

/** 이 운동은 무게를 안 적으면 완료로 남길 수 없는가(바벨 · 덤벨) */
export function needsWeight(equipment: readonly string[]): boolean {
  return contractNeedsWeight(equipment);
}

/* ------------------------------ 세트·횟수·휴식 ----------------------------- */

/**
 * 운동을 어떻게 수행하는가.
 *
 * 아직 채우지 않은 운동이 있을 수 있어 전부 비어 있을 수 있다.
 * 비어 있으면 화면에 아무것도 내지 않는다 — 지어내는 것보다 낫다.
 */
export type Prescription = {
  sets: number | null;
  /** 횟수로 하는 운동 */
  reps: number | null;
  /** 시간으로 버티는 운동 (횟수 대신) */
  holdSeconds: number | null;
  restSeconds: number | null;
  /** 좌우를 따로 하는 운동인가 — 한 세트에 양쪽을 다 한다는 뜻 */
  perSide: boolean;
};

/** 초를 사람이 읽기 좋게. 180 → '3분', 90 → '1분 30초', 45 → '45초' */
export function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}초`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m}분` : `${m}분 ${s}초`;
}

/* ------------------------- 큰 근육 · 작은 근육 ------------------------- */

/**
 * 다관절(큰 근육) 운동으로 보는 부위.
 *
 * 세트 사이 쉬는 시간이 여기서 갈린다. 연구는 "다관절 vs 단관절"로 나누는데,
 * 앱에는 관절 수가 없고 목표 부위가 있다. 큰 근육이 목표에 하나라도 들어가면
 * 다관절 동작으로 본다 — 벤치프레스[가슴·삼두·어깨], 풀업[등·견갑·이두],
 * 스쿼트[고관절·햄스트링·둔근]가 모두 이 규칙으로 맞게 갈린다.
 */
export const LARGE_MUSCLE_PARTS: readonly string[] = [
  '햄스트링·둔근',
  '고관절',
  '등',
  '가슴',
  '전신',
];

/**
 * 큰 근육을 쓰는 다관절 동작인가.
 *
 * 큰 근육 부위가 있으면 다관절로 본다. 여기에 하나를 더 본다 — 어깨와 함께
 * 이두·삼두가 목표에 들어가면 어깨관절과 팔꿈치관절이 같이 움직이는 동작이다
 * (밀리터리 프레스, 덤벨 숄더 프레스). 부위 이름만으로는 작은 근육처럼 보이지만
 * 회복에 걸리는 시간은 다관절 쪽이다.
 *
 * 반대로 사이드 레터럴 레이즈[어깨·견갑]는 팔꿈치가 고정이라 단관절로 남는다.
 */
export function isCompound(bodyParts: readonly string[]): boolean {
  if (bodyParts.some((p) => LARGE_MUSCLE_PARTS.includes(p))) return true;
  const shoulder = bodyParts.includes('어깨');
  const elbow = bodyParts.includes('삼두') || bodyParts.includes('이두');
  return shoulder && elbow;
}

/* --------------------------- 걸리는 시간 --------------------------- */

/**
 * 한 번 반복하는 데 걸리는 대략의 시간(초).
 *
 * 파워는 뛰는 것 자체는 1초여도 다시 자세를 잡는 시간이 붙는다.
 * NSCA는 뎁스 점프의 반복 사이에 5~10초를 두라고 한다.
 */
export function secondsPerRep(category: string, intensityLevel: number, prehab = false): number {
  if (category === '파워') return 6;
  /*
   * 보강은 천천히 조절하는 것이 내용이다.
   *
   * 고관절 외회전 한 번, 몬스터 워크 한 걸음을 3초에 끝내는 사람은 없다.
   * 밴드에 맞서 버티며 가는 것이 이 운동의 전부인데, 빠르게 세면 그 시간이
   * 통째로 빠진다 — 한 세션에 보강이 네댓 개씩 들어가던 이유다.
   */
  if (prehab) return 5;
  if (intensityLevel >= 4) return 4; // 무거운 것은 천천히
  return 3;
}

/** 세트·휴식이 비어 있을 때 쓸 값 */
export const FALLBACK_REST_SECONDS = 60;

/**
 * 한 세트에 걸리는 시간(초) = 실제 수행 + 세트 사이 휴식.
 *
 * 이 단위로 잡아두면 "3세트 짜줬는데 2세트만 했다"를 그대로 계산할 수 있다.
 * 계획이 아니라 실제로 한 만큼이 부하가 되어야 한다.
 */
export function secondsPerSet(
  ex: { category: string; intensity: string; movementPattern?: string | null } & Partial<Prescription>
): number | null {
  const level = intensityLevel(ex.intensity);
  const work =
    ex.holdSeconds ??
    (ex.reps != null ? ex.reps * secondsPerRep(ex.category, level, isPrehab(ex)) : null);
  if (work == null) return null;
  return (ex.perSide ? work * 2 : work) + (ex.restSeconds ?? FALLBACK_REST_SECONDS);
}

/**
 * 이 운동을 지정한 세트만큼 했을 때 걸리는 시간(분).
 *
 * 마지막 세트 뒤의 휴식은 다음 운동으로 넘어가는 시간이라 빼지 않고 그대로 둔다.
 * 세트 수를 안 주면 운동에 적힌 기본 세트로 센다.
 */
export function minutesForSets(
  ex: { category: string; intensity: string } & Partial<Prescription>,
  sets?: number
): number | null {
  const perSet = secondsPerSet(ex);
  const count = sets ?? ex.sets ?? null;
  if (perSet == null || count == null || count <= 0) return null;
  return (count * perSet) / 60;
}

/**
 * "3세트 × 10회 (좌우 각각) · 휴식 45초" 처럼 한 줄로 만든다.
 * 세트나 횟수가 비어 있으면 null 을 준다.
 */
export function formatPrescription(
  p: Partial<Prescription> & { category?: string }
): string | null {
  if (p.sets == null) return null;
  /*
   * 유산소는 '버티기'가 아니라 그냥 시간이다. 한 번에 이어서 하므로 1세트면
   * 세트도 적지 않는다 — '1세트 × 10분 버티기'가 아니라 '10분'.
   */
  if (p.category === '유산소' && p.holdSeconds != null) {
    const time = formatSeconds(p.holdSeconds);
    return p.sets > 1 ? `${p.sets}세트 × ${time}` : time;
  }
  const amount =
    p.holdSeconds != null
      ? `${formatSeconds(p.holdSeconds)} 버티기`
      : p.reps != null
        ? `${p.reps}회`
        : null;
  if (amount == null) return null;

  const side = p.perSide ? ' (좌우 각각)' : '';
  const rest =
    p.restSeconds != null ? ` · 세트 사이 ${formatSeconds(p.restSeconds)} 휴식` : '';
  return `${p.sets}세트 × ${amount}${side}${rest}`;
}

/* --------------------------------- 메카닉 -------------------------------- */

/**
 * 드릴이 투구의 어느 요소를 키우는지 — 투구가 흘러가는 차례대로(2026-10-04 사용자분이 정함).
 *
 * 예전 값은 스로잉 · 상체 · 하체 · 전신 넷이었는데, 메디신볼 드릴은 거의 다 '전신'이라 거르면 다 나왔다.
 * 선수가 "앞다리가 무너져요"처럼 고치고 싶은 것으로 찾게 투구 동작의 구간으로 나눈다. 드릴의 focusPoints 는
 * 앞에서부터 훈련 목적의 우선순위이며 관련 목적을 모두 선택할 수 있다 — 요소별 목록에서 주 요소인 드릴이 먼저 나온다. 나중에 영상분석에서 찾은
 * 문제와 드릴을 이어 주는 고리도 이것이다.
 */
export const FOCUS_POINTS = [
  '드리프트',
  '드롭',
  '상하체 분리',
  '브레이크',
  '몸통 회전',
  '스로잉',
] as const;

const FOCUS_POINT_LABELS: Partial<Record<(typeof FOCUS_POINTS)[number], string>> = {
  '상하체 분리': '세퍼레이션',
  '몸통 회전': '로테이션',
  브레이크: '블록',
  스로잉: '탑 포지션',
};

/** 화면에 쓰는 이름. 저장·추천·필터 값은 FOCUS_POINTS를 사용한다. */
export function focusPointLabel(point: string): string {
  return Object.prototype.hasOwnProperty.call(FOCUS_POINT_LABELS, point)
    ? FOCUS_POINT_LABELS[point as keyof typeof FOCUS_POINT_LABELS] ?? point
    : point;
}

/** 요소마다 한 줄 — 관리자 등록 화면 · 거르기에서 무엇을 뜻하는지 보인다 */
export const FOCUS_POINT_DESC: Record<(typeof FOCUS_POINTS)[number], string> = {
  드리프트: '다리를 들고 홈 쪽으로 나가는 힘을 만든다',
  드롭: '엉덩이를 접어 뒷다리에 힘을 싣는다',
  '상하체 분리': '골반이 먼저 돌고 상체는 늦게 따라온다',
  브레이크: '앞다리가 딛고 버텨 몸을 멈춘다',
  '몸통 회전': '멈춘 힘을 몸통이 돌려 팔로 넘긴다',
  스로잉: '앞발이 닿을 때 팔이 다 올라와 있게 한다',
};

/**
 * 화면에 보이는 요소 이름 — 저장 열쇠는 FOCUS_POINTS 그대로다(드릴 focusPoints · 메카닉 진행 기록이 이 글자로 묶여 있다).
 * 2026-12-05 김민: 스로잉 판정은 앞발이 닿을 때 팔 자세라 화면에서는 '탑 포지션'.
 */
const FOCUS_LABEL: Partial<Record<(typeof FOCUS_POINTS)[number], string>> = { 스로잉: '탑 포지션' };
export function focusLabel(name: string): string {
  return FOCUS_LABEL[name as (typeof FOCUS_POINTS)[number]] ?? name;
}

/**
 * 드릴의 단계 — 쉬운 것부터(2026-10-04). 메카닉 프로그램이 이 차례로 올라간다.
 * 제목의 P1~P5(참고 영상 채널 Paradigm Pitching 의 이름)는 동작 구간이라 난이도가 아니다 — P5 밴드 TKE 는 쉽고
 * P3 뎁스 드롭 힌지 스로우는 어렵다.
 */
export const DRILL_STAGES = [
  { name: '기초', desc: '제자리에서 한 구간만, 맨몸 · 밴드 · 짚고 하기' },
  { name: '연결', desc: '두 구간을 이어서, 또는 한 번 움직였다가 던지기' },
  { name: '통합', desc: '앞으로 나가는 힘을 받아 전체 동작으로 던지기' },
] as const;

export const DRILL_STAGE_NAMES = DRILL_STAGES.map((s) => s.name);

export const DRILL_EQUIPMENT = [
  '맨몸',
  '막대',
  '바이퍼',
  '야구공',
  /* 예전 이름 '웨이티드볼' — 트레이닝 장비와 같은 공이라 2026-10-04 이름을 맞췄다(쓰던 드릴은 없었다) */
  '플라이오볼',
  '메디신볼',
  '밴드',
  /*
   * 물이 든 도구.
   *
   * 짐볼로 등록돼 있었는데 둘은 다른 물건이다. 짐볼은 공기가 든 큰 공이고,
   * 이쪽은 물이 출렁여 무게 중심이 계속 움직인다 — 그 흔들림을 버티는 것이
   * 이 드릴의 내용이라, 짐볼로 대신할 수가 없다.
   */
  '워터백',
  '워터볼',
] as const;

/* ---------------------------------- 공통 ---------------------------------- */

/** 장비 저장값은 유지하고 화면 이름만 구분한다(EX-STEPBOX01). */
export function equipmentDisplayName(name: string): string { return equipmentName(name); }

export const INTENSITY_NAMES: readonly string[] = INTENSITY_LEVELS.map((l) => l.name);
export const DIFFICULTY_NAMES: readonly string[] = DIFFICULTY_LEVELS.map((l) => l.name);

/**
 * 여러 개 고르는 항목을 정리한다.
 * 목록에 없는 값은 버리고, 중복은 없애고, 정해진 순서대로 되돌린다.
 */
export function pickMany(
  values: (string | null)[],
  allowed: readonly string[]
): string[] {
  const chosen = new Set(values.filter((v): v is string => typeof v === 'string'));
  return allowed.filter((option) => chosen.has(option));
}

/** 하나만 고르는 항목. 목록에 없으면 null. */
export function pickOne(
  value: string | null,
  allowed: readonly string[]
): string | null {
  return value && allowed.includes(value) ? value : null;
}

/* ------------------------------ 실제로 한 만큼 ------------------------------ */

/**
 * 사람이 하루에 할 수 있는 범위.
 *
 * 잘못 눌러 999세트가 저장되는 것을 막는 자리다. 서버(app/actions/exercise-log.ts)와
 * 화면(트레이닝 목록)이 같은 값을 봐야 한다 — 화면이 더 큰 값을 받아주면,
 * 서버가 그것을 '안 적음'으로 버리는데 화면에는 친 숫자가 그대로 남는다.
 * 실제로 250회를 치면 화면엔 250이 남고 DB에는 아무것도 안 들어갔다.
 */
export const AMOUNT_LIMITS = {
  sets: 30,
  reps: 200,
  /*
   * 30분. 버티기는 길어야 몇 분이지만, 유산소(자전거·걷기)가 같은 칸에 시간을
   * 적는다 — 회복날 유산소는 10~15분이다.
   */
  holdSeconds: 1800,
  /** 사람이 드는 무게의 위쪽 끝. 세계기록도 여기 안에 들어온다. */
  weightKg: 500,
} as const;

/**
 * 무게를 올리고 내리는 단위(kg).
 *
 * 원판은 한 쌍이 2.5kg 씩 늘어나고, 덤벨도 대개 2.5kg 간격이다. 1kg 씩
 * 움직이게 하면 실제로 쓸 수 없는 숫자를 만들게 된다.
 */
export const WEIGHT_STEP = 2.5;

/**
 * 저장할 무게로 다듬는다 — kg, 소수 둘째 자리까지.
 *
 * 예전에는 0.5kg 자리로 맞췄다(원판이 2.5kg 간격이라). 그런데 무게를 lb 로도
 * 적을 수 있게 되면서(lib/units.ts) 135lb(61.235kg)가 61kg 으로 저장됐고,
 * 다시 lb 로 보여주면 134.5lb 가 됐다 — 적은 적 없는 숫자다. 둘째 자리까지
 * 두면 lb 로 적은 값(소수 한 자리까지)이 되돌렸을 때 그대로 나온다.
 *
 * 화면(세트를 남길 때)과 서버(받아서 저장할 때)가 같은 함수를 쓴다. 한쪽만
 * 거칠게 다듬으면 그쪽이 이긴다.
 */
export function storedKg(kg: number): number {
  return Number(kg.toFixed(2));
}

/** 실제로 한 만큼. 안 적은 칸은 null 이다. */
export type DoneAmount = {
  setsDone: number | null;
  repsDone: number | null;
  holdSecondsDone: number | null;
  weightKg: number | null;
};

/**
 * 실제로 한 만큼을 사람 말로. 아무것도 안 적었으면 null.
 *
 * '3세트 × 10회 · 20kg' 처럼 만든다. 수량과 무게를 다른 기호로 나누는 이유는,
 * 무게가 곱해지는 값이 아니라서다 — 3세트 × 10회 × 20kg 은 읽는 순간
 * 600 이라는 없는 숫자를 떠올리게 한다.
 *
 * 기록 화면과 트레이닝 화면이 같은 것을 보여줘야 해서 여기 둔다. 양쪽에
 * 따로 두면 한쪽만 고치고 다른 쪽을 잊는다.
 *
 * 무게는 고른 단위(kg·lb)로 적는다. 단위는 브라우저에만 있어서 화면 쪽이
 * 넘겨준다(components/use-units.ts). 안 넘기면 kg 이다.
 */
export function formatAmount(a: DoneAmount, unit: WeightUnit = 'kg'): string | null {
  const parts: string[] = [];
  if (a.setsDone != null) parts.push(`${a.setsDone}세트`);
  if (a.repsDone != null) parts.push(`${a.repsDone}회`);
  /* '600초'가 아니라 '10분' — 유산소가 같은 칸을 쓴다 */
  if (a.holdSecondsDone != null) parts.push(formatSeconds(a.holdSecondsDone));
  const amount = parts.join(' × ');
  const weight = formatWeight(a.weightKg, unit);
  if (!amount && !weight) return null;
  return [amount, weight].filter(Boolean).join(' · ');
}

/* ------------------------------- 운동별 메모 ------------------------------- */

/**
 * 운동별 메모에 담을 수 있는 글자 수.
 *
 * 운동 화면에서 운동 이름 바로 아래에 늘 펼쳐 두는 글이라 짧아야 한다 —
 * "그립 한 칸 넓게, 벤치 등받이 3칸" 이면 충분하다. 길어지면 정작 봐야 할
 * 세트 기록이 아래로 밀린다. 그날의 긴 소감은 운동을 마칠 때 남기는
 * 느낀점(1000자)이 받는다.
 *
 * 화면(입력칸)과 서버(저장할 때)가 같은 값을 본다.
 */
export const EXERCISE_NOTE_MAX = 300;

/**
 * 저장할 메모로 다듬는다. 남는 글이 없으면 빈 문자열 — 서버는 그때 메모를 지운다.
 *
 * - 줄바꿈을 \n 하나로 맞춘다. \r\n 으로 보내는 기기가 있다.
 * - 빈 줄은 한 줄까지만 남긴다. 화면에서 큰 구멍이 된다.
 * - 앞뒤 공백을 걷는다. 폰 자판은 끝에 줄바꿈이 잘 붙는다.
 * - EXERCISE_NOTE_MAX 에서 자른다. 화면이 이미 막지만 요청은 고쳐 보낼 수
 *   있다. 글자 단위로 자른다 — 이모지를 반으로 가르지 않게.
 */
export function cleanExerciseNote(value: unknown): string {
  if (typeof value !== 'string') return '';
  const text = value
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return Array.from(text).slice(0, EXERCISE_NOTE_MAX).join('').trim();
}
