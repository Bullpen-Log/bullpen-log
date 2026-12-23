/**
 * 투구 레슨의 고민 표(PITCH-FOUR-02-R1 4절) — 고민마다 안정된 번호 · 집중할 동작 하나 · 이유 한 줄 · 검수한 드릴 후보(차례대로).
 *
 * - 글(text)은 기존 고민표(elements.ts MECHANICS_SYMPTOMS)와 글자까지 같다. 번호(id)는 화면 · 대화 · 시험이 함께 쓰니 바꾸지 않는다.
 * - 동작은 하나로 — '투구판에서 펄쩍 뛰어나가요'는 교정 목록에서는 드리프트, 고민표에서는 드롭이 먼저라 들어온 길에 따라 답이 달랐다. 고민표
 *   (드롭 — 뒷무릎을 일찍 펴며 밀어 몸이 위로 솟는 문제, 리포트의 drop.float)로 맞춘다.
 * - 드릴 후보는 승인된 처방표(prescriptions.ts FAULT_DRILLS, 2026-12-22 선별)에서 같은 문제의 것을 가져오고, 그 고민의 훈련 목적
 *   (drill-selector-data goals)이 1 · 2순위인 드릴을 더했다. 앞이 먼저다. 실제로 고르는 규칙(공개 · 재생 · 장비 · 공간 · 수준 · 안전 · 중복)은
 *   lesson-match.ts 하나 — 직접 고르기와 대화가 같은 함수를 쓴다.
 * - 자가 점검용 안내다. 3D 리포트의 판정 · 처방 · 프로그램 진도를 바꾸지 않는다.
 * 순수 파일(화면 · 서버 · 시험이 같이 쓴다).
 */

/** 드릴 번호(MechanicsGuide id) — 이름은 읽기용, 셈은 번호로만. 이름이 분류 표와 같은지는 scripts/pitch-lesson-selftest.mts 가 본다 */
const D = {
  '8자 리듬 로커': 'f3bac9d9-7c0a-4fec-8849-686a12bcfe1b',
  '라소 드릴': '3e951a99-8257-43cf-bfef-d3bcaf7221f8',
  '로커 스로우': 'a758460c-ba47-4891-9125-6058a58577e0',
  '무릎 꿇고 짧은 팔 스로우': 'e37e2dd4-416f-4f81-bb34-4f61fe5c3fa6',
  '스트레치 스로우 (작은 공)': '50ca932a-93cb-407a-bf94-49a0c8d00cfe',
  '스트레치 스로우 (큰 공)': '60f5eaa8-7c17-4a57-89ef-1887f1c6681f',
  '스플릿 스탠스 스로우 (작은 공)': 'e611b6aa-ed27-4604-a996-47b40c52b24a',
  '스플릿 스탠스 스로우 (큰 공)': '05c7ab7b-59f5-4fb5-9b78-7b7d72946587',
  '스플릿 스탠스 슬램 (큰 공)': '24650c35-468c-4151-b68c-9579458b5452',
  '앞다리 찹 스로우 (큰 공)': '8ec0f1b3-dd87-48f0-8a8a-442208243b5f',
  '피벗 픽오프': 'ee8c11a8-3600-49d0-b183-9d78bf2a58ef',
  '호버 드릴': '12b48a71-9297-4f7b-8f6d-c6c2afb3f98d',
  '훅엠 드릴': '6eaa7985-9438-4931-bf96-67431faa5e9c',
  '힌지 홉 스로우 (작은 메디신볼)': 'e0ad14f2-4545-4d17-9c44-6211951aced9',
  'Hip rotation + turn': '77737210-282f-5d00-b1e8-aeaa9d57deb7',
  'Hip-Shoulder Separation V2 (Stop & go)': 'ca0e843a-be21-59bd-92a5-01690f2c2d14',
  'Rotational Step Backs': '30cbb5e3-b068-4518-8b4a-9f9f965e68dc',
  '글러브손 밴드 앞발 블로킹': '226f718a-a0e0-462c-ba5f-2a999a7fa045',
  '기쿠치 드릴': '9f402f8a-972d-4fc9-844f-4505e5e85ddd',
  '다르빗슈 드릴': '5a6fbe5b-f00d-43e8-99e2-ff0b8aab50c9',
  '뎁스 드롭 힌지 스로우': 'b930a979-8476-498a-8637-f2549d4717dc',
  '드롭 스텝 스로우': '041083fe-82e6-47b3-865e-fe48d8dc64a6',
  '레그 리프트 드리프트': 'e3b9cb28-87c7-4ab1-a00c-41a6b23c4fca',
  '레그 리프트 드리프트 → 힌지': '22160a0e-cf2e-4a3e-b6ea-e4b23e997678',
  '레그 리프트 드리프트 → 힌지 + 반대회전 → 내회전': '58320c75-b59b-449a-a4d5-3b699f0300b4',
  '레터럴 힌지 바운드 + 정지': '9a3a9beb-a841-4343-b8bd-1ef59f79ee1d',
  '롤인 스로우': '658495ed-3a25-488a-aee5-2d5196fb5383',
  '막대 스플릿 스탠스 분리 회전': '6d466ef3-e4c6-4004-aace-842079e6de43',
  '몸통 밴드 앞발 블로킹 섀도피칭': '32b69bb3-f226-4cfc-ba55-0d8bfb5e2fb1',
  '밴드 저항 레터럴 푸시 투 베이스': 'a6827145-44c3-4e39-88c2-93bc4a834709',
  '스위치 풋 드롭 힌지 스로우': '2ad4ef83-9b0e-42bd-be4e-c85f595500f4',
  '스텝백 스로우 드릴': '54acde57-f93a-4012-a632-46221b7f23b8',
  '스플릿 스탠스 스로우': '017e18f4-158d-49e6-bba2-2421d858dda7',
  '워킹 와인드업': '209c141a-82ca-43f2-b7de-dbbae1392568',
  '재니터 스로우': '01547d00-0baf-41ad-b4eb-d4d59b8da117',
  '지지 홀드 TKE': 'd7c63f0b-ece8-4762-aed9-a6b989e9bae1',
  '턴 앤 번 스로우': '484da199-53ed-4d4a-958a-880e177b9abb',
  '핸드홀드 고관절 내회전': '48f8ce53-0dde-49b5-bfed-f5430dc3714d',
  '회전 무릎 슬램': '96b2bcd4-9307-4330-b915-7d2defa9ef27',
  '힙 스위블': '8efbb10e-b587-43ad-80df-e9ef58c113da',
} as const;
/** 이름 → 번호(시험이 분류 표와 견준다) */
export const LESSON_DRILL_NAMES: Readonly<Record<string, string>> = D;
const ids = (...names: (keyof typeof D)[]): readonly string[] => names.map((n) => D[n]);

