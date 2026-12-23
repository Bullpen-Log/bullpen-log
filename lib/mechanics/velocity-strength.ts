/**
 * 비시즌 구속 훈련의 별도 웨이트 · 스프린트(VELO-16W-01) — 원문 29~36쪽 예시표 396줄을 읽고, 코치가 확인한 6주 · 주 3일 일정을 날짜로 편다.
 * 순수 파일이다.
 *
 * 규칙(설계 '처방 입력 사양 — 별도 웨이트' · '근력 및 스프린트')
 *   - 시즌 전(30~32쪽 216줄)과 시즌 중(34~36쪽 180줄)은 따로 된 6주 예시다. 16주 투구표에 자동으로 반복하지 않는다 — 사용자가 고른 한 묶음만.
 *   - 표의 순서(1~4 · A1/A2 …)와 주차마다 다른 세트 · 강도 · 휴식을 그대로 쓴다. 비슷한 운동도 그 표의 수치를 따른다.
 *   - '원문 단위 확인 전 잠금' 줄(31쪽 스쿱 토스 4~5주 · 35쪽 오버헤드 프레스 1~3주)은 코치가 분량을 적어야 등록할 수 있다(코치 지정).
 *   - '약어·거리 확인' 줄은 원문 값 그대로 보이고 확인 필요를 붙인다.
 *   - 날짜 충돌(회복 · 휴식 · 경기일)은 lib/mechanics/throwing-velo.ts 가 투구 일정과 맞대어 막는다.
 */
import { addDays } from '@/lib/mechanics/throwing-days';
import { VELOCITY_STRENGTH_CSV } from '@/lib/mechanics/velocity-strength-table';

export type VeloSeason = 'off' | 'in';
export const VELO_SEASONS: readonly { key: VeloSeason; label: string; csv: string; pages: string }[] = [
  { key: 'off', label: '비시즌', csv: '비시즌', pages: '30–32' },
  { key: 'in', label: '시즌 중', csv: '시즌 중', pages: '34–36' },
];
export const isVeloSeason = (x: unknown): x is VeloSeason => x === 'off' || x === 'in';
export const VELO_STRENGTH_WEEKS = 6;
export const VELO_STRENGTH_DAYS_PER_WEEK = 3;
export const STRENGTH_LOCKED = '원문 단위 확인 전 잠금';
export const STRENGTH_CHECK = '약어·거리 확인';

export type VeloStrengthRow = {
  /** `${season}-${week}-${day}-${order}` */
  key: string;
  season: VeloSeason;
  week: number;
  day: number;
  order: string;
  /** 싱커 이름(영상 연결 열쇠 — 신체훈련-검수목록.csv 의 동작과 같다) */
  label: string;
  /** 원문 이름 */
  original: string;
  intensity: string;
  amount: string;
  restSec: number;
  review: string;
  page: number;
};

function parseRows(text: string): VeloStrengthRow[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const c = line.split(',');
      if (c.length !== 11) throw new Error(`strength row: ${line}`);
      const season = VELO_SEASONS.find((s) => s.csv === c[0])?.key;
      if (!season) throw new Error(`strength season: ${line}`);
      const week = Number(c[1]),
        day = Number(c[2]);
      return {
        key: `${season}-${week}-${day}-${c[3]}`,
        season,
        week,
        day,
        order: c[3],
        label: c[4],
        original: c[5],
        intensity: c[6],
        amount: c[7],
        restSec: Number(c[8]),
        review: c[9],
        page: Number(c[10]),
      };
    });
}

export const VELO_STRENGTH_ROWS: readonly VeloStrengthRow[] = parseRows(VELOCITY_STRENGTH_CSV);

export const strengthRowsFor = (season: VeloSeason, week: number, day: number) =>
  VELO_STRENGTH_ROWS.filter((r) => r.season === season && r.week === week && r.day === day);
export const lockedStrengthRows = (season: VeloSeason) => VELO_STRENGTH_ROWS.filter((r) => r.season === season && r.review === STRENGTH_LOCKED);
export const strengthRowOf = (key: string) => VELO_STRENGTH_ROWS.find((r) => r.key === key) ?? null;

