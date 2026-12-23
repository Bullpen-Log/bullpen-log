/**
 * 비시즌 구속 훈련 하루의 순서(VELO-16W-01) — 일차 → 블록(준비 · 플라이오 준비 · 본훈련 · 마무리 · 경기 · 웨이트) → 동작 → 세트.
 * 순수 파일이다. 같은 입력이면 같은 id · 같은 순서(이어 하기 · 재시도가 이 id 로 자리를 찾는다).
 *
 * 근거: 원문 10쪽(투구 준비) · 11쪽(드릴) · 13쪽(요일별 강도 예시) · 14쪽(마무리) · 15~16쪽(날 종류) · 29~36쪽(웨이트),
 *       승인된 설계 '처방 입력 사양'. 수행 방법 글은 원문을 줄여 다시 쓴 싱커 요약이다(원문 문장 · 영상을 복사하지 않는다).
 *
 * 값의 출처(설계 '동작 카드') — 모든 값에 하나를 단다.
 *   source 원문 명시 · coach 코치 지정 · na 해당 없음 · unset 미확정(원문에 수가 없고 코치도 아직 정하지 않음)
 *   - 새 기본값을 만들지 않는다. 원문에 수가 없는 투구 수 · 공 · 거리 · 강도는 미확정으로 두고 실제 수행만 적는다.
 *   - 하이브리드 B 의 강도는 13쪽(70~80%)과 15쪽(60~70%)이 달라 자동으로 고르지 않는다 — 등록 때 코치가 고른 경우만 코치 지정.
 *   - 플라이오볼은 색만 쓴다(무게로 바꾸지 않는다). 가중 야구공(oz)과 다른 장비다.
 *   - 무투구 회복(N)은 던지는 동작(위로 던지기 포함)을 빼고, 완전 휴식(O)은 순서를 만들지 않는다.
 */
import {
  VELO_CODES,
  veloCalendarDay,
  type VeloCode,
  type VeloLoad,
  type VeloRole,
} from '@/lib/mechanics/throwing-calendar';
import {
  STRENGTH_CHECK,
  STRENGTH_LOCKED,
  parseStrengthAmount,
  strengthAmountText,
  strengthDayOn,
  strengthIntensityText,
  strengthRowsFor,
  type VeloStrengthPlan,
} from '@/lib/mechanics/velocity-strength';

export type VeloSource = 'source' | 'coach' | 'na' | 'unset';
export const VELO_SOURCE_LABEL: Readonly<Record<VeloSource, string>> = { source: '원문 명시', coach: '코치 지정', na: '해당 없음', unset: '미확정' };
export type VeloValue = { text: string; source: VeloSource };

export type VeloDrill = 'roll-in' | 'step-back' | 'drop-step' | 'janitor' | 'rocker';
export type VeloRollIn = 'green-blue' | 'blue-red';
export type VeloHybridB = '60-70' | '70-80';
export type VeloForm = 'short' | 'long';

const ALL4 = ['파랑', '빨강', '노랑', '회색'];
/** 개인 드릴 후보 다섯(원문 11쪽) — 이름은 영상대조.csv 의 원문 동작(영상 연결 열쇠) */
export const VELO_DRILLS: readonly { key: VeloDrill; label: string; original: string; how: string; colors: readonly (readonly string[])[] }[] = [
  {
    key: 'roll-in',
    label: '롤인',
    original: 'Roll-Ins',
    how: '목표를 보고 서서 공을 허리 높이에 둡니다. 던지는 쪽 다리로 걸어 나가며 엉덩이는 덜 돌리고, 앞발이 닿으면 글러브 팔을 접으며 버틴 앞다리를 축으로 던집니다.',
    colors: [
      ['녹색', '파랑'],
      ['파랑', '빨강'],
    ],
  },
  {
    key: 'step-back',
    label: '스텝백',
    original: 'Step Backs',
    how: '세트 자세에서 한 발 정도 뒤로 물러난 뒤 평소처럼 다리를 듭니다. 투수판에 머물지 말고 목표 쪽으로 움직이며 앞발이 닿을 때까지 상체를 늦게 엽니다.',
    colors: [['파랑', '빨강']],
  },
  {
    key: 'drop-step',
    label: '드롭 스텝',
    original: 'Drop Steps',
    how: '목표에 등을 보이고 마운드에서 시작합니다. 디딤발을 크게 뒤로 빼며 빠르게 내려가고 상체는 늦게 돌립니다.',
    colors: [ALL4],
  },
  {
    key: 'janitor',
    label: '재니터',
    original: 'Janitors',
    how: '투수판에 뒷발을 두고 등이 목표를 보게 엉덩이와 몸통을 모두 돌립니다. 무릎을 조금 굽히고 다리를 살짝만 든 뒤 하체가 먼저 돌고 상체는 늦게 따라오게 던집니다.',
    colors: [ALL4],
  },
  {
    key: 'rocker',
    label: '로커',
    original: 'Rockers',
    how: '원문 11쪽 목록의 드릴입니다. 원문에 수행 설명이 없어 코치가 확인한 시범대로 진행합니다.',
    colors: [['파랑', '빨강']],
  },
];
export const isVeloDrill = (x: unknown): x is VeloDrill => VELO_DRILLS.some((d) => d.key === x);
export const veloDrill = (k: VeloDrill) => VELO_DRILLS.find((d) => d.key === k)!;

export type VeloBlockKey = 'prep' | 'plyoPrep' | 'main' | 'game' | 'cooldown' | 'strength';
export const VELO_BLOCK_TITLE: Readonly<Record<VeloBlockKey, string>> = {
  prep: '투구 준비',
  plyoPrep: '플라이오 준비',
  main: '본훈련',
  game: '경기',
  cooldown: '마무리',
  strength: '웨이트 · 스프린트',
};

