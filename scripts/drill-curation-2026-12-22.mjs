#!/usr/bin/env node
/**
 * 드릴 선별(2026-12-22 김민) 뒤 단계 하나 옮기기 — '레그 리프트 드리프트 → 힌지'를 연결 → 기초로.
 *
 * 지지물을 짚는 같은 동작(기초)을 숨겨(lib/mechanics/hold.ts) 드롭의 기초 칸이 비었다. 남은 대표를 기초로 둔다.
 * 숨기기는 코드(hold.ts)로 한다 — 이 스크립트는 이 한 줄의 stage 만 바꾼다.
 *
 * 실행: npm run backup 뒤  node --env-file=.env scripts/drill-curation-2026-12-22.mjs [--apply | --restore]
 */
import pg from 'pg';

const TITLE = '레그 리프트 드리프트 → 힌지';
const mode = process.argv.includes('--apply') ? 'apply' : process.argv.includes('--restore') ? 'restore' : 'show';
const [from, to] = mode === 'restore' ? ['기초', '연결'] : ['연결', '기초'];

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  const { rows } = await db.query('SELECT id, title, stage FROM "MechanicsGuide" WHERE title = $1', [TITLE]);
  if (rows.length !== 1) throw new Error(`한 줄이어야 해요: ${rows.length}줄`);
  console.log('지금', rows[0]);
  if (mode !== 'show') {
    const r = await db.query('UPDATE "MechanicsGuide" SET stage = $1 WHERE id = $2 AND stage = $3', [to, rows[0].id, from]);
    console.log(`${from} → ${to} · ${r.rowCount}줄`);
  }
} finally {
  await db.end();
}
