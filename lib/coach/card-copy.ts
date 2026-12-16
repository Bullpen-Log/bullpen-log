import { DEFAULT_COACH_LOCALE, isCoachLocale, type CoachLocale } from '@/lib/coach/locale';
import { withJosa } from '@/lib/korean';
import { COACH_CONDITIONING_MAX, WEEKDAY_LABELS, coachMinutes, slotLine } from '@/lib/coach/answers';
import { shortenedMinutes } from '@/lib/engine/shorten';
import type { DaySlot, SlotItem } from '@/lib/coach/week';
import type { ActLogType } from '@/lib/coach/act';
import type { GoalTrigger } from '@/lib/coach/goal';
import type { ThrowPlan, WorkoutKind } from '@/lib/checkin';
import type { GoalFocusKey, TrainingLevelName } from '@/lib/report/personalize';

/**
 * 코치 카드 글 — 언어마다(2026-12-11, docs/work-orders/coach-final-dec11.md 2 · 4절 · docs/designs/2026-12-10-coach-voice-localization.md 3절). 순수 파일.
 * 바꾸기 도구가 만드는 카드(lib/coach/tool-defs.ts)의 제목 · 미리보기 줄 · 단추 · 한 번 더 묻는 글은 코치가 하는 말이 아니라 앱이 쓴 글이다 —
 * 그 마디의 언어로 만들고, 한국어는 격식체로 쓴다(실제로 묻는 글만 ~요 — docs/designs/ui-direction-2026-10.md 0절). 저장된 카드는 만든 언어 · 글 그대로 보인다.
 * 바꾸지 않는 것: 실행 입력(args) · 여는 화면(open) — 서버가 카드를 누를 때 다시 읽는 값이라 언어와 상관없이 같다. 자료(운동 · 프로그램 · 장비 · 일정 이름,
 * 선수가 정한 목표, 처방 글)는 자료 그대로 싣는다. 앱의 다른 화면도 쓰는 공통 표(부위 · 운동 종류 · 등판 답 · 경력 · 이번 주 칸 글)는 한국어를 그대로 두고,
 * 여기에 카드 전용 복사본을 둔다(한국어 칸은 공통 표와 같은 글 — scripts/coach-card-l10n-selftest.mts 가 견준다).
 * 칸 이름 규칙(시험이 읽는다): 문장은 이름이 ~Line 이거나 errors 칸, 되묻는 글은 confirm 칸, 단추는 cta 칸, 나머지는 제목 · 이름 · 자료 줄.
 */

/** 달력 일정 종류(lib/coach/tool-defs.ts CALENDAR_KINDS 와 같은 값) */
export type CalendarKind = '경기' | '훈련' | '레슨' | '기타';

/** 이번 주 칸 글의 낱말(카드 줄 전용 — 코치 탭 · AI 맥락의 slotLine 은 그대로) */
export type SlotCopy = {
  workout: string;
  conditioning: string;
  minutes: (m: number) => string;
  /** 운동 칸 한 덩이(이름 + 시간) */
  trainItem: (name: string, time: string) => string;
  light: string;
  heavyLower: string;
  program: string;
  armcare: string;
  recoveryArmcare: string;
  mechanics: string;
  game: string;
  team: string;
  lesson: string;
  rest: string;
};

