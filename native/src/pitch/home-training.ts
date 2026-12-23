import { mechanicsLevel, type LevelKey } from '@/lib/mechanics/levels';
import { VELO_LEGACY_BLOCK, type ThrowingActiveView } from '@/lib/mechanics/throwing';
import { throwingHref } from '@/lib/mechanics/throwing-catalog';
import { heroOf, programPlanHref } from '~/pitch/program-preview';

/**
 * 투구 홈의 훈련 카드 — 수준별 투구 레슨과 목적별 프로그램을 함께 보고 무엇을 이어 할지 정한다(PITCH-FOUR-02-R1 2절). 순수 파일.
 * 둘은 서버의 서로 다른 진행이다(app-training-parts.loadAppMechanics · mechanics.loadThrowingPlan — 16주 구속 훈련도 뒤의 것에 든다).
 * 둘 다 새로 받아 비어 있을 때만 '없다'고 한다 — 못 받았거나 받아 둔 빈 값이면 확인 중 · 다시 불러오기로 둔다. 어제 받아 둔 값으로 오늘 할 일을 말하지 않는다.
 */
type Rx = { finished: boolean; done: number; total: number; /** 단계별 처방 — 횟수가 아니라 단계로 나아간다 */ skill: unknown };
export type LevelSource = { today: string; program: { level: LevelKey | null; index: number; total: number; week: number | null; finishedToday: boolean; focus?: Rx | null } | null };
export type PlanSource = {
  today: string;
  active: Pick<ThrowingActiveView, 'programId' | 'name' | 'mode' | 'blocked' | 'note' | 'open' | 'doneToday' | 'today'> | null;
  runs: { name: string; reason: 'finished' | 'replaced'; endedOn: string }[];
};
/** fresh — 이 화면을 연 뒤 서버에서 받은 값인가. 아니면 받아 둔 값이라 '없다'고 말하지 않는다 */
type Source<T> = { data: T | null; failed: boolean; fresh: boolean };
export type TrainingCard = { key: string; title: string; line: string; href: string; photo: 'mechanics' | 'pitch' };
export type HomeTraining =
  | { state: 'locked' | 'loading' | 'failed' }
  | { state: 'none'; finished: string | null }
  | { state: 'active'; cards: TrainingCard[]; /** 마지막에 연 것 — 모르면 null(둘이면 두 줄로) */ lead: string | null; /** 새로 받지 못한 것이 있다 */ partial: boolean };

/** 마지막에 연 훈련의 이름(last-training.ts) */
export const MECHANICS_KEY = 'mechanics';
export const planKey = (programId: string) => `plan:${programId}`;
export const TRAINING_ALL = throwingHref();

/** 목적별 프로그램의 오늘 한 줄 */
export function planLine(a: NonNullable<PlanSource['active']>): string {
  if (a.blocked === VELO_LEGACY_BLOCK) return a.doneToday ? '오늘 기록 완료' : '16주 일정 진행 중';
  if (a.open) return `세션 진행 중 · ${a.open.guide?.current.title ?? a.open.title}`;
  if (a.doneToday) return `오늘 기록 완료 · ${a.doneToday.title}`;
  if (a.mode === 'daily') return '오늘 상황에 맞는 루틴을 골라요';
  return a.today ? `오늘 · ${a.today.title}` : '오늘 예정된 훈련이 없어요';
}

export function homeTraining(i: { locked: boolean; today: string; level: Source<LevelSource>; plan: Source<PlanSource>; last: string | null }): HomeTraining {
  if (i.locked) return { state: 'locked' };
  const cards: TrainingCard[] = [];
  const p = i.level.data?.program;
  const levelName = p?.level ? `${mechanicsLevel(p.level).name} 투구 레슨` : null;
  /* 3D 리포트 처방은 수준 열두 번을 마친 뒤에도 이어진다(app/training-mechanics.tsx 의 completed 와 같은 판정) */
  const rx = p?.focus && !p.focus.finished ? p.focus : null;
  if (p?.level && levelName && (rx || p.week != null)) {
    const steps = rx ? (rx.skill ? '진행 중' : `${Math.min(rx.done + 1, rx.total)}회차 · ${rx.total}회 과정`) : `${p.index + 1}회차 · ${p.total}회 과정`;
    cards.push({
      key: MECHANICS_KEY,
      title: rx && p.week == null ? '3D 리포트 처방' : levelName,
      line: p.finishedToday && i.level.data!.today === i.today ? '오늘 훈련 완료' : rx && p.week != null ? `3D 리포트 처방 ${steps}` : steps,
      href: '/training-mechanics',
      photo: 'mechanics',
    });
  }
  const a = i.plan.data?.active;
  if (a) cards.push({ key: planKey(a.programId), title: a.name, line: i.plan.data!.today === i.today ? planLine(a) : '진행 중', href: programPlanHref(a.programId), photo: heroOf(a.programId) });

  const failed = i.level.failed || i.plan.failed;
  if (cards.length) {
    const lead = cards.find((c) => c.key === i.last)?.key ?? null;
    return { state: 'active', cards: lead ? [...cards].sort((x, y) => Number(y.key === lead) - Number(x.key === lead)) : cards, lead, partial: failed };
  }
  if (failed) return { state: 'failed' };
  if (!i.level.data || !i.plan.data || !i.level.fresh || !i.plan.fresh) return { state: 'loading' };
  const lastRun = i.plan.data.runs[0];
  return { state: 'none', finished: (p?.level && p.week == null ? levelName : null) ?? (lastRun?.reason === 'finished' ? lastRun.name : null) };
}
