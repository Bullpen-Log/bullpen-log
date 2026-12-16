/**
 * COACH-V2-5000-R2 — 5,000건 실행기가 '검토'로 남긴 183건을 번호마다 앱의 실제 규칙으로 다시 본다. 기대값은 바꾸지 않는다.
 * 쓰기: node --import ./scripts/native-test-register.mjs scripts/native-coach-v2-r2-reconcile.mts <실행기 cases.csv> → docs/coach/evidence/r2-by-id.csv
 * 실행기가 적은 입력(state)을 그대로 넣고, 선수가 실제로 받는 결과를 적는다. 한 건이라도 확인이 틀리면 종료 코드 1.
 */
import { readFileSync, writeFileSync } from 'node:fs';
const F = await import('@/lib/coach/facts');
const R = await import('@/lib/coach/pitch-ref');
const L = await import('@/lib/coach/lookback');
const E = await import('~/coach/chat-edges');
const csv = (text: string) => {
  const out: string[][] = [[]]; let cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { out.at(-1)!.push(cell); cell = ''; }
    else if (c === '\n') { out.at(-1)!.push(cell.replace(/\r$/, '')); cell = ''; out.push([]); }
    else cell += c;
  }
  return out.filter((r) => r.length > 1);
};
const [head, ...body] = csv(readFileSync(process.argv[2], 'utf8').replace(/^﻿/, ''));
const rows = body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))).filter((r) => r.verdict === 'REVIEW');
const out: string[][] = [['id', 'prompt', 'expected (unchanged)', 'runner result', 'what the athlete gets', 'class', 'checked']];
let bad = 0;
for (const r of rows) {
  const s = JSON.parse(r.state) as Record<string, never>;
  let got = '', kind = '', ok = false;
  if (r.family === 'PICK') {
    const { shown, now, query, focus } = s as unknown as { shown: Parameters<typeof R.resolvePitch>[0]; now: Parameters<typeof R.resolvePitch>[0]; query: Parameters<typeof R.resolvePitch>[1]; focus: string };
    const res = R.resolvePitch(now, query, shown.find((x) => x.id === focus) ?? null, shown.map((x) => ({ id: x.id, revision: R.revisionOf(x) })));
    const want = shown[(query.pick ?? 0) - 1];
    if (want) { ok = res.kind === 'one' && res.row.id === want.id && R.revisionOf(res.row) === R.revisionOf(want); got = 'the very record that was listed at that number, unchanged'; kind = 'kept: identity, not position'; }
    else { ok = res.kind === 'none'; got = 'asked again; nothing is opened or edited'; kind = 'same outcome, different label'; }
  } else if (r.family === 'SUM') {
    const { range, floor, filter } = s as unknown as { range: { from: string; to: string }; floor: string; filter: string | null };
    const t = F.totalsOf([], range, floor, filter);
    const text = F.totalsFacts(t).join('\n');
    ok = t.outside === true && /읽지 않았다/.test(text) && !/0구/.test(text); got = 'told the period is outside what the coach reads; no zero is reported'; kind = 'same outcome, no runner label';
  } else if (r.family === 'DATE') {
    const day = JSON.parse(r.actual) as string; const { today } = s as unknown as { today: string };
    ok = !L.withinLookback(day, today) && day < L.lookbackFloor(today); got = 'told that day is outside the readable year; no other record is used instead'; kind = 'same outcome: no answer from another record';
  } else if (r.family === 'CHAT') {
    /* 실행기는 세로 화면의 여백 값을 낮은 가로 창에 넣는다 — 앱은 그 높이에서 머리 · 여백을 접는다(chatChrome). 같은 크기 · 덧붙임 · 입력 높이로 앱의 셈을 그대로 */
    const { spec } = s as unknown as { spec: { areaH: number; accessoriesH: number; pillH: number } };
    const ch = E.chatChrome({ areaH: spec.areaH, fontScale: 1, homePad: 0 });
    const m = { areaH: spec.areaH, headerH: ch.tight ? ch.headerTop + 44 : 23 + 44, pillH: spec.pillH, bottomPad: ch.bottomPad, accessoriesH: spec.accessoriesH, feather: ch.feather, line: ch.line };
    const fit = E.composerFit(m, true);
    const e = E.chatEdges({ ...m, pillH: Math.min(spec.pillH, fit.inputMaxH), accessoriesH: Math.min(spec.accessoriesH, fit.notesMaxH), restGap: ch.restGap });
    const b = E.readableBand({ y: 0, viewport: spec.areaH - e.scrollBottom }, e);
    const lines = Math.floor((b.bottom - b.top) / ch.line);
    ok = (lines >= 2 || fit.fallback); got = lines >= 2 ? `${lines} lines stay readable` : 'the “read the answer” button is offered'; kind = 'fixed in R2; the runner still feeds portrait margins';
  }
  if (!ok) { bad += 1; console.error('✗', r.id, r.prompt, r.actual); }
  out.push([r.id, r.prompt, r.expected, r.actual, got, kind, ok ? 'yes' : 'NO']);
}
writeFileSync('docs/coach/evidence/r2-by-id.csv', out.map((x) => x.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n') + '\n');
const tally: Record<string, number> = {};
for (const x of out.slice(1)) tally[`${x[0].split('-')[0]}: ${x[5]}`] = (tally[`${x[0].split('-')[0]}: ${x[5]}`] ?? 0) + 1;
console.log(`${rows.length} ids, ${bad} unresolved`, tally);
process.exit(bad ? 1 : 0);
