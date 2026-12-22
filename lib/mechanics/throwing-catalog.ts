/**
 * 목적별 스로잉 프로그램 일곱 — 투구 탭 '스로잉 프로그램' 줄(2026-12-22, GPT 04 검토 범위). 서버(lib/mechanics/throwing.ts ·
 * app/actions/mechanics.ts)와 앱(native/src/app/training-mechanics/programs.tsx)이 함께 읽는 고정 목록.
 *
 * R2(THROWING-CATALOG-R2): 시작 · 세션 시작 · 완료 기록 · 지난 기록이 생겼다. 상태는 MechanicsProgram.progress.throwing(lib/mechanics/throwing.ts).
 * 원문 표 · 문장 · 그림은 옮기지 않고 흐름만 싱커 말로 짧게 정리했다. 원문 저자 · 단체와 싱커는 관계가 없다(화면에 밝힌다).
 *
 * 넣지 않은 것: 의료 · 재활 계획, 유료 · 가입해야 보이는 자료, 확인 못 한 자료, 일정이 없는 일반 안내 글.
 * 투구 수 · 공 무게 · 거리 같은 정확한 양은 적지 않는다(원문과 코치 판단). 나이별 기간은 원문의 예시 범위일 뿐 개인 권장이 아니다.
 *
 * 실행 칸(R2):
 *   mode     starter 지난 등판일 기준 5 · 6 · 7일 순환(칸 하나 = 하루) · phases 단계 차례(끝냈다고 직접 정해야 다음) ·
 *            daily 그날 상황 하나를 골라 하루 한 번 · single 세션 한 번(마치면 끝)
 *   load     arm 팔을 쓰는 칸 · none 경기 자체 · 회복 · 휴식(통증 · 등판 날에도 기록만 남길 수 있다 — 투구를 처방하지 않는다)
 *   gate     adult 만 18세 이상(프로필 생년월일로 확인) · minAge 알면 그 나이 이상 · confirm 시작 때 직접 확인할 것
 *   weeks    원문 주 구간(있을 때만) · expectedWeeks 원문 예시 기간(예상 날짜 범위에만 쓴다)
 *   restBetween  팔을 쓰는 세션을 이틀 연달아 기록하지 않는다(원문: 사이에 회복일 · 9~12세 연속 투구 피하기)
 *
 * 순수 자료(가져오는 것 없음) — scripts/throwing-programs-selftest.mts 가 그대로 불러 검사한다.
 */

export type ThrowingSource = {
  /** 화면에 보이는 이름 */
  label: string;
  /** https 주소만 — 앱 밖 브라우저로 연다 */
  url: string;
  /** 확인한 판 · 쪽(있으면) */
  edition?: string;
};

export type ThrowingLoad = 'arm' | 'none';
export type ThrowingMode = 'starter' | 'phases' | 'daily' | 'single';
export type ThrowingConfirm = 'coach' | 'equipment';

/** 일정 한 칸 — when 은 '1~4주' · '등판 다음 날' 같은 상대 시점. 날짜는 lib/mechanics/throwing.ts 가 시작일로 셈한다 */
export type ThrowingStep = {
  key: string;
  when: string;
  title: string;
  body: string;
  load: ThrowingLoad;
  /** 원문의 주 구간(처음 주 · 끝 주) — 있을 때만 예상 날짜를 보인다 */
  weeks?: readonly [number, number];
};

/** 상세 화면에서 고르는 갈래(나이대 · 선발 간격) — 같은 프로그램을 카드 여러 장으로 나누지 않는다 */
export type ThrowingVariant = {
  key: string;
  label: string;
  length: string;
  steps?: readonly ThrowingStep[];
  /** 나이대(만 나이, 처음 · 끝) — 프로필 나이를 알면 맞아야 시작한다 */
  ages?: readonly [number, number];
  expectedWeeks?: readonly [number, number];
  restBetween?: true;
};

export type ThrowingGate = { adult?: true; minAge?: number; confirm: readonly ThrowingConfirm[] };

export const THROWING_CATEGORIES = {
  preseason: '시즌 준비',
  development: '구속·가중구',
  inSeason: '시즌 중 관리',
  command: '제구 훈련',
} as const;

