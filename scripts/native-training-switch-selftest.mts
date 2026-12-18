/**
 * 트레이닝 탭 펼치기 판(TRAINING-SWITCH-1218) — 펼친 칸 · 잠금 · 날짜/계정 바뀜 · 빠른 두 번 누름 · 바로 가는 주소 · 미리보기 수 시험.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-training-switch-selftest.mts
 * 화면(RN) 그리기 · 실제 움직임은 이 시험이 보지 못한다 — 순수 상태(native/src/training/switch-state.ts)만 본다.
 */
import assert from 'node:assert/strict';
import {
  SWITCH_ORDER,
  armcareBadge,
  armcarePlayHref,
  mechanicsBadge,
  partHeadText,
  detailTarget,
  expandPart,
  initialSwitch,
  isShown,
  mechanicsInlineMode,
  lessonEquipment,
  mechanicsStartHref,
  previewOf,
  pressGate,
  RING_SEGMENT_MAX,
  ringDraw,
  todayRingOf,
  reconcileSwitch,
  recallOpen,
  rememberOpen,
  switchScope,
} from '~/training/switch-state';

let n = 0;
const eq = (a: unknown, b: unknown, m: string) => {
  assert.deepEqual(a, b, m);
  n++;
};
const none = { today: false, armcare: false, mechanics: false };

/* 순서 · 처음 상태 */
eq(SWITCH_ORDER, ['today', 'armcare', 'mechanics'], '순서 — 오늘 운동 · 암케어 · 투구 레슨');
const scopeA = switchScope(1, '2026-12-18');
const s0 = initialSwitch(scopeA, null);
eq(s0.open, 'today', '처음에는 오늘 운동이 펼쳐짐');
eq(s0.mounted, ['today'], '처음에는 오늘만 그림(나머지는 처음 펼칠 때)');

/* 펼치기 — 하나만 펼침, 먼저 펼친 칸은 그대로 붙어 있음(고른 값 보존) */
const s1 = expandPart(s0, 'armcare', none);
eq(s1.open, 'armcare', '암케어 펼침');
eq(s1.mounted, ['today', 'armcare'], '오늘은 붙은 채 숨김');
eq(isShown(s1, 'today'), false, '숨은 칸은 보이지 않음');
eq(isShown(s1, 'armcare'), true, '펼친 칸만 보임');
const s2 = expandPart(s1, 'today', none);
eq(s2.open, 'today', '다시 오늘');
eq(s2.mounted, ['today', 'armcare'], '암케어는 붙은 채 — 다시 그리지 않음');
eq(expandPart(s2, 'today', none), s2, '이미 펼친 칸을 다시 펼쳐도 그대로(같은 객체)');

/* 잠금 — 잠긴 칸은 펼치지 않음, 펼친 칸이 잠기면 오늘로 */
const locked = { today: false, armcare: true, mechanics: false };
eq(expandPart(s0, 'armcare', locked), s0, '잠긴 암케어는 펼치지 않음');
const s3 = expandPart(s0, 'mechanics', none);
eq(reconcileSwitch(s3, scopeA, { ...none, mechanics: true }).open, 'today', '펼친 칸이 잠기면 오늘로');

/* 날짜 · 계정이 바뀜 — 고른 칸은 남기고 다른 날의 고른 값(붙은 칸)은 버림 */
const s4 = expandPart(expandPart(s0, 'armcare', none), 'mechanics', none);
eq(s4.mounted, ['today', 'armcare', 'mechanics'], '셋 다 붙음');
const scopeB = switchScope(1, '2026-12-19');
const s5 = reconcileSwitch(s4, scopeB, none);
eq(s5.open, 'mechanics', '자정을 넘겨도 펼친 칸 그대로');
eq(s5.mounted, ['mechanics'], '자정 뒤 — 어제 고른 값을 버리고 펼친 칸만 새로');
eq(s5.scope, scopeB, '새 범위');
eq(reconcileSwitch(s5, scopeB, none), s5, '범위가 같으면 그대로(같은 객체)');
const scopeC = switchScope(2, '2026-12-19');
eq(reconcileSwitch(s5, scopeC, none).mounted, ['mechanics'], '계정이 바뀌면 붙은 칸 비움');
eq(scopeA === switchScope(1, '2026-12-18'), true, '범위는 같은 값이면 같은 글');

