import { z } from 'zod';
import { applyAdjust, readAdjust, type CoachAdjust } from '@/lib/coach/adjust';
import { ACT_LOG_TYPES, openLabelOf, sanitizeAct } from '@/lib/coach/act';
import { targetFits } from '@/lib/coach/said-values';
import { sanitizeGoal, type GoalOffer } from '@/lib/coach/goal';
import { scrubNames } from '@/lib/coach/ai-prompt';
import type { DaySlot } from '@/lib/coach/week';
import type { CoachCard } from '@/lib/coach/card';
import { cardCopyOf, cardSlotLine, type CardCopy } from '@/lib/coach/card-copy';
import type { CoachLocale } from '@/lib/coach/locale';
import { withJosa } from '@/lib/korean';
import { THROW_PLANS, WORKOUT_KINDS } from '@/lib/checkin';
import { GOAL_FOCUSES, TRAINING_LEVEL_NAMES } from '@/lib/report/personalize';
import { ALWAYS_OWNED, SELECTABLE_EQUIPMENT } from '@/lib/report/equipment';
import { cleanEvent, isOutingTitle } from '@/lib/calendar-event';
import type { Capability } from '@/lib/release-access';
import { VIEW_IDS } from '@/lib/coach/views';
import { PERIODS } from '@/lib/coach/facts';

/**
 * 코치 도구 표(개인 비서 1단계, 2026-11-20 김민: "AI 코치가 싱커 안 개인 비서 — 모든 부분에서 액세스와 컨트롤") — 순수 파일.
 * - 읽기 도구: 코치가 맥락에 없는 기록을 직접 찾아본다. 실행은 서버(lib/coach/tools.ts)가 — 여기는 이름 · 설명 · 입력 모양만.
 * - 바꾸기 도구: 코치는 카드만 만든다(propose). 확인을 통과한 것만 카드가 되고, 안 되면 까닭을 코치에게 돌려준다(코치가 그 까닭으로 답한다).
 *   실행은 선수가 카드를 누를 때 서버가 다시 확인하고 한다(lib/coach/tools.ts apply). 같은 입력이면 같은 카드.
 * 도구 목록은 모든 사용자 · 모든 마디가 같다(캐시가 tools → system 순서로 걸린다). 쓸 수 없는 사람에게는 실행할 때 '못 써요'로 돌려준다.
 */

/**
 * 확인 재료 — 이번 주 일정 · 오늘 · 이번 말(공 수는 말한 숫자만) · 진행 중 목표가 있나.
 * locale 은 이 마디의 언어 — 카드 글(제목 · 줄 · 단추)만 그 언어로 만든다(lib/coach/card-copy.ts). 없으면 한국어(옛 호출). 실행 입력은 언어와 상관없다.
 */
/** goal — 진행 중인 목표(서버가 읽은 것, R2 C15). 지우기 카드가 그 목표를 보이고 그 목표에만 묶인다 */
export type ActiveGoal = { what: string; checkOn: string; setAt: string };
export type ProposeCtx = { today: string; said: string; week: readonly DaySlot[]; locked: (date: string) => boolean; goalOpen: boolean; goal?: ActiveGoal | null; locale?: CoachLocale };

export type Proposed = { card: Omit<CoachCard, 'id'> } | { refuse: string };

/**
 * 카드를 만든 뒤 모델에 돌려주는 글(2026-12-10, docs/work-orders/coach-first-reply-dec10.md) — 제안과 실행을 가른다. 앞의 '카드를 만들었어요(제목).'는
 * 공통 글(lib/coach/ai-prompt.ts)이 그대로 가리키는 표시라 바꾸지 않는다. 뒤는 카드 종류마다 아직 일어나지 않은 일 · 누르면 일어날 일 · 쓰면 안 되는 말을
 * 말투 없는 글로 — 화면을 여는 카드 · 기록 초안 카드 · 서버가 실행하는 카드. 서버(lib/coach/tools.ts)와 실제 호출 시험이 같이 쓴다.
 */
export function cardMadeText(card: Pick<CoachCard, 'title' | 'open'>): string {
  const tail =
    card.open?.kind === 'view' || card.open?.kind === 'back'
      ? '아직 열리지 않았다. 화면이 실제로 보였는지는 앱이 알린다. 열었다 · 이동했다고 쓰지 않는다.'
      : card.open?.kind === 'screen'
      ? '아직 열리지 않았다. 사용자가 눌러야 그 화면이 열린다. 열었다 · 저장했다 · 바꿨다고 쓰지 않는다.'
      : card.open?.kind === 'log'
        ? '아직 저장되지 않았다. 사용자가 눌러야 기록 화면이 열리고 저장은 사용자가 한다. 기록했다 · 저장했다고 쓰지 않는다.'
        : '아직 바뀌지 않았다. 사용자가 눌러야 바뀐다. 바꿨다 · 저장했다 · 정했다고 쓰지 않는다.';
  return `카드를 만들었어요(${card.title}). ${tail}`;
}

/** 카드 날 글 — 저장돼 나중에 보이므로 '오늘' 대신 날짜. 언어를 안 주면 한국어('11월 6일(금)') */
export function dayText(date: string, locale?: CoachLocale): string {
  return cardCopyOf(locale).day(date);
}

const ymd = z.string().describe('YYYY-MM-DD');

const WeekIn = z.object({
  kind: z.enum(['minutes', 'skip', 'move', 'busy']).describe('minutes 시간 바꾸기 · skip 쉬기 · move 옮기기 · busy 바쁜 주 줄이기'),
  date: ymd.nullable().describe('minutes · skip 의 날'),
  minutes: z.number().int().nullable().describe('minutes 일 때 45 · 60 · 75 · 90'),
  from: ymd.nullable().describe('move 의 원래 날'),
  to: ymd.nullable().describe('move 의 옮길 날'),
});
const GoalIn = z.object({
  kind: z.enum(['set', 'drop']),
  what: z.string().nullable().describe('신경 쓸 것만 짧게(예: 착지 균형)'),
  trigger: z.string().nullable().describe('불펜 · 라이브 · 경기 중 하나, 아니면 null'),
  checkOn: ymd.nullable().describe('확인할 날'),
});
const LogIn = z.object({
  date: ymd.nullable().describe('던진 날(오늘이면 null 도 됨)'),
  type: z.enum(ACT_LOG_TYPES),
  count: z.number().int().nullable().describe('사용자가 이번 말에 숫자로 말한 공 수만, 아니면 null'),
});
const OpenIn = z.object({ screen: z.string().describe('checkin · training · armcare · mechanics · lab · calendar · programs · settings') });
const RangeIn = z.object({ from: ymd, to: ymd });
const TodayIn = z.object({
  minutes: z.number().int().nullish().describe('duration 일 때 오늘 운동 목표 시간(분)'),
  kind: z.enum(['compound', 'targets', 'duration', 'lighter', 'harder', 'focus', 'workout', 'remove', 'add', 'swap']).describe(
    'compound 여러 종목 또는 시간·목표·제외를 한 카드로 변경 · targets 한 운동의 세트·횟수·중량·휴식 목표 변경(종목과 수치는 서버 확인) · duration 오늘 운동 시간 바꾸기 · lighter 가볍게(본운동 세트 −1 · 무게 그대로) · harder 양 늘리기(본운동 세트 +1) · focus 부위 · workout 운동 종류 · remove 빼기 · add 더하기 · swap 바꾸기'
  ),
  focus: z.string().nullable().describe('focus 일 때 하체 · 상체 · 상체 밀기 · 상체 당기기'),
  workout: z.string().nullable().describe('workout 일 때 파워 · 웨이트 · 회복'),
  exercise: z.string().nullable().describe('remove · swap 은 오늘 목록의 운동 이름 그대로, add 는 더할 운동 이름(find_exercises 로 찾은 것)'),
  with: z.string().nullable().describe('swap 일 때 넣을 운동 이름(find_exercises 로 찾은 것)'),
});
const NoIn = z.object({});
const FindIn = z.object({
  query: z.string().describe('운동 이름 일부 · 부위(예: 스쿼트, 하체, 어깨)'),
  without: z.array(z.string()).nullish().describe('이번에 쓰지 않을 장비 이름(예: 덤벨)'),
});
const MemoryIn = z.object({
  kind: z.enum(['add', 'forget']),
  text: z.string().nullable().describe('add 일 때 저장할 말 — 사용자가 이번 말에서 한 말 그대로의 한 토막(바꿔 쓰거나 요약하지 않는다)'),
  pick: z.number().int().nullable().describe('forget 일 때 read_memory 목록의 번호'),
});
const Compare3dIn = z.object({ sameSetup: z.boolean().describe('사용자가 이번 말에서 두 번 다 같은 자리 · 배율 · 세기로 찍었다고 했나') });
const InfoIn = z.object({ kind: z.enum(['운동', '드릴']), name: z.string().describe('운동 · 드릴 이름(일부여도 됨)') });
const KnowIn = z.object({ topic: z.string().describe('찾을 주제(지시문의 지식 노트 주제 이름 그대로, 또는 사용자 물음의 핵심 낱말)') });

