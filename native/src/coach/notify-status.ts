import type { CoachLocale } from '@/lib/coach/locale';
import type { CoachNotifyView } from '@/lib/coach/notify-view';
import type { NudgeKind } from '@/lib/coach/proactive-copy';
import { KANG_AFTER_START, localDayEnd } from '@/lib/coach/proactive';
import { inQuietHours, localPartsOf, zonedToUtc } from '@/lib/coach/proactive-time';
import { shiftDateKey } from '@/lib/pitch-stats';
import { isTimeZone } from '@/lib/time-zone';

/**
 * 알림 설정 맨 위 '지금 상태' 한 줄(COACH-UX-135 7) — 순수 파일(시험: scripts/native-coach-ux135-selftest.mts 7a).
 * 정해진 시각 알림(주간 리뷰 · 김강단 시작 · 최분석 저녁)과 기록에 반응하는 알림(박응원)을 가르고, 다음 후보 시각을 '계정 시간대'로 셈한다.
 * 후보는 보낸다는 약속이 아니다 — 그때의 조건(아직 시작 안 함 · 같은 단위 기록 있음 등)을 서버가 다시 보고 맞을 때만 보낸다.
 * 조용한 시간 안의 후보는 보내지 않으니 건너뛴다(서버도 quiet 로 막는다). 오늘 '이미 했음' · '건너뛰기'면 오늘 김강단 알림은 없다.
 */
type V = Pick<CoachNotifyView, 'nudges' | 'on' | 'tz' | 'hasPush' | 'pausedUntil' | 'today' | 'quiet' | 'weekly' | 'evening' | 'start' | 'kinds' | 'todayReply' | 'rules' | 'items'>;
export type NotifyStatus =
  | { kind: 'off' | 'recordsOnly' | 'noTz' | 'noPush' | 'none' }
  | { kind: 'paused'; until: string }
  | { kind: 'next'; nudge: NudgeKind; weekday: number; minute: number; today: boolean };

/** 김강단 알림은 정한 시작 시각 + 20분(실제 시간)에 간다 — 서버 값 그대로(lib/coach/proactive.ts KANG_AFTER_START) */
export const KANG_AFTER_START_MIN = KANG_AFTER_START / 60_000;

/** 시각 알림 종류(박응원 둘은 기록에 반응) */
const TIMED: ReadonlySet<NudgeKind> = new Set<NudgeKind>(['weekly', 'kang-start', 'choi-evening']);

/**
 * 그 현지 날짜의 그 종류 알림이 실제로 나갈 때 — 서버 결정(lib/coach/proactive.ts weeklyDecision · kangStartDecision · choiEveningDecision)과 같은
 * 시간 함수(zonedToUtc · localDayEnd · inQuietHours)로: 그 현지 시각이 없거나(봄 빈 시각) 두 번 있으면(가을 겹침) 그날은 없음,
 * 김강단은 시작 + 20분이 같은 현지 날짜 안일 때만, 나갈 때의 현지 시각이 조용한 시간이면 없음. 보낼 규칙은 바꾸지 않고 보여 주기만 맞춘다
 */
function dueOf(v: V, nudge: NudgeKind, date: string, weekday: number, tz: string): Date | null {
  const minute = nudge === 'weekly' ? (v.weekly.day === weekday ? v.weekly.minute : null) : nudge === 'kang-start' ? (v.start[weekday] ?? null) : nudge === 'choi-evening' ? v.evening : null;
  if (minute == null) return null;
  const z = zonedToUtc(date, minute, tz);
  if (!z.ok) return null;
  let due = z.at;
  if (nudge === 'kang-start') {
    due = new Date(z.at.getTime() + KANG_AFTER_START);
    if (due.getTime() >= localDayEnd(date, tz).getTime()) return null;
  }
  return inQuietHours(localPartsOf(due, tz).minutes, v.quiet) ? null : due;
}

