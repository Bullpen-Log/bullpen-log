/**
 * 비교 문서(순수 — R19 · R05 · R34). 한 번 연 비교의 A · B · 기준 장면 · 다듬기 · 보기 · 그림 · 장면 표시 · 메모를 한 문서로 남긴다.
 *
 * - 원본 영상은 바꾸지 않는다. 문서는 영상의 **고정 경로**(폰 영상 `{userId}/local-…` · 서버 경로)만 쥔다 — 서명 주소 · 재생기 · 열쇠는 넣지 않는다.
 * - 계정마다 따로(ownerId). 다른 계정의 문서는 열지 않는다.
 * - 다시 열면 늘 멈춘 채(재생 중으로 되살리지 않는다).
 * - 판(schemaVersion)이 이 앱보다 새로운 문서는 고치지 않고 거절한다(덮어쓰지 않게).
 */
import { normalizeAnnotation, type Annotation, type ViewKey, VIEW_LABEL } from '~/compare/annotations';
import { IDENTITY_REG, IDENTITY_VIEW, normalizeReg, normalizeView, type Calibration, type Registration, type ViewTransform } from '~/compare/geometry';
import type { DisplayMode } from '~/compare/immersive/geometry';
import { legacyOverlayOf, newPresentation, parsePresentation, type Presentation } from '~/compare/immersive/presentation';
import { normalizeMarks, normalizedAnchors, type EventMarks } from '~/compare/pitch-events';
import { DEFAULT_RATE, MIN_TRIM_SEC, buildNormalized, isCompareRate, normalizeFacts, normalizedOfA, normalizedRange, normalizedTimes, trimmedRange, validAnchor, type MediaFacts, type Range, type CompareRate } from '~/compare/timing';

export const SCHEMA_VERSION = 1;
export const MAX_SOURCES = 12;
export const MAX_NOTES = 200;
export const MAX_TITLE = 40;
export const MAX_NOTE = 500;

export type SourceOrigin = 'myVideos' | 'log' | 'photos' | 'camera';
export type Hand = 'R' | 'L';

/** 비교에 넣은 영상 하나 — 고정 경로 · 출처 · 알려진 정보(모르면 null) */
export type SourceRef = {
  id: string;
  /** 고정 경로 — 폰 영상 `{userId}/local-…` 또는 서버 경로. 서명 주소 아님 */
  path: string;
  origin: SourceOrigin;
  /** 비교를 위해 앱 안으로 가져온 복사본인가(사진 앱 · 촬영) — 비교를 지울 때 다른 곳이 안 쓰면 같이 지운다 */
  owned: boolean;
  label: string | null;
  /** 찍은 날(YYYY-MM-DD) — 모르면 null */
  date: string | null;
  facts: MediaFacts | null;
  /** 사람이 붙인(또는 기록에서 온) 조건 — 거르기 · 견주기 가늠에 쓴다. 모르면 null */
  hand: Hand | null;
  pitchType: string | null;
  view: ViewKey | null;
  sessionType: string | null;
  /** 같은 날 '잘 됨' · '아쉬움' — 사람이 고른 것만 */
  verdict: 'good' | 'work' | null;
  /** 이 영상의 장면 표시 */
  events: EventMarks;
  /** 같은 평면 길이 보정(R14) */
  calibration: Calibration | null;
  /** 한 영상 보기에서 마지막으로 본 자리(초, 원본 시각) — 다시 열면 여기서 멈춘 채. 모르면 null */
  lastTime: number | null;
  addedAt: string;
};

export type AnchorSemantic = 'footContact' | 'release' | 'manual' | 'start';
export const ANCHOR_LABEL: Record<AnchorSemantic, string> = { footContact: '앞발 착지', release: '릴리스', manual: '직접 선택', start: '시작점 기준' };

export type PairState = {
  a: string;
  b: string;
  semantic: AnchorSemantic;
  anchors: { a: number | null; b: number | null };
  /** 영상 원본 시각의 다듬기(절대 — 0 이상) */
  trims: { a: Range | null; b: Range | null };
  /** 반복 구간 — 기준 장면에서 잰 상대 시각(음수 가능: 기준 앞). 다듬기와 다른 뜻이라 따로 검사한다(F05) */
  loop: RelSpan | null;
  views: { a: ViewTransform; b: ViewTransform; linked: boolean };
  overlay: { on: boolean; opacity: number; wipe: number | null; reg: Registration; regMirror?: boolean };
  /**
   * 몰입 비교 보기(IM04 · IM09, 2026-11-03 — 선택 칸): 분할/겹침 · 채움/전체 · 위 영상 · 진하기 0~1 · 반반.
   * 없으면(예전 문서) overlay 칸에서 옮겨 읽는다(presentOf). 쓸 때는 overlay 칸도 같이 맞춰 옛 앱이 같은 보기를 연다(setPresent).
   * 예전 overlay.opacity 는 0.1~0.9 로만 읽혀서 진하기 0 · 100% 끝점은 이 칸에만 남는다.
   */
  present?: Presentation;
  mode: 'offset' | 'normalized';
  /** 마지막으로 본 상대 자리(초) — 다시 열면 여기서 멈춘 채 */
  rel: number;
};