/* 보통의 복귀(다시 그림) — 기억한 칸을 그대로 */
rememberOpen(scopeA, 'armcare');
eq(recallOpen(scopeA), 'armcare', '같은 범위면 기억한 칸');
eq(recallOpen(scopeB), null, '날짜가 바뀌면 기억 안 씀');
eq(initialSwitch(scopeA, recallOpen(scopeA)).open, 'armcare', '다시 그려도 펼친 칸 그대로');
eq(initialSwitch(scopeA, recallOpen(scopeA)).mounted, ['armcare'], '기억한 칸만 그림');

/* 빠른 두 번 누름 */
const gate = pressGate(700);
eq(gate('detail:today', 1000), true, '첫 누름');
eq(gate('detail:today', 1300), false, '0.3초 뒤 같은 누름은 버림');
eq(gate('detail:armcare', 1350), false, '다른 곳으로 가기도 0.7초 안이면 버림(화면 둘이 쌓이지 않게)');
eq(gate('detail:today', 1800), true, '0.7초 뒤에는 됨');

/* 상세로 가는 곳 — 기존 화면 */
eq(detailTarget('today', '2026-12-18'), { pathname: '/training-today', params: { today: '2026-12-18' } }, '오늘 운동 상세');
eq(detailTarget('armcare', '2026-12-18'), { pathname: '/training-armcare' }, '암케어 상세');
eq(detailTarget('mechanics', '2026-12-18'), { pathname: '/training-mechanics' }, '투구 레슨 상세');

/* 바로 시작 — 따라 하기 · 실행 화면 */
eq(armcarePlayHref('2026-12-18'), '/armcare/today?d=2026-12-18', '암케어 오늘 루틴 따라 하기(날짜 고정)');
eq(mechanicsStartHref(false), '/mechanics', '레슨 시작');
eq(mechanicsStartHref(true), '/mechanics?anyway=1', '통증 접기를 편 날은 그래도 하기 주소');

/* 미리보기 — 셋까지, 남은 수 */
eq(previewOf([1, 2, 3, 4, 5], 3), { shown: [1, 2, 3], rest: 2 }, '셋 + 남은 둘');
eq(previewOf([1, 2], 3), { shown: [1, 2], rest: 0 }, '셋보다 적으면 다');
eq(previewOf([], 3), { shown: [], rest: 0 }, '비면 없음');

/* 투구 레슨 펼친 칸의 모양 */
eq(mechanicsInlineMode(null), 'pick', '프로그램 없음 — 난이도 고르기');
eq(mechanicsInlineMode({ level: null }), 'pick', '난이도 없음 — 고르기');
eq(mechanicsInlineMode({ level: 'basic', blockers: [], equipment: [], history: [] }), 'train', '난이도 있음 — 오늘 처방');
eq(mechanicsInlineMode({ level: 'basic', blockers: [], equipment: null, history: [] }), 'update', '옛 서버 모양 — 업데이트 안내');

