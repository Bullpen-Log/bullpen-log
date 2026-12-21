import 'server-only';
import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import type { loadTodayCore } from '@/lib/report/today-data';
import {
  compact,
  exerciseNames,
  followupKind,
  weightQuery,
} from '@/lib/coach/training-decision';
import type { Speech } from '@/lib/coach/style';

type Core = Awaited<ReturnType<typeof loadTodayCore>>;
export type TrainingFocus = { exerciseId: string; version: string };
export type TrainingTurn = {
  threadId: string | null;
  floor: Date | null;
  speech: Speech;
};

// Only on the server's own Korean decision sentences. Keep labels, numbers and titles intact.
export function spokenDecision(line: string, speech: Speech) {
  if (speech !== 'casual') return line;
  return line.replace(
    /(주세요|할까요|궁금한가요|인가요|이에요|예요|[아어해여워려켜줘춰지네가나돼봐]요)(?=[.!?]|$)/gu,
    (end) => {
      if (end === '주세요') return '줘';
      if (end === '궁금한가요') return '궁금해';
      if (end === '할까요') return '할까';
      if (end === '인가요') return '이야';
      if (end === '이에요') return '이야';
      if (end === '예요') return '야';
      return end.slice(0, -1);
    }
  );
}

// Keep just a reference on the last local reply. Never put the resolved question
// or the prior evidence into the model's chat history.
export async function trainingSubject(
  userId: string,
  text: string,
  core: Core,
  shown: string[],
  agreedAt: string,
  turn: TrainingTurn
): Promise<{ text: string; focus?: TrainingFocus; clarify?: string }> {
  const names = exerciseNames(compact(text), core.library);
  const kind = followupKind(text);
  if (names.length > 1 || (!kind && !names.length)) return { text };
  const clarify =
    kind === 'choose'
      ? '어떤 운동을 고른 이유가 궁금한가요?'
      : kind === 'exclude'
        ? '어떤 운동이 빠졌는지 알려 주세요.'
        : '어떤 운동의 무게인지 알려 주세요.';
  const { threadId, floor } = turn;
  if (!threadId || !floor) return names.length ? { text } : { text, clarify };
  const session = await prisma.trainingSession.findUnique({
    where: { userId_date: { userId, date: core.midnight } },
    select: { id: true, updatedAt: true, status: true },
  });
  const version = createHash('sha256')
    .update(
      JSON.stringify([
        core.todayKey,
        agreedAt,
        core.todaySetup?.generatedAt,
        core.todaySetup?.plan,
        shown,
        session,
      ])
    )
    .digest('hex');
  if (names.length === 1) {
    const ex = names[0];
    const gear = compact(text).match(/바벨|덤벨|스미스|케틀벨|밴드|머신/);
    if (gear && !compact(ex.title).includes(gear[0]) && !ex.equipment.includes(gear[0]))
      return { text };
    return { text, focus: { exerciseId: ex.id, version } };
  }
  const prior = await prisma.coachMessage.findFirst({
    where: {
      userId,
      threadId,
      role: 'coach',
      createdAt: { gte: new Date(Math.max(+floor, Date.now() - 15 * 60_000)) },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { act: true },
  });
  const act = prior?.act as {
    localDecision?: boolean;
    trainingFocus?: TrainingFocus;
  } | null;
  const ref = act?.localDecision && act.trainingFocus;
  if (!ref || ref.version !== version) return { text, clarify };
  const ex = core.library.find((e) => e.id === ref.exerciseId);
  if (!ex || (kind === 'weight' && !shown.includes(ex.id) && !session))
    return { text, clarify };
  const resolved = ex.title + (kind === 'weight' ? ' 중량 ' : ' ') + text;
  if (
    exerciseNames(compact(resolved), core.library).length !== 1 ||
    (kind === 'weight' && !weightQuery(resolved))
  )
    return { text, clarify };
  return { text: resolved, focus: { exerciseId: ex.id, version } };
}
