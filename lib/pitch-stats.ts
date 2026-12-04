import { appNow } from '@/lib/clock';
import { DEFAULT_TIME_ZONE, zonedFormat } from '@/lib/time-zone';
import { SESSION_TYPE_NAMES, isRestSession } from '@/lib/session-type';

/** 연속한 이틀의 체감 강도 합이 이 값을 넘으면 과부하로 본다. */
export const TWO_DAY_INTENSITY_LIMIT = 10;

export type PitchLogLike = {
  date: string; // YYYY-MM-DD 또는 ISO 문자열
  /** 불펜 / 라이브 / 경기 / 캐치볼 / 휴식. 경기는 전력으로 본다(stressFactor) */
  sessionType?: string;
  pitchCount: number;
  /** 체감 강도 1~10(쉰 날 0). effortPct 를 적은 기록은 저장할 때 effortToIntensity 로 같이 채운다 */
  intensity: number;
  /**
   * 체감 강도 5~100%(5% 단위, 2판 D2 — PitchLog.effortPct). 칸이 생기기 전 기록 · 쉰 날은 null 이고, 칸이 아예 없는 값
   * (옛 호출자 · 자체 시험이 손으로 만든 기록)도 받는다(선택 칸). 계산은 effortPctOf · intensityOf 둘로만 읽는다 —
   * log.effortPct 나 log.intensity 를 직접 읽으면 두 눈금이 섞인다.
   */
  effortPct?: number | null;
  /** 스피드건이 없어 안 적은 기록은 null */
  maxVelocity: number | null;
  avgVelocity: number | null;
};

/* ------------------------------------------------------------------ *
 * 체감 강도 — 1~10 칸과 0~100% 칸(2판 D2, 2026-10-12)
 *
 * 투구 강도를 1~10 정수로 받다가 0~100%(5% 단위)로 받게 바꿨다. 1~10 은 칸 사이가 넓어 85% 같은 값을 못 적고,
 * 운영 기록의 3분의 2가 기본값 5 에 머물렀다(설계 문서 docs/designs/training-recommendation-engine.md ②).
 *
 * 저장은 둘 다 한다(effortPct + intensity = effortToIntensity(effortPct)). 그래야 1~10 을 읽는 옛 코드(화면 표시 ·
 * 가입 문진의 기준 부하 · 상대방 컴퓨터의 옛 클라이언트)가 그대로 돈다. 계산은 아래 두 함수로만 읽는다.
 *   effortPctOf  % 눈금 — 세게 던진 날(투구수 × 체감 강도, outingLoadOf → lib/report/facts.ts HARD_OUTING_MIN_LOAD)
 *   intensityOf  1~10 눈금(실수) — 부하 지수 · 휴식표의 전력 환산 · 이틀 피로 창. 옛 기록(effortPct 없음)은 intensity
 *                그대로라 그 값들이 한 글자도 안 바뀐다. 새 기록만 8.5 같은 실수가 나온다.
 * 옛 줄을 UPDATE 로 ×10 채우지 않는 까닭: null 이 '사용자가 % 로 고른 적 없음'이라는 뜻을 지킨다.
 * ------------------------------------------------------------------ */

/** 체감 강도 입력 눈금 — 5% 단위, 5~100%. 0~4 는 받지 않는다(0 은 '안 던진 날'과 헷갈리고 stressFactor 가 0 으로 읽는다) */
export const EFFORT_STEP = 5;
export const MIN_EFFORT_PCT = 5;
export const MAX_EFFORT_PCT = 100;

type EffortLike = { intensity: number; effortPct?: number | null };

/**
 * 체감 강도(%)를 옛 1~10 칸으로 — 저장할 때 effortPct 와 같이 쓴다. 반올림(JS Math.round 는 .5 를 올린다: 5 → 1 · 85 → 9 ·
 * 95 → 10)하고 1~10 으로 묶는다. 쉰 날(0)은 이 함수를 거치지 않는다 — 부르는 쪽이 intensity 0 · effortPct null 로 둔다.
 */
export function effortToIntensity(pct: number): number {
  return Math.min(10, Math.max(1, Math.round(pct / 10)));
}

/**
 * 믿을 수 있는 effortPct — 같은 줄의 intensity 가 그 % 를 1~10 으로 내린 값(effortToIntensity)과 맞을 때만. 아니면 null.
 *
 * 왜 맞춰 보는가: 개발 DB 가 운영 DB 와 하나라, 이 칸을 모르는 옛 코드(상대방이 아직 받기 전의 개발 서버 · Vercel 되돌리기 ·
 * 옛 가지의 미리보기 빌드)가 같은 줄을 고칠 수 있다. 옛 고치기는 intensity · 종류만 쓰고 effortPct 는 그대로 둔다. 그래서
 * 85% 기록을 옛 코드가 휴식(intensity 0)이나 강도 6 으로 바꾸면 낡은 85 가 남는데, 그것을 믿으면 쉰 날이 85% 로, 6 으로 고친
 * 날이 85% 로 읽힌다. 새 코드는 늘 두 칸을 같이 쓰니(lib/pitch-effort.ts effortFields · effortUpdate) 새 기록은 언제나 맞는다.
 * 어긋난 줄은 옛 칸(intensity)이 더 최근 값이라 그쪽을 믿는다.
 */
export function trustedEffortPct(log: EffortLike): number | null {
  const pct = log.effortPct;
  if (pct == null || log.intensity < 1) return null;
  return effortToIntensity(pct) === log.intensity ? pct : null;
}

/**
 * 이 기록의 체감 강도(%) — 믿을 수 있는 effortPct(trustedEffortPct)가 있으면 그것, 아니면(옛 기록 · 옛 코드가 고친 줄)
 * intensity × 10. 쉰 날은 0
 */
export function effortPctOf(log: EffortLike): number {
  return trustedEffortPct(log) ?? log.intensity * 10;
}

/**
 * 1~10 눈금의 강도(실수) — 부하 지수 · 전력 환산 · 이틀 피로 창이 쓰는 눈금. 옛 기록은 intensity 를 그대로 돌려준다
 * (×10 ÷ 10 을 거치지 않아 소수 오차도 없다). 85% 는 8.5. effortPct 는 trustedEffortPct 로만 읽는다.
 */
