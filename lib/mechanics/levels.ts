/**
 * 난이도별 12회 연습 순서. 묶음은 학습 순서이며 4주·주 3회 의무를 뜻하지 않는다.
 * 기존 드릴 구성을 유지하고, 난이도와 오늘의 투구 강도·양은 따로 조절한다.
 */
import type { DRILL_STAGE_NAMES } from '@/lib/exercise-meta';

type DrillStage = (typeof DRILL_STAGE_NAMES)[number];

export type LevelKey = 'intro' | 'beginner' | 'intermediate' | 'advanced';

export type MechanicsLevel = {
  key: LevelKey;
  name: '입문' | '초급' | '중급' | '고급';
  /** 한 줄 */
  line: string;
  /** 이런 분께 */
  who: string;
  /** 무엇을 · 어떻게 */
  what: string;
  /** 이 수준에 들어가는 드릴 단계 */
  stages: DrillStage[];
  /** [1~2주차 묶음 A · B · C, 3~4주차 묶음 D · E · F] — 세션마다 드릴 이름(입문 · 초급 셋, 중급 · 고급 넷 — 투구 차례) */
  blocks: [string[][], string[][]];
};

export const WEEKS = 4;
export const PER_WEEK = 3;
/** 한 수준의 세션 수 */
export const SESSIONS_PER_LEVEL = WEEKS * PER_WEEK;

/*
 * 2026-10-14 — 영상 전 드릴 13개가 '나중에 촬영'으로 가(lib/shoot/later-drills.json) 세션 칸이 비어, 주 요소(focusPoints[0])가 같은 드릴로
 * 바꿨다(사용자: 대신할 드릴로). 차례 · 여섯 요소 규칙이 주 요소로 정해져서다. 입문은 맨몸 · 야구공으로 되는 것만. 찍으면 git 이력의 원래
 * 칸으로 되돌려도 된다(풋다운 로커 · 90/90 월 드리블 · 와이드 스트레치 스로우 · 스트레치 스로우(야구공) · 힌지 홉 ·
 * 스플릿 스탠스 암 패스 8자 스로우 · 포워드 스플릿 스탠스 스로우 · 레터럴 바운드 힌지 홉 스로우 · 힌지 스톰프 스로우 · 오버헤드 앞다리 스로우 +
 * 모멘텀 · KBO 로커 · 허들 착지 스로우 · 포워드 스플릿 스탠스 스로우 + 모멘텀).
 *
 * 2026-10-16 — 드릴 19묶음의 주 요소를 원본(Paradigm P1~P5 · 트레드 · 드라이브라인)에 맞게 고쳐(scripts/mechanics-reclass-2026-10-16.mjs,
 * docs/mechanics/drill-review-2026-10-16.md) 차례 · 여섯 요소 규칙이 깨진 세션을 다시 짰다. 입문의 브레이크 칸은 맨몸 기초 드릴이 없어
 * '지지 홀드 TKE'(밴드)로 했다(사용자 결정) — 입문은 맨몸 · 야구공 · 밴드로 되는 것만. 플라이오볼 · 메디신볼이 있어야 하는 칸은
 * 맨몸 · 야구공으로 바꿔 넣을 같은 요소 · 같은 단계 드릴이 있는 것만 두었다(피벗 픽오프 · 메디신볼 턴 앤 번 숏풋은 바꿀 드릴이 없어 세션에서 뺌 —
 * 따라 하기의 '다른 드릴'로는 고를 수 있다).
 *
 * 2026-12-22 — 겹치는 드릴 58개를 숨겨(lib/mechanics/hold.ts, 107 → 49) 남은 드릴로 네 수준을 다시 짰다. 한 세션에 플라이오볼이 있어야 하는
 * 드릴은 많아야 둘(대부분 하나)이고, 입문은 그대로 맨몸 · 야구공 · 밴드로 다 된다. '레그 리프트 드리프트 → 힌지'는 지지물 짚는 판을 숨기면서
 * 기초 단계로 옮겼다(scripts/drill-curation-2026-12-22.mjs).
 */
