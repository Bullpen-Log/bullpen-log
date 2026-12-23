'use server';

import type { GuideItem } from '@/app/(app)/library/mechanics/mechanics-client';
import { coachPaid } from '@/lib/coach-access';
import { lockCoachBudget, lockCoachChat, SEAT_HOLD_MS } from '@/lib/coach/threads';
import { painHoldOf } from '@/lib/coach/write-hold';
import { appNow } from '@/lib/clock';
import { getCurrentUser } from '@/lib/dal';
import { LESSON_BLOCK_TEXT, LESSON_BLOCK_TO, lessonAi, lessonGate, lessonGrant, lessonOpen, type LessonAi, type LessonUser, type LessonWhy } from '@/lib/lesson/access';
import { lessonReserveMicro, readLessonTurn } from '@/lib/lesson/ai';
import { drillCodes, lessonMessage, methodLead, type LessonRoom } from '@/lib/lesson/prompt';
import { trainingGuides } from '@/lib/library-cache';
import { loadDrillLibrary } from '@/lib/library-load';
import { levelFromKey, selectorRecord } from '@/lib/mechanics/drill-selector';
import type { LessonHold, LessonLevel } from '@/lib/mechanics/lesson-match';
import { answerOf, LESSON_HOLD_TEXT, LESSON_PAIN_TEXT, readLessonAsk, type LessonAnswer } from '@/lib/mechanics/lesson-turn';
import { lessonHoldOf } from '@/lib/mechanics/lesson-hold';
import { foldInputs } from '@/lib/mechanics/load';
import { readProgramState } from '@/lib/mechanics/program';
import { keyOfDbDate } from '@/lib/nutrition/days';
import { toDateKey } from '@/lib/pitch-stats';
import { prisma } from '@/lib/prisma';

/**
 * 투구 탭의 레슨(PITCH-FOUR-02-R1) — 직접 고르기 자료(loadPitchLesson)와 레슨 전용 질문(askPitchLesson). /api/rpc/pitch-lesson.<함수>.
 *
 * 질문은 일반 코치 대화(coach-chat)와 따로다: 대화 · 기억 · 기록을 읽지도 남기지도 않고, 도구도 없다. AI 는 말을 등록된 고민 · 조건으로 읽기만 하고
 * (lib/lesson/ai.ts), 추천은 직접 고르기와 같은 규칙(lib/mechanics/lesson-match.ts)이 지금 볼 수 있는 드릴에서 고른다. 통증을 말하거나 오늘 체크인이
 * 통증이면 AI 를 부르지 않고 멈춘다. 이용 조건 · 마디 수 · 월 상한은 코치 대화와 함께 본다(lib/lesson/access.ts).
 */
type Closed = { ok: false; to: string };
export type PitchLessonData = {
  ok: true;
  /** 이 답을 만든 날(YYYY-MM-DD) — 앱은 어제 받아 둔 몸 상태로 추천하지 않는다 */
  today: string;
  /** 레슨에서 열 수 있는 드릴 — 라이브러리와 같은 모양(숨김 · 촬영 대기 제외) */
  drills: GuideItem[];
  hold: LessonHold | null;
  /** 메커니즘 프로그램 수준의 위 끝(0 기초 · 1 연결 · 2 통합) — 고르지 않았으면 null */
  cap: LessonLevel | null;
  ai: LessonAi;
};
export type PitchLessonReply =
  | { ok: true; requestId: string; answer: LessonAnswer; left: number | null }
  | { ok: true; requestId: string; blocked: string; why: LessonWhy; to: string | null }
  | Closed;

/** 한 질문의 마감 — 앱의 요청 제한(20초)보다 먼저 맺는다 */
const ASK_MS = 17_000;

async function roomOf(user: LessonUser, todayKey = toDateKey(appNow())): Promise<{ hold: LessonHold | null; cap: LessonLevel | null }> {
  const [[checkins, logsToday], row] = await Promise.all([
    foldInputs(user.id, todayKey),
    prisma.mechanicsProgram.findUnique({ where: { userId: user.id }, select: { progress: true } }),
  ]);
  const level = row ? levelFromKey(readProgramState(row.progress).level) : null;
  return {
    hold: lessonHoldOf({ todayKey, logsToday, checkins: checkins.map((c) => ({ ...c, date: keyOfDbDate(c.date) })) }),
    cap: level == null ? null : (Math.min(2, level) as LessonLevel),
  };
}

export async function loadPitchLesson(): Promise<PitchLessonData | Closed> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  const today = toDateKey(appNow());
  const [drills, room, ai] = await Promise.all([loadDrillLibrary(user.id), roomOf(user, today), lessonAi(user, lessonReserveMicro())]);
  return { ok: true, today, drills: drills.filter((d) => selectorRecord(d.id)), ...room, ai };
}

