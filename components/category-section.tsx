'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown, Plus, X } from '@/components/icon';
import { CategoryIcon } from './category-badge';

/**
 * 카테고리 하나를 감싸는 접이식 섹션.
 * 헤더로 영상 목록을 펼치거나 접는다. 처음 상태는 호출하는 화면에서 지정할 수 있다.
 * 관리자에게만 "영상 추가" 버튼과 등록 폼이 보인다.
 */
export function CategorySection({
  name,
  label = name,
  count,
  defaultOpen = false,
  isAdmin,
  form,
  children,
}: {
  name: string;
  /** 보일 이름 — 없으면 name. name 은 아이콘 · 칸 id 의 키라 그대로 둔다 */
  label?: string;
  count: number;
  defaultOpen?: boolean;
  isAdmin: boolean;
  form: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [formOpen, setFormOpen] = useState(false);
  const panelId = `panel-${encodeURIComponent(name)}`;

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <h2>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex w-full items-center gap-4 p-5 text-left transition-colors hover:bg-surface-2 sm:p-6"
        >
          <CategoryIcon name={name} className="h-11 w-11" />

          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-heading text-lg text-ink">{label}</span>
            <span className="text-xs text-muted">{count}개</span>
          </span>

          <ChevronDown
            className={`h-5 w-5 shrink-0 text-muted transition-transform duration-200 ${
              open ? 'rotate-180 text-sky' : ''
            }`}
          />
        </button>
      </h2>

      {open && (
        <div id={panelId} className="border-t border-line p-5 sm:p-6">
          {isAdmin && (
            <div className="mb-6">
              <button
                type="button"
                onClick={() => setFormOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-soft/60 bg-sky/[0.06] px-3 py-2 text-xs font-medium text-sky transition-colors hover:bg-sky/15"
              >
                {formOpen ? (
                  <X className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {formOpen ? '닫기' : '영상 추가'}
              </button>

              {formOpen && (
                <div className="mt-4 rounded-2xl border border-sky-soft/40 bg-sky/[0.04] p-(--block-pad)">
                  {form}
                </div>
              )}
            </div>
          )}

          {children}
        </div>
      )}
    </section>
  );
}