export type CardCopy = {
  /** 날짜 — 카드는 저장돼 나중에 보이므로 '오늘' 대신 날짜 */
  day: (date: string) => string;
  /** 단추(짧게) */
  cta: { edit: string; undo: string; back: string; apply: string; open: string; openDraft: string; set: string; delete: string; remove: string; add: string; change: string; save: string; make: string; skip: string; stop: string };
  /** 되돌리기 어려운 카드에서 앱이 한 번 더 묻는 글 — 실제 질문 */
  confirm: { deleteSeries: (n: number) => string; changeSeries: (n: number) => string; deleteEvent: string; stopProgram: string; dropGoal: string; fewerThanMeasured: (measured: number) => string };
  week: {
    minutesTitle: (date: string, minutes: number) => string;
    skipTitle: (date: string) => string;
    moveTitle: (from: string, to: string) => string;
    busyTitle: string;
    /** 바뀌는 날 한 줄(전 → 후) */
    slotRow: (date: string, before: string, after: string) => string;
    remakeTodayLine: string;
    clearTodayLine: string;
  };
  slot: SlotCopy;
  goal: { dropTitle: string; setTitle: (what: string) => string; askLine: (date: string, trigger: string | null) => string; dropWhat: (what: string) => string; dropCheck: (date: string) => string };
  log: { title: (date: string, type: string, count: number | null) => string; reviewLine: string };
  /** 투구 기록 고치기 · 되돌리기 · 화면 열기(COACH-V2-1216) */
  record: {
    editTitle: (record: string) => string;
    undoTitle: (record: string) => string;
    countLabel: string;
    typeLabel: string;
    effortLabel: string;
    keepLine: string;
    ratingLostLine: string;
    measuredLine: (measured: number) => string;
    openTitle: (view: string, name: string | null) => string;
    savedRow: (record: string, time: string) => string;
    backTitle: string;
  };
  today: {
    remakeLine: string;
    lighterTitle: string;
    lighterLine: string;
    harderTitle: string;
    harderLine: string;
    harderKeepLine: string;
    focusTitle: (focus: string) => string;
    focusLine: string;
    workoutTitle: (kind: string) => string;
    removeTitle: (title: string) => string;
    removeLine: string;
    addTitle: (title: string) => string;
    swapTitle: (out: string, into: string) => string;
    swapLine: (out: string, into: string) => string;
    rxRow: (title: string, rx: string) => string;
  };
  calendar: {
    addTitle: (date: string, kind: string) => string;
    deleteTitle: (date: string, kind: string) => string;
    changeTitle: (date: string, kind: string) => string;
    nameRow: (title: string, time: string | null) => string;
    eventRow: (date: string, title: string, time: string | null) => string;
    changeRow: (was: string, now: string) => string;
    outingLine: string;
    /** 실행한 뒤의 한 줄 · 되돌리기 카드의 칸 이름 · 일정이 없는 쪽 */
    addedLine: (event: string) => string;
    changedLine: (event: string) => string;
    deletedLine: (event: string) => string;
    undoneLine: string;
    label: string;
    noEvent: string;
    /** 그날 이미 있는 내 일정 — 누르기 전에 겹치는지 보이게 */
    clashRow: (events: string) => string;
    /** 매주 되풀이하는 일정 — 날을 모두 보인다 */
    seriesAdd: (date: string, kind: string, n: number) => string;
    seriesDelete: (date: string, kind: string, n: number) => string;
    seriesChange: (date: string, kind: string, n: number) => string;
    datesRow: (dates: string) => string;
    othersStay: (n: number) => string;
    seriesText: (title: string, time: string | null, n: number) => string;
  };
  throwPlan: { title: (answer: string) => string; useLine: string };
  settings: { levelTitle: (from: string, to: string) => string; addEquipmentTitle: (name: string) => string; removeEquipmentTitle: (name: string) => string; nextLine: string };
  armcare: { title: string; buildLine: string };
  /** 기억(lib/coach/memory-tools.ts) */
  memory: { label: string; none: string; addTitle: string; forgetTitle: string; whereLine: string; scopeLine: string; forgetConfirm: string; savedLine: string; forgotLine: string };
  /** 그 밖의 바꾸기의 영수증 · 되돌리기(lib/coach/state-ops.ts) */
  state: {
    names: Record<'level' | 'equipment' | 'goal' | 'throw_plan' | 'program' | 'today' | 'week', string>;
    level: string; goal: string; today: string; week: string; volume: string; kind: string; more: string; auto: string; none: string; notAnswered: string; ended: string;
    owned: string; notOwned: string; included: string; notIncluded: string; hiddenExercise: string; current: string; earlier: string;
    volumes: Record<'normal' | 'lighter' | 'harder', string>;
    throwPlan: (day: string) => string;
    session: (n: number) => string;
    items: (n: number) => string;
    earlierList: (n: number) => string;
    changedLine: (changes: string) => string;
    undoneLine: (changes: string) => string;
  };
  program: { skipTitle: (name: string, n: number) => string; skipLine: string; stopTitle: (name: string) => string; keepLine: string; fallbackName: string };
  /** 정해진 값의 보이는 이름 — 저장 · 실행 값은 한국어 그대로(args), 보일 때만 이 이름 */
  labels: {
    focus: Record<GoalFocusKey, string>;
    workout: Record<WorkoutKind, { name: string; desc: string }>;
    level: Record<TrainingLevelName, string>;
    unknownLevel: string;
    /** 장비 이름(저장 값은 한국어) — 한국어는 그대로라 빈 표 */
    equipment: Readonly<Record<string, string>>;
    /** 근력 프로그램 이름(저장 값은 한국어 이름) — 모르는 이름은 그대로 */
    programName: Readonly<Record<string, string>>;
    throwPlan: Record<ThrowPlan, string>;
    logType: Record<ActLogType, string>;
    trigger: Record<GoalTrigger, string>;
    calendarKind: Record<CalendarKind, string>;
    /**
     * 이름 없이 더하는 일정에 앱이 붙여 저장하는 이름(카드에 보이는 이름 = 달력에 남는 이름). 경기는 없다 — 앱이 다음 등판으로 읽는
     * 낱말(lib/calendar-event.ts OUTING_TITLE_WORDS)이 한국어뿐이라 어느 언어든 '경기'로 저장한다(lib/coach/tool-defs.ts calendarCard).
     * 저장한 이름이 다시 같은 종류로 읽혀야 한다(tool-defs.ts calendarKindOf).
     */
    calendarDefaultName: Record<Exclude<CalendarKind, '경기'>, string>;
  };
  /** 카드를 눌렀을 때 서버가 돌려주는 오류(lib/coach/assist.ts applyAssist) */
  errors: { cannotRun: string; unavailable: string; pastDay: string; eventMissing: string; pickEquipment: string };
};

/** 월요일 0 ~ 일요일 6 — lib/coach/week.ts weekdayOf 와 같은 셈(그 파일의 의존을 끌어오지 않게 여기서 센다) */
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
const monthOf = (date: string) => Number(date.slice(5, 7));
const dateOf = (date: string) => Number(date.slice(8, 10));
const EN_WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const EN_MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const JA_WEEKDAY = ['月', '火', '水', '木', '金', '土', '日'] as const;
const at = (time: string | null) => (time ? ` ${time}` : '');