export function intensityOf(log: EffortLike): number {
  const pct = trustedEffortPct(log);
  return pct != null ? pct / 10 : log.intensity;
}

/**
 * 이 서비스가 날짜를 세는 기준 시간대.
 *
 * 예전에는 서버와 브라우저가 각자 자기 시간대로 '오늘'을 정했다.
 * 배포된 서버는 UTC로 도는데 선수는 한국에 있어서, 한국 시간 0시부터
 * 9시 사이에는 두 쪽이 서로 다른 날을 오늘이라고 불렀다. 그 시간에
 * 체크인을 하면 방금 남긴 기록을 오늘의 운동이 못 찾는다.
 *
 * 기준을 한 곳에 못박아 어디서 계산하든 같은 날짜가 나오게 한다.
 * 해외에 있어도 한국 날짜를 따른다 — 팀·경기 일정이 한국 기준이라
 * 그쪽이 헷갈리지 않는다.
 */
export const SERVICE_TIME_ZONE = DEFAULT_TIME_ZONE;
/*
 * 2026-10-28 김민 Q10 — 이제 기기 시간대로 센다(lib/time-zone.ts). 서버는 요청이 알려 준 기기 시간대, 화면은 기기, 모르면 위 한국.
 * 서버와 화면이 같은 기기 시간대를 보므로 위 '두 쪽이 다른 날' 문제는 그대로 막힌다. 한국 기기는 숫자가 그대로다.
 */
const DATE_KEY_OPTS: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit' };

/** 기기 시간대(모르면 한국) 기준 YYYY-MM-DD */
export function toDateKey(date: Date) {
  const parts = zonedFormat('en-US', DATE_KEY_OPTS).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * 연·월·일을 이미 아는 곳(달력 등)에서 쓰는 키 만들기.
 *
 * Date를 만들었다가 되돌리면 만드는 쪽의 시간대를 타므로, UTC로만 계산해
 * 시간대와 무관하게 같은 값이 나오게 한다. 월 넘김(12월 32일 → 1월 1일)은
 * Date.UTC가 알아서 처리한다.
 */
export function dateKeyOf(year: number, monthIndex: number, day: number) {
  const d = new Date(Date.UTC(year, monthIndex, day));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * 날짜 키(YYYY-MM-DD)를 화면 글로 — '10월 4일', 올해가 아니면 '2025년 10월 4일'.
 *
 * 리포트 '2026-10-03 기준'처럼 키를 그대로 찍으면 웹 표기 같았다(2026-10-04 '앱 느낌' 점검). 연도는 한국 시간의 올해와 견준다.
 */
/** 그 날이 든 주의 시작일. 기존 집계는 월요일, 일요일 시작 캘린더는 0. */
export function weekStartKey(dateKey: string, startsOn: 0 | 1 = 1) {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 7 - startsOn) % 7));
  return d.toISOString().slice(0, 10);
}

export function dateKeyLabel(dateKey: string) {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const md = `${m}월 ${d}일`;
  return String(y) === toDateKey(appNow()).slice(0, 4) ? md : `${y}년 ${md}`;
}

export function shiftDateKey(dateKey: string, offset: number) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return dateKeyOf(y, m - 1, d + offset);
}

/**
 * 아직 오지 않은 날인가.
 *
 * 투구도 운동도 지나간 일을 적는 것이다. 앞으로 던질 것을 미리 적어두면
 * 부하 계산이 통째로 어긋난다 — "최근 7일"에 아직 하지 않은 것이 들어간다.
 *
 * '오늘'은 서비스 기준(한국) 날짜로 센다. 기기 시계가 하루 앞서 있어도
 * 내일 칸이 열리지 않게 하려면 서버가 정해야 한다.
 */
export function isFutureDateKey(dateKey: string, now = appNow()): boolean {
  return dateKey > toDateKey(now);
}

export function formatShortDate(dateKey: string) {
  const [, m, d] = dateKey.split('-');
  return `${Number(m)}/${Number(d)}`;
}

export type DayTotals = {
  dateKey: string;
  pitchCount: number;
  /**
   * 그날의 체감 강도(1~10 실수 — intensityOf, 85% 로 적은 기록은 8.5). 여러 번 던진 날은 투구수로 가중평균을 낸다.
   *
   * 예전에는 그냥 더했다. 그래서 30구를 강도 7로 두 번 나눠 적으면 강도가
   * 14가 됐고, 부하(투구수 × 강도)가 420이 아니라 840으로 잡혔다. 같은 60구를
   * 한 번에 적은 사람보다 두 배 위험한 것으로 계산된 것이다. 성실하게 나눠
   * 적을수록 손해를 보는 셈이라 반드시 평균이어야 한다.
   */
  intensity: number;
  /**
   * 전력으로 던졌다면 몇 구에 해당하는가.
   *
   * 휴식일을 정할 때 쓴다. 투구수만 보면 캐치볼 80구에도 4일 휴식이 나오고,
   * 부하(투구수 × 강도)로 보면 절반 힘이 절반 부담이라고 보는 셈이라 반대로
   * 위험하다. 자세한 근거는 INTENSITY_STRESS_FACTOR 주석에 적어 두었다.
   */
  adjustedPitches: number;
  maxVelocity: number | null;
  avgVelocity: number | null;
};

/**
 * 하루에 여러 번 기록했을 수 있으므로 날짜별로 합친다.
 *
 * 투구수는 더하고, 강도와 평균 구속은 투구수로 가중평균을 내고,
 * 최고 구속은 그날의 최댓값을 쓴다.
 *
 * 강도를 더하지 않는 이유는 DayTotals.intensity 주석에 적어 두었다.
 */
