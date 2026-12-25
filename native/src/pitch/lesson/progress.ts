import { COURSE, courseMedia, lectureLabel, recommendedNext, type CourseMedia, type Lecture, type LectureKey } from '~/pitch/lesson/course';
import { WATCH, mergeSpans, watchShare, type Span, type WatchSaved } from '~/pitch/lesson/watch';

/**
 * 강의 진도 — 이 폰에만, 확인된 계정마다 · 강의 키마다 · 영상 이름(demo · media)과 판마다(PITCH-LESSON-01 R1). 서버 · DB 에 보내지 않는다.
 * 순수 공장 — 계정 확인 · 세대 · 폰 저장소는 밖에서 준다(course-store.ts, 시험 scripts/native-pitch-course-selftest.mts).
 *
 * - 남기는 것: 본 구간 · 끝에 닿았나 · 마쳤나 · 이어 볼 자리 · 길이 · 고친 때. 질문 글 · 몸 상태 · 프롬프트는 남기지 않는다.
 * - 계정을 확인하기 전 · 못 한 때는 읽지도 쓰지도 않고 열지도 않는다(done 은 false). 세대(로그인)가 바뀌면 앞사람 진도로 열지 않는다.
 * - 읽는 중에 비우거나 계정이 바뀌면 늦게 온 값을 버린다. 비운 뒤에 끝난 기록은 쓰지 않는다. 마친 것은 거두지 않는다(합칠 때 OR).
 * - 재생 하나의 저장(writer)은 그 재생이 시작된 계정(서버가 확인한 번호)에만 쓴다 — 로그아웃 · 계정이 바뀐 뒤에 늦게 끝난 저장이 다음 사람의 진도를 열지 않는다.
 * - 나눠 본 구간을 합쳐 마침 조건(자연스러운 끝 + 90%)이 되면 마친 것이다 — 진도를 읽기 전에 연 재생의 몫도 합친 뒤에 다시 본다.
 * - 다른 이름 · 판의 기록은 그대로 둔다(정식 영상 진도와 시험 영상 진도가 서로를 지우지 않는다).
 */
export const COURSE_STORE_PREFIX = 'pitch-lesson-course:v1:';
export type LectureProgress = WatchSaved & { updated: number };
export type CourseView = {
  status: 'idle' | 'loading' | 'ready' | 'failed';
  owner: string | null;
  /** 지금 이름 · 판의 것만 */
  items: Partial<Record<LectureKey, LectureProgress>>;
  /** 본 기록을 이 폰에 못 썼다(마지막 쓰기가 실패) — 앱을 끄면 사라진다 */
  unwritten: boolean;
};
export type CourseEnv = {
  /** 서버가 확인한 계정 번호 — 모르면 null */
  me: () => Promise<string | null>;
  /** 로그인 세대 — 바뀌면 앞사람의 값 */
  epoch: () => string;
  load: (key: string) => Promise<unknown>;
  save: (key: string, value: unknown) => Promise<void>;
  now: () => number;
  /** 강의의 영상 이름 · 판(기본 course.ts courseMedia) */
  media?: (key: LectureKey) => CourseMedia;
};

type Entry = LectureProgress & { rev: string };
/** 폰에 둔 모양 — 이름(demo · media) → 강의 키 → 기록 */
type Stored = Record<string, Record<string, Entry>>;
const EMPTY_VIEW: CourseView = { status: 'idle', owner: null, items: {}, unwritten: false };
const KEYS = new Set<string>(COURSE.map((l) => l.key));
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function readEntry(raw: unknown): Entry | null {
  if (!isRecord(raw) || typeof raw.rev !== 'string' || !raw.rev) return null;
  const duration = typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0 ? raw.duration : null;
  const spans = (Array.isArray(raw.spans) ? raw.spans : []).flatMap((s: unknown): Span[] =>
    Array.isArray(s) && s.length === 2 && typeof s[0] === 'number' && typeof s[1] === 'number' && s[0] < s[1] ? [[s[0], s[1]]] : []
  );
  const complete = raw.complete === true;
  return {
    rev: raw.rev,
    spans: mergeSpans(spans, duration),
    ended: raw.ended === true,
    complete,
    position: Math.max(0, Math.min(duration ?? Infinity, num(raw.position, 0))),
    duration,
    updated: num(raw.updated, 0),
  };
}
/** 깨진 값은 버리고 아는 강의 키 · 모양만 읽는다 */
function readStored(raw: unknown): Stored {
  const items: Record<string, unknown> = isRecord(raw) && raw.v === 1 && isRecord(raw.items) ? raw.items : {};
  const out: Stored = {};
  for (const [ns, list] of Object.entries(items)) {
    if (!isRecord(list)) continue;
    for (const [key, value] of Object.entries(list)) {
      if (!KEYS.has(key)) continue;
      const e = readEntry(value);
      if (e) (out[ns] ??= {})[key] = e;
    }
  }
  return out;
}
const merged = (a: Entry | undefined, b: WatchSaved, rev: string, now: number): Entry => {
  const same = a && a.rev === rev ? a : undefined;
  const duration = b.duration ?? same?.duration ?? null;
  const spans = mergeSpans([...(same?.spans ?? []), ...b.spans], duration);
  const ended = (same?.ended ?? false) || b.ended;
  /* 마침은 재생이 정한다(watch.ts). 다만 두 재생의 몫을 합쳐야 조건이 되는 때가 있다 — 진도를 읽기 전에 연 재생은 앞서 본 구간을 모른다 */
  const whole = ended && duration !== null && watchShare({ spans, duration }) >= WATCH.need;
  return {
    rev,
    spans,
    ended,
    complete: (same?.complete ?? false) || b.complete || whole,
    position: Math.max(0, Math.min(duration ?? Infinity, b.position)),
    duration,
    updated: now,
  };
};

