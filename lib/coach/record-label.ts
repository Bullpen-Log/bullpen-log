/**
 * 기록 입구로 코치를 열 때 보이는 기록 이름표(2026-12-07 대화 여러 개, 설계 5-4) — 앱이 보낸 글이 아니라 DB 값으로 만든다.
 * 리포트가 지금 보이는 분석인지는 저장소를 봐야 해서 lib/coach/selected-record.ts 가 확인하고, 여기서는 글만 만든다.
 */
import type { Db } from '@/lib/coach/threads';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 'YYYY-MM-DD' → 'M월 D일' */
const monthDay = (key: string) => `${Number(key.slice(5, 7))}월 ${Number(key.slice(8, 10))}일`;

/** 구속 측정 — 'M월 D일 구속 측정 · N구'. 없거나 남의 기록이면 null */
export async function velocityRecordLabel(db: Db, userId: string, id: string): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const s = await db.velocitySession.findFirst({
    where: { id, userId, mode: 'pitch' },
    select: { date: true, _count: { select: { pitches: { where: { userId } } } } },
  });
  if (!s) return null;
  return `${monthDay(s.date.toISOString().slice(0, 10))} 구속 측정 · ${s._count.pitches}구`;
}

/** 이번 주 계획 — 이번 주 첫날이 맞을 때만 */
export function weekRecordLabel(id: string, week: ReadonlyArray<{ date: string }>): string | null {
  return week.length > 0 && id === week[0].date ? '이번 주 계획' : null;
}

/** 3D 리포트 — 찍은 날(한국 날짜). 날짜를 모르면 날짜 없이 */
export function reportRecordLabel(createdAt: string): string {
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return '3D 리포트';
  return `${monthDay(new Date(t + 9 * 3_600_000).toISOString().slice(0, 10))} 3D 리포트`;
}
