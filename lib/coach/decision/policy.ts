import type { WorkoutRoute } from './route';
import type { ShortMode } from '@/lib/coach/turn-guide';

export type Mode = 'legacy' | 'observe' | 'effort' | 'read' | 'adaptive' | 'selective';
export type Effort = 'low' | 'medium' | 'high';
export type Access = 'none' | 'lookup' | 'read' | 'today' | 'navigate' | 'existing';
export type Signals = {
  brief?: ShortMode;
  route: WorkoutRoute;
  live: boolean;
  hold: boolean;
  todayWish: boolean;
  navigate: boolean;
  listen: boolean;
  checkin: boolean;
  explicitAction: boolean;
  checkYesterday: boolean;
  privateReply: boolean;
  evidence: boolean;
  concise: boolean;
  single: boolean;
  corrected: boolean;
  mixed: boolean;
  comparative: boolean;
  conflict: boolean;
};

export function decisionMode(raw: string | undefined): Mode {
  if (raw === undefined) return 'read';
  return raw === 'observe' ||
    raw === 'read' ||
    raw === 'effort' ||
    raw === 'adaptive' ||
    raw === 'selective'
    ? raw
    : 'legacy';
}

// No model-supplied field, tool argument or numeric confidence can enable a write.
export function planTurn(s: Signals, mode: Mode) {
  const enabled = mode === 'read' || mode === 'adaptive' || mode === 'selective';
  const variable = mode === 'effort' || mode === 'adaptive';
  const restricted = s.privateReply || s.brief === 'listen' || s.brief === 'noThrow';
  const resolved =
    s.route === 'live' ||
    s.route === 'compound' ||
    s.route === 'exercise' ||
    s.route === 'duration';
  let access: Access;
  if (restricted) access = 'none';
  else if (s.route === 'refusal' || s.route === 'clarify') access = 'none';
  else if (s.hold) access = 'read';
  else if (resolved || s.todayWish) access = 'today';
  else if (s.navigate && !s.explicitAction) access = 'navigate';
  else if (s.brief) access = s.evidence ? 'lookup' : 'none';
  else access = s.explicitAction ? 'existing' : 'read';
  const complex =
    s.route === 'compound' ||
    s.route === 'live' ||
    s.conflict ||
    (s.mixed && (s.corrected || s.comparative || s.live || resolved));
  const proposed: Effort = restricted
    ? 'low'
    : complex
      ? 'high'
      : s.evidence || s.comparative || s.corrected || s.mixed || s.live
        ? 'medium'
        : 'low';
  // Keep the tested read policy. Spend extra only on multi-source advice,
  // never for a confirmed fact, a single cue or a server-owned edit.
  const needsComparison =
    access === 'read' &&
    s.route === 'none' &&
    !s.live &&
    !s.brief &&
    !s.concise &&
    !s.checkin &&
    s.evidence &&
    (s.comparative || (s.corrected && s.mixed));
  const effort: Effort =
    mode === 'selective' && needsComparison ? 'medium' : variable ? proposed : 'low';
  return {
    mode,
    enabled,
    access,
    effort,
    proposed,
    preload: enabled && s.checkYesterday && (access === 'read' || access === 'lookup'),
    single: s.single,
    concise: s.concise,
    privateReply: s.privateReply,
    listen: s.listen,
    checkin:
      s.checkin &&
      !s.brief &&
      !s.privateReply &&
      !s.hold &&
      (access === 'read' || access === 'today'),
    route: s.route,
  };
}

export type DecisionPlan = ReturnType<typeof planTurn>;