/** 세트 하나에서 적을 수 있는 칸 */
export type VeloInput = 'reps' | 'feet' | 'yards' | 'seconds' | 'effort' | 'speed' | 'note';

export type VeloSetPlan = {
  /** 동작 안에서 유일 */
  key: string;
  label: string;
  /** 플라이오 색 · 가중구 무게(원문 그대로) */
  ball: string | null;
  target: VeloValue;
  /**
   * 웨이트 묶음(A1 · A2)처럼 한 칸에 두 운동이 번갈아 들어갈 때 이 세트의 운동 — 시범 열쇠 · 입력 칸 · 세트 뒤 휴식 · 잠금이
   * 운동마다 다르다. 없으면 동작(item)의 값을 쓴다. 휴식은 좌우를 모두 마친 세트 뒤에만 둔다.
   */
  media?: string | null;
  inputs?: VeloInput[];
  restSec?: number | null;
  locked?: string | null;
};
/** 이 세트에서 적을 칸 · 휴식 · 시범(세트 값이 없으면 동작 값) */
export const setInputs = (item: VeloItemPlan, set: VeloSetPlan) => set.inputs ?? item.inputs;
export const setRest = (item: VeloItemPlan, set: VeloSetPlan) => (set.restSec !== undefined ? set.restSec : item.restSec);
export const setMedia = (item: VeloItemPlan, set: VeloSetPlan) => (set.media !== undefined ? set.media : item.media);

export type VeloItemPlan = {
  /** 하루 안에서 유일 · 같은 코드면 늘 같은 id */
  id: string;
  block: VeloBlockKey;
  label: string;
  original: string | null;
  /** 검수 영상 목록의 열쇠(lib/mechanics/velocity-media.ts) — 시범이 필요 없는 현장 과제는 null */
  media: string | null;
  how: string;
  /** 공을 던진다 — 접는 날 · 연속 투구 보류 때 막는다 */
  throwing: boolean;
  /** 실제 횟수가 그날 투구 수에 들어간다(플라이오볼 · 야구공 · 가중구 투구) */
  counts: boolean;
  sets: VeloSetPlan[];
  /** 처방 값(출처 표시) */
  values: { label: string; value: VeloValue }[];
  inputs: VeloInput[];
  /** 세트 뒤 휴식 타이머(초) — 원문에 없으면 null */
  restSec: number | null;
  /** 시작 전에 코치가 정한 내용을 적어야 하는 칸(까닭) */
  needsCoach: string | null;
  /** 진행할 수 없는 칸(원문 단위 확인 전) */
  locked: string | null;
  caution: string | null;
  pages: string;
  equipment: string[];
};

export type VeloBlockPlan = { key: VeloBlockKey; title: string; items: VeloItemPlan[] };

export type VeloDayPlan = {
  n: number;
  date: string;
  week: number;
  weekday: number;
  weekdayLabel: string;
  code: VeloCode;
  title: string;
  load: VeloLoad;
  /** 일정표 쪽 */
  page: number;
  sequence: string;
  record: string;
  pages: string;
  blocks: VeloBlockPlan[];
  equipment: string[];
  /** 이날의 웨이트(등록한 경우) */
  strength: { week: number; day: number } | null;
  /** 왼손 투수 안내 */
  handNote: string | null;
};

export type VeloPlanInput = {
  role: VeloRole;
  startOn: string;
  drills: readonly [VeloDrill, VeloDrill];
  rollIn: VeloRollIn | null;
  hybridB: VeloHybridB | null;
  strength: VeloStrengthPlan | null;
  hand: 'R' | 'L' | null;
};

/* ------------------------------- 값 ------------------------------- */

const src = (text: string): VeloValue => ({ text, source: 'source' });
const unset = (text = '원문에 수가 없습니다'): VeloValue => ({ text, source: 'unset' });
const na = (text = '해당 없음'): VeloValue => ({ text, source: 'na' });
const coach = (text: string): VeloValue => ({ text, source: 'coach' });
const one = (label: string, target: VeloValue, ball: string | null = null): VeloSetPlan[] => [{ key: 's1', label, ball, target }];

type ItemSeed = Omit<VeloItemPlan, 'needsCoach' | 'locked' | 'caution' | 'restSec' | 'original' | 'equipment'> &
  Partial<Pick<VeloItemPlan, 'needsCoach' | 'locked' | 'caution' | 'restSec' | 'original' | 'equipment'>>;
const item = (s: ItemSeed): VeloItemPlan => ({
  needsCoach: null,
  locked: null,
  caution: null,
  restSec: null,
  original: null,
  equipment: [],
  ...s,
});

/* ------------------------------- 준비 · 마무리 (10 · 14쪽) ------------------------------- */

/**
 * 원문 10 · 14쪽은 동작 이름과 횟수만 적는다. 아래 한 줄은 이름이 뜻하는 움직임만 적은 싱커 요약이고, 밴드 고정 위치 · 팔 높이처럼
 * 원문에 없는 세부는 정하지 않는다(코치가 확인한 시범대로 — CHECK).
 */
