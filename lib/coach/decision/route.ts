import type { CoachLocale } from '@/lib/coach/locale';
import type { Line } from '@/lib/coach/pitch-grounding';
import { compoundRequest } from '@/lib/coach/dialogue/compound-request';
import { targetReferenceKo } from '@/lib/coach/dialogue/ko-continuity';
import { durationRequest } from '@/lib/coach/dialogue/duration-request';
import { liveIntent, type LiveView } from '@/lib/coach/dialogue/live-request';
import { targetRequest } from '@/lib/coach/dialogue/target-request';

type Row = { id: string; title: string };
type RequestInput = {
  said: string;
  locale: CoachLocale;
  live?: LiveView;
  rows: readonly Row[];
  minutes: number;
  library: readonly Row[];
  history: readonly Line[];
  resolveReference: boolean;
};

// Parsing is pure. Null means a recognized but unsafe/ambiguous request,
// undefined means no match. Do not let a refusal fall through to another edit.
export function resolveWorkoutRequest(input: RequestInput) {
  const { said, locale, live, rows, minutes, library, history } = input;
  const active = live && liveIntent(said, locale) ? live : undefined;
  const bundle = active
    ? undefined
    : compoundRequest(said, rows, minutes, locale, library);
  const reference =
    input.resolveReference && !live && !bundle
      ? targetReferenceKo(said, history, rows)
      : undefined;
  const individual =
    active || bundle ? undefined : targetRequest(reference?.text ?? said, rows, locale);
  const target =
    active || bundle || individual !== undefined
      ? undefined
      : durationRequest(said, minutes, locale);
  const kind = active
    ? 'live'
    : bundle
      ? 'refuse' in bundle
        ? 'refusal'
        : 'compound'
      : reference?.ambiguous || individual === null || target === null
        ? 'clarify'
        : individual
          ? 'exercise'
          : target
            ? 'duration'
            : 'none';
  return { active, bundle, reference, individual, target, kind } as const;
}
export type WorkoutRoute = ReturnType<typeof resolveWorkoutRequest>['kind'];

export function responseRoute(
  immediate: string | null | undefined,
  ambiguous: boolean,
  local: string | null | undefined,
  casual: boolean
) {
  const clarification = ambiguous
    ? casual
      ? '어느 운동을 바꿀까? 종목을 하나만 짚어 줘. 아직 바꾼 건 없어.'
      : '어느 운동을 바꿀까요? 종목을 하나만 알려 주세요. 아직 바뀐 건 없어요.'
    : null;
  return {
    decision: immediate ?? clarification ?? local,
    source: immediate
      ? 'safety'
      : clarification
        ? 'clarification'
        : local
          ? 'verified'
          : 'model',
  } as const;
}
