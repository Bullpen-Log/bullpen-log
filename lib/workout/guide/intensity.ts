/**
 * 첫 운동 가이드 — 강도 안내와 시작 무게 계산(FIRST-EXERCISE-GUIDE r1). 순수 모듈 — 아무것도 저장하지 않는다.
 *
 * 숫자는 승인된 정책(INTENSITY_POLICIES)이 그 항목 열쇠 그대로 · 그 장비 그대로 · 그 단위로 있을 때만 낸다. 운영 목록은 비어 있다 —
 * 검토를 마친 시작 무게 규칙이 아직 없다(일반 비율 · 다른 운동 환산 · 공 크기 → 무게 환산을 만들지 않는다). 그 밖에는 글 안내만 낸다:
 *   - 메디신볼 · 플라이오볼 → 공 고르기 글(크기로 무게를 정하지 않는다)
 *   - 바벨 · 덤벨 · 케틀벨 · 원판 → 자유 중량 글, 케이블 · 머신 → 기구 글, 밴드 → 밴드 글(kg 없음)
 *   - 맨몸 근력 · 파워 · 코어 → 힘든 정도 안내, 몸풀기 · 가동성 · 회복과 맨몸 · 야구공뿐인 드릴 → 강도 단계를 빼고 넘긴다(null)
 *   - 성장기 · 통증/재활 → 숫자 없이 코치와 정한 강도를 따르라는 글
 *
 * 숫자 계산: 기준값(승인된 기록의 추정 1RM 또는 직접 넣은 값, kg) × [lowRatio, highRatio] → 정책 · 장비 한계(clamp)와 겹친 구간 →
 * 그 단위의 실제 무게 가운데 구간 안의 것만(올림 없음 — 위 끝을 넘는 무게는 내지 않는다). 쓸 수 있는 무게가 없으면 숫자를 내지 않는다.
 */
import { equipmentDisplayName, AMOUNT_LIMITS, INTENSITY_LEVELS } from '@/lib/exercise-meta';
import { fromWeight, toWeight, type WeightUnit } from '@/lib/units';
import { estimate1RM, MAX_E1RM_REPS } from '@/lib/workout/history';
import {
  FREE_MASS_EQUIPMENT,
  IMPLEMENT_EQUIPMENT,
  INDICATED_EQUIPMENT,
  BAND_EQUIPMENT,
  SUPPORT_EQUIPMENT,
  resolveRecordingContract,
  type MassBasis,
} from '@/lib/workout/load/contract';
import {
  INTENSITY_FOOTNOTE,
  parseGuideKey,
  sameGuideKey,
  type GuideIntensityContext,
  type GuideItemInput,
  type GuideItemKey,
  type IntensityGuidance,
} from '@/lib/workout/guide/contract';
import { GUIDE_LABELS, GUIDE_MESSAGES, INTENSITY_COPY } from '@/lib/workout/guide/copy';

/* ------------------------------------ 정책 ------------------------------------ */

/** 성장기 선 — lib/report/plan.ts YOUTH_AGE_THRESHOLD 와 같다(시험이 맞춰 본다). 그 파일은 체크인 · 시계를 끌고 와 여기서 부르지 않는다 */
export const GUIDE_YOUTH_AGE = 16;

/** 기록 기준값이 이 날수보다 오래되면 직접 확인을 받는다 */
export const REFERENCE_STALE_DAYS = 180;

/** 숫자를 낼 수 있는 무게 뜻 — 자유 중량만(기구 설정값 · 도구 무게 · 더한 무게는 아니다) */
const NUMERIC_BASES: readonly MassBasis[] = ['barbellTotal', 'perImplement', 'platesHeld'];

/** 그 장비의 실제 무게 — 목록이거나 일정 간격(정책 단위) */
export type AvailableWeights =
  | { kind: 'list'; values: readonly number[] }
  | { kind: 'increment'; step: number; min: number; max: number };

