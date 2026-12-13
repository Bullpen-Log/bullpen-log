import { movement } from '@/lib/report/daily-movements';

/**
 * 암케어와 겹친 팔 운동인가 — 그날 암케어 루틴(쉬기 아님)이나 일정 밖에서 이미 한 운동과 같은 팔 동작(이두 · 삼두)이면 운동 목록에서 가린다.
 * 트레이닝 화면(today-data.ts)과 그날 기록 · 홈 운동 링(training-history.ts)이 이 판정 하나를 쓴다. 한쪽만 가리면 운동을 다 해도
 * 링이 6/7 에 멈추고 가린 운동이 '빠뜨린 운동'으로 남았다(2026-12-13 점검). 근력 프로그램 날은 가리지 않는다.
 */
export function armcareCovered(input: {
  /** 그날 암케어 루틴의 운동(쉬는 날로 골랐으면 빈 목록) */
  routineIds: readonly string[];
  /** 그날 완료한 운동 — 암케어 체크 포함 */
  doneIds: Iterable<string>;
  /** 저장한 일정의 운동 */
  planIds: readonly string[];
  program: boolean;
}): (id: string) => boolean {
  if (input.program) return () => false;
  const inPlan = new Set(input.planIds);
  const arms = new Set<string>();
  for (const id of input.routineIds) {
    const arm = movement(id).arm;
    if (arm) arms.add(arm);
  }
  for (const id of input.doneIds) {
    const arm = inPlan.has(id) ? undefined : movement(id).arm;
    if (arm) arms.add(arm);
  }
  return (id) => {
    const arm = movement(id).arm;
    return arm != null && arms.has(arm);
  };
}