export type LessonElementKey = 'drift' | 'drop' | 'separation' | 'brake' | 'rotation' | 'throwing';
export type LessonIssueId =
  | 'opens-early'
  | 'stuck-at-leg-lift'
  | 'front-knee-bends'
  | 'arm-late'
  | 'jumps-off-rubber'
  | 'throws-with-arm'
  | 'bends-at-waist'
  | 'pushes-ball'
  | 'effort-not-speed'
  | 'velocity-stuck';

export type LessonIssue = {
  id: LessonIssueId;
  /** 기존 고민표의 글 그대로 */
  text: string;
  /** 집중할 동작(elements.ts key) */
  element: LessonElementKey;
  /** 무엇을 확인하는 드릴인가 — 한 줄 */
  reason: string;
  /** 첫 화면에 바로 보이는 다섯 */
  common: boolean;
  /** 검수한 후보 — 앞이 먼저 */
  drills: readonly string[];
};

export const LESSON_ISSUES: readonly LessonIssue[] = [
  {
    id: 'opens-early',
    text: '몸이 일찍 열려요',
    element: 'separation',
    reason: '골반과 가슴이 열리는 순서를 확인해요.',
    common: true,
    drills: ids(
      '힙 스위블',
      '스플릿 스탠스 스로우',
      '막대 스플릿 스탠스 분리 회전',
      '스플릿 스탠스 스로우 (작은 공)',
      '스플릿 스탠스 스로우 (큰 공)',
      '롤인 스로우',
      '로커 스로우',
      '레그 리프트 드리프트 → 힌지 + 반대회전 → 내회전',
      'Rotational Step Backs',
      'Hip-Shoulder Separation V2 (Stop & go)'
    ),
  },
  {
    id: 'stuck-at-leg-lift',
    text: '다리를 들고 멈칫해요',
    element: 'drift',
    reason: '다리를 드는 동안 몸이 앞으로 나가는지 확인해요.',
    common: true,
    drills: ids('레그 리프트 드리프트', '레그 리프트 드리프트 → 힌지', '밴드 저항 레터럴 푸시 투 베이스', '스위치 풋 드롭 힌지 스로우', '워킹 와인드업', '드롭 스텝 스로우'),
  },
  {
    id: 'front-knee-bends',
    text: '앞무릎이 계속 굽어요',
    element: 'brake',
    reason: '앞발이 닿은 뒤 앞다리가 버티는지 확인해요.',
    common: true,
    drills: ids('지지 홀드 TKE', '글러브손 밴드 앞발 블로킹', '레터럴 힌지 바운드 + 정지', '몸통 밴드 앞발 블로킹 섀도피칭', '턴 앤 번 스로우', 'Hip-Shoulder Separation V2 (Stop & go)'),
  },
  {
    id: 'arm-late',
    text: '팔이 늦게 따라와요',
    element: 'throwing',
    reason: '앞발이 닿을 때 팔이 올라와 있는지 확인해요.',
    common: true,
    drills: ids('라소 드릴', '8자 리듬 로커', '호버 드릴', '피벗 픽오프', '무릎 꿇고 짧은 팔 스로우'),
  },
  {
    id: 'jumps-off-rubber',
    text: '투구판에서 펄쩍 뛰어나가요',
    element: 'drop',
    reason: '골반을 닫은 채 낮게 나가는지 확인해요.',
    common: true,
    drills: ids('레그 리프트 드리프트 → 힌지', '스위치 풋 드롭 힌지 스로우', '훅엠 드릴', '회전 무릎 슬램', '다르빗슈 드릴', '기쿠치 드릴'),
  },
  {
    id: 'throws-with-arm',
    text: '팔로만 던진다는 말을 들어요',
    element: 'drift',
    reason: '하체가 먼저 나가고 팔이 따라오는지 확인해요.',
    common: false,
    drills: ids('레그 리프트 드리프트', '롤인 스로우', '스텝백 스로우 드릴', '스트레치 스로우 (작은 공)', '스트레치 스로우 (큰 공)', '밴드 저항 레터럴 푸시 투 베이스', '워킹 와인드업'),
  },
  {
    id: 'bends-at-waist',
    text: '허리를 꺾어 공을 놓아요',
    element: 'rotation',
    reason: '허리를 꺾지 않고 몸통이 도는지 확인해요.',
    common: false,
    drills: ids('회전 무릎 슬램', '피벗 픽오프', '앞다리 찹 스로우 (큰 공)', 'Hip rotation + turn', '스플릿 스탠스 슬램 (큰 공)', '힌지 홉 스로우 (작은 메디신볼)', '턴 앤 번 스로우'),
  },
  {
    id: 'pushes-ball',
    text: '공을 밀어 던져요',
    element: 'throwing',
    reason: '팔꿈치가 어깨선 앞으로 먼저 나오는지 확인해요.',
    common: false,
    drills: ids('무릎 꿇고 짧은 팔 스로우', '피벗 픽오프', '8자 리듬 로커', '라소 드릴', '호버 드릴'),
  },
  {
    id: 'effort-not-speed',
    text: '세게 던져도 구속이 그대로예요',
    element: 'throwing',
    reason: '팔이 올라온 다음 몸통이 도는지 확인해요.',
    common: false,
    drills: ids('라소 드릴', '스플릿 스탠스 스로우', '8자 리듬 로커', '호버 드릴', '무릎 꿇고 짧은 팔 스로우'),
  },
  {
    id: 'velocity-stuck',
    text: '구속이 늘지 않아요',
    element: 'drift',
    reason: '앞으로 나간 몸을 앞다리가 세우는지 확인해요.',
    common: false,
    drills: ids('레그 리프트 드리프트', '레터럴 힌지 바운드 + 정지', '워킹 와인드업', '턴 앤 번 스로우', '밴드 저항 레터럴 푸시 투 베이스', '스텝백 스로우 드릴'),
  },
];