const CHECK = '고정 위치와 팔 높이는 원문에 없어 코치가 확인한 시범대로 합니다.';
const BANDS: readonly { id: string; label: string; original: string; cue: string }[] = [
  { id: 'band-forward', label: '밴드 앞 플라이', original: 'Forward Fly', cue: '양팔을 옆으로 편 채 앞쪽으로 모읍니다.' },
  { id: 'band-reverse', label: '밴드 리버스 플라이', original: 'Reverse Fly', cue: '양팔을 앞으로 편 채 옆쪽으로 벌립니다.' },
  { id: 'band-ir', label: '밴드 내회전', original: 'Internal Rotation', cue: '팔꿈치를 고정한 채 아래팔을 몸 안쪽으로 돌립니다.' },
  { id: 'band-er', label: '밴드 외회전', original: 'External Rotation', cue: '팔꿈치를 고정한 채 아래팔을 몸 바깥쪽으로 돌립니다.' },
  { id: 'band-curl', label: '밴드 이두 컬', original: 'Bicep Curls', cue: '팔꿈치를 고정한 채 밴드를 당기며 팔꿈치를 굽힙니다.' },
  { id: 'band-ext', label: '밴드 삼두 신전', original: 'Tricep Extensions', cue: '팔꿈치를 고정한 채 밴드를 밀며 팔꿈치를 폅니다.' },
];
const WRISTS: readonly { id: string; label: string; original: string; cue: string }[] = [
  { id: 'wrist-pronation', label: '손목 중량 프로네이션 스윙', original: 'Pronation Swings', cue: '팔을 흔들며 아래팔을 안쪽(엄지가 아래로)으로 돌리는 동작입니다.' },
  { id: 'wrist-pickoff', label: '손목 중량 피벗 픽오프', original: 'Pivot Pickoffs', cue: '피벗 픽오프 자세에서 공 없이 팔 동작만 합니다.' },
  { id: 'wrist-pick', label: '손목 중량 피벗 픽', original: 'Pivot Picks', cue: '피벗 픽 자세에서 공 없이 팔 동작만 합니다. 원문은 픽오프와 따로 적습니다.' },
  { id: 'wrist-cuban', label: '손목 중량 쿠반 프레스', original: 'Cuban Press', cue: '팔꿈치를 어깨 높이로 든 채 아래팔을 위로 세운 뒤 머리 위로 밉니다.' },
];
const BAND_EQ = '튜빙 밴드';
const WRIST_EQ = '손목 중량';
const START_LESS = '처음에는 10회보다 적게 해도 됩니다(원문 10쪽).';

function prepItems(): VeloItemPlan[] {
  return [
    ...BANDS.map((b) =>
      item({
        id: `prep.${b.id}`,
        block: 'prep',
        label: b.label,
        original: b.original,
        media: b.label,
        how: `${b.cue} ${CHECK} ${START_LESS}`,
        throwing: false,
        counts: false,
        sets: one('10회', src('10회')),
        values: [{ label: '횟수', value: src('각 10회') }],
        inputs: ['reps'],
        pages: '10',
        equipment: [BAND_EQ],
      })
    ),
    ...WRISTS.map((w) =>
      item({
        id: `prep.${w.id}`,
        block: 'prep',
        label: w.label,
        original: w.original,
        media: w.label,
        how: `손목 중량을 차고 합니다. ${w.cue} 공은 던지지 않습니다. 세부 자세는 원문에 없어 코치가 확인한 시범대로 합니다. ${START_LESS}`,
        throwing: false,
        counts: false,
        sets: one('10회', src('10회')),
        values: [
          { label: '횟수', value: src('각 10회') },
          { label: '무게', value: unset('원문에 무게가 없습니다') },
        ],
        inputs: ['reps'],
        pages: '10',
        equipment: [WRIST_EQ],
      })
    ),
  ];
}

function cooldownItems(withToss: boolean): VeloItemPlan[] {
  return [
    ...BANDS.map((b) =>
      item({
        id: `cool.${b.id}`,
        block: 'cooldown',
        label: b.label,
        original: b.original,
        media: b.label,
        how: `투구 뒤 회복 동작입니다. ${b.cue} ${CHECK}`,
        throwing: false,
        counts: false,
        sets: one('1세트 · 10회', src('10회')),
        values: [{ label: '세트 × 횟수', value: src('1세트 × 10회') }],
        inputs: ['reps'],
        pages: '14',
        equipment: [BAND_EQ],
      })
    ),
    ...(withToss
      ? [
          item({
            id: 'cool.upward-toss',
            block: 'cooldown',
            label: '위로 던지기',
            original: 'Upward Tosses',
            media: '위로 던지기',
            how: '무거운 공을 위로 던지는 회복 동작입니다. 무투구 회복일에는 하지 않습니다.',
            throwing: true,
            counts: false,
            sets: [
              { key: 's1', label: '1세트 · 15회', ball: null, target: src('15회') },
              { key: 's2', label: '2세트 · 15회', ball: null, target: src('15회') },
            ],
            values: [
              { label: '세트 × 횟수', value: src('2세트 × 15회') },
              { label: '공', value: src('2kg(검정) 또는 1kg(녹색)') },
            ],
            inputs: ['reps'],
            pages: '14',
            equipment: ['위로 던지기 공 1kg 또는 2kg'],
          }),
        ]
      : []),
    item({
      id: 'cool.pull-apart',
      block: 'cooldown',
      label: '밴드 풀 어파트',
      original: 'Band Pullaparts',
      media: '밴드 풀 어파트',
      how: '양손으로 밴드를 잡고 수평으로 벌립니다.',
      throwing: false,
      counts: false,
      sets: [
        { key: 's1', label: '1세트 · 15회', ball: null, target: src('15회') },
        { key: 's2', label: '2세트 · 15회', ball: null, target: src('15회') },
      ],
      values: [{ label: '세트 × 횟수', value: src('2세트 × 15회') }],
      inputs: ['reps'],
      pages: '14',
      equipment: [BAND_EQ],
    }),
  ];
}

/* ------------------------------- 투구 동작 ------------------------------- */

const PLYO_LIGHT = ['분홍', '녹색'];
const colorSets = (colors: readonly string[], target: VeloValue): VeloSetPlan[] =>
  colors.map((c, i) => ({ key: `c${i + 1}`, label: `${c} 공`, ball: c, target }));
const plyoEq = (colors: readonly string[]) => `플라이오볼(${colors.join(' · ')})`;

