import type { CoachLocale } from '@/lib/coach/locale';
import type { InboxItem } from '@/lib/notification-inbox';
import { KIND_LABEL, type NotifyKind } from '@/lib/notify-rules';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
const ICONS = {
  chat: 'chat',
  listing: 'market',
  booking: 'lesson',
  venue: 'venue',
  community: 'chat',
  lesson: 'clipboard-list',
  team: 'people',
  record: 'log',
  coach: 'clipboard-list',
  care: 'heart-pulse',
  training: 'dumbbell',
  service: 'life-buoy',
  mechanics: 'video',
} as const;
const labels = {
  chat: ['Chat', 'チャット'],
  listing: ['Marketplace', 'マーケット'],
  booking: ['Lesson booking', 'レッスン予約'],
  venue: ['Facility booking', '施設予約'],
  community: ['Community', 'コミュニティ'],
  lesson: ['Lesson', 'レッスン'],
  team: ['Team', 'チーム'],
  record: ['Records', '記録'],
  coach: ['Coach', 'コーチ'],
  care: ['Check-in & arm care', 'チェックイン・アームケア'],
  training: ['Training', 'トレーニング'],
  service: ['Support', 'サポート'],
  mechanics: ['Mechanics & 3D', 'メカニクス・3D'],
};
export const inboxKind = (kind: string, lang: CoachLocale = 'ko') => {
  if (lang === 'ko')
    return Object.hasOwn(KIND_LABEL, kind) ? KIND_LABEL[kind as NotifyKind] : '알림';
  return Object.hasOwn(labels, kind)
    ? labels[kind as keyof typeof labels][lang === 'en' ? 0 : 1]
    : lang === 'en'
      ? 'Notification'
      : '通知';
};
export const inboxIcon = (kind: string) =>
  Object.hasOwn(ICONS, kind) ? ICONS[kind as keyof typeof ICONS] : 'bell';
export function inboxDay(at: string, now: number, lang: CoachLocale = 'ko') {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime()))
    return lang === 'ko'
      ? '날짜 확인 필요'
      : lang === 'en'
        ? 'Unknown date'
        : '日付不明';
  const key = toDateKey(d),
    today = toDateKey(new Date(now));
  if (lang !== 'ko') {
    if (key === today) return lang === 'en' ? 'Today' : '今日';
    if (key === shiftDateKey(today, -1)) return lang === 'en' ? 'Yesterday' : '昨日';
    return d.toLocaleDateString(lang, {
      month: 'short',
      day: 'numeric',
      year: d.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric',
    });
  }
  return key === today
    ? '오늘'
    : key === shiftDateKey(today, -1)
      ? '어제'
      : `${key.slice(0, 4) !== today.slice(0, 4) ? `${d.getFullYear()}년 ` : ''}${d.getMonth() + 1}월 ${d.getDate()}일`;
}
export function inboxTime(at: string, now: number, lang: CoachLocale = 'ko') {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return '';
  const seconds = Math.max(0, (now - d.getTime()) / 1000);
  if (lang !== 'ko') {
    if (seconds < 60) return lang === 'en' ? 'Just now' : 'たった今';
    if (seconds < 3600)
      return Math.floor(seconds / 60) + (lang === 'en' ? 'm ago' : '分前');
    if (seconds < 86400 && toDateKey(d) === toDateKey(new Date(now)))
      return Math.floor(seconds / 3600) + (lang === 'en' ? 'h ago' : '時間前');
    return d.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit' });
  }
  if (seconds < 60) return '방금';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}분 전`;
  if (seconds < 86400 && toDateKey(d) === toDateKey(new Date(now)))
    return `${Math.floor(seconds / 3600)}시간 전`;
  return `${d.getHours() < 12 ? '오전' : '오후'} ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
}
export function inboxSections<T extends InboxItem>(
  items: T[],
  now: number,
  lang: CoachLocale = 'ko'
) {
  const sections: { title: string; data: T[] }[] = [];
  for (const n of items) {
    const title = inboxDay(n.at, now, lang),
      last = sections.at(-1);
    if (last?.title === title) last.data.push(n);
    else sections.push({ title, data: [n] });
  }
  return sections;
}
export function safeInboxPath(link: string, origin: string): string | null {
  if (!link || /[\\\u0000-\u0020\u007f]/.test(link) || link.startsWith('//'))
    return null;
  try {
    const base = new URL(origin),
      url = new URL(link, base);
    return url.origin === base.origin &&
      !url.pathname.startsWith('//') &&
      ['http:', 'https:'].includes(url.protocol) &&
      (link.startsWith('/') || /^https?:\/\//.test(link))
      ? url.pathname + url.search + url.hash
      : null;
  } catch {
    return null;
  }
}
