import { useEffect, useState } from 'react';
import type { ExerciseRange } from '@/lib/workout/exercise-range';
import { lastWriteAt, rpc, RpcError, sessionEpoch } from '~/lib/rpc';
import { recordsRangeChunks, type RecordsRange } from './model';

/**
 * Records › 통계 › 운동별 기록 data (slice C) — asked for only while that metric is open, one bounded range request (never one per day).
 * Cached in memory by account (session epoch), write version, refresh revision and range; a save/edit/delete anywhere bumps lastWriteAt so
 * the next read is fresh. A late answer for another account, range or revision is discarded. Nothing is kept on the phone.
 */
type Answer = { ok: true; range: ExerciseRange } | { ok: false; to?: string; error?: string };
type Entry = { key: string; data: ExerciseRange | null; error: string | null; closed: boolean };
type Part = { data: ExerciseRange | null; error: string | null; closed: boolean };

const ask = (r: RecordsRange): Promise<Part> =>
  rpc<Answer>('app-training-parts.loadAppExerciseRange', r.from, r.to).then(
    (a): Part => a.ok ? { data: a.range, error: null, closed: false }
      /* setup lock → a closed region; signed out (or any other refusal) → an error with retry, never 'setup needed' */
      : a.to && a.to !== '/login' ? { data: null, error: null, closed: true }
      : { data: null, error: a.to === '/login' ? '로그인이 필요해요.' : (a.error ?? '운동 기록을 불러오지 못했어요.'), closed: false },
    (e: unknown): Part => ({ data: null, closed: false, error: e instanceof RpcError && e.code === 'offline' ? '신호가 약해 불러오지 못했어요.' : '운동 기록을 불러오지 못했어요.' }),
  );

/** Ranges longer than the server's 400-day bound are read in ≤ 400-day chunks (the same split as the records archive) and merged. */
function merge(r: RecordsRange, parts: readonly ExerciseRange[]): ExerciseRange {
  const exercises = new Map(parts.flatMap((p) => p.exercises).map((e) => [e.id, e]));
  return {
    from: r.from, to: r.to,
    exercises: [...exercises.values()].sort((a, b) => a.title.localeCompare(b.title, 'ko') || a.id.localeCompare(b.id)),
    sets: parts.flatMap((p) => p.sets),
    checks: parts.flatMap((p) => p.checks),
    truncated: parts.some((p) => p.truncated),
    /* 조각마다 같은 프로그램이 올 수 있다 — 줄 번호(rowId)로 하나만 */
    programs: [...new Map(parts.flatMap((p) => p.programs ?? []).map((p) => [p.rowId, p])).values()],
  };
}

const cache = new Map<string, Promise<Entry>>();
const keyOf = (r: RecordsRange, revision: number) => `${sessionEpoch()}|${lastWriteAt()}|${revision}|${r.from}|${r.to}`;

function fetchEntry(key: string, r: RecordsRange): Promise<Entry> {
  let p = cache.get(key);
  if (p) return p;
  p = Promise.all(recordsRangeChunks(r).map(ask)).then((parts): Entry => {
    const closed = parts.some((x) => x.closed);
    const error = closed ? null : (parts.find((x) => x.error)?.error ?? null);
    return { key, closed, error, data: closed || error ? null : merge(r, parts.map((x) => x.data as ExerciseRange)) };
  });
  cache.set(key, p);
  /* failures are not cached — the next attempt asks again */
  void p.then((entry) => { if (entry.error) cache.delete(key); });
  if (cache.size > 12) cache.delete(cache.keys().next().value as string);
  return p;
}

export function useExerciseRange(range: RecordsRange | null, enabled: boolean, revision: number): { data: ExerciseRange | null; error: string | null; closed: boolean; loading: boolean } {
  const key = range && enabled ? keyOf(range, revision) : null;
  const [entry, setEntry] = useState<Entry | null>(null);
  useEffect(() => {
    if (!key || !range) return;
    let alive = true;
    void fetchEntry(key, range).then((e) => { if (alive) setEntry(e); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key covers account, writes, revision and range
  }, [key]);
  const current = entry && entry.key === key ? entry : null;
  return { data: current?.data ?? null, error: current?.error ?? null, closed: current?.closed ?? false, loading: !!key && !current };
}

export function resetExerciseRangeCache() {
  cache.clear();
}
