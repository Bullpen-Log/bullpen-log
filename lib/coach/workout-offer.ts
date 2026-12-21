import { createHash, randomUUID } from 'node:crypto';
import type { CoachId, Speech } from '@/lib/coach/style';
import type { CoachLocale } from '@/lib/coach/locale';
import type { DailyPlan } from '@/lib/report/daily-plan';
import type { ThemedExercise } from '@/lib/report/theme';
import { dailyRole, overheadPress } from '@/lib/report/daily-roles';
import {
  measuredMinutes,
  lowerOne,
  tiredLifts,
  type WorkoutSignals,
} from '@/lib/report/custom-workout';
import { intensityLevel } from '@/lib/exercise-meta';
import { approvedSetWhy, approvedSets } from '@/lib/report/coach-set-change';
import { planPrescription } from '@/lib/report/volume';

type Lift = ThemedExercise & { title: string };
export type OfferChange = {
  id: string;
  title: string;
  before: number;
  after: number;
  reason: 'pitch' | 'local';
};

// 제안과 수락은 동일한 한 종목만 본다. 맞춤·회복·프로그램·이미 감량된 일정은 건드리지 않는다.
export function workoutOffer(
  plan: DailyPlan,
  byId: ReadonlyMap<string, Lift>,
  signals: WorkoutSignals
): OfferChange | null {
  if (
    !['weight', 'power'].includes(plan.sourceKind ?? '') ||
    plan.program ||
    plan.programFallback ||
    plan.unavailable ||
    plan.volume ||
    plan.coachVolume ||
    !['upper', 'lower'].includes(plan.theme.key) ||
    !['근력 향상', '파워 향상'].includes(plan.goal ?? '') ||
    plan.picks.some((p) => p.manual || !byId.has(p.exerciseId))
  )
    return null;
  const choices = plan.picks
    .filter((p) => p.slot === 'main' && !p.coachTarget)
    .map((p) => byId.get(p.exerciseId)!);
  const local = tiredLifts(plan, signals.evidence);
  const tired = new Set(local.map((t) => t.pick.exerciseId));
  const priority = (ex: Lift) =>
    signals.highPitch && overheadPress(ex.id) ? 0 : tired.has(ex.id) ? 1 : 2;
  choices.sort(
    (a, b) =>
      priority(a) - priority(b) ||
      intensityLevel(b.intensity) - intensityLevel(a.intensity)
  );
  for (const ex of choices) {
    const role = dailyRole(ex.id)?.role;
    if (role !== '근력 본운동' && role !== '파워') continue;
    if (
      !tired.has(ex.id) &&
      !(
        signals.highPitch &&
        (overheadPress(ex.id) || intensityLevel(ex.intensity) >= 4)
      )
    )
      continue;
    const volume = lowerOne(plan, ex, '제안');
    if (!volume) continue;
    const before = planPrescription(ex, plan).sets!;
    return {
      id: ex.id,
      title: ex.title,
      before,
      after: before - 1,
      reason:
        signals.highPitch && (!tired.has(ex.id) || overheadPress(ex.id))
          ? 'pitch'
          : 'local',
    };
  }
  return null;
}
const copy = {
  ko: {
    pitch: '최근 투구량이 많았어요.',
    local: '오늘 쓸 부위를 최근에 많이 훈련했어요.',
    question: '오늘은 한 세트 줄여 볼까요? 원래대로 해도 돼요.',
    title: '오늘 운동 조정 제안',
    unit: '세트',
    cta: '한 세트 줄이기',
  },
  en: {
    pitch: 'Your recent throwing volume was high.',
    local: 'You recently trained one of today’s muscle groups heavily.',
    question:
      'Would you like to take one set off a single exercise? You can also keep your plan.',
    title: 'Adjustment for today',
    unit: ' sets',
    cta: 'Remove one set',
  },
  ja: {
    pitch: '最近の投球量が多めです。',
    local: '今日使う部位を最近多く鍛えています。',
    question:
      '今日は1種目だけ1セット減らしますか？今の予定をそのまま使うこともできます。',
    title: '今日の運動の調整案',
    unit: 'セット',
    cta: '1セット減らす',
  },
};
type OfferVoice = { coach: CoachId; speech: Speech };
function offerKorean(change: OfferChange, voice: OfferVoice) {
  const casual = voice.speech === 'casual';
  const why = casual
    ? change.reason === 'pitch'
      ? '최근 투구량이 많았어.'
      : '오늘 쓸 부위를 최근에 많이 훈련했어.'
    : copy.ko[change.reason];
  const keep = casual ? '원래대로 해도 돼.' : '원래대로 해도 돼요.';
  if (voice.coach === 'kang')
    return [
      casual ? '오늘은 한 세트 줄이는 걸 권해.' : '오늘은 한 세트 줄이는 걸 권해요.',
      why,
      keep,
    ].join(' ');
  if (voice.coach === 'choi') {
    const sets = change.before + '세트에서 ' + change.after + '세트로';
    return [why, sets + (casual ? ' 줄여 볼까?' : ' 줄여 볼까요?'), keep].join(' ');
  }
  if (voice.coach === 'park')
    return [
      why,
      casual ? '오늘은 한 세트 줄여 볼까?' : '오늘은 한 세트 줄여 볼까요?',
      casual ? '원래대로 해도 돼.' : '원래대로 해도 괜찮아요.',
    ].join(' ');
  return (
    why +
    ' ' +
    (casual ? '오늘은 한 세트 줄여 볼까? 원래대로 해도 돼.' : copy.ko.question)
  );
}
export function offerMessage(
  change: OfferChange,
  locale: CoachLocale,
  day: string,
  token: string,
  voice: OfferVoice = { coach: 'ai', speech: 'polite' }
) {
  const c = copy[locale];
  return {
    text:
      locale === 'ko'
        ? offerKorean(change, voice)
        : c[change.reason] + ' ' + c.question,
    act: {
      cards: [
        {
          // A tap on a cached message must never approve its replacement.
          id: 'wo-' + randomUUID(),
          tool: 'change_today',
          title: c.title,
          cta: c.cta,
          lines: [
            change.title +
              ' · ' +
              change.before +
              c.unit +
              ' → ' +
              change.after +
              c.unit,
          ],
          args: { kind: 'workout_offer', day, token },
        },
      ],
    },
  };
}
export function offerToken(snapshot: unknown) {
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}
export function acceptedPlan(
  plan: DailyPlan,
  byId: ReadonlyMap<string, Lift>,
  change: OfferChange,
  locale: CoachLocale
): DailyPlan | null {
  const ex = byId.get(change.id);
  if (
    !ex ||
    planPrescription(ex, plan).sets !== change.before ||
    change.after !== change.before - 1
  )
    return null;
  const volume = lowerOne(plan, ex, approvedSetWhy[locale]);
  if (!volume) return null;
  const { id, before, after } = change;
  const next = {
    ...plan,
    volume,
    coachSetChange: { id, before, after, reason: change.reason },
  };
  if (!approvedSets(next, ex)) return null;
  return { ...next, estimatedMinutes: measuredMinutes(next, byId) };
}