/** 시작 무게 정책 한 줄 — 검토 · 승인 전(pending)에는 숫자를 내지 않는다 */
export type IntensityPolicy = {
  id: string;
  /** 그 항목 열쇠 그대로(ExerciseVideo.id 는 변형 단위다) */
  key: GuideItemKey;
  /** 그 장비 그대로 · 장비 기록 계약의 무게 뜻(lib/workout/load/contract.ts) */
  apparatus: { equipment: string; massBasis: MassBasis };
  /** 계획한 쓰임(예: 성인 근력 첫 세트) — 검토 기록 */
  intendedUse: string;
  /** 허용 범위 — 성장기 · 통증/재활은 늘 뺀다(숫자를 내지 않는다) */
  boundaries: { minAgeYears: number; painOrRehab: 'excluded' };
  /** 이 정책의 장비 무게 단위 — 화면 단위와 같을 때만 쓴다(섞인 단위로 셈하지 않는다) */
  unit: WeightUnit;
  /** 기준값의 종류 — 기록의 추정 1RM(직접 고칠 수 있음) · 직접 넣은 값만 */
  input: 'history-e1rm' | 'manual-reference';
  /** 기준값에 곱하는 비율 0 < low ≤ high ≤ 1 */
  bounds: { lowRatio: number; highRatio: number };
  /** 정책 · 장비 한계(kg) */
  clamp: { minKg: number; maxKg: number };
  /** 정책 단위의 실제 무게 */
  availableWeights: AvailableWeights;
  source: string;
  policyVersion: number;
  approval: 'approved' | 'pending';
};

/** 운영 목록 — 비어 있다(머리말). 시험은 따로 만든 견본 정책으로 계산 길을 확인한다 */
export const INTENSITY_POLICIES: readonly IntensityPolicy[] = [];

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** 정책 한 줄이 셈해도 되는 모양인가(승인 여부와 따로). 실제 무게 목록은 여기서 보지 않는다 — 비면 '쓸 수 있는 무게 없음' */
export function policyWellFormed(p: IntensityPolicy): boolean {
  if (!p || typeof p !== 'object' || !nonEmpty(p.id) || !parseGuideKey(p.key)) return false;
  if (!p.apparatus || !(FREE_MASS_EQUIPMENT as readonly string[]).includes(p.apparatus.equipment)) return false;
  if (!NUMERIC_BASES.includes(p.apparatus.massBasis)) return false;
  if (!nonEmpty(p.intendedUse) || !nonEmpty(p.source)) return false;
  if (!p.boundaries || !finite(p.boundaries.minAgeYears) || p.boundaries.minAgeYears < GUIDE_YOUTH_AGE) return false;
  if (p.boundaries.painOrRehab !== 'excluded') return false;
  if (p.unit !== 'kg' && p.unit !== 'lb') return false;
  if (p.input !== 'history-e1rm' && p.input !== 'manual-reference') return false;
  const b = p.bounds;
  if (!b || !finite(b.lowRatio) || !finite(b.highRatio) || b.lowRatio <= 0 || b.lowRatio > b.highRatio || b.highRatio > 1) return false;
  const c = p.clamp;
  if (!c || !finite(c.minKg) || !finite(c.maxKg) || c.minKg < 0 || c.minKg > c.maxKg || c.maxKg > AMOUNT_LIMITS.weightKg) return false;
  if (!Number.isInteger(p.policyVersion) || p.policyVersion < 1) return false;
  return p.approval === 'approved' || p.approval === 'pending';
}

/** 정책 단위의 실제 무게(오름차순, 겹침 없음). 간격이 맞지 않거나 값이 없으면 빈 목록 */
export function availableValues(a: AvailableWeights | null | undefined): number[] {
  if (!a || typeof a !== 'object') return [];
  let out: number[] = [];
  if (a.kind === 'list' && Array.isArray(a.values)) {
    out = a.values.filter((v) => finite(v) && v > 0);
  } else if (a.kind === 'increment') {
    const { step, min, max } = a;
    if (!finite(step) || !finite(min) || !finite(max) || step <= 0 || min <= 0 || max < min) return [];
    const count = Math.floor((max - min) / step + 1e-9);
    if (count > 2000) return [];
    for (let i = 0; i <= count; i++) out.push(Number((min + i * step).toFixed(4)));
  }
  return [...new Set(out)].sort((x, y) => x - y);
}

/* ---------------------------------- 장비 묶음 ---------------------------------- */

type Family = 'throwBall' | 'free' | 'indicated' | 'water' | 'band';

const THROW_BALLS: readonly string[] = ['메디신볼', '플라이오볼'];
const WATER: readonly string[] = (IMPLEMENT_EQUIPMENT as readonly string[]).filter((e) => !THROW_BALLS.includes(e));
/** 무게 판단이 없는 장비 — 받침 · 맨몸, 드릴의 야구공 · 막대 */
const NO_LOAD: readonly string[] = [...SUPPORT_EQUIPMENT, '야구공', '막대'];
/** 숫자를 내지 않는 던지기 · 도구 장비(무게 공 · 물 도구 · 야구공) */
const THROW_OR_IMPLEMENT: readonly string[] = [...IMPLEMENT_EQUIPMENT, '야구공'];