/* 4단계 쓰기 — 확인 · 실행은 서버(lib/coach/assist.ts), 카드 글은 아래 순수 함수 */
export const CALENDAR_KINDS = ['경기', '훈련', '레슨', '기타'] as const;
const CalendarIn = z.object({
  kind: z.enum(['add', 'change', 'delete']).describe('add 새 일정 · change 날 · 시각 · 이름 바꾸기 · delete 지우기'),
  date: ymd.describe('add 는 새 일정의 날, change · delete 는 바꿀 일정의 지금 날'),
  eventKind: z.enum(CALENDAR_KINDS).describe('add 는 새 일정의 종류, change · delete 는 바꿀 일정의 종류(read_calendar 로 본 것)'),
  title: z.string().nullable().describe('add 의 이름 · change 의 새 이름(짧게, 예: 연습경기 등판), 아니면 null'),
  time: z.string().nullable().describe('HH:MM(24시) — add 의 시각 · change 의 새 시각, 모르면 null'),
  newDate: ymd.nullable().describe('change 일 때 옮길 날, 아니면 null'),
  repeat: z.number().int().nullish().describe('add 를 매주 되풀이할 횟수(첫 날 포함 2~12), 한 번이면 null'),
  scope: z.enum(['one', 'following']).nullish().describe('매주 있는 일정을 바꾸거나 지울 때 — one 그날 것만 · following 그날부터 모두. 사용자가 말하지 않았으면 null'),
});
const ThrowPlanIn = z.object({ answer: z.enum(THROW_PLANS).describe('오늘 등판 답') });
const SettingsIn = z.object({
  kind: z.enum(['level', 'add_equipment', 'remove_equipment']).describe('level 웨이트 경력 · add_equipment 가진 장비 더하기 · remove_equipment 빼기'),
  value: z.string().describe('경력 이름 또는 장비 이름'),
});
const ProgramIn = z.object({ kind: z.enum(['skip', 'stop']).describe('skip 이번 세션 건너뛰기 · stop 프로그램 그만두기') });


/* COACH-V2-1216 — 기록 가리키기(모델은 날 · 종류 · 차례만 말한다, 기록 번호는 서버만 안다) */
const PickShape = {
  which: z.enum(['focus', 'latest', 'date']).describe('focus 이 대화에서 방금 다룬 기록(그거 · 방금 거) · latest 가장 최근 기록 · date 그날'),
  date: ymd.nullable().describe('which 가 date 일 때 그날, 아니면 null'),
  type: z.enum(ACT_LOG_TYPES).nullable().describe('사용자가 말한 투구 종류, 안 말했으면 null'),
  pick: z.number().int().nullable().describe("앱이 '여러 개'라고 돌려준 목록에서 사용자가 고른 차례(1부터), 아니면 null"),
};
const CompareIn = z.object({ ...PickShape, againstDate: ymd.nullable().describe('견줄 날을 사용자가 말했으면 그날, 아니면 null(바로 앞의 같은 종류 기록)') });
const TotalsIn = z.object({
  period: z.enum(PERIODS).describe('today · last3 최근 3일 · last7 최근 7일 · this_week 이번 주(월~일) · last_week 지난주(월~일) · last28 최근 4주 · last90 최근 3개월 · season 올해 · all 전체 · range 직접'),
  from: ymd.nullable().describe('range 의 시작'),
  to: ymd.nullable().describe('range 의 끝'),
  type: z.enum(ACT_LOG_TYPES).nullable(),
  compare: z.boolean().describe('같은 길이의 바로 앞 기간과 견줄까'),
});
const RuleIn = z.object({ topic: z.string().describe('무엇의 숫자인지(예: 하루 투구 한도, 쉬는 날, 부하 지수)') });
const ViewIn = z.object({ view: z.enum(VIEW_IDS), ...PickShape, name: z.string().nullable().describe('exercise · drill 일 때 이름, 아니면 null') });
const EditLogIn = z.object({
  ...PickShape,
  count: z.number().int().nullable().describe('새 투구 수 — 사용자가 이번 말에 말한 숫자만, 아니면 null'),
  newType: z.enum(ACT_LOG_TYPES).nullable().describe('바꿀 종류, 아니면 null'),
  effort: z.number().nullable().describe('새 체감 강도 1~10 — 사용자가 이번 말에 말한 숫자만, 아니면 null'),
});

type Def = { name: string; description: string; input: z.ZodType };

