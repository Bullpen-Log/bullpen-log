import 'server-only';
import { prisma } from '@/lib/prisma';
import { coachAiConsentFor, healthConsentFor } from '@/lib/analysis-consent-store';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { shiftDateKey } from '@/lib/pitch-stats';
import { compact } from '@/lib/coach/training-decision';
import { readDailyPlan } from '@/lib/report/daily-plan';
import { readCards, type ShownCard } from '@/lib/coach/card';
import { offerToken } from '@/lib/coach/workout-offer';
import {
  resultLine,
  resultSummary,
  resultWindow,
  workoutResult,
  type WorkoutResult,
} from '@/lib/coach/workout-result';

// Scope callers to active paid coach surfaces. Rebuild from current owned records
// on read so deleting a set, reopening or undoing can't leave stale completion flags.
export async function workoutResults(
  userId: string,
  today: string,
  first: string,
  last: string
) {
  const [health, ai] = await Promise.all([
    healthConsentFor(userId),
    coachAiConsentFor(userId),
  ]);
  if (!health.valid || !health.current || !ai.valid || !ai.current) return [];
  const cutoff = new Date(
    Math.max(Date.parse(health.current.agreedAt), Date.parse(ai.current.agreedAt))
  );
  const date = { gte: dbDate(first), lte: dbDate(last < today ? last : today) };
  const setups = await prisma.dailyTrainingSetup.findMany({
    where: { userId, date, generatedAt: { gte: cutoff } },
    select: { date: true, plan: true, generatedAt: true },
    orderBy: { date: 'desc' },
    take: 7,
  });
  const ids = setups.flatMap((s) => {
    const p = readDailyPlan(s.plan);
    const id = p?.volume?.exerciseId;
    return typeof id === 'string' ? [id] : [];
  });
  if (!ids.length) return [];
  const [sessions, names] = await Promise.all([
    prisma.trainingSession.findMany({
      where: { userId, date },
      select: {
        date: true,
        startedAt: true,
        plan: true,
        status: true,
        sets: {
          where: {
            userId,
            exerciseId: { in: ids },
            enteredById: null,
            orgEventId: null,
            recordedAt: { gte: cutoff },
          },
          select: { exerciseId: true, setNo: true, reps: true, holdSeconds: true },
        },
      },
    }),
    prisma.exerciseVideo.findMany({
      where: { id: { in: ids } },
      select: { id: true, title: true },
    }),
  ]);
  const results: WorkoutResult[] = [];
  for (const setup of setups) {
    const day = keyOfDbDate(setup.date);
    const id = readDailyPlan(setup.plan)?.volume?.exerciseId;
    const row = workoutResult(
      day,
      today,
      setup,
      sessions.find((s) => keyOfDbDate(s.date) === day),
      names.find((n) => n.id === id)?.title
    );
    if (row) results.push(row);
  }
  return results;
}

export async function workoutResultReply(
  userId: string,
  today: string,
  question: string
) {
  const { first, last, week } = resultWindow(question, today);
  const all = await workoutResults(userId, today, first, last);
  const q = compact(question);
  // Specific equipment takes precedence over a shorter name embedded in the question.
  const named = all.filter((r) => q.includes(compact(r.title)));
  const best = Math.max(0, ...named.map((r) => compact(r.title).length));
  const terms =
    q.match(
      /스쿼트|벤치|프레스|런지|데드리프트|로우|바벨|덤벨|풀업|풀다운|푸시업|숄더|인클라인/g
    ) ?? [];
  const rows = named.length
    ? named.filter((r) => compact(r.title).length === best)
    : all.filter((r) => terms.every((t) => compact(r.title).includes(t)));
  if (!rows.length)
    return '이 기간에는 코치와 세트 수를 조정한 운동을 확인할 수 없어요.';
  if (week && rows.length > 1) return resultSummary(rows, 'ko')!;
  const r = rows[0];
  const day =
    r.day === today
      ? '오늘'
      : r.day === shiftDateKey(today, -1)
        ? '어제'
        : Number(r.day.slice(5, 7)) + '월 ' + Number(r.day.slice(8)) + '일';
  return (
    day +
    ' ' +
    r.title +
    ' · ' +
    r.before +
    '세트 → ' +
    r.after +
    '세트\n' +
    resultLine(r, true)
  );
}

// Presentation only. Never rewrite a receipt, its undo state, or the unread count.
export async function showWorkoutResults(
  userId: string,
  today: string,
  rows: readonly { id: string; act: unknown }[],
  messages: readonly { id: string; cards: ShownCard[] }[]
) {
  const first = shiftDateKey(today, -6);
  const links = new Map<string, { day: string; ref: string }>();
  for (const m of rows) {
    for (const card of readCards(m.act) ?? []) {
      const args = card.args as Record<string, unknown> | undefined;
      if (
        card.tool !== 'change_today' ||
        !card.done ||
        !card.receipt ||
        card.receipt.undone ||
        args?.kind !== 'workout_offer' ||
        typeof args.day !== 'string' ||
        args.day < first ||
        args.day > today ||
        typeof args.token !== 'string'
      )
        continue;
      links.set(m.id + '/' + card.id, {
        day: args.day,
        ref: offerToken(['result', args.token]),
      });
    }
  }
  if (!links.size) return;
  const results = await workoutResults(userId, today, first, today);
  for (const m of messages)
    for (const c of m.cards) {
      const link = links.get(m.id + '/' + c.id);
      if (!link || !c.receipt) continue;
      const row = results.find((r) => r.day === link.day && r.ref === link.ref);
      if (!row || row.state === 'pending') continue;
      c.receipt = {
        ...c.receipt,
        line: [c.receipt.line, resultLine(row)].filter(Boolean).join('\n'),
      };
    }
}
