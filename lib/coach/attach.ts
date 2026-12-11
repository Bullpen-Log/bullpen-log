/**
 * 사용자가 붙이는 지금 화면 자료(COACH-UX-135 4) — 순수 파일(시험: scripts/coach-ux135-selftest.mts).
 * 화면은 지금 보는 항목의 식별 정보만 내놓고(원본 영상 · 사진 주소 · 영상 바이트 · 장면 · 서명 주소 · 파생 수치 · 화면 통째 자료 없음), 코치를 열면 입력칸 위에
 * 지울 수 있는 칩으로 보인다. 칩을 남긴 채 보낼 때만 서버가 이 규칙으로 다시 확인하고(모양 · 범위 · 주소 금지), 기록 번호가 있으면 그 사람 것인지 본 뒤 AI 에 붙인다.
 * 늦게 바뀐 화면은 칩을 바꾸지 않는다(열 때 한 번 찍는다). 3D 리포트 · 구속 · 주간 계획은 원래의 기록 연결(thread source)을 쓴다 — 없는 리포트를 최신으로 바꾸지 않는다.
 */
export type AttachStats = { kind: 'stats'; measure: 'pitch' | 'workout' | 'armcare' | 'velocity'; filter: string | null; from: string; to: string; unit: 'day' | 'session' };
export type AttachCompare = {
  kind: 'compare';
  a: { label: string; atSec: number; moved: boolean; flipped: boolean; zoom: number };
  b: { label: string; atSec: number; moved: boolean; flipped: boolean; zoom: number };
  note: string | null;
};
export type AttachCalendar = { kind: 'calendar'; date: string; timeZone: string; eventId: string | null };
export type AttachHome = { kind: 'home'; date: string; checkin: 'done' | 'none' | 'unknown'; schedule: 'game' | 'practice' | 'lesson' | 'other' | null };
export type AttachWork = { kind: 'workout' | 'armcare'; title: string; status: 'planned' | 'in_progress' | 'done'; equipment: string[] };
export type AttachThrow = { kind: 'throw'; logId: string | null; date: string; type: string | null; draft: boolean };
/** 3D 리포트 — 지금 보는 리포트 번호 · 분석 번호만. 내용은 서버가 그 사람 · 그 분석이 맞는지 본 뒤 직접 읽는다(lib/coach/selected-record.ts, 최신으로 바꾸지 않음) */
export type AttachReport = { kind: 'report'; id: string; jobId: string; text?: string };
/** 영상 비교 화면에서 선수가 직접 쓴 메모만(검토 07 · P04-06/08) — 영상 · 시점 없이 글만. 기록에 있던 메모를 읽어 채우지 않는다 */
export type AttachCompareNote = { kind: 'compareNote'; note: string };
export type Attach = AttachStats | AttachCompare | AttachCalendar | AttachHome | AttachWork | AttachThrow | AttachReport | AttachCompareNote;

/**
 * 붙일 수 있는 암케어 루틴 이름(R2 첨부 안전) — 오늘 루틴의 안전한 종류 이름만(lib/armcare/routine.ts ARMCARE_KIND_TEXT 에서 통증 루틴을 뺀 것, 시험이 맞춘다).
 * 통증 · 재활처럼 몸 상태를 드러내는 이름은 받지 않는다(앱도 붙이지 않고, 서버도 이 목록 밖이면 버린다)
 */
export const ARMCARE_ATTACH_TITLES: readonly string[] = ['회복', '가벼운 강화', '어깨·팔 강화'];

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* 사진 · 파일 · 웹 주소는 어떤 칸에도 받지 않는다 */
const URI = /\b(?:ph|file|content|assets-library|https?|data|blob|s3):\/?\/?/i;
const DAY = 86_400_000;

const isYmd = (v: unknown): v is string => typeof v === 'string' && YMD.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return t && t.length <= max && !URI.test(t) ? t : null;
};
const num = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);

function side(raw: unknown): AttachCompare['a'] | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const label = text(r.label, 40);
  const atSec = num(r.atSec, 0, 3600);
  const zoom = num(r.zoom ?? 1, 0.25, 8);
  if (!label || atSec == null || zoom == null) return null;
  return { label, atSec: Math.round(atSec * 100) / 100, moved: r.moved === true, flipped: r.flipped === true, zoom: Math.round(zoom * 100) / 100 };
}