/** 읽기 도구 — 실행은 lib/coach/tools.ts READERS */
export const READ_DEFS = [
  {
    name: 'read_pitch_logs',
    description: '투구 기록을 날짜 범위로 읽는다(최대 60일). 날짜 · 종류 · 구수 · 체감 강도 · 만족도. 맥락의 throws(최근 7일)보다 앞이 필요할 때.',
    input: RangeIn,
  },
  {
    name: 'find_exercises',
    description: '오늘 더하거나 바꿔 넣을 수 있는 운동을 이름 · 부위로 찾는다(오늘 장비 · 몸 상태로 앱이 고른 후보, 처방 포함). change_today add · swap 전에 쓴다.',
    input: FindIn,
  },
  {
    name: 'read_workouts',
    description: '운동 기록을 날짜 범위로 읽는다(최대 31일). 날마다 한 운동 · 세트 · 횟수 · 무게 · 운동 힘듦. 오늘 운동 목록이 아니라 지난 기록이 필요할 때.',
    input: RangeIn,
  },
  {
    name: 'read_armcare',
    description: '암케어 기록을 날짜 범위로 읽는다(최대 31일). 날마다 한 암케어 운동.',
    input: RangeIn,
  },
  {
    name: 'read_calendar',
    description: '달력 일정과 팀 · 레슨 일정을 날짜 범위로 읽는다(최대 60일, 오늘부터 60일 뒤까지). 종류(경기 · 훈련 · 레슨 · 기타) · 날짜 · 시각.',
    input: RangeIn,
  },
  { name: 'read_program', description: '최근 1년 안의 근력 · 파워 프로그램 진행(이름 · 몇 번째 세션 · 마지막 한 날 · 지난 프로그램)과 메커니즘 처방 진행(요소 · 단계 · 한 세션 수).', input: NoIn },
  { name: 'read_3d_history', description: '3D 동작 분석을 한 날들(최근 1년 안, 최대 10개)과 가장 최근 판정.', input: NoIn },
  { name: 'read_settings', description: '앱 설정 — 던지는 손 · 하루 운동 시간 · 웨이트 경력 · 운동 목표 · 가진 장비.', input: NoIn },
  {
    name: 'read_exercise_info',
    description:
      '앱 운동 · 드릴 설명을 읽는다 — 하는 법 · 주의 · 투수에게 왜 필요한가 · 기본 처방 · 장비 · 부위(드릴은 요소 · 단계). 자세 · 운동법 · 이 운동이 왜 필요한지 물을 때 짐작하지 말고 읽는다.',
    input: InfoIn,
  },
  {
    name: 'read_checkins',
    description: '체크인을 날짜 범위로 읽는다(최대 30일). 컨디션 · 잠의 질 · 어깨 · 팔꿈치. 건강정보 동의가 없으면 못 읽는다.',
    input: RangeIn,
  },
  {
    name: 'read_knowledge',
    description:
      '야구 · 운동 일반 지식 노트를 읽는다(투구 기술 · 메커니즘 원리 · 근력 · 컨디셔닝 · 회복 · 잠 · 영양 — 검증된 자료로 쓴 글). 이 사람의 기록이 아니라 일반 원리 · 요령 · 왜를 물으면 답하기 전에 읽는다.',
    input: KnowIn,
  },
  {
    name: 'compare_pitches',
    description:
      "투구 기록 하나를 바로 앞의 같은 종류 기록(또는 사용자가 말한 날)과 견준다. 차이는 앱이 세어 돌려준다 — 직접 세지 않는다. '그전이랑 얼마나 달라?' · '지난번보다 많아?'에 쓴다.",
    input: CompareIn,
  },
  {
    name: 'pitch_totals',
    description: '투구 합계를 기간으로 센다(구 수 · 기록 수 · 던진 날 수 · 읽은 범위). 합계 · 기간 비교를 물으면 줄을 직접 더하지 말고 이것을 쓴다.',
    input: TotalsIn,
  },
  { name: 'read_today_workout', description: "오늘 운동의 지금 — 만든 목록인지 운동 중인지, 운동마다 남긴 세트와 계획 세트 · 장비. 진행 상황을 조회한다. 남은 운동 변경은 change_today의 compound를 쓴다.", input: NoIn },
  { name: 'compare_3d', description: '가장 최근 3D 동작 분석을 바로 앞 분석과 견준다. 계산이 달라 견줄 수 없으면 앱이 그 까닭을 돌려준다 — 직접 견주지 않는다.', input: Compare3dIn },
  { name: 'read_memory', description: "사용자가 기억해 달라고 해 저장한 말의 목록. '나에 대해 뭐 기억해?' · 지울 것을 고를 때 쓴다.", input: NoIn },
  { name: 'explain_app_rule', description: "앱이 쓰는 기준 숫자의 출처 — '왜 이 숫자야?' · '이 한도는 어디서 나왔어?'에 쓴다. 앱 규칙인지 연구 근거인지 가려 돌려준다.", input: RuleIn },
  { name: 'list_abilities', description: "이 사람이 지금 이 앱 판에서 코치에게 시킬 수 있는 일 목록. '너 뭐 할 수 있어?' · '이것도 돼?'에 쓴다.", input: NoIn },
] as const satisfies readonly Def[];

/** 바꾸기 도구 — 카드를 만든다. 실행은 선수가 누를 때 */
export const WRITE_DEFS = [
  {
    name: 'change_week',
    description: '이번 주 일정 바꾸기 카드. 오늘부터 일요일까지 잠기지 않은 날만. minutes 는 운동 칸에만(프로그램 날 안 됨), move 는 경기 · 등판 · 회복 날로 못 옮긴다.',
    input: WeekIn,
  },
  {
    name: 'change_today',
    description:
      '오늘 운동 바꾸기 카드. 앱 엔진이 다시 짜고 안전 규칙(통증 · 강도 상한 · 빠진 운동)은 그대로 지킨다. 양 늘리기는 몸 신호가 없을 때만, 성장기는 안 된다. 운동 중 변경 지시가 있는 경우에만 compound로 남은 운동을 제안한다. 이미 기록한 세트와 종료된 운동은 유지한다.',
    input: TodayIn,
  },
  { name: 'goal', description: "정한 목표 카드. 'set' 정하기(확인할 날은 오늘부터 14일 안) · 'drop' 지우기. 몸 상태 · 통증은 목표로 정하지 않는다.", input: GoalIn },
  {
    name: 'draft_pitch_log',
    description: '사용자가 던졌다고 말했는데 기록이 없을 때 투구 기록 초안 카드(기록 화면을 채워 연다 — 저장은 사용자가).',
    input: LogIn,
  },
  {
    name: 'open_screen',
    description:
      '지금 할 일이 다른 화면에 있을 때 그 화면 열기 카드(체크인 · 오늘 운동 · 암케어 · 메커니즘 · 3D 동작 분석 · 달력 · 근력 프로그램 고르기 · 트레이닝 설정). 3D 분석 요청 · 메커니즘 처방 고르기 · 프로그램 시작은 그 화면에서 사용자가 한다.',
    input: OpenIn,
  },
  {
    name: 'calendar',
    description:
      "내 달력 일정 더하기 · 바꾸기 · 지우기 카드(오늘부터 180일 안). 팀 · 레슨 일정은 못 바꾼다. 경기 · 등판 일정은 대화 언어와 상관없이 이름에 '경기' 또는 '등판'을 넣는다(앱이 다음 등판으로 읽는 낱말은 이 한국어뿐이다 — 예: 'Tigers 경기'). 훈련 · 레슨 · 기타 일정 이름은 선수의 언어로 적어도 된다(Practice · Lesson · 練習 · レッスン). 이름을 비우면 앱이 붙인다. 지우기는 앱이 한 번 더 묻는다.",
    input: CalendarIn,
  },
  { name: 'throw_plan', description: '오늘 등판 답(던지는 일정) 저장 카드. 오늘 체크인이 있어야 저장된다. 오늘 운동 · 투구 계획이 이 답을 읽는다.', input: ThrowPlanIn },
  {
    name: 'training_settings',
    description: `트레이닝 설정 카드 — 웨이트 경력(${TRAINING_LEVEL_NAMES.join(' · ')}) 또는 가진 장비 더하기 · 빼기(${SELECTABLE_EQUIPMENT.join(' · ')}). 다음에 만드는 운동부터 바뀐다.`,
    input: SettingsIn,
  },
  { name: 'armcare_today', description: '암케어 화면 열기 전용. 오늘 체크인 후 사용자가 단계와 장비를 직접 선택한다. 루틴을 생성하거나 변경하지 않는다.', input: NoIn },
  {
    name: 'open_view',
    description:
      "사용자가 어떤 기록 · 화면을 열어 달라 · 보여 달라고 할 때 그 화면 카드. pitch(투구 기록 하나 — which · date · type 으로 가리킨다) · workout_day · armcare_day · drill_day(그날 기록 — date) · exercise · drill(설명 — name) · report(최근 3D 리포트) · 나머지는 화면 이름만. '어떻게 열어?'는 여는 법을 말로만 설명한다.",
    input: ViewIn,
  },
  {
    name: 'edit_pitch_log',
    description:
      '이미 저장된 투구 기록의 투구 수 · 종류 · 강도 고치기 카드(앞 → 뒤를 보여 준다). 숫자는 사용자가 이번 말에 말한 것만. 날짜 · 메모 · 영상은 기록 화면에서 고친다. 새 기록은 draft_pitch_log.',
    input: EditLogIn,
  },
  { name: 'undo_change', description: "이 대화에서 방금 적용한 바꾸기를 되돌리는 카드. '방금 거 돌려줘' · '원래대로'에 쓴다. 그 뒤에 다른 곳에서 고쳤으면 되돌리지 않는다.", input: NoIn },
  { name: 'go_back', description: "코치가 연 화면에서 원래 보던 화면으로 돌아가는 카드. '아까 보던 데로'에 쓴다. 저장한 것은 되돌리지 않는다.", input: NoIn },
  { name: 'memory', description: "기억 카드 — add 는 사용자가 '기억해 줘'라고 한 말을 저장, forget 은 저장한 것 하나를 지운다. 먼저 나서서 저장하지 않는다.", input: MemoryIn },
  { name: 'program_day', description: '진행 중인 근력 프로그램의 이번 세션 건너뛰기 · 그만두기 카드(그만두기는 앱이 한 번 더 묻는다, 기록은 남는다). 새 프로그램 시작은 open_screen programs.', input: ProgramIn },
] as const satisfies readonly Def[];

