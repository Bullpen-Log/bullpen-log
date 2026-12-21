import { ADULT_AGE, AGE_PITCH_LIMITS, HIGH_VOLUME_MIN_REST, HIGH_VOLUME_PITCHES, REST_REQUIREMENTS, REST_REQUIREMENTS_YOUTH, UNKNOWN_AGE_DAILY_MAX, YOUTH_AGE_THRESHOLD, YOUTH_REST_TABLE_THROUGH_AGE } from '@/lib/report/plan';
import { BELOW_USUAL_GAP, HARD_OUTING_MIN_LOAD, HARD_OUTING_MIN_PITCHES } from '@/lib/report/facts';
import { LOW_CONDITION_THRESHOLD, SHORT_SLEEP_QUALITY } from '@/lib/checkin';
import { VOLUME_MAX_SETS, VOLUME_MIN_SETS } from '@/lib/report/volume';
import { BREAK_LONG_FROM_DAYS, BREAK_SHORT_FROM_DAYS, RAISE_BIG_LOWER, RAISE_OTHER } from '@/lib/workout/free-weight';
import { ACUTE_WINDOW_DAYS, ACWR_TARGET_MAX, CHRONIC_WINDOW_DAYS } from '@/lib/pitch-stats';

/**
 * 앱 기준 숫자의 출처(COACH-V2-1216 1단계) — '왜 이 숫자야?'에 답하는 재료. 순수 파일. 숫자는 엔진 상수에서 그대로 꺼낸다(여기 따로 적지 않는다).
 * 앱 규칙과 바깥 연구 주장을 가른다: origin 'app' 은 앱이 정한 선(모든 투수에게 맞는 연구 결론이 아니다), 'guideline' 은 나이별 지침을 바탕으로 앱이 쓰는 표.
 * 나이별 두 표는 2026-12-16 공식 페이지 두 곳과 맞춰 봤다(docs/coach/knowledge-ledger.md). 앱 표와 다른 곳은 limit 에 적는다 — 지침 이름 · 링크는 주지 않는다.
 */
export type RuleOrigin = { id: string; label: string; keys: RegExp; value: string; origin: 'app' | 'guideline'; code: string; limit: string };

const rest = (t: readonly { minPitches: number; restDays: number }[]) => t.filter((r) => r.restDays > 0).map((r) => `${r.minPitches}구 이상 ${r.restDays}일`).join(' · ');
const up = (r: number) => `${Math.round((r - 1) * 1000) / 10}%`;