export function createCourseStore(env: CourseEnv) {
  const media = env.media ?? courseMedia;
  let view: CourseView = EMPTY_VIEW;
  let stored: Stored = {};
  /** 이 값을 읽은 세대 — 다르면 앞사람의 것 */
  let at: string | null = null;
  /** 비우기 · 다시 읽기마다 올린다 — 늦게 온 읽기 · 쓰기를 버린다 */
  let gen = 0;
  let writes: Promise<unknown> = Promise.resolve();
  const subs = new Set<() => void>();
  const emit = () => subs.forEach((f) => f());

  const viewOf = (owner: string | null, status: CourseView['status']): CourseView => {
    const items: CourseView['items'] = {};
    for (const l of COURSE) {
      const m = media(l.key);
      const e = stored[m.namespace]?.[l.key];
      if (e && e.rev === m.revision) items[l.key] = { spans: e.spans, ended: e.ended, complete: e.complete, position: e.position, duration: e.duration, updated: e.updated };
    }
    return { status, owner, items, unwritten: false };
  };
  const set = (next: CourseView) => {
    view = next;
    emit();
  };
  const live = () => view.status === 'ready' && at === env.epoch();
  /** 비운 횟수(로그아웃 · 계정 바뀜) — 제 계정을 아직 모르는 저장(writer)이 비운 뒤의 계정에 쓰지 않게 한다(세대와 함께 본다) */
  let resets = 0;

  async function ensure(): Promise<void> {
    if (view.status === 'loading') return;
    if (view.status === 'ready' && at === env.epoch()) return;
    const my = ++gen;
    const epoch = env.epoch();
    stored = {};
    at = null;
    set({ ...EMPTY_VIEW, status: 'loading' });
    let owner: string | null = null;
    try {
      owner = await env.me();
    } catch {
      owner = null;
    }
    /* 그새 비웠으면 그대로 두고, 세대만 바뀌었으면 '읽기 전'으로 돌려 다시 읽게 한다(읽는 중에 멈춰 있지 않게) */
    if (my !== gen) return;
    if (epoch !== env.epoch()) return set(EMPTY_VIEW);
    if (!owner) return set({ ...EMPTY_VIEW, status: 'failed' });
    let raw: unknown = null;
    try {
      raw = await env.load(COURSE_STORE_PREFIX + owner);
    } catch {
      if (my !== gen) return;
      if (epoch !== env.epoch()) return set(EMPTY_VIEW);
      return set({ ...EMPTY_VIEW, status: 'failed' });
    }
    if (my !== gen) return;
    if (epoch !== env.epoch()) return set(EMPTY_VIEW);
    stored = readStored(raw);
    at = epoch;
    set(viewOf(owner, 'ready'));
  }

  /**
   * 지금 진도 전체를 폰에 쓴다 — 썼으면 true. 못 썼으면 화면이 그렇게 말하도록 표시해 둔다(unwritten): 이 세션에서는 본 것으로 열려 있어도 앱을 끄면
   * 사라진다. 한 번에 전부 쓰니 다음 저장(다른 강의라도)이 되면 밀린 것도 함께 남고 표시가 걷힌다.
   */
  function write(owner: string): Promise<boolean> {
    const my = gen;
    const value = { v: 1, items: stored };
    const job = writes.then(async () => {
      if (my !== gen || !live() || view.owner !== owner) return false;
      let ok = true;
      try {
        await env.save(COURSE_STORE_PREFIX + owner, value);
      } catch {
        ok = false;
      }
      if (my === gen && view.unwritten === ok) set({ ...view, unwritten: !ok });
      return ok;
    });
    writes = job.catch(() => false);
    return job.catch(() => false);
  }

  /** 폰에 못 쓴 진도를 다시 쓴다(다시 저장하기) — 밀린 것이 없으면 아무 일도 하지 않는다 */
  const rewrite = (): Promise<boolean> => (live() && view.owner && view.unwritten ? write(view.owner) : Promise.resolve(false));

  /** 본 구간을 남긴다 — 폰에 썼으면 true. 계정 · 세대가 다르거나 그새 비웠으면 쓰지 않는다 */
  function record(key: LectureKey, saved: WatchSaved): Promise<boolean> {
    if (!live() || !view.owner || !KEYS.has(key)) return Promise.resolve(false);
    const owner = view.owner;
    const m = media(key);
    const ns = (stored[m.namespace] ??= {});
    ns[key] = merged(ns[key], saved, m.revision, env.now());
    /* 새로 쓰는 동안에는 앞 쓰기의 실패를 말하지 않는다 — 결과가 다시 정한다 */
    set(viewOf(owner, 'ready'));
    return write(owner);
  }

  /**
   * 재생 하나가 쥐는 저장 — 그 재생이 시작된 계정에만 남긴다: 다시 불러오기 · 화면을 떠날 때의 저장이 늦게 끝나도 다음 사람의 진도를 열지 않는다.
   * 제 계정은 서버가 확인한 번호(owner)로 안다 — 만들 때 진도가 읽혀 있으면 그 계정, 아니면 처음 읽힌 계정. 다른 계정이 읽혀 있으면 쓰지 않고,
   * 같은 계정이 다시 읽히면(다시 불러오기 · 세대가 바뀜 · 같은 계정으로 다시 로그인) 이어 남긴다. 제 계정을 아직 모르는데 그새 비웠거나
   * (로그아웃 · 계정 바뀜) 로그인 세대가 바뀌었으면 누구 것인지 알 수 없으니 그 뒤로는 쓰지 않는다.
   */
  function writer(key: LectureKey): (saved: WatchSaved) => Promise<boolean> {
    const born = resets;
    const epoch = env.epoch();
    let owner = live() ? view.owner : null;
    return (saved) => {
      if (!live()) return Promise.resolve(false);
      if (owner === null) {
        if (born !== resets || epoch !== env.epoch()) return Promise.resolve(false);
        owner = view.owner;
      }
      return owner === view.owner ? record(key, saved) : Promise.resolve(false);
    };
  }

  /* 세대가 바뀐 뒤의 값 — 같은 세대 · 같은 값이면 같은 물건(useSyncExternalStore 가 되풀이 그리지 않게) */
  let stale: { base: CourseView; epoch: string; view: CourseView } | null = null;
  /** 화면이 읽는 값 — 세대가 바뀌었으면 아직 안 읽은 것(idle)으로 보인다(앞사람 진도를 그리지 않고, 화면이 다시 읽게) */
  const snapshot = (): CourseView => {
    if (view.status !== 'ready' || at === env.epoch()) return view;
    const epoch = env.epoch();
    if (stale?.base !== view || stale.epoch !== epoch) stale = { base: view, epoch, view: EMPTY_VIEW };
    return stale.view;
  };

  return {
    now: () => view,
    snapshot,
    subscribe: (f: () => void) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    ensure,
    record,
    rewrite,
    writer,
    /** 지금 계정이 이 강의를 마쳤나 — 읽기 전 · 실패 · 세대가 바뀌었으면 false */
    done: (key: LectureKey) => live() && view.items[key]?.complete === true,
    ready: live,
    /** 로그아웃 · 계정 바뀜 — 메모리를 비우고 늦게 온 읽기 · 쓰기를 버린다(폰의 값은 그 사람 열쇠에 그대로) */
    reset: () => {
      gen += 1;
      resets += 1;
      stored = {};
      at = null;
      set(EMPTY_VIEW);
    },
  };
}
export type CourseStore = ReturnType<typeof createCourseStore>;

