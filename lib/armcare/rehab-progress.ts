import { type ArmcareAreaKey } from '@/lib/armcare/anatomy';


import { type RehabSeverity, type RehabStage } from '@/lib/armcare/rehab-regions';
import { type RehabConditionKey } from '@/lib/armcare/rehab-plan';


/** 재활 규칙 — 지금 상태 · 단계 올리기 · 단계 시험 · 투구 복귀표. 밖에서는 입구 '@/lib/armcare/rehab' 로 가져다 쓴다. */

/* ─────────────────────────────── 지금 상태 ─────────────────────────────── */

/** 상태 계산이 보는 재활 — DB 줄을 읽어 맞춘 것(lib/armcare/rehab-store.ts) */
export type RehabProgramLike = {
  area: ArmcareAreaKey;
  condition: RehabConditionKey | null;
  severity: RehabSeverity;
  stage: RehabStage;
  /** 이 단계를 시작한 날 YYYY-MM-DD */
  stageStartedOn: string;
  stageShortenDays: number;
  /** 재활을 시작한 날 YYYY-MM-DD */
  startedOn: string;
};

/** 기존 투구 기록의 통증 표기만 읽는다. */
export const THROW_TAG = '재활 투구 복귀표';

export type ThrowPain = 'none' | 'faded' | 'stayed';

const THROW_PAIN_TEXT: Record<ThrowPain, string> = {
  none: '통증 없음',
  faded: '몸 풀 때 통증(15개 안에 사라짐)',
  stayed: '통증 계속',
};
const LATER_PAIN_TEXT = '던진 뒤 통증';

export type ThrowRecord = {
  /** 'YYYY-MM-DD' */
  date: string;
  /** 1~6 칸(THROWING_STEPS) */
  step: number;
  pitches: number;
  pain: ThrowPain;
  /** 던지고 1시간 넘게 · 다음 날 아팠다(나중에 붙인다) */
  laterPain: boolean;
};

export const isThrowStep = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 6;

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const THROW_MEMO_RE = new RegExp(
  `^${esc(THROW_TAG)} (\\d)칸 · [^·]+ · (${(Object.keys(THROW_PAIN_TEXT) as ThrowPain[]).map((k) => esc(THROW_PAIN_TEXT[k])).join('|')})( · ${esc(LATER_PAIN_TEXT)})?\\s*$`
);

/** 메모 → 칸 · 통증. 꼬리표가 아니면 null */
export function parseThrowMemo(memo: string | null | undefined): Pick<ThrowRecord, 'step' | 'pain' | 'laterPain'> | null {
  if (!memo) return null;
  const m = THROW_MEMO_RE.exec(memo);
  if (!m) return null;
  const step = Number(m[1]);
  const pain = (Object.keys(THROW_PAIN_TEXT) as ThrowPain[]).find((k) => THROW_PAIN_TEXT[k] === m[2]);
  if (!isThrowStep(step) || !pain) return null;
  return { step, pain, laterPain: m[3] != null };
}