export const RULE_ORIGINS: readonly RuleOrigin[] = [
  { id: 'age-cap', label: '나이별 하루 투구 한도', keys: /하루.*한도|나이.*한도|몇\s*구까지|daily (?:pitch )?(?:limit|cap|max)|pitch (?:limit|count limit)|投球数?の?(?:上限|制限)|上限/i, value: `${AGE_PITCH_LIMITS.filter((r) => r.throughAge < ADULT_AGE).map((r) => `만 ${r.throughAge}세까지 ${r.dailyMax}구`).join(' · ')} · 만 ${ADULT_AGE}세부터 나이 한도 없음 · 나이 모름 ${UNKNOWN_AGE_DAILY_MAX}구`, origin: 'guideline', code: 'lib/report/plan.ts AGE_PITCH_LIMITS', limit: '공개 경기 지침과 앱 표 모두 만 7~8세는 하루 최대 50구다. 지침에는 만 19~22세 120구도 있고, 만 19세부터 나이 한도를 두지 않는 것은 앱이 정한 것이다. 경기 규정 · 전문가의 제한이 더 낮으면 그쪽이 먼저다' },
  { id: 'rest-days', label: '던진 뒤 쉬는 날', keys: /쉬는\s*날|휴식일|며칠\s*쉬|rest days?|days? off|休養|休み|中\d日/i, value: `만 ${YOUTH_REST_TABLE_THROUGH_AGE + 1}세 이상 ${rest(REST_REQUIREMENTS)} / 만 ${YOUTH_REST_TABLE_THROUGH_AGE}세 이하 ${rest(REST_REQUIREMENTS_YOUTH)} / 강도와 상관없이 ${HIGH_VOLUME_PITCHES}구 이상이면 ${HIGH_VOLUME_MIN_REST}일`, origin: 'guideline', code: 'lib/report/plan.ts REST_REQUIREMENTS', limit: '만 18세 이하 경기에서는 실제 경기 구수로 정한 최소 휴식을 체감 강도로 줄이지 않는다. 만 17~18세는 공개 지침이 81구부터 4일인데 앱은 76구부터라 더 엄격하다. 성인에게 같은 표를 쓰는 것과 공 수를 체감 강도로 환산해 쓰는 것은 앱이 정한 방식이다' },
  { id: 'load-index', label: '부하 지수의 구간', keys: /부하\s*지수|급성|만성|acwr|workload ratio|load index|負荷(?:指数|比)/i, value: `최근 ${ACUTE_WINDOW_DAYS}일을 최근 ${CHRONIC_WINDOW_DAYS}일 평균과 견준 값 · ${ACWR_TARGET_MAX} 까지를 적정으로 본다`, origin: 'app', code: 'lib/pitch-stats.ts ACWR_TARGET_MAX', limit: '부상을 예측하는 값이 아니다. 기록이 빠지면 낮거나 높게 나온다' },
  { id: 'hard-outing', label: '세게 던진 날', keys: /세게\s*던진|힘든\s*등판|hard outing|hard throwing day|強く投げた日/i, value: `투구 수 × 체감 강도(%) ${HARD_OUTING_MIN_LOAD} 이상, 또는 전력에 가까운 공 ${HARD_OUTING_MIN_PITCHES}구 이상`, origin: 'app', code: 'lib/report/facts.ts HARD_OUTING_MIN_LOAD', limit: '체감 강도는 선수가 고른 값이다' },
  { id: 'youth-line', label: '성장기 기준 나이', keys: /성장기|youth (?:line|age|limit)|growth|成長期/i, value: `만 ${YOUTH_AGE_THRESHOLD}세 미만`, origin: 'app', code: 'lib/report/plan.ts YOUTH_AGE_THRESHOLD', limit: '성장 속도는 사람마다 다르다. 앱이 나이로만 나눈 선이다' },
  { id: 'low-condition', label: '낮은 컨디션', keys: /컨디션.*(?:낮|기준|몇)|low condition|readiness|体調.*(?:低|基準)/i, value: `컨디션 ${LOW_CONDITION_THRESHOLD} 이하, 또는 평소보다 ${BELOW_USUAL_GAP}점 이상 낮음 · 잠의 질 ${SHORT_SLEEP_QUALITY} 이하`, origin: 'app', code: 'lib/checkin.ts LOW_CONDITION_THRESHOLD', limit: '체크인에 스스로 고른 값으로만 판단한다' },
  { id: 'weight-step', label: '다음 무게', keys: /무게.*(?:올|늘|얼마)|증량|weight (?:jump|increase|step)|add weight|重量.*(?:上げ|増)/i, value: `하체 큰 운동 ${up(RAISE_BIG_LOWER)} · 그 밖 ${up(RAISE_OTHER)}`, origin: 'app', code: 'lib/workout/free-weight.ts RAISE_BIG_LOWER', limit: '목표를 두 번 연속 채운 뒤에만 쓴다' },
  { id: 'set-range', label: '본운동 세트 수', keys: /세트\s*(?:수|몇)|몇\s*세트|how many sets|number of sets|セット数/i, value: `${VOLUME_MIN_SETS}~${VOLUME_MAX_SETS}세트`, origin: 'app', code: 'lib/report/volume.ts VOLUME_MIN_SETS', limit: '그날 몸 신호로 줄 수 있다' },
  { id: 'layoff', label: '쉬었다 돌아온 뒤 무게', keys: /쉬었다|오랜만|공백|layoff|time off|coming back|久しぶり|ブランク/i, value: `${BREAK_SHORT_FROM_DAYS}일부터 조금, ${BREAK_LONG_FROM_DAYS}일부터 더 낮춘다`, origin: 'app', code: 'lib/workout/free-weight.ts BREAK_SHORT_FROM_DAYS', limit: '부상으로 쉬었으면 전문가의 계획이 먼저다' },
];

/** 물음에 맞는 기준들 — 없으면 빈 목록(지어내지 않는다) */
export const originsFor = (topic: string): RuleOrigin[] => RULE_ORIGINS.filter((r) => r.keys.test(topic.normalize('NFKC')) || topic.includes(r.label)).slice(0, 2);

/** 모델에 주는 글 */
export function originText(topic: string): string {
  const hit = originsFor(topic);
  if (!hit.length)
    return '그 숫자의 출처를 앱에서 찾지 못했다. 어디서 나온 숫자인지 모른다고 말하고, 논문 · 기관 · 링크를 지어내지 않는다.';
  return [
    ...hit.map((r) => `- ${r.label}: ${r.value}. ${r.origin === 'app' ? '앱 엔진이 정한 규칙이다(모든 투수에게 맞는 연구 결론이 아니다).' : '공개된 나이별 투구 지침을 바탕으로 앱이 쓰는 표다(2026-12-16에 공식 표와 맞춰 봤다).'} 한계: ${r.limit}.`),
    '이 글의 숫자만 쓴다. 연구가 증명했다 · 모든 투수에게 맞다고 말하지 않고, 자료 이름 · 링크를 지어내지 않는다.',
  ].join('\n');
}