/** 저장할 만큼 바뀌었나 — 같은 값을 거듭 쓰지 않는다 */
const signOf = (s: WatchSaved) => `${s.spans.map(([a, b]) => `${a.toFixed(1)}-${b.toFixed(1)}`).join(',')}|${s.ended}|${s.complete}|${Math.round(s.position)}`;
/**
 * 재생 하나의 저장(R2) — 같은 값은 거듭 쓰지 않되, 남지 않은 값(진도를 읽기 전 · 못 읽음 · 세대가 바뀜 · 폰에 못 씀 · 다른 계정 — save 가 false)은 다음
 * 저장 때 다시 쓴다.
 * first 는 재생을 시작할 때 이미 남아 있던 값. 쓰는 동안 같은 값이 또 와도 한 번만 쓴다.
 */
export function createSaver(save: (s: WatchSaved) => Promise<boolean>, first: WatchSaved): (s: WatchSaved) => void {
  let sign: string | null = signOf(first);
  return (s) => {
    const next = signOf(s);
    if (next === sign) return;
    sign = next;
    void save(s).then(
      (ok) => {
        if (!ok && sign === next) sign = null;
      },
      () => {
        if (sign === next) sign = null;
      }
    );
  };
}

/* ----------------------------- 화면이 읽는 한 줄 ----------------------------- */