const KO: CardCopy = {
  day: (d) => `${monthOf(d)}월 ${dateOf(d)}일(${WEEKDAY_LABELS[weekday(d)]})`,
  cta: { edit: '수정하기', undo: '되돌리기', back: '돌아가기', apply: '적용', open: '열기', openDraft: '초안 열기', set: '정하기', delete: '지우기', remove: '빼기', add: '더하기', change: '바꾸기', save: '저장', make: '만들기', skip: '건너뛰기', stop: '그만두기' },
  confirm: { deleteSeries: (n) => `일정 ${n}개를 모두 지울까요?`, changeSeries: (n) => `일정 ${n}개를 모두 바꿀까요?`, deleteEvent: '이 일정을 지울까요?', stopProgram: '근력 프로그램을 그만둘까요?', dropGoal: '이 목표를 지울까요?', fewerThanMeasured: (n) => `이 기록에 이어진 구속 측정은 ${n}구입니다. 더 적은 수로 고칠까요?` },
  week: {
    minutesTitle: (d, m) => `${d} 운동을 ${m}분으로`,
    skipTitle: (d) => `${d} 운동 쉬기`,
    moveTitle: (from, to) => `${from} 운동을 ${to}에 하기`,
    busyTitle: '이번 주 운동 날 하나 줄이기',
    slotRow: (d, before, after) => `${d}: ${before} → ${after}`,
    remakeTodayLine: '오늘 운동을 이대로 다시 짭니다(만든 목록이 있으면 바뀝니다)',
    clearTodayLine: '오늘 만든 운동 목록은 지웁니다',
  },
  slot: {
    workout: '운동',
    conditioning: '컨디셔닝',
    minutes: (m) => `${m}분`,
    trainItem: (name, time) => `${name} ${time}`,
    light: '가볍게',
    heavyLower: '하체 무겁게',
    program: '프로그램',
    armcare: '암케어',
    recoveryArmcare: '회복 암케어',
    mechanics: '메커니즘 드릴',
    game: '경기',
    team: '팀 훈련',
    lesson: '레슨',
    rest: '쉬기',
  },
  goal: {
    dropTitle: '정한 목표 지우기',
    setTitle: (what) => `목표 정하기: ${what}`,
    askLine: (d, trigger) => `${d}${trigger ? ` ${trigger}` : ''}에 어땠는지 코치가 묻습니다`,
    dropWhat: (what) => `지울 목표: ${what}`,
    dropCheck: (d) => `확인할 날: ${d}`,
  },
  log: { title: (d, type, count) => `투구 기록 초안: ${d} ${type}${count ? ` ${count}구` : ''}`, reviewLine: '눌러서 확인한 뒤 저장해 주십시오' },
  record: {
    editTitle: (r) => `${r} 고치기`,
    undoTitle: (r) => `${r} 되돌리기`,
    countLabel: '투구 수',
    typeLabel: '종류',
    effortLabel: '강도',
    keepLine: '다른 값은 바꾸지 않습니다',
    ratingLostLine: '이 종류에는 없는 만족도와 느낌 표시는 지워집니다. 나머지는 그대로입니다',
    measuredLine: (n) => `이 기록에 이어진 구속 측정은 ${n}구입니다`,
    openTitle: (view, name) => (name ? `${view}: ${name}` : view),
    savedRow: (r, time) => `${r} · ${time}에 남김`,
    backTitle: '원래 보던 화면',
  },
  today: {
    remakeLine: '오늘 운동을 다시 짭니다(목록이 조금 바뀔 수 있습니다)',
    lighterTitle: '오늘 운동 가볍게',
    lighterLine: '본운동을 한 세트씩 줄이고 무게는 올리지 않습니다',
    harderTitle: '오늘 운동 양 늘리기',
    harderLine: '본운동을 한 세트씩 늘립니다(다섯 세트까지)',
    harderKeepLine: '오늘 빠진 운동과 강도 상한은 그대로입니다',
    focusTitle: (f) => `오늘 운동을 ${f} 위주로`,
    focusLine: '오늘 고른 부위로 다시 짭니다(몸 상태가 우선입니다)',
    workoutTitle: (k) => `오늘 운동 종류: ${k}`,
    removeTitle: (t) => `${t} 빼기`,
    removeLine: '오늘 목록에서 뺍니다(이미 한 표시도 지웁니다)',
    addTitle: (t) => `${t} 더하기`,
    swapTitle: (out, into) => `${out} → ${into}`,
    swapLine: (out, into) => `${withJosa(out, '을/를')} 빼고 ${withJosa(into, '을/를')} 넣습니다`,
    rxRow: (t, rx) => `${t}: ${rx}`,
  },
  calendar: {
    addTitle: (d, k) => `${d} ${k} 일정 더하기`,
    deleteTitle: (d, k) => `${d} ${k} 일정 지우기`,
    changeTitle: (d, k) => `${d} ${k} 일정 바꾸기`,
    nameRow: (t, time) => `이름: ${t}${time ? ` · ${time}` : ''}`,
    eventRow: (d, t, time) => `${d} ${t}${at(time)}`,
    changeRow: (was, now) => `${was} → ${now}`,
    outingLine: '경기 · 등판 일정은 이번 주 일정과 투구 계획에 반영됩니다',
    addedLine: (e) => `${e} 일정을 추가했습니다.`,
    changedLine: (e) => `${e} 일정으로 바꿨습니다.`,
    deletedLine: (e) => `${e} 일정을 지웠습니다.`,
    undoneLine: '일정을 되돌렸습니다.',
    label: '일정',
    noEvent: '없음',
    clashRow: (e) => `그날 이미 있는 일정: ${e}`,
    seriesAdd: (d, k, n) => `${d}부터 매주 ${k} 일정 ${n}번 더하기`,
    seriesDelete: (d, k, n) => `${d}부터 ${k} 일정 ${n}번 모두 지우기`,
    seriesChange: (d, k, n) => `${d}부터 ${k} 일정 ${n}번 모두 바꾸기`,
    datesRow: (d) => `날짜: ${d}`,
    othersStay: (n) => `다른 주의 같은 일정 ${n}번은 그대로 둡니다`,
    seriesText: (t, time, n) => `${t}${time ? ` ${time}` : ''} · ${n}번`,
  },
  throwPlan: { title: (a) => `오늘 등판 답: ${a}`, useLine: '오늘 운동과 투구 계획에 이 답이 반영됩니다' },
  settings: {
    levelTitle: (from, to) => `웨이트 경력: ${from} → ${to}`,
    addEquipmentTitle: (n) => `가진 장비 더하기: ${n}`,
    removeEquipmentTitle: (n) => `가진 장비 빼기: ${n}`,
    nextLine: '다음에 만드는 운동부터 바뀝니다(오늘 만든 목록은 그대로입니다)',
  },
  memory: { label: '기억', none: '없음', addTitle: '기억에 저장', forgetTitle: '기억에서 지우기', whereLine: '이 글만 저장합니다. 코치 설정에서 언제든 고치거나 지울 수 있습니다.', scopeLine: '기억에서만 지웁니다. 대화에 적힌 말과 운동·투구 기록은 그대로 남습니다.', forgetConfirm: '이 기억을 지울까요?', savedLine: '기억에 저장했습니다.', forgotLine: '기억에서 지웠습니다.' },
  state: {
    names: { level: '웨이트 경력', equipment: '가진 장비', goal: '목표', throw_plan: '등판 계획', program: '근력 프로그램', today: '오늘 운동', week: '주간 계획' },
    level: '웨이트 경력', goal: '목표', today: '운동 목록', week: '주간 계획', volume: '운동량', kind: '운동 종류', more: '전체 목록', auto: '자동', none: '없음', notAnswered: '답하지 않음', ended: '종료',
    owned: '있음', notOwned: '없음', included: '포함', notIncluded: '제외', hiddenExercise: '숨긴 운동', current: '지금 계획', earlier: '이전 계획',
    volumes: { normal: '기본', lighter: '가볍게', harder: '늘림' },
    throwPlan: (d) => `${d} 등판 계획`,
    session: (n) => `${n}번째 세션`,
    items: (n) => `운동 ${n}개`,
    earlierList: (n) => `이전 목록 ${n}개`,
    changedLine: (c) => `${c} · 변경했습니다.`,
    undoneLine: (c) => `${c} · 되돌렸습니다.`,
  },
  armcare: { title: '오늘 암케어 루틴 만들기', buildLine: '오늘 몸 상태에 맞춰 짭니다(이미 있으면 새로 짭니다)' },
  program: {
    skipTitle: (name, n) => `${name} ${n}번째 세션 건너뛰기`,
    skipLine: '건너뛴 세션으로 세고 다음 세션으로 넘어갑니다',
    stopTitle: (name) => `${name} 그만두기`,
    keepLine: '지금까지의 기록은 남습니다',
    fallbackName: '근력 프로그램',
  },
  labels: {
    focus: { lower: '하체', upper: '상체', upperPush: '상체 밀기', upperPull: '상체 당기기' },
    workout: {
      파워: { name: '파워', desc: '점프·메디신볼처럼 빠르게 힘 쓰기' },
      웨이트: { name: '웨이트', desc: '무게를 들어 근력 기르기' },
      회복: { name: '회복', desc: '가동성·보강 위주로 가볍게' },
    },
    level: { 입문: '입문', 초급: '초급', 중급: '중급', 상급: '상급' },
    unknownLevel: '모름',
    equipment: { '맨몸': '맨몸', '밴드': '밴드', 'TRX': 'TRX', '철봉': '철봉', '덤벨': '덤벨', '바벨': '바벨', '원판': '원판', '케틀벨': '케틀벨', '메디신볼': '메디신볼', '플라이오볼': '플라이오볼', '짐볼': '짐볼', '워터볼': '워터볼', '워터백': '워터백', '케이블': '케이블', '머신': '머신', '벤치': '벤치', '박스': '박스', '스텝박스': '스텝박스', '보수볼': '보수볼', '트랩바': '트랩바', '랜드마인 거치대': '랜드마인 거치대', '슬라이더': '슬라이더' },
    programName: { '스트렝스 파운데이션': '스트렝스 파운데이션', '스트렝스 빌드업': '스트렝스 빌드업', '스트렝스 웨이브': '스트렝스 웨이브', '파워 스퍼트': '파워 스퍼트', '파워 블라스트': '파워 블라스트' },
    throwPlan: { '오늘 등판': '오늘 등판', '오늘 불펜': '오늘 불펜', '내일 등판': '내일 등판', '2~3일 뒤': '2~3일 뒤', '4일 이상 뒤': '4일 이상 뒤', 없음: '없음' },
    logType: { 캐치볼: '캐치볼', 불펜: '불펜', 라이브: '라이브', 경기: '경기' },
    trigger: { 불펜: '불펜', 라이브: '라이브', 경기: '경기' },
    calendarKind: { 경기: '경기', 훈련: '훈련', 레슨: '레슨', 기타: '기타' },
    calendarDefaultName: { 훈련: '훈련', 레슨: '레슨', 기타: '기타' },
  },
  errors: {
    cannotRun: '이 카드는 실행할 수 없습니다.',
    unavailable: '지금은 사용할 수 없는 기능입니다.',
    pastDay: '지난 날입니다. 코치에게 다시 말해 주십시오.',
    eventMissing: '그 일정을 찾지 못했습니다. 달력에서 지웠는지 확인해 주십시오.',
    pickEquipment: '트레이닝 설정에서 가진 장비를 먼저 골라 주십시오.',
  },
};

