'use client';

import { useSyncExternalStore } from 'react';
import { ConfirmDialog } from '@/components/confirm-delete';

type Answer = boolean | null;
type Question = {
  title: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};
type Request = Question & { resolve: (answer: Answer) => void };

let request: Request | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const getRequest = () => request;
const notify = () => listeners.forEach((listener) => listener());

export function askAppConfirm(question: Question): Promise<Answer> {
  if (request) return Promise.resolve(null);
  return new Promise((resolve) => {
    request = { ...question, resolve };
    notify();
  });
}

function answer(current: Request, value: Answer) {
  if (request !== current) return;
  request = null;
  notify();
  current.resolve(value);
}

export function AppConfirmHost() {
  const current = useSyncExternalStore(subscribe, getRequest, () => null);
  if (!current) return null;
  return (
    <ConfirmDialog
      open
      title={current.title}
      detail={current.detail}
      confirmLabel={current.confirmLabel ?? '확인'}
      cancelLabel={current.cancelLabel}
      danger={current.danger ?? false}
      pending={false}
      onClose={() => answer(current, null)}
      onCancel={() => answer(current, false)}
      onConfirm={() => answer(current, true)}
    />
  );
}
