import { coachName } from '@/lib/coach/names';
import type { CoachLocale } from '@/lib/coach/locale';
import { COACH_IDS, type CoachId } from '@/lib/coach/style';

/**
 * 코치 대화의 DM 가장자리(COACH-DM-1212) — 화면 코드에서 뗀 순수 계산. 시험: scripts/native-coach-dm-selftest.mts
 *
 * 층: 대화 목록 한 장이 창 맨 위부터 입력 알약의 다 덮인 줄(T + r)까지 이어지고, 머리는 그 위에 떠 있다(밑으로 흐려지며 녹아든다).
 * 입력 알약은 대화보다 앞에 있고, 알약의 둥근 윗변 자체가 대화를 가린다 — 목록의 직선 끝은 알약의 다 덮인 줄에 숨는다.
 * 대화 잉크(말풍선 · 얼굴 · 카드 · 날짜 줄)는 알약과 같은 읽기 열(시트 안 4pt) 안에만 그린다.
 */
export const DM = {
  /** 읽기 열의 바깥 여백 — 알약 양 끝 · 가장 넓은 말풍선의 바깥 끝이 같은 X */
  gutter: 4,
  headerGutter: 8,
  /** 한 줄 입력 알약 높이(기본 글씨) — 예전 52pt */
  pillMin: 44,
  /** 알약 끝 반지름 — 여러 줄이어도 22 를 넘지 않는다 */
  pillRadiusMax: 22,
  /** 끝까지 내렸을 때 마지막 마디와 맨 위 조작 사이 */
  restGap: 10,
  /** 덧붙임(알림 · 붙인 자료 · 한도)과 알약 사이 */
  stackGap: 6,
  /** 머리 밑 흐림이 사라지는 띠 */
  feather: 28,
  headerAvatar: 32,
  inlineAvatar: 28,
  avatarInset: 4,
  avatarGap: 12,
  body: 16,
  line: 23,
  /** 문단 사이 */
  paraGap: 8,
  padX: 13,
  padY: 9,
  readMax: 660,
  /** 묶음 안 · 묶음 사이 */
  innerGap: 4,
  groupGap: 12,
  /** 말풍선 바깥 모서리 · 이어진 안쪽 모서리 */
  outerRadius: 20,
  innerRadius: 4,
} as const;

/** 긴 분석 답 — 좁은 말풍선에 길게 늘어지지 않게 조금 더 넓게 쓴다 */
export const longReply = (text: string): boolean => text.length > 180 || text.split(/\n\s*\n/).filter((p) => p.trim()).length >= 3;
/** 얼굴 자리를 빼기 전의 같은 열을 기준으로 양쪽 말풍선의 폭을 제한한다 — 보통 80%, 긴 답 90%. */
export function dmBubbleWidth(sheet: number, long = false) {
  if (sheet <= 0) return undefined;
  const column = Math.min(DM.readMax, sheet - DM.gutter * 2);
  return Math.max(0, Math.min(Math.round(column * (long ? 0.9 : 0.8)), column - DM.avatarInset - DM.inlineAvatar - DM.avatarGap));
}

export const pillRadius = (h: number): number => Math.min(DM.pillRadiusMax, h / 2);

/**
 * 알약이 가리는 윗경계 — 위 T, 반지름 r, 열 끝에서 안쪽으로 d. 끝(d = 0)은 알약 가운데 T + r, 반지름 안쪽(d ≥ r)은 T.
 * 열 밖(d < 0)은 덮지 않는다(Infinity)
 */
export function pillTopAt(top: number, r: number, d: number): number {
  if (d < 0) return Infinity;
  if (d >= r) return top;
  return top + r - Math.sqrt(r * r - (r - d) * (r - d));
}