const EN: CardCopy = {
  day: (d) => `${EN_WEEKDAY[weekday(d)]}, ${EN_MONTH[monthOf(d) - 1]} ${dateOf(d)}`,
  cta: { edit: 'Update', undo: 'Restore', back: 'Go back', apply: 'Apply', open: 'Open', openDraft: 'Open draft', set: 'Set', delete: 'Delete', remove: 'Remove', add: 'Add', change: 'Change', save: 'Save', make: 'Create', skip: 'Skip', stop: 'Stop' },
  confirm: { deleteSeries: (n) => `Delete all ${n} events?`, changeSeries: (n) => `Change all ${n} events?`, deleteEvent: 'Delete this event?', stopProgram: 'Stop this strength program?', dropGoal: 'Remove this goal?', fewerThanMeasured: (n) => `${n} measured ${n === 1 ? 'pitch is' : 'pitches are'} linked to this record. Change it to fewer?` },
  week: {
    minutesTitle: (d, m) => `Set workout on ${d} to ${m} min`,
    skipTitle: (d) => `Skip workout on ${d}`,
    moveTitle: (from, to) => `Move workout from ${from} to ${to}`,
    busyTitle: 'Drop one workout day this week',
    slotRow: (d, before, after) => `${d}: ${before} → ${after}`,
    remakeTodayLine: 'Today’s workout will be rebuilt to match (an existing list will change)',
    clearTodayLine: 'Today’s workout list will be cleared',
  },
  slot: {
    workout: 'Workout',
    conditioning: 'Conditioning',
    minutes: (m) => `${m} min`,
    trainItem: (name, time) => `${name} ${time}`,
    light: 'light',
    heavyLower: 'heavy lower body',
    program: 'Program',
    armcare: 'Arm care',
    recoveryArmcare: 'Recovery arm care',
    mechanics: 'Mechanics drills',
    game: 'Game',
    team: 'Team practice',
    lesson: 'Lesson',
    rest: 'Rest',
  },
  goal: {
    dropTitle: 'Remove your goal',
    setTitle: (what) => `Set goal: ${what}`,
    askLine: (d, trigger) => (trigger ? `Your coach will ask how your ${trigger} went on ${d}` : `Your coach will ask how it went on ${d}`),
    dropWhat: (what) => `Goal to remove: ${what}`,
    dropCheck: (d) => `Check date: ${d}`,
  },
  log: {
    title: (d, type, count) => `Pitch log draft: ${d} · ${type}${count ? ` · ${count} ${count === 1 ? 'pitch' : 'pitches'}` : ''}`,
    reviewLine: 'Tap to review it, then save',
  },
  record: {
    editTitle: (r) => `Edit ${r}`,
    undoTitle: (r) => `Restore ${r}`,
    countLabel: 'Pitches',
    typeLabel: 'Type',
    effortLabel: 'Effort',
    keepLine: 'Nothing else will change.',
    ratingLostLine: 'This type has no satisfaction rating, so the rating and cues will be removed. The rest stays.',
    measuredLine: (n) => `${n} measured ${n === 1 ? 'pitch is' : 'pitches are'} linked to this record.`,
    openTitle: (view, name) => (name ? `${view}: ${name}` : view),
    savedRow: (r, time) => `${r} · saved at ${time}`,
    backTitle: 'Where you were',
  },
  today: {
    remakeLine: 'Today’s workout will be rebuilt (the list may change a little)',
    lighterTitle: 'Lighten today’s workout',
    lighterLine: 'One fewer set for each main lift, with no weight increases',
    harderTitle: 'Add volume to today’s workout',
    harderLine: 'One more set for each main lift (up to five sets)',
    harderKeepLine: 'Skipped exercises and intensity limits stay the same',
    focusTitle: (f) => `Focus today’s workout on ${f}`,
    focusLine: 'Rebuilt around the area you chose (your condition comes first)',
    workoutTitle: (k) => `Today’s workout type: ${k}`,
    removeTitle: (t) => `Remove ${t}`,
    removeLine: 'Removed from today’s list (any done mark is cleared too)',
    addTitle: (t) => `Add ${t}`,
    swapTitle: (out, into) => `${out} → ${into}`,
    swapLine: (out, into) => `Removes ${out} and adds ${into}`,
    rxRow: (t, rx) => `${t}: ${rx}`,
  },
  calendar: {
    addTitle: (d, k) => `Add ${k} on ${d}`,
    deleteTitle: (d, k) => `Delete ${k} on ${d}`,
    changeTitle: (d, k) => `Change ${k} on ${d}`,
    nameRow: (t, time) => `Name: ${t}${time ? ` · ${time}` : ''}`,
    eventRow: (d, t, time) => `${d}${at(time)} · ${t}`,
    changeRow: (was, now) => `${was} → ${now}`,
    outingLine: 'Games and starts feed into this week’s plan and your pitching plan',
    addedLine: (e) => `Added to your calendar: ${e}`,
    changedLine: (e) => `Event updated: ${e}`,
    deletedLine: (e) => `Event deleted: ${e}`,
    undoneLine: 'The event is back as it was.',
    label: 'Event',
    noEvent: 'None',
    clashRow: (e) => `Already on that day: ${e}`,
    seriesAdd: (d, k, n) => `Add a weekly ${k} from ${d}, ${n} times`,
    seriesDelete: (d, k, n) => `Delete all ${n} weekly ${k} events from ${d}`,
    seriesChange: (d, k, n) => `Change all ${n} weekly ${k} events from ${d}`,
    datesRow: (d) => `Dates: ${d}`,
    othersStay: (n) => `The same event in ${n} other ${n === 1 ? 'week' : 'weeks'} stays as it is`,
    seriesText: (t, time, n) => `${t}${time ? ` ${time}` : ''} · ${n} ${n === 1 ? 'event' : 'events'}`,
  },
  throwPlan: { title: (a) => `Outing plan: ${a}`, useLine: 'Today’s workout and pitching plan will use this answer' },
  settings: {
    levelTitle: (from, to) => `Lifting experience: ${from} → ${to}`,
    addEquipmentTitle: (n) => `Add equipment: ${n}`,
    removeEquipmentTitle: (n) => `Remove equipment: ${n}`,
    nextLine: 'Applies from the next workout you build (today’s list stays as is)',
  },
  memory: { label: 'Memory', none: 'None', addTitle: 'Save to memory', forgetTitle: 'Delete from memory', whereLine: 'Only this text is saved. You can edit or delete it anytime in Coach settings.', scopeLine: 'This only removes the memory. Your chat messages and training or pitching records stay.', forgetConfirm: 'Delete this memory?', savedLine: 'Saved to memory.', forgotLine: 'Deleted from memory.' },
  state: {
    names: { level: 'lifting experience', equipment: 'equipment', goal: 'goal', throw_plan: 'outing plan', program: 'strength program', today: 'today’s workout', week: 'weekly plan' },
    level: 'Lifting experience', goal: 'Goal', today: 'Workout list', week: 'Weekly plan', volume: 'Volume', kind: 'Workout type', more: 'Full list', auto: 'Automatic', none: 'None', notAnswered: 'Not answered', ended: 'Ended',
    owned: 'Have it', notOwned: 'Don’t have it', included: 'Included', notIncluded: 'Left out', hiddenExercise: 'Hidden exercise', current: 'Current plan', earlier: 'Earlier plan',
    volumes: { normal: 'Standard', lighter: 'Lighter', harder: 'More' },
    throwPlan: (d) => `Outing plan for ${d}`,
    session: (n) => `Session ${n}`,
    items: (n) => `${n} ${n === 1 ? 'exercise' : 'exercises'}`,
    earlierList: (n) => `Earlier list (${n})`,
    changedLine: (c) => `Updated. ${c}`,
    undoneLine: (c) => `Restored. ${c}`,
  },
  armcare: { title: 'Build today’s arm care routine', buildLine: 'Built around how you feel today (an existing routine will be rebuilt)' },
  program: {
    skipTitle: (name, n) => `Skip session ${n} of ${name}`,
    skipLine: 'Counted as skipped, then moves on to the next session',
    stopTitle: (name) => `Stop ${name}`,
    keepLine: 'Your records so far are kept',
    fallbackName: 'Strength program',
  },
  labels: {
    focus: { lower: 'lower body', upper: 'upper body', upperPush: 'upper-body push', upperPull: 'upper-body pull' },
    workout: {
      파워: { name: 'Power', desc: 'Fast, explosive work like jumps and med-ball throws' },
      웨이트: { name: 'Weights', desc: 'Lifting weights to build strength' },
      회복: { name: 'Recovery', desc: 'Light work focused on mobility and accessory exercises' },
    },
    level: { 입문: 'Just starting', 초급: 'Beginner', 중급: 'Intermediate', 상급: 'Advanced' },
    unknownLevel: 'Not set',
    equipment: { '맨몸': 'Bodyweight', '밴드': 'Band', 'TRX': 'TRX', '철봉': 'Pull-up bar', '덤벨': 'Dumbbells', '바벨': 'Barbell', '원판': 'Weight plates', '케틀벨': 'Kettlebell', '메디신볼': 'Medicine ball', '플라이오볼': 'Plyo ball', '짐볼': 'Stability ball', '워터볼': 'Water ball', '워터백': 'Water bag', '케이블': 'Cable machine', '머신': 'Weight machines', '벤치': 'Bench', '박스': 'Plyo box', '스텝박스': 'Step platform', '보수볼': 'BOSU ball', '트랩바': 'Trap bar', '랜드마인 거치대': 'Landmine attachment', '슬라이더': 'Sliders' },
    programName: { '스트렝스 파운데이션': 'Strength Foundation', '스트렝스 빌드업': 'Strength Build-Up', '스트렝스 웨이브': 'Strength Wave', '파워 스퍼트': 'Power Spurt', '파워 블라스트': 'Power Blast' },
    throwPlan: {
      '오늘 등판': 'Pitching in a game today',
      '오늘 불펜': 'Bullpen today',
      '내일 등판': 'Pitching in a game tomorrow',
      '2~3일 뒤': 'Pitching in 2–3 days',
      '4일 이상 뒤': 'Pitching in 4+ days',
      없음: 'None planned',
    },
    logType: { 캐치볼: 'Catch', 불펜: 'Bullpen', 라이브: 'Live BP', 경기: 'Game' },
    trigger: { 불펜: 'bullpen', 라이브: 'live BP', 경기: 'game' },
    calendarKind: { 경기: 'game', 훈련: 'practice', 레슨: 'lesson', 기타: 'event' },
    calendarDefaultName: { 훈련: 'Practice', 레슨: 'Lesson', 기타: 'Event' },
  },
  errors: {
    cannotRun: 'This card can’t be run.',
    unavailable: 'This feature isn’t available right now.',
    pastDay: 'That date has passed. Ask your coach again.',
    eventMissing: 'That event couldn’t be found. Check whether it was deleted from your calendar.',
    pickEquipment: 'Choose your equipment in Training settings first.',
  },
};

