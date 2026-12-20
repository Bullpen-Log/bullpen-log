import { createHash } from 'node:crypto';
import type { VolumeSignal } from '@/lib/report/volume';

// The coach reads this compact index from the saved plan. No titles, check-in
// text, raw measurements, candidate scores or second copy of the library.
// Persisted codes are append-only. 0 means that the stage was not observed.
const reasons = [
  'heavyLower',
  'overhead',
  'jump',
  'throwing',
  'equipment',
  'level',
  'posture',
  'pain',
  'discomfort',
  'arm',
  'outing',
  'load',
  'age',
  'condition',
  'soreness',
  'sleep',
  'safety',
  'lowerBudget',
  'armBudget',
  'never',
  'eligible',
  'picked',
  'pendingPain',
  'rehab',
  'nextDay',
] as const;
export type FilterReason = (typeof reasons)[number];

export type PriorityRule =
  | 'primaryPower'
  | 'powerStrength'
  | 'pin'
  | 'anchor'
  | 'lower'
  | 'alternate'
  | 'squatHinge'
  | 'flat'
  | 'flatDumbbell'
  | 'horizontal'
  | 'pull'
  | 'primary'
  | 'opposite'
  | 'direction'
  | 'arm'
  | 'support'
  | 'power'
  | 'strength'
  | 'pattern'
  | 'fits'
  | 'shortest'
  | 'rotation'
  | 'topUp'
  | 'core'
  | 'holdSwap'
  | 'holdAdd'
  | 'holdCore'
  | 'fallback';
type Selection = { rule: PriorityRule; id: string; peers: string[]; slot: string };
export type DecisionIndex = {
  v: 1;
  catalog: string;
  codes: string;
  signals?: VolumeSignal[];
  // Catalog offsets, in selection order (independent from execution order).
  choices?: { at: number; rule: PriorityRule; slot: string; peers: number[] }[];
  postponed?: number[];
  outside?: number[];
};

export type Trace = {
  mark(id: string, reason: FilterReason): void;
  rejected(id: string, rule: string): void;
  signals(values: VolumeSignal[]): void;
  choose(choice: Selection): void;
  discardRanking(): void;
  order(recent: ReadonlySet<string>, outside: string[]): void;
};

function reasonFor(rule: string): FilterReason {
  if (rule === '통증 확인 전') return 'pendingPain';
  if (rule.includes('재활')) return 'rehab';
  if (rule.includes('통증')) return 'pain';
  if (/뻐근|불편|재활/.test(rule)) return 'discomfort';
  if (rule.includes('수면')) return 'sleep';
  if (rule.includes('컨디션')) return 'condition';
  if (rule.includes('근육통')) return 'soreness';
  if (rule.includes('팔 피로')) return 'arm';
  if (rule.includes('성장기')) return 'age';
  if (rule.includes('경력')) return 'level';
  if (rule.includes('부하 구간')) return 'load';
  if (rule.includes('등판 전 무거운 하체')) return 'outing';
  return 'safety';
}

// One byte per catalog position, no list of candidates. Refuse to join
// against different names, doses or IDs after a catalog update.
type CatalogRow = {
  id: string;
  title: string;
  sets?: number | null;
  category: string;
  intensity: string;
};
function catalogOf(library: readonly CatalogRow[]) {
  const sorted = [...library].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const digest = createHash('sha256')
    .update(
      JSON.stringify(
        sorted.map((e) => [e.id, e.title, e.sets, e.category, e.intensity])
      )
    )
    .digest('base64url');
  return { sorted, digest };
}
export function recordedFilters(
  index: DecisionIndex | undefined,
  library: readonly CatalogRow[]
) {
  const out = new Map<string, FilterReason>();
  if (
    index?.v !== 1 ||
    typeof index.codes !== 'string' ||
    index.codes.length > library.length * 2 + 4
  )
    return out;
  const { sorted, digest } = catalogOf(library);
  const codes = Buffer.from(index.codes, 'base64url');
  if (
    digest !== index.catalog ||
    codes.length !== sorted.length ||
    codes.some((c) => c > reasons.length)
  )
    return out;
  sorted.forEach((ex, i) => {
    if (codes[i]) out.set(ex.id, reasons[codes[i] - 1]);
  });
  return out;
}

// Only decode selection evidence against the original catalog.
export function choicesOf(
  index: DecisionIndex | undefined,
  library: readonly CatalogRow[]
) {
  if (index?.v !== 1 || !Array.isArray(index.choices)) return null;
  const { sorted, digest } = catalogOf(library);
  if (digest !== index.catalog) return null;
  return {
    sorted,
    choices: index.choices,
    postponed: index.postponed ?? [],
    outside: index.outside ?? [],
  };
}

export function decisionTrace() {
  const first = new Map<string, FilterReason>();
  const steps: Selection[] = [];
  let recent: ReadonlySet<string> = new Set();
  let outside: string[] = [];
  let causes: VolumeSignal[] | undefined;
  const mark = (id: string, why: FilterReason) => {
    if (!first.has(id)) first.set(id, why);
  };
  const trace: Trace = {
    mark,
    discardRanking: () => {
      steps.length = 0;
    },
    choose: (step) => {
      steps.push(step);
    },
    order: (r, o) => {
      recent = r;
      outside = o;
    },
    rejected: (id, rule) => mark(id, reasonFor(rule)),
    signals: (values) => {
      causes = [...values];
    },
  };
  function save(
    library: readonly CatalogRow[],
    picks: readonly { exerciseId: string }[]
  ): DecisionIndex {
    const { sorted, digest } = catalogOf(library);
    const chosen = new Set(picks.map((p) => p.exerciseId));
    const codes = Buffer.from(
      sorted.map((ex) => {
        const why = chosen.has(ex.id) ? 'picked' : first.get(ex.id);
        return why ? reasons.indexOf(why) + 1 : 0;
      })
    ).toString('base64url');
    const positions = new Map(sorted.map((ex, n) => [ex.id, n]));
    const offsets = (ids: string[]) => ids.flatMap((id) => positions.get(id) ?? []);
    const choices = steps.flatMap(({ id, rule, slot, peers }) => {
      const at = positions.get(id);
      if (at == null || !chosen.has(id)) return [];
      return [{ at, slot, rule, peers: offsets(peers.filter((x) => x !== id)) }];
    });
    return {
      v: 1,
      catalog: digest,
      codes,
      ...(causes ? { signals: causes } : {}),
      ...(choices.length
        ? { choices, postponed: offsets([...recent]), outside: offsets(outside) }
        : {}),
    };
  }
  return { trace, save };
}