export function groupByDay(logs: PitchLogLike[]): Map<string, DayTotals> {
  // 가중평균을 내려면 (값 × 투구수)의 합과 그 투구수 합이 필요하다.
  const acc = new Map<
    string,
    DayTotals & { intensitySum: number; avgWeightedSum: number; avgWeight: number }
  >();

  for (const log of logs) {
    const key = log.date.slice(0, 10);
    const prev = acc.get(key);

    const hasAvg = log.avgVelocity != null;
    const weightedSum = hasAvg ? log.avgVelocity! * log.pitchCount : 0;
    const weight = hasAvg ? log.pitchCount : 0;
    // 강도의 가중평균을 내려면 (강도 × 투구수)의 합이 필요하다. 강도는 intensityOf 하나로 읽는다(옛 기록은 intensity 그대로).
    const intensity = intensityOf(log);
    const intensitySum = intensity * log.pitchCount;
    /*
     * 전력 환산은 세션마다 따로 내서 더한다. 하루 평균 강도로 한 번에 내면
     * 불펜 40구(강도 8)와 캐치볼 40구(강도 2)를 강도 5짜리 80구로 뭉개게 된다.
     */
    const adjusted = effortAdjustedPitches(log.pitchCount, intensity, log.sessionType);

    if (!prev) {
      acc.set(key, {
        dateKey: key,
        pitchCount: log.pitchCount,
        intensity,
        intensitySum,
        adjustedPitches: adjusted,
        maxVelocity: log.maxVelocity,
        avgVelocity: log.avgVelocity,
        avgWeightedSum: weightedSum,
        avgWeight: weight,
      });
      continue;
    }

    const avgWeightedSum = prev.avgWeightedSum + weightedSum;
    const avgWeight = prev.avgWeight + weight;
    const pitchCount = prev.pitchCount + log.pitchCount;
    const totalIntensity = prev.intensitySum + intensitySum;

    acc.set(key, {
      dateKey: key,
      pitchCount,
      // 투구수로 가중한 평균. 이렇게 두면 투구수 × 강도가 세션별 부하의 합과 같다.
      intensity: pitchCount > 0 ? totalIntensity / pitchCount : intensity,
      intensitySum: totalIntensity,
      adjustedPitches: prev.adjustedPitches + adjusted,
      // 둘 다 없을 수 있으므로 있는 것만 견준다. 없으면 그대로 null 로 둔다.
      maxVelocity:
        prev.maxVelocity == null
          ? log.maxVelocity
          : log.maxVelocity == null
            ? prev.maxVelocity
            : Math.max(prev.maxVelocity, log.maxVelocity),
      avgVelocity: avgWeight > 0 ? avgWeightedSum / avgWeight : null,
      avgWeightedSum,
      avgWeight,
    });
  }

  // 계산에만 쓰인 보조 필드는 떼어내고 반환한다.
  const result = new Map<string, DayTotals>();
  for (const [key, v] of acc) {
    result.set(key, {
      dateKey: v.dateKey,
      pitchCount: v.pitchCount,
      intensity: v.intensity,
      adjustedPitches: v.adjustedPitches,
      maxVelocity: v.maxVelocity,
      avgVelocity: v.avgVelocity,
    });
  }
  return result;
}

/**
 * 오늘에서 offsetDays만큼 거슬러 올라간 날을 끝으로 하는
 * days일치 날짜 키를 오래된 순으로 만든다.
 */
export function buildDateRangeOffset(
  days: number,
  offsetDays = 0,
  today = appNow()
): string[] {
  const end = shiftDateKey(toDateKey(today), -offsetDays);
  return Array.from({ length: days }, (_, i) => shiftDateKey(end, i - days + 1));
}

/** 오늘부터 거슬러 올라가 days일치 날짜 키를 오래된 순으로 만든다. */
export function buildDateRange(days: number, today = appNow()): string[] {
  return buildDateRangeOffset(days, 0, today);
}

export type FatigueWindow = {
  firstDay: string;
  secondDay: string;
  total: number;
};

/**
 * 연속한 이틀의 강도 합이 한도를 넘는 구간을 찾는다.
 * 최근 구간이 앞에 오도록 정렬해 반환한다.
 */
/** 무엇을 하며 지냈는지 한 줄로 보여주기 위한 종류별 집계 */
export type SessionTypeCount = {
  name: string;
  /** 그 종류로 남긴 기록 수 (휴식은 날 수) */
  count: number;
  /** 그 종류로 던진 공의 합계 */
  pitches: number;
};

type SessionLog = { date: string; sessionType: string; pitchCount: number };

/**
 * 기간 안의 기록을 종류별로 센다.
 *
 * 투구수만 보면 "지난 4주에 무엇을 하며 지냈는지"가 안 보인다. 같은 800구라도
 * 경기 위주였는지 불펜 위주였는지에 따라 몸에 남는 것이 다르다.
 *
 * 한 번도 없는 종류는 빼고 돌려준다. '경기 0회'가 줄줄이 적혀 있으면 정작
 * 한 것이 눈에 안 들어온다.
 */
export function countSessionTypes(
  logs: SessionLog[],
  dateKeys: string[]
): SessionTypeCount[] {
  const within = new Set(dateKeys);
  const byType = new Map<
    string,
    { count: number; pitches: number; days: Set<string> }
  >();

  for (const log of logs) {
    const key = log.date.slice(0, 10);
    if (!within.has(key)) continue;
    const prev = byType.get(log.sessionType) ?? {
      count: 0,
      pitches: 0,
      days: new Set<string>(),
    };
    prev.count += 1;
    prev.pitches += log.pitchCount;
    prev.days.add(key);
    byType.set(log.sessionType, prev);
  }

  return SESSION_TYPE_NAMES.map((name) => {
    const v = byType.get(name);
    if (!v) return { name, count: 0, pitches: 0 };
    /*
     * 쉰 날은 '몇 번'이 아니라 '며칠'이다. 하루에 두 번 적어도 하루 쉰 것이다.
     */
    return {
      name,
      count: isRestSession(name) ? v.days.size : v.count,
      pitches: v.pitches,
    };
  }).filter((t) => t.count > 0);
}

/** 종류별 부하. 같은 투구수라도 어디에 쓴 부하인지가 다르다. */
export type SessionTypeLoad = {
  name: string;
  /** 그 종류에서 나온 부하의 합 (투구수 × 강도) */
  load: number;
  /** 전체 부하에서 차지하는 비율 (0~1) */
  share: number;
};

/* effortPct 는 선택 칸 — 옛 호출자(분석 화면이 넘기는 줄)가 그대로 맞는다. 강도는 intensityOf 로 읽는다 */
type LoadLog = SessionLog & EffortLike;

