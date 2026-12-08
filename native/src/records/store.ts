import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { RecordItem } from '@/lib/records/day-records';
import { shiftDateKey } from '@/lib/pitch-stats';
import { isRestSession } from '@/lib/session-type';
import type { PitchLog } from '~/pitch/api';
import { lastWriteAt, rpc, RpcError } from '~/lib/rpc';
import { cacheEpoch, cacheGet, cacheSet } from '~/lib/store';
import { recordsRangeChunks, type RecordsRange } from './model';

/**
 * 기록 탭 자료 — 오늘까지 최근 400일을 한 번에 받아 쥔다(날짜별 · 찾기 · 첫 사용 판정이 같이 쓴다). 그보다 옛 달을 고르면 그 달만 더 받는다.
 * 받은 창은 폰에도 남겨(cacheSet — 로그아웃 때 cacheClear 가 비운다) 신호가 없을 때도 받아 둔 만큼 보인다. 새로 받다 실패하면 받아 둔 값 위에 한 줄.
 */
const WINDOW_DAYS = 399;
type State = { today: string | null; from: string | null; items: RecordItem[] | null; older: Record<string, RecordItem[]>; pending: RecordItem[]; error: string | null };
let state: State = { today: null, from: null, items: null, older: {}, pending: [], error: null };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
const KEY = 'records';

type Result = { ok: true; items: RecordItem[] } | { ok: false; error: string };
const fetchRange = (from: string, to: string) =>
  rpc<Result>('app.loadAppRecords', from, to, true).then((r) => {
    if (!r.ok) throw new Error(r.error);
    return r.items;
  });
export const recordsError = (e: unknown) =>
  e instanceof RpcError && e.code === 'offline' ? '신호가 약해 새로 받지 못했어요.' : e instanceof RpcError && e.code === 'update' ? '앱을 업데이트해 주세요.' : '기록을 불러오지 못했어요.';

let inflight: Promise<void> | null = null;
let loadedWrite = -1;
/* 최근 창의 마지막 요청이 실패했는가 · 옛 달마다 마지막으로 다 받은 요청(받기 시작할 때의 쓰기 시각) — 그날 확인(dayReadOf)에 쓴다 */
let windowFailed = false;
const olderRead = new Map<string, { ok: boolean; write: number }>();
let recordsWriteVersion = 0;
export function reloadRecords(today: string): Promise<void> {
  if (inflight) return inflight;
  const e = cacheEpoch();
  const write = lastWriteAt();
  const version = recordsWriteVersion;
  const from = shiftDateKey(today, -WINDOW_DAYS);
  if (!state.items || state.today !== today)
    void cacheGet(KEY).then((v) => {
      const c = v as { today?: string; from?: string; items?: RecordItem[] } | null;
      if (e === cacheEpoch() && !state.items && c?.today === today && Array.isArray(c.items)) set({ today, from: c.from ?? from, items: c.items });
    });
  const request = fetchRange(from, today)
    .then((items) => {
      if (e !== cacheEpoch() || version !== recordsWriteVersion) return;
      loadedWrite = write;
      windowFailed = false;
      set({
        today, from, items, error: null, older: state.today === today ? state.older : {},
        pending: state.pending.filter((row) => row.date < from || row.date > today),
      });
      void cacheSet(KEY, { today, from, items });
    })
    .catch((err: unknown) => {
      if (e === cacheEpoch()) windowFailed = true;
      if (e === cacheEpoch() && version === recordsWriteVersion) set({ error: recordsError(err) });
    })
    .finally(() => {
      if (inflight !== request) return;
      inflight = null;
      /* 위와 같은 까닭 — 창이 끝난 뒤 화면이 그날 확인을 다시 보게 */
      if (e === cacheEpoch()) set({});
      if (e === cacheEpoch() && version !== recordsWriteVersion) return reloadRecords(today);
    });
  inflight = request;
  return request;
}