/** 동작별 — 그 동작의 승인된 처방 드릴을 쉬운 단계부터 */
export const LESSON_ELEMENT_DRILLS: Readonly<Record<LessonElementKey, readonly string[]>> = {
  drift: ids('레그 리프트 드리프트', '밴드 저항 레터럴 푸시 투 베이스', '워킹 와인드업', '레그 리프트 드리프트 → 힌지', '스위치 풋 드롭 힌지 스로우', '드롭 스텝 스로우'),
  drop: ids('레그 리프트 드리프트 → 힌지', '스위치 풋 드롭 힌지 스로우', '훅엠 드릴', '회전 무릎 슬램', '다르빗슈 드릴', '기쿠치 드릴', '뎁스 드롭 힌지 스로우'),
  separation: ids('힙 스위블', '스플릿 스탠스 스로우', '막대 스플릿 스탠스 분리 회전', '롤인 스로우', '로커 스로우', '레그 리프트 드리프트 → 힌지 + 반대회전 → 내회전', 'Rotational Step Backs'),
  brake: ids('지지 홀드 TKE', '글러브손 밴드 앞발 블로킹', '레터럴 힌지 바운드 + 정지', '핸드홀드 고관절 내회전', '몸통 밴드 앞발 블로킹 섀도피칭', '재니터 스로우', '턴 앤 번 스로우', 'Hip-Shoulder Separation V2 (Stop & go)'),
  rotation: ids('회전 무릎 슬램', '피벗 픽오프', '앞다리 찹 스로우 (큰 공)', 'Hip rotation + turn', '스플릿 스탠스 슬램 (큰 공)', '힌지 홉 스로우 (작은 메디신볼)', '턴 앤 번 스로우', '드롭 스텝 스로우'),
  throwing: ids('라소 드릴', '무릎 꿇고 짧은 팔 스로우', '8자 리듬 로커', '피벗 픽오프', '호버 드릴'),
};

const BY_ID = new Map<string, LessonIssue>(LESSON_ISSUES.map((x) => [x.id, x]));
export const lessonIssue = (id: string | null | undefined): LessonIssue | null => (id ? (BY_ID.get(id) ?? null) : null);
export const isLessonElement = (key: unknown): key is LessonElementKey => typeof key === 'string' && Object.hasOwn(LESSON_ELEMENT_DRILLS, key);
/** 그 동작의 고민들 — 동작별 화면에서 고민으로 이어 준다 */
export const issuesOfElement = (key: LessonElementKey): readonly LessonIssue[] => LESSON_ISSUES.filter((x) => x.element === key);