/**
 * 기간 안의 부하를 종류별로 나눈다.
 *
 * 총 부하만 보면 "무엇 때문에 힘든지"를 알 수 없다. 같은 부하라도 경기에서 온
 * 것과 불펜에서 온 것은 다루는 법이 다르다 — 경기는 내가 양을 못 정하므로,
 * 경기가 늘면 연습을 줄여서 맞춰야 한다.
 *
 * 부하가 0인 종류(휴식)는 빼고 돌려준다.
 */
export function loadBySessionType(
  logs: LoadLog[],
  dateKeys: string[]
): SessionTypeLoad[] {
  const within = new Set(dateKeys);
  const byType = new Map<string, number>();
  let total = 0;

  for (const log of logs) {
    if (!within.has(log.date.slice(0, 10))) continue;
    const load = log.pitchCount * intensityOf(log);
    if (load <= 0) continue;
    byType.set(log.sessionType, (byType.get(log.sessionType) ?? 0) + load);
    total += load;
  }

  if (total === 0) return [];

  return SESSION_TYPE_NAMES.map((name) => {
    const load = byType.get(name) ?? 0;
    return { name, load, share: load / total };
  }).filter((t) => t.load > 0);
}

/**
 * 경기 부하가 늘었는데 연습을 안 줄인 경우를 잡는 기준.
 *
 * 경기는 내가 던질 양을 정할 수 없다. 그래서 경기가 늘면 연습으로 그만큼
 * 덜어내야 하는데, 시즌에 들어가면 연습량을 그대로 두는 일이 흔하다.
 * 시즌 중 어깨·팔꿈치가 상하는 흔한 경로다.
 */
export const GAME_LOAD_SURGE_RATIO = 1.3;
/** 연습 부하가 이 비율보다 덜 줄었으면 '안 줄인 것'으로 본다. */
export const PRACTICE_KEPT_RATIO = 0.9;
/**
 * 경기가 없다가 생긴 경우, 이 비중 이상이어야 알린다.
 *
 * 연습만 하다 시즌에 들어가는 때가 가장 위험한데, '직전보다 몇 배'로만 보면
 * 직전이 0이라 나눌 수가 없어 이 경우가 통째로 빠진다. 그래서 따로 본다.
 * 다만 한 이닝 몸풀이처럼 적게 던진 것까지 잡으면 잔소리가 되므로 선을 둔다.
 */
export const NEW_GAME_SHARE = 0.2;

/**
 * 최근 28일 중 이 날 수 이상 기록이 비면 화면에 알린다.
 *
 * 일주일쯤은 누구나 빠뜨린다. 그것까지 경고하면 잔소리가 되어 결국 아무도 안
 * 읽는다. 4주 중 열흘이 비면 지수가 눈에 띄게 낮아지므로 그때부터 말한다.
 */
export const MISSING_DAYS_WARNING = 10;

/**
 * 기간 안에서 기록이 아예 없는 날을 센다.
 *
 * 부하 지수는 기록 없는 날을 0으로 치므로, 빠진 날이 많으면 지수가 실제보다
 * 낮게 나온다. 그 사실을 화면에 밝히려고 세어 둔다 — 조용히 낮은 숫자를
 * 보여주면 "더 던져도 된다"는 뜻으로 읽힌다.
 *
 * 쉰 날을 적어 둔 것은 빠진 날이 아니다. 그건 진짜 0이다.
 *
 * 첫 기록 앞의 날은 빠진 날이 아니라 아직 안 쓴 날이다 — 가입 2주차 사람에게 '28일 중 14일 기록이 없어요'가 떴다(2026-10-16 베타 100명).
 * byDay 는 창(dateKeys)보다 길게 넘겨야 창 앞머리의 진짜 빈 날을 센다(facts · 분석 화면 모두 그렇다).
 */
export function countMissingDays(
  byDay: Map<string, DayTotals>,
  dateKeys: string[]
): number {
  let first: string | null = null;
  for (const key of byDay.keys()) if (first == null || key < first) first = key;
  if (first == null) return 0;
  return dateKeys.filter((key) => key >= first && !byDay.has(key)).length;
}

export function findFatigueWindows(
  byDay: Map<string, DayTotals>,
  dateKeys: string[]
): FatigueWindow[] {
  const windows: FatigueWindow[] = [];

  for (let i = 1; i < dateKeys.length; i++) {
    const first = dateKeys[i - 1];
    const second = dateKeys[i];
    const total =
      (byDay.get(first)?.intensity ?? 0) + (byDay.get(second)?.intensity ?? 0);

    if (total > TWO_DAY_INTENSITY_LIMIT) {
      windows.push({ firstDay: first, secondDay: second, total });
    }
  }

  return windows.reverse();
}

export type PeriodSummary = {
  totalPitches: number;
  activeDays: number;
  /** 던진 날 기준 하루 평균 투구수 */
  pitchesPerActiveDay: number;
  maxDailyPitches: number;
  avgIntensity: number;
  peakIntensity: number;
  maxVelocity: number | null;
  avgVelocity: number | null;
};

const EMPTY_SUMMARY: PeriodSummary = {
  totalPitches: 0,
  activeDays: 0,
  pitchesPerActiveDay: 0,
  maxDailyPitches: 0,
  avgIntensity: 0,
  peakIntensity: 0,
  maxVelocity: null,
  avgVelocity: null,
};

export function summarize(
  byDay: Map<string, DayTotals>,
  dateKeys: string[]
): PeriodSummary {
  /*
   * 쉰 날(투구수 0)은 던진 날에서 뺀다.
   *
   * 안 그러면 '기록한 날 수'와 '던진 날 수'가 섞여, 쉰 날을 성실하게 적을수록
   * 하루 평균 투구수가 낮아 보이고 평균 강도도 내려간다. 기록을 잘 남기는
   * 사람이 손해를 보면 안 된다.
   */
  const days = dateKeys
    .map((k) => byDay.get(k))
    .filter((d): d is DayTotals => d != null && d.pitchCount > 0);

  if (days.length === 0) return EMPTY_SUMMARY;

  const maxVels = days.map((d) => d.maxVelocity).filter((v): v is number => v != null);
  const avgVels = days.map((d) => d.avgVelocity).filter((v): v is number => v != null);
  const totalPitches = days.reduce((sum, d) => sum + d.pitchCount, 0);

  return {
    totalPitches,
    activeDays: days.length,
    pitchesPerActiveDay: totalPitches / days.length,
    maxDailyPitches: Math.max(...days.map((d) => d.pitchCount)),
    avgIntensity: days.reduce((sum, d) => sum + d.intensity, 0) / days.length,
    peakIntensity: Math.max(...days.map((d) => d.intensity)),
    maxVelocity: maxVels.length ? Math.max(...maxVels) : null,
    avgVelocity: avgVels.length
      ? avgVels.reduce((a, b) => a + b, 0) / avgVels.length
      : null,
  };
}

