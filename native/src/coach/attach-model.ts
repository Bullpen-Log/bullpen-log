import { ARMCARE_ATTACH_TITLES, type Attach } from '@/lib/coach/attach';
import type { CoachLocale } from '@/lib/coach/locale';
import { uxCopy } from '~/coach/i18n-ux';

/**
 * 지금 화면 자료 칩(COACH-UX-135 4) — 화면 상태 → 붙일 자료(식별 칸만), 칩 글. 순수 파일(시험: scripts/native-coach-ux135-selftest.mts).
 * 원본 영상 · 사진 주소 · 장면 · 서명 주소 · 파생 수치는 만들지 않는다 — 서버(lib/coach/attach.ts readAttach)가 같은 규칙으로 다시 본다.
 */

/** 기록 탭 통계의 고른 값(records/pitcher-stats.ts StatsChoice 중 필요한 칸) → 통계 자료 */
export type StatsPick = {
  metric: 'volume' | 'speed' | 'effort' | 'frequency' | 'workload' | 'exercise' | 'bodyParts' | 'recovery';
  scope: 'all' | 'game' | 'bullpen' | 'other';
  band: string;
  frequency: 'sessions' | 'days';
  workload: 'days' | 'minutes' | 'sets';
  recovery: 'armcare' | 'drill';
};
export function statsAttachOf(p: StatsPick, range: { from: string; to: string }): Attach {
  const pitchFilter = [p.scope !== 'all' ? p.scope : null, p.band !== 'all' ? p.band : null].filter(Boolean).join(' · ') || null;
  const base = { kind: 'stats' as const, from: range.from, to: range.to };
  switch (p.metric) {
    case 'speed':
      return { ...base, measure: 'velocity', filter: pitchFilter, unit: 'session' };
    case 'frequency':
      return { ...base, measure: 'pitch', filter: pitchFilter, unit: p.frequency === 'days' ? 'day' : 'session' };
    case 'volume':
    case 'effort':
      return { ...base, measure: 'pitch', filter: pitchFilter, unit: 'session' };
    case 'workload':
      return { ...base, measure: 'workout', filter: p.workload === 'days' ? null : p.workload, unit: p.workload === 'days' ? 'day' : 'session' };
    case 'exercise':
      return { ...base, measure: 'workout', filter: 'exercise', unit: 'session' };
    case 'bodyParts':
      return { ...base, measure: 'workout', filter: 'sets', unit: 'session' };
    case 'recovery':
      return p.recovery === 'armcare' ? { ...base, measure: 'armcare', filter: null, unit: 'day' } : { ...base, measure: 'workout', filter: 'drill', unit: 'day' };
  }
}

const MEASURE: Record<CoachLocale, Record<string, string>> = {
  ko: { pitch: '투구', workout: '운동', armcare: '암케어', velocity: '구속' },
  en: { pitch: 'Pitching', workout: 'Workout', armcare: 'Arm care', velocity: 'Velocity' },
  ja: { pitch: '投球', workout: 'トレーニング', armcare: 'アームケア', velocity: '球速' },
};
const UNIT: Record<CoachLocale, { day: string; session: string }> = {
  ko: { day: '날 수 기준', session: '세션 기준' },
  en: { day: 'by days', session: 'by sessions' },
  ja: { day: '日数で', session: 'セッション数で' },
};
const KIND: Record<CoachLocale, Record<Attach['kind'], string>> = {
  ko: { stats: '통계', compare: '영상 비교', calendar: '달력', home: '홈', workout: '운동', armcare: '암케어', throw: '투구 기록', report: '3D 리포트', compareNote: '영상 비교 메모' },
  en: { stats: 'Stats', compare: 'Video compare', calendar: 'Calendar', home: 'Home', workout: 'Workout', armcare: 'Arm care', throw: 'Throw log', report: '3D report', compareNote: 'Video compare note' },
  ja: { stats: '統計', compare: '動画比較', calendar: 'カレンダー', home: 'ホーム', workout: 'トレーニング', armcare: 'アームケア', throw: '投球記録', report: '3Dレポート', compareNote: '動画比較のメモ' },
};
const SHOWN: Record<CoachLocale, string> = { ko: '지금 보는 리포트', en: 'the report on screen', ja: '表示中のレポート' };
const MINE: Record<CoachLocale, (n: string) => string> = { ko: (n) => `내가 쓴 메모: "${n}"`, en: (n) => `My note: "${n}"`, ja: (n) => `自分のメモ:「${n}」` };
const DRAFT: Record<CoachLocale, string> = { ko: '저장 전', en: 'not saved', ja: '未保存' };
const FLAG: Record<CoachLocale, { moved: string; flipped: string; zoom: (z: number) => string }> = {
  ko: { moved: '옮김', flipped: '좌우 반전', zoom: (z) => `${z}배 확대` },
  en: { moved: 'moved', flipped: 'mirrored', zoom: (z) => `${z}× zoom` },
  ja: { moved: '移動', flipped: '左右反転', zoom: (z) => `${z}倍拡大` },
};