/* R2 — 머리 줄 상태는 실제 상태(펼친 칸이 읽은 값이 있으면 그것), 안 만든 날은 짧은 할 일 글(서버의 '아직 안 …' 글을 쓰지 않음) */
eq(partHeadText('armcare', null), { status: '단계와 장비 선택', sub: '단계와 장비 선택' }, '암케어 받기 전');
eq(partHeadText('mechanics', { done: false, note: null, hasRow: false }), { status: '난이도와 장비 선택', sub: '난이도와 장비 선택' }, '레슨 안 고름');
eq(partHeadText('armcare', { done: false, note: null, hasRow: true }).status, '준비 완료', '루틴 있음');
eq(partHeadText('armcare', { done: false, note: '2 / 6세트 진행 중', hasRow: true }).status, '2 / 6세트 진행 중', '하는 중');
eq(partHeadText('armcare', { done: true, note: '완료', hasRow: true }).status, '완료', '마침');
eq(partHeadText('armcare', null, '구성 확인'), { status: '구성 확인', sub: '구성 확인' }, '펼친 칸이 읽은 값이 먼저');

const arm = { oldDay: false, kind: 'routine' as const, off: false, made: true, allDone: false, started: false, changed: false };
eq(armcareBadge({ ...arm, oldDay: true }), null, '다른 날 값이면 덮지 않음');
eq(armcareBadge({ ...arm, kind: 'checkin' }), '체크인 먼저', '체크인 전');
eq(armcareBadge({ ...arm, kind: 'rest' }), '쉬는 날', '쉬는 날');
eq(armcareBadge({ ...arm, off: true }), '쉬는 날', '오늘은 쉬기');
eq(armcareBadge({ ...arm, made: false }), '단계와 장비 선택', '만들기 전');
eq(armcareBadge(arm), '준비 완료', '만든 뒤 — 루틴 안 만든 글이 남지 않음');
eq(armcareBadge({ ...arm, started: true }), '진행 중', '하는 중');
eq(armcareBadge({ ...arm, changed: true, started: true }), '구성 확인', '구성이 바뀜');
eq(armcareBadge({ ...arm, allDone: true, changed: true }), '완료', '모두 마침');

const mech = { stale: false, level: 'basic', completed: false, canFinalize: false, blockers: 0, finishedToday: false, activeAttempt: false, savedToday: 0 };
eq(mechanicsBadge({ ...mech, level: null }), '난이도와 장비 선택', '난이도 고르기 전');
eq(mechanicsBadge({ ...mech, stale: true }), null, '받아 둔 어제 값이면 덮지 않음');
eq(mechanicsBadge(mech), '준비 완료', '난이도 고른 뒤 — 준비');
eq(mechanicsBadge({ ...mech, blockers: 1 }), '장비 확인', '장비가 빠져 시작이 막히면 준비 완료가 아님');
eq(mechanicsBadge({ ...mech, canFinalize: true, blockers: 1 }), '마무리 확인', '마무리가 먼저');
eq(mechanicsBadge({ ...mech, completed: true }), '완료', '12회 마침');
eq(mechanicsBadge({ ...mech, finishedToday: true }), '오늘 완료', '오늘 마침');
eq(mechanicsBadge({ ...mech, finishedToday: true, activeAttempt: true, savedToday: 1 }), '진행 중', '다음 세션을 연 날');
eq(mechanicsBadge({ ...mech, savedToday: 2 }), '진행 중', '드릴 저장 중');