/** 그 점이 알약(둥근 사각형) 안인가 — 시험 · 측정용 */
export function pillCovers(x: number, y: number, p: { left: number; right: number; top: number; height: number }): boolean {
  if (x < p.left || x > p.right || y < p.top || y > p.top + p.height) return false;
  const r = pillRadius(p.height);
  const d = Math.min(x - p.left, p.right - x);
  if (d >= r) return true;
  const cy = y < p.top + r ? p.top + r : y > p.top + p.height - r ? p.top + p.height - r : y;
  const cx = p.left + r <= x && x <= p.right - r ? x : x < p.left + r ? p.left + r : p.right - r;
  return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r + 1e-9;
}

export type EdgeInput = {
  /** 대화 칸(머리 · 목록 · 입력을 모두 담은 칸)의 높이 */
  areaH: number;
  /** 떠 있는 머리(조작 · 기록 띠)의 잰 높이 */
  headerH: number;
  /** 잰 알약 높이 */
  pillH: number;
  /** 알약 밑 여백(홈 막대 자리 한 번만) */
  bottomPad: number;
  /** 알약 위에 쌓인 덧붙임의 잰 높이(없으면 0) */
  accessoriesH: number;
  /** 머리 밑 흐림 띠 · 끝 여백 · 지금 글씨의 한 줄 — 낮은 창이면 좁혀진 값(chatChrome) */
  feather?: number;
  restGap?: number;
  line?: number;
};
/**
 * 낮은 창의 틀(COACH-V2-5000-R2) — 가로로 들고 자판을 올리면 대화 칸이 150pt 남짓이라, 머리 · 흐림 띠 · 입력이 앞 답을 다 덮었다(검수 852×393 캡처).
 * 이때는 머리를 한 줄로, 손잡이 자리 · 흐림 띠 · 바닥 여백을 얇게 한다. 누르는 자리 44 는 그대로. 잰 머리 높이를 보지 않아 다시 재기가 되풀이되지 않는다
 */
export function chatChrome(i: { areaH: number; fontScale: number; /** 자판이 없을 때 홈 막대 자리 */ homePad: number }) {
  const fs = Math.max(1, i.fontScale);
  const line = DM.line * fs;
  const tight = i.areaH > 0 && i.areaH < 200 + 60 * fs;
  return tight
    ? { tight, line, headerTop: 4, feather: 8, bottomPad: 4, restGap: 4 }
    : { tight, line, headerTop: 23, feather: DM.feather as number, bottomPad: Math.max(12, i.homePad), restGap: DM.restGap as number };
}
/**
 * 입력과 안내를 제외하고 답변 두 줄 정도는 남긴다. 안내는 잘리기 전의 자연 높이로 판단한다. fallback — 그래도 두 줄이 안 남는 창(작은 폰의 가로 자판 ·
 * 큰 글씨 · 붙인 자료): 머리에 '자판 접고 답변 보기'를 둔다
 */
/** 입력칸 글 한 줄의 높이(16pt 글자)와 위아래 여백 — chat-composer 의 input 과 같은 값 */
const INPUT = { line: 19.1, pad: 11, padMin: 2 };
export function composerFit(i: EdgeInput, expanded: boolean) {
  const feather = i.feather ?? DM.feather;
  const line = i.line ?? DM.line;
  const thin = feather < DM.feather;
  const two = Math.ceil(line * 2);
  const reserve = thin ? two : 80;
  const gap = i.accessoriesH > 0 ? DM.stackGap : 0;
  const room = i.areaH - i.headerH - feather - i.bottomPad - gap;
  const expand = !expanded && i.areaH > 0 && room - i.pillH - i.accessoriesH < reserve;
  // 입력 높이의 상한은 실제 입력 높이와 독립적으로 계산해 재측정이 반복되지 않게 한다. 테두리는 최대 2pt.
  // 큰 글씨에서도 쓰는 글 한 줄은 통째로 보인다 — 모자라면 위아래 여백부터 줄이고(inputPad), 그래도 모자라면 칸을 늘린다.
  const typed = Math.ceil((INPUT.line * line) / DM.line);
  const least = thin ? Math.max(DM.pillMin, typed + 2 * INPUT.padMin) : 64;
  const inputMaxH = expanded ? Math.min(Math.max(116, least), Math.max(least, room - reserve - i.accessoriesH - 2)) : 116;
  const inputPad = Math.max(INPUT.padMin, Math.min(INPUT.pad, Math.floor((inputMaxH - typed) / 2)));
  const notesMaxH = Math.max(44, room - reserve - i.pillH);
  const left = room - i.pillH - Math.min(i.accessoriesH, notesMaxH);
  return { expand, inputMaxH, inputPad, notesMaxH, fallback: expanded && i.areaH > 0 && left < two };
}