/** 칩에는 '12-01' 꼴로 짧게(서버에는 해까지 간다) */
const md = (d: string) => d.slice(5);

/** 칩 한 줄 — 무엇이 붙는지 사용자가 읽고 고른다(그대로 보낼지 · 걷을지) */
export function attachLabel(locale: CoachLocale, a: Attach): string {
  const k = KIND[locale][a.kind];
  switch (a.kind) {
    case 'stats':
      return `${k} · ${MEASURE[locale][a.measure]} · ${md(a.from)}–${md(a.to)} · ${UNIT[locale][a.unit]}`;
    case 'compare': {
      const side = (s: typeof a.a) => {
        const flags = [s.moved ? FLAG[locale].moved : null, s.flipped ? FLAG[locale].flipped : null, s.zoom !== 1 ? FLAG[locale].zoom(s.zoom) : null].filter(Boolean);
        return `${s.label} ${s.atSec}s${flags.length ? ` (${flags.join(' · ')})` : ''}`;
      };
      return `${k} · ${side(a.a)} / ${side(a.b)}`;
    }
    case 'calendar':
      return `${k} · ${md(a.date)}`;
    case 'home':
      return `${k} · ${md(a.date)}`;
    case 'workout':
    case 'armcare':
      return `${k} · ${a.title}`;
    case 'throw':
      return `${k} · ${md(a.date)}${a.type ? ` · ${a.type}` : ''}${a.draft ? ` · ${DRAFT[locale]}` : ''}`;
    case 'report':
      return `${k} · ${SHOWN[locale]}`;
    case 'compareNote':
      return `${k} · ${MINE[locale](a.note)}`;
  }
}

/**
 * 칩 상태(수용 기준 CONTEXT-ACCEPTANCE) — 처음엔 미리보기만(off). '붙이기'를 눌러야 on, '빼기'는 다시 off, ✕ 는 미리보기째 걷음.
 * '붙이기'는 그때 열린 대화(thread)에만 묶인다(R2) — 다른 대화를 열면 미리보기로 돌아가고, 돌아와도 다시 켜지지 않는다.
 * 보낼 때 그 글과 함께 칩을 쓴다(그 보내기 줄에 자료를 얼린다 — coach/thread-store.ts). 보내는 중 · 다시 보내기는 그 얼린 자료만 싣는다.
 * 더 많이 보이게 바뀌면(메모만 → 시점까지, 메모만인데 메모를 비움) 다시 '붙이기'를 눌러야 한다
 */
