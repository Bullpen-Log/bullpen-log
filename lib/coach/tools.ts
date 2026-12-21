import { orderedWorkout } from '@/lib/coach/duration';
import { coachReportLabel, matchingMechanicsTerms } from '@/lib/coach/report-context';
import 'server-only';
import { focusPointLabel } from '@/lib/exercise-meta';
import { createHash } from 'node:crypto';
import type { loadTodayCore } from '@/lib/report/today-data';
import { recoveryRows } from '@/lib/report/recovery-load';
import { loadSummary } from '@/lib/report/training-load-report';
import { trainingSubject, spokenDecision, type TrainingTurn, type TrainingFocus } from '@/lib/coach/training-dialogue';
import { resultQuestion } from '@/lib/coach/workout-result';
import { workoutResultReply } from '@/lib/coach/workout-result-store';
import { readWeightEvidence } from '@/lib/coach/weight-decision';
import { asksLoad, decisionLine, loadLine, weightQuery } from '@/lib/coach/training-decision';
import { prisma } from '@/lib/prisma';
import { effortPctOf, shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { EVENT_KINDS } from '@/lib/org/rules';
import { parseProgram } from '@/lib/program/program';
import { mechFocusFrom, readProgramState } from '@/lib/mechanics/program';
import { loadReportSummaries } from '@/lib/pitch-lab';
import { dayStartKst, lookbackFloor, recentReports, withinLookback } from '@/lib/coach/lookback';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { decideAccess, type Capability } from '@/lib/release-access';
import { releaseStage } from '@/lib/release-gate';
import { CARDS_MAX, type CoachCard } from '@/lib/coach/card';
import { notesText } from '@/lib/coach/notes';
import { READ_NAMES, WRITE_NAMES, addCard, calendarKindOf, cardMadeText, norm, parseToolInput, propose, proposeToday, type ActiveGoal, type ProposeCtx, type TodayWork } from '@/lib/coach/tool-defs';
export type { TodayWork } from '@/lib/coach/tool-defs';
import type { Toolbox } from '@/lib/coach/ai';
import { ASSIST_TOOLS, proposeAssist } from '@/lib/coach/assist';
import { compoundActionText } from '@/lib/coach/dialogue/compound-request';
import { targetOnlyText } from '@/lib/coach/dialogue/target-request';
import { todayOnlyText } from '@/lib/coach/dialogue/duration-request';
import { HOLD_TEXT, painHoldOf, raisesLoad, writeHoldOf } from '@/lib/coach/write-hold';
import type { CoachLocale } from '@/lib/coach/locale';
import { visibleExercises, visibleGuides } from '@/lib/library-cache';
import { scrubNames } from '@/lib/coach/ai-prompt';
import type { DaySlot } from '@/lib/coach/week';
import { RECORD_READERS, RECORD_WRITES, proposeRecord, type LastChange, type RecordSession, type TurnRefs } from '@/lib/coach/record-tools';
import { OPEN_TOOLS } from '@/lib/coach/tool-defs';
import { cardCopyOf, cardSlotLine } from '@/lib/coach/card-copy';
import type { Speech } from '@/lib/coach/style';
import { teamEventsOf } from '@/lib/coach/team-events';
import { undoIntentOf, undoMatches } from '@/lib/coach/intent';
import { excludedEquipment } from '@/lib/coach/equipment-said';

/**
 * 코치 도구 실행(개인 비서 1단계) — 읽기는 DB 에서 앱이 정한 값만 글로(메모 글 · 영상 · 이름은 안 넣는다), 바꾸기는 카드만 모은다.
 * 쓸 수 있나는 앱과 같은 판정(lib/release-access.ts decideAccess)으로, 건강정보는 건강 동의가 있을 때만. 도구 이름 · 입력은 lib/coach/tool-defs.ts.
 */

export type ToolSession = {
  user: { id: string; role: string | null | undefined; pilot?: boolean };
  today: string;
  said: string;
  /** 건강정보 동의 — 체크인 신호 · 통증 같은 건강정보 읽기 */
  health: boolean;
  week: readonly DaySlot[];
  locked: (date: string) => boolean;
  goalOpen: boolean;
  /** 진행 중인 목표(R2 C15) — 지우기 카드가 그 목표에 묶인다 */
  goal?: ActiveGoal | null;
  /** 이번 답에 모인 카드 */
  cards: CoachCard[];
  /** 오늘 운동 바꾸기(change_today)의 확인 재료 — 없으면(옛 호출) 그 도구는 못 쓴다 */
  todayWork?: TodayWork;
  /**
   * 이 마디의 언어 — 바꾸기 도구가 만드는 카드 글(제목 · 줄 · 단추 · 되묻는 글)을 그 언어로(lib/coach/card-copy.ts). 저장된 카드는 만든 언어 그대로 보인다.
   * 없으면 오늘 운동 재료의 언어, 그것도 없으면 한국어(옛 호출). 도구 결과 · 거절 글(모델에게 가는 글)은 언어와 상관없다.
   */
  locale?: CoachLocale;
  /** 앱이 알린 기능(COACH-V2-1216) — 없으면 옛 앱: 기록 열기 · 고치기 · 되돌리기 카드를 만들지 않는다 */
  caps?: ReadonlySet<string>;
  /** 이 답이 다룬 기록 · 근거 — 부르는 쪽이 같은 대화의 앞 기록(focus)을 넣어 주고, 답을 저장할 때 같이 남긴다 */
  /** 바로 앞 코치 말 */
  asked?: string | null;
  turn?: TurnRefs;
  lastChange?: () => Promise<LastChange | null>;
  saved?: boolean;
};

/** 이번 주 틀의 지문 — 카드를 만든 그 틀일 때만 일정 바꾸기를 실행한다(그새 바뀌었으면 다시 말해 달라고) */
export const slotsKey = (slots: unknown) => createHash('sha1').update(JSON.stringify(slots)).digest('hex').slice(0, 16);

// Read only from the same request's training screen. Never serialize the index or
// recovery evidence into a tool result for the external chat provider.
// Server-only provenance. Do not forward the exercise identifier or target
// values to model prompts, telemetry, cards or the persisted thread focus.
type TrainingEvidence = {
  kind: 'selection' | 'weight' | 'load' | 'result' | 'clarify' | 'unavailable';
  weight?: Awaited<ReturnType<typeof readWeightEvidence>>['facts'];
  load?: 'read' | 'unavailable';
  plan?: 'current' | 'missing' | 'before_consent';
};

export async function readTrainingDecision(
  user: ToolSession['user'], today: string, said: string, agreedAt: string | null,
  core: Awaited<ReturnType<typeof loadTodayCore>> | null, shown: string[] | null, turn: TrainingTurn
) {
  const answer = (text: string, focus?: TrainingFocus, basis: TrainingEvidence = { kind: 'unavailable' }) =>
    ({ text: spokenDecision(text, turn.speech), focus, basis });
  if (!canUse({ user }, 'training')) return answer('지금은 트레이닝을 이용할 수 없어요.');
  if (!agreedAt) return answer('부하와 운동을 고른 이유를 확인하려면 건강정보 이용 동의가 필요해요.');
  if (resultQuestion(said)) return answer(await workoutResultReply(user.id, today, said), undefined, { kind: 'result' });
  if (!core || core.todayKey !== today || !shown) return answer('오늘 운동을 불러오지 못했어요. 잠시 후 다시 물어봐 주세요.');
  const generated = core.todaySetup?.generatedAt?.getTime() ?? 0;
  const valid = generated >= Date.parse(agreedAt);
  const q = said.replace(/\s/g,'');
  if (valid && core.savedPlan && !core.savedPlan.program && !core.savedPlan.programFallback) {
    const plan = core.savedPlan;
    if (/(?:메인|본)운동(?:의)?(?:이름|명칭)|메인종목이름/.test(q) && !/이유|왜|어제|지난|내일|바꿔|대체/.test(q)) {
      const main=orderedWorkout(plan,new Map(core.library.map(e=>[e.id,e])))?.main.ex;
      if(main && shown.includes(main.id)) return answer(main.title, undefined, { kind: 'selection', plan: 'current' });
    }
    // Resolve the training mode from the saved plan. The player need not
    // repeat the app label when asking about automatic load exclusions.
    const loadExclusion = /부하|피로|투구량|투구수|등판/.test(q) && /자동|때문|높|쌓/.test(q);
    if ((loadExclusion || /일반|내가만든/.test(q)) && /하체/.test(q) && /스쿼트/.test(q) &&
        /자동|때문|투구|등판|피로|부하/.test(q) && /빠|제외/.test(q) &&
        !/맞춤|지난|어제운동|어제일정|내일|주간|통증|아프|부상|재활|장비|벤치|런지|데드리프트/.test(q) &&
        plan.theme.key==='lower' && (plan.sourceKind==='weight'||plan.sourceKind==='power')) {
      const hits=core.library.filter(e=>shown.includes(e.id)&&e.title.includes('스쿼트') &&
        ['바벨','덤벨','스미스','케틀벨','프론트','고블릿','스플릿'].every(w=>!q.includes(w)||e.title.includes(w)));
      if(hits.length===1)
        return answer('오늘 운동 목록에 '+hits[0].title+' 동작이 있어요. 직접 만든 하체 운동에서는 하체에 쌓인 운동 부하나 투구량만으로 스쿼트를 자동 제외하지 않아요. 부위별 피로는 맞춤 운동을 구성할 때 반영해요. 통증이나 별도로 설정한 운동 제한은 따로 확인해요.', undefined, { kind: 'selection', plan: 'current' });
    }
  }
  const subject = await trainingSubject(user.id, said, core, shown, agreedAt, turn);
  if (subject.clarify) return answer(subject.clarify, undefined, { kind: 'clarify' });
  const focus = valid || !core.savedPlan ? subject.focus : undefined;
  said = subject.text;
  const weight = weightQuery(said) && (valid || !core.savedPlan)
    ? await readWeightEvidence(user.id, said, core, Date.parse(agreedAt))
    : null;
  const why = weight ? weight.text : decisionLine(said, valid ? core.savedPlan : null, core.library, shown, generated);
  const line = why && !valid && core.savedPlan ? '현재 동의 전에 만든 일정의 선택 근거는 확인할 수 없어요.' : why;
  const basis: TrainingEvidence = {
    kind: weight ? 'weight' : line ? 'selection' : 'load',
    plan: !core.savedPlan ? 'missing' : valid ? 'current' : 'before_consent',
    weight: weight?.facts,
  };
  if (!asksLoad(said)) return answer(line, focus, basis);
  const rows = await recoveryRows(prisma, user.id, core.midnight, core.library).catch(() => null);
  const report = rows ? loadLine(said, loadSummary(core.midnight, rows, core.library, core.facts.patterns.hardOutings ?? []))
    : '지금은 훈련 부하를 불러올 수 없어요.';
  return answer([line, report].filter(Boolean).join('\n\n'), focus, { ...basis, load: rows ? 'read' : 'unavailable' });
}

const canUse = (s: Pick<ToolSession, 'user'>, cap: Capability) => decideAccess(s.user, cap, { stage: releaseStage() }).allowed;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** 날짜 범위 확인 — 앞날 · 거꾸로 · 너무 긴 범위 · 1년 넘게 지난 날은 안 된다 */
function rangeOf(input: Record<string, unknown>, today: string, maxDays: number): { from: string; to: string } | string {
  const { from, to } = input as { from: string; to: string };
  if (!DAY_RE.test(from) || !DAY_RE.test(to)) return '날짜는 YYYY-MM-DD 로 주세요.';
  if (from > to) return '시작 날이 끝 날보다 뒤예요.';
  if (to > today) return '앞날 기록은 없어요.';
  if (daysBetween(from, to) >= maxDays) return `한 번에 ${maxDays}일까지 읽을 수 있어요.`;
  if (from < shiftDateKey(today, -365)) return '1년 안 기록만 읽을 수 있어요.';
  return { from, to };
}

type Reader = (s: ToolSession, input: Record<string, unknown>) => ReturnType<Toolbox['run']>;

/** 읽기 도구와 채팅의 오늘 일정은 같은 범위·종류를 쓴다. 제목·메모는 내보내지 않는다. */
async function calendarRows(userId: string, from: string, to: string) {
  const range = { gte: dbDate(from), lte: dbDate(to) };
  const [own, team] = await Promise.all([
    prisma.calendarEvent.findMany({ where: { userId, date: range }, orderBy: { date: 'asc' }, select: { date: true, time: true, title: true } }),
    teamEventsOf(prisma, userId, from, to),
  ]);
  return [
    ...own.map((e) => ({ d: keyOfDbDate(e.date), t: e.time, k: calendarKindOf(e.title), from: '내 달력' })),
    ...team.map((e) => ({ d: e.date, t: e.time, k: EVENT_KINDS.find((kind) => kind.key === e.kind)?.label ?? '기타', from: '팀 · 레슨' })),
  ].sort((a, b) => (a.d === b.d ? (a.t ?? '').localeCompare(b.t ?? '') : a.d < b.d ? -1 : 1));
}

/** 투구 조언은 섞지 않고 달력과 주간 계획의 오늘 칸을 구분한다. 조회 실패는 빈 달력으로 말하지 않는다. */
export async function todayAgenda(user: ToolSession['user'], today: string, slot: DaySlot | undefined, outing: string | null, locale: CoachLocale, speech: Speech) {
  const rows = canUse({ user }, 'calendar') ? await calendarRows(user.id, today, today).catch(() => null) : null;
  const casual = speech === 'casual';
  const pick = (ko: string, en: string, ja: string) => locale === 'ko' ? ko : locale === 'en' ? en : ja;
  const labels = cardCopyOf(locale).labels;
  const lines: string[] = [];
  if (!rows) lines.push(pick(casual ? '오늘 달력을 확인하지 못했어.' : '오늘 달력을 확인하지 못했습니다.', 'I couldn’t check your calendar today.', '今日のカレンダーを確認できませんでした。'));
  else if (!rows.length) lines.push(pick(casual ? '오늘 달력에 등록된 일정은 없어.' : '오늘 달력에 등록된 일정은 없습니다.', 'Nothing on your calendar today.', casual ? '今日のカレンダーに予定はないよ。' : '今日のカレンダーに予定はありません。'));
  else {
    lines.push(pick('오늘 일정', 'Today’s schedule', '今日の予定'));
    for (const row of rows.slice(0, 12)) {
      const time = row.t == null ? pick('종일', 'All day', '終日') : /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.t) ? row.t : pick('시간 미정', 'Time TBD', '時間未定');
      const kind = row.k === '휴식' ? pick('휴식', 'rest', '休み') : labels.calendarKind[row.k];
      const team = row.from === '팀 · 레슨' ? pick(' · 팀/레슨', ' · team/lesson', ' · チーム/レッスン') : '';
      lines.push(time + '  ' + kind + team);
    }
    const more = rows.length - 12;
    if (more > 0) lines.push(pick('외 ' + more + '건', 'and ' + more + ' more', 'ほか' + more + '件'));
  }
  const plan = slot && cardSlotLine(slot, locale);
  if (plan) lines.push(pick('오늘 계획', 'Training plan', '練習計画') + ' · ' + plan);
  if (outing === '오늘 등판' || outing === '오늘 불펜') lines.push(pick('체크인', 'Check-in', 'チェックイン') + ' · ' + labels.throwPlan[outing]);
  return lines.join('\n');
}