export type EdgeLayout = {
  /** 칸 바닥에서 목록 끝까지 — 목록은 알약의 다 덮인 줄(T + r)에서 끝난다 */
  scrollBottom: number;
  /** 칸 기준 알약 위 */
  pillTop: number;
  /** 목록 위에서 가려진 몫(머리 + 흐림 띠) — 여기는 읽을 수 없다 */
  occTop: number;
  /** 목록 바닥에서 가려진 몫(알약 위 절반 + 덧붙임) */
  occBottom: number;
  /** 내용 위 · 아래 여백 — 첫 마디는 머리 밑, 끝까지 내리면 마지막 마디가 맨 위 조작보다 restGap 위 */
  padTop: number;
  padBottom: number;
  /** '최신 답변' 단추의 목록 바닥에서의 자리 */
  latestBottom: number;
};

export function chatEdges(i: EdgeInput): EdgeLayout {
  const r = pillRadius(i.pillH);
  const pillTop = i.areaH - i.bottomPad - i.pillH;
  const scrollBottom = i.bottomPad + i.pillH - r;
  const occTop = i.headerH + (i.feather ?? DM.feather);
  const occBottom = r + (i.accessoriesH > 0 ? i.accessoriesH + DM.stackGap : 0);
  return {
    scrollBottom,
    pillTop,
    occTop,
    occBottom,
    padTop: occTop,
    padBottom: occBottom + (i.restGap ?? DM.restGap),
    latestBottom: occBottom + 6,
  };
}

/** 한 '보이는 구역'(목록 내용 좌표) — 읽음 · 찾기 · 최신 · 끝 따라가기가 같이 쓴다 */
export const readableBand = (m: { y: number; viewport: number }, e: Pick<EdgeLayout, 'occTop' | 'occBottom'>) => ({
  top: m.y + e.occTop,
  bottom: m.y + m.viewport - e.occBottom,
});
/** 읽었다고 볼 만큼 — 글 한 줄(그보다 낮은 마디는 전부) */
const READ_MIN = 20;
/** 보이는 구역에 글 한 줄은 들어온 마디만 — 가장자리에 1pt 걸친 마디 · 가려진 마디는 읽음이 되지 않는다(COACH-V2-5000-R1 10번) */
export const boxReadable = (box: { y: number; height: number }, band: { top: number; bottom: number }): boolean =>
  box.height > 0 && Math.min(band.bottom, box.y + box.height) - Math.max(band.top, box.y) >= Math.min(READ_MIN, box.height);
/** 그 마디로 갈 때의 굴림 자리 — 머리에 가려지지 않게 그 밑 12pt */
export const anchorOffset = (boxY: number, occTop: number, pad = 12): number => Math.max(0, boxY - occTop - pad);

/** 머리 바로 밑에서 읽던 자리 — 마디와 그 안의 몫(0 맨 위 ~ 1 맨 아래). 폰을 돌려 줄이 다시 나뉘어도 같은 글이 그 자리에 있게(COACH-V2-5000-R2) */
export type ReadAnchor = { id: string; part: number };
type Boxes = ReadonlyMap<string, { y: number; height: number }>;
export function anchorOf(boxes: Boxes, y: number, occTop: number): ReadAnchor | null {
  const top = y + occTop;
  let best: { id: string; y: number; height: number } | null = null;
  for (const [id, b] of boxes) if (b.height > 0 && b.y + b.height > top && (!best || b.y < best.y)) best = { id, ...b };
  return best ? { id: best.id, part: Math.max(0, Math.min(1, (top - best.y) / best.height)) } : null;
}
export function scrollForAnchor(boxes: Boxes, a: ReadAnchor, occTop: number): number | null {
  const b = boxes.get(a.id);
  return b ? Math.max(0, b.y + b.height * a.part - occTop) : null;
}