export type ChipState = { a: Attach; on: boolean; note?: string; noteOnly?: boolean; thread?: string | null } | null;
export type ChipEvent = 'include' | 'exclude' | 'dismiss' | 'sent' | 'gone' | { note: string } | 'noteOnly' | { thread: string | null };
/** 영상 비교 칩에만 쓰는 '직접 쓴 메모'(빈 칸에서 시작 — 기록 메모를 읽어 채우지 않는다). 300자까지 */
export const NOTE_MAX = 300;
const off = (s: NonNullable<ChipState>): NonNullable<ChipState> => ({ ...s, on: false, thread: null });
/** include 의 thread — 그때 열린 대화. 없으면 어느 대화에도 묶이지 않아 보내지 않는다 */
export function chipAfter(s: ChipState, e: ChipEvent, thread: string | null = null): ChipState {
  if (!s) return null;
  if (typeof e === 'object') {
    /* 열린 대화가 바뀌었다 — 켜져 있던 칩은 미리보기로(돌아와도 다시 켜지지 않는다) */
    if ('thread' in e) return s.on && s.thread !== e.thread ? off(s) : s;
    if (s.a.kind !== 'compare') return s;
    const note = e.note.slice(0, NOTE_MAX);
    /* 메모만인데 메모를 비웠다 — 시점까지 보이게 넓히지 않고 꺼 둔다(다시 '붙이기') */
    if (s.noteOnly && !note.trim()) return off({ ...s, note, noteOnly: false });
    return { ...s, note, noteOnly: note.trim() ? s.noteOnly : false };
  }
  switch (e) {
    case 'noteOnly':
      if (s.a.kind !== 'compare' || !s.note?.trim()) return s;
      /* 메모만으로 좁히기는 그대로, 시점까지 넓히기는 꺼 둔다 */
      return s.noteOnly ? off({ ...s, noteOnly: false }) : { ...s, noteOnly: true };
    case 'include':
      return s.on && s.thread === thread ? s : { ...s, on: !!thread, thread };
    case 'exclude':
      return s.on ? off(s) : s;
    case 'dismiss':
    case 'gone':
      return null;
    case 'sent':
      return s.on ? null : s;
  }
}
/** 보낼 자료 모양(켜짐 · 대화와 상관없이) — 영상 비교는 직접 쓴 메모를 더하거나, '메모만'이면 메모 글만 */
function payloadOf(s: NonNullable<ChipState>): Attach {
  if (s.a.kind !== 'compare') return s.a;
  const note = s.note?.trim() ?? '';
  if (s.noteOnly && note) return { kind: 'compareNote', note };
  return { ...s.a, note: note || null };
}
/**
 * 칩의 모양 — 낮은 창(가로 자판 · 큰 글씨)에서는 글 · 빼기 · 닫기를 한 줄에 담는다(COACH-V2-5000-R2: 852×393 에서 첨부 글과 '빼기'가 잘렸다).
 * 그 칩의 메모를 쓰는 중이면 메모 칸만 남긴다 — 쓰던 칸을 걷으면 자판이 내려가고 창이 다시 커졌다 작아졌다를 되풀이한다
 */
export type ChipShape = 'full' | 'line' | 'note';
export const chipShape = (tight: boolean, noteFocused: boolean): ChipShape => (!tight ? 'full' : noteFocused ? 'note' : 'line');
/** 한 줄 모양의 높이 — 누르는 자리 44, 낮은 창이 덧붙임에 늘 남기는 높이(chat-edges composerFit 의 notesMaxH 최소)와 같다 */
export const CHIP_LINE_H = 44;
/** 보낼 때 붙일 것 — 이 대화에서 '붙이기'를 누른 것만 */
export function attachToSend(s: ChipState, thread: string | null): Attach | null {
  if (!s?.on || !s.thread || s.thread !== thread) return null;
  return payloadOf(s);
}
/** 보내기 줄에 얼리는 것 — 보낸 자료와, 막혀 글이 되돌아올 때 미리보기로 돌려줄 칩(켜지지 않은 채) */
export type SentAttach = { a: Attach; chip: NonNullable<ChipState> };
export function sentAttachOf(s: ChipState, thread: string | null): SentAttach | null {
  const a = attachToSend(s, thread);
  return a && s ? { a, chip: off(s) } : null;
}

/** 칩에 보일 글 묶음 — 화면은 이 칸만 읽는다(문구 함수를 화면 안에서 부르지 않게). 보낼 칸을 그대로 읽어 준다 */
export function attachChipView(locale: CoachLocale, s: NonNullable<ChipState>): {
  label: string; a11y: string; state: string; toggle: string; toggleA11y: string; dismiss: string; videoNote: string | null;
} {
  const u = uxCopy(locale);
  /* 미리보기는 실제로 보낼 칸 그대로 — 메모만이면 메모만, 메모를 더하면 '내가 쓴 메모'로 밝힌다 */
  const sent = payloadOf(s);
  const label = sent.kind === 'compare' && sent.note ? `${attachLabel(locale, sent)} · ${MINE[locale](sent.note)}` : attachLabel(locale, sent);
  const state = s.on ? u.attachIncluded : u.attachPreview;
  return {
    label,
    a11y: `${state}: ${label}`,
    state,
    toggle: s.on ? u.attachExclude : u.attachInclude,
    toggleA11y: s.on ? u.attachExcludeA11y : u.attachIncludeA11y,
    dismiss: u.attachRemove,
    videoNote: s.a.kind === 'compare' ? (sent.kind === 'compareNote' ? u.attachNoteOnly : u.attachNoVideo) : null,
  };
}