/** 고르는 차례 — 던지는 공이 먼저(숫자 금지), 그다음 무게 · 기구 · 물 도구 · 밴드 */
const FAMILY_ORDER: readonly { family: Family; equipment: readonly string[] }[] = [
  { family: 'throwBall', equipment: THROW_BALLS },
  { family: 'free', equipment: FREE_MASS_EQUIPMENT },
  { family: 'indicated', equipment: INDICATED_EQUIPMENT },
  { family: 'water', equipment: WATER },
  { family: 'band', equipment: BAND_EQUIPMENT },
];

/** 맨몸 근력 · 파워 · 코어 — 힘든 정도를 안내한다 */
const EFFORT_CATEGORIES: readonly string[] = ['하체 스트렝스', '상체 스트렝스', '파워', '코어'];
/** 무게 판단이 없는 분류 — 맨몸이면 강도 단계를 뺀다 */
const NO_LOAD_CATEGORIES: readonly string[] = ['워밍업', '모빌리티', '회복 및 보강', '유산소'];
/** 그 밖의 맨몸 운동은 강도 단계가 '중간' 이상일 때만 힘든 정도를 안내한다 */
const EFFORT_MIN_LEVEL = 3;

const cleanEquipment = (item: GuideItemInput): string[] =>
  [...new Set((Array.isArray(item.equipment) ? item.equipment : []).filter(nonEmpty))];

type Base =
  | { kind: 'family'; family: Family; equipment: string; text: string; points: readonly string[] }
  | { kind: 'effort'; text: string; points: readonly string[] };

const FAMILY_COPY: Record<Family, { text: string; points: readonly string[] }> = {
  throwBall: INTENSITY_COPY.medicineBall,
  free: INTENSITY_COPY.freeWeight,
  indicated: INTENSITY_COPY.machine,
  /* 물 도구(워터백 · 워터볼) — 검토한 전용 글이 없어 자유 중량 글(숫자 없음)을 쓴다 */
  water: INTENSITY_COPY.freeWeight,
  band: INTENSITY_COPY.band,
};

/** 숫자 없이 보일 기본 안내 — 강도 판단이 없으면 null */
function baseGuidance(item: GuideItemInput): Base | null {
  const eq = cleanEquipment(item);
  for (const f of FAMILY_ORDER) {
    const hit = eq.find((e) => f.equipment.includes(e));
    if (hit) return { kind: 'family', family: f.family, equipment: hit, ...FAMILY_COPY[f.family] };
  }
  /* 아는 무게 장비가 없다 — 모르는 장비가 섞였으면 짐작하지 않는다 */
  if (eq.some((e) => !NO_LOAD.includes(e))) return null;
  if (item.key.kind === 'drill') return null;
  const category = typeof item.category === 'string' ? item.category : '';
  if (NO_LOAD_CATEGORIES.includes(category)) return null;
  if (EFFORT_CATEGORIES.includes(category)) return { kind: 'effort', ...INTENSITY_COPY.effort };
  const level = INTENSITY_LEVELS.find((l) => l.name === item.intensity)?.level ?? null;
  return level != null && level >= EFFORT_MIN_LEVEL ? { kind: 'effort', ...INTENSITY_COPY.effort } : null;
}

function qualitative(base: Base, text: string, extra: readonly string[] = []): IntensityGuidance {
  return {
    kind: 'qualitative',
    equipment: base.kind === 'family' ? base.equipment : null,
    text,
    points: [...extra, ...base.points],
  };
}

function plain(base: Base): IntensityGuidance {
  return base.kind === 'effort'
    ? { kind: 'effort', text: base.text, points: [...base.points] }
    : qualitative(base, base.text);
}

/* ---------------------------------- 기준값 ---------------------------------- */

export type GuidanceOptions = {
  /** 시험 · 미리보기용 정책 목록 — 없으면 운영 목록 */
  policies?: readonly IntensityPolicy[];
  /** 직접 넣은 기준값(kg) — 화면이 고른 단위에서 kg 로 바꿔 넘긴다(lib/units fromWeight) */
  manualReferenceKg?: number | null;
  /** 화면 무게 단위 — 정책 단위와 같아야 숫자를 낸다 */
  unit?: WeightUnit;
  /** 오늘('YYYY-MM-DD' 또는 ISO) — 기록이 오래됐는지 볼 때 */
  now?: string;
};

export type NumericInputState =
  /** 숫자를 낼 승인된 정책이 없다(또는 성장기 · 통증 · 던지기 · 모르는 계정) */
  | { state: 'none' }
  /** 승인된 정책은 있는데 화면 단위의 장비 무게가 없다 */
  | { state: 'unit-mismatch'; policy: IntensityPolicy }
  /** 기준값이 필요하다 — 없음 · 오래됨 · 잘못 넣음. 화면은 직접 입력 칸을 연다 */
  | { state: 'needs-input'; policy: IntensityPolicy; reason: 'missing' | 'stale' | 'invalid' }
  | { state: 'ready'; policy: IntensityPolicy; reference: { valueKg: number; source: 'history' | 'manual'; on: string | null } };