/**
 * 낮은 창에서 자판이 올라왔을 때의 굴림 자리 — 마지막 답이 보이는 칸보다 길면(글 밑에 링크 · 카드가 붙은 답) 끝이 아니라 글의 처음을 머리 바로 밑에 둔다.
 * 끝에 맞추면 링크만 보이고 답은 머리 뒤에 숨었다. 다 보이는 답이면 null(끝 그대로)
 */
export const lastAnswerOffset = (box: { y: number; height: number }, v: { top: number; height: number; occTop: number }): number | null =>
  box.height > v.height ? anchorOffset(v.top + box.y, v.occTop, 2) : null;

/**
 * 보이는 높이가 줄었을 때(자판 · 여러 줄 알약 · 낮은 창) 끝을 읽던 사람을 끝에 두나 — 지난 답을 읽던 사람은 위 자리 그대로(아무것도 안 한다).
 * 대화를 다시 읽어 처음 자리 표시가 풀린 뒤에도(내용이 같으면 다시 서지 않는다) 끝을 따라가던 사람은 끝에 남는다
 */
export const keepsEnd = (a: { before: number; now: number; following: boolean; content: number }): boolean =>
  a.before > 0 && a.now < a.before && a.following && a.content > 0;

/**
 * 자판을 접을 때(답변 보기) 지킬 자리 — 끝을 따라가던 사람은 끝, 지난 답을 읽던 사람은 읽던 마디. 아직 자리를 모르면 아무것도 하지 않는다.
 * 창 높이로 짐작하지 않는다: 닫히는 동안 높이가 350 → 139 → 342 → 323 처럼 오간다(시뮬레이터 852×393)
 */
export const placeToKeep = (following: boolean, at: ReadAnchor | null): 'end' | ReadAnchor | null => (following ? 'end' : at);
/** 마지막 높이 바뀜 뒤 이만큼 더 기다렸다가 한 번 더 맞추고 손을 뗀다 */
export const PLACE_SETTLE_MS = 160;

/* ───────── 날짜 바뀜 ───────── */

const pad2 = (n: number) => String(n).padStart(2, '0');
const validDate = (at: string | null | undefined): Date | null => {
  if (typeof at !== 'string' || !at) return null;
  const t = Date.parse(at);
  return Number.isFinite(t) ? new Date(t) : null;
};
/** 기기 시간대의 달력 날짜(YYYY-MM-DD) — 앱 언어와 상관없다. 시각이 없거나 이상하면 null(근거 없는 날짜를 만들지 않는다) */
export function localDayKey(at: string | null | undefined): string | null {
  const d = validDate(at);
  return d ? `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` : null;
}

export type TimelineItem = {
  id: string;
  role: 'user' | 'coach';
  /** 이 답을 쓴 코치(모르면 null) — 내 말은 무시 */
  author?: string | null;
  /** 저장된 만든 때(ISO) 또는 보내는 중 줄의 처음 시각 */
  at?: string | null;
  /** 카드 · 바꿀 거리 · 목표 등 — 이 마디 뒤에서 묶음을 끊는다 */
  breakAfter?: boolean;
  /** 못 보낸 줄 — 혼자 선다 */
  failed?: boolean;
};
export type TimelineRow = {
  id: string;
  /** 이 마디 위에 날짜 줄을 둘 때 그 날(YYYY-MM-DD) */
  divider: string | null;
  first: boolean;
  last: boolean;
  /** 묶음 마지막 코치 말 — 작은 얼굴 */
  avatar: boolean;
};

const who = (m: TimelineItem) => (m.role === 'user' ? 'me' : `coach:${m.author ?? '?'}`);