/** 홈 — 오늘 날짜 · 체크인 여부 · 일정 종류만(서버가 다시 센다) */
export function homeAttachOf(date: string, checkinDone: boolean | null): Attach {
  return { kind: 'home', date, checkin: checkinDone == null ? 'unknown' : checkinDone ? 'done' : 'none', schedule: null };
}
/** 3D 리포트 — 지금 보이는 리포트 번호 · 분석 번호만(서버가 그 사람 것인지 · 지금 분석인지 확인) */
export function reportAttachOf(id: string | null, jobId: string | null): Attach | null {
  return id && jobId ? { kind: 'report', id, jobId } : null;
}

/**
 * 영상 비교 한 칸 — 촬영 날짜(없으면 A · B) · 지금 시점 · 화면 변환(옮김 · 반전 · 확대)만. 칸 이름은 쓰지 않는다(사진 앱 파일 이름일 수 있다),
 * 영상 · 장면 · 파일 경로 · 각도 값 · 메모도 없다
 */
export type CompareSidePick = { date: string | null; t: number; view: { zoom: number; panX: number; panY: number; mirror: boolean } };
export function compareAttachOf(a: CompareSidePick | null, b: CompareSidePick | null): Attach | null {
  if (!a || !b) return null;
  const side = (s: CompareSidePick, fallback: string) => ({
    label: s.date && /^\d{4}-\d{2}-\d{2}/.test(s.date) ? `${fallback} ${s.date.slice(0, 10)}` : fallback,
    atSec: Math.max(0, Math.round(s.t * 10) / 10),
    moved: s.view.panX !== 0 || s.view.panY !== 0,
    flipped: s.view.mirror,
    zoom: Math.round(s.view.zoom * 100) / 100,
  });
  /* 메모는 사용자가 직접 쓴 것만 붙일 수 있다 — 지금은 쓰는 곳이 없어 붙이지 않는다(기록 메모를 미리 채우지 않는다) */
  return { kind: 'compare', a: side(a, 'A'), b: side(b, 'B'), note: null };
}

/** 달력 — 고른 날짜 · 이 기기의 시간대(일정은 고른 것만) */
export function calendarAttachOf(date: string, timeZone: string | undefined, eventId: string | null = null): Attach | null {
  return timeZone ? { kind: 'calendar', date, timeZone, eventId } : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 투구 기록 — 저장된 기록이면 번호(서버가 날짜 · 종류를 다시 읽는다), 아니면 저장 전 초안이라고 분명히 */
export function throwAttachOf(p: { id?: string | null; date: string; type?: string | null }): Attach {
  const logId = p.id && UUID.test(p.id) ? p.id : null;
  return { kind: 'throw', logId, date: p.date, type: p.type?.trim() || null, draft: !logId };
}

/** 운동 · 암케어 — 지금 운동(루틴) 이름 · 상태 · 쓸 수 있는 장비 이름만(장비 10개까지) */
export function workAttachOf(kind: 'workout' | 'armcare', title: string, status: 'planned' | 'in_progress' | 'done', equipment: readonly string[]): Attach | null {
  const t = title.trim().slice(0, 60);
  if (!t) return null;
  /* 암케어는 안전한 루틴 이름만 — 통증 · 재활 루틴은 붙이지 않는다(서버도 같은 목록으로 다시 막는다) */
  if (kind === 'armcare' && !ARMCARE_ATTACH_TITLES.includes(t)) return null;
  return { kind, title: t, status, equipment: equipment.map((e) => e.trim().slice(0, 30)).filter(Boolean).slice(0, 10) };
}