function effortOf(code: VeloCode, hybridB: VeloHybridB | null): VeloValue {
  if (code === 'R' || code === 'T') return src('체감 50~60%(원문 13쪽 예시)');
  if (code === 'A') return src('체감 80~90%(원문 15쪽 예시)');
  if (code === 'B' || code === 'C') {
    if (hybridB === '60-70') return coach('체감 60~70%(15쪽 · 코치 선택)');
    if (hybridB === '70-80') return coach('체감 70~80%(13쪽 · 코치 선택)');
    return unset('13쪽 70~80%와 15쪽 60~70%가 달라 코치가 정합니다');
  }
  return unset();
}

function reverseAndPivot(code: VeloCode, hybridB: VeloHybridB | null): VeloItemPlan[] {
  const effort = effortOf(code, hybridB);
  const values = [
    { label: '공', value: src('분홍 · 녹색 플라이오볼') },
    { label: '횟수', value: unset() },
    { label: '강도', value: effort },
  ];
  return [
    item({
      id: 'main.reverse',
      block: 'main',
      label: '리버스 스로우',
      original: 'Reverse Throws',
      media: '리버스 스로우',
      how: '던지는 쪽 무릎을 대고 상체를 세운 채 앞으로 체중을 실으며, 어깨와 팔꿈치를 자연스러운 팔 각도로 뒤로 보내며 던집니다. 플라이오 순서의 첫 동작입니다.',
      throwing: true,
      counts: true,
      sets: colorSets(PLYO_LIGHT, unset('실제 횟수를 적습니다')),
      values,
      inputs: ['reps', 'effort'],
      pages: '11–12, 15',
      equipment: [plyoEq(PLYO_LIGHT)],
    }),
    item({
      id: 'main.pivot',
      block: 'main',
      label: '피벗 픽오프',
      original: 'Pivot Picks',
      media: '피벗 픽오프',
      how: '가슴을 목표 쪽으로 두고 던지는 쪽 발을 조금 앞에 둔 채 엇갈려 섭니다. 몸을 반대로 돌려 글러브 쪽이 목표를 보게 한 뒤 던집니다.',
      throwing: true,
      counts: true,
      sets: colorSets(PLYO_LIGHT, unset('실제 횟수를 적습니다')),
      values,
      inputs: ['reps', 'effort'],
      pages: '11–12, 15',
      equipment: [plyoEq(PLYO_LIGHT)],
    }),
  ];
}

const WALKING = {
  label: '워킹 와인드업',
  original: 'Walking Windups',
  how: '목표를 보고 공을 든 채 한 발 내딛고, 투수판을 쓰듯 발을 돌린 뒤 다리를 들어 내딛으며 던집니다. 균형 지점에서 멈추지 않고 목표 쪽으로 힘을 이어 갑니다. 플라이오 순서의 마지막 동작입니다.',
};

/** 개인 드릴 ① ② · 워킹 와인드업 — 구속일(P)은 16쪽 색 순서와 색마다 2~3회, 하이브리드 날은 원문에 공 · 횟수가 없어 미확정 */
function drillItems(code: VeloCode, i: VeloPlanInput): VeloItemPlan[] {
  const velo = code === 'P';
  const perColor = src('색마다 2~3회(원문 16쪽 예시)');
  const hybridValues = (eff: VeloValue) => [
    { label: '공', value: unset('하이브리드 날의 공 색은 원문에 없습니다') },
    { label: '횟수', value: unset() },
    { label: '강도', value: eff },
  ];
  const veloEffort = src('천천히 강도를 올립니다 · 모든 공을 최대로 던지지 않습니다(원문 13쪽)');
  const effort = velo ? veloEffort : effortOf(code, i.hybridB);
  const drill = (slot: 1 | 2): VeloItemPlan => {
    const d = veloDrill(i.drills[slot - 1]);
    let colors: readonly string[] | null = null;
    let colorValue: VeloValue;
    if (d.key === 'roll-in') {
      colors = i.rollIn === 'green-blue' ? d.colors[0] : i.rollIn === 'blue-red' ? d.colors[1] : null;
      colorValue = colors ? coach(`${colors.join(' → ')}(코치 선택)`) : unset('녹색 → 파랑 또는 파랑 → 빨강 중 코치가 고릅니다');
    } else {
      colors = d.colors[0];
      colorValue = src(colors.join(' → '));
    }
    return item({
      id: `main.drill${slot}`,
      block: 'main',
      label: `개인 드릴 ${slot === 1 ? '①' : '②'} · ${d.label}`,
      original: d.original,
      media: d.label,
      how: d.how,
      throwing: true,
      counts: true,
      sets: velo
        ? colors
          ? colorSets(colors, perColor)
          : [{ key: 's1', label: '코치가 고른 색', ball: null, target: unset('색 순서를 코치가 고릅니다') }]
        : one('실제 수행', unset('실제 횟수를 적습니다')),
      values: velo
        ? [
            { label: '공 순서', value: colorValue },
            { label: '횟수', value: perColor },
            { label: '강도', value: veloEffort },
            { label: '진행', value: src('한 색을 모두 마친 뒤 다음 색으로 넘어갑니다') },
          ]
        : hybridValues(effort),
      inputs: velo ? ['reps', 'speed'] : ['reps', 'effort'],
      pages: velo ? '11–13, 16' : '11–12, 15',
      equipment: velo ? [plyoEq(colors ?? ['녹색', '파랑', '빨강'])] : ['플라이오볼'],
    });
  };
  const walking = item({
    id: 'main.walking',
    block: 'main',
    label: WALKING.label,
    original: WALKING.original,
    media: WALKING.label,
    how: WALKING.how,
    throwing: true,
    counts: true,
    sets: velo ? colorSets(ALL4, perColor) : one('실제 수행', unset('실제 횟수를 적습니다')),
    values: velo
      ? [
          { label: '공 순서', value: src(ALL4.join(' → ')) },
          { label: '횟수', value: perColor },
          { label: '강도', value: veloEffort },
          { label: '진행', value: src('한 색을 모두 마친 뒤 다음 색으로 넘어갑니다') },
        ]
      : hybridValues(effort),
    inputs: velo ? ['reps', 'speed'] : ['reps', 'effort'],
    pages: velo ? '11–13, 16' : '11–12, 15',
    equipment: velo ? [plyoEq(ALL4)] : ['플라이오볼'],
  });
  return [drill(1), drill(2), walking];
}