/** 받아 둔 목록이 마지막 기록 쓰기 뒤에 새로 받은 것이고, 지금 새로 받는 중이 아닌가 — '그날 없다'를 단정할 때만 쓴다(RECORDS-CHRISTMAS R1) */
/**
 * 그날을 덮는 요청의 상태(RECORDS-CHRISTMAS R2) — 최근 창 안의 날은 창 요청, 그보다 옛 날은 그 달 요청 하나만 본다.
 * 다른 요청(예: 옛 달을 받는 동안 끝난 최근 창)이 끝났다고 그날을 확인하지 않는다. 마지막 쓰기 뒤에 시작한 요청이 성공해야 'settled'.
 */
export function dayReadOf(day: string): 'settled' | 'pending' | 'failed' {
  if (!state.items || !state.from) return windowFailed && !inflight ? 'failed' : 'pending';
  if (day >= state.from) {
    if (inflight) return 'pending';
    if (windowFailed) return 'failed';
    return loadedWrite >= lastWriteAt() ? 'settled' : 'pending';
  }
  const month = day.slice(0, 7);
  if (olderLoading.has(month)) return 'pending';
  const read = olderRead.get(month);
  if (!read) return 'pending';
  if (!read.ok) return 'failed';
  return read.write >= lastWriteAt() ? 'settled' : 'pending';
}

/** 시험 · 읽기용 현재 상태(바꾸지 않는다) */
export const recordsSnapshot = (): Readonly<State> => state;

/**
 * 창보다 옛 달(YYYY-MM) — 고를 때 받는다. 받아 둔 달이라도 마지막으로 다 받은 뒤 기록 쓰기가 있었거나 그 달 요청이 실패했으면
 * 고르기만 해도 다시 받는다(R2 — 그러지 않으면 그날 확인이 '받는 중'에 멈춘다). 쓰기 없이 다 받아 둔 달은 다시 받지 않는다.
 */
const olderLoading = new Map<string, Promise<void>>();
const olderFresh = (month: string) => {
  const read = olderRead.get(month);
  return !!read && read.ok && read.write >= lastWriteAt();
};
export function loadOlderMonth(month: string, refresh = false): Promise<void> | undefined {
  /* 창에 다 들어오는 달은 안 받는다 — 창에 반만 걸친 달은 통째로 받는다(겹치는 줄은 화면이 id 로 한 번만) */
  if (!state.from || `${month}-01` >= state.from || (!refresh && state.older[month] && olderFresh(month))) return;
  const existing = olderLoading.get(month);
  if (existing) return existing;
  const e = cacheEpoch();
  const version = recordsWriteVersion;
  const write = lastWriteAt();
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const request = fetchRange(`${month}-01`, `${month}-${String(last).padStart(2, '0')}`)
    .then((items) => {
      if (e === cacheEpoch() && version === recordsWriteVersion) {
        olderRead.set(month, { ok: true, write });
        set({
          older: { ...state.older, [month]: items },
          pending: state.pending.filter((row) => row.date.slice(0, 7) !== month),
        });
      }
    })
    .catch((err: unknown) => {
      if (e === cacheEpoch()) olderRead.set(month, { ok: false, write: -1 });
      if (e === cacheEpoch() && version === recordsWriteVersion) set({ error: recordsError(err) });
    })
    .finally(() => {
      if (olderLoading.get(month) !== request) return;
      olderLoading.delete(month);
      /* 성공 · 실패의 set 은 아직 '받는 중'일 때 불렸다 — 끝난 뒤 한 번 더 알려 화면이 그날 확인(dayReadOf)을 다시 보게 */
      if (e === cacheEpoch()) set({});
      if (e === cacheEpoch() && version !== recordsWriteVersion) return loadOlderMonth(month, true);
    });
  olderLoading.set(month, request);
  return request;
}

