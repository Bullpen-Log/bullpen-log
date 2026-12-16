/**
 * COACH-V2-1216 사례 장부 모으기 — 시험을 돌려 나온 줄만 모은다(줄을 만들어 내지 않는다). 목표 수에 모자란 것은 '안 돌림' 수로만 적는다.
 * 쓰기: node --experimental-strip-types scripts/coach-v2-ledger-build.mts [씨앗 사례 CSV]  →  docs/coach/evidence/cases.csv · cases-summary.md
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CaseResult } from './coach-v2-ledger.mts';

const TARGET = { NAV: 100, REC: 100, TRAIN: 80, CAL: 60, FACT: 100, MEM: 80, KNOW: 150, STYLE: 80, UI: 60, LOC: 60, PRIV: 80, ERR: 50 } as const;
const SUITES = ['coach-v2-selftest', 'coach-v2-guard-selftest', 'coach-v2-db-selftest', 'coach-v2-r1-db-selftest', 'coach-v2-style-selftest', 'coach-v2-seed-db-selftest', 'coach-v2-r1-edit-selftest', 'native-coach-v2-selftest', 'native-coach-v2-r1-selftest', 'coach-v2-confirm-db-selftest', 'native-coach-v2-confirm-selftest', 'native-coach-v2-layout-selftest', 'coach-v2-r2-selftest', 'coach-v2-r2-db-selftest', 'coach-v2-r2-rules-selftest', 'coach-v2-r2-memory-selftest', 'coach-v2-r2-sources-selftest', 'coach-v2-r2-style-selftest', 'native-coach-v2-settings-selftest', 'coach-v2-r2-cover-selftest', 'native-coach-v2-r2-ui-selftest'];
const dir = mkdtempSync(join(tmpdir(), 'coach-v2-cases-'));
const exit: Record<string, number> = {};
for (const s of SUITES) {
  try {
    execFileSync('node', ['--import', s.startsWith('native-') ? './scripts/native-test-register.mjs' : './scripts/alias-register.mjs', `scripts/${s}.mts`], { env: { ...process.env, COACH_V2_LEDGER: dir }, stdio: 'ignore' });
    exit[s] = 0;
  } catch (e) {
    exit[s] = (e as { status?: number }).status ?? 1;
  }
}
const ran = readdirSync(dir).sort().flatMap((f) => (JSON.parse(readFileSync(join(dir, f), 'utf8')) as CaseResult[]));
rmSync(dir, { recursive: true, force: true });
/* 같은 번호가 규칙 시험과 서버 시험에 둘 다 있으면 한 번만 센다 — 하나라도 실패면 실패, 아니면 서버 쪽 */
const byId = new Map<string, CaseResult>();
const seedFile = process.argv[2];
const seeds = seedFile && existsSync(seedFile) ? readFileSync(seedFile, 'utf8').split('\n').slice(1).filter(Boolean).map((l) => l.split(',')) : [];
/* 서로 다른 사례가 같은 번호를 쓰면 하나가 조용히 빠진다 — 씨앗(양쪽에서 돌리는 것이 약속)이 아니면 장부를 만들지 않는다 */
const seedIds = new Set(seeds.map((m) => m[0]));
const clash = [...new Set(ran.filter((r, i) => !seedIds.has(r.id) && ran.some((o, j) => j < i && o.id === r.id && (o.trigger !== r.trigger || o.expected !== r.expected))).map((r) => r.id))];
if (clash.length) {
  console.error(`different cases share an id: ${clash.join(' ')}`);
  process.exit(1);
}
for (const r of ran) {
  const was = byId.get(r.id);
  if (!was || (was.status === 'PASS' && (r.status === 'FAIL' || r.layer === 'server-stub-model'))) byId.set(r.id, r);
}
const rows = [...byId.values()];
const ids = new Set(byId.keys());
const cols = ['id', 'family', 'layer', 'locale', 'fixture', 'trigger', 'expected', 'writes', 'forbidden', 'actual', 'status', 'evidence'] as const;
const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""').replace(/\s*\n\s*/g, ' / ')}"`;
const order = Object.keys(TARGET);
rows.sort((a, b) => order.indexOf(a.family) - order.indexOf(b.family) || a.id.localeCompare(b.id));
writeFileSync('docs/coach/evidence/cases.csv', [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n') + '\n');
const missing = seeds.filter(([id]) => !ids.has(id));
const line = (f: keyof typeof TARGET) => {
  const mine = rows.filter((r) => r.family === f);
  const by = (l: string) => mine.filter((r) => r.layer === l).length;
  return `| ${f} | ${TARGET[f]} | ${mine.length} | ${mine.filter((r) => r.status === 'PASS').length} | ${mine.filter((r) => r.status === 'FAIL').length} | ${by('server-stub-model')} | ${by('pure') + by('native-pure') + by('source')} | ${Math.max(0, TARGET[f] - mine.length)} |`;
};
writeFileSync(
  'docs/coach/evidence/cases-summary.md',
  [
    '# COACH-V2-1216 case coverage',
    '',
    'Written by `scripts/coach-v2-ledger-build.mts` from executed tests only. A target is not a pass. “Not run” is the distance to the target, not a list of generated rows.',
    'The server layer uses the real server actions, an isolated database and a stubbed model. It is not a live-model result.',
    '',
    '| Family | Target | Run | Pass | Fail | Server, stub model | Rules only | Not run |',
    '|---|---|---|---|---|---|---|---|',
    ...(order as (keyof typeof TARGET)[]).map(line),
    `| **Total** | 1000 | ${rows.length} | ${rows.filter((r) => r.status === 'PASS').length} | ${rows.filter((r) => r.status === 'FAIL').length} | ${rows.filter((r) => r.layer === 'server-stub-model').length} | ${rows.filter((r) => r.layer !== 'server-stub-model').length} | ${(order as (keyof typeof TARGET)[]).reduce((n, f) => n + Math.max(0, TARGET[f] - rows.filter((r) => r.family === f).length), 0)} |`,
    '',
    `Suites (exit code): ${SUITES.map((s) => `${s} ${exit[s]}`).join(' · ')}`,
    ...(seeds.length ? ['', `Seed cases: ${seeds.length - missing.length} of ${seeds.length} ran under their own id.`, '', ...missing.map((m) => `- Not run under its own id: ${m[0]} (${m.slice(1, -2).join(', ')})`)] : []),
  ].join('\n').trimEnd() + '\n'
);
console.log(`${rows.length} cases, ${rows.filter((r) => r.status === 'FAIL').length} failed, seeds missing ${missing.map((m) => m[0]).join(' ') || 'none'}`);
