/**
 * COACH-V2-1216 사례 장부 — 시험이 실제로 돌린 상황 하나에 한 줄. 손으로 '통과'를 적지 않는다: 줄은 scenario() 가 시험을 돌린 결과로만 생긴다.
 * COACH_V2_LEDGER=<폴더> 가 있으면 그 폴더에 <이름>.json 으로 남긴다(scripts/coach-v2-ledger-build.mts 가 모아 CSV 로).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type Family = 'NAV' | 'REC' | 'TRAIN' | 'CAL' | 'FACT' | 'MEM' | 'KNOW' | 'STYLE' | 'UI' | 'LOC' | 'PRIV' | 'ERR';
export type CaseRow = {
  id: string;
  family: Family;
  fixture: string;
  role?: string;
  locale?: 'ko' | 'en' | 'ja' | '-';
  trigger: string;
  expected: string;
  reads?: string;
  writes?: number;
  forbidden?: string;
};
export type CaseResult = CaseRow & { actual: string; status: 'PASS' | 'FAIL'; evidence: string; layer: string };
type Outcome = boolean | { ok: boolean; actual?: unknown };

export function makeLedger(suite: string, layer: 'pure' | 'server-stub-model' | 'native-pure' | 'source') {
  const rows: CaseResult[] = [];
  const seen = new Set<string>();
  let extra = 0;
  const failures: string[] = [];
  return {
    /** 상황 하나 — 같은 번호 · 같은 상황(고정물 · 말 · 기대)은 두 번 세지 않는다 */
    async scenario(row: CaseRow, run: () => Outcome | Promise<Outcome>) {
      const key = JSON.stringify([row.fixture, row.locale ?? '-', row.role ?? '-', row.trigger, row.expected]);
      if (seen.has(row.id) || seen.has(key)) throw new Error(`duplicate case ${row.id}: ${key}`);
      seen.add(row.id).add(key);
      let ok = false;
      let actual = '';
      try {
        const r = await run();
        ok = typeof r === 'boolean' ? r : r.ok;
        actual = typeof r === 'boolean' ? (ok ? 'as expected' : 'not as expected') : typeof r.actual === 'string' ? r.actual : JSON.stringify(r.actual ?? (ok ? 'as expected' : 'not as expected'));
      } catch (e) {
        actual = `threw ${e instanceof Error ? e.message.split('\n').filter(Boolean).pop() : String(e)}`;
      }
      rows.push({ ...row, actual: actual.slice(0, 400), status: ok ? 'PASS' : 'FAIL', evidence: `scripts/${suite}.mts#${row.id}`, layer });
      if (!ok) failures.push(`${row.id} ${row.trigger} → ${row.expected} | ${actual.slice(0, 300)}`);
    },
    /** 장부에 세지 않는 보조 확인 */
    check(ok: unknown, what: string) {
      if (ok) extra += 1;
      else failures.push(what);
    },
    finish(note: string): never {
      const dir = process.env.COACH_V2_LEDGER;
      if (dir) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, `${suite}.json`), JSON.stringify(rows, null, 1));
      }
      const pass = rows.filter((r) => r.status === 'PASS').length;
      for (const f of failures) console.error(`  ✗ ${f}`);
      console.log(`${suite}: ${pass}/${rows.length} cases, ${extra} extra checks, ${failures.length} failed (${note})`);
      process.exit(failures.length ? 1 : 0);
    },
  };
}