export function notifyStatusOf(v: V, now: Date): NotifyStatus {
  if (!v.nudges) return { kind: 'off' };
  if (!v.on) return { kind: 'recordsOnly' };
  if (v.pausedUntil && v.today && v.today <= v.pausedUntil) return { kind: 'paused', until: v.pausedUntil };
  if (!v.tz || !isTimeZone(v.tz)) return { kind: 'noTz' };
  if (!v.hasPush) return { kind: 'noPush' };
  const tz = v.tz;
  const today = localPartsOf(now, tz).date;
  /* 앞으로 8일 안 후보 가운데 가장 이른 것 — 같은 때면 앞 차례(주간 리뷰가 먼저) */
  let best: { nudge: NudgeKind; due: Date } | null = null;
  for (let d = 0; d < 8; d++) {
    const date = shiftDateKey(today, d);
    if (v.pausedUntil && date <= v.pausedUntil) continue;
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    for (const nudge of v.kinds) {
      if (!TIMED.has(nudge)) continue;
      if (nudge === 'weekly' && v.rules?.some(x => x.id === 'weekly' && !x.on)) continue;
      const resume = v.items?.find(x => x.kind === nudge)?.resumeOn;
      if (resume && date < resume) continue;
      if (d === 0 && nudge === 'kang-start' && v.todayReply) continue;
      const due = dueOf(v, nudge, date, weekday, tz);
      if (!due || due.getTime() <= now.getTime()) continue;
      if (!best || due.getTime() < best.due.getTime()) best = { nudge, due };
    }
  }
  if (!best) return { kind: 'none' };
  const at = localPartsOf(best.due, tz);
  return { kind: 'next', nudge: best.nudge, weekday: at.weekday, minute: at.minutes, today: at.date === today };
}

const DAYS: Record<CoachLocale, readonly string[]> = {
  ko: ['일', '월', '화', '수', '목', '금', '토'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  ja: ['日', '月', '火', '水', '木', '金', '土'],
};
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const TEXT: Record<CoachLocale, {
  off: string; recordsOnly: string; noTz: string; noPush: string; none: string; paused: (d: string) => string;
  next: (when: string) => string; today: string; cond: Record<'weekly' | 'kang-start' | 'choi-evening', string>;
}> = {
  ko: {
    off: '코치 알림 꺼짐.',
    recordsOnly: '정해진 시각 알림 없음. 코치는 기록을 남겼을 때만 그에 맞춰 알립니다.',
    noTz: '시간대를 확인하면 정해진 시각 알림이 시작됩니다.',
    noPush: '이 기기에서 알림을 받을 수 없습니다. 설정에서 알림을 허용하십시오.',
    none: '예정된 알림 없음.',
    paused: (d) => `${d.slice(5)}까지 알림 쉬는 중.`,
    next: (when) => `다음 알림 후보: ${when}`,
    today: '오늘',
    cond: {
      weekly: '주간 리뷰가 준비됐을 때만 보냅니다.',
      'kang-start': '그날 계획한 운동을 아직 시작하지 않았을 때만 보냅니다. 이미 했거나 쉬는 날이면 보내지 않습니다.',
      'choi-evening': '같은 단위로 견줄 기록이 있을 때만 보냅니다.',
    },
  },
  en: {
    off: 'Coach notifications are off.',
    recordsOnly: 'No scheduled notices. Coach only reaches out in response to records you log.',
    noTz: 'Confirm your time zone to start scheduled notices.',
    noPush: 'This device can’t receive notifications. Allow them in Settings.',
    none: 'No scheduled notice.',
    paused: (d) => `Notifications paused until ${d.slice(5)}.`,
    next: (when) => `Next possible notice: ${when}`,
    today: 'today',
    cond: {
      weekly: 'Sent only when the weekly review is ready.',
      'kang-start': 'Sent only if you haven’t started that day’s planned workout. Not sent if it’s done or a rest day.',
      'choi-evening': 'Sent only when there are records to compare in the same unit.',
    },
  },
  ja: {
    off: 'コーチの通知はオフです。',
    recordsOnly: '時刻の決まった通知はありません。コーチは記録を残したときだけ、それに合わせて話しかけます。',
    noTz: 'タイムゾーンを確認すると、時刻の決まった通知が始まります。',
    noPush: 'この端末では通知を受け取れません。設定で通知を許可してください。',
    none: '予定されている通知はありません。',
    paused: (d) => `${d.slice(5)}まで通知を休止中です。`,
    next: (when) => `次の通知候補：${when}`,
    today: '今日',
    cond: {
      weekly: '週間レビューの準備ができたときだけ送ります。',
      'kang-start': 'その日に予定したトレーニングをまだ始めていないときだけ送ります。終わった日や休みの日は送りません。',
      'choi-evening': '同じ単位で比べられる記録があるときだけ送ります。',
    },
  },
};

/** 상태 한 줄(+ 다음 후보면 그 조건) */
export function notifyStatusText(locale: CoachLocale, s: NotifyStatus): string {
  const t = TEXT[locale];
  switch (s.kind) {
    case 'off':
    case 'recordsOnly':
    case 'noTz':
    case 'noPush':
    case 'none':
      return t[s.kind];
    case 'paused':
      return t.paused(s.until);
    case 'next': {
      const when = `${s.today ? t.today : DAYS[locale][s.weekday]} ${hm(s.minute)}`;
      return `${t.next(when)}. ${t.cond[s.nudge as 'weekly' | 'kang-start' | 'choi-evening']}`;
    }
  }
}