/** 쉬는 날 없이 연달아 던진 최장 일수 */
export function longestThrowStreak(byDay: Map<string, DayTotals>, dateKeys: string[]) {
  let longest = 0;
  let run = 0;
  for (const key of dateKeys) {
    // 쉰 날을 적어둔 것은 '던진 날'이 아니므로 연투가 끊긴다.
    const threw = (byDay.get(key)?.pitchCount ?? 0) > 0;
    if (threw) {
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 0;
    }
  }
  return longest;
}

export type ReportFinding = {
  tone: 'good' | 'info' | 'warn';
  title: string;
  detail: string;
};

/** 변화율(%)을 낸다. 이전 값이 0이면 비교할 수 없어 null. */
function changeRate(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

/**
 * 기록을 바탕으로 리포트 코멘트를 만든다.
 * 의학적 판단이 아니라 훈련 부하 관점의 관찰이다.
 */
export function buildReportFindings({
  days,
  current,
  previous,
  fatigueCount,
  streak,
  loadNow = [],
  loadPrev = [],
}: {
  days: number;
  current: PeriodSummary;
  previous: PeriodSummary;
  fatigueCount: number;
  streak: number;
  /** 이번 기간의 종류별 부하 (없으면 그 항목은 건너뛴다) */
  loadNow?: SessionTypeLoad[];
  /** 직전 같은 기간의 종류별 부하 */
  loadPrev?: SessionTypeLoad[];
}): ReportFinding[] {
  const findings: ReportFinding[] = [];
  const label = `최근 ${days}일`;
  /*
   * 글의 문턱은 입력과 같은 체감 강도 % 로(2판 D2) — 계산은 1~10 의 합(TWO_DAY_INTENSITY_LIMIT 10)이고 보일 때만 × 10.
   * lib/pitch-effort.ts scaleToEffortPct 와 같은 셈인데, 그 파일이 이 파일을 읽어 여기서는 부르지 않는다(돌고 도는 import).
   */
  const twoDayPct = `${TWO_DAY_INTENSITY_LIMIT * 10}%`;

  // 1) 이틀 연속 부하
  if (fatigueCount > 0) {
    findings.push({
      tone: 'warn',
      title: '이틀 연속 부하가 높았던 구간이 있어요',
      detail: `${label} 동안 ${fatigueCount}번 나왔어요. 이어진 이틀의 체감 강도 합이 ${twoDayPct}를 넘으면 어깨 · 팔꿈치에 피로가 쌓여요. 다음 날은 강도를 낮추거나 쉬세요.`,
    });
  } else if (current.activeDays > 0) {
    findings.push({
      tone: 'good',
      title: '이틀 연속 무리한 날이 없어요',
      detail: `${label} 동안 이틀 체감 강도 합이 ${twoDayPct}를 넘은 적이 없어요.`,
    });
  }

  // 2) 투구량 변화
  const volumeChange = changeRate(current.totalPitches, previous.totalPitches);
  if (volumeChange != null) {
    const rounded = Math.round(volumeChange);
    if (volumeChange >= 30) {
      findings.push({
        tone: 'warn',
        title: `투구량이 직전 ${days}일보다 ${rounded}% 늘었어요`,
        detail: `${previous.totalPitches}구 → ${current.totalPitches}구. 갑자기 늘리면 다칠 위험이 커져요. 한 주에 조금씩만 늘리세요.`,
      });
    } else if (volumeChange <= -30) {
      findings.push({
        tone: 'info',
        title: `투구량이 직전 ${days}일보다 ${Math.abs(rounded)}% 줄었어요`,
        detail: `${previous.totalPitches}구 → ${current.totalPitches}구. 회복 기간이라면 정상이에요.`,
      });
    } else {
      findings.push({
        tone: 'good',
        title: '투구량이 고르게 이어지고 있어요',
        detail: `직전 ${days}일 대비 ${rounded >= 0 ? '+' : ''}${rounded}% (${previous.totalPitches}구 → ${current.totalPitches}구).`,
      });
    }
  }

  // 3) 구속 변화
  if (current.maxVelocity != null && previous.maxVelocity != null) {
    const diff = current.maxVelocity - previous.maxVelocity;
    const rounded = Math.round(diff * 10) / 10;
    if (diff >= 1) {
      findings.push({
        tone: 'good',
        title: `최고 구속이 ${rounded}km/h 올랐어요`,
        detail: `직전 ${days}일 ${previous.maxVelocity}km/h → ${label} ${current.maxVelocity}km/h.`,
      });
    } else if (diff <= -2) {
      findings.push({
        tone: 'info',
        title: `최고 구속이 ${Math.abs(rounded)}km/h 떨어졌어요`,
        detail: `직전 ${days}일 ${previous.maxVelocity}km/h → ${label} ${current.maxVelocity}km/h. 피로가 쌓였는지, 폼이 달라졌는지 영상으로 확인해 보세요.`,
      });
    }
  }

  // 4) 휴식 없이 연투
  if (streak >= 3) {
    findings.push({
      tone: 'warn',
      title: `${streak}일 연속으로 던진 구간이 있어요`,
      detail: '연투가 이어지면 회복이 따라가지 못해요. 중간에 쉬는 날을 넣어보세요.',
    });
  }

  /*
   * 4-1) 경기가 늘었는데 연습을 안 줄인 경우.
   *
   * 경기는 내가 던질 양을 정할 수 없다. 그래서 경기가 늘면 연습으로 그만큼
   * 덜어내야 하는데, 시즌에 들어가면 연습량을 그대로 두는 일이 흔하다.
   * 총 투구수만 보면 "조금 늘었네" 정도로 보여서 놓치기 쉽다.
   */
  const gameLoad = (list: SessionTypeLoad[]) =>
    list.find((t) => t.name === '경기')?.load ?? 0;
  const totalLoad = (list: SessionTypeLoad[]) =>
    list.reduce((sum, t) => sum + t.load, 0);

  const gameNow = gameLoad(loadNow);
  const gamePrev = gameLoad(loadPrev);
  const practiceNow = totalLoad(loadNow) - gameNow;
  const practicePrev = totalLoad(loadPrev) - gamePrev;

  const gameShare = loadNow.find((t) => t.name === '경기')?.share ?? 0;
  const keptPractice = practiceNow >= practicePrev * PRACTICE_KEPT_RATIO;

  // 없다가 생긴 경우와 늘어난 경우를 나눠 본다. 앞은 나눗셈이 안 된다.
  const gameStarted = gamePrev === 0 && gameShare >= NEW_GAME_SHARE;
  const gameSurged = gamePrev > 0 && gameNow > gamePrev * GAME_LOAD_SURGE_RATIO;

  if (gameNow > 0 && keptPractice && (gameStarted || gameSurged)) {
    const share = Math.round(gameShare * 100);
    findings.push({
      tone: 'warn',
      title: gameStarted
        ? '경기가 시작됐는데 연습량은 그대로예요'
        : '경기가 늘었는데 연습량은 그대로예요',
      detail: gameStarted
        ? `${label} 경기 부하가 전체의 ${share}%인데 연습량은 그대로예요. 경기 투구는 줄일 수 없으니 그만큼 불펜이나 캐치볼을 줄이세요.`
        : `${label} 경기 부하가 늘어 전체의 ${share}%가 됐어요. 경기 투구는 줄일 수 없으니 늘어난 만큼 불펜이나 캐치볼을 줄이세요.`,
    });
  }

  // 5) 기록 빈도
  if (current.activeDays === 0) {
    findings.push({
      tone: 'info',
      title: `${label} 동안 기록이 없어요`,
      detail: '투구 기록을 남기면 다음 리포트부터 추이를 볼 수 있어요.',
    });
  }

  return findings;
}

/* ------------------------------------------------------------------ *
 * 급성:만성 부하 비율 (ACWR)
 *
 * 하루 부하를 "투구수 × 체감 강도"로 보고(세션 RPE 방식),
 * 최근 7일 부하를 최근 28일의 주당 평균 부하와 견준다.
 * 스포츠과학에서 널리 쓰이지만 절대 기준은 아니므로 참고 지표로 다룬다.
 * ------------------------------------------------------------------ */

export const ACUTE_WINDOW_DAYS = 7;
export const CHRONIC_WINDOW_DAYS = 28;

/** 이 값을 넘지 않게 유지하는 것을 목표로 본다. */
export const ACWR_TARGET_MAX = 1.3;

export type AcwrZone = 'low' | 'optimal' | 'caution' | 'danger';

/** 게이지 눈금과 설명표에서 같이 쓰는 구간 정보 */
export const ACWR_ZONE_ORDER: AcwrZone[] = ['low', 'optimal', 'caution', 'danger'];

export const ACWR_ZONES: Record<
  AcwrZone,
  {
    /** 게이지 눈금에 쓰는 짧은 이름 */
    short: string;
    label: string;
    range: string;
    tone: 'good' | 'info' | 'warn' | 'bad';
    /** 이 구간이 무슨 뜻인지 한 줄로 */
    meaning: string;
    advice: string;
  }
> = {
  low: {
    short: '낮음',
    label: '부하 낮음',
    range: '0.8 미만',
    tone: 'info',
    meaning: '평소보다 적게 던지고 있어요.',
    advice:
      '최근 부하가 평소보다 적어요. 회복 중이라면 괜찮고, 다시 늘릴 때는 조금씩 올리세요.',
  },
  optimal: {
    short: '적정',
    label: '적정',
    range: '0.8 ~ 1.3',
    tone: 'good',
    meaning: '몸이 감당해온 양 안에서 던지고 있어요.',
    advice: '평소 쌓아온 양에 맞는 부하예요. 지금 흐름을 유지해도 좋아요.',
  },
  caution: {
    short: '주의',
    label: '주의',
    range: '1.3 ~ 1.5',
    tone: 'warn',
    meaning: '평소보다 빠르게 늘고 있어요.',
    advice:
      '최근 부하가 평소보다 빠르게 올랐어요. 이번 주는 투구수나 강도를 조금 낮추는 편이 안전해요.',
  },
  danger: {
    short: '위험',
    label: '위험',
    range: '1.5 초과',
    tone: 'bad',
    meaning: '평소 감당하던 양을 크게 넘었어요.',
    advice:
      '평소 감당하던 양을 크게 넘었어요. 투구량을 확실히 줄이고 회복에 시간을 주세요.',
  },
};

/** 지수를 일상적인 말로 바꾼다. 숫자만으로는 감이 안 오기 때문이다. */
export function describeRatio(ratio: number) {
  if (ratio >= 0.95 && ratio <= 1.05) return '평소와 비슷한 수준';
  if (ratio > 1.05) return `평소의 ${ratio.toFixed(1)}배`;
  return `평소의 ${Math.round(ratio * 100)}% 수준`;
}

export function zoneOf(ratio: number): AcwrZone {
  if (ratio < 0.8) return 'low';
  if (ratio <= 1.3) return 'optimal';
  if (ratio <= 1.5) return 'caution';
  return 'danger';
}

/** 하루 부하 = 투구수 × 체감 강도 */
export function dailyLoad(day: DayTotals) {
  return day.pitchCount * day.intensity;
}

/** 날짜별 투구 기록을 부하 지수 계산기가 받는 모양으로 바꾼다. */
export function pitchLoadByDay(byDay: Map<string, DayTotals>): Map<string, number> {
  return new Map([...byDay].map(([key, day]) => [key, dailyLoad(day)]));
}

/* ------------------------------------------------------------------ *
 * 전력 환산 투구수
 *
 * 휴식일 표(Pitch Smart)는 '경기에서 전력으로 던진 투구수' 기준으로 만들어졌다.
 * 그런데 그 표를 종류·강도와 상관없이 그대로 적용하면 캐치볼 80구에도 4일
 * 휴식이 나온다. 그렇다고 부하(투구수 × 강도)로 바꾸면 반대로 위험해진다 —
 * 절반 힘으로 던진 공이 절반 부담일 거라고 보는 셈인데, 연구는 그렇지 않다고
 * 말한다.
 *
 * 실제로 측정된 값은 두 점뿐이다.
 *   50% 노력 → 최대 팔꿈치 외반 토크의 75%  (Fleisig 1996, 대학 투수 27명)
 *   60% 노력 → 79% (73.2 / 92.5 N·m)        (Wolf 2025, 대학 투수 19명)
 *
 * 두 점을 잇는 직선을 100%까지 그으면 한 단계에 0.05씩이고, 이 직선은
 * Fleisig의 75% 노력 지점에서 0.875를 준다(논문 값 0.80~0.85). 실제보다
 * 조금 높게 잡히므로 안전한 쪽으로 어긋난다.
 *
 * 참고: IJSPT 2023 체계적 문헌고찰 — 네 연구 모두 "노력이 커질수록 토크가
 * 커진다"고 밝혔다. 다만 Wolf 2025는 표본이 작아 인접 단계 간 차이를
 * 가려내지는 못했다("유의차 없음"이 "같다"는 뜻은 아니다).
 * ------------------------------------------------------------------ */

/**
 * 체감 강도 → 팔 부담 계수.
 *
 * 5~10은 위 연구에서 나온 값이고, 4 이하는 측정한 연구가 없다.
 *
 * 4 이하를 0에 가깝게 낮추지 않은 이유가 있다. 연구가 보여주는 것은 노력이
 * 줄어도 팔에 가는 힘은 훨씬 덜 준다는 사실이다(절반 힘에도 구속은 최고의
 * 80%가 나온다). 그 흐름대로면 가벼운 던지기도 공짜가 아니다. 근거가 없는
 * 구간에서는 덜 쉬게 만드는 쪽보다 더 쉬게 만드는 쪽으로 틀리는 편이 낫다.
 */
export const INTENSITY_STRESS_FACTOR: Record<number, number> = {
  10: 1.0,
  9: 0.95,
  8: 0.9,
  7: 0.85,
  6: 0.8, // 실측 0.79
  5: 0.75, // 실측
  // ↓ 측정한 연구 없음. 아래는 판단으로 그은 선이다.
  4: 0.7,
  3: 0.6,
  2: 0.5,
  1: 0.4,
};

/** 근거 없는 구간에서도 이 아래로는 내리지 않는다. 던지는 것은 공짜가 아니다. */
export const MIN_STRESS_FACTOR = 0.4;

/**
 * 강도 → 부하 계수. 경기도 고른 강도대로 본다(2026-10-18 사용자: "경기더라도 짧게 던질 수 있고 선발 · 불펜이 다르다 —
 * 무조건 100% 면 안 된다"). 예전에는 경기를 늘 1(전력)로 봤다 — 체감이 실제 부하보다 낮게 나오고 휴식일 표가 경기 기준이라서.
 * sessionType 은 부르는 쪽 모양을 지키려고 남긴다.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- 부르는 쪽 모양(effortAdjustedPitches)을 지키려고 남긴 칸
export function stressFactor(intensity: number, _sessionType?: string): number {
  const rounded = Math.round(intensity);
  if (rounded <= 0) return 0; // 안 던진 날
  return INTENSITY_STRESS_FACTOR[Math.min(10, rounded)] ?? MIN_STRESS_FACTOR;
}

/**
 * 세게 던진 날을 가리는 몫 — 투구수 × 체감 강도(%). 경기도 고른 강도대로(2026-10-18 사용자 — 예전엔 경기를 늘 100%로 봤다).
 * 단위는 '%·구' — 30구 × 90% = 2,700.
 * 날마다 더해 lib/report/facts.ts 의 HARD_OUTING_MIN_LOAD 와 견준다. 쉰 날 · 0구는 0.
 */
export function outingLoadOf(
  log: EffortLike & { pitchCount: number; sessionType?: string }
): number {
  if (log.pitchCount <= 0) return 0;
  return log.pitchCount * effortPctOf(log);
}

/** 한 세션을 '전력으로 던졌다면 몇 구에 해당하는가'로 바꾼다. */
export function effortAdjustedPitches(
  pitchCount: number,
  intensity: number,
  sessionType?: string
): number {
  return pitchCount * stressFactor(intensity, sessionType);
}

/** 두 날짜 키 사이의 일수 (같은 날이면 1) */
function daysBetween(fromKey: string, toKey: string) {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  const from = Date.UTC(fy, fm - 1, fd);
  const to = Date.UTC(ty, tm - 1, td);
  return Math.floor((to - from) / 86_400_000) + 1;
}

/**
 * 지수가중이동평균(EWMA)의 가중치.
 * λ = 2 / (기간 + 1). 최근 날짜일수록 크게 반영된다.
 */
const ACUTE_LAMBDA = 2 / (ACUTE_WINDOW_DAYS + 1);
const CHRONIC_LAMBDA = 2 / (CHRONIC_WINDOW_DAYS + 1);

/** 실측 반영률이 이 값을 넘으면 추정 표시를 뗀다. */
export const REAL_WEIGHT_TRUSTED = 0.9;

export type AcwrResult = {
  /** 최근 급성 부하 (주당 환산값 — 화면 표기 호환용) */
  acute: number;
  /** 평소 만성 부하 (주당 환산값) */
  chronic: number;
  /**
   * 급성 ÷ 만성.
   * 문진 기준선이 있으면 기록 첫날부터 나오고,
   * 없으면 예전처럼 28일치가 쌓여야 나온다.
   */
  ratio: number | null;
  zone: AcwrZone | null;
  /** 첫 기록부터 오늘까지의 날 수 */
  historyDays: number;
  /** (기준선 없는 경우) 지수가 나오기까지 남은 날 수 */
  daysNeeded: number;
  /** 문진 추정치가 섞여 있는가 */
  estimated: boolean;
  /** 만성 부하에서 실제 기록이 차지하는 비중 (0~1) */
  realWeight: number;
};

/**
 * 부하 지수를 EWMA로 계산한다.
 *
 * - 급성·만성 모두 하루 부하의 지수가중평균이라 최근일수록 크게 반영된다.
 * - seedDailyLoad(가입 문진 추정치)가 있으면 그 값을 시작점으로 삼아
 *   첫 기록부터 지수를 낼 수 있다. 기록이 쌓일수록 시작점의 영향은
 *   (1-λ)^일수 로 줄어들며, 그 비율을 realWeight로 함께 돌려준다.
 * - 기준선이 없으면 예전과 같은 28일 규칙을 지킨다(첫 주 평균을 시작점으로 사용).
 *
 * 받는 것은 '날짜별 하루 부하'다. 무엇을 부하로 볼지는 부르는 쪽이 정한다 —
 * 투구는 투구수 × 강도, 운동은 시간(분) × 강도. 둘은 단위가 달라 합치지 않고
 * 각각 지수를 낸다. 지수는 '평소 대비 몇 배'라 단위가 없어서, 같은 계산기를
 * 두 곳에 쓸 수 있다.
 */
export type AcwrTrendPoint = {
  dateKey: string;
  /** 그날 기준으로 낸 지수. 아직 못 내는 날은 null */
  ratio: number | null;
};

/**
 * 최근 며칠의 지수를 하루씩 낸다.
 *
 * 지수 하나만 크게 보여주면 요일 때문에 오르내리는 것을 알 수가 없다. 같은
 * 훈련을 12주 반복한 선수도 오늘이 무슨 요일이냐에 따라 0.79~1.25 사이를
 * 오간다 — 최근 부하는 최근 며칠에 크게 반응하도록(가중평균) 만들어져 실질적
 * 기억이 4일쯤인데, 훈련 주기는 7일이라 주기를 못 담아내기 때문이다.
 *
 * 계산을 바꾸지는 않는다. 이 방식은 급증을 빨리 잡아내려고 고른 것이고 실제로
 * 잘 잡는다(몰아 던지면 2.04). 대신 흐름을 함께 보여줘서, 오늘 값이 낮아도
 * 흐름이 평평하면 그것이 보이게 한다.
 */
export function acwrTrend(
  dailyLoads: Map<string, number>,
  today = appNow(),
  days = 14,
  opts?: { seedDailyLoad?: number | null }
): AcwrTrendPoint[] {
  const todayKey = toDateKey(today);
  return Array.from({ length: days }, (_, i) => {
    const dateKey = shiftDateKey(todayKey, i - days + 1);
    /*
     * 그날까지의 부하만 넣어 그날 기준으로 낸다. 뒤 날짜를 함께 넣으면
     * "그때 화면에 뜬 값"이 아니라 지금 와서 다시 센 값이 된다.
     */
    const upTo = new Map([...dailyLoads].filter(([key]) => key <= dateKey));
    const at = new Date(`${dateKey}T12:00:00.000Z`);
    return { dateKey, ratio: computeAcwr(upTo, at, opts).ratio };
  });
}

export function computeAcwr(
  dailyLoads: Map<string, number>,
  today = appNow(),
  opts?: { seedDailyLoad?: number | null }
): AcwrResult {
  const todayKey = toDateKey(today);
  const seed = opts?.seedDailyLoad ?? null;

  const firstKey = [...dailyLoads.keys()].sort()[0];
  const historyDays = firstKey ? daysBetween(firstKey, todayKey) : 0;
  const daysNeeded = Math.max(0, CHRONIC_WINDOW_DAYS - historyDays);

  // 기록이 하나도 없으면 지수를 내지 않는다.
  // (기준선만으로 1.0을 보여주는 건 실측이 아니라 눈속임이다.)
  if (!firstKey) {
    return {
      acute: seed != null ? seed * 7 : 0,
      chronic: seed != null ? seed * 7 : 0,
      ratio: null,
      zone: null,
      historyDays: 0,
      daysNeeded: seed != null ? 0 : CHRONIC_WINDOW_DAYS,
      estimated: seed != null,
      realWeight: 0,
    };
  }

  // 첫 기록일부터 오늘까지 하루씩 EWMA를 갱신한다. 기록 없는 날은 0.
  const days: string[] = [];
  for (let key = firstKey; ; key = shiftDateKey(key, 1)) {
    days.push(key);
    if (key === todayKey || days.length > 400) break;
  }

  // 시작점: 문진 추정치가 있으면 그 값, 없으면 첫 주 실측 평균.
  // (0에서 시작하면 만성이 낮게 잡혀 지수가 부풀어 오른다.)
  let init: number;
  if (seed != null) {
    init = seed;
  } else {
    const firstWeek = days.slice(0, Math.min(7, days.length));
    init =
      firstWeek.reduce((sum, k) => sum + (dailyLoads.get(k) ?? 0), 0) /
      firstWeek.length;
  }

  let acuteEwma = init;
  let chronicEwma = init;
  for (const key of days) {
    const load = dailyLoads.get(key) ?? 0;
    acuteEwma = load * ACUTE_LAMBDA + acuteEwma * (1 - ACUTE_LAMBDA);
    chronicEwma = load * CHRONIC_LAMBDA + chronicEwma * (1 - CHRONIC_LAMBDA);
  }

  // 만성 부하에서 시작점(추정 or 첫 주)이 아직 차지하는 비중
  const seedWeight = Math.pow(1 - CHRONIC_LAMBDA, days.length);
  const realWeight = 1 - seedWeight;
  const estimated = seed != null && realWeight < REAL_WEIGHT_TRUSTED;

  // 주당 환산값으로 돌려줘 기존 화면·문구("최근 7일 부하")와 호환한다.
  const acute = acuteEwma * 7;
  const chronic = chronicEwma * 7;

  // 기준선이 없으면 예전 규칙대로 28일을 채워야 지수를 낸다.
  if (seed == null && daysNeeded > 0) {
    return {
      acute,
      chronic,
      ratio: null,
      zone: null,
      historyDays,
      daysNeeded,
      estimated: false,
      realWeight,
    };
  }

  if (chronic <= 0) {
    return {
      acute,
      chronic,
      ratio: null,
      zone: null,
      historyDays,
      daysNeeded: 0,
      estimated,
      realWeight,
    };
  }

  const ratio = acuteEwma / chronicEwma;
  return {
    acute,
    chronic,
    ratio,
    zone: zoneOf(ratio),
    historyDays,
    daysNeeded: 0,
    estimated,
    realWeight,
  };
}
