import 'server-only';
import { revalidatePath } from 'next/cache';
import { slotsKey } from '@/lib/coach/tools';
import { copyOf } from '@/lib/coach/server-copy';
import type { CoachLocale } from '@/lib/coach/locale';
import { coachPaid } from '@/lib/coach-access';
import { applyAdjust, readAdjust } from '@/lib/coach/adjust';
import { coachWeekBase } from '@/lib/coach/today';
import { prepareSyncToday, remakesToday } from '@/lib/coach/today-sync';
import type { TodayPlanUser } from '@/lib/training/today-plan';
import type { TxOp } from '@/lib/tx-op';

type Result = { ok: true } | { error: string };

/**
 * 조정 단추 · 이번 주 바꾸기 카드의 적용(10-5 U35) — 미리본 그 틀일 때만 바꾸고, 오늘이 바뀌면 만든 오늘 운동도 같이(prepareSyncToday).
 * 2026-12-11 COACH-AUDIT-FIX 11 — 준비(읽기 · 계산 · 검사)와 write(tx) · after 로 나눴다. 앱의 조정 단추(app/actions/coach.ts applyCoachAdjust)는
 * 제 트랜잭션 하나로, 코치 카드(lib/coach/card-ops.ts)는 제 잠금 · 동의 울타리 트랜잭션 안에서 같은 write 를 부른다.
 * write 는 커밋 때 틀을 tx 로 다시 읽어 미리본 틀 · 같은 바꾸기 결과일 때만 쓴다(그새 틀이 바뀌었거나 오늘 운동을 시작했으면 다시 고르게).
 */
/** health — 지금 건강 동의가 있나(코치 카드 길이 넘긴다). 없으면 오늘을 몸 상태로 다시 짜야 하는 바꾸기는 몸 상태를 읽기 전에 막는다(R2 C12) */
export async function prepareCoachAdjust(user: TodayPlanUser, raw: unknown, token: unknown, locale: CoachLocale, health = true): Promise<TxOp<Result> | { error: string; code?: 'consent' }> {
  if (!(await coachPaid(user))) return { error: copyOf('coachUnavailable', locale) };
  const adj = readAdjust(raw);
  if (!adj) return { error: copyOf('chooseAgain', locale) };
  const { today, weekStart, slots, locked } = await coachWeekBase(user.id);
  if (!slots) return { error: copyOf('noWeek', locale) };
  if (token !== slotsKey(slots)) return { error: copyOf('weekChanged', locale) };
  const r = applyAdjust(slots, adj, locked, locale);
  if ('error' in r) return { error: r.error };
  const week = JSON.stringify(r.week);
  if (!health && (await remakesToday(user.id, r.week, today, r.changed))) return { error: copyOf('healthConsentNeeded', locale), code: 'consent' };
  const sync = await prepareSyncToday(user, r.week, today, r.changed);
  return {
    write: async (tx) => {
      const now = await coachWeekBase(user.id, tx);
      if (!now.slots) return { error: copyOf('noWeek', locale) };
      if (now.today !== today || slotsKey(now.slots) !== token) return { error: copyOf('weekChanged', locale) };
      const again = applyAdjust(now.slots, adj, now.locked, locale);
      if ('error' in again) return { error: again.error };
      if (JSON.stringify(again.week) !== week) return { error: copyOf('weekChanged', locale) };
      await tx.coachWeek.update({ where: { userId_weekStart: { userId: user.id, weekStart } }, data: { slots: r.week as unknown as object, generatedAt: new Date() } });
      return sync.write(tx);
    },
    after: async () => {
      await sync.after();
      revalidatePath('/coach');
    },
  };
}