export type StrengthAmount = {
  sets: number;
  low: number;
  high: number | null;
  unit: 'reps' | 'yards' | 'seconds';
  /** 좌우 각각 */
  each: boolean;
};
const AMOUNT_RE = /^(\d+)x(\d+)(?:-(\d+))?(yds|seconds|s)?( ?ea)?$/;
/** '3x12ea' · '2x5yds ea' · '3x10seconds ea' · '3x4-6' — 원문 단위가 분명할 때만 읽는다(못 읽으면 null) */
export function parseStrengthAmount(text: string): StrengthAmount | null {
  const m = AMOUNT_RE.exec(text.trim());
  if (!m) return null;
  const unit = m[4] === 'yds' ? 'yards' : m[4] === 's' || m[4] === 'seconds' ? 'seconds' : 'reps';
  return { sets: Number(m[1]), low: Number(m[2]), high: m[3] ? Number(m[3]) : null, unit, each: !!m[5] };
}

const UNIT_KO: Record<StrengthAmount['unit'], string> = { reps: '회', yards: '야드', seconds: '초' };
export function strengthAmountText(a: StrengthAmount): string {
  const n = a.high != null ? `${a.low}~${a.high}` : `${a.low}`;
  return `${a.sets}세트 × ${n}${UNIT_KO[a.unit]}${a.each ? ' · 좌우 각각' : ''}`;
}

const INTENSITY_KO: Record<string, string> = {
  Bodyweight: '맨몸',
  Light: '가볍게',
  Moderate: '중간 강도',
  'Near Maximal': '최대에 가깝게',
  'N/A': '해당 없음',
};
/** 강도 · 부하 — RIR(남겨 둘 반복 수)과 메디신볼 무게는 원문 숫자 그대로 */
export function strengthIntensityText(raw: string): string {
  if (INTENSITY_KO[raw]) return INTENSITY_KO[raw];
  const rir = /^(\d+)(?:-(\d+))? ?RIR$/.exec(raw);
  if (rir) return `${rir[2] ? `${rir[1]}~${rir[2]}` : rir[1]}회 남기고(RIR)`;
  const lbs = /^(\d+)-(\d+)lbs$/.exec(raw);
  if (lbs) return `메디신볼 ${lbs[1]}~${lbs[2]}lb`;
  return raw;
}

/* ------------------------------- 일정 ------------------------------- */

export type VeloStrengthPlan = {
  season: VeloSeason;
  /** 6주 묶음의 첫 월요일 */
  startOn: string;
  /** 훈련일 1 · 2 · 3 의 요일(0 월 … 6 일, 오름차순 · 서로 다름) */
  weekdays: [number, number, number];
  /** 잠긴 줄의 코치 지정 분량(줄 key → 글) */
  coachValues: Record<string, string>;
  confirmedAt: string;
};

export type StrengthDate = { date: string; week: number; day: number };

/** 6주 · 주 3일 = 18일 */
export function strengthDates(plan: Pick<VeloStrengthPlan, 'startOn' | 'weekdays'>): StrengthDate[] {
  const out: StrengthDate[] = [];
  for (let w = 1; w <= VELO_STRENGTH_WEEKS; w++)
    plan.weekdays.forEach((wd, i) => out.push({ date: addDays(plan.startOn, (w - 1) * 7 + wd), week: w, day: i + 1 }));
  return out;
}
export const strengthDayOn = (plan: VeloStrengthPlan | null, date: string) => (plan ? (strengthDates(plan).find((d) => d.date === date) ?? null) : null);

export function isWeekdays(x: unknown): x is [number, number, number] {
  return (
    Array.isArray(x) &&
    x.length === VELO_STRENGTH_DAYS_PER_WEEK &&
    x.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) &&
    x[0] < x[1] &&
    x[1] < x[2]
  );
}

/** 코치 지정 분량 한 줄 — 1~40자, 줄바꿈 없음 */
export const coachValueOk = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0 && x.trim().length <= 40 && !/[\n\r]/.test(x);