export type ThrowingProgram = {
  id: string;
  category: keyof typeof THROWING_CATEGORIES;
  mode: ThrowingMode;
  gate: ThrowingGate;
  expectedWeeks?: readonly [number, number];
  restBetween?: true;
  name: string;
  /** 카드 한 줄 */
  line: string;
  /** 원문 단체(카드 · 상세 머리) */
  org: string;
  length: string;
  audience: string;
  goal: string;
  equipment: readonly string[];
  /** 시작 전 확인 · 멈출 때 */
  readiness: readonly string[];
  /** 투구 부담에 대한 말(양을 정하지 않는다는 것) */
  load: string;
  variantLabel?: string;
  variants?: readonly ThrowingVariant[];
  /** 갈래가 없거나 갈래가 steps 를 안 가질 때 쓰는 일정 */
  steps: readonly ThrowingStep[];
  sources: readonly ThrowingSource[];
};

/** 모든 상세에 붙는 말 */
export const THROWING_COMMON = {
  painStop: '던질 때나 다음 날 통증 · 저림 · 부기가 있으면 멈추고 의료진과 상의합니다.',
  notice: '싱커가 원문 흐름을 정리했습니다.\n원문 저자·단체의 공식 싱커 프로그램이 아닙니다.',
  record: '직접 누른 시작과 완료만 기록합니다.\n투구 수는 투구 기록에 따로 남깁니다.',
} as const;

/** 시작 때 직접 확인하는 것(gate.confirm) */
export const THROWING_CONFIRM_TEXT: Record<ThrowingConfirm, string> = {
  coach: '코치가 함께 진행합니다.',
  equipment: '필요한 장비를 준비했습니다.',
};

const TREAD_PDF = 'https://treadathletics.com/wp-content/uploads/2021/05/A-4-Week-Intro-to-Weighted-Ball-Training.pdf';

/**
 * 선발 순환 — 칸 하나가 하루다(차례 i 가 지난 등판 뒤 i+1 일째, 마지막 칸이 다음 등판일). lib/mechanics/throwing.ts 가 이 차례로 날짜를 셈한다.
 * 회복 · 다음 등판은 load 'none' — 등판 날 · 통증 날에도 기록만 남긴다.
 */
const STARTER_STEPS = (days: 5 | 6 | 7): ThrowingStep[] => {
  const recover: ThrowingStep = {
    key: 'recover',
    when: '등판 다음 날',
    title: '회복',
    body: days === 7 ? '공을 던지지 않고 회복에 집중합니다.' : '회복을 우선하고 캐치볼은 몸 상태가 괜찮을 때만 가볍게 합니다.',
    load: 'none',
  };
  const catchDay: ThrowingStep = {
    key: 'catch',
    when: '등판 후 2일째',
    title: '캐치볼',
    body: '몸 상태를 봐서 편하게 던질 수 있는 범위에서 거리를 늘립니다.',
    load: 'arm',
  };
  const light = (n: number): ThrowingStep => ({
    key: `light-${n}`,
    when: `등판 후 ${n}일째`,
    title: '가벼운 캐치볼',
    body: '짧은 거리에서 가볍게 던집니다.',
    load: 'arm',
  });
  const bullpen = (n: number): ThrowingStep => ({
    key: `bullpen-${n}`,
    when: `등판 후 ${n}일째`,
    title: '제구 불펜',
    body: '코스와 구종 확인에 집중합니다.',
    load: 'arm',
  });
  const ready = (n: number): ThrowingStep => ({
    key: `ready-${n}`,
    when: `등판 후 ${n}일째`,
    title: '등판 전 점검',
    body: '캐치볼을 하고, 필요하면 코치와 낮은 강도로 평지 투구를 합니다.',
    load: 'arm',
  });
  const start: ThrowingStep = { key: 'start', when: '다음 등판일', title: '다음 등판', body: '팀의 경기 전 몸풀기 순서를 따릅니다.', load: 'none' };
  if (days === 5) return [recover, catchDay, bullpen(3), light(4), start];
  if (days === 6) return [recover, catchDay, bullpen(3), light(4), ready(5), start];
  return [recover, catchDay, light(3), bullpen(4), light(5), ready(6), start];
};

