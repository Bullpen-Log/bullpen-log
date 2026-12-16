import 'server-only';
import { prisma } from '@/lib/prisma';
import { dbDate } from '@/lib/nutrition/days';
import { decideAccess } from '@/lib/release-access';
import { releaseStage } from '@/lib/release-gate';
import { loadPitchRows } from '@/lib/pitch-log-op';
import { offlineIntentOf } from '@/lib/coach/intent';
import type { CoachLocale } from '@/lib/coach/locale';
import { lookbackFloor } from '@/lib/coach/lookback';
import { comparePitch, compareSentence, describePitch, resolvePitch } from '@/lib/coach/pitch-ref';
import { viewCapability } from '@/lib/coach/views';
import type { Speech } from '@/lib/coach/style';

/**
 * AI 를 쓸 수 없을 때의 제한된 답(COACH-V2-1216 3단계) — 분명한 읽기 셋(열기 · 몇 구 · 견주기)만 앱 규칙으로. 모델 · 저장 · 쓰기 없음.
 * 뜻이 조금이라도 흐리거나 바꾸기가 섞였거나 기록이 여럿 · 없으면 null — 원래 막힘 글만 보인다. 동의 · 나이로 막힌 사람에게는 쓰지 않는다(부르는 쪽).
 */
export type LocalAnswer = { text: string; open: { date: string; id: string; label: string } | null };
export async function localAnswer(user: { id: string; role: string | null | undefined; pilot?: boolean }, said: string, today: string, locale: CoachLocale, speech: Speech): Promise<LocalAnswer | null> {
  const want = offlineIntentOf(said, today);
  if (!want || !decideAccess(user, 'records', { stage: releaseStage() }).allowed) return null;
  const rows = await loadPitchRows(prisma, user.id, { date: { gte: dbDate(lookbackFloor(today)), lte: dbDate(today) } });
  const now = resolvePitch(rows, want.pick, null);
  if (now.kind !== 'one') return null;
  const label = describePitch(now.row, locale);
  const canOpen = decideAccess(user, viewCapability('pitch'), { stage: releaseStage() }).allowed;
  const open = canOpen ? { date: now.row.date, id: now.row.id, label } : null;
  if (want.do !== 'compare') return { text: label, open };
  const prev = resolvePitch(rows, { which: 'previous' }, now.row);
  return prev.kind === 'one' ? { text: compareSentence(comparePitch(now.row, prev.row), locale, speech), open } : { text: label, open };
}
