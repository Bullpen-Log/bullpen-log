import type { CoachMemoryView } from '@/app/actions/coach-memory';

/** 코치가 기억하는 것의 순수 규칙(COACH-V2-5000-R2) — 서버 값을 믿지 않고 모양을 본다. 기능이 없거나 깨졌으면 null(화면에 내지 않는다) */
const OPS = ['on', 'off', 'add', 'edit', 'delete', 'clear'] as const;
const rows = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
export function memoryViewOf(raw: unknown): CoachMemoryView | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.ready !== true) return null;
  return {
    ready: true,
    on: r.on === true,
    max: typeof r.max === 'number' && r.max > 0 ? r.max : 20,
    items: rows(r.items).flatMap((x) =>
      typeof x.id === 'string' && typeof x.text === 'string' && x.text && Number.isInteger(x.revision)
        ? [{ id: x.id, text: x.text, ...(typeof x.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.until) ? { until: x.until } : {}),
            ...(x.preference === true ? { preference: true } : {}), revision: x.revision as number, said: x.said === 'settings' ? ('settings' as const) : ('chat' as const), confirmedAt: typeof x.confirmedAt === 'string' ? x.confirmedAt : '' }]
        : []
    ),
    log: rows(r.log).flatMap((x) => {
      const op = OPS.find((o) => o === x.op);
      return op && typeof x.id === 'string' && typeof x.at === 'string' ? [{ id: x.id, op, at: x.at }] : [];
    }),
  };
}
/** ISO 때 → 이 기기의 현지 날짜(YYYY-MM-DD), 틀리면 빈 글 */
export function localDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** 고친 글을 저장할 수 있나 — 빈 글 · 그대로면 아니다(길이 · 내용 검사는 서버가 한다) */
export const canSaveEdit = (before: string, draft: string): boolean => draft.trim().length > 0 && draft.trim() !== before;
