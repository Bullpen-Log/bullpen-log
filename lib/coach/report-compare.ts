import { compareDeltaText, compareRangeText, type PreviousComparison } from '@/lib/pitch-3d/v2/compare-view';
import { coachReportLabel } from '@/lib/coach/report-context';

/**
 * 3D 전후 비교의 모델 글(COACH-V2-5000-R2) — 견줄 수 있나는 앱의 리포트 화면과 같은 규칙(lib/mechanics/comparison.ts compareAnalysis)이 정한다: 산식 · 엔진 ·
 * 던지는 손 · 지면 · 원본이 다르면 숫자를 주지 않고 그 까닭만. 같은 규칙이라도 촬영 자리 · 배율 · 세기가 같았는지는 선수만 알아서, 화면처럼 선수가
 * 이번 말에서 같다고 했을 때만 숫자를 준다(모델이 같았다고 해도 안 된다). 순수 파일.
 */
const SAME = /(?:같은|똑같은|동일한)\s*(?:자리|위치|곳|조건|세팅|각도)|똑같이\s*찍|조건(?:이|은|도)?\s*(?:같|똑같|동일)|\bsame\s+(?:spot|place|position|setup|conditions?|angle|way)\b|(?:同じ(?:場所|位置|条件|角度|設定)|同じように撮)/i;
const DIFFERENT = /(?:자리|위치|곳|조건|세팅|각도)(?:가|이|는|은)?\s*(?:아니|아닌|달랐|달라|다르|다른)|같지\s*않|\b(?:not|wasn[’']?t|isn[’']?t|different)\b[^.!?]{0,20}\b(?:same|spot|place|position|setup|conditions?|angle)\b|(?:場所|位置|条件|角度)(?:が|は)?(?:違|ちが)|同じ(?:場所|位置|条件|角度)(?:では|じゃ)(?:ない|なかった|ありません)/i;
export const sameSetupSaid = (said: string): boolean => SAME.test(said) && !DIFFERENT.test(said);

export function compare3dText(a: { latest: string | null; previous: string | null; comparison: PreviousComparison | null; confirmed: boolean }): string {
  const head = `3D 동작 분석 비교(가장 최근 ${a.latest ?? '찍은 날 모름'} · 그 앞 ${a.previous ?? '찍은 날 모름'}):`;
  const c = a.comparison;
  if (!c) return '견줄 앞 분석이 없다(끝난 분석이 하나뿐이거나 앞 분석을 읽지 못했다). 변화를 말하지 않는다.';
  if (!c.compared) return `${head}\n앱이 숫자를 견주지 않는다. 까닭: ${c.reason ?? '비교 조건을 확인하지 못했다.'}\n좋아졌다 · 나빠졌다고 말하지 않고 이 까닭을 쉬운 말로 알린다. 이름이 같아도 계산이 다르면 같은 수치로 보지 않는다.`;
  const names = c.rows.map((r) => coachReportLabel(r.element));
  if (!a.confirmed) return `${head}\n견줄 수 있는 항목: ${[...new Set(names)].join(' · ') || '없음'}. 다만 같은 자리 · 배율 · 세기로 찍었는지 선수가 말하지 않았다. 숫자를 말하지 말고 두 번 다 같은 자리와 세기로 찍었는지 한 번만 묻는다.`;
  return [
    head,
    '선수가 같은 조건이라고 했다. 앱이 견준 값:',
    ...c.rows.map((r) => `- ${coachReportLabel(r.element)}(${r.label}): ${compareRangeText(r.element, r.unit, r.before, r.after)} (차이 ${compareDeltaText(r.unit, r.delta)})`),
    `${c.note} 한 번 찍은 것끼리의 차이라 훈련 효과나 원인으로 단정하지 않는다.`,
  ].join('\n');
}