/** 서버가 확인한 줄을 바로 — 최근 창 · 받아 둔 옛 달에 넣고, 둘 다 아니면 대기 줄에. 진행 중인 받기는 버리고 다시 받는다(쓰기 전 자료가 덮지 않게) */
function applyRecordRow(row: RecordItem) {
  const date = row.date;
  const month = date.slice(0, 7);
  const upsert = (items: RecordItem[]) => [...items.filter((r) => r.id !== row.id), row];
  recordsWriteVersion++;
  if (state.items && state.from && state.today && date >= state.from && date <= state.today) {
    const items = upsert(state.items);
    const older = state.older[month] ? { ...state.older, [month]: upsert(state.older[month]) } : state.older;
    set({ items, older });
    void cacheSet(KEY, { today: state.today, from: state.from, items });
  } else if (state.older[month]) {
    set({ older: { ...state.older, [month]: upsert(state.older[month]) } });
  } else {
    // A confirmed new row does not prove we have the rest of its month.
    set({ pending: upsert(state.pending) });
  }
}

/** Use the server-confirmed pitch immediately, including in already loaded archive months. */
export function applySavedPitchRecord(log: PitchLog) {
  const date = log.date.slice(0, 10);
  applyRecordRow({
    kind: 'pitch',
    id: `pitch:${log.id}`,
    date,
    at: log.createdAt,
    title: log.sessionType,
    pitches: log.pitchCount,
    rested: isRestSession(log.sessionType),
    maxKmh: log.maxVelocity,
    videos: log.videoPaths.length,
    memo: log.memo?.trim() || null,
    effortPct: isRestSession(log.sessionType) ? null : log.effortPct ?? (log.intensity == null ? null : log.intensity * 10),
  });
}

/**
 * 지난 운동 체크를 서버가 받은 뒤(RECORDS-HOME-QUICK-ENTRY-STATS) — 그날 운동 줄을 바로 고친다. 이미 있는 그날 운동 줄(세션 · 체크만)이면 이름만 더하고
 * 시간 · 세트 · 메모는 그대로, 없으면 체크만 한 줄(training:<날짜>, 서버와 같은 번호 · 시간 없음)을 만든다. 서버 줄이 오면 그것으로 바뀐다.
 */
export function applySavedWorkoutChecks(date: string, names: readonly string[]): string {
  const month = date.slice(0, 7);
  const pool = [...(state.items ?? []), ...(state.older[month] ?? []), ...state.pending];
  const existing = pool.find((r): r is Extract<RecordItem, { kind: 'training' }> => r.kind === 'training' && r.date === date);
  const known = new Set(existing?.exerciseNames ?? []);
  const added = names.filter((t, i) => !known.has(t) && names.indexOf(t) === i);
  if (existing) {
    applyRecordRow({ ...existing, count: existing.count + added.length, exerciseNames: [...(existing.exerciseNames ?? []), ...added] });
    return existing.id;
  }
  const id = `training:${date}`;
  applyRecordRow({ kind: 'training', id, date, at: null, title: '운동', count: added.length, minutes: null, active: false, exerciseNames: added, status: 'logged' });
  return id;
}

/** Stats waits for complete coverage. Use bounded parallel requests and stop when the selection changes. */
export async function loadRecordsPeriod(range: RecordsRange, current: () => boolean): Promise<RecordItem[]> {
  const chunks = recordsRangeChunks(range).reverse();
  const result: RecordItem[] = [];
  for (let i = 0; current() && i < chunks.length; i += 3) {
    const rows = await Promise.all(chunks.slice(i, i + 3).map(({ from, to }) => fetchRange(from, to)));
    for (const chunk of rows) result.push(...chunk);
  }
  return result;
}

/** 고른 기간 중 최근 창보다 옛 부분 — 창 안이면 null(창 자료로 충분) */
export function archiveSpan(range: RecordsRange, windowFrom: string | null): RecordsRange | null {
  if (!windowFrom || range.from >= windowFrom) return null;
  return { from: range.from, to: range.to < windowFrom ? range.to : shiftDateKey(windowFrom, -1) };
}

