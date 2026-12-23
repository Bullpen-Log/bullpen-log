import { focusPointLabel } from '@/lib/exercise-meta';
import { selectorRecord } from '@/lib/mechanics/drill-selector';
import { drillNeeds, type LessonPick } from '@/lib/mechanics/lesson-match';

/** 드릴 한 줄(드릴 영상 · 레슨)의 셈 — 순수 파일. 분류 표(drill-selector-data)에 있으면 그 준비물 · 목적, 없으면 등록된 값만. 지어내지 않는다 */
export function drillLine(id: string, focusPoints: readonly string[], equipment: readonly string[] = []): string {
  const d = selectorRecord(id);
  if (!d) return [focusPoints[0] ? focusPointLabel(focusPoints[0]) : null, ...equipment].filter(Boolean).join(' · ');
  const { tools, place } = drillNeeds(d);
  return [d.goals[0], tools.length ? tools.join(' · ') : '맨몸', ...place].filter(Boolean).join(' · ');
}
/** 도구 없이 할 수 있나(필요한 공간은 도구가 아니다) */
export function needsNoGear(id: string, equipment: readonly string[]): boolean {
  const d = selectorRecord(id);
  return d ? drillNeeds(d).tools.length === 0 : equipment.length === 0;
}
/** 레슨 추천 한 줄 — 이번 조건에서 쓰는 준비물과 필요한 공간 */
export const pickLine = (p: Pick<LessonPick, 'kit' | 'place'>) => [p.kit.length ? p.kit.join(' · ') : '맨몸', ...p.place].join(' · ');