const LONG_TOSS: readonly { key: string; ball: string; reps: string; dist: string }[] = [
  { key: 'b11', ball: '11oz', reps: '5회', dist: '60~75ft' },
  { key: 'b9', ball: '9oz', reps: '5회', dist: '75~100ft' },
  { key: 'b7', ball: '7oz', reps: '5회', dist: '100~120ft' },
  { key: 'b5', ball: '5oz', reps: '개인 범위', dist: '개인 범위' },
];

function longTossItems(code: VeloCode, i: VeloPlanInput): VeloItemPlan[] {
  const effort = effortOf(code, i.hybridB);
  const ext = item({
    id: 'main.extension',
    block: 'main',
    label: '롱토스 · 거리 늘리기',
    original: 'Extension Throws',
    media: '롱토스 거리 늘리기',
    how: '파트너와 거리를 늘려 가며 높은 궤적으로 던집니다. 무거운 공부터 정해진 거리에서 던지고, 5oz 는 몸 상태에 맞는 거리까지 늘립니다. 끌어내리거나 머리 높이로 강하게 던지지 않습니다.',
    throwing: true,
    counts: true,
    sets: LONG_TOSS.map((b) => ({
      key: b.key,
      label: `${b.ball} · ${b.reps} · ${b.dist}`,
      ball: b.ball,
      target: b.key === 'b5' ? src('몸 상태에 맞게(원문 15쪽)') : src(`${b.reps} · ${b.dist}(원문 15쪽 예시)`),
    })),
    values: [
      { label: '공 · 횟수 · 거리', value: src('11oz 5회 60~75ft → 9oz 5회 75~100ft → 7oz 5회 100~120ft → 5oz 개인 범위') },
      { label: '강도', value: effort },
      { label: '거리 안내', value: src('거리는 경험과 몸 상태에 따라 달라집니다(원문 15쪽)') },
    ],
    inputs: ['reps', 'feet', 'effort'],
    pages: '15',
    equipment: ['가중 야구공 11 · 9 · 7oz', '야구공(5oz)', '캐치볼 파트너'],
  });
  const tail =
    code === 'A'
      ? item({
          id: 'main.compression',
          block: 'main',
          label: '돌아오며 강한 송구',
          original: 'Compression Throws',
          media: '롱토스 강한 복귀',
          how: '거리를 늘린 뒤 파트너 쪽으로 다가오며 약 90~120ft 에서 머리 높이로 낮고 강하게 던집니다. 달려 나오지 않고 몇 걸음만 셔플합니다.',
          throwing: true,
          counts: true,
          sets: one('5oz 강한 송구', src('8~12회 · 90~120ft(원문 15쪽 예시)'), '5oz'),
          values: [
            { label: '횟수 · 거리', value: src('8~12회 · 약 90~120ft') },
            { label: '강도', value: effort },
          ],
          inputs: ['reps', 'feet', 'effort'],
          pages: '15',
          equipment: ['야구공(5oz)', '캐치볼 파트너'],
        })
      : item({
          id: 'main.return',
          block: 'main',
          label: '가볍게 돌아오기',
          original: null,
          media: null,
          how: '롱토스 뒤 거리를 줄이며 가볍게 돌아옵니다. 강한 송구는 하지 않습니다.',
          throwing: true,
          counts: true,
          sets: one('가볍게 돌아오기', unset('실제 횟수를 적습니다'), '5oz'),
          values: [
            { label: '횟수', value: unset() },
            { label: '강한 송구', value: src('하지 않습니다(원문 15쪽)') },
          ],
          inputs: ['reps'],
          pages: '15',
          equipment: ['캐치볼 파트너'],
        });
  return [ext, tail];
}

function commandItem(): VeloItemPlan {
  return item({
    id: 'main.command',
    block: 'main',
    label: '마운드 제구',
    original: 'Mound Blend Command Focus',
    media: null,
    how: '롱토스 뒤 마운드에서 같은 강도로 던지며 제구에 집중합니다. 던지기 전 목표 위치를 정하고 실제 위치와 비교해 적습니다.',
    throwing: true,
    counts: true,
    sets: one('마운드 제구', src('10~15회 · 체감 60~70%(원문 16쪽 예시)')),
    values: [
      { label: '횟수', value: src('10~15회') },
      { label: '강도', value: src('체감 60~70%(원문 16쪽 예시)') },
    ],
    inputs: ['reps', 'note'],
    pages: '16',
    equipment: ['마운드', '야구공(5oz)', '포수'],
  });
}