export type ToolName = (typeof READ_DEFS)[number]['name'] | (typeof WRITE_DEFS)[number]['name'];
export const READ_NAMES: ReadonlySet<string> = new Set(READ_DEFS.map((d) => d.name));
export const WRITE_NAMES: ReadonlySet<string> = new Set(WRITE_DEFS.map((d) => d.name));
const INPUT: Record<string, z.ZodType> = Object.fromEntries([...READ_DEFS, ...WRITE_DEFS].map((d) => [d.name, d.input]));

/** 비서 쓰기 도구(4단계)가 쓰는 기능 — 앱과 같은 판정(decideAccess). 확인 · 실행은 서버(lib/coach/assist.ts) */
export const ASSIST_CAP: Record<string, Capability | ((args: Record<string, unknown>) => Capability)> = {
  calendar: 'calendar',
  throw_plan: 'training',
  training_settings: 'training',
  armcare_today: 'armcare',
  program_day: 'training',
};
export const ASSIST_TOOLS: ReadonlySet<string> = new Set(Object.keys(ASSIST_CAP));
export function assistCapOf(tool: string, args: Record<string, unknown>): Capability {
  const c = ASSIST_CAP[tool];
  return typeof c === 'function' ? c(args) : c;
}
/** 서버가 실행하는 카드 도구 — 나머지(투구 기록 초안 · 화면 열기)는 앱이 화면을 여는 카드뿐 */
export const APPLY_TOOLS: ReadonlySet<string> = new Set(['change_week', 'goal', 'change_today', 'edit_pitch_log', 'undo_change', 'memory', ...ASSIST_TOOLS]);
export { BOUND_TOOLS } from '@/lib/coach/card';
/** 화면만 여는 도구 — 바꾸는 것이 없어 '저장하지 마' · 가정 · 통증에도 막지 않는다 */
export const OPEN_TOOLS: ReadonlySet<string> = new Set(['open_screen', 'open_view', 'go_back']);

/** 그날에만 맞는 카드 — 다음 날 누르면 안 한다(어제의 '오늘 가볍게' · 어제 답 · 어제 세션이 오늘에 걸리지 않게, 6단계 시험에서 찾음) */
export const DAY_BOUND_TOOLS: ReadonlySet<string> = new Set(['change_today', 'throw_plan', 'armcare_today', 'program_day']);
export const cardDayOk = (tool: string, madeOn: string, today: string) => !DAY_BOUND_TOOLS.has(tool) || madeOn === today;

/** API 에 보내는 도구 목록 — 차례 · 글자가 늘 같다(캐시) */
export const TOOL_DEFS = [...READ_DEFS, ...WRITE_DEFS].map((d) => {
  const schema = z.toJSONSchema(d.input) as Record<string, unknown>;
  delete schema.$schema;
  /* 엄격(strict)은 켜지 않는다 — 입력은 실행 전에 서버가 zod 로 다시 거른다(parseToolInput). 스키마 기능 차이로 호출 전체가 막히지 않게 */
  return { name: d.name, description: d.description, input_schema: schema as { type: 'object'; [k: string]: unknown } };
});

/** 도구 입력 거르기 — 모르는 도구 · 모양이 틀리면 null */
export function parseToolInput(name: string, raw: unknown): Record<string, unknown> | null {
  const s = INPUT[name];
  if (!s) return null;
  const r = s.safeParse(raw);
  return r.success ? (r.data as Record<string, unknown>) : null;
}

const noNull = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));

function proposeWeek(ctx: ProposeCtx, input: Record<string, unknown>): Proposed {
  const a = readAdjust(noNull(input));
  if (!a) return { refuse: '바꿀 거리 모양이 틀렸어요(시간은 45 · 60 · 75 · 90분).' };
  const dates = a.kind === 'minutes' || a.kind === 'skip' ? [a.date] : a.kind === 'move' ? [a.from, a.to] : [];
  for (const d of dates) {
    if (d < ctx.today) return { refuse: '지난 날은 바꿀 수 없어요.' };
    if (!ctx.week.some((s) => s.date === d)) return { refuse: '이번 주 날만 바꿀 수 있어요.' };
    if (ctx.locked(d)) return { refuse: '그날은 이미 운동을 시작해서 잠겼어요.' };
  }
  const r = applyAdjust(ctx.week, a, ctx.locked);
  if ('error' in r) return { refuse: r.error };
  const L = cardCopyOf(ctx.locale);
  /* 칸 글: 한국어는 코치 탭과 같은 slotLine, 다른 언어는 카드 전용 낱말(lib/coach/card-copy.ts cardSlotLine) */
  const line = (d: string) => L.week.slotRow(L.day(d), cardSlotLine(ctx.week.find((s) => s.date === d)!, ctx.locale), cardSlotLine(r.week.find((s) => s.date === d)!, ctx.locale));
  /* 오늘이 바뀌면 이미 만든 오늘 운동도 같이 바뀐다(app/actions/coach.ts syncTodayPlan) — 카드에서 미리 말한다 */
  const todayWorks = r.week.find((s) => s.date === ctx.today)?.items.some((x) => x.kind === 'train' || x.kind === 'program');
  const todayLine = r.changed.includes(ctx.today) ? [todayWorks ? L.week.remakeTodayLine : L.week.clearTodayLine] : [];
  return { card: { tool: 'change_week', title: weekTitle(a, L), lines: [...r.changed.map(line), ...todayLine], cta: L.cta.apply, args: { adjust: a } } };
}

function weekTitle(a: CoachAdjust, L: CardCopy): string {
  if (a.kind === 'minutes') return L.week.minutesTitle(L.day(a.date), a.minutes);
  if (a.kind === 'skip') return L.week.skipTitle(L.day(a.date));
  if (a.kind === 'move') return L.week.moveTitle(L.day(a.from), L.day(a.to));
  return L.week.busyTitle;
}

function proposeGoal(ctx: ProposeCtx, input: Record<string, unknown>): Proposed {
  const p = sanitizeGoal(noNull(input), ctx.today);
  if (!p) return { refuse: '목표로 정할 수 없어요(확인할 날은 오늘부터 14일 안, 몸 상태 · 통증은 목표가 아니에요).' };
  const L = cardCopyOf(ctx.locale);
  if (p.kind === 'drop') {
    /* 지울 그 목표 · 확인할 날을 선수 언어로 보이고 되묻는다. 묶음(setAt · what)은 서버가 읽은 목표에서만 — 제목은 그대로라 도구 결과(AI 로 가는 글)에 목표 글이 없다 */
    const g = ctx.goal;
    if (!ctx.goalOpen || !g) return { refuse: '지울 목표가 없어요.' };
    /* 카드에 보인 확인할 날까지 묶는다 — 그 뒤 '다음 기회'로 날이 옮겨졌으면 지우지 않는다(C15 후속) */
    const offer: GoalOffer = { kind: 'drop', setAt: g.setAt, what: g.what, checkOn: g.checkOn };
    return { card: { tool: 'goal', title: L.goal.dropTitle, lines: [L.goal.dropWhat(g.what), L.goal.dropCheck(L.day(g.checkOn))], cta: L.cta.delete, confirm: L.confirm.dropGoal, args: { offer } } };
  }
  if (scrubNames(p.what) !== p.what) return { refuse: '다른 기관 이름은 목표에 넣지 않아요.' };
  /* 목표 글(what)은 선수가 정한 말 그대로 — 저장 값(args.offer)도 그대로, 때(불펜 · 라이브 · 경기)만 보이는 이름으로 */
  const when = L.goal.askLine(L.day(p.checkOn), p.trigger ? L.labels.trigger[p.trigger] : null);
  return { card: { tool: 'goal', title: L.goal.setTitle(p.what), lines: [when], cta: L.cta.set, args: { offer: p satisfies GoalOffer } } };
}