/** 기준 장면에서 잰 상대 구간(초) — 음수 가능 */
export type RelSpan = { start: number; end: number };
/** 반복 구간이 이 짝의 공통 구간과 겹치는 만큼만(0.1초 미만이면 없음) — 기준 · 다듬기가 바뀌어 뜻이 달라진 반복은 버린다 */
export const MIN_LOOP_SEC = 0.1;
export function fitLoop(loop: RelSpan | null, range: { min: number; max: number } | null): RelSpan | null {
  if (!loop || !range) return null;
  const start = Math.max(loop.start, range.min);
  const end = Math.min(loop.end, range.max);
  return end - start >= MIN_LOOP_SEC - 1e-9 ? { start, end } : null;
}

export type NoteRef = { id: string; sourceId: string | null; t: number | null; text: string; createdAt: string };

/** 3D 분석 · 구속 · 투구 기록 잇기(R33) — 다른 화면의 결과를 가리키기만(값을 지어내거나 바꾸지 않는다) */
export type EvidenceRef = {
  id: string;
  sourceId: string;
  kind: 'pitchLog' | 'velocity' | 'lab3d';
  refId: string;
  label: string;
  /** 붙일 때 읽은 값(출처 화면의 값 그대로) — 화면은 출처 · 시각 · 판을 함께 보인다 */
  value: string | null;
  definition: string | null;
  linkedAt: string;
};

export type ReviewSet = { referenceId: string; candidateIds: string[]; index: number };

export type ComparisonDocument = {
  schemaVersion: number;
  id: string;
  ownerId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  title: string;
  sources: SourceRef[];
  /** 지금 보는 짝 — 하나면 한 영상 보기 */
  active: { a: string; b: string | null };
  pairs: PairState[];
  annotations: Annotation[];
  notes: NoteRef[];
  reviewSet: ReviewSet | null;
  /** display — 한 영상 보기(짝 없음)의 채움/전체(선택 칸 · 2026-11-03). 짝은 present.display */
  transport: { rate: CompareRate; audio: 'none' | 'a' | 'b'; layout: 'auto' | 'stack' | 'side'; display?: DisplayMode };
  evidence: EvidenceRef[];
  /** 클라우드 백업은 아직 없다(R21) — 늘 local. 서버에 맞춘 것처럼 보이지 않게 */
  sync: { state: 'local' };
};

/* ---- 만들기 ---- */