function recoveryItems(code: VeloCode): VeloItemPlan[] {
  const out = [
    item({
      id: 'main.catch',
      block: 'main',
      label: '가벼운 캐치볼',
      original: 'Light Catch Play',
      media: null,
      how: '가볍게 캐치볼을 합니다. 거리를 늘리거나 강하게 돌아오는 송구는 하지 않습니다.',
      throwing: true,
      counts: true,
      sets: one('캐치볼', unset('실제 횟수를 적습니다'), '5oz'),
      values: [
        { label: '횟수 · 거리', value: unset() },
        { label: '강도', value: effortOf(code, null) },
      ],
      inputs: ['reps', 'effort'],
      pages: '15',
      equipment: ['야구공(5oz)', '캐치볼 파트너'],
    }),
  ];
  if (code === 'T')
    out.push(
      item({
        id: 'main.short-box',
        block: 'main',
        label: '짧은 거리 가벼운 불펜',
        original: 'Short Box Bullpen',
        media: '짧은 불펜',
        how: '캐치볼 뒤 짧은 거리에서 마운드 경사를 익히며 포수에게 가볍게 던집니다.',
        throwing: true,
        counts: true,
        sets: one('짧은 불펜', unset('실제 횟수를 적습니다'), '5oz'),
        values: [
          { label: '거리', value: src('약 45~50ft(원문 15쪽 예시)') },
          { label: '횟수', value: unset() },
          { label: '강도', value: src('가볍게') },
        ],
        inputs: ['reps', 'feet', 'note'],
        pages: '15',
        equipment: ['마운드', '포수'],
      })
    );
  return out;
}

function plyoPrepItem(): VeloItemPlan {
  return item({
    id: 'plyo.prep',
    block: 'plyoPrep',
    label: '플라이오 준비(코치 지정)',
    original: null,
    media: null,
    how: '코치가 지정한 플라이오볼 준비 투구입니다. 지정받은 드릴 · 공 색 · 횟수를 먼저 적고 실제 수행을 기록합니다.',
    throwing: true,
    counts: true,
    sets: one('준비 투구', coach('코치가 지정합니다')),
    values: [{ label: '드릴 · 공 · 횟수', value: coach('코치가 지정합니다') }],
    inputs: ['reps', 'note'],
    needsCoach: '코치가 지정한 준비 투구를 먼저 적습니다.',
    pages: '16',
    equipment: ['플라이오볼'],
  });
}

const WB_LONG = ['5oz', '6oz', '7oz', '5oz', '4oz', '3oz'];
const WB_SHORT = ['5oz', '6oz', '4oz'];
function weightedItems(form: VeloForm | null): VeloItemPlan[] {
  const config = item({
    id: 'main.wb-config',
    block: 'main',
    label: '가중 야구공 구성과 순서 확인',
    original: 'WB Mound Velo',
    media: null,
    how: '짧은 구성(5 · 6 · 4oz)과 전체 구성(5 → 6 → 7 → 5 → 4 → 3oz) 중 코치와 정한 구성을 고릅니다. 처음이면 짧은 구성으로 시작합니다(원문 16쪽).',
    throwing: false,
    counts: false,
    sets: one('구성 확인', form ? coach(form === 'long' ? '전체 구성' : '짧은 구성') : unset('구성을 고릅니다')),
    values: [
      { label: '전체 구성', value: src('5 → 6 → 7 → 5 → 4 → 3oz · 무게마다 3~4회') },
      { label: '짧은 구성', value: src('5 · 6 · 4oz') },
      { label: '짧은 구성의 순서 · 횟수', value: unset('확인한 뒤 입력합니다') },
    ],
    inputs: [],
    pages: '16',
    equipment: ['가중 야구공 3 · 4 · 6 · 7oz', '야구공(5oz)'],
  });
  const balls = form === 'long' ? WB_LONG : form === 'short' ? WB_SHORT : [];
  const target = form === 'long' ? src('3~4회(원문 16쪽 예시)') : unset('확인한 뒤 입력합니다');
  const mound = item({
    id: 'main.wb-mound',
    block: 'main',
    label: '마운드 가중구 투구',
    original: 'WB Mound Velo',
    media: '가중구 마운드 투구',
    how: '마운드에서 한 무게를 정한 횟수만큼 이어서 던진 뒤 다음 무게로 넘어갑니다. 공을 바꿀 때마다 실제 무게와 횟수를 확인합니다. 가운데 5oz 는 따로 된 구간입니다.',
    throwing: true,
    counts: true,
    sets: balls.map((b, idx) => ({ key: `w${idx + 1}`, label: `${idx + 1}구간 · ${b}`, ball: b, target })),
    values: [
      { label: '구성', value: form ? coach(form === 'long' ? '전체 구성' : '짧은 구성') : unset('구성을 먼저 고릅니다') },
      { label: '무게마다', value: target },
    ],
    inputs: ['reps', 'speed'],
    needsCoach: form ? null : '가중 야구공 구성을 먼저 고릅니다.',
    pages: '16',
    equipment: ['가중 야구공 3 · 4 · 6 · 7oz', '야구공(5oz)', '마운드'],
  });
  return [config, mound];
}

function moundVeloItem(): VeloItemPlan {
  return item({
    id: 'main.mound-velo',
    block: 'main',
    label: '일반구 마운드 투구',
    original: 'Mound Velo',
    media: '일반구 마운드 투구',
    how: '일반 야구공(5oz)으로 마운드에서 강하게 던집니다. 5개마다 1분 정도 쉽니다. 구속은 쟀을 때만 적습니다.',
    throwing: true,
    counts: true,
    sets: [1, 2, 3].map((k) => ({ key: `s${k}`, label: `${k}세트 · 5회`, ball: '5oz', target: src('5회(원문 16쪽 예시)') })),
    values: [
      { label: '세트 × 횟수', value: src('3세트 × 5회 · 10~15회 범위(원문 16쪽 예시)') },
      { label: '세트 사이 휴식', value: src('약 1분') },
    ],
    inputs: ['reps', 'speed'],
    restSec: 60,
    pages: '16',
    equipment: ['야구공(5oz)', '마운드', '포수'],
  });
}