function proposeLog(ctx: ProposeCtx, input: Record<string, unknown>): Proposed {
  const a = sanitizeAct({ kind: 'log', ...input }, ctx.today, ctx.said);
  if (a?.kind !== 'log') return { refuse: '초안을 만들 수 없어요(날짜는 오늘부터 6일 전까지, 종류는 캐치볼 · 불펜 · 라이브 · 경기).' };
  if (!targetFits(ctx.said, { date: a.date, type: a.type }, ctx.today, { strict: false })) return { refuse: '이번 말의 날 · 종류와 다른 초안이다. 사용자가 말한 날 · 종류로 다시 만들거나 한 번만 묻는다.' };
  const L = cardCopyOf(ctx.locale);
  return {
    card: {
      tool: 'draft_pitch_log',
      title: L.log.title(L.day(a.date), L.labels.logType[a.type], a.count),
      lines: [L.log.reviewLine],
      cta: L.cta.openDraft,
      /* 앱이 기록 화면을 채우는 값 — 종류는 저장 값(한국어) 그대로 */
      open: { kind: 'log', date: a.date, type: a.type, count: a.count },
    },
  };
}

function proposeOpen(ctx: ProposeCtx, input: Record<string, unknown>): Proposed {
  const a = sanitizeAct({ kind: 'open', ...input }, ctx.today, ctx.said);
  if (a?.kind !== 'open') return { refuse: '열 수 없는 화면이에요.' };
  return { card: { tool: 'open_screen', title: openLabelOf(a.screen, ctx.locale), lines: [], cta: cardCopyOf(ctx.locale).cta.open, open: { kind: 'screen', screen: a.screen } } };
}


/** 오늘 더할 수 있는 후보 한 줄(lib/report/training-today-data.ts TodayPickItem 의 칸만) */
export type TodayPick = { id: string; title: string; category: string; bodyParts: string[]; prescription: string | null; inPlan: boolean; unsafe: boolean };

/** 오늘 운동 바꾸기의 확인 재료(개인 비서 2단계) — 대화를 열 때 맥락과 같은 값으로 채운다(app/actions/coach-chat.ts) */
export type TodayWork = {
  live?: boolean;
  structureKind?: 'swap' | 'add';
  compound?: { preview: () => Promise<{ card: Omit<CoachCard, 'id'> } | { refuse: string }> } | null;
  targets?: { preview: () => Promise<{ card: Omit<CoachCard, 'id'> } | { refuse: string }> } | null;
  duration?: { target: number; preview: () => Promise<{ card: Omit<CoachCard, 'id'> } | { refuse: string }> } | null;
  /** 시작 후에는 세션과 연결된 남은 운동 변경만 허용한다 */
  started: boolean;
  checkedIn: boolean;
  /** 오늘 만든 판의 운동(없으면 빈 목록) */
  rows: { id: string; title: string }[];
  /** 양을 늘릴 수 없는 까닭(몸 신호 · 통증 확인 전 · 멈춘 계획) — 없으면 null */
  harderBlock: string | null;
  /** 만 16세 미만 — 양을 늘리지 않는다 */
  young: boolean;
  /**
   * 이 마디의 건강정보 동의 — 거절 글(모델에게 가는 글)이 몸 상태 · 통증 까닭을 말할지 정한다. 없으면(false) 막기는 그대로 두고 까닭 없이 알린다
   * (몸에 안 맞는 운동 · 양 늘리기 막힘 — harderBlock 글도 싣지 않는다)
   */
  health: boolean;
  /** 이 마디의 언어 — 카드 글만 그 언어로(lib/coach/card-copy.ts). 없으면 한국어. 서버 도구(lib/coach/tools.ts)는 마디 언어를 먼저 쓴다 */
  locale?: CoachLocale;
  /** 오늘 더할 수 있는 후보(오늘 장비 · 몸 상태로 앱이 고른 것) — 처음 부를 때만 읽는다 */
  picker: () => Promise<TodayPick[]>;
};

/**
 * 거절 글(모델에게 가는 글 — 앱 화면에 보이지 않는다). 건강 동의가 없으면 몸 상태 · 통증 · 재활 같은 까닭을 싣지 않는다(2026-12-11 동의 감사 —
 * 도구 결과는 모델에 간다). 성장기는 나이 띠만 말하고 기준 나이(만 16세)는 싣지 않는다 — 기준을 말하면 나이를 더 좁혀 알린다.
 */
const YOUTH_NO_HARDER = '성장기라 앱이 운동량을 늘리지 않아요.';
const HARDER_BLOCKED = '오늘은 앱이 운동량을 늘리지 않는 날이에요(까닭은 앱 화면에서 확인).';
const notToday = (title: string, health: boolean) => `${withJosa(title, '은/는')} ${health ? '오늘 몸 상태에는' : '오늘은'} 권하지 않아요.`;

/** 이름 맞추기 — 띄어쓰기 · 대소문자 무시. 꼭 같은 것 먼저, 아니면 하나만 걸리는 일부 */
export const norm = (t: string) => t.replace(/\s+/g, '').toLowerCase();
export function byName<T extends { title: string }>(items: readonly T[], name: string | null): T | null {
  if (!name) return null;
  const n = norm(name);
  const exact = items.find((i) => norm(i.title) === n);
  if (exact) return exact;
  const some = items.filter((i) => norm(i.title).includes(n) || n.includes(norm(i.title)));
  return some.length === 1 ? some[0] : null;
}

