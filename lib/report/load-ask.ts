import { dayKindOf } from '@/lib/engine/microcycle';
import type { ReportFacts } from '@/lib/report/facts';
import { ACWR_ZONES } from '@/lib/pitch-stats';

/**
 * 부하가 높다는 까닭 — 있으면 앱이 만들기 전에 '강도를 낮출까요? [낮추기 | 그대로]'를 묻는다(2026-12-07 김민: 부하로 강도를 정하지 말고
 * 묻기만, 강도는 사용자가 정한다). 그대로를 고르면 keepWorkout → facts.keepLoad 로 아래 신호가 모두 꺼진다(같은 목록 — 하나를 더하면 둘 다).
 * 등판 일정 · 몸 상태 · 통증은 묻지 않는다(그날은 앱이 정한다). 회복을 고른 날은 이미 가벼워 묻지 않는다. 순수 — 시험이 부른다.
 */
export function loadAskReasons(
  facts: ReportFacts,
  workout: { zone: string | null; ratio: number | null } | null
): string[] {
  const f = { ...facts, keepLoad: false };
  const out: string[] = [];
  if (workout && (workout.zone === 'caution' || workout.zone === 'danger')) {
    const ratio = workout.ratio != null ? ` ${workout.ratio.toFixed(2)}` : '';
    out.push(`운동 부하 지수${ratio} · ${ACWR_ZONES[workout.zone].label}`);
  }
  if (f.load.zone === 'danger') out.push('투구 부하가 위험 구간이에요');
  else if (f.load.zone === 'caution') out.push('투구 부하가 주의 구간이에요');
  const dk = dayKindOf(f);
  if (dk.rule === 'hard') out.push('오늘 많이 던졌어요');
  else if (dk.rule === 'moderateSpike') out.push('어제 던진 데다 최근 운동이 힘들었어요');
  else if (dk.shorten) out.push(dk.afterOuting ? '어제 등판한 다음 날이에요' : '어제 실전 강도로 많이 던졌어요');
  if (dk.rule !== 'moderateSpike' && f.condition.trainingEffort?.spikeFlag === true) out.push('최근 운동이 평소보다 힘들었어요');
  return out;
}
