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
      set({
        today, from, items, error: null, older: state.today === today ? state.older : {},
        pending: state.pending.filter((row) => row.date < from || row.date > today),
      });
      void cacheSet(KEY, { today, from, items });
    })
    .catch((err: unknown) => {
      if (e === cacheEpoch() && version === recordsWriteVersion) set({ error: recordsError(err) });
    })
    .finally(() => {
      if (inflight !== request) return;
      inflight = null;
      if (e === cacheEpoch() && version !== recordsWriteVersion) return reloadRecords(today);
    });
  inflight = request;
  return request;
}

/** 창보다 옛 달(YYYY-MM) — 고를 때 한 번 받는다 */
const olderLoading = new Map<string, Promise<void>>();
export function loadOlderMonth(month: string, refresh = false): Promise<void> | undefined {
  /* 창에 다 들어오는 달은 안 받는다 — 창에 반만 걸친 달은 통째로 받는다(겹치는 줄은 화면이 id 로 한 번만) */
  if (!state.from || `${month}-01` >= state.from || (!refresh && state.older[month])) return;
  const existing = olderLoading.get(month);
  if (existing) return existing;
  const e = cacheEpoch();
  const version = recordsWriteVersion;
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const request = fetchRange(`${month}-01`, `${month}-${String(last).padStart(2, '0')}`)
    .then((items) => {
      if (e === cacheEpoch() && version === recordsWriteVersion) {
        set({
          older: { ...state.older, [month]: items },
          pending: state.pending.filter((row) => row.date.slice(0, 7) !== month),
        });
      }
    })
    .catch((err: unknown) => {
      if (e === cacheEpoch() && version === recordsWriteVersion) set({ error: recordsError(err) });
    })
    .finally(() => {
      if (olderLoading.get(month) !== request) return;
      olderLoading.delete(month);
      if (e === cacheEpoch() && version !== recordsWriteVersion) return loadOlderMonth(month, true);
    });
  olderLoading.set(month, request);
  return request;
}

/** Use the server-confirmed pitch immediately, including in already loaded archive months. */
export function applySavedPitchRecord(log: PitchLog) {
  const date = log.date.slice(0, 10);
  const month = date.slice(0, 7);
  const row: RecordItem = {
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
  };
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

export function useRecordsStatsItems(range: RecordsRange, base: State, enabled: boolean, revision: number) {
  const { items, from, error } = base;
  const archiveFrom = from && range.from < from ? range.from : null;
  const archiveTo = archiveFrom && from ? (range.to < from ? range.to : shiftDateKey(from, -1)) : null;
  const [archive, setArchive] = useState<{ key: string; items: RecordItem[] | null; error: string | null } | null>(null);
  const key = archiveFrom && archiveTo ? `${archiveFrom}/${archiveTo}` : null;
  useEffect(() => {
    if (!enabled || !key || !archiveFrom || !archiveTo) return;
    const epoch = cacheEpoch();
    let active = true;
    const current = () => active && epoch === cacheEpoch();
    void loadRecordsPeriod({ from: archiveFrom, to: archiveTo }, current)
      .then((rows) => { if (current()) setArchive({ key, items: rows, error: null }); })
      .catch((err: unknown) => { if (current()) setArchive({ key, items: null, error: recordsError(err) }); });
    return () => { active = false; };
  }, [archiveFrom, archiveTo, enabled, key, revision]);
  const loadedArchive = key && archive?.key === key ? archive : null;
  const merged = useMemo(() => {
    if (!items || (key && !loadedArchive?.items)) return null;
    return loadedArchive?.items ? [...loadedArchive.items, ...items] : items;
  }, [items, key, loadedArchive]);
  return { items: merged, error: loadedArchive?.error ?? ((!items || (key && !loadedArchive?.items)) ? error : null) };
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
  olderLoading.clear();
  listeners.forEach((l) => l());
}

/** Calendar reuses a complete, current records window; partial months or stale writes must be read separately. */
export function cachedRecordsRange(from: string, to: string): RecordItem[] | null {
  if (!state.items || state.error || !state.from || !state.today || from < state.from || to > state.today || loadedWrite < lastWriteAt()) return null;
  return state.items.filter((r) => r.date >= from && r.date <= to && !(r.kind === 'pitch' && r.measurement));
}