/** 오늘 운동 바꾸기 카드 — 확인을 통과한 것만. 실행은 선수가 누를 때(app/actions/coach-chat.ts applyCoachCard → lib/coach/card-ops.ts) */
export async function proposeToday(w: TodayWork | undefined, input: Record<string, unknown>): Promise<{ card: Omit<CoachCard, 'id'> } | { refuse: string }> {
  if (!w) return { refuse: '지금은 오늘 운동을 바꿀 수 없어요.' };
  if (w.started && !(w.live && w.compound && input.kind === 'compound')) return { refuse: '오늘 운동을 이미 시작해서 여기서는 못 바꿔요. 운동 화면에서 바꿔 주세요.' };
  if (!w.checkedIn) return { refuse: '오늘 체크인을 먼저 해야 운동을 짤 수 있어요.' };
  const L = cardCopyOf(w.locale);
  const card = (title: string, lines: string[], args: Record<string, unknown>) => ({ card: { tool: 'change_today', title, lines, cta: L.cta.apply, args } });
  const remake = L.today.remakeLine;
  const k = input.kind;
  if (k === 'compound') {
    if (!w.health) return { refuse: '건강정보 동의가 필요해요.' };
    if (!w.compound) return { refuse: '함께 바꿀 운동과 목표를 확인해 주세요.' };
    return w.compound.preview();
  }
  if (k === 'targets') {
    if (!w.health) return { refuse: '건강정보 동의가 필요해요.' };
    if (!w.targets) return { refuse: '오늘 운동 중 한 종목과 바꿀 목표를 확인해 주세요.' };
    return w.targets.preview();
  }
  if (k === 'duration') {
    if (!w.health) return { refuse: '건강정보 동의가 필요해요.' };
    if (!w.duration || w.duration.target !== input.minutes) return { refuse: '오늘 운동을 몇 분으로 바꿀지 확인해 주세요.' };
    return w.duration.preview();
  }
  if (k === 'lighter') return card(L.today.lighterTitle, [L.today.lighterLine, remake], { kind: 'lighter' });
  if (k === 'harder') {
    if (w.young) return { refuse: YOUTH_NO_HARDER };
    if (w.harderBlock) return { refuse: w.health ? `오늘은 늘리지 않아요: ${w.harderBlock}` : HARDER_BLOCKED };
    return card(L.today.harderTitle, [L.today.harderLine, L.today.harderKeepLine, remake], { kind: 'harder' });
  }
  if (k === 'focus') {
    const f = GOAL_FOCUSES.find((x) => x.label === input.focus || x.key === input.focus);
    if (!f) return { refuse: '부위는 하체 · 상체 · 상체 밀기 · 상체 당기기 중 하나예요.' };
    return card(L.today.focusTitle(L.labels.focus[f.key]), [L.today.focusLine, remake], { kind: 'focus', focus: f.key });
  }
  if (k === 'workout') {
    const kind = WORKOUT_KINDS.find((x) => x.name === input.workout);
    if (!kind) return { refuse: '운동 종류는 파워 · 웨이트 · 회복 중 하나예요.' };
    /* 실행 값은 한국어 이름 그대로(앱 공통 표 · 서버가 다시 읽는다), 보이는 이름 · 설명만 그 언어로 */
    const shown = L.labels.workout[kind.name];
    return card(L.today.workoutTitle(shown.name), [shown.desc, remake], { kind: 'workout', workout: kind.name });
  }
  const out = k === 'remove' || k === 'swap' ? byName(w.rows, input.exercise as string | null) : null;
  if ((k === 'remove' || k === 'swap') && !out) return { refuse: '오늘 목록에서 그 운동을 못 찾았어요. 목록에 있는 이름 그대로 주세요.' };
  if (k === 'remove') return card(L.today.removeTitle(out!.title), [L.today.removeLine], { kind: 'remove', id: out!.id });
  if (k !== 'add' && k !== 'swap') return { refuse: '바꿀 거리 모양이 틀렸어요.' };
  if (!w.rows.length) return { refuse: '오늘 운동을 먼저 만들어야 운동을 더하거나 바꿀 수 있어요.' };
  const want = byName((await w.picker()).filter((p) => !p.inPlan), (k === 'add' ? input.exercise : input.with) as string | null);
  if (!want) return { refuse: '오늘 더할 수 있는 후보에서 그 운동을 못 찾았어요(find_exercises 로 찾은 이름을 주세요).' };
  if (want.unsafe) return { refuse: notToday(want.title, w.health) };
  /* 운동 이름 · 처방 글은 앱 라이브러리 자료 그대로 */
  const rx = want.prescription ? [L.today.rxRow(want.title, want.prescription)] : [];
  return k === 'add'
    ? card(L.today.addTitle(want.title), rx, { kind: 'add', id: want.id })
    : card(L.today.swapTitle(out!.title, want.title), [L.today.swapLine(out!.title, want.title), ...rx], { kind: 'swap', out: out!.id, in: want.id });
}

/** 순수 확인 — change_today 는 오늘 판 · 후보가 필요해 서버(lib/coach/tools.ts proposeToday)가 한다 */
/** 서버가 DB 를 보고 확인하는 도구 — lib/coach/assist.ts ASSIST_PROPOSERS */
export const REPEAT_MAX = 12;
export const SERVER_TOOLS = ['memory', 'open_view', 'edit_pitch_log', 'undo_change', 'go_back', 'change_today', 'calendar', 'throw_plan', 'training_settings', 'armcare_today', 'program_day'] as const;
const PROPOSERS: Record<Exclude<(typeof WRITE_DEFS)[number]['name'], (typeof SERVER_TOOLS)[number]>, (ctx: ProposeCtx, input: Record<string, unknown>) => Proposed> = {
  change_week: proposeWeek,
  goal: proposeGoal,
  draft_pitch_log: proposeLog,
  open_screen: proposeOpen,
};

/** 바꾸기 도구 → 카드 또는 까닭(코치에게 돌려준다) */
export function propose(name: string, ctx: ProposeCtx, raw: unknown): Proposed {
  const fn = PROPOSERS[name as keyof typeof PROPOSERS];
  if (!fn) return { refuse: '모르는 도구예요.' };
  const input = parseToolInput(name, raw);
  if (!input) return { refuse: '입력 모양이 틀렸어요.' };
  return fn(ctx, input);
}

/** 카드 모음 — 같은 카드는 한 번, CARDS_MAX 까지. 받아들였으면 카드 id, 아니면 까닭 */
export function addCard(cards: CoachCard[], card: Omit<CoachCard, 'id'>, max: number): { id: string } | { refuse: string } {
  const key = JSON.stringify([card.tool, card.args ?? card.open]);
  if (cards.some((c) => JSON.stringify([c.tool, c.args ?? c.open]) === key)) return { refuse: '같은 카드가 이미 있어요.' };
  if (cards.length >= max) return { refuse: `카드는 한 답에 ${max}개까지예요.` };
  const id = `c${cards.length}`;
  cards.push({ id, ...card });
  return { id };
}

/* ───────────── 4단계 카드 글(순수 — 확인 재료는 서버가 읽어 넘긴다) ───────────── */

/**
 * 일정 이름 → 종류(read_calendar 와 같은 판정 — AI 는 이름 대신 종류로 일정을 가리킨다). 레슨 · 훈련은 영어 · 일본어 이름도 읽는다
 * (영어 · 일본어 선수가 적은 이름 · 앱이 그 언어로 붙인 이름 — card-copy.ts calendarDefaultName — 을 다시 찾아 바꾸고 지우게).
 * 경기만은 앱 전체가 다음 등판으로 읽는 판정(lib/calendar-event.ts isOutingTitle, 한국어 낱말 셋) 그대로다 — 여기서만 'Game'을 경기로 읽으면
 * 카드는 경기로 저장하는데 트레이닝 엔진은 등판으로 못 읽는다.
 */
const LESSON_TITLE = /레슨|lesson|レッスン/i;
const PRACTICE_TITLE = /훈련|연습|practice|training|練習|トレーニング/i;
export const calendarKindOf = (title: string): (typeof CALENDAR_KINDS)[number] =>
  isOutingTitle(title) ? '경기' : LESSON_TITLE.test(title) ? '레슨' : PRACTICE_TITLE.test(title) ? '훈련' : '기타';

const CAL_AHEAD = 180;
const shiftDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const inCalRange = (d: string, today: string) => d >= today && d <= shiftDay(today, CAL_AHEAD);

/** revision — 카드를 만든 그때의 일정(lib/coach/calendar-ops.ts). 누를 때 다르면 쓰지 않는다 */
type CalRow = { id: string; date: string; title: string; time: string | null; revision?: string };

/**
 * 달력 카드 — rows 는 그날(change · delete 의 date) 내 일정. 카드 제목에는 원래 일정 이름을 안 넣는다(이름은 AI 에게 안 보낸다 —
 * 도구 결과가 카드 제목을 돌려준다). 이름은 사용자만 보는 줄에. 일정 이름 · 시각은 자료 그대로, 종류 · 날짜만 그 언어로.
 */