const YOUTH_STEPS: readonly ThrowingStep[] = [
  { key: 'catch', when: '처음', title: '캐치볼', body: '짧은 캐치볼부터 시작해 편안하게 던질 수 있는 범위에서 조금씩 늘립니다.', load: 'arm' },
  { key: 'flat', when: '중간', title: '평지 투구', body: '캐치볼로 몸을 푼 뒤 평지에서 투구 동작으로 던집니다.', load: 'arm' },
  { key: 'mound', when: '마지막', title: '마운드 투구', body: '평지 투구에 익숙해지면 마운드에서 적은 수로 시작합니다.', load: 'arm' },
];

const YOUTH_OLDER_STEPS: readonly ThrowingStep[] = [
  ...YOUTH_STEPS.slice(0, 2),
  { key: 'rest', when: '중간 휴식', title: '투구 휴식', body: '마운드 투구 전에 며칠간 공을 던지지 않고 쉽니다.', load: 'none' },
  YOUTH_STEPS[2],
];

export const THROWING_PROGRAMS: readonly ThrowingProgram[] = [
  {
    id: 'youth-preseason',
    category: 'preseason',
    mode: 'phases',
    gate: { confirm: [] },
    name: '유소년 시즌 전 투구',
    line: '캐치볼 → 평지 → 마운드 순서로 시즌 준비',
    org: 'Pitch Smart (MLB · USA Baseball)',
    length: '나이에 따라 3~8주',
    audience: '건강한 9~18세 투수. 보호자·코치와 함께 진행.',
    goal: '캐치볼부터 마운드 투구까지 단계별로 시즌을 준비합니다.',
    equipment: ['야구공', '글러브', '함께 던질 사람', '마운드(마지막 단계)'],
    readiness: [
      '나이별 기간은 Pitch Smart에서 제시한 예시입니다.',
      '투구 수와 휴식일은 Pitch Smart 나이별 지침을 확인합니다.\n다른 팀에서 던진 양도 함께 살핍니다.',
      '9~12세는 연속으로 던지는 날을 피합니다.',
    ],
    load: '거리와 횟수는 몸 상태에 맞춰 코치와 정합니다.',
    variantLabel: '나이',
    variants: [
      { key: '9-10', label: '9~10세', length: '3~4주', ages: [9, 10], expectedWeeks: [3, 4], restBetween: true },
      { key: '11-12', label: '11~12세', length: '3~4주', ages: [11, 12], expectedWeeks: [3, 4], restBetween: true },
      { key: '13-14', label: '13~14세', length: '4~6주', ages: [13, 14], expectedWeeks: [4, 6] },
      { key: '15-18', label: '15~18세', length: '6~8주', steps: YOUTH_OLDER_STEPS, ages: [15, 18], expectedWeeks: [6, 8] },
    ],
    steps: YOUTH_STEPS,
    sources: [
      {
        label: 'Pitch Smart 시즌 전 스로잉 프로그램 개요',
        url: 'https://content.mlb.com/documents/5/6/2/299930562/Pitch_Smart_Preseason_Throwing_Program_Overview_so54umw4.pdf',
        edition: 'PDF',
      },
    ],
  },
  {
    id: 'offseason-velocity',
    category: 'development',
    mode: 'phases',
    gate: { adult: true, confirm: ['coach', 'equipment'] },
    expectedWeeks: [16, 16],
    restBetween: true,
    name: '비시즌 구속 훈련',
    line: '적응 → 구속 → 시합 준비, 16주 흐름',
    org: 'Driveline Baseball',
    length: '16주',
    audience: '투구 기반이 있고 신체 발달이 충분한 투수. 코치 감독이 필요합니다.',
    goal: '비시즌 구속 훈련에서 경기 투구로 이어 갑니다.',
    equipment: ['야구공', 'PlyoCare 볼(무게가 다른 공)', '밴드', '벽 · 그물 과녁', '구속 측정기(있으면)'],
    readiness: [
      '고강도 투구 횟수·공 무게·거리는 원문을 확인하고 코치와 정합니다.',
      '정기적으로 던질 수 있는 상태인지 먼저 확인합니다.',
    ],
    load: '구속 훈련 사이에는 회복일과 가벼운 주를 둡니다.',
    steps: [
      { key: 'adapt', when: '1~4주', title: '적응', body: '가벼운 강도의 가중구 드릴, 밴드, 캐치볼로 투구에 적응합니다.', load: 'arm', weeks: [1, 4] },
      { key: 'velo', when: '5~10주', title: '구속', body: '고강도 투구를 단계적으로 늘립니다.\n10주 차는 부담을 낮춥니다.', load: 'arm', weeks: [5, 10] },
      { key: 'game-prep', when: '11~14주', title: '시합 준비', body: '마운드 투구와 제구 비중을 늘립니다.', load: 'arm', weeks: [11, 14] },
      { key: 'role', when: '15~16주', title: '선발 · 불펜 맞춤', body: '선발과 불펜으로 나눠 시즌 루틴을 연습합니다.', load: 'arm', weeks: [15, 16] },
    ],
    sources: [
      {
        label: 'Driveline 16주 시즌 중 · 비시즌 스로잉 프로그램',
        url: 'https://drivelinebaseball.com/pages/free-programs-16-week-in-season-off-season-throwing-program',
        edition: '배포 안내 · 확인한 판 36쪽',
      },
    ],
  },
  {
    id: 'weighted-ball-intro',
    category: 'development',
    mode: 'phases',
    gate: { adult: true, confirm: ['coach', 'equipment'] },
    expectedWeeks: [4, 4],
    restBetween: true,
    name: '가중구 입문',
    line: '낮은 강도의 가중구 드릴부터 시작하는 4주',
    org: 'Tread Athletics',
    length: '4주',
    audience: '꾸준히 던져 온 성인 투수. 코치 감독이 필요합니다.',
    goal: '가중구 드릴에 몸을 적응시킵니다.',
    equipment: ['무게가 다른 공(Plyo 볼)', '야구공', '던질 공간(벽 · 그물)'],
    readiness: [
      '후반 단계의 평지 투구와 고강도 훈련은 코치와 정한 날에만 진행합니다.',
      '공 무게와 횟수는 원문을 확인하고 코치와 정합니다.',
    ],
    load: '가중구를 던지는 날 사이에 회복일을 둡니다.',
    steps: [
      { key: 'intro', when: '1주', title: '가벼운 가중구 드릴', body: '낮은 강도로 드릴을 익히고 가볍게 캐치볼을 합니다.', load: 'arm', weeks: [1, 1] },
      { key: 'drill-long', when: '2~3주', title: '드릴 · 롱토스', body: '드릴과 롱토스를 이어 가며 사이에 회복일을 둡니다.', load: 'arm', weeks: [2, 3] },
      {
        key: 'flat',
        when: '4주',
        weeks: [4, 4],
        title: '평지 투구 일부',
        body: '준비 상태를 확인한 뒤 코치와 정한 날에 평지 투구와 고강도 투구를 더합니다.',
        load: 'arm',
      },
    ],
    sources: [{ label: 'Tread 4주 가중구 입문 (PDF)', url: `${TREAD_PDF}#page=69`, edition: '69쪽' }],
  },
  {
    id: 'in-season-starter',
    category: 'inSeason',
    mode: 'starter',
    gate: { confirm: [] },
    name: '선발 등판 사이 루틴',
    line: '지난 등판부터 다음 등판까지 날마다 할 일',
    org: 'Tread Athletics · Grady’s Pitching School',
    length: '등판 간격(5~7일)',
    audience: '정해진 간격으로 선발 등판하는 투수.',
    goal: '회복과 제구 연습을 다음 등판에 맞춰 배치합니다.',
    equipment: ['야구공', '함께 던질 사람', '불펜 마운드'],
    readiness: ['팀 일정과 코치 지시를 우선합니다.', '지난 등판의 투구량과 회복 상태를 코치와 확인합니다.'],
    load: '불펜에서는 제구에 집중합니다.\n투구 수는 팀 계획을 따릅니다.',
    variantLabel: '등판 간격',
    variants: [
      { key: '5', label: '5일', length: '5일', steps: STARTER_STEPS(5) },
      { key: '6', label: '6일', length: '6일', steps: STARTER_STEPS(6) },
      { key: '7', label: '7일', length: '7일', steps: STARTER_STEPS(7) },
    ],
    steps: STARTER_STEPS(5),
    sources: [
      { label: 'Tread 시즌 중 선발 흐름 (PDF)', url: `${TREAD_PDF}#page=70`, edition: '70쪽' },
      { label: 'Grady’s Pitching School 시즌 중 훈련', url: 'https://www.gradyspitchingschool.com/in-season-training-program' },
    ],
  },
  {
    id: 'in-season-reliever',
    category: 'inSeason',
    mode: 'daily',
    gate: { confirm: [] },
    name: '불펜 투수 당일 루틴',
    line: '등판 전망에 맞춰 고르는 당일 루틴',
    org: 'Tread Athletics · Driveline Baseball',
    length: '날마다',
    audience: '등판일이 정해지지 않은 불펜 투수.',
    goal: '등판 준비와 회복을 그날 상황에 맞춥니다.',
    equipment: ['야구공', '함께 던질 사람', '불펜 마운드'],
    readiness: ['팀 일정과 코치 지시를 우선합니다.', '전날 던진 양과 팔 상태를 확인합니다.'],
    load: '오늘과 다음 날의 등판 가능성에 맞춰 코치와 정합니다.',
    steps: [
      { key: 'game', when: '등판 예정', title: '몸풀기 준비', body: '평소 몸풀기 순서대로 캐치볼을 하고 등판을 준비합니다.', load: 'none' },
      { key: 'available', when: '등판 가능', title: '가벼운 준비', body: '가볍게 캐치볼을 하고 호출에 대비합니다.', load: 'arm' },
      { key: 'recover', when: '어제 던짐', title: '회복', body: '회복을 우선합니다.\n필요하면 가볍게 캐치볼을 합니다.', load: 'none' },
      { key: 'tomorrow', when: '내일 등판 유력', title: '컨디션 유지', body: '다음 날 등판을 고려해 가볍게 캐치볼을 합니다.', load: 'arm' },
      { key: 'command', when: '전후 등판 없음', title: '제구 점검', body: '회복 상태를 보고 코치와 짧게 제구를 점검할 수 있습니다.', load: 'arm' },
    ],
    sources: [
      { label: 'Tread 시즌 중 불펜 흐름 (PDF)', url: `${TREAD_PDF}#page=70`, edition: '70쪽' },
      {
        label: 'Driveline 선발과 불펜 훈련 차이',
        url: 'https://drivelinebaseball.com/blogs/blog/pitching-programming-starters-vs-relievers',
      },
    ],
  },
  {
    id: 'count-command-bullpen',
    category: 'command',
    mode: 'single',
    gate: { confirm: [] },
    name: '카운트별 제구 불펜',
    line: '초구 · 투 스트라이크 상황을 정해 던지는 불펜 한 번',
    org: '싱커 구성 · Pitching Coach U 참고',
    length: '불펜 한 번',
    audience: '실전 제구를 연습하려는 투수.',
    goal: '카운트와 타자에 맞춰 구종과 코스를 선택합니다.',
    equipment: ['야구공', '과녁 또는 받아 줄 사람', '마운드(선택)'],
    readiness: ['평소 불펜처럼 충분히 몸을 풉니다.', '투구 수는 평소 불펜 범위에서 정합니다.'],
    load: '평소 불펜을 대신하는 연습입니다.',
    steps: [
      { key: 'setup', when: '준비', title: '타자 정하기', body: '좌타·우타 상황을 정하고 과녁을 잡습니다.', load: 'arm' },
      { key: 'first', when: '초구', title: '초구 던지기', body: '구종과 코스를 정해 던진 뒤 결과를 적습니다.', load: 'arm' },
      { key: 'two-strike', when: '투 스트라이크', title: '결정구', body: '타자를 잡을 구종과 코스를 정해 던집니다.', load: 'arm' },
      { key: 'review', when: '끝', title: '돌아보기', body: '노린 곳과 공이 간 위치를 비교해 다음 불펜 목표를 정합니다.', load: 'arm' },
    ],
    sources: [{ label: 'Pitching Coach U 제구 기록 도구 소개', url: 'https://www.pitchingcoachu.com/resources/bullpen-scripts' }],
  },
  {
    id: 'first-outing-ramp',
    category: 'preseason',
    mode: 'phases',
    gate: { minAge: 15, confirm: [] },
    name: '시즌 첫 등판 준비',
    line: '첫 경기 날짜에 맞춘 실전 투구 준비',
    org: 'PBSCCS · 워싱턴주립대 투수 매뉴얼',
    length: '휴식 기간과 첫 경기 일정에 따라 조정',
    audience: '계획한 휴식을 마친 건강한 투수. 15세 이상 사례.',
    goal: '첫 등판 날까지 캐치볼, 불펜, 타자 상대 투구를 준비합니다.',
    equipment: ['야구공', '함께 던질 사람', '마운드 · 타자(뒤 단계)'],
    readiness: ['마지막으로 던진 시점과 첫 경기 일정을 보고 기간을 정합니다.', '부상 후 투구 복귀는 의료진 계획을 따릅니다.'],
    load: '투구량은 단계마다 코치와 정합니다.',
    steps: [
      { key: 'catch-flat', when: '처음', title: '캐치볼 · 평지', body: '캐치볼로 다시 시작해 평지 투구로 이어 갑니다.', load: 'arm' },
      { key: 'bullpen', when: '중간', title: '불펜', body: '마운드에서 짧은 불펜으로 경기 동작을 익힙니다.', load: 'arm' },
      { key: 'live', when: '첫 등판 전', title: '실전 타자', body: '타자를 세우고 던지며 실전 감각을 확인합니다.', load: 'arm' },
      { key: 'first-start', when: '기준 날', title: '첫 등판', body: '첫 경기 날짜를 먼저 정하고 그에 맞춰 준비 단계를 배치합니다.', load: 'none' },
    ],
    sources: [
      {
        label: 'PBSCCS 연중 스로잉 프로그램 관리',
        url: 'https://pbsccs.org/how-to-manage-a-year-around-throwing-pitching-program-for-amateur-athletes/',
      },
      {
        label: '워싱턴주립대 투수 매뉴얼 (PDF)',
        url: 'https://cdn2.sportngin.com/attachments/document/802c-3330691/Pitching_Manual_-_Final.pdf#page=127',
        edition: '127쪽',
      },
    ],
  },
];

