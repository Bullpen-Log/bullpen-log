/** 같은 구간이 떨어져 다시 나와도 사용자가 정한 차례를 바꾸지 않는다. */
export function groupInOrder<K, T>(rows: readonly { slot: K; row: T }[]) {
  const groups: { slot: K; items: T[] }[] = [];
  for (const { slot, row } of rows) {
    const last = groups[groups.length - 1];
    if (last && last.slot === slot) last.items.push(row);
    else groups.push({ slot, items: [row] });
  }
  return groups;
}

export type TodayProgress = { target: number; setNos: number[]; optional: boolean };

/** 전송을 기다리는 같은 번호의 수정은 한 번만 센다. */
export function withQueuedSets(progress: TodayProgress, pending: readonly number[]) {
  const setNos = [...new Set([...progress.setNos, ...pending])];
  return { ...progress, setNos };
}

export function summarizeToday(rows: readonly { progress?: TodayProgress }[]) {
  let done = 0, total = 0, extra = 0, optional = 0;
  for (const { progress: p } of rows) {
    if (!p) return null;
    if (p.optional) optional += p.setNos.length;
    else {
      done += Math.min(p.target, p.setNos.length);
      total += p.target;
      extra += Math.max(0, p.setNos.length - p.target);
    }
  }
  return total ? { done, total, extra, optional } : null;
}

export function progressLabel(p: { done: number; total: number; extra?: number; optional?: number }) {
  return [`계획 ${p.done} / ${p.total}세트`, p.extra && `추가 ${p.extra}세트`, p.optional && `선택 ${p.optional}세트`].filter(Boolean).join(' · ');
}

export function effectiveInput(value: string, hint: string | null | undefined, useHint: boolean) {
  return value === '' && useHint ? hint ?? '' : value;
}