/** 앱이 보낸 칩 → 확인된 자료. 모양 · 범위가 틀리거나 주소가 들었으면 null(통째로 버린다 — 고쳐 쓰지 않는다) */
export function readAttach(raw: unknown): Attach | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  for (const v of Object.values(r)) if (typeof v === 'string' && URI.test(v)) return null;
  switch (r.kind) {
    case 'stats': {
      const measure = oneOf(r.measure, ['pitch', 'workout', 'armcare', 'velocity'] as const);
      const unit = oneOf(r.unit, ['day', 'session'] as const);
      if (!measure || !unit || !isYmd(r.from) || !isYmd(r.to) || r.from > r.to) return null;
      if (Date.parse(`${r.to}T00:00:00Z`) - Date.parse(`${r.from}T00:00:00Z`) > 366 * DAY) return null;
      const filter = r.filter == null ? null : text(r.filter, 30);
      if (r.filter != null && !filter) return null;
      return { kind: 'stats', measure, filter, from: r.from, to: r.to, unit };
    }
    case 'compare': {
      const a = side(r.a);
      const b = side(r.b);
      const note = r.note == null ? null : text(r.note, 300);
      if (!a || !b || (r.note != null && !note)) return null;
      return { kind: 'compare', a, b, note };
    }
    case 'calendar': {
      const tz = text(r.timeZone, 64);
      if (!isYmd(r.date) || !tz || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/.test(tz)) return null;
      const eventId = r.eventId == null ? null : typeof r.eventId === 'string' && UUID.test(r.eventId) ? r.eventId : undefined;
      if (eventId === undefined) return null;
      return { kind: 'calendar', date: r.date, timeZone: tz, eventId };
    }
    case 'home': {
      const checkin = oneOf(r.checkin, ['done', 'none', 'unknown'] as const);
      const schedule = r.schedule == null ? null : oneOf(r.schedule, ['game', 'practice', 'lesson', 'other'] as const);
      if (!isYmd(r.date) || !checkin || (r.schedule != null && !schedule)) return null;
      return { kind: 'home', date: r.date, checkin, schedule };
    }
    case 'workout':
    case 'armcare': {
      const title = text(r.title, 60);
      const status = oneOf(r.status, ['planned', 'in_progress', 'done'] as const);
      const eq = Array.isArray(r.equipment) ? r.equipment.map((e) => text(e, 30)) : [];
      if (!title || !status || eq.length > 10 || eq.some((e) => !e)) return null;
      if (r.kind === 'armcare' && !ARMCARE_ATTACH_TITLES.includes(title)) return null;
      return { kind: r.kind, title, status, equipment: eq as string[] };
    }
    case 'report': {
      /* 번호 모양만 본다 — 그 사람의 리포트인지 · 지금 보이는 분석인지는 서버(selectedRecord)가. 앱이 보낸 text 는 버린다 */
      const ok = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v);
      return ok(r.id) && ok(r.jobId) ? { kind: 'report', id: r.id as string, jobId: r.jobId as string } : null;
    }
    case 'compareNote': {
      const note = text(r.note, 300);
      return note ? { kind: 'compareNote', note } : null;
    }
    case 'throw': {
      const logId = r.logId == null ? null : typeof r.logId === 'string' && UUID.test(r.logId) ? r.logId : undefined;
      const type = r.type == null ? null : text(r.type, 20);
      if (logId === undefined || !isYmd(r.date) || (r.type != null && !type)) return null;
      /* 저장된 기록이 아니면 초안이라고 분명히 */
      return { kind: 'throw', logId, date: r.date, type, draft: logId == null || r.draft === true };
    }
    default:
      return null;
  }
}

/** 같은 길이로 바로 앞 구간(비교 구간) — 통계 칩 */
export function priorRange(from: string, to: string): { from: string; to: string } {
  const f = Date.parse(`${from}T00:00:00Z`);
  const len = Date.parse(`${to}T00:00:00Z`) - f;
  const pt = new Date(f - DAY);
  return { from: new Date(pt.getTime() - len).toISOString().slice(0, 10), to: pt.toISOString().slice(0, 10) };
}

const MEASURE_KO: Record<AttachStats['measure'], string> = { pitch: '투구', workout: '운동', armcare: '암케어', velocity: '구속' };
const SCHEDULE_KO: Record<NonNullable<AttachHome['schedule']>, string> = { game: '경기', practice: '훈련', lesson: '레슨', other: '기타' };
const STATUS_KO: Record<AttachWork['status'], string> = { planned: '시작 전', in_progress: '진행 중', done: '끝남' };

/**
 * AI 에 붙이는 줄(모델 지시 글 — 한국어, 사용자에게 바로 보이지 않는다). 자료의 칸과 그 자료를 읽는 규칙만 — 지어낸 값 없음.
 * 기록 번호는 넣지 않는다(이 사람의 기록은 읽기 도구 · 맥락으로 본다).
 */