/** 강의 하나의 상태 — 처음 · 보는 중(본 비율) · 마침. 강의 시청일 뿐 운동 기록이 아니다 */
export type LectureStatus = { kind: 'new' | 'started' | 'done'; share: number; position: number };
export function lectureStatus(p: LectureProgress | undefined): LectureStatus {
  if (!p) return { kind: 'new', share: 0, position: 0 };
  if (p.complete) return { kind: 'done', share: 1, position: p.position };
  const share = watchShare(p);
  return share > 0 || p.position > 0 ? { kind: 'started', share, position: p.position } : { kind: 'new', share: 0, position: 0 };
}
/**
 * 강의 목록 한 줄의 상태 글(R2) — 안 본 강의에는 아무 글도 두지 않는다(21줄에 '처음'을 되풀이하지 않는다). 다음 추천은 한 줄에만 붙는다.
 * next: 지금 권하는 강의(보던 강의가 있으면 그 강의)
 */
export function lectureStateText(st: LectureStatus, next: boolean): string | null {
  if (st.kind === 'done') return '봤어요';
  if (st.kind === 'started') return `${Math.round(st.share * 100)}% 봤어요${next ? ' · 이어서 보기' : ''}`;
  return next ? '다음 추천' : null;
}
/** 레슨 칸의 짧은 강의 줄 — 마친 수 · 이어 볼 강의(가장 최근에 보던 것, 없으면 추천 차례의 다음) */
export function courseLine(items: CourseView['items']): { done: number; total: number; lecture: Lecture | null; resume: boolean } {
  const done = COURSE.filter((l) => items[l.key]?.complete).length;
  const started = COURSE.filter((l) => lectureStatus(items[l.key]).kind === 'started').sort((a, b) => (items[b.key]?.updated ?? 0) - (items[a.key]?.updated ?? 0));
  const lecture = started[0] ?? recommendedNext((k) => items[k]?.complete === true);
  return { done, total: COURSE.length, lecture, resume: started[0] !== undefined };
}

/**
 * 레슨 칸에 보이는 강의 한 알약(R2) — 보이는 글은 짧게(label · count), 강의 번호 · 제목 · 진도는 화면 읽기(spoken)와 목록 안에서.
 * 보던 강의가 있어도 보이는 글에 번호를 싣지 않는다: 제목 줄 옆에 서는 알약이라, 좁은 폰(320pt) · 큰 글씨에서 제목 '레슨'을 밀어 두 줄로 꺾었다.
 * 진도를 못 읽었거나(failed) 아직 읽는 중이면(known 아님) 보던 강의도 본 수도 지어내지 않는다(0강을 봤다고도, 1강을 권한다고도 하지 않는다 —
 * count 는 빈 글). 읽은 때의 spoken 글 · 쉼표 자리는 화면 검사가 읽으니 바꾸지 않는다.
 */
export function courseEntry(items: CourseView['items'], failed: boolean, known = !failed): { label: string; count: string; spoken: string } {
  if (failed) return { label: '강의', count: '', spoken: '강의, 강의 진도를 불러오지 못했어요' };
  if (!known) return { label: '강의', count: '', spoken: '강의, 강의 진도를 확인하고 있어요' };
  const line = courseLine(items);
  const head = !line.lecture ? '모든 강의를 봤어요' : `${line.resume ? '이어서 보기' : '다음 강의'} · ${lectureLabel(line.lecture)}`;
  return {
    label: line.resume && line.lecture ? '이어서 보기' : '강의',
    count: `${line.done}/${line.total}`,
    spoken: `강의, ${head}, ${line.total}강 가운데 ${line.done}강 봤어요`,
  };
}
/**
 * 강의 목록의 장 머리 — 진도를 읽었을 때(known)만 본 수를 말한다. 읽기 전 · 못 읽었으면 강의 수만(0강을 봤다고 하지 않는다).
 * 수는 '강의 2개'로 적는다 — 'N강'은 이 화면에서 강의 번호다(2강 코일).
 */
export const seenCount = (done: number, total: number, known: boolean): { text: string; spoken: string } =>
  known ? { text: `${done}/${total}`, spoken: `${total}강 가운데 ${done}강 봤어요` } : { text: `강의 ${total}개`, spoken: `강의 ${total}개` };