const DAY_MS = 86_400_000;

/** 날짜 칸 → 그날 0시(UTC) ms. 모양이 틀리면 null */
function dayMs(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(ms);
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return null;
  return ms;
}

/** 직접 넣은 kg — 유한하고 0 보다 크고 사람이 드는 범위 안 */
export function validReferenceKg(v: unknown): v is number {
  return finite(v) && v > 0 && v <= AMOUNT_LIMITS.weightKg;
}

/** 숫자를 내도 되는 항목 · 계정인가 — 승인된 정책을 찾기 전의 안전 조건 */
function numericAllowed(item: GuideItemInput, ctx: GuideIntensityContext | null): boolean {
  if (!ctx || ctx.youth !== false || ctx.painOrRehab !== false) return false;
  return !cleanEquipment(item).some((e) => THROW_OR_IMPLEMENT.includes(e));
}

/** 그 항목 · 장비에 맞는 승인된 정책(단위는 따로 본다) */
function matchingPolicies(item: GuideItemInput, policies: readonly IntensityPolicy[]): IntensityPolicy[] {
  const eq = cleanEquipment(item);
  const contract = resolveRecordingContract({ equipment: eq, category: item.category, movementPattern: item.movementPattern ?? null });
  if (contract.readiness !== 'ready' || contract.mode !== 'externalMass') return [];
  return policies.filter(
    (p) =>
      policyWellFormed(p) &&
      p.approval === 'approved' &&
      sameGuideKey(p.key, item.key) &&
      eq.includes(p.apparatus.equipment) &&
      contract.massBasis === p.apparatus.massBasis
  );
}

/**
 * 숫자 길의 입력 상태 — 화면이 직접 입력 칸을 열지 정한다. guidanceFor 도 이것을 쓴다.
 * 기록 기준값: ctx.references 가운데 그 열쇠 그대로 · 모양이 맞는 것 → 추정 1RM(lib/workout/history estimate1RM) →
 * 180일 안의 가장 최근 것(같은 날이면 큰 값). 직접 넣은 값이 있으면 그것이 이긴다(기록을 고친 값).
 */
export function numericInputFor(
  item: GuideItemInput,
  ctx: GuideIntensityContext | null,
  opts: GuidanceOptions = {}
): NumericInputState {
  if (!numericAllowed(item, ctx)) return { state: 'none' };
  const candidates = matchingPolicies(item, opts.policies ?? INTENSITY_POLICIES);
  if (candidates.length === 0) return { state: 'none' };
  const unit: WeightUnit = opts.unit === 'lb' ? 'lb' : 'kg';
  const sameUnit = candidates.filter((p) => p.unit === unit);
  if (sameUnit.length === 0) return { state: 'unit-mismatch', policy: candidates[0] };
  /* 같은 열쇠 · 단위에 둘 이상이면 판이 높은 것(같으면 목록 앞) */
  const policy = sameUnit.reduce((best, p) => (p.policyVersion > best.policyVersion ? p : best));

  const manual = opts.manualReferenceKg;
  if (manual !== undefined && manual !== null) {
    const kg = validReferenceKg(manual) ? Number(manual.toFixed(2)) : null;
    return kg != null && validReferenceKg(kg)
      ? { state: 'ready', policy, reference: { valueKg: kg, source: 'manual', on: null } }
      : { state: 'needs-input', policy, reason: 'invalid' };
  }
  if (policy.input !== 'history-e1rm') return { state: 'needs-input', policy, reason: 'missing' };

  const nowMs = dayMs(opts.now ?? new Date().toISOString());
  let fresh: { valueKg: number; on: string; ms: number } | null = null;
  let stale = false;
  for (const r of ctx?.references ?? []) {
    if (!r || !sameGuideKey(r.key, item.key) || !validReferenceKg(r.valueKg)) continue;
    if (!Number.isInteger(r.reps) || r.reps < 1 || r.reps > MAX_E1RM_REPS) continue;
    const ms = dayMs(r.on);
    const e1rm = estimate1RM(r.valueKg, r.reps);
    if (ms == null || e1rm == null || !validReferenceKg(e1rm)) continue;
    /* 오늘을 모르면 새 기록인지 알 수 없다 — 오래된 것으로 보고 직접 확인을 받는다 */
    if (nowMs == null || ms > nowMs + DAY_MS) {
      stale = stale || nowMs == null;
      continue;
    }
    if ((nowMs - ms) / DAY_MS > REFERENCE_STALE_DAYS) {
      stale = true;
      continue;
    }
    if (!fresh || ms > fresh.ms || (ms === fresh.ms && e1rm > fresh.valueKg)) fresh = { valueKg: e1rm, on: r.on.slice(0, 10), ms };
  }
  if (fresh) return { state: 'ready', policy, reference: { valueKg: fresh.valueKg, source: 'history', on: fresh.on } };
  return { state: 'needs-input', policy, reason: stale ? 'stale' : 'missing' };
}

