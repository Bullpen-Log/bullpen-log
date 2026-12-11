/**
 * 기록 입구로 코치를 열 때 보이는 기록 이름표(2026-12-07 대화 여러 개, 설계 5-4) — 앱이 보낸 글이 아니라 DB 값으로 만든다.
 * 리포트가 지금 보이는 분석인지는 저장소를 봐야 해서 lib/coach/selected-record.ts 가 확인하고, 여기서는 글만 만든다.
 */
import type { Db } from '@/lib/coach/threads';
import { DEFAULT_COACH_LOCALE, isCoachLocale, type CoachLocale } from '@/lib/coach/locale';

/* 2026-12-11: 이름표는 앱 문구라 요청 언어로(저장하지 않는다 — 열 때마다 만든다). 언어를 안 주면 한국어 */
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const locOf = (l: unknown): CoachLocale => (isCoachLocale(l) ? l : DEFAULT_COACH_LOCALE);
const LABEL: Record<CoachLocale, { day: (m: number, d: number) => string; velocity: (day: string, n: number) => string; week: string; report: (day: string | null) => string }> = {
  ko: { day: (m, d) => `${m}월 ${d}일`, velocity: (day, n) => `${day} 구속 측정 · ${n}구`, week: '이번 주 계획', report: (day) => (day ? `${day} 3D 리포트` : '3D 리포트') },
  en: { day: (m, d) => `${MONTH_EN[m - 1]} ${d}`, velocity: (day, n) => `${day} velocity · ${n} ${n === 1 ? 'pitch' : 'pitches'}`, week: 'This week’s plan', report: (day) => (day ? `${day} 3D report` : '3D report') },
  ja: { day: (m, d) => `${m}月${d}日`, velocity: (day, n) => `${day}の球速測定・${n}球`, week: '今週の予定', report: (day) => (day ? `${day}の3Dレポート` : '3Dレポート') },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 'YYYY-MM-DD' → 'M월 D일'(언어대로) */
const monthDay = (key: string, l: CoachLocale) => LABEL[l].day(Number(key.slice(5, 7)), Number(key.slice(8, 10)));

/** 구속 측정 — 'M월 D일 구속 측정 · N구'. 없거나 남의 기록이면 null */
export async function velocityRecordLabel(db: Db, userId: string, id: string, locale: unknown = DEFAULT_COACH_LOCALE): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const s = await db.velocitySession.findFirst({
    where: { id, userId, mode: 'pitch' },
    select: { date: true, _count: { select: { pitches: { where: { userId } } } } },
  });
  if (!s) return null;
  const l = locOf(locale);
  return LABEL[l].velocity(monthDay(s.date.toISOString().slice(0, 10), l), s._count.pitches);
}

/** 이번 주 계획 — 이번 주 첫날이 맞을 때만 */
export function weekRecordLabel(id: string, week: ReadonlyArray<{ date: string }>, locale: unknown = DEFAULT_COACH_LOCALE): string | null {
  return week.length > 0 && id === week[0].date ? LABEL[locOf(locale)].week : null;
}

/** 3D 리포트 — 찍은 날(한국 날짜). 날짜를 모르면 날짜 없이 */
export function reportRecordLabel(createdAt: string, locale: unknown = DEFAULT_COACH_LOCALE): string {
  const l = locOf(locale);
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return LABEL[l].report(null);
  return LABEL[l].report(monthDay(new Date(t + 9 * 3_600_000).toISOString().slice(0, 10), l));
}