export function calendarCard(input: Record<string, unknown>, today: string, rows: readonly CalRow[], locale?: CoachLocale, others: readonly CalRow[] = [], series: readonly CalRow[] = []): Proposed {
  const i = input as { kind: 'add' | 'change' | 'delete'; date: string; eventKind: (typeof CALENDAR_KINDS)[number]; title: string | null; time: string | null; newDate: string | null; repeat?: number | null; scope?: 'one' | 'following' | null };
  if (!inCalRange(i.date, today) || (i.newDate && !inCalRange(i.newDate, today))) return { refuse: `오늘부터 ${CAL_AHEAD}일 안의 날만 돼요.` };
  const L = cardCopyOf(locale);
  const kind = L.labels.calendarKind[i.eventKind];
  /* 옮기는 일정 자신은 빼고, 셋까지만 · 이른 시각부터(하루 종일이 먼저) */
  const clash = (mine?: string) => {
    const names = others.filter((r) => r.id !== mine).sort((x, y) => (x.time ?? '').localeCompare(y.time ?? '')).slice(0, 3).map((r) => `${r.time ? `${r.time} ` : ''}${r.title}`);
    return names.length ? [L.calendar.clashRow(names.join(' · '))] : [];
  };
  if (i.kind === 'add') {
    /* 이름이 없으면 앱이 붙인다 — 카드에 보이는 이름이 곧 달력에 남는 이름. 경기는 등판으로 읽히는 낱말이 한국어뿐이라 어느 언어든 '경기' */
    const title = (i.title ?? (i.eventKind === '경기' ? '경기' : L.labels.calendarDefaultName[i.eventKind])).trim();
    const clean = cleanEvent({ date: i.date, title, time: i.time }, today);
    if (!clean.ok) return { refuse: clean.error };
    if (calendarKindOf(title) !== i.eventKind)
      return { refuse: i.eventKind === '경기' ? "경기 · 등판 일정은 이름에 '경기' 또는 '등판'을 넣어 주세요." : `이름이 ${i.eventKind} 일정으로 안 읽혀요. 이름을 바꿔 주세요.` };
    if (scrubNames(title) !== title) return { refuse: '다른 기관 이름은 일정에 넣지 않아요.' };
    if (i.repeat != null && i.repeat !== 1) {
      if (i.repeat < 2 || i.repeat > REPEAT_MAX) return { refuse: `매주 되풀이는 한 번에 2~${REPEAT_MAX}번까지 넣을 수 있어요.` };
      const dates = Array.from({ length: i.repeat }, (_, k) => shiftDay(i.date, k * 7));
      if (!inCalRange(dates.at(-1)!, today)) return { refuse: `오늘부터 ${CAL_AHEAD}일 안의 날만 돼요.` };
      return {
        card: {
          tool: 'calendar',
          title: L.calendar.seriesAdd(L.day(i.date), kind, dates.length),
          lines: [L.calendar.nameRow(title, i.time), L.calendar.datesRow(dates.map(L.day).join(' · ')), ...(others.length ? [L.calendar.clashRow(others.slice(0, 3).map((r) => L.calendar.eventRow(L.day(r.date), r.title, r.time)).join(' · '))] : []), ...(i.eventKind === '경기' ? [L.calendar.outingLine] : [])],
          cta: L.cta.add,
          args: { kind: 'add_series', dates, title, time: i.time },
        },
      };
    }
    return {
      card: {
        tool: 'calendar',
        title: L.calendar.addTitle(L.day(i.date), kind),
        lines: [L.calendar.nameRow(title, i.time), ...clash(), ...(i.eventKind === '경기' ? [L.calendar.outingLine] : [])],
        cta: L.cta.add,
        args: { kind: 'add', date: i.date, title, time: i.time },
      },
    };
  }
  const same = rows.filter((r) => r.date === i.date && calendarKindOf(r.title) === i.eventKind);
  if (!same.length) return { refuse: '그날 그 종류의 내 일정을 못 찾았어요(팀 · 레슨 일정은 바꿀 수 없어요).' };
  if (same.length > 1) return { refuse: '그날 같은 종류 일정이 둘 이상이에요. 달력에서 직접 골라 주세요(open_screen calendar).' };
  const row = same[0];
  /* 매주 있는 일정 — 이름 · 시각 · 요일이 같은 앞날의 것. 범위를 말하지 않았으면 하나인지 모두인지 먼저 묻는다(짐작하지 않는다) */
  const alike = series.filter((r) => r.id !== row.id && r.title === row.title && r.time === row.time && (Date.parse(r.date) - Date.parse(row.date)) % (7 * 86_400_000) === 0 && r.date >= today);
  const rest = alike.filter((r) => r.date > row.date).sort((a, b) => a.date.localeCompare(b.date));
  if (alike.length && !i.scope) return { refuse: `같은 일정이 다른 주에도 ${alike.length}번 있다. 이번 것만인지 앞으로 모두인지 한 번만 묻고, 답을 들은 뒤 scope 를 넣어 다시 만든다.` };
  const stay = alike.length ? [L.calendar.othersStay(alike.length)] : [];
  if (i.scope === 'following' && rest.length) {
    const all = [row, ...rest];
    if (all.length > REPEAT_MAX * 2) return { refuse: `한 번에 ${REPEAT_MAX * 2}번까지만 바꿀 수 있어요. 달력에서 직접 골라 주세요(open_screen calendar).` };
    const items = all.map((r) => ({ id: r.id, revision: r.revision }));
    const dates = L.calendar.datesRow(all.map((r) => L.day(r.date)).join(' · '));
    if (i.kind === 'delete')
      return { card: { tool: 'calendar', title: L.calendar.seriesDelete(L.day(row.date), kind, all.length), lines: [L.calendar.nameRow(row.title, row.time), dates], cta: L.cta.delete, confirm: L.confirm.deleteSeries(all.length), args: { kind: 'delete_series', items } } };
    const by = Math.round((Date.parse(i.newDate ?? row.date) - Date.parse(row.date)) / 86_400_000);
    const to = { title: (i.title ?? row.title).trim(), time: i.time ?? row.time };
    if (!by && to.title === row.title && to.time === row.time) return { refuse: '바뀌는 게 없어요.' };
    const moved = all.map((r) => shiftDay(r.date, by));
    for (const date of moved) {
      const clean = cleanEvent({ date, ...to }, today);
      if (!clean.ok) return { refuse: clean.error };
      if (!inCalRange(date, today)) return { refuse: `오늘부터 ${CAL_AHEAD}일 안의 날만 돼요.` };
    }
    if (scrubNames(to.title) !== to.title) return { refuse: '다른 기관 이름은 일정에 넣지 않아요.' };
    return {
      card: {
        tool: 'calendar',
        title: L.calendar.seriesChange(L.day(row.date), kind, all.length),
        lines: [L.calendar.changeRow(L.calendar.eventRow(L.day(row.date), row.title, row.time), L.calendar.eventRow(L.day(moved[0]), to.title, to.time)), L.calendar.datesRow(moved.map(L.day).join(' · '))],
        cta: L.cta.change,
        confirm: L.confirm.changeSeries(all.length),
        args: { kind: 'change_series', items: items.map((x, k) => ({ ...x, date: moved[k] })), ...to },
      },
    };
  }
  if (i.kind === 'delete')
    return {
      card: {
        tool: 'calendar',
        title: L.calendar.deleteTitle(L.day(i.date), kind),
        lines: [L.calendar.nameRow(row.title, row.time), ...stay],
        cta: L.cta.delete,
        confirm: L.confirm.deleteEvent,
        args: { kind: 'delete', id: row.id, ...(row.revision ? { revision: row.revision } : {}) },
      },
    };
  const next = { date: i.newDate ?? row.date, title: (i.title ?? row.title).trim(), time: i.time ?? row.time };
  if (next.date === row.date && next.title === row.title && next.time === row.time) return { refuse: '바뀌는 게 없어요.' };
  const clean = cleanEvent(next, today);
  if (!clean.ok) return { refuse: clean.error };
  if (scrubNames(next.title) !== next.title) return { refuse: '다른 기관 이름은 일정에 넣지 않아요.' };
  const was = L.calendar.eventRow(L.day(row.date), row.title, row.time);
  const now = L.calendar.eventRow(L.day(next.date), next.title, next.time);
  return {
    card: {
      tool: 'calendar',
      title: L.calendar.changeTitle(L.day(i.date), kind),
      lines: [L.calendar.changeRow(was, now), ...stay, ...clash(row.id), ...(i.eventKind === '경기' || isOutingTitle(next.title) ? [L.calendar.outingLine] : [])],
      cta: L.cta.change,
      args: { kind: 'change', id: row.id, date: next.date, title: next.title, time: next.time, ...(row.revision ? { revision: row.revision } : {}) },
    },
  };
}