const TASKS: Partial<Record<VeloCode, { label: string; how: string; needsCoach?: string; equipment: string[] }>> = {
  D: { label: '구종별 영상 · 측정값 확보', how: '지금 던지는 구종마다 영상과 측정값을 남겨 기준으로 삼습니다.', equipment: ['마운드', '포수', '촬영 · 측정 장비'] },
  U: {
    label: '구종 설계',
    how: '코치가 정한 세부 목표에 맞춰 그립과 동작을 바꿔 보며 구종을 설계합니다.',
    needsCoach: '원문 27쪽에 세부 단계가 없어 코치가 정한 목표를 먼저 적습니다.',
    equipment: ['마운드', '포수', '촬영 · 측정 장비'],
  },
  S: { label: '구종 형태 조정', how: '그립과 동작 단서를 바꾸며 구질을 비교합니다.', equipment: ['마운드', '포수', '촬영 · 측정 장비'] },
  E: { label: '구종 실전 적용', how: '의도한 구질과 코스를 함께 재현합니다. 목표 코스와 실제 코스를 적습니다.', equipment: ['마운드', '포수'] },
  L: { label: '실전 타자 상대', how: '실제 타자를 상대로 던집니다. 타석 · 투구 수 · 결과를 적습니다.', equipment: ['마운드', '포수', '타자'] },
  K: { label: '불펜 투구', how: '코치가 정한 불펜을 진행합니다. 구종별 투구 수와 강도를 적습니다.', needsCoach: '코치가 정한 불펜 내용을 먼저 적습니다.', equipment: ['마운드', '포수'] },
};

function taskItem(code: VeloCode): VeloItemPlan {
  const t = TASKS[code]!;
  return item({
    id: 'main.task',
    block: 'main',
    label: t.label,
    original: null,
    media: null,
    how: t.how,
    throwing: true,
    counts: true,
    sets: one('실제 수행', unset('실제 투구 수를 적습니다')),
    values: [
      { label: '기록', value: src(VELO_CODES[code].record) },
      { label: '투구 수 · 강도', value: coach('코치가 정합니다') },
    ],
    inputs: ['reps', 'note'],
    needsCoach: t.needsCoach ?? null,
    pages: VELO_CODES[code].pages,
    equipment: t.equipment,
  });
}

function gameItems(code: VeloCode): VeloItemPlan[] {
  const base = { block: 'game' as const, original: null, media: null, throwing: false, counts: false, pages: '28', values: [] as { label: string; value: VeloValue }[] };
  return [
    item({
      ...base,
      id: 'game.team',
      label: '팀 일정 및 준비 루틴 확인',
      how: '팀이 정한 경기 일정과 준비 루틴을 확인합니다. 이 화면에서 따로 던지는 순서를 더하지 않습니다.',
      sets: one('확인', na()),
      inputs: ['note'],
    }),
    item({
      ...base,
      id: 'game.after',
      label: '등판 후 상태 확인',
      how: '등판한 뒤 몸 상태를 적습니다. 통증이 있으면 기록을 멈추고 코치와 상의합니다.',
      sets: one('상태', na()),
      inputs: ['note'],
    }),
  ].map((x) => ({ ...x, label: code === 'G' ? x.label : x.label.replace('등판 후', '구원 등판 후') }));
}

function noThrowItems(): VeloItemPlan[] {
  const extra = (id: string, label: string, original: string) =>
    item({
      id,
      block: 'prep',
      label,
      original,
      media: label,
      how: '무투구 회복일의 준비 동작입니다(원문 15쪽). 원문에 분량이 없어 코치가 정한 만큼 진행합니다.',
      throwing: false,
      counts: false,
      sets: one('실제 수행', unset('원문에 분량이 없습니다')),
      values: [{ label: '분량', value: unset('원문에 분량이 없습니다') }],
      inputs: ['seconds', 'note'],
      pages: '15',
      equipment: label === '숄더 튜브' ? ['숄더 튜브'] : [],
    });
  return [extra('prep.stretch', '스트레칭', 'Stretching'), ...prepItems(), extra('prep.shoulder-tube', '숄더 튜브', 'Shoulder Tube')];
}

/* ------------------------------- 웨이트 ------------------------------- */

const STRENGTH_LOCK_TEXT = '원문 단위를 확인하기 전이라 코치가 분량을 정해야 진행합니다.';

/**
 * 웨이트 · 스프린트 — 표의 순서 그대로. 번호 줄(1~4)은 한 동작, 같은 글자 묶음(A1 · A2 …)은 한 칸에서 세트를 번갈아
 * (A1 1세트 → A2 1세트 → A1 2세트 …) 진행한다. 좌우 각각인 운동은 왼쪽 · 오른쪽을 따로 적고, 표의 휴식은 그 세트의 좌우를 모두 마친 뒤에만.
 */
