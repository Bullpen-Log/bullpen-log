export type LibraryGrouping<T> = {
  key: string;
  label: string;
  values: (item: T) => readonly string[];
  order?: readonly string[];
  missingLabel?: string;
  labelFor?: (name: string) => string;
};

export const UNCLASSIFIED = '미분류';

export function groupLibraryItems<T>(
  items: readonly T[],
  values: LibraryGrouping<T>['values'],
  order: readonly string[] = [],
) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const names = new Set(values(item).filter(Boolean));
    if (names.size === 0) names.add(UNCLASSIFIED);
    for (const name of names) {
      const group = groups.get(name);
      if (group) group.push(item);
      else groups.set(name, [item]);
    }
  }

  const names = [
    ...order.filter((name) => groups.has(name)),
    ...[...groups.keys()].filter((name) => name !== UNCLASSIFIED && !order.includes(name)),
    ...(groups.has(UNCLASSIFIED) ? [UNCLASSIFIED] : []),
  ];
  return names.map((name) => ({ name, items: groups.get(name)! }));
}

export function purposeRanks(items: readonly { focusPoints: readonly string[] }[]) {
  const highestRank = items.reduce((max, item) => Math.max(max, item.focusPoints.length), 1);
  return Array.from({ length: highestRank }, (_, rank) => ({ rank, label: `${rank + 1}순위 훈련 목적` }));
}

export const VIDEO_SOURCE_ORDER = ['직접 촬영', '재촬영', '참고 영상'] as const;
export function videoSourceName(source: 'OWN' | 'REFERENCE' | 'RETAKE') {
  if (source === 'OWN') return '직접 촬영';
  if (source === 'RETAKE') return '재촬영';
  return '참고 영상';
}