export async function askPitchLesson(raw: unknown): Promise<PitchLessonReply> {
  const deadline = Date.now() + ASK_MS;
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  const ask = readLessonAsk(raw);
  const requestId = ask?.requestId ?? '';
  const stop = (why: LessonWhy): PitchLessonReply => ({ ok: true, requestId, blocked: LESSON_BLOCK_TEXT[why], why, to: LESSON_BLOCK_TO[why] ?? null });
  const say = (answer: LessonAnswer, left: number | null): PitchLessonReply => ({ ok: true, requestId, answer, left });
  if (!ask) return stop('bad');
  if (!lessonOpen(user)) return stop('locked');
  if (!(await coachPaid(user))) return stop('paid');

  /* 안전이 먼저 — 아프다는 말(이 흐름의 앞 질문까지) · 오늘 통증이면 AI 도, 마디도 쓰지 않는다 */
  if (painHoldOf(ask.text) || ask.history.some((l) => l.role === 'user' && painHoldOf(l.text))) return say({ kind: 'pain', state: ask.state, reply: LESSON_PAIN_TEXT }, null);
  const [room, guides] = await Promise.all([roomOf(user), trainingGuides()]);
  if (room.hold === 'pain' || room.hold === 'painUnknown') return say({ kind: 'pain', state: ask.state, reply: LESSON_HOLD_TEXT[room.hold] }, null);

  const reserve = lessonReserveMicro();
  const pre = (await lessonGate(user, reserve)).gate;
  if (!pre.ok) return stop(pre.why);
  const seat = await takeSeat(user, ask.requestId, reserve);
  if ('why' in seat) return stop(seat.why);

  const lesson: LessonRoom = {
    ...room,
    library: guides.map((g) => ({ id: g.id, playable: Boolean(g.videoPath || g.referenceVideoId), stage: g.stage, description: g.description })),
  };
  const codes = drillCodes(lesson, ask.state.conditions);
  /* 이 질문을 시작한 동의가 지금도 그대로인가 — 보내기 직전과 답을 받은 뒤 둘 다 본다 */
  const stillAllowed = async () => (await lessonGrant(user.id)) === seat.grantId;
  const turn = await readLessonTurn(lessonMessage(ask, lesson, codes), { stillAllowed, deadline });
  await prisma.coachLog.update({
    where: { id: seat.id },
    data: {
      model: turn.model,
      ok: turn.ok,
      ms: turn.ms,
      inTok: turn.usage.input_tokens ?? 0,
      outTok: turn.usage.output_tokens ?? 0,
      cacheTok: turn.usage.cache_read_input_tokens ?? 0,
      costMicro: turn.costMicro,
    },
  });
  if (!turn.ok) return stop(turn.why === 'consent' ? 'consent' : 'outage');
  if (!(await stillAllowed())) return stop('consent');

  const reading = { ...turn.reading, drill: turn.reading.drill ? (codes.idOf.get(turn.reading.drill) ?? null) : null };
  const answer = answerOf(ask.state, reading, lesson);
  if (answer.kind === 'drill' && !answer.reply) {
    const row = lesson.library.find((r) => r.id === answer.drill);
    return say({ ...answer, reply: row ? methodLead(row) : '' }, seat.left);
  }
  return say(answer, seat.left);
}

/**
 * 마디 자리 — 코치 대화와 같은 잠금 안에서 세고 예약한다(동시에 보내도 하루 마디 · 월 상한을 넘지 않게). 요청 번호 앞에 'lesson:' 을 붙여
 * 코치 대화의 번호와 섞이지 않는다. 같은 번호가 아직 쓰는 중이면 기다리게 하고, 끝난 번호는 다시 들이지 않는다(앱은 새 번호로 보낸다).
 */
async function takeSeat(user: LessonUser, askId: string, reserve: number): Promise<{ id: string; left: number; grantId: string | null } | { why: LessonWhy }> {
  const requestId = `lesson:${askId}`;
  return prisma.$transaction(
    async (tx) => {
      await lockCoachChat(tx, user.id);
      const seats = await tx.coachLog.findMany({ where: { userId: user.id, requestId }, select: { ms: true, createdAt: true } });
      if (seats.length) return { why: seats.some((s) => s.ms === 0 && s.createdAt.getTime() > Date.now() - SEAT_HOLD_MS) ? ('busy' as const) : ('bad' as const) };
      await lockCoachBudget(tx);
      const { gate, grantId } = await lessonGate(user, reserve, tx);
      if (!gate.ok) return { why: gate.why };
      const log = await tx.coachLog.create({ data: { userId: user.id, kind: 'chat', model: 'pitch-lesson', ok: false, ms: 0, costMicro: reserve, requestId, grantId }, select: { id: true } });
      return { id: log.id, left: gate.left - 1, grantId };
    },
    { maxWait: 5_000, timeout: 10_000 }
  );
}
