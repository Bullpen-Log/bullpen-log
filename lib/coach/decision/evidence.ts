import { shiftDateKey } from '@/lib/pitch-stats';
import type { Toolbox } from '@/lib/coach/ai';
import type { Line } from '@/lib/coach/pitch-grounding';
import { practiceContextKo } from '@/lib/coach/dialogue/ko-pitch';
import type { DecisionPlan } from './policy';

type Performance = {
  status: 'not_requested' | 'unavailable' | 'empty' | 'present';
  text?: string;
  completed?: { title: string; amount: string }[];
};
type Context = { performance: Performance; hints: string[] };

// Existing providers remain the only readers. Never expose the local load
// index, check-in rows, identities or the raw rationale from the generator.
export async function gatherContextKo(
  plan: DecisionPlan,
  input: {
    today: string;
    said: string;
    history: readonly Line[];
    run: Toolbox['run'];
    pending: () => Promise<boolean>;
  }
): Promise<Context> {
  const hints: string[] = [];
  const unused: Performance = { status: 'not_requested' };
  if (!plan.enabled || plan.privateReply || plan.access === 'none')
    return { performance: unused, hints };
  if (plan.single)
    hints.push(
      '이번 요청에서는 요청한 시점에 할 행동 한 가지만 말한다. 별도 기록이나 다음 단계는 붙이지 않는다.'
    );
  else if (plan.concise)
    hints.push('확인한 핵심만 한 문장으로 답한다. 꼭 필요한 안전 안내는 유지한다.');
  const q = input.said.replace(/\s/g, '');
  if (
    /제구|연습|투구|구종|강도|코스|불펜|그럼.{0,8}비교/.test(q) &&
    !/친구|후배|동생|다른선수|웨이트|세트|운동|어제|지난|던졌|다른얘기|새목표/.test(q)
  ) {
    const practice = practiceContextKo(input.history);
    if (practice)
      hints.push(
        '직전 대화에서 선수가 정한 연습 의향은 ' +
          practice.pitch +
          ' ' +
          practice.aim +
          (practice.effort == null
            ? ', 힘은 미정이다.'
            : ', 힘은 ' + practice.effort + '%다.') +
          ' 실제 투구 기록이나 저장한 목표가 아니다. 이번 말에서 정정하거나 철회한 항목을 우선한다. 희망 비율은 앱 강도 점수로 환산하지 않는다.'
      );
  }
  if (
    /제안|누르|승인|적용|아까.{0,8}변경/.test(q) &&
    (await input.pending().catch(() => false))
  )
    hints.push(
      '확인 전인 제안이 있다. 어떤 종목이 바뀌었다는 근거는 아니다. 현재 목록과 제안, 수행 기록을 구분한다.'
    );
  if (plan.access === 'read' || plan.access === 'lookup')
    hints.push(
      '이번 요청은 읽기 전용이다. 실제 기록·선수의 말·가정·이전 조언을 구분한다. 빠진 정보가 선택을 바꿀 때만 한 가지를 묻는다. 저장이나 카드 발급을 먼저 제안하지 않는다.'
    );
  if (!plan.preload) return { performance: unused, hints };
  const day = shiftDateKey(input.today, -1);
  const record = await input
    .run('read_workouts', { from: day, to: day })
    .catch(() => null);
  if (!record || record.error || !record.workoutStatus) {
    hints.push(
      '어제 운동 기록을 확인하지 못했다. 기록이 비었거나 운동을 쉬었다고 단정하지 않는다.'
    );
    return { performance: { status: 'unavailable' }, hints };
  }
  hints.push(
    '어제 운동 조회 결과이다. 예정한 일정과 실제 완료한 운동을 구분한다. 빈 기록은 운동을 안 했다는 뜻이 아니다. 같은 날짜를 다시 조회하지 않는다.\n' +
      record.text
  );
  return {
    performance: {
      status: record.workoutStatus,
      text: record.text,
      completed: record.completed,
    },
    hints,
  };
}