export type StatsArchive = { key: string; items: RecordItem[] | null; error: string | null };
/**
 * 옛 기간 받기 하나 — 끝나면 열쇠와 함께 알린다. 돌려준 함수로 그만두면(기간을 바꿈 · 화면을 떠남) 늦게 온 답은 버린다.
 * 로그아웃 · 계정이 바뀌면(cacheEpoch) 그 뒤 답도 버린다 — 옛 기간 · 다른 계정의 자료가 지금 그래프 · 표를 덮지 않는다.
 */
export function loadStatsArchive(span: RecordsRange, key: string, done: (result: StatsArchive) => void): () => void {
  const epoch = cacheEpoch();
  let active = true;
  const current = () => active && epoch === cacheEpoch();
  void loadRecordsPeriod(span, current)
    .then((rows) => { if (current()) done({ key, items: rows, error: null }); })
    .catch((err: unknown) => { if (current()) done({ key, items: null, error: recordsError(err) }); });
  return () => { active = false; };
}

/**
 * 통계 기간의 기록 — 최근 창 + (기간이 더 옛날까지면) 옛 부분. 비교의 이전 기간도 같은 길로 받는다(켰을 때만, enabled).
 * 열쇠가 바뀌면 새 옛 부분이 올 때까지 items 는 null(받는 중) — 다른 기간의 옛 자료로 그리지 않는다.
 */
export function useRecordsStatsItems(range: RecordsRange, base: State, enabled: boolean, revision: number) {
  const { items, from, error } = base;
  const span = archiveSpan(range, from);
  /* rev — 그 받기를 시작한 차례(revision). 다시 시도로 차례가 바뀌면 옛 실패 글은 숨기고 받는 중으로 본다(받아 둔 자료는 그대로 보인다) */
  const [archive, setArchive] = useState<(StatsArchive & { rev: number }) | null>(null);
  const key = span ? `${span.from}/${span.to}` : null;
  useEffect(() => {
    if (!enabled || !key || !span) return;
    return loadStatsArchive(span, key, (result) => setArchive({ ...result, rev: revision }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 열쇠(span 의 두 끝)로만 다시 받는다
  }, [enabled, key, revision]);
  const sameKey = key && archive?.key === key ? archive : null;
  const loadedArchive = sameKey && (sameKey.items || sameKey.rev === revision) ? sameKey : null;
  const merged = useMemo(() => {
    if (!items || (key && !loadedArchive?.items)) return null;
    return loadedArchive?.items ? [...loadedArchive.items, ...items] : items;
  }, [items, key, loadedArchive]);
  /* archiveError — 옛 부분 받기 자체의 실패(창의 실패 글과 따로). 비교의 이전 기간이 '받는 중'과 '실패'를 가른다 */
  return { items: merged, error: loadedArchive?.error ?? ((!items || (key && !loadedArchive?.items)) ? error : null), archiveError: loadedArchive?.error ?? null };
}

export function useRecords(today: string): State {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state
  );
  useEffect(() => {
    void reloadRecords(today);
  }, [today]);
  return s;
}

export function resetRecordsStore() {
  loadedWrite = -1;
  state = { today: null, from: null, items: null, older: {}, pending: [], error: null };
  inflight = null;
  windowFailed = false;
  olderLoading.clear();
  olderRead.clear();
  listeners.forEach((l) => l());
}

/** Calendar reuses a complete, current records window; partial months or stale writes must be read separately. */
export function cachedRecordsRange(from: string, to: string): RecordItem[] | null {
  if (!state.items || state.error || !state.from || !state.today || from < state.from || to > state.today || loadedWrite < lastWriteAt()) return null;
  return state.items.filter((r) => r.date >= from && r.date <= to && !(r.kind === 'pitch' && r.measurement));
}