/* ---------------------------------- 구간 ---------------------------------- */

const ceil2 = (x: number) => Math.ceil(x * 100 - 1e-7) / 100;
const floor2 = (x: number) => Math.floor(x * 100 + 1e-7) / 100;

/**
 * 기준값 → 허용 구간(kg, 정책 한계와 겹친 곳) → 정책 단위의 실제 무게 가운데 구간 안의 것. 구간이 비면 null.
 * 아래 끝은 올림, 위 끝은 내림(0.01kg) — 위 끝을 넘는 무게는 내지 않는다.
 */
export function intervalFor(
  policy: IntensityPolicy,
  referenceKg: number
): { lowKg: number; highKg: number; offered: number[] } | null {
  if (!validReferenceKg(referenceKg)) return null;
  const lowKg = ceil2(Math.max(referenceKg * policy.bounds.lowRatio, policy.clamp.minKg));
  const highKg = floor2(Math.min(referenceKg * policy.bounds.highRatio, policy.clamp.maxKg));
  if (!(lowKg > 0) || lowKg > highKg) return null;
  /* 비교는 정책 단위 하나로 — 구간을 그 단위로 바꾼 뒤 견준다 */
  const lowU = toWeight(lowKg, policy.unit);
  const highU = toWeight(highKg, policy.unit);
  const eps = 1e-9 * Math.max(1, highU);
  const offered = availableValues(policy.availableWeights).filter((w) => w >= lowU - eps && w <= highU + eps);
  return { lowKg, highKg, offered };
}

/* ---------------------------------- 안내 ---------------------------------- */

/**
 * 그 항목의 강도 안내. null 이면 강도 단계를 뺀다. 계산만 한다 — 훈련 기록 · 목표 무게를 바꾸지 않는다.
 */
export function guidanceFor(
  item: GuideItemInput,
  ctx: GuideIntensityContext | null,
  opts: GuidanceOptions = {}
): IntensityGuidance | null {
  const base = baseGuidance(item);
  if (!base) return null;
  if (ctx?.youth === true || ctx?.painOrRehab === true) return qualitative(base, INTENSITY_COPY.youthOrPain);

  const input = numericInputFor(item, ctx, opts);
  switch (input.state) {
    case 'none':
      return plain(base);
    case 'unit-mismatch':
      return qualitative(base, base.text, [GUIDE_MESSAGES.unitMismatch]);
    case 'needs-input':
      return input.reason === 'stale'
        ? qualitative(base, base.text, [GUIDE_MESSAGES.staleReference])
        : input.reason === 'invalid'
          ? qualitative(base, base.text, [GUIDE_MESSAGES.invalidInput])
          : plain(base);
    case 'ready': {
      const { policy, reference } = input;
      const range = intervalFor(policy, reference.valueKg);
      if (!range || range.offered.length === 0) return qualitative(base, base.text, [GUIDE_LABELS.noOfferedWeight]);
      return {
        kind: 'numeric',
        policyId: policy.id,
        policyVersion: policy.policyVersion,
        equipment: policy.apparatus.equipment,
        reference,
        interval: { lowKg: range.lowKg, highKg: range.highKg },
        offered: range.offered,
        unit: policy.unit,
        footnote: INTENSITY_FOOTNOTE,
        text: INTENSITY_COPY.numeric,
      };
    }
  }
}

/** 화면 무게 단위의 값을 kg 로(직접 입력 칸) — 잘못된 값이면 null */
export function manualReferenceFrom(value: unknown, unit: WeightUnit): number | null {
  if (!finite(value) || value <= 0) return null;
  const kg = fromWeight(value, unit);
  return validReferenceKg(kg) ? kg : null;
}

/** 안내가 가리키는 장비의 화면 이름(사진 · 글 대신) */
export function guidanceEquipmentName(g: IntensityGuidance): string | null {
  return g.kind === 'effort' || !g.equipment ? null : equipmentDisplayName(g.equipment);
}