const PROGRAM_STATUS: Record<string, string> = { active: '진행 중', done: '마침', ended: '그만둠' };

/** 운동 시간 — 판을 안 닫아 몇 시간으로 남은 것(10-21 895분 같은)은 숫자를 안 준다(AI 가 그대로 읽어 '15시간 했다'고 말하지 않게) */
const minutesText = (sec: number | null | undefined) => (!sec ? '모름' : sec > 4 * 3600 ? '모름(시간 기록이 이상해요)' : `${Math.round(sec / 60)}분`);

/** 운동 설명을 AI 에 실을 때의 글자 상한 — 라이브러리 글은 대개 이보다 짧다 */
const INFO_MAX = 1500;
const rxOf = (x: { sets: number | null; reps: number | null; holdSeconds: number | null; restSeconds: number | null; perSide: boolean }) =>
  x.sets
    ? `${x.sets}세트 × ${x.reps ? `${x.reps}회` : x.holdSeconds ? `${x.holdSeconds}초` : '?'}${x.perSide ? '(좌우 각각)' : ''}${x.restSeconds ? ` · 쉬기 ${x.restSeconds}초` : ''}`
    : '없음';

const READERS: Record<string, Reader> = {
  async read_workouts(s, input) {
    if (!canUse(s, 'training')) return { text: '이 사람은 지금 트레이닝을 쓸 수 없어요.', error: true };
    const r = rangeOf(input, s.today, 31);
    if (typeof r === 'string') return { text: r, error: true };
    const where = { userId: s.user.id, date: { gte: dbDate(r.from), lte: dbDate(r.to) } };
    const [logs, sessions, notes] = await Promise.all([
      prisma.userExerciseLog.findMany({
        where: { ...where, completed: true, exercise: { category: { not: '암케어' } } },
        orderBy: { date: 'asc' },
        select: { date: true, setsDone: true, repsDone: true, holdSecondsDone: true, weightKg: true, exercise: { select: { title: true } } },
      }),
      prisma.trainingSession.findMany({ where, select: { date: true, themeKey: true, status: true, activeSeconds: true } }),
      prisma.dailyTrainingNote.findMany({ where, select: { date: true, intensity: true } }),
    ]);
    const days = [...new Set([...logs, ...sessions].map((x) => keyOfDbDate(x.date)))].sort();
    if (!days.length) return { workoutStatus: 'empty', text: `${r.from} ~ ${r.to}: 운동 기록 없음(안 했다는 뜻은 아님)` };
    const amount = (l: (typeof logs)[number]) =>
      [l.setsDone ? `${l.setsDone}세트` : '', l.repsDone ? `${l.repsDone}회` : l.holdSecondsDone ? `${l.holdSecondsDone}초` : '', l.weightKg ? `${l.weightKg}kg` : '']
        .filter(Boolean)
        .join(' × ');
    return {
      workoutStatus: 'present',
      completed: r.from === r.to ? logs.map(l => ({ title: l.exercise.title, amount: amount(l) })) : undefined,
      text: [
        `운동 기록 ${r.from} ~ ${r.to} (날짜 | 분 | 운동 힘듦 1~10 | 한 운동):`,
        ...days.map((d) => {
          const sess = sessions.find((x) => keyOfDbDate(x.date) === d);
          const note = notes.find((x) => keyOfDbDate(x.date) === d);
          const done = logs.filter((l) => keyOfDbDate(l.date) === d).map((l) => `${l.exercise.title}${amount(l) ? `(${amount(l)})` : ''}`);
          return `- ${d} | ${minutesText(sess?.activeSeconds)} | ${note?.intensity ?? '없음'} | ${done.join(' · ') || '체크한 운동 없음'}`;
        }),
      ].join('\n'),
    };
  },
  async read_armcare(s, input) {
    if (!canUse(s, 'armcare')) return { text: '이 사람은 지금 암케어를 쓸 수 없어요.', error: true };
    const r = rangeOf(input, s.today, 31);
    if (typeof r === 'string') return { text: r, error: true };
    const logs = await prisma.userExerciseLog.findMany({
      where: { userId: s.user.id, completed: true, date: { gte: dbDate(r.from), lte: dbDate(r.to) }, exercise: { category: '암케어' } },
      orderBy: { date: 'asc' },
      select: { date: true, exercise: { select: { title: true } } },
    });
    if (!logs.length) return { text: `${r.from} ~ ${r.to}: 암케어 기록 없음` };
    const days = [...new Set(logs.map((l) => keyOfDbDate(l.date)))];
    return { text: [`암케어 ${r.from} ~ ${r.to} (${days.length}일):`, ...days.map((d) => `- ${d} | ${logs.filter((l) => keyOfDbDate(l.date) === d).map((l) => l.exercise.title).join(' · ')}`)].join('\n') };
  },
  async read_calendar(s, input) {
    const { from, to } = input as { from: string; to: string };
    if (!DAY_RE.test(from) || !DAY_RE.test(to) || from > to) return { text: '날짜는 YYYY-MM-DD 로, 시작 날이 먼저예요.', error: true };
    if (daysBetween(from, to) >= 60 || to > shiftDateKey(s.today, 60) || from < shiftDateKey(s.today, -365)) return { text: '한 번에 60일, 오늘부터 60일 뒤까지 읽을 수 있어요.', error: true };
    const rows = await calendarRows(s.user.id, from, to);
    if (!rows.length) return { text: `${from} ~ ${to}: 일정 없음` };
    return { text: [`일정 ${from} ~ ${to} (날짜 | 시각 | 종류 | 어디):`, ...rows.map((e) => `- ${e.d} | ${e.t ?? '시각 없음'} | ${e.k} | ${e.from}`)].join('\n') };
  },
  async read_program(s) {
    /* 최근 1년 안에 시작했거나 한 프로그램만(동의 글 ④, lib/coach/lookback.ts) — 그보다 앞선 날짜는 보내지 않는다 */
    const floorDay = lookbackFloor(s.today);
    const [programs, mech] = await Promise.all([
      prisma.userTrainingProgram.findMany({
        /* 시작 시각은 한국 날짜의 시작부터, 마지막 한 날(날짜 칸)은 그 날짜부터 — 아래에서 한국 날짜로 다시 거른다 */
        where: { userId: s.user.id, OR: [{ startedAt: { gte: dayStartKst(floorDay) } }, { lastDoneDate: { gte: dbDate(floorDay) } }] },
        orderBy: { startedAt: 'desc' },
        take: 4,
        select: { programKey: true, status: true, nextDay: true, lastDoneDate: true, startedAt: true, endReason: true },
      }),
      prisma.mechanicsProgram.findUnique({ where: { userId: s.user.id }, select: { progress: true, sessionsDone: true, lastSessionOn: true, startedAt: true } }),
    ]);
    const inYear = (day: string | null) => (day && withinLookback(day, s.today) ? day : null);
    const prog = programs.flatMap((p) => {
      const started = inYear(toDateKey(p.startedAt));
      const last = p.lastDoneDate ? inYear(keyOfDbDate(p.lastDoneDate)) : null;
      if (!started && !last) return [];
      const plan = parseProgram(p.programKey);
      return [`- ${plan?.def.name ?? p.programKey} | ${PROGRAM_STATUS[p.status] ?? p.status} | ${p.nextDay}번째 세션 차례 | 마지막 한 날 ${last ?? '없음(1년 안)'} | 시작 ${started ?? '1년보다 전'}`];
    });
    const mechDay = mech ? inYear(mech.lastSessionOn ? keyOfDbDate(mech.lastSessionOn) : toDateKey(mech.startedAt)) : null;
    if (mech && !mechDay) {
      return { text: ['근력 · 파워 프로그램(최근 1년 · 최대 4개):', ...(prog.length ? prog : ['- 없음']), '메커니즘: 최근 1년 안 기록 없음'].join('\n') };
    }
    const state = mech ? readProgramState(mech.progress) : null;
    const focus = state?.focus?.rx[0] ? mechFocusFrom(state.focus) : null;
    return {
      text: [
        '근력 · 파워 프로그램(최근 1년 · 최대 4개):',
        ...(prog.length ? prog : ['- 없음']),
        `메커니즘: ${mech ? `세션 ${mech.sessionsDone}번 · 마지막 ${mech.lastSessionOn ? keyOfDbDate(mech.lastSessionOn) : '없음'}${focus ? ` | 처방 ${focusPointLabel(focus.element)} · ${focus.total == null ? `${focus.done}회` : `${focus.done}/${focus.total}회`}${focus.stage ? ` · 단계 ${focus.stage}` : ''}${focus.finished ? ' · 마침' : ''}` : ' | 처방 없음'}` : '시작 안 함'}`,
      ].join('\n'),
    };
  },
  async read_3d_history(s) {
    if (!canUse(s, 'pitch3d')) return { text: '이 사람은 지금 3D 동작 분석을 쓸 수 없어요.', error: true };
    /* 최근 1년 안 · 날짜를 아는 분석만(동의 글 ④) */
    const all = await loadReportSummaries(s.user.id);
    const list = recentReports(all, s.today).slice(0, 10);
    /* 지금 기준으로 판정한 것만 읽는다(lib/pitch-3d/v2/report.ts jobReportSummary) — 예전 기준의 분석이 있을 수 있어 '한 적이 없다'고 하지 않는다 */
    const other = '예전 판정 기준으로 한 분석이나 아직 끝나지 않은 분석은 여기에 없다. 한 적이 없다고 단정하지 않고, 기준이 다른 결과끼리 견주지 않는다.';
    if (!list.length) return { text: `${all.length ? '최근 1년 안에 지금 기준으로 판정한 3D 동작 분석이 없다.' : '지금 기준으로 판정한 3D 동작 분석이 없다.'} ${other}` };
    const verdict = ({ summary: m }: (typeof list)[number]) =>
      !m.judged ? '판정 못 함(영상 조건)' : m.bad.length ? m.bad.map((b) => `${coachReportLabel(b.element)} ${b.level === 'improve' ? '고칠 점' : '경계'}`).join(' · ') : '요약에 고칠 점 없음(각 항목의 판정 여부는 알 수 없음)';
    return {
      text: [
        `3D 동작 분석 ${list.length}개(찍은 날 | 판정):`,
        ...list.map((a) => `- ${a.capturedOn ?? '모름'} | ${verdict(a)}`),
        other,
      ].join('\n'),
    };
  },
  async read_settings(s) {
    const u = await prisma.user.findUnique({
      where: { id: s.user.id },
      select: { throwingHand: true, dailyWorkoutMinutes: true, trainingLevel: true, trainingGoal: true, ownedEquipment: true },
    });
    if (!u) return { text: '설정을 못 읽었어요.', error: true };
    return {
      text: `설정: 던지는 손 ${u.throwingHand ?? '모름'} | 하루 운동 시간 ${u.dailyWorkoutMinutes ?? '기본'}분 | 웨이트 경력 ${u.trainingLevel ?? '모름'} | 목표 ${u.trainingGoal ?? '없음'} | 가진 장비 ${u.ownedEquipment.join(' · ') || '없음'}`,
    };
  },
  /* 일반 지식 노트(lib/coach/notes.ts) — 우리 글이라 권한 · 동의와 상관없다(이 사람 자료가 아니다) */
  async read_knowledge(_s, input) {
    return { text: notesText(String(input.topic ?? '')) };
  },
  async read_exercise_info(s, input) {
    const drill = input.kind === '드릴';
    if (!canUse(s, drill ? 'mechanics' : 'training')) return { text: `이 사람은 지금 ${drill ? '메커니즘 드릴' : '트레이닝'}을 쓸 수 없어요.`, error: true };
    const list = drill ? await visibleGuides() : await visibleExercises();
    const q = norm(String(input.name ?? ''));
    if (!q) return { text: '이름을 주세요.', error: true };
    const exact = list.find((x) => norm(x.title) === q);
    const keys = drill ? matchingMechanicsTerms(String(input.name ?? ''), true).map(term => term.key) : [];
    const some = exact ? [exact] : list.filter(x => keys.length && 'focusPoints' in x
      ? x.focusPoints.some(point => keys.some(key => focusPointLabel(key) === focusPointLabel(point)))
      : norm(x.title).includes(q));
    if (!some.length) return { text: `그 이름의 ${input.kind}을 앱에서 못 찾았어요.` };
    if (some.length > 1) return { text: `이름이 맞는 ${input.kind}이 여럿이에요(정확한 이름으로 다시): ${some.slice(0, 8).map((x) => x.title).join(' · ')}` };
    const x = some[0];
    /* 설명은 앱 라이브러리 글(우리가 다듬은 것) — 기관 이름은 한 번 더 지우고, 길면 자른다 */
    const desc = scrubNames(x.description.trim()).slice(0, INFO_MAX);
    const head =
      'focusPoints' in x
        ? `${x.title} | 드릴 · ${x.category} | 요소 ${x.focusPoints.map(focusPointLabel).join(' · ') || '없음'} | 단계 ${x.stage ?? '모름'} | 장비 ${x.equipment.join(' · ') || '없음'}`
        : `${x.title} | ${x.category} | 강도 ${x.intensity} | 난이도 ${x.difficulty ?? '모름'} | 부위 ${x.bodyParts.join(' · ') || '없음'} | 장비 ${x.equipment.join(' · ') || '맨몸'} | 기본 처방 ${rxOf(x)}`;
    return { text: `${head}\n설명(앱 라이브러리 — 이 글 안에서만 답한다):\n${desc || '설명 없음'}` };
  },
  async find_exercises(s, input) {
    if (!s.todayWork) return { text: '지금은 운동을 찾을 수 없어요.', error: true };
    const q = norm(String(input.query ?? ''));
    if (!q) return { text: '찾을 말을 주세요.', error: true };
    const banned = new Set([...((input.without as string[] | null | undefined) ?? []), ...excludedEquipment(s.said)]);
    const gear = banned.size ? new Map((await visibleExercises()).map((e) => [e.id, e.equipment])) : null;
    const hits = (await s.todayWork.picker()).filter((p) => !gear?.get(p.id)?.some((q) => banned.has(q)) && !p.inPlan && !p.unsafe && (norm(p.title).includes(q) || p.bodyParts.some((b) => norm(b).includes(q)) || norm(p.category).includes(q)));
    if (!hits.length) return { text: `'${input.query}'로 오늘 더할 수 있는 운동이 없어요.` };
    return {
      text: [
        `오늘 더할 수 있는 운동(이름 | 분류 | 부위 | 처방) ${Math.min(hits.length, 12)}개:`,
        ...hits.slice(0, 12).map((p) => `- ${p.title} | ${p.category} | ${p.bodyParts.join(' · ')} | ${p.prescription ?? '처방 없음'}`),
      ].join('\n'),
    };
  },
  async read_pitch_logs(s, input) {
    if (!canUse(s, 'records')) return { text: '이 사람은 지금 투구 기록을 쓸 수 없어요.', error: true };
    const r = rangeOf(input, s.today, 60);
    if (typeof r === 'string') return { text: r, error: true };
    const logs = await prisma.pitchLog.findMany({
      where: { userId: s.user.id, date: { gte: dbDate(r.from), lte: dbDate(r.to) } },
      orderBy: { date: 'asc' },
      select: { date: true, sessionType: true, pitchCount: true, intensity: true, effortPct: true, satisfaction: true },
    });
    if (!logs.length) return { text: `${r.from} ~ ${r.to}: 투구 기록 없음(안 던졌다는 뜻은 아님)` };
    return {
      text: [
        `투구 기록 ${r.from} ~ ${r.to} (날짜 | 종류 | 구수 | 체감 강도 | 만족도 1~5):`,
        ...logs.map(
          (l) => `- ${keyOfDbDate(l.date)} | ${l.sessionType} | ${l.pitchCount}구 | ${effortPctOf(l)}% | ${l.satisfaction ?? '없음'}`
        ),
      ].join('\n'),
    };
  },
  async read_checkins(s, input) {
    if (!s.health) return { text: '건강정보 동의가 없어 체크인을 볼 수 없어요. 몸 상태를 묻거나 짐작하지 말아 주세요.', error: true };
    const r = rangeOf(input, s.today, 30);
    if (typeof r === 'string') return { text: r, error: true };
    const rows = await prisma.dailyCheckin.findMany({
      where: { userId: s.user.id, date: { gte: dbDate(r.from), lte: dbDate(r.to) } },
      orderBy: { date: 'asc' },
      select: { date: true, condition: true, sleepQuality: true, shoulder: true, elbow: true },
    });
    if (!rows.length) return { text: `${r.from} ~ ${r.to}: 체크인 없음(괜찮았다는 뜻은 아님)` };
    return {
      text: [
        `체크인 ${r.from} ~ ${r.to} (날짜 | 컨디션 1~10 | 잠의 질 1~5 | 어깨 | 팔꿈치):`,
        ...rows.map((c) => `- ${keyOfDbDate(c.date)} | ${c.condition} | ${c.sleepQuality ?? '없음'} | ${c.shoulder ?? '없음'} | ${c.elbow ?? '없음'}`),
      ].join('\n'),
    };
  },
};