export const THROWING_PROGRAM_GROUPS = Object.entries(THROWING_CATEGORIES).map(([id, label]) => ({
  id,
  label,
  programs: THROWING_PROGRAMS.filter((p) => p.category === id),
}));

/** 주소의 id 를 믿지 않는다 — 목록에 있는 것만, 없으면 null(전체 보기로) */
export function throwingProgram(id: unknown): ThrowingProgram | null {
  return typeof id === 'string' ? (THROWING_PROGRAMS.find((p) => p.id === id) ?? null) : null;
}

/** 상세에서 보일 갈래 — 모르는 key 면 첫 갈래(보기 전용. 시작 · 기록은 stepsOf 로 정확한 갈래만) */
export function throwingVariant(p: ThrowingProgram, key: string | null): ThrowingVariant | null {
  if (!p.variants?.length) return null;
  return p.variants.find((v) => v.key === key) ?? p.variants[0];
}

/** 정확한 갈래 하나 — 갈래가 있는 프로그램인데 모르거나 비었으면 null(첫 갈래로 넘기지 않는다) */
export function exactVariant(p: ThrowingProgram, key: string | null | undefined): ThrowingVariant | null {
  return p.variants?.find((v) => v.key === key) ?? null;
}

/** 실행할 칸 — 갈래가 있는 프로그램은 고른 갈래가 있어야 한다(없으면 빈 목록) */
export function stepsOf(p: ThrowingProgram, variant: string | null | undefined): readonly ThrowingStep[] {
  if (!p.variants?.length) return p.steps;
  const v = exactVariant(p, variant);
  return v ? (v.steps ?? p.steps) : [];
}

export const THROWING_PATH = '/training-mechanics/programs';
export const throwingHref = (id?: string) => (id ? `${THROWING_PATH}?id=${encodeURIComponent(id)}` : THROWING_PATH);
