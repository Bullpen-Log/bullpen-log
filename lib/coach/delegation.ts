import { shiftDateKey } from '@/lib/pitch-stats';
import { isDay } from '@/lib/coach/period';
import { NUDGE_KINDS, type NudgeKind } from '@/lib/coach/proactive-copy';
import { NO_RULES, ruleLive, type RuleId } from '@/lib/coach/rules';
import type { NotifyPrefs } from '@/lib/coach/notify-prefs';

export const TOPICS = [...NUDGE_KINDS, 'workout-offer'] as const;
export type Topic = NudgeKind | 'workout-offer';
export type DeliveryControl = {
  revision: string;
  once?: true;
  // Keep the date after automatic resumption so events during the pause cannot be replayed.
  resumeOn?: string;
  from?: string;
};
export type Controls = Partial<Record<Topic, DeliveryControl>>;
const ACTIONS = ['once', 'repeat', 'off', 'today', 'week', 'resume'] as const;
export type ItemChange = { kind: Topic; action: (typeof ACTIONS)[number]; revision: string; day: string };
export type ItemView = { kind: Topic; revision: string; once: boolean; resumeOn: string | null };
export const isTopic = (x: unknown): x is Topic => TOPICS.some((k) => k === x);
export const ruleFor = (kind: Topic): RuleId | null =>
  kind === 'weekly' ? 'weekly' : kind === 'rule-game' ? 'game' : kind === 'rule-bullpen' ? 'bullpen' : null;
const isRevision = (x: unknown): x is string => typeof x === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(x);

export function readControls(raw: unknown): Controls {
  const out: Controls = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const kind of TOPICS) {
    const c = (raw as Controls)[kind];
    if (!c || !isRevision(c.revision)) continue;
    out[kind] = {
      revision: c.revision,
      ...(c.once === true && ruleFor(kind) ? { once: true } : {}),
      ...(isDay(c.resumeOn) ? { resumeOn: c.resumeOn } : {}),
      ...(typeof c.from === 'string' && Number.isFinite(Date.parse(c.from)) ? { from: c.from } : {}),
    };
  }
  return out;
}

export function readItem(raw: unknown): ItemChange | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== 4) return null;
  const { kind, action, revision, day } = raw as ItemChange;
  if (!isTopic(kind) || !ACTIONS.includes(action) || !isRevision(revision) || !isDay(day)) return null;
  if (!ruleFor(kind) && !['today', 'week', 'resume'].includes(action)) return null;
  return { kind, action, revision, day };
}

export function itemView(p: NotifyPrefs, kind: Topic, today: string): ItemView {
  const c = p.controls?.[kind];
  return {
    kind,
    revision: c?.revision ?? 'initial',
    once: !!c?.once,
    resumeOn: c?.resumeOn && today < c.resumeOn ? c.resumeOn : null,
  };
}

export function pausedFor(p: NotifyPrefs, kind: Topic, date: string, event?: Date): boolean {
  const c = p.controls?.[kind];
  return (
    !!c && ((!!c.resumeOn && date < c.resumeOn) || (!!event && !!c.from && event.getTime() < Date.parse(c.from)))
  );
}

// Only called under the account lock. A stale settings page cannot re-arm a consumed request.
export function editItem(
  p: NotifyPrefs,
  item: ItemChange,
  ctx: { today: string; now: string; revision: string; grant: string | null }
): 'invalid' | 'needs-on' | 'needs-ai' | null {
  const { kind, action } = item;
  const state = itemView(p, kind, ctx.today);
  if (item.day !== ctx.today || item.revision !== state.revision) return 'invalid';
  const id = ruleFor(kind);
  const rules = p.rules ?? NO_RULES;
  const enabled = id === 'weekly' ? !rules.weeklyOff : !id || !!ruleLive(p, id, ctx.grant);
  const next: DeliveryControl = { ...p.controls?.[kind], revision: ctx.revision };
  if (action !== 'off' && !p.on) return 'needs-on';
  if (action === 'today' || action === 'week') {
    if (!enabled) return 'invalid';
    next.resumeOn = shiftDateKey(ctx.today, action === 'today' ? 1 : 7);
  } else if (action === 'resume') {
    if (!enabled || !state.resumeOn) return 'invalid';
    delete next.resumeOn;
    next.from = ctx.now;
  } else {
    if (!id) return 'invalid';
    const on = action !== 'off';
    if (!on || !enabled) {
      delete next.resumeOn;
      delete next.from;
    }
    if (id === 'weekly') p.rules = { ...rules, weeklyOff: !on };
    else if (!on) p.rules = { ...rules, [id]: null };
    else {
      if (!ctx.grant) return 'needs-ai';
      // Changing frequency keeps the original start, including a comparison already waiting.
      p.rules = { ...rules, [id]: ruleLive(p, id, ctx.grant) ?? { at: ctx.now, grant: ctx.grant } };
    }
    if (action === 'once') next.once = true;
    else delete next.once;
  }
  p.controls = { ...p.controls, [kind]: next };
  return null;
}

export function completeOnce(p: NotifyPrefs, kind: NudgeKind, revision: string): NotifyPrefs {
  const id = ruleFor(kind);
  if (!id || !p.controls?.[kind]?.once) return p;
  const r = p.rules ?? NO_RULES;
  return {
    ...p,
    rules: id === 'weekly' ? { ...r, weeklyOff: true } : { ...r, [id]: null },
    controls: { ...p.controls, [kind]: { revision } },
  };
}