const JA: CardCopy = {
  day: (d) => `${monthOf(d)}月${dateOf(d)}日(${JA_WEEKDAY[weekday(d)]})`,
  cta: { edit: '修正する', undo: '元に戻す', back: '戻る', apply: '適用', open: '開く', openDraft: '下書きを開く', set: '決める', delete: '削除', remove: '外す', add: '追加', change: '変更', save: '保存', make: '作成', skip: 'スキップ', stop: 'やめる' },
  confirm: { deleteSeries: (n) => `${n}件の予定をすべて削除しますか？`, changeSeries: (n) => `${n}件の予定をすべて変更しますか？`, deleteEvent: 'この予定を削除しますか？', stopProgram: '筋力プログラムをやめますか？', dropGoal: 'この目標を削除しますか？', fewerThanMeasured: (n) => `この記録につながる球速測定は${n}球です。それより少なく直しますか？` },
  week: {
    minutesTitle: (d, m) => `${d}のトレーニングを${m}分にする`,
    skipTitle: (d) => `${d}のトレーニングを休む`,
    moveTitle: (from, to) => `${from}のトレーニングを${to}に移す`,
    busyTitle: '今週のトレーニング日を1日減らす',
    slotRow: (d, before, after) => `${d}：${before} → ${after}`,
    remakeTodayLine: '今日のトレーニングをこの予定に合わせて組み直します（作成済みのリストは変わります）',
    clearTodayLine: '今日作成したトレーニングのリストは削除されます',
  },
  slot: {
    workout: 'トレーニング',
    conditioning: 'コンディショニング',
    minutes: (m) => `${m}分`,
    trainItem: (name, time) => `${name}${time}`,
    light: '軽め',
    heavyLower: '下半身重め',
    program: 'プログラム',
    armcare: 'アームケア',
    recoveryArmcare: '回復アームケア',
    mechanics: 'メカニクスドリル',
    game: '試合',
    team: 'チーム練習',
    lesson: 'レッスン',
    rest: '休み',
  },
  goal: {
    dropTitle: '決めた目標を削除',
    setTitle: (what) => `目標を決める：${what}`,
    askLine: (d, trigger) => (trigger ? `${d}の${trigger}がどうだったか、コーチが確認します` : `${d}に、どうだったかをコーチが確認します`),
    dropWhat: (what) => `削除する目標：${what}`,
    dropCheck: (d) => `確認日：${d}`,
  },
  log: { title: (d, type, count) => `投球記録の下書き：${d} ${type}${count ? ` ${count}球` : ''}`, reviewLine: 'タップして内容を確認し、保存してください' },
  record: {
    editTitle: (r) => `${r}を修正`,
    undoTitle: (r) => `${r}を元に戻す`,
    countLabel: '投球数',
    typeLabel: '種類',
    effortLabel: '強度',
    keepLine: 'ほかの値は変わりません。',
    ratingLostLine: 'この種類には満足度がないため、満足度と感覚の記録は消えます。ほかはそのままです。',
    measuredLine: (n) => `この記録につながる球速測定は${n}球です。`,
    openTitle: (view, name) => (name ? `${view}：${name}` : view),
    savedRow: (r, time) => `${r}・${time}に保存`,
    backTitle: '元の画面',
  },
  today: {
    remakeLine: '今日のトレーニングを組み直します（リストが少し変わることがあります）',
    lighterTitle: '今日のトレーニングを軽めに',
    lighterLine: 'メイン種目を1セットずつ減らし、重量は上げません',
    harderTitle: '今日のトレーニングの量を増やす',
    harderLine: 'メイン種目を1セットずつ増やします（最大5セット）',
    harderKeepLine: '今日外した種目と強度の上限はそのままです',
    focusTitle: (f) => `今日のトレーニングを${f}中心に`,
    focusLine: '選んだ部位を中心に組み直します（体の状態を優先します）',
    workoutTitle: (k) => `今日のトレーニングの種類：${k}`,
    removeTitle: (t) => `${t}を外す`,
    removeLine: '今日のリストから外します（済みの印も消します）',
    addTitle: (t) => `${t}を追加`,
    swapTitle: (out, into) => `${out} → ${into}`,
    swapLine: (out, into) => `${out}を外して${into}を入れます`,
    rxRow: (t, rx) => `${t}：${rx}`,
  },
  calendar: {
    addTitle: (d, k) => `${d}に${k}の予定を追加`,
    deleteTitle: (d, k) => `${d}の${k}の予定を削除`,
    changeTitle: (d, k) => `${d}の${k}の予定を変更`,
    nameRow: (t, time) => `名前：${t}${time ? ` · ${time}` : ''}`,
    eventRow: (d, t, time) => `${d}${at(time)} ${t}`,
    changeRow: (was, now) => `${was} → ${now}`,
    outingLine: '試合・登板の予定は、今週の予定と投球計画に反映されます',
    addedLine: (e) => `${e}の予定を追加しました。`,
    changedLine: (e) => `${e}の予定に変更しました。`,
    deletedLine: (e) => `${e}の予定を削除しました。`,
    undoneLine: '予定を元に戻しました。',
    label: '予定',
    noEvent: 'なし',
    clashRow: (e) => `その日にある予定：${e}`,
    seriesAdd: (d, k, n) => `${d}から毎週の${k}を${n}回追加`,
    seriesDelete: (d, k, n) => `${d}からの${k}を${n}回分すべて削除`,
    seriesChange: (d, k, n) => `${d}からの${k}を${n}回分すべて変更`,
    datesRow: (d) => `日付：${d}`,
    othersStay: (n) => `ほかの週の同じ予定${n}件はそのままです`,
    seriesText: (t, time, n) => `${t}${time ? ` ${time}` : ''}・${n}件`,
  },
  throwPlan: { title: (a) => `登板予定：${a}`, useLine: '今日のトレーニングと投球計画にこの回答が反映されます' },
  settings: {
    levelTitle: (from, to) => `ウエイト経験：${from} → ${to}`,
    addEquipmentTitle: (n) => `持っている器具に追加：${n}`,
    removeEquipmentTitle: (n) => `持っている器具から外す：${n}`,
    nextLine: '次に作るトレーニングから反映されます（今日のリストはそのままです）',
  },
  memory: { label: '記憶', none: 'なし', addTitle: '記憶に保存', forgetTitle: '記憶から削除', whereLine: 'この文だけを保存します。コーチ設定でいつでも編集や削除ができます。', scopeLine: '記憶だけを削除します。チャットの内容やトレーニング・投球の記録は残ります。', forgetConfirm: 'この記憶を削除しますか？', savedLine: '記憶に保存しました。', forgotLine: '記憶から削除しました。' },
  state: {
    names: { level: 'ウエイト経験', equipment: '持っている器具', goal: '目標', throw_plan: '登板予定', program: '筋力プログラム', today: '今日のトレーニング', week: '週間計画' },
    level: 'ウエイト経験', goal: '目標', today: 'メニュー', week: '週間計画', volume: '運動量', kind: 'トレーニングの種類', more: 'リスト全体', auto: '自動', none: 'なし', notAnswered: '未回答', ended: '終了',
    owned: 'あり', notOwned: 'なし', included: '入れる', notIncluded: '外す', hiddenExercise: '非表示の種目', current: '今の計画', earlier: '前の計画',
    volumes: { normal: '標準', lighter: '軽め', harder: '多め' },
    throwPlan: (d) => `${d}の登板予定`,
    session: (n) => `${n}回目のセッション`,
    items: (n) => `${n}種目`,
    earlierList: (n) => `前のリスト ${n}種目`,
    changedLine: (c) => `${c} · 変更しました。`,
    undoneLine: (c) => `${c} · 元に戻しました。`,
  },
  armcare: { title: '今日のアームケアのルーティンを作る', buildLine: '今日の体の状態に合わせて作ります（すでにある場合は作り直します）' },
  program: {
    skipTitle: (name, n) => `${name}の${n}回目のセッションをスキップ`,
    skipLine: 'スキップとして数え、次のセッションに進みます',
    stopTitle: (name) => `${name}をやめる`,
    keepLine: 'これまでの記録は残ります',
    fallbackName: '筋力プログラム',
  },
  labels: {
    focus: { lower: '下半身', upper: '上半身', upperPush: '上半身プッシュ', upperPull: '上半身プル' },
    workout: {
      파워: { name: 'パワー', desc: 'ジャンプやメディシンボールのように素早く力を出す' },
      웨이트: { name: 'ウエイト', desc: '重量を挙げて筋力をつける' },
      회복: { name: '回復', desc: '可動性と補強を中心に軽めに' },
    },
    level: { 입문: '入門', 초급: '初級', 중급: '中級', 상급: '上級' },
    unknownLevel: '未設定',
    equipment: { '맨몸': '自重', '밴드': 'チューブ', 'TRX': 'TRX', '철봉': '懸垂バー', '덤벨': 'ダンベル', '바벨': 'バーベル', '원판': 'プレート', '케틀벨': 'ケトルベル', '메디신볼': 'メディシンボール', '플라이오볼': 'プライオボール', '짐볼': 'バランスボール', '워터볼': 'ウォーターボール', '워터백': 'ウォーターバッグ', '케이블': 'ケーブルマシン', '머신': 'トレーニングマシン', '벤치': 'ベンチ', '박스': 'ボックス', '스텝박스': 'ステップ台', '보수볼': 'BOSUボール', '트랩바': 'トラップバー', '랜드마인 거치대': 'ランドマインアタッチメント', '슬라이더': 'スライダー' },
    programName: { '스트렝스 파운데이션': 'ストレングス・ファンデーション', '스트렝스 빌드업': 'ストレングス・ビルドアップ', '스트렝스 웨이브': 'ストレングス・ウェーブ', '파워 스퍼트': 'パワースパート', '파워 블라스트': 'パワーブラスト' },
    throwPlan: { '오늘 등판': '今日登板', '오늘 불펜': '今日ブルペン', '내일 등판': '明日登板', '2~3일 뒤': '2〜3日後に登板', '4일 이상 뒤': '4日以上先に登板', 없음: 'なし' },
    logType: { 캐치볼: 'キャッチボール', 불펜: 'ブルペン', 라이브: 'ライブBP', 경기: '試合' },
    trigger: { 불펜: 'ブルペン', 라이브: 'ライブBP', 경기: '試合' },
    calendarKind: { 경기: '試合', 훈련: '練習', 레슨: 'レッスン', 기타: 'その他' },
    calendarDefaultName: { 훈련: '練習', 레슨: 'レッスン', 기타: '予定' },
  },
  errors: {
    cannotRun: 'このカードは実行できません。',
    unavailable: 'この機能は今は使えません。',
    pastDay: 'その日はすでに過ぎています。もう一度コーチに話しかけてください。',
    eventMissing: 'その予定が見つかりませんでした。カレンダーから削除されていないか確認してください。',
    pickEquipment: '先にトレーニング設定で持っている器具を選んでください。',
  },
};