async function proposeTodayRaw(w: TodayWork | undefined, raw: unknown) {
  const input = parseToolInput('change_today', raw);
  return input ? proposeToday(w, input) : { refuse: '입력 모양이 틀렸어요.' };
}

/** 한 답의 도구 실행기 — 읽기는 바로 읽어 돌려주고, 바꾸기는 확인을 통과한 것만 카드로 모은다(실행은 선수가 누를 때) */
export function toolboxOf(s: ToolSession): Toolbox {
  /* 카드 글의 언어 — 마디 언어가 먼저(모든 카드 길이 같은 언어) */
  const locale = s.locale ?? s.todayWork?.locale;
  const ctx: ProposeCtx = { today: s.today, said: s.said, week: s.week, locked: s.locked, goalOpen: s.goalOpen, goal: s.goal ?? null, locale };
  /* 거절 글의 건강 까닭은 마디와 오늘 운동 재료가 모두 동의했을 때만(둘 중 하나라도 없으면 까닭 없이) */
  const record: RecordSession = {
    liveEdit: s.todayWork?.live,
    user: s.user, today: s.today, said: s.said, asked: s.asked ?? null, locale: locale ?? 'ko', caps: s.caps ?? new Set(),
    turn: s.turn ?? { focus: null, evidence: [], compare: null }, lastChange: s.lastChange ?? (async () => null),
  };
  const todayWork: TodayWork | undefined = s.todayWork && { ...s.todayWork, locale, health: s.todayWork.health && s.health };
  return {
    async run(name, raw) {
      if (READ_NAMES.has(name)) {
        const input = parseToolInput(name, raw);
        if (!input) return { text: '입력 모양이 틀렸어요.', error: true };
        const own = RECORD_READERS[name];
        return own ? own(record, input) : READERS[name](s, input);
      }
      if (!WRITE_NAMES.has(name)) return { text: '모르는 도구예요.', error: true };
      /*
       * 쓰기 막기(COACH-UX-135 3) — 사용자의 이번 말로 판정(모델 글 아님). '저장하지 마' · 가정만 묻는 말엔 쓰기 카드를 만들지 않고(화면 열기는 바꾸는 것이 없어 그대로),
       * 통증을 말한 마디엔 운동량 · 투구를 늘리는 카드를 만들지 않는다
       */
      // While training, the server plans the whole edit from the athlete's words.
      // A single-action tool choice must never apply only part of that request.
      if (todayWork?.compound && name === 'change_today') {
        const action = parseToolInput(name, raw);
        const kind = action?.kind;
        if (typeof kind === 'string' && (kind === todayWork.structureKind ||
            (todayWork.live && ['targets', 'duration', 'swap', 'remove', 'add'].includes(kind)))) {
          raw = { kind: 'compound', minutes: null, exercise: null, with: null, focus: null, workout: null };
        }
      }
      if (todayWork?.compound !== undefined &&
          (!todayWork.compound || name !== 'change_today' || parseToolInput(name, raw)?.kind !== 'compound'))
        return { text: '복합 요청은 change_today(kind=compound) 한 번으로만 처리한다. 일부만 바꾸지 않는다.', error: true };
      if (todayWork?.targets !== undefined && !OPEN_TOOLS.has(name) &&
          (!todayWork.targets || name !== 'change_today' || parseToolInput(name, raw)?.kind !== 'targets'))
        return { text: '한 종목 목표만 다룬다. 오늘 전체나 주간 일정으로 대체하지 않는다.', error: true };
      if (todayWork?.duration !== undefined && !OPEN_TOOLS.has(name) &&
          (!todayWork.duration || name !== 'change_today' || parseToolInput(name, raw)?.kind !== 'duration'))
        return { text: '오늘 운동 시간만 확인한다. 주간 일정이나 다른 설정으로 대체하지 않는다.', error: true };
      const hold = OPEN_TOOLS.has(name) ? null : writeHoldOf(todayWork?.compound ? compoundActionText(s.said) : todayWork?.targets ? targetOnlyText(s.said) : todayWork?.duration ? todayOnlyText(s.said) : s.said);
      if (hold) return { text: `카드를 못 만들었어요: ${HOLD_TEXT[hold]}`, error: true };
      if (painHoldOf(s.said) && raisesLoad(name, parseToolInput(name, raw), s.week)) return { text: `카드를 못 만들었어요: ${HOLD_TEXT.pain}`, error: true };
      if (name !== 'undo_change' && undoIntentOf(s.said) && (!OPEN_TOOLS.has(name) || undoMatches(s.said, 'pitch')))
        return { text: '되돌리기에는 undo_change만 쓴다. 새 수정이나 삭제로 대신하지 않는다.', error: true };
      /* 달력은 신·구 도구 모두에 있다. 같은 요청에는 같은 화면·접근 검사·이동 판정을 쓴다. */
      if (name === 'open_screen' && record.caps.has('view') && parseToolInput(name, raw)?.screen === 'calendar') {
        name = 'open_view';
        raw = { view: 'calendar', which: 'latest', date: null, type: null, pick: null, name: null };
      }
      if (RECORD_WRITES.has(name)) {
        const input = parseToolInput(name, raw);
        if (!input) return { text: '카드를 못 만들었어요: 입력 모양이 틀렸어요.', error: true };
        const r = await proposeRecord(record, name, input);
        if ('refuse' in r) return { text: `카드를 못 만들었어요: ${r.refuse}`, error: true };
        for (const card of 'cards' in r ? r.cards : [r.card]) {
          const added = addCard(s.cards, card, CARDS_MAX);
          if ('refuse' in added) return { text: `카드를 못 만들었어요: ${added.refuse}`, error: true };
        }
        return { text: 'cards' in r ? r.text : cardMadeText(r.card) };
      }
      const p = name === 'change_today' ? await proposeTodayRaw(todayWork, raw) : ASSIST_TOOLS.has(name) ? await proposeAssist(s.user, s.today, name, raw, locale) : propose(name, ctx, raw);
      if ('refuse' in p) return { text: `카드를 못 만들었어요: ${p.refuse}`, error: true };
      const put = name === 'change_today' ? ((p.card.args as { kind?: string; in?: string; id?: string }).in ?? ((p.card.args as { kind?: string }).kind === 'add' ? (p.card.args as { id?: string }).id : undefined)) : undefined;
      const banned = put ? excludedEquipment(s.said) : [];
      const needs = banned.length ? ((await visibleExercises()).find((e) => e.id === put)?.equipment ?? []).filter((q) => banned.includes(q)) : [];
      if (needs.length) return { text: `카드를 못 만들었어요: 사용자가 이번에 쓰지 않겠다고 한 장비(${needs.join(' · ')})가 필요한 운동이에요. find_exercises 로 그 장비가 없는 운동을 찾아 주세요.`, error: true };
      const card = name === 'change_week' ? { ...p.card, args: { ...(p.card.args as object), token: slotsKey(s.week) } } : p.card;
      const added = addCard(s.cards, card, CARDS_MAX);
      if ('refuse' in added) return { text: `카드를 못 만들었어요: ${added.refuse}`, error: true };
      return { text: cardMadeText(card) };
    },
    cards: () => s.cards,
    saved: s.saved,
  };
}