export function attachLines(a: Attach): string[] {
  const head = '사용자가 지금 화면에서 직접 붙인 자료다(앱이 확인한 칸만 — 원본 영상 · 사진 · 화면 전체는 없다).';
  switch (a.kind) {
    case 'stats': {
      const prior = priorRange(a.from, a.to);
      return [
        head,
        `- 통계: ${MEASURE_KO[a.measure]}${a.filter ? ` · 걸러 본 것 ${a.filter}` : ''} · 기간 ${a.from} ~ ${a.to} · 단위 ${a.unit === 'day' ? '한 날 수(하루에 두 번 해도 하루)' : '세션 수(하루 두 번이면 둘)'}`,
        `- 같은 길이로 견줄 구간은 ${prior.from} ~ ${prior.to} 다. 다른 길이 · 다른 단위와 섞지 않는다. 날 수와 세션 수를 함께 말할 때는 둘을 따로 적는다.`,
        '- 기록이 없는 날을 쉰 날로 보지 않는다(기록이 없을 뿐이다). 견줄 구간 값이 0 이면 몇 % 늘었는지 말하지 않는다. 숫자는 read_* 도구로 읽은 값만 쓰고, 상관을 원인으로 말하지 않는다.',
      ];
    }
    case 'compare':
      return [
        head,
        `- 영상 비교 화면: A ${a.a.label} ${a.a.atSec}초${a.a.moved ? ' · 위치를 옮김' : ''}${a.a.flipped ? ' · 좌우 반전' : ''}${a.a.zoom !== 1 ? ` · 확대 ${a.a.zoom}배` : ''} / B ${a.b.label} ${a.b.atSec}초${a.b.moved ? ' · 위치를 옮김' : ''}${a.b.flipped ? ' · 좌우 반전' : ''}${a.b.zoom !== 1 ? ` · 확대 ${a.b.zoom}배` : ''}.`,
        ...(a.note ? [`- 선수가 직접 쓴 메모(선수의 관찰이다 — 사실로 확인된 것이 아니다): ${a.note}`] : []),
        '- 너는 영상 자체를 보지 못한다 — 시점 · 화면 변환 · 메모만 안다. 영상을 본 것처럼 말하지 않고 그 점을 먼저 짧게 밝힌다. 화면 변환(옮김 · 반전 · 확대)을 동작 차이로 말하지 않는다. 장면 분석 · 각도를 지어내지 않는다.',
      ];
    case 'calendar':
      /* 시간대 이름(IANA — 'Pacific/Kiritimati' 같은 도시)은 위치를 드러내므로 AI 로 보내지 않는다(동의 글은 위치를 보내지 않는다고 적는다). 날짜는 사용자 기기의 날짜 그대로 */
      return [head, `- 달력: ${a.date}(사용자 기기의 현지 날짜)${a.eventId ? ' · 사용자가 고른 일정 하나' : ''}. 날짜를 '다음 주' 같은 상대 말로 바꿔 해석하지 않고 이 날짜 그대로 말한다.`];
    case 'home':
      return [head, `- 홈: 날짜 ${a.date} · 오늘 체크인 ${a.checkin === 'done' ? '함' : a.checkin === 'none' ? '안 함' : '모름'}${a.schedule ? ` · 오늘 일정 ${SCHEDULE_KO[a.schedule]}` : ''}. 이 밖의 홈 화면 내용은 모른다.`];
    case 'workout':
    case 'armcare':
      return [
        head,
        `- ${a.kind === 'workout' ? '운동' : '암케어'}: ${a.title} · ${STATUS_KO[a.status]}${a.equipment.length ? ` · 지금 쓸 수 있는 장비 ${a.equipment.join(', ')}` : ''}. 진행 중인 세션을 덮어쓰자고 하지 않는다.`,
      ];
    case 'throw':
      return [head, `- 투구 기록: ${a.date}${a.type ? ` · ${a.type}` : ''} · ${a.draft ? '아직 저장 전 초안(기록으로 말하지 않는다)' : '저장된 기록'}.`];
    case 'report':
      return [head, `- 3D 리포트(앱이 이 사람 · 지금 보이는 분석인지 확인한 그 리포트): ${a.text ?? ''}`, '- 이 리포트의 근거 안에서만 설명하고, 다른 리포트 · 최신 리포트로 바꿔 말하지 않는다.'];
    case 'compareNote':
      return [
        head,
        `- 영상 비교 화면에서 선수가 직접 쓴 메모(선수의 관찰이다 — 사실로 확인된 것이 아니다): ${a.note}`,
        '- 너는 영상 · 시점 · 화면 변환을 받지 않았다. 메모만 보고 영상을 본 것처럼 말하지 않는다.',
      ];
  }
}
