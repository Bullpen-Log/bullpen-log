#!/usr/bin/env node
/**
 * 투구 드릴 목적·장비 선택 데이터 생성(MECH 후보 6ce496fc59, 2026-12-18 사용자 승인).
 *
 * 입력(로컬 전용, 저장소 밖 검수본): <dir>/candidate.json · ids.json · equipment.json. 기본 <dir> = .next/mech-qa
 * 출력: lib/mechanics/drill-selector-data.ts — 안정 ID 기준의 작은 타입 데이터. URL · 검수 메타데이터 · 옛 수행 방법은 싣지 않는다.
 *
 * 실행: node scripts/mechanics-selector-gen.mjs [dir] [--check]
 *   --check 는 쓰지 않고 지금 파일과 같은지만 본다(다르면 종료 1).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const args = process.argv.slice(2);
const check = args.includes('--check');
const dir = args.find((a) => !a.startsWith('--')) ?? '.next/mech-qa';
const OUT = 'lib/mechanics/drill-selector-data.ts';

const raw = (f) => readFileSync(join(dir, f), 'utf8');
const candidateText = raw('candidate.json');
const candidate = JSON.parse(candidateText);
const ids = JSON.parse(raw('ids.json'));
const equipment = JSON.parse(raw('equipment.json'));

const fail = (msg) => {
  console.error(`[mechanics-selector-gen] ${msg}`);
  process.exit(2);
};

if (!Array.isArray(candidate) || candidate.length !== 158) fail(`candidate 158개 기대, ${candidate.length}`);
if (!Array.isArray(ids) || ids.length !== 158) fail(`ids 158개 기대, ${ids.length}`);

/* 실제 드릴 제목 → 기록. 63번만 예전 제목(alias[0])으로 맞는다 */
const byTitle = new Map(ids.map((x) => [x.title, x]));
const used = new Set();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const records = candidate.map((d) => {
  const keys = d.n === 63 ? [d.alias?.[0]] : [d.title, d.match, ...(d.alias ?? [])];
  const live = keys.filter(Boolean).map((k) => byTitle.get(k)).find(Boolean);
  if (!live) fail(`#${d.n} ${d.title} 실제 드릴 없음`);
  if (used.has(live.id)) fail(`#${d.n} ${live.id} 중복 연결`);
  if (!UUID.test(live.id)) fail(`#${d.n} id 형식`);
  used.add(live.id);
  if (d.powerOK && !live.powerid) fail(`#${d.n} 파워 승인인데 파워 운동 ID 없음`);
  if (!d.powerOK && live.powerid) fail(`#${d.n} 파워 승인 밖인데 파워 운동 ID 있음`);
  for (const k of [...d.need, ...d.alt.flat()]) if (!(k in equipment)) fail(`#${d.n} 모르는 장비 ${k}`);
  const steps = d.methodOverride ?? d.steps ?? null;
  return {
    id: live.id,
    n: d.n,
    title: d.title,
    /* 실제 화면 제목과 승인 제목이 다를 때만(63) — 둘러보기 검색 · 시험용 */
    liveTitle: live.title !== d.title ? live.title : undefined,
    family: d.family,
    kind: d.kind,
    order: 0,
    stage: d.stage,
    level: d.level,
    goals: d.goals,
    facets: d.facet,
    tags: d.tags,
    mode: d.mode || undefined,
    release: d.release,
    need: d.need,
    alt: d.alt,
    drill: d.drillOK,
    deferred: d.status === '촬영 대기' || undefined,
    powerOnly: d.power === '파워 전용' || undefined,
    power: d.powerOK ? { id: live.powerid, title: d.n === 63 ? d.match : live.powertitle, liveTitle: d.n === 63 ? live.powertitle : undefined } : undefined,
    provisional: d.provisional === true || undefined,
    size: d.size || undefined,
    steps: steps ?? undefined,
    side: steps ? d.side : undefined,
  };
});

/* 같은 점수의 차례 — 후보 선택기와 같은 한국어 정렬(key)을 미리 셈해 기기 엔진의 정렬 차이를 없앤다 */
const sorted = [...candidate].sort((a, b) => a.key.localeCompare(b.key, 'ko'));
const orderOf = new Map(sorted.map((d, i) => [d.n, i]));
for (const r of records) r.order = orderOf.get(r.n);

const methodCount = records.filter((r) => r.steps).length;
if (methodCount !== 10) fail(`수행 방법 교정 10개 기대, ${methodCount}`);

const clean = (o) => JSON.parse(JSON.stringify(o));
const digest = createHash('sha256').update(candidateText).digest('hex');
const body = `/* eslint-disable */
// 생성 파일 — 손으로 고치지 않는다. scripts/mechanics-selector-gen.mjs 로 다시 만든다.
// 원본: 04 메커니즘 후보 6ce496fc59(2026-12-18 사용자 승인) · candidate.json sha256 ${digest.slice(0, 16)}
// 안정 ID(드릴 · 파워 운동) 기준. URL · 검수 메모 · 옛 수행 방법은 싣지 않는다.
import type { SelectorDrill } from '@/lib/mechanics/drill-selector';

export const SELECTOR_SOURCE = { candidate: '6ce496fc59', sha256: '${digest}' } as const;

export const SELECTOR_EQUIPMENT: Readonly<Record<string, string>> = ${JSON.stringify(equipment, null, 2)};

export const SELECTOR_DRILLS: readonly SelectorDrill[] = ${JSON.stringify(clean(records))};
`;

if (check) {
  let now = '';
  try {
    now = readFileSync(OUT, 'utf8');
  } catch {}
  if (now !== body) fail(`${OUT} 가 입력과 다릅니다`);
  console.log(`[mechanics-selector-gen] 같음 · ${records.length}개`);
} else {
  writeFileSync(OUT, body);
  console.log(`[mechanics-selector-gen] ${OUT} · ${records.length}개 · 파워 ${records.filter((r) => r.power).length} · 교정 방법 ${methodCount}`);
}