eq(lessonEquipment(['맨몸', '덤벨', '밴드', '바벨', '벤치', '폼롤러', '메디신볼', '플라이오볼', '밴드']), ['맨몸', '야구공', '밴드', '메디신볼', '플라이오볼'], '일반 운동 장비는 투구 장비로 저장하지 않음');
eq(lessonEquipment(['워터볼', '워터백', '막대', '바이퍼']), ['맨몸', '야구공', '워터볼', '워터백', '막대', '바이퍼'], '허용 장비 유지');
eq(lessonEquipment([]), ['맨몸', '야구공'], '기본 장비');
/* 오늘 운동 링 — 예정 · 하는 중 · 마침 · 쉬는 날, 망가진 수(그림만 정한다 — 읽어 주는 글은 실제 수) */
eq(todayRingOf('rest', { count: 5 }, null), { total: 0, done: 0, complete: false }, '쉬는 날 — 빈 회색 링');
eq(todayRingOf('none', null, null), { total: 0, done: 0, complete: false }, '일정 없음 — 빈 회색 링');
eq(todayRingOf(null, null, null), { total: 0, done: 0, complete: false }, '카드 없음 — 빈 회색 링');
eq(todayRingOf('planned', { count: 6 }, null), { total: 6, done: 0, complete: false }, '예정 — 종목 수만큼 칸');
eq(todayRingOf('planned', { count: null }, null), { total: 1, done: 0, complete: false }, '예정 · 종목 수 모름 — 한 칸');
eq(todayRingOf('active', { count: 6 }, { done: 2, total: 5 }), { total: 5, done: 2, complete: false }, '하는 중 — 진행의 종목 수(세트 아님)');
eq(todayRingOf('active', { count: 6 }, null), { total: 6, done: 0, complete: false }, '하는 중 · 진행 없음 — 예정 칸');
eq(todayRingOf('active', null, { done: 5, total: 5 }), { total: 5, done: 5, complete: false }, '하는 중 — 다 남겨도 마친 것은 아님');
eq(todayRingOf('done', null, null), { total: 1, done: 1, complete: true }, '마침 · 수 없음 — 다 찬 링');
eq(todayRingOf('done', { count: 6 }, { done: 4, total: 7 }), { total: 7, done: 7, complete: true }, '마침 — 실제 칸 수를 지키고 다 참');
eq(todayRingOf('active', { count: 3 }, { done: Number.NaN, total: Infinity }), { total: 3, done: 0, complete: false }, '망가진 진행 수 — 예정 칸으로');
eq(todayRingOf('active', { count: -2 }, { done: -1, total: 2.7 }), { total: 2, done: 0, complete: false }, '음수 · 소수 — 0 · 내림');
eq(todayRingOf('active', null, { done: 9, total: 4 }), { total: 4, done: 4, complete: false }, '마친 수가 모두보다 크면 모두까지');

/* 링 그리기 — 칸 · 이어진 호 · 빈 링 */
eq(ringDraw(0, 0), { kind: 'empty' }, '0 — 빈 링');
eq(ringDraw(Number.NaN, 3), { kind: 'empty' }, 'NaN — 빈 링');
eq(ringDraw(1, 0), { kind: 'segments', total: 1, done: 0 }, '한 칸 · 안 함');
eq(ringDraw(1, 1), { kind: 'segments', total: 1, done: 1 }, '한 칸 · 마침(암케어 · 레슨 그대로)');
eq(ringDraw(6, 2), { kind: 'segments', total: 6, done: 2 }, '칸 여섯 중 둘');
eq(ringDraw(5, 5, false), { kind: 'segments', total: 5, done: 4 }, '마치기 전에는 다 차지 않음');
eq(ringDraw(1, 1, false), { kind: 'segments', total: 1, done: 0 }, '한 칸도 마치기 전에는 빔');
eq(ringDraw(4, 0, true), { kind: 'segments', total: 4, done: 4 }, '마침이면 다 참');
eq(ringDraw(RING_SEGMENT_MAX, 3), { kind: 'segments', total: RING_SEGMENT_MAX, done: 3 }, '촘촘한 링도 칸 그대로(암케어 세트)');
const big = ringDraw(1000, 999, false);
eq(big.kind, 'arc', '아주 많으면 이어진 호');
eq(big.kind === 'arc' && big.fraction < 1, true, '아주 많아도 마치기 전에는 다 차지 않음');
eq(ringDraw(1000, 250), { kind: 'arc', fraction: 0.25 }, '이어진 호는 비율대로');
eq(ringDraw(1000, 0, true), { kind: 'arc', fraction: 1 }, '마침이면 다 참');
eq(ringDraw(1000, Infinity), { kind: 'arc', fraction: 0 }, '망가진 마친 수 — 0');

console.log(`트레이닝 펼치기 판 ${n}개 통과`);