function strengthItems(plan: VeloStrengthPlan, week: number, day: number): VeloItemPlan[] {
  const rows = strengthRowsFor(plan.season, week, day);
  const groups: (typeof rows)[] = [];
  for (const r of rows) {
    const key = /^[A-Z]/.test(r.order) ? r.order[0] : r.order;
    const last = groups[groups.length - 1];
    if (last && (/^[A-Z]/.test(last[0].order) ? last[0].order[0] : last[0].order) === key) last.push(r);
    else groups.push([r]);
  }
  return groups.map((members) => {
    const m = members.map((r) => {
      const amount = parseStrengthAmount(r.amount);
      const coachText = plan.coachValues[r.key] ?? null;
      const isLocked = r.review === STRENGTH_LOCKED;
      const value: VeloValue = isLocked
        ? coachText
          ? coach(coachText)
          : unset(`원문 표기 '${r.amount}' · 단위 확인 전`)
        : amount
          ? src(strengthAmountText(amount))
          : unset(`원문 표기 '${r.amount}'`);
      const unit = amount?.unit ?? 'reps';
      return {
        r,
        value,
        setCount: isLocked ? 1 : (amount?.sets ?? 1),
        sides: !isLocked && amount?.each ? (['왼쪽', '오른쪽'] as const) : null,
        inputs: (unit === 'yards' ? ['yards', 'note'] : unit === 'seconds' ? ['seconds', 'note'] : ['reps', 'note']) as VeloInput[],
        locked: isLocked && !coachText ? STRENGTH_LOCK_TEXT : null,
      };
    });
    const pair = m.length > 1;
    const sets: VeloSetPlan[] = [];
    const most = Math.max(...m.map((x) => x.setCount));
    for (let k = 1; k <= most; k++)
      for (const x of m) {
        if (k > x.setCount) continue;
        const name = pair ? ` · ${x.r.order} ${x.r.label}` : '';
        const base = { ball: null, target: x.value, media: x.r.label, inputs: x.inputs, locked: x.locked };
        if (x.sides)
          x.sides.forEach((side, si) =>
            sets.push({ ...base, key: `${x.r.order}-s${k}${si ? 'r' : 'l'}`, label: `${k}세트${name} · ${side}`, restSec: si ? x.r.restSec : null })
          );
        else sets.push({ ...base, key: `${x.r.order}-s${k}`, label: `${k}세트${name}`, restSec: x.r.restSec });
      }
    const first = m[0].r;
    return item({
      id: `str.${pair ? first.order[0] : first.order}`,
      block: 'strength',
      label: pair ? m.map((x) => `${x.r.order} ${x.r.label}`).join(' ↔ ') : first.label,
      original: m.map((x) => x.r.original).join(' / '),
      media: first.label,
      how: pair
        ? `원문 ${first.page}쪽 ${m.map((x) => x.r.order).join(' · ')} 묶음입니다. 한 운동의 세트를 마치면 다른 운동의 같은 세트로 넘어가며 번갈아 진행하고, 각 세트 뒤에는 표의 휴식을 지킵니다.`
        : `원문 ${first.page}쪽 ${first.order} 순서의 운동입니다. 각 세트 뒤에는 표의 휴식을 지킵니다.`,
      throwing: false,
      counts: false,
      sets,
      values: m.flatMap((x) => {
        const p = pair ? `${x.r.order} ` : '';
        return [
          { label: `${p}세트 × 분량`, value: x.value },
          { label: `${p}강도 · 부하`, value: x.r.intensity === 'N/A' ? na() : src(strengthIntensityText(x.r.intensity)) },
          { label: `${p}세트 후 휴식`, value: src(`${x.r.restSec}초`) },
        ];
      }),
      inputs: [...new Set(m.flatMap((x) => x.inputs))],
      restSec: null,
      locked: m.every((x) => x.locked) ? STRENGTH_LOCK_TEXT : null,
      caution: m.some((x) => x.r.review === STRENGTH_CHECK) ? '원문 약어와 거리를 확인해야 하는 항목이 있습니다.' : null,
      pages: String(first.page),
      equipment: [],
    });
  });
}

/* ------------------------------- 하루 ------------------------------- */

/**
 * 일차 n 의 순서. form 은 가중구 마운드(W) 날에 고른 구성(그 전이면 null), code 는 15~16주 재확인으로 바뀐 날의 코드
 * (lib/mechanics/throwing-velo.ts veloEffective — 없으면 역할 일정표 그대로)
 */
export function veloDayPlan(i: VeloPlanInput, n: number, o: { form?: VeloForm | null; code?: VeloCode } = {}): VeloDayPlan {
  const cal = veloCalendarDay(i.role, i.startOn, n);
  const code = o.code ?? cal.code;
  const def = VELO_CODES[code];
  const blocks: VeloBlockPlan[] = [];
  const push = (key: VeloBlockKey, items: VeloItemPlan[]) => {
    if (items.length) blocks.push({ key, title: VELO_BLOCK_TITLE[key], items });
  };
  switch (def.load) {
    case 'rest':
      break;
    case 'noThrow':
      push('prep', noThrowItems());
      push('cooldown', cooldownItems(false));
      break;
    case 'game':
      push('game', gameItems(code));
      break;
    default: {
      push('prep', prepItems());
      if (code === 'R' || code === 'T') push('main', [...reverseAndPivot(code, null), ...recoveryItems(code)]);
      else if (code === 'A' || code === 'B' || code === 'C')
        push('main', [...reverseAndPivot(code, i.hybridB), ...drillItems(code, i), ...longTossItems(code, i), ...(code === 'C' ? [commandItem()] : [])]);
      else if (code === 'P') push('main', drillItems(code, i));
      else {
        push('plyoPrep', [plyoPrepItem()]);
        if (code === 'W') push('main', weightedItems(o.form ?? null));
        else if (code === 'M') push('main', [moundVeloItem()]);
        else push('main', [taskItem(code)]);
      }
      push('cooldown', cooldownItems(true));
    }
  }
  const sd = strengthDayOn(i.strength, cal.date);
  if (sd && i.strength && def.load !== 'rest') push('strength', strengthItems(i.strength, sd.week, sd.day));
  const equipment = [...new Set(blocks.flatMap((b) => b.items.flatMap((it) => it.equipment)))];
  return {
    n,
    date: cal.date,
    week: cal.week,
    weekday: cal.weekday,
    weekdayLabel: cal.weekdayLabel,
    code,
    title: def.title,
    load: def.load,
    page: cal.page,
    sequence: def.sequence,
    record: def.record,
    pages: def.pages,
    blocks,
    equipment,
    strength: sd ? { week: sd.week, day: sd.day } : null,
    handNote: i.hand === 'L' ? '왼손 투수는 설명의 왼쪽 · 오른쪽을 반대로 합니다.' : null,
  };
}

/** 하루의 모든 동작(순서대로) */
export const veloItemsOf = (plan: VeloDayPlan) => plan.blocks.flatMap((b) => b.items);