let seq = 0;
/** 겹치지 않는 번호(시험은 makeId 를 바꿔 끼운다) */
export function makeId(prefix: string, now = Date.now()): string {
  seq = (seq + 1) % 1e6;
  return `${prefix}${now.toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export type NewSource = Omit<SourceRef, 'id' | 'addedAt' | 'events' | 'calibration' | 'facts' | 'hand' | 'pitchType' | 'view' | 'sessionType' | 'verdict' | 'lastTime'> &
  Partial<Pick<SourceRef, 'facts' | 'hand' | 'pitchType' | 'view' | 'sessionType' | 'verdict'>>;

export function newSource(s: NewSource, nowIso: string, id = makeId('s')): SourceRef {
  return {
    id,
    path: s.path,
    origin: s.origin,
    owned: s.owned,
    label: s.label,
    date: s.date,
    facts: s.facts ?? null,
    hand: s.hand ?? null,
    pitchType: s.pitchType ?? null,
    view: s.view ?? null,
    sessionType: s.sessionType ?? null,
    verdict: s.verdict ?? null,
    events: {},
    calibration: null,
    lastTime: null,
    addedAt: nowIso,
  };
}

export function newPair(a: string, b: string): PairState {
  return {
    a,
    b,
    semantic: 'footContact',
    anchors: { a: null, b: null },
    trims: { a: null, b: null },
    loop: null,
    views: { a: { ...IDENTITY_VIEW }, b: { ...IDENTITY_VIEW }, linked: false },
    overlay: { on: false, opacity: 0.5, wipe: null, reg: { ...IDENTITY_REG }, regMirror: false },
    present: newPresentation(),
    mode: 'offset',
    rel: 0,
  };
}

/** 짝의 몰입 보기 — 예전 문서(칸 없음)는 저장된 겹침 켬/끔 · 진하기 · 반반을 그대로 옮겨 읽는다 */
export const presentOf = (p: PairState): Presentation => p.present ?? parsePresentation(undefined, p.overlay);

/** 지금 짝의 몰입 보기 바꾸기 — 예전 overlay 칸(켬/끔 · 진하기 · 반반)도 같이 맞춘다. 맞춤(reg)은 그대로 */
export function setPresent(d: ComparisonDocument, next: Presentation): ComparisonDocument {
  const { a, b } = d.active;
  const p = b ? pairOf(d, a, b) : null;
  if (!p) return d;
  return updatePair(d, { present: next, overlay: { ...p.overlay, ...legacyOverlayOf(next) } });
}

/** A newly selected pair opens paused at the start of both clips, with the whole frame visible. */
export function startPairAtBeginning(d: ComparisonDocument): ComparisonDocument {
  const p = activePair(d);
  if (!p) return d;
  const view = { ...presentOf(p), display: 'full' as const, autoOverlayDone: true };
  return setPresent(updatePair(d, { semantic: 'start' }), view);
}

export function defaultTitle(sources: readonly SourceRef[]): string {
  const d = sources.map((s) => s.date).filter((x): x is string => !!x);
  if (d.length >= 2) return `${shortDate(d[0])} vs ${shortDate(d[1])}`;
  if (d.length === 1) return `${shortDate(d[0])} 투구`;
  return '투구 영상 분석';
}
const shortDate = (k: string) => `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}`;

export function createDocument(ownerId: string, sources: NewSource[], nowIso: string, ids?: { doc?: string; sources?: string[] }): ComparisonDocument {
  const refs = sources.slice(0, MAX_SOURCES).map((s, i) => newSource(s, nowIso, ids?.sources?.[i]));
  const a = refs[0]?.id ?? '';
  const b = refs[1]?.id ?? null;
  return {
    schemaVersion: SCHEMA_VERSION,
    id: ids?.doc ?? makeId('c'),
    ownerId,
    revision: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
    title: defaultTitle(refs),
    sources: refs,
    active: { a, b },
    pairs: b ? [newPair(a, b)] : [],
    annotations: [],
    notes: [],
    reviewSet: null,
    transport: { rate: DEFAULT_RATE, audio: 'none', layout: 'auto' },
    evidence: [],
    sync: { state: 'local' },
  };
}

/* ---- 고치기(모두 새 객체 — 화면 상태 · 자동 저장이 바뀐 것을 안다) ---- */

export const sourceOf = (d: ComparisonDocument, id: string | null) => (id ? (d.sources.find((s) => s.id === id) ?? null) : null);
export const pairOf = (d: ComparisonDocument, a: string, b: string | null) => (b ? (d.pairs.find((p) => p.a === a && p.b === b) ?? null) : null);
export const activePair = (d: ComparisonDocument) => pairOf(d, d.active.a, d.active.b);

export function touch(d: ComparisonDocument, nowIso: string): ComparisonDocument {
  return { ...d, updatedAt: nowIso };
}

/** 영상 더하기 — 같은 경로를 다시 넣으면 새 칸(같은 영상을 두 보기로 견줄 수 있게, R05) */
export function addSource(d: ComparisonDocument, s: NewSource, nowIso: string, id?: string): { doc: ComparisonDocument; id: string } | null {
  if (d.sources.length >= MAX_SOURCES) return null;
  const ref = newSource(s, nowIso, id);
  return { doc: { ...d, sources: [...d.sources, ref] }, id: ref.id };
}

/** 지금 짝 정하기 — 짝 상태가 없으면 새로(이미 있으면 그 기준 · 그림을 그대로) */
export function setActive(d: ComparisonDocument, a: string, b: string | null): ComparisonDocument {
  if (!sourceOf(d, a) || (b && !sourceOf(d, b)) || a === b) return d;
  const pairs = b && !pairOf(d, a, b) ? [...d.pairs, newPair(a, b)] : d.pairs;
  return { ...d, active: { a, b }, pairs };
}

/** A · B 바꾸기 — 기준 · 다듬기 · 보기를 같이 뒤집어(상대 자리는 음수로) 같은 비교를 거울로 */
export function swapActive(d: ComparisonDocument): ComparisonDocument {
  const { a, b } = d.active;
  if (!b) return d;
  const p = pairOf(d, a, b);
  const existing = pairOf(d, b, a);
  const flipped: PairState | null = p
    ? {
        ...p,
        a: b,
        b: a,
        anchors: { a: p.anchors.b, b: p.anchors.a },
        trims: { a: p.trims.b, b: p.trims.a },
        views: { a: p.views.b, b: p.views.a, linked: p.views.linked },
        rel: p.rel,
      }
    : null;
  const pairs = existing || !flipped ? d.pairs : [...d.pairs, flipped];
  return { ...d, active: { a: b, b: a }, pairs };
}

export function updatePair(d: ComparisonDocument, patch: Partial<Omit<PairState, 'a' | 'b'>>): ComparisonDocument {
  const { a, b } = d.active;
  if (!b) return d;
  return { ...d, pairs: d.pairs.map((p) => (p.a === a && p.b === b ? { ...p, ...patch } : p)) };
}

/**
 * 영상별 다듬기(R09) — 원본 시각에서 이 짝이 쓸 앞 · 뒤(절대, 0 이상). 시작은 끝보다 0.1초 앞이어야 한다. 기준 장면이 다듬은 구간 밖이면
 * 받지 않는다(맞춘 장면이 사라지지 않게). 다듬으면 반복 구간은 화면이 fitLoop 로 다시 맞춘다.
 */
export function setTrim(d: ComparisonDocument, side: 'a' | 'b', edge: 'start' | 'end', t: number, duration: number | null): ComparisonDocument | null {
  const p = d.active.b ? pairOf(d, d.active.a, d.active.b) : null;
  if (!p || !Number.isFinite(t) || duration == null || !Number.isFinite(duration) || !(duration > 0)) return null;
  const cur = trimmedRange(duration, p.trims[side]) ?? { start: 0, end: duration };
  const x = Math.min(duration, Math.max(0, t));
  const next = edge === 'start' ? { start: x, end: cur.end } : { start: cur.start, end: x };
  if (next.end - next.start + 1e-9 < MIN_TRIM_SEC) return null;
  const anchor = p.anchors[side];
  if (p.semantic !== 'start' && anchor != null && (anchor < next.start || anchor > next.end)) return null;
  const full = next.start <= 0.0005 && next.end >= duration - 0.0005;
  return updatePair(d, { trims: { ...p.trims, [side]: full ? null : next } });
}
export const clearTrim = (d: ComparisonDocument, side: 'a' | 'b'): ComparisonDocument => {
  const p = d.active.b ? pairOf(d, d.active.a, d.active.b) : null;
  return p ? updatePair(d, { trims: { ...p.trims, [side]: null } }) : d;
};

/** Keep the same source frames in sync after moving either trim handle. A
 * disjoint selection starts a new comparison clock at the two retained starts. */
export function editPairTrim(
  d: ComparisonDocument, side: 'a' | 'b', edge: 'start' | 'end' | 'reset',
  time: number, durations: { a: number | null; b: number | null },
): { doc: ComparisonDocument; syncReset: boolean } | null {
  const pair = activePair(d);
  if (!pair) return null;
  const { trims } = pair;
  const sourceRange = (s: 'a' | 'b') => trimmedRange(durations[s], trims[s]) ?? trims[s] ?? { start: 0, end: Infinity };
  const original = { a: sourceRange('a'), b: sourceRange('b') };
  const duration = durations[side];
  let trim: Range | null = null;
  if (edge !== 'reset') {
    if (duration == null || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(time)) return null;
    const next = { ...original[side], [edge]: Math.max(0, Math.min(duration, time)) };
    if (next.end - next.start + 1e-9 < MIN_TRIM_SEC) return null;
    if (next.start > 0.0005 || next.end < duration - 0.0005) trim = next;
  }
  const retained = { ...original, [side]: trim ?? { start: 0, end: duration ?? Infinity } };
  const nextTrims = { ...trims, [side]: trim };
  const { a: ra, b: rb } = retained;
  if (pair.semantic === 'start') {
    const length = Math.min(ra.end - ra.start, rb.end - rb.start);
    const startChanged = original[side].start !== retained[side].start;
    return {
      doc: updatePair(d, { trims: nextTrims, anchors: { a: ra.start, b: rb.start },
        rel: startChanged ? 0 : Math.min(length, pair.rel),
        loop: startChanged ? null : fitLoop(pair.loop, { min: 0, max: length }) }),
      syncReset: false,
    };
  }
  const { a: ma, b: mb } = pair.anchors;
  if (ma == null || mb == null) {
    // A partially marked alignment has no common clock yet.
    const anchors = { a: validAnchor(ma, ra) ? ma : null, b: validAnchor(mb, rb) ? mb : null };
    return { doc: updatePair(d, { trims: nextTrims, anchors }), syncReset: false };
  }
  const a = sourceOf(d, pair.a);
  const b = sourceOf(d, pair.b);
  const events = pair.mode === 'normalized' && a && b ? normalizedAnchors(a.events, b.events) : null;
  const built = events && buildNormalized(events.a, events.b);
  const map = built?.ok ? built.map : null;
  const common = map ? normalizedRange(map, ma, ra, rb) : {
    min: Math.max(ra.start - ma, rb.start - mb), max: Math.min(ra.end - ma, rb.end - mb),
  };
  if (!common || !(common.max > common.min)) {
    const anchors = { a: ra.start, b: rb.start };
    return { doc: updatePair(d, { trims: nextTrims, semantic: 'start', anchors, mode: 'offset', rel: 0, loop: null }), syncReset: true };
  }
  const bounded = (r: number) => Math.max(common.min, Math.min(common.max, r));
  const shift = validAnchor(ma, ra) && validAnchor(mb, rb) ? 0 : bounded(0);
  const ta = Math.max(ra.start, Math.min(ra.end, ma + shift));
  const tb = map && (shift !== 0 || !validAnchor(mb, rb)) ? normalizedTimes(map, normalizedOfA(map, ta)).b : mb + shift;
  const anchors = { a: ta, b: Math.max(rb.start, Math.min(rb.end, tb)) };
  const sameOrigins = anchors.a === ma && anchors.b === mb;
  const loop = fitLoop(pair.loop, common);
  return {
    doc: updatePair(d, {
      trims: nextTrims, anchors, semantic: sameOrigins ? pair.semantic : 'manual',
      rel: bounded(pair.rel) - shift,
      loop: loop && { start: loop.start - shift, end: loop.end - shift },
    }),
    syncReset: false,
  };
}

export function updateSource(d: ComparisonDocument, id: string, patch: Partial<Omit<SourceRef, 'id' | 'path' | 'owned' | 'origin' | 'addedAt'>>): ComparisonDocument {
  return { ...d, sources: d.sources.map((s) => (s.id === id ? { ...s, ...patch } : s)) };
}

export function rename(d: ComparisonDocument, title: string): ComparisonDocument {
  const t = title.trim().slice(0, MAX_TITLE);
  return t ? { ...d, title: t } : d;
}

/** 다른 영상으로 다시 잇기(원본을 잃었을 때 — R19). 기준 · 그림은 그 칸에 그대로 */
export function relinkSource(d: ComparisonDocument, id: string, path: string, owned: boolean): ComparisonDocument {
  return { ...d, sources: d.sources.map((s) => (s.id === id ? { ...s, path, owned, facts: null } : s)) };
}

/** 영상 빼기 — 그 영상을 쓰는 짝 · 그림 · 메모 · 잇기도 같이. 지금 짝이면 남은 것으로 */
export function removeSource(d: ComparisonDocument, id: string): ComparisonDocument {
  const sources = d.sources.filter((s) => s.id !== id);
  const pairs = d.pairs.filter((p) => p.a !== id && p.b !== id);
  let active = d.active;
  if (active.a === id) active = { a: active.b ?? sources[0]?.id ?? '', b: null };
  else if (active.b === id) active = { a: active.a, b: null };
  const reviewSet = d.reviewSet
    ? d.reviewSet.referenceId === id
      ? null
      : { ...d.reviewSet, candidateIds: d.reviewSet.candidateIds.filter((c) => c !== id), index: 0 }
    : null;
  return {
    ...d,
    sources,
    pairs,
    active,
    annotations: d.annotations.filter((x) => x.sourceId !== id),
    notes: d.notes.filter((n) => n.sourceId !== id),
    evidence: d.evidence.filter((e) => e.sourceId !== id),
    reviewSet,
  };
}

export function duplicate(d: ComparisonDocument, nowIso: string, id = makeId('c')): ComparisonDocument {
  /* 복사본의 영상은 원본 문서가 가진 앱 안 복사본을 '같이 쓴다' — owned 를 꺼서 복사본을 지울 때 영상이 지워지지 않게 */
  return {
    ...structuredCloneSafe(d),
    id,
    revision: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
    title: `${d.title} 사본`.slice(0, MAX_TITLE),
    sources: d.sources.map((s) => ({ ...s, owned: false })),
  };
}
const structuredCloneSafe = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function addNote(d: ComparisonDocument, n: Omit<NoteRef, 'id' | 'createdAt'>, nowIso: string, id = makeId('n')): ComparisonDocument {
  const text = n.text.trim().slice(0, MAX_NOTE);
  if (!text || d.notes.length >= MAX_NOTES) return d;
  return { ...d, notes: [...d.notes, { ...n, text, id, createdAt: nowIso }] };
}
export const editNote = (d: ComparisonDocument, id: string, text: string): ComparisonDocument => {
  const t = text.trim().slice(0, MAX_NOTE);
  return t ? { ...d, notes: d.notes.map((n) => (n.id === id ? { ...n, text: t } : n)) } : d;
};
export const removeNote = (d: ComparisonDocument, id: string): ComparisonDocument => ({ ...d, notes: d.notes.filter((n) => n.id !== id) });

/* ---- 여러 투구 검토(R34) — 기준 A 를 두고 B 를 차례로 ---- */

export function startReview(d: ComparisonDocument, referenceId: string, candidateIds: string[]): ComparisonDocument {
  const cands = [...new Set(candidateIds)].filter((c) => c !== referenceId && sourceOf(d, c));
  if (!sourceOf(d, referenceId) || !cands.length) return d;
  return setActive({ ...d, reviewSet: { referenceId, candidateIds: cands, index: 0 } }, referenceId, cands[0]);
}
/** 다음 · 이전 후보 — 짝마다 기준 · 그림은 짝 상태에 남는다 */
export function moveReview(d: ComparisonDocument, dir: 1 | -1): ComparisonDocument {
  const r = d.reviewSet;
  if (!r || !r.candidateIds.length) return d;
  const index = (r.index + dir + r.candidateIds.length) % r.candidateIds.length;
  return setActive({ ...d, reviewSet: { ...r, index } }, r.referenceId, r.candidateIds[index]);
}

/* ---- 저장 값 → 문서(검사 · 옮김) ---- */

export type ParseResult = { ok: true; doc: ComparisonDocument } | { ok: false; reason: 'corrupt' | 'owner' | 'newer' };

const str = (v: unknown, max = 200): string | null => (typeof v === 'string' && v ? v.slice(0, max) : null);
const iso = (v: unknown, d: string) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : d);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** 원본 시각 구간(다듬기) — 0 이상 */
function range(v: unknown): Range | null {
  if (!v || typeof v !== 'object') return null;
  const s = num((v as Range).start);
  const e = num((v as Range).end);
  return s != null && e != null && e > s && s >= 0 ? { start: s, end: e } : null;
}
/** 상대 구간(반복) — 음수 가능, 유한 · 순서 · 최소 길이 · 크기(10분 안)만 본다. 공통 구간과의 겹침은 화면이 fitLoop 로 */
const MAX_REL_SEC = 600;
function relSpan(v: unknown): RelSpan | null {
  if (!v || typeof v !== 'object') return null;
  const s = num((v as RelSpan).start);
  const e = num((v as RelSpan).end);
  if (s == null || e == null || e - s < MIN_LOOP_SEC - 1e-9 || Math.abs(s) > MAX_REL_SEC || Math.abs(e) > MAX_REL_SEC) return null;
  return { start: s, end: e };
}
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ORIGINS = new Set<SourceOrigin>(['myVideos', 'log', 'photos', 'camera']);
const SEMANTICS = new Set<AnchorSemantic>(['footContact', 'release', 'manual', 'start']);

function parseSource(raw: unknown, epoch: string): SourceRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const id = str(s.id, 64);
  const path = str(s.path, 400);
  if (!id || !path || /^https?:/i.test(path)) return null; /* 서명 주소는 저장하지 않는다 — 들어 있으면 깨진 줄로 버린다 */
  const facts = s.facts ? normalizeFacts(s.facts as Partial<Record<keyof MediaFacts, unknown>>) : null;
  const cal = s.calibration as Calibration | null | undefined;
  return {
    id,
    path,
    origin: ORIGINS.has(s.origin as SourceOrigin) ? (s.origin as SourceOrigin) : 'myVideos',
    owned: s.owned === true,
    label: str(s.label, 80),
    date: typeof s.date === 'string' && DATE_RE.test(s.date) ? s.date : null,
    facts,
    hand: s.hand === 'R' || s.hand === 'L' ? s.hand : null,
    pitchType: str(s.pitchType, 30),
    view: typeof s.view === 'string' && s.view in VIEW_LABEL ? (s.view as ViewKey) : null,
    sessionType: str(s.sessionType, 30),
    verdict: s.verdict === 'good' || s.verdict === 'work' ? s.verdict : null,
    events: normalizeMarks(s.events, facts?.durationSec ?? null),
    calibration:
      cal && typeof cal === 'object' && num(cal.cm) && cal.a && cal.b && num(cal.a.u) != null && num(cal.a.v) != null && num(cal.b.u) != null && num(cal.b.v) != null
        ? { a: { u: cal.a.u, v: cal.a.v }, b: { u: cal.b.u, v: cal.b.v }, cm: cal.cm }
        : null,
    lastTime: (() => {
      const t = num(s.lastTime);
      return t != null && t >= 0 ? t : null;
    })(),
    addedAt: iso(s.addedAt, epoch),
  };
}

function parsePair(raw: unknown, ids: ReadonlySet<string>): PairState | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.a !== 'string' || typeof p.b !== 'string' || !ids.has(p.a) || !ids.has(p.b) || p.a === p.b) return null;
  const an = (p.anchors ?? {}) as Record<string, unknown>;
  const tr = (p.trims ?? {}) as Record<string, unknown>;
  const vw = (p.views ?? {}) as Record<string, unknown>;
  const ov = (p.overlay ?? {}) as Record<string, unknown>;
  const anchor = (v: unknown) => {
    const n = num(v);
    return n != null && n >= 0 ? n : null;
  };
  const opacity = num(ov.opacity);
  const wipe = num(ov.wipe);
  return {
    a: p.a,
    b: p.b,
    semantic: SEMANTICS.has(p.semantic as AnchorSemantic) ? (p.semantic as AnchorSemantic) : 'manual',
    anchors: { a: anchor(an.a), b: anchor(an.b) },
    trims: { a: range(tr.a), b: range(tr.b) },
    loop: relSpan(p.loop),
    views: { a: normalizeView(vw.a), b: normalizeView(vw.b), linked: vw.linked === true },
    overlay: {
      on: ov.on === true,
      opacity: opacity != null ? Math.min(0.9, Math.max(0.1, opacity)) : 0.5,
      wipe: wipe != null ? Math.min(1, Math.max(0, wipe)) : null,
      reg: normalizeReg(ov.reg),
      // Older registrations used A's mirror direction when translating B.
      regMirror: typeof ov.regMirror === 'boolean' ? ov.regMirror : normalizeView(vw.a).mirror,
    },
    present: parsePresentation(p.present, {
      on: ov.on === true,
      opacity: opacity != null ? Math.min(0.9, Math.max(0.1, opacity)) : 0.5,
      wipe: wipe != null ? Math.min(1, Math.max(0, wipe)) : null,
    }),
    mode: p.mode === 'normalized' ? 'normalized' : 'offset',
    rel: num(p.rel) ?? 0,
  };
}

export function parseDocument(raw: unknown, ownerId: string): ParseResult {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'corrupt' };
  const d = raw as Record<string, unknown>;
  const v = num(d.schemaVersion);
  if (v == null || v < 1) return { ok: false, reason: 'corrupt' };
  if (v > SCHEMA_VERSION) return { ok: false, reason: 'newer' };
  if (d.ownerId !== ownerId) return { ok: false, reason: 'owner' };
  const id = str(d.id, 64);
  if (!id) return { ok: false, reason: 'corrupt' };
  const epoch = new Date(0).toISOString();
  const created = iso(d.createdAt, epoch);
  const sources = (Array.isArray(d.sources) ? d.sources : [])
    .map((s) => parseSource(s, created))
    .filter((s): s is SourceRef => !!s)
    .filter((s, i, all) => all.findIndex((x) => x.id === s.id) === i)
    .slice(0, MAX_SOURCES);
  if (!sources.length) return { ok: false, reason: 'corrupt' };
  const ids = new Set(sources.map((s) => s.id));
  const pairs = (Array.isArray(d.pairs) ? d.pairs : []).map((p) => parsePair(p, ids)).filter((p): p is PairState => !!p);
  const act = (d.active ?? {}) as Record<string, unknown>;
  const a = typeof act.a === 'string' && ids.has(act.a) ? act.a : sources[0].id;
  const b = typeof act.b === 'string' && ids.has(act.b) && act.b !== a ? act.b : null;
  const annotations = (Array.isArray(d.annotations) ? d.annotations : []).map((x) => normalizeAnnotation(x, ids)).filter((x): x is Annotation => !!x);
  const notes = (Array.isArray(d.notes) ? d.notes : [])
    .map((n): NoteRef | null => {
      const r = n as Record<string, unknown>;
      const text = str(r?.text, MAX_NOTE);
      const nid = str(r?.id, 64);
      if (!text || !nid) return null;
      const sid = typeof r.sourceId === 'string' && ids.has(r.sourceId) ? r.sourceId : null;
      const t = num(r.t);
      return { id: nid, sourceId: sid, t: t != null && t >= 0 ? t : null, text, createdAt: iso(r.createdAt, created) };
    })
    .filter((n): n is NoteRef => !!n)
    .slice(0, MAX_NOTES);
  const tr = (d.transport ?? {}) as Record<string, unknown>;
  const rs = d.reviewSet as Record<string, unknown> | null | undefined;
  const reviewSet: ReviewSet | null =
    rs && typeof rs.referenceId === 'string' && ids.has(rs.referenceId) && Array.isArray(rs.candidateIds)
      ? (() => {
          const cands = (rs.candidateIds as unknown[]).filter((c): c is string => typeof c === 'string' && ids.has(c) && c !== rs.referenceId);
          const i = num(rs.index) ?? 0;
          return cands.length ? { referenceId: rs.referenceId as string, candidateIds: cands, index: Math.min(cands.length - 1, Math.max(0, Math.floor(i))) } : null;
        })()
      : null;
  const evidence = (Array.isArray(d.evidence) ? d.evidence : [])
    .map((e): EvidenceRef | null => {
      const r = e as Record<string, unknown>;
      const eid = str(r?.id, 64);
      const refId = str(r?.refId, 100);
      if (!eid || !refId || typeof r.sourceId !== 'string' || !ids.has(r.sourceId)) return null;
      if (r.kind !== 'pitchLog' && r.kind !== 'velocity' && r.kind !== 'lab3d') return null;
      return { id: eid, sourceId: r.sourceId, kind: r.kind, refId, label: str(r.label, 80) ?? '', value: str(r.value, 80), definition: str(r.definition, 80), linkedAt: iso(r.linkedAt, created) };
    })
    .filter((e): e is EvidenceRef => !!e);
  const doc: ComparisonDocument = {
    schemaVersion: SCHEMA_VERSION,
    id,
    ownerId,
    revision: Math.max(0, Math.floor(num(d.revision) ?? 0)),
    createdAt: created,
    updatedAt: iso(d.updatedAt, created),
    title: str(d.title, MAX_TITLE) ?? defaultTitle(sources),
    sources,
    active: { a, b },
    pairs: b && !pairs.some((p) => p.a === a && p.b === b) ? [...pairs, newPair(a, b)] : pairs,
    annotations,
    notes,
    reviewSet,
    transport: {
      rate: isCompareRate(tr.rate) ? tr.rate : DEFAULT_RATE,
      audio: tr.audio === 'a' || tr.audio === 'b' ? tr.audio : 'none',
      layout: tr.layout === 'stack' || tr.layout === 'side' ? tr.layout : 'auto',
      ...(tr.display === 'fill' || tr.display === 'full' ? { display: tr.display as DisplayMode } : {}),
    },
    evidence,
    sync: { state: 'local' },
  };
  return { ok: true, doc };
}

/* ---- 최근 비교 목록(문서 전체를 읽지 않고) ---- */

export type RecentEntry = {
  id: string;
  title: string;
  /** 만든 때 — 메인 비교 기록을 달로 묶는 기준 */
  createdAt: string;
  updatedAt: string;
  sourceCount: number;
  /** 지금 짝의 날짜 · 이름 */
  labels: string[];
  /** 두 기준 장면을 다 짚었나 — '맞춤 끝' 표시 */
  aligned: boolean;
  /** 썸네일을 그릴 경로(첫 영상) */
  thumbPath: string | null;
  /** 둘째 영상(B) 경로 — 메인의 비교 기록 칸이 두 장면을 나란히 그린다 */
  thumbPathB: string | null;
  /** 비교 메모 첫 줄 — 없으면 null */
  memo: string | null;
};

/** 기록 칸 둘째 줄 — 메모, 없으면 제목에 안 든 두 영상 이름(기본 제목 '12/22 vs 12/20' 이면 겹치니 없음) */
export function recentLine(e: Pick<RecentEntry, 'title' | 'labels' | 'memo'>): string | null {
  if (e.memo) return e.memo;
  const names = (Array.isArray(e.labels) ? e.labels : []).filter((l) => l && l !== '영상').slice(0, 2);
  return names.length === 2 && !names.every((n) => e.title.includes(n)) ? names.join(' · ') : null;
}

/** 비교마다 하나인 메모 — 장면에 매이지 않은 첫 메모(비교 화면 · 메인이 같이 쓴다) */
export const memoOf = (d: ComparisonDocument): NoteRef | null => d.notes.find((n) => n.sourceId == null && n.t == null) ?? null;

export function recentOf(d: ComparisonDocument): RecentEntry {
  const a = sourceOf(d, d.active.a);
  const b = sourceOf(d, d.active.b);
  const p = activePair(d);
  return {
    id: d.id,
    title: d.title,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    sourceCount: d.sources.length,
    labels: [a, b].filter((s): s is SourceRef => !!s).map((s) => s.label ?? (s.date ? shortDate(s.date) : '영상')),
    aligned: !!p && p.semantic !== 'start' && p.anchors.a != null && p.anchors.b != null,
    thumbPath: a?.path ?? null,
    thumbPathB: b?.path ?? null,
    memo: memoOf(d)?.text.trim().split('\n')[0].trim() || null,
  };
}

/** 다른 문서가 이 경로를 앱 안 복사본으로 쓰나 — 지울 때 확인(R19 · R22) */
export function ownedPathsOf(d: ComparisonDocument): string[] {
  return d.sources.filter((s) => s.owned).map((s) => s.path);
}
export function referencedPaths(docs: readonly Pick<ComparisonDocument, 'sources'>[]): Set<string> {
  return new Set(docs.flatMap((d) => d.sources.map((s) => s.path)));
}