/**
 * 날짜 줄과 묶음 — 이웃한 두 마디가 모두 시각이 있고 기기 시간대 달력 날짜가 다를 때만 날짜 줄(처음 마디 · 시각 없는 이웃에는 두지 않는다).
 * 묶음은 같은 쪽 · 같은 작성자(모르는 작성자는 아는 코치와 묶지 않는다) · 같은 날(둘 다 아는 날)이고, 앞 마디에 카드가 없고 실패가 아닐 때만
 */
export function timeline(items: readonly TimelineItem[]): TimelineRow[] {
  const days = items.map((m) => localDayKey(m.at));
  const joined = items.map((m, i) => {
    if (i === 0) return false;
    const p = items[i - 1];
    return !!days[i] && days[i] === days[i - 1] && who(p) === who(m) && !p.breakAfter && !p.failed && !m.failed;
  });
  return items.map((m, i) => {
    const d = days[i];
    const prev = i > 0 ? days[i - 1] : null;
    const first = !joined[i];
    const last = i === items.length - 1 || !joined[i + 1];
    return { id: m.id, divider: i > 0 && d && prev && d !== prev ? d : null, first, last, avatar: m.role === 'coach' && last };
  });
}

const WEEK: Record<CoachLocale, { long: readonly string[]; short: readonly string[] }> = {
  ko: { long: ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'], short: ['일', '월', '화', '수', '목', '금', '토'] },
  en: { long: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], short: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  ja: { long: ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'], short: ['日', '月', '火', '水', '木', '金', '土'] },
};
const EN_MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 날짜 줄 글 — 기기 시간대 달력 날짜. 다른 해면 해도 */
export function dayLabel(d: Date, locale: CoachLocale, now: Date): string {
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const wd = d.getDay();
  const year = y !== now.getFullYear();
  if (locale === 'en') return `${WEEK.en.short[wd]}, ${EN_MONTH[m - 1]} ${day}${year ? `, ${y}` : ''}`;
  if (locale === 'ja') return `${year ? `${y}年` : ''}${m}月${day}日(${WEEK.ja.short[wd]})`;
  return `${year ? `${y}년 ` : ''}${m}월 ${day}일 ${WEEK.ko.long[wd]}`;
}
/** 날짜 줄 키(YYYY-MM-DD)로 그날 정오(기기 시간대) — 글을 그릴 때 */
export const dayOfKey = (key: string): Date => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)), 12);

/* ───────── 얼굴 · 머리 글 ───────── */

export type CoachPortrait = `${CoachLocale}-${CoachId | 'kang-strong'}`;
export type CoachAvatar = { kind: 'photo'; portrait: CoachPortrait; strong: boolean } | { kind: 'neutral' };

/** Match the chosen coach and app language. Older replies without an author use a neutral avatar. */
export function coachAvatar(id: CoachId | null, locale: CoachLocale, kangStrong = false): CoachAvatar {
  if (!id || !COACH_IDS.includes(id)) return { kind: 'neutral' };
  const strong = id === 'kang' && kangStrong;
  return { kind: 'photo', portrait: `${locale}-${strong ? 'kang-strong' : id}`, strong };
}

/**
 * 머리 두 줄 — 지금 코치 이름이 먼저(얼굴과 함께), 대화 제목(메인 · 주제)은 밑에. 초안의 제목이 곧 코치 이름이면 다시 쓰지 않는다.
 * 코치를 모르면 중립 얼굴에 대화 제목만
 */
export function headerLines(a: { coach: CoachId | null; title: string; isDraft: boolean; main: boolean; locale: CoachLocale; kangStrong?: boolean }): {
  primary: string;
  secondary: string | null;
  avatar: CoachAvatar;
} {
  if (!a.coach) return { primary: a.title, secondary: null, avatar: { kind: 'neutral' } };
  const name = coachName(a.coach, a.locale).full;
  const secondary = a.title.trim() && a.title !== name ? a.title : null;
  return { primary: name, secondary, avatar: coachAvatar(a.coach, a.locale, a.kangStrong) };
}