export function throwPlanCard(answer: unknown, checkedIn: boolean, locale?: CoachLocale): Proposed {
  const a = THROW_PLANS.find((p) => p === answer);
  if (!a) return { refuse: `등판 답은 ${THROW_PLANS.join(' · ')} 중 하나예요.` };
  if (!checkedIn) return { refuse: '오늘 체크인을 먼저 해야 등판 답이 저장돼요(open_screen checkin).' };
  const L = cardCopyOf(locale);
  /* 저장 값(args.answer)은 체크인 칩 글 그대로 — 보이는 이름만 그 언어로 */
  return { card: { tool: 'throw_plan', title: L.throwPlan.title(L.labels.throwPlan[a]), lines: [L.throwPlan.useLine], cta: L.cta.save, args: { answer: a } } };
}

/** 트레이닝 설정 카드 — owned 는 지금 가진 장비(한 번도 안 골랐으면 빈 목록). 장비 · 경력은 보이는 이름만 그 언어로(저장 값은 그대로) */
export function settingsCard(kind: 'level' | 'add_equipment' | 'remove_equipment', value: string, level: string | null, owned: readonly string[], locale?: CoachLocale): Proposed {
  const v = value.trim();
  const L = cardCopyOf(locale);
  const after = L.settings.nextLine;
  if (kind === 'level') {
    if (!TRAINING_LEVEL_NAMES.includes(v)) return { refuse: `경력은 ${TRAINING_LEVEL_NAMES.join(' · ')} 중 하나예요.` };
    if (v === level) return { refuse: '이미 그 경력이에요.' };
    /* 표에 없는 옛 경력 값은 저장된 글 그대로 보인다 */
    const shown = (n: string) => (L.labels.level as Record<string, string>)[n] ?? n;
    return { card: { tool: 'training_settings', title: L.settings.levelTitle(level ? shown(level) : L.labels.unknownLevel, shown(v)), lines: [after], cta: L.cta.change, args: { kind, value: v } } };
  }
  if (!(SELECTABLE_EQUIPMENT as readonly string[]).includes(v)) return { refuse: `장비는 ${SELECTABLE_EQUIPMENT.join(' · ')} 중 하나예요.` };
  /* 한 번도 안 고른 사람(빈 목록)은 앱이 모든 장비를 켠 채로 본다 — 하나만 더하면 나머지가 빠진다 */
  if (!owned.length) return { refuse: '가진 장비를 아직 안 골랐어요. 트레이닝 설정에서 한 번 골라 주세요(open_screen settings).' };
  const has = owned.includes(v);
  if (kind === 'add_equipment' ? has : !has) return { refuse: has ? '이미 가진 장비예요.' : '가진 장비에 없어요.' };
  const add = kind === 'add_equipment';
  const name = L.labels.equipment[v] ?? v;
  return {
    card: { tool: 'training_settings', title: add ? L.settings.addEquipmentTitle(name) : L.settings.removeEquipmentTitle(name), lines: [after], cta: add ? L.cta.add : L.cta.remove, args: { kind, value: v } },
  };
}

/** 장비 목록 바꾸기(실행할 때 지금 목록에 다시 건다) — 맨몸은 늘 */
export function nextEquipment(owned: readonly string[], kind: 'add_equipment' | 'remove_equipment', v: string): string[] {
  const rest = owned.filter((n) => n !== ALWAYS_OWNED && n !== v);
  return kind === 'add_equipment' ? [...rest, v] : rest;
}

export function armcareCard(checkedIn: boolean, locale?: CoachLocale): Proposed {
  if (!checkedIn) return { refuse: '오늘 체크인을 먼저 해야 암케어를 짤 수 있어요(open_screen checkin).' };
  const L = cardCopyOf(locale);
  return { card: { tool: 'open_screen', title: openLabelOf('armcare', locale), lines: [], cta: L.cta.open, open: { kind: 'screen', screen: 'armcare' } } };
}

/** 근력 프로그램 카드 — 이름은 프로그램 자료 그대로, 모르면(null) 그 언어의 '근력 프로그램' */
export function programCard(kind: 'skip' | 'stop', p: { id?: string; name: string | null; nextDay: number } | null, locale?: CoachLocale): Proposed {
  if (!p) return { refuse: '진행 중인 근력 프로그램이 없어요.' };
  const L = cardCopyOf(locale);
  const name = (p.name && (L.labels.programName[p.name] ?? p.name)) ?? L.program.fallbackName;
  /* 그 프로그램 인스턴스 · 그때의 일차에 묶는다(R2 C14) — 같은 키 · 같은 일차로 바뀐 새 프로그램을 건드리지 않게 */
  const bind = p.id ? { programId: p.id, day: p.nextDay } : { day: p.nextDay };
  if (kind === 'skip')
    return { card: { tool: 'program_day', title: L.program.skipTitle(name, p.nextDay), lines: [L.program.skipLine], cta: L.cta.skip, args: { kind, ...bind } } };
  return { card: { tool: 'program_day', title: L.program.stopTitle(name), lines: [L.program.keepLine], cta: L.cta.stop, confirm: L.confirm.stopProgram, args: { kind, ...bind } } };
}

/** 비서 카드 재료 — 서버(lib/coach/assist.ts proposeAssist)가 DB 에서 읽어 넘긴다. 확인 · 카드 글은 아래 순수 함수 */
export type AssistData = {
  /** calendar 바꾸기 · 지우기: 그날 내 일정 */
  rows?: readonly CalRow[];
  /** calendar 더하기 · 바꾸기: 들어갈 날에 이미 있는 내 일정 */
  /** 바꾸기 · 지우기: 앞날의 내 일정(매주 같은 것을 찾는다) */
  series?: readonly CalRow[];
  others?: readonly CalRow[];
  /** throw_plan · armcare_today: 오늘 체크인이 있나 */
  checkedIn?: boolean;
  /** training_settings: 지금 웨이트 경력 · 가진 장비 */
  level?: string | null;
  owned?: readonly string[];
  /** program_day: 진행 중인 근력 프로그램(이름을 모르면 null) */
  program?: { id?: string; name: string | null; nextDay: number } | null;
};

/** 비서 도구(4단계) 카드 — 거른 입력 + 서버가 읽은 재료 → 카드 또는 까닭. 언어는 카드 글에만 */
export function assistCard(tool: string, input: Record<string, unknown>, today: string, d: AssistData, locale?: CoachLocale): Proposed {
  switch (tool) {
    case 'calendar':
      return calendarCard(input, today, d.rows ?? [], locale, d.others ?? [], d.series ?? []);
    case 'throw_plan':
      return throwPlanCard(input.answer, d.checkedIn === true, locale);
    case 'training_settings':
      return settingsCard(input.kind as 'level' | 'add_equipment' | 'remove_equipment', String(input.value), d.level ?? null, d.owned ?? [], locale);
    case 'armcare_today':
      return armcareCard(d.checkedIn === true, locale);
    case 'program_day':
      return programCard(input.kind as 'skip' | 'stop', d.program ?? null, locale);
  }
  return { refuse: '모르는 도구예요.' };
}
