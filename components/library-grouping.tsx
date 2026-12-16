'use client';

import type { ReactNode } from 'react';
import { CategorySection } from '@/components/category-section';
import { groupLibraryItems, UNCLASSIFIED, type LibraryGrouping } from '@/lib/library-groups';

export function LibraryGroupingPicker({
  choices,
  defaultLabel,
  value,
  onChange,
}: {
  choices: readonly { key: string; label: string }[];
  defaultLabel: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-surface px-(--block-pad) py-3">
      <span className="text-sm font-semibold text-ink">묶어 보기</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink sm:flex-none"
      >
        <option value="default">{defaultLabel}</option>
        {choices.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
  );
}

export function LibraryGroups<T>({
  items,
  grouping,
  renderItems,
}: {
  items: readonly T[];
  grouping: LibraryGrouping<T>;
  renderItems: (items: T[]) => ReactNode;
}) {
  const groups = groupLibraryItems(items, grouping.values, grouping.order);
  const missing = groups.find(({ name }) => name === UNCLASSIFIED)?.items.length ?? 0;
  const missingLabel = grouping.missingLabel ?? UNCLASSIFIED;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted" aria-live="polite">
        전체 {items.length}개
        {missing > 0 && ` · 분류 ${items.length - missing}개 · ${missingLabel} ${missing}개`}
      </p>
      {groups.map(({ name, items: group }) => (
        <CategorySection
          key={`${grouping.key}:${name}`}
          name={name}
          label={name === UNCLASSIFIED ? missingLabel : grouping.labelFor?.(name) ?? name}
          count={group.length}
          defaultOpen
          isAdmin={false}
          form={null}
        >
          {renderItems(group)}
        </CategorySection>
      ))}
    </div>
  );
}
