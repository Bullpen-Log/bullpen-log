import { todayPrefsOf, type ReportFacts } from '@/lib/report/facts';
import {
  findFocus,
  goalForUnchosen,
  validFocus,
  type GoalFocusKey,
} from '@/lib/report/personalize';

// 'auto'는 일정을 계산하는 방법이다. 시간 자동 선택과 운동 종류 선택은 독립적이다.
const names = {
  weight: '웨이트',
  power: '파워',
  recovery: '회복',
  custom: null,
} as const;
export type DailySource = keyof typeof names;
export type DailyIntent = { sourceKind: DailySource; sourceFocus: GoalFocusKey | null };

export function dailySource(value: unknown, preferred: string | null): DailySource {
  if (
    value === 'weight' ||
    value === 'power' ||
    value === 'recovery' ||
    value === 'custom'
  )
    return value;
  if (preferred === '웨이트') return 'weight';
  if (preferred === '파워') return 'power';
  if (preferred === '회복') return 'recovery';
  return 'custom';
}

export function readDailyIntent(
  form: FormData,
  facts: ReportFacts,
  coachChangesKind = false
): DailyIntent {
  const prefs = todayPrefsOf(facts);
  const explicit = coachChangesKind ? null : form.get('sourceKind');
  const sourceKind = dailySource(explicit, prefs.preferredWorkout);
  const raw =
    explicit && form.has('sourceFocus') ? String(form.get('sourceFocus')) : prefs.focus;
  const sourceFocus =
    sourceKind === 'custom' || sourceKind === 'recovery'
      ? null
      : validFocus(goalForUnchosen(names[sourceKind]), raw);
  return { sourceKind, sourceFocus };
}

/**
 * 일일 운동 선별에만 전달할 복사본. 실제 투구 계획, 통증·재활, 성장기 투구 휴식,
 * 사용자가 지정한 다음 등판, 원본 체크인과 원본 기록은 그대로 둔다.
 * 과거 투구로 추측한 경기 날짜가 운동 부위·시간·점수로 되돌아가지 않게 한다.
 */
export function selectionFacts(facts: ReportFacts, intent?: DailyIntent): ReportFacts {
  const c = facts.condition;
  const raw = c.prefsToday ?? c.today;
  const preferredParts = (raw?.preferredParts ?? []).filter((p) => !findFocus(p));
  if (intent?.sourceFocus) preferredParts.push(intent.sourceFocus);
  const prefs = intent
    ? { preferredWorkout: names[intent.sourceKind], preferredParts }
    : undefined;
  // 맞춤의 투구 신호는 목록 확정 후에만, 운동 부위 점수는 전용 입력에서만 읽는다.
  return {
    ...facts,
    keepLoad: false,
    load: { ...facts.load, zone: null, ratio: null, acute: 0, chronic: 0 },
    patterns: {
      fatigueWindows: 0,
      longestStreak: 0,
      missingDays: 0,
      lastThrowDate: null,
      lastOutingDate: null,
      lastOutingAdjusted: null,
      lastOutingPitches: null,
      restDays: null,
      baselinePitches: null,
      recentOutings: [],
      hardOutings: [],
      gameDates: [],
      loggedYesterday: false,
    },
    condition: {
      ...c,
      throwPlanYesterday: null,
      trainingEffort: undefined,
      ...(prefs
        ? { prefsToday: prefs, today: c.today ? { ...c.today, ...prefs } : null }
        : {}),
    },
  };
}