export const MECHANICS_LEVELS: MechanicsLevel[] = [
  {
    key: 'intro',
    name: '입문',
    line: '제자리에서 자세를 하나씩 익혀요',
    who: '메커닉 드릴이 처음이거나, 동작을 하나씩 천천히 다시 익히고 싶을 때',
    what: '기초 드릴만 해요. 제자리에서 한 구간씩, 처음 몇 번은 느린 동작으로 하고 오늘 투구 계획에 맞는 세기로 해요.',
    stages: ['기초'],
    blocks: [
      [
        ['레그 리프트 드리프트', '힙 스위블', '핸드홀드 고관절 내회전'],
        ['회전 무릎 슬램', '지지 홀드 TKE', '라소 드릴'],
        ['레그 리프트 드리프트 → 힌지', '스플릿 스탠스 스로우', '핸드홀드 고관절 내회전'],
      ],
      [
        ['레그 리프트 드리프트 → 힌지', '힙 스위블', '라소 드릴'],
        ['레그 리프트 드리프트', '지지 홀드 TKE', '핸드홀드 고관절 내회전'],
        ['회전 무릎 슬램', '스플릿 스탠스 스로우', '라소 드릴'],
      ],
    ],
  },
  {
    key: 'beginner',
    name: '초급',
    line: '두 구간을 이어 봐요',
    who: '기초 자세가 익숙하고, 이제 움직임을 이어 보고 싶을 때',
    what: '기초와 연결 드릴을 섞어요. 한 번 움직였다가 던지고, 오늘 투구 계획에 맞는 세기로 해요.',
    stages: ['기초', '연결'],
    blocks: [
      [
        ['레그 리프트 드리프트 → 힌지', '롤인 스로우', '핸드홀드 고관절 내회전'],
        ['레그 리프트 드리프트', '레터럴 힌지 바운드 + 정지', '8자 리듬 로커'],
        ['스위치 풋 드롭 힌지 스로우', '힙 스위블', '라소 드릴'],
      ],
      [
        ['재니터 스로우', '힙 스위블', '피벗 픽오프'],
        ['레그 리프트 드리프트', '레터럴 힌지 바운드 + 정지', '8자 리듬 로커'],
        ['훅엠 드릴', '롤인 스로우', '핸드홀드 고관절 내회전'],
      ],
    ],
  },
  {
    key: 'intermediate',
    name: '중급',
    line: '움직이며 던져요',
    who: '연결 드릴이 편하고, 앞으로 나가는 힘을 투구에 싣고 싶을 때',
    what: '연결 드릴 위주에 통합 드릴을 더해요. 오늘 투구 계획 안에서, 이어지는 타이밍을 지켜요.',
    stages: ['연결', '통합'],
    blocks: [
      [
        ['스텝백 스로우 드릴', '스위치 풋 드롭 힌지 스로우', '롤인 스로우', '8자 리듬 로커'],
        ['재니터 스로우', '레터럴 힌지 바운드 + 정지', '턴 앤 번 스로우', '피벗 픽오프'],
        ['훅엠 드릴', '레터럴 힌지 바운드 + 정지', '로커 스로우', '8자 리듬 로커'],
      ],
      [
        ['스위치 풋 드롭 힌지 스로우', '레터럴 힌지 바운드 + 정지', '드롭 스텝 스로우', '8자 리듬 로커'],
        ['훅엠 드릴', '재니터 스로우', '레터럴 힌지 바운드 + 정지', '피벗 픽오프'],
        ['뎁스 드롭 힌지 스로우', '롤인 스로우', '턴 앤 번 스로우', '호버 드릴'],
      ],
    ],
  },
  {
    key: 'advanced',
    name: '고급',
    line: '전체 동작에 옮겨요',
    who: '드릴이 대부분 편하고, 실제 투구 템포로 다듬고 싶을 때',
    what: '통합 드릴 위주예요. 앞으로 나가는 힘을 받아 전체 동작으로 던지고, 오늘 정한 세기로 타이밍을 지켜요.',
    stages: ['연결', '통합'],
    blocks: [
      [
        ['기쿠치 드릴', '레터럴 힌지 바운드 + 정지', 'Rotational Step Backs', '턴 앤 번 스로우'],
        ['스텝백 스로우 드릴', '레터럴 힌지 바운드 + 정지', '워킹 와인드업', '8자 리듬 로커'],
        ['뎁스 드롭 힌지 스로우', '롤인 스로우', '8자 리듬 로커', '호버 드릴'],
      ],
      [
        ['다르빗슈 드릴', '레터럴 힌지 바운드 + 정지', '드롭 스텝 스로우', '8자 리듬 로커'],
        ['뎁스 드롭 힌지 스로우', '레그 리프트 드리프트 → 힌지 + 반대회전 → 내회전', '턴 앤 번 스로우', '호버 드릴'],
        ['워킹 와인드업', '기쿠치 드릴', 'Rotational Step Backs', '턴 앤 번 스로우'],
      ],
    ],
  },
];

export function isLevelKey(value: unknown): value is LevelKey {
  return MECHANICS_LEVELS.some((l) => l.key === value);
}

export function mechanicsLevel(key: LevelKey): MechanicsLevel {
  return MECHANICS_LEVELS.find((l) => l.key === key) ?? MECHANICS_LEVELS[0];
}

/** 바로 위 · 아래 수준 — 끝이면 null */
export function nextLevel(key: LevelKey): MechanicsLevel | null {
  const i = MECHANICS_LEVELS.findIndex((l) => l.key === key);
  return MECHANICS_LEVELS[i + 1] ?? null;
}
export function prevLevel(key: LevelKey): MechanicsLevel | null {
  const i = MECHANICS_LEVELS.findIndex((l) => l.key === key);
  return i > 0 ? MECHANICS_LEVELS[i - 1] : null;
}

/**
 * 몇 번째 세션인가(index = 이 수준에서 마친 세션 수, 0부터) — 주차 · 그 주의 몇 번째 · 드릴 이름.
 * 12번을 다 마쳤으면(index ≥ 12) null.
 */
export function levelSession(
  key: LevelKey,
  index: number
): { week: number; day: number; titles: string[] } | null {
  const n = Math.floor(index);
  if (!(n >= 0) || n >= SESSIONS_PER_LEVEL) return null;
  const level = mechanicsLevel(key);
  const week = Math.floor(n / PER_WEEK) + 1;
  const day = (n % PER_WEEK) + 1;
  const block = week <= WEEKS / 2 ? level.blocks[0] : level.blocks[1];
  return { week, day, titles: block[(day - 1) % block.length] };
}