/** 언어별 카드 글 — 세 언어가 같은 칸을 가진다(타입이 지키고, 시험이 한 번 더 견준다) */
export const CARD_COPY: Readonly<Record<CoachLocale, CardCopy>> = { ko: KO, en: EN, ja: JA };

/** 그 언어의 카드 글 — 모르는 언어는 한국어 */
export const cardCopyOf = (locale: unknown): CardCopy => CARD_COPY[isCoachLocale(locale) ? locale : DEFAULT_COACH_LOCALE];

/** 칸 한 덩이 — lib/coach/answers.ts itemText 와 같은 셈(시간 줄임 · 컨디셔닝 상한 · 가볍게 · 큰 하체), 낱말만 언어대로 */
function itemTextWith(x: SlotItem, c: SlotCopy, cut = false): string {
  switch (x.kind) {
    case 'train': {
      const m = x.fence.conditioning ? Math.min(coachMinutes(x.fence.minutes), COACH_CONDITIONING_MAX) : coachMinutes(x.fence.minutes);
      const time = cut && shortenedMinutes(m) < m ? `${c.minutes(m)} → ${c.minutes(shortenedMinutes(m))}` : c.minutes(m);
      return `${c.trainItem(x.fence.conditioning ? c.conditioning : c.workout, time)}${x.fence.light ? ` · ${c.light}` : x.fence.heavyLower ? ` · ${c.heavyLower}` : ''}`;
    }
    case 'program':
      return x.heavyLower ? `${c.program} · ${c.heavyLower}` : c.program;
    case 'armcare':
      return x.mode === 'strength' ? c.armcare : c.recoveryArmcare;
    case 'mechanics':
      return c.mechanics;
    case 'fixed':
      return x.what === 'game' ? c.game : x.what === 'team' ? c.team : c.lesson;
    case 'rest':
      return c.rest;
  }
}

/** 이번 주 칸 한 줄 — slotLine 과 같은 차례(제안인 암케어는 뒤로), 낱말은 주어진 언어 */
export function slotLineWith(slot: DaySlot, c: SlotCopy): string {
  const cut = slot.cut === true && slot.rank !== 'recovery';
  const main = slot.items.filter((x) => x.kind !== 'armcare').map((x) => itemTextWith(x, c, cut));
  const care = slot.items.filter((x) => x.kind === 'armcare').map((x) => itemTextWith(x, c));
  return [...main, ...care].join(' · ');
}

/** 카드 줄의 이번 주 칸 글 — 한국어(모르는 언어 포함)는 앱 공통 slotLine 그대로(코치 탭과 같은 글), 다른 언어는 카드 전용 낱말 */
export function cardSlotLine(slot: DaySlot, locale: unknown): string {
  return isCoachLocale(locale) && locale !== 'ko' ? slotLineWith(slot, CARD_COPY[locale].slot) : slotLine(slot);
}
