/**
 * 비시즌 구속 훈련 16주 일정(VELO-16W-01)의 순수 검사 — DB · 서버 없음.
 *   node --import ./scripts/alias-register.mjs scripts/throwing-velo-selftest.mts
 * 승인된 설계 폴더가 있으면(VELO_DESIGN_DIR, 기본 외장 SSD 경로) 일자별진행표.csv 224줄 · 시즌별-신체훈련.csv 396줄과 글자까지 대조한다.
 * 날짜 경계(연말 · 월말 · 윤일 · 14주 일요일 → 15주 월요일 · 16주 끝), 하루 순서와 값의 출처, 두 역할 112일 전부 실행,
 * 접기 · 연속 투구 · 적응 보류 · 15주 재확인 · 휴식일 · 경기 연결 · 가중구 구성 · 웨이트 충돌, 자정 부분 기록, 같은 요청 · 오래된 화면,
 * 투구 기록 한 번, 예전 방식 run · 예전 세션 동작 막기.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  emptyThrowingState,
  finishVeloRun,
  openSession,
  readThrowingState,
  startPlan,
  throwingView,
  VELO_LEGACY_BLOCK,
  type ThrowingFold,
  type ThrowingState,
} from '@/lib/mechanics/throwing';
import { addDays } from '@/lib/mechanics/throwing-days';
import {
  GAME_CODES,
  HIGH_CODES,
  VELO_CODES,
  VELO_DAYS,
  VELO_ROLES,
  isMonday,
  veloCalendar,
  veloCodeOf,
  veloHighCount,
  veloStartChoices,
  veloStartError,
  type VeloRole,
} from '@/lib/mechanics/throwing-calendar';
import {
  VELO_DRILLS,
  VELO_SOURCE_LABEL,
  setInputs,
  veloDayPlan,
  veloItemsOf,
  type VeloDrill,
  type VeloItemPlan,
  type VeloSetPlan,
} from '@/lib/mechanics/throwing-velo-plan';
import { VELO_END, readVeloRun, veloStep, veloView, type VeloCtx, type VeloOp } from '@/lib/mechanics/throwing-velo';
import { VELO_STRENGTH_ROWS, lockedStrengthRows, parseStrengthAmount, strengthDates, strengthRowsFor } from '@/lib/mechanics/velocity-strength';
import { veloMediaRef, veloMediaView } from '@/lib/mechanics/velocity-media';
import { freshState, programStateJson, readProgramState } from '@/lib/mechanics/program';

let groups = 0;
const t = (name: string, fn: () => void) => {
  try {
    fn();
    groups++;
  } catch (e) {
    console.error('FAIL', name);
    throw e;
  }
};

/* ------------------------------- CSV ------------------------------- */

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  for (const line of text.replace(/^﻿/, '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const out: string[] = [];
    let cur = '',
      q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') {
        out.push(cur);
        cur = '';
      } else cur += ch;
    }
    out.push(cur);
    rows.push(out);
  }
  return rows;
}
const DESIGN = process.env.VELO_DESIGN_DIR ?? '/Volumes/Sinker Simulator/Work/ExternalWork/Projects/싱커-16주-투구설계-1223';
const haveDesign = existsSync(join(DESIGN, '일자별진행표.csv')) && existsSync(join(DESIGN, '시즌별-신체훈련.csv'));

t('일자별진행표 224줄 — 역할 · 일차 · 주차 · 요일 · 쪽 · 코드 · 이름 · 순서 · 기록 · 근거 쪽', () => {
  if (!haveDesign) return console.log(`(건너뜀) 설계 폴더 없음: ${DESIGN}`);
  const [head, ...rows] = parseCsv(readFileSync(join(DESIGN, '일자별진행표.csv'), 'utf8'));
  assert.deepEqual(head, ['역할', '일차', '주차', '요일', '일정표 쪽', '코드', '훈련', '수행 순서 설계', '기록', '동작 근거 쪽']);
  assert.equal(rows.length, 224);
  const start = '2026-12-28';
  for (const r of rows) {
    const role = VELO_ROLES.find((x) => x.csv === r[0])!.key;
    const n = Number(r[1]);
    const day = veloCalendar(role, start)[n - 1];
    assert.equal(day.n, n);
    assert.equal(String(day.week), r[2], `${r[0]} ${n} 주차`);
    assert.equal(day.weekdayLabel, r[3], `${r[0]} ${n} 요일`);
    assert.equal(String(day.page), r[4], `${r[0]} ${n} 쪽`);
    assert.equal(day.code, r[5], `${r[0]} ${n} 코드`);
    const def = VELO_CODES[day.code];
    assert.equal(def.title, r[6]);
    assert.equal(def.sequence, r[7]);
    assert.equal(def.record, r[8]);
    assert.equal(def.pages, r[9]);
  }
});

t('시즌별-신체훈련 396줄 — 같은 순서 · 같은 값(후보 · 영상 ID · 상태 칸은 쓰지 않는다)', () => {
  if (!haveDesign) return console.log(`(건너뜀) 설계 폴더 없음: ${DESIGN}`);
  const [head, ...rows] = parseCsv(readFileSync(join(DESIGN, '시즌별-신체훈련.csv'), 'utf8'));
  assert.equal(head.length, 14);
  assert.equal(rows.length, 396);
  assert.equal(VELO_STRENGTH_ROWS.length, 396);
  rows.forEach((r, i) => {
    const s = VELO_STRENGTH_ROWS[i];
    assert.equal(s.season === 'off' ? '비시즌' : '시즌 중', r[0], `row ${i}`);
    assert.deepEqual(
      [String(s.week), String(s.day), s.order, s.label, s.original, s.intensity, s.amount, String(s.restSec), s.review, String(s.page)],
      [r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[12], r[13]],
      `row ${i + 2}`
    );
  });
});

t('웨이트 표 — 216 · 180줄, 6주 · 주 3일, 잠금 5줄, 분량은 잠금 줄 말고 모두 읽힌다', () => {
  assert.equal(VELO_STRENGTH_ROWS.filter((r) => r.season === 'off').length, 216);
  assert.equal(VELO_STRENGTH_ROWS.filter((r) => r.season === 'in').length, 180);
  for (const season of ['off', 'in'] as const)
    for (let w = 1; w <= 6; w++) for (let d = 1; d <= 3; d++) assert.equal(strengthRowsFor(season, w, d).length, season === 'off' ? 12 : 10);
  assert.equal(lockedStrengthRows('off').length + lockedStrengthRows('in').length, 5);
  assert.deepEqual(lockedStrengthRows('off').map((r) => r.week), [4, 5]);
  assert.deepEqual(lockedStrengthRows('in').map((r) => r.week), [1, 2, 3]);
  for (const r of VELO_STRENGTH_ROWS) if (r.review !== '원문 단위 확인 전 잠금') assert.ok(parseStrengthAmount(r.amount), `amount ${r.key} ${r.amount}`);
  assert.deepEqual(parseStrengthAmount('2x5yds ea'), { sets: 2, low: 5, high: null, unit: 'yards', each: true });
  assert.deepEqual(parseStrengthAmount('3x4-6'), { sets: 3, low: 4, high: 6, unit: 'reps', each: false });
  assert.deepEqual(parseStrengthAmount('3x10seconds ea'), { sets: 3, low: 10, high: null, unit: 'seconds', each: true });
  assert.equal(parseStrengthAmount('3x10yea'), null);
});

/* ------------------------------- 달력 ------------------------------- */

t('일정표 — 1~14주 두 역할 같음, 15~16주 분기, 고강도 주 2회 상한 · 10주 0회, 14주 일요일 → 15주 월요일', () => {
  for (let n = 1; n <= 98; n++) assert.equal(veloCodeOf('starter', n), veloCodeOf('reliever', n));
  for (const role of ['starter', 'reliever'] as const) {
    for (let w = 1; w <= 16; w++) assert.ok(veloHighCount(role, w) <= 2, `${role} ${w}주 고강도`);
    assert.equal(veloHighCount(role, 10), 0);
    for (let w = 1; w <= 16; w++) {
      const games = Array.from({ length: 7 }, (_, d) => veloCodeOf(role, (w - 1) * 7 + d + 1)).filter((c) => GAME_CODES.has(c));
      assert.ok(games.length <= 2);
    }
  }
  assert.equal(veloCodeOf('starter', 98), 'O');
  assert.equal(veloCodeOf('starter', 99), 'N');
  assert.equal(veloCodeOf('reliever', 99), 'T');
  assert.equal(veloCodeOf('starter', 112), 'R');
  assert.throws(() => veloCodeOf('starter', 0));
  assert.throws(() => veloCodeOf('starter', 113));
});

t('날짜 경계 — 연말 · 월말 · 윤일 · 마지막 날, 시작 월요일 고르기', () => {
  const cal = veloCalendar('starter', '2026-12-28');
  assert.equal(cal[3].date, '2026-12-31');
  assert.equal(cal[4].date, '2027-01-01');
  assert.equal(cal[97].date, addDays('2026-12-28', 97));
  assert.equal(cal[97].weekdayLabel, '일');
  assert.equal(cal[98].weekdayLabel, '월');
  assert.equal(cal[111].date, '2027-04-18');
  assert.ok(isMonday('2027-01-25'));
  assert.equal(veloCalendar('reliever', '2027-01-25')[7].date, '2027-02-01');
  assert.equal(veloCalendar('starter', '2028-02-14')[15].date, '2028-02-29');
  assert.deepEqual(veloStartChoices('2026-12-23', 3), ['2026-12-28', '2027-01-04', '2027-01-11']);
  assert.deepEqual(veloStartChoices('2026-12-28', 2), ['2026-12-28', '2027-01-04']);
  assert.equal(veloStartError('2026-12-28', '2026-12-23'), null);
  assert.match(veloStartError('2026-12-29', '2026-12-23')!, /월요일/);
  assert.match(veloStartError('2026-12-21', '2026-12-23')!, /그 뒤/);
  assert.match(veloStartError('2027-03-01', '2026-12-23')!, /8주/);
  assert.match(veloStartError('2026-02-30', '2026-12-23')!, /월요일/);
});

/* ------------------------------- 하루 순서 ------------------------------- */

const DRILL_KEYS = VELO_DRILLS.map((d) => d.key);
const PAIRS: [VeloDrill, VeloDrill][] = DRILL_KEYS.flatMap((a) => DRILL_KEYS.filter((b) => b !== a).map((b) => [a, b] as [VeloDrill, VeloDrill]));
const basePlan = (role: VeloRole, drills: [VeloDrill, VeloDrill] = ['step-back', 'drop-step']) => ({
  role,
  startOn: '2026-12-28',
  drills,
  rollIn: null,
  hybridB: null,
  strength: null,
  hand: 'R' as const,
});

t('모든 역할 · 일차 · 드릴 조합 · 롤인 색 · 가중구 구성 — 순서가 만들어지고 id 가 겹치지 않는다', () => {
  let count = 0;
  for (const role of ['starter', 'reliever'] as const)
    for (const drills of PAIRS)
      for (const rollIn of [null, 'green-blue', 'blue-red'] as const)
        for (let n = 1; n <= VELO_DAYS; n++)
          for (const form of [null, 'short', 'long'] as const) {
            const p = veloDayPlan({ ...basePlan(role, drills), rollIn }, n, { form });
            const items = veloItemsOf(p);
            assert.equal(new Set(items.map((i) => i.id)).size, items.length);
            for (const it of items) {
              assert.equal(new Set(it.sets.map((s) => s.key)).size, it.sets.length);
              for (const v of [...it.values.map((x) => x.value), ...it.sets.map((s) => s.target)]) assert.ok(v.source in VELO_SOURCE_LABEL);
              if (it.counts) assert.ok(it.throwing, `${it.id} counts but not throwing`);
            }
            count++;
          }
  assert.equal(count, 2 * PAIRS.length * 3 * VELO_DAYS * 3);
});

t('코드별 순서 — 휴식은 비어 있고 · 무투구는 던지지 않고 · 경기는 경기 칸만 · 고강도 · 하이브리드 원문 값', () => {
  const p = (n: number, role: VeloRole = 'starter', extra = {}) => veloDayPlan({ ...basePlan(role), ...extra }, n);
  assert.equal(p(7).blocks.length, 0);
  assert.equal(p(7).equipment.length, 0);
  const nt = p(99);
  assert.equal(nt.code, 'N');
  assert.ok(veloItemsOf(nt).every((i) => !i.throwing && !i.counts));
  assert.ok(!veloItemsOf(nt).some((i) => i.id === 'cool.upward-toss'));
  assert.ok(veloItemsOf(nt).some((i) => i.id === 'prep.stretch') && veloItemsOf(nt).some((i) => i.id === 'prep.shoulder-tube'));
  const g = p(104);
  assert.equal(g.code, 'G');
  assert.deepEqual(g.blocks.map((b) => b.key), ['game']);
  assert.equal(p(100, 'reliever').code, 'I');
  /* 회복 */
  const r = p(1);
  assert.deepEqual(veloItemsOf(r).filter((i) => i.block === 'main').map((i) => i.id), ['main.reverse', 'main.pivot', 'main.catch']);
  assert.deepEqual(veloItemsOf(r).find((i) => i.id === 'main.reverse')!.sets.map((s) => s.ball), ['분홍', '녹색']);
  assert.ok(!veloItemsOf(r).some((i) => i.id === 'main.extension' || i.id === 'main.compression'));
  assert.equal(veloItemsOf(p(99, 'reliever')).some((i) => i.id === 'main.short-box'), true);
  /* 하이브리드 B — 강도는 자동으로 정하지 않는다 */
  const b = p(2);
  const ext = veloItemsOf(b).find((i) => i.id === 'main.extension')!;
  assert.deepEqual(ext.sets.map((s) => s.ball), ['11oz', '9oz', '7oz', '5oz']);
  assert.equal(ext.values.find((v) => v.label === '강도')!.value.source, 'unset');
  assert.ok(veloItemsOf(b).some((i) => i.id === 'main.return'));
  assert.ok(!veloItemsOf(b).some((i) => i.id === 'main.compression'));
  assert.equal(veloItemsOf(p(2, 'starter', { hybridB: '60-70' })).find((i) => i.id === 'main.extension')!.values.find((v) => v.label === '강도')!.value.source, 'coach');
  /* 하이브리드 A */
  const a = p(11);
  assert.equal(a.code, 'A');
  assert.ok(veloItemsOf(a).some((i) => i.id === 'main.compression'));
  assert.ok(!veloItemsOf(a).some((i) => i.id === 'main.return'));
  /* 제구 결합 */
  assert.equal(p(74).code, 'C');
  assert.ok(veloItemsOf(p(74)).some((i) => i.id === 'main.command'));
  /* 플라이오 구속 — 색 순서(16쪽) · 개인 드릴 두 개와 워킹만 */
  const pv = veloDayPlan({ ...basePlan('starter', ['step-back', 'janitor']) }, 37);
  assert.equal(pv.code, 'P');
  assert.deepEqual(veloItemsOf(pv).filter((i) => i.block === 'main').map((i) => i.id), ['main.drill1', 'main.drill2', 'main.walking']);
  assert.deepEqual(veloItemsOf(pv).find((i) => i.id === 'main.drill1')!.sets.map((s) => s.ball), ['파랑', '빨강']);
  assert.deepEqual(veloItemsOf(pv).find((i) => i.id === 'main.drill2')!.sets.map((s) => s.ball), ['파랑', '빨강', '노랑', '회색']);
  assert.deepEqual(veloItemsOf(pv).find((i) => i.id === 'main.walking')!.sets.map((s) => s.ball), ['파랑', '빨강', '노랑', '회색']);
  const roll = veloDayPlan({ ...basePlan('starter', ['roll-in', 'rocker']), rollIn: 'green-blue' }, 37);
  assert.deepEqual(veloItemsOf(roll).find((i) => i.id === 'main.drill1')!.sets.map((s) => s.ball), ['녹색', '파랑']);
  const rollUnset = veloDayPlan({ ...basePlan('starter', ['roll-in', 'rocker']) }, 37);
  assert.equal(veloItemsOf(rollUnset).find((i) => i.id === 'main.drill1')!.values[0].value.source, 'unset');
  /* 가중구 — 전체 5 → 6 → 7 → 5 → 4 → 3 (가운데 5oz 는 따로), 짧은 5 · 6 · 4, 고르기 전에는 투구 칸이 비고 코치 지정 필요 */
  const w = (form: 'short' | 'long' | null) => veloItemsOf(veloDayPlan(basePlan('starter'), 34, { form })).find((i) => i.id === 'main.wb-mound')!;
  assert.deepEqual(w('long').sets.map((s) => s.ball), ['5oz', '6oz', '7oz', '5oz', '4oz', '3oz']);
  assert.deepEqual(w('short').sets.map((s) => s.ball), ['5oz', '6oz', '4oz']);
  assert.equal(w('short').sets[0].target.source, 'unset');
  assert.equal(w(null).sets.length, 0);
  assert.ok(w(null).needsCoach);
  /* 일반구 마운드 — 3세트 × 5회 · 약 1분(8 · 9주 화요일 = 51 · 58일차) */
  const m = veloItemsOf(p(51)).find((i) => i.id === 'main.mound-velo')!;
  assert.equal(p(51).code, 'M');
  assert.equal(p(58).code, 'M');
  assert.equal(p(50).code, 'R');
  assert.equal(m.sets.length, 3);
  assert.equal(m.restSec, 60);
  /* 코치 지정 과제 — 구종 설계(11주 토)는 목표를 먼저 */
  assert.equal(p(76).code, 'U');
  assert.ok(veloItemsOf(p(76)).find((i) => i.id === 'main.task')!.needsCoach);
  assert.ok(veloItemsOf(p(76)).find((i) => i.id === 'plyo.prep')!.needsCoach);
  /* 공통 준비 10쪽 · 마무리 14쪽 */
  assert.deepEqual(r.blocks.map((x) => x.key), ['prep', 'main', 'cooldown']);
  assert.equal(r.blocks[0].items.length, 10);
  assert.equal(r.blocks[2].items.length, 8);
  assert.deepEqual(veloItemsOf(r).find((i) => i.id === 'cool.upward-toss')!.sets.length, 2);
  /* 왼손 */
  assert.ok(veloDayPlan({ ...basePlan('starter'), hand: 'L' }, 1).handNote);
});

t('웨이트 — 두 시즌 396줄을 모두 날짜에 펴고, 잠긴 줄은 코치 값이 있어야 열린다', () => {
  const seen = new Set<string>();
  for (const season of ['off', 'in'] as const) {
    const coachValues = Object.fromEntries(lockedStrengthRows(season).map((r) => [r.key, '2세트 × 4회']));
    const plan = { season, startOn: '2026-12-28', weekdays: [1, 3, 5] as [number, number, number], coachValues, confirmedAt: 'x' };
    const dates = strengthDates(plan);
    assert.equal(dates.length, 18);
    for (const d of dates) {
      const n = Math.round((Date.parse(d.date) - Date.parse('2026-12-28')) / 86_400_000) + 1;
      const dp = veloDayPlan({ ...basePlan('starter'), strength: plan }, n);
      assert.deepEqual(dp.strength, { week: d.week, day: d.day });
      const items = veloItemsOf(dp).filter((i) => i.block === 'strength');
      const rows = strengthRowsFor(season, d.week, d.day);
      /* 표의 순서 그대로 — 묶음 칸 안에서 운동이 처음 나오는 차례도 표와 같다 */
      assert.deepEqual(items.flatMap((i) => [...new Set(i.sets.map((s) => s.media))]), rows.map((r) => r.label));
      for (const it of items) {
        assert.equal(it.locked, null);
        assert.ok(it.sets.every((s) => !s.locked));
        /* 묶음(A1 · A2)은 세트를 번갈아: 1세트의 두 운동이 2세트보다 먼저 */
        const order = it.sets.map((s) => Number(/-s(\d+)/.exec(s.key)![1]));
        assert.deepEqual(order, [...order].sort((a, b) => a - b), `${it.id} interleaved`);
        /* 좌우는 따로 적고 휴식은 그 세트의 마지막 쪽 뒤에만 */
        for (const s of it.sets) if (s.key.endsWith('l')) assert.equal(s.restSec, null, `${it.id} ${s.key}`);
        for (const s of it.sets) if (!s.key.endsWith('l')) assert.ok(typeof s.restSec === 'number' && s.restSec > 0);
      }
      const pairs = items.filter((i) => i.id.length === 5 && /str\.[A-D]$/.test(i.id));
      for (const pr of pairs) assert.match(pr.how, /번갈아/);
      for (const r of rows) seen.add(r.key);
    }
    const lockedPlan = { ...plan, coachValues: {} };
    const lockedItems = dates.flatMap((d) => {
      const n = Math.round((Date.parse(d.date) - Date.parse('2026-12-28')) / 86_400_000) + 1;
      return veloItemsOf(veloDayPlan({ ...basePlan('starter'), strength: lockedPlan }, n)).filter((i) => i.locked || i.sets.some((s) => s.locked));
    });
    assert.equal(lockedItems.length, lockedStrengthRows(season).length);
  }
  assert.equal(seen.size, 396);
});

t('시범 영상 — 검수 목록의 정확한 열쇠만, 없으면 시범 확인 필요, 숨김 · 영상 없음도 확인 필요', () => {
  const map = { '리버스 스로우': { id: 'g-1', kind: 'drill' as const }, '밴드 풀 어파트': { id: 'e-1', kind: 'exercise' as const } };
  assert.deepEqual(veloMediaRef(null, map), { status: 'none' });
  assert.deepEqual(veloMediaRef('리버스 스로우', map), { status: 'reviewed', id: 'g-1', kind: 'drill' });
  assert.deepEqual(veloMediaRef('리버스스로우', map), { status: 'pending' });
  assert.deepEqual(veloMediaRef('toString', map), { status: 'pending' });
  /* 검수 목록은 GPT04 가 채운다 — 실제 목록이 비었다고 가정하지 않고 빈 목록을 직접 넘긴다 */
  assert.deepEqual(veloMediaRef('리버스 스로우', {}), { status: 'pending' }, 'empty reviewed map → pending');
  const lib = {
    exercises: [{ id: 'e-1', title: '풀 어파트', videoPath: 'library/a.mp4', referenceVideoId: null, aspectRatio: 1 }],
    guides: [{ id: 'g-1', title: '리버스', videoPath: null, referenceVideoId: null, aspectRatio: null }],
  };
  assert.equal(veloMediaView('밴드 풀 어파트', lib, map).status, 'ready');
  assert.equal(veloMediaView('리버스 스로우', lib, map).status, 'pending', 'no video → pending, never another clip');
  assert.equal(veloMediaView('리버스 스로우', { exercises: lib.exercises, guides: [] }, map).status, 'pending');
  assert.equal(veloMediaView(null, lib, map).status, 'none');
  /* 모든 날의 시범 열쇠는 글자 그대로의 이름이다(대신할 영상을 찾지 않는다) */
  for (let n = 1; n <= VELO_DAYS; n++) for (const it of veloItemsOf(veloDayPlan(basePlan('starter'), n))) if (it.media) assert.ok(it.media.trim() === it.media && it.media.length > 0);
});

/* ------------------------------- 상태 ------------------------------- */

const RUN = 'velo-run-0001';
const START = '2026-12-28';
const dk = (n: number) => addDays(START, n - 1);
const NO_FOLD: ThrowingFold = null;
const PAIN: ThrowingFold = { because: 'pain', reason: '오늘 어깨 통증' };
const ctxOf = (n: number, extra: Partial<VeloCtx> = {}): VeloCtx => ({
  today: dk(n),
  now: `${dk(n)}T03:00:00.000Z`,
  gate: null,
  fold: NO_FOLD,
  hand: 'R',
  logIdOf: (d) => `log-${d}`,
  ...extra,
});
let rseq = 0;
const rid = () => `rid-${String(++rseq).padStart(6, '0')}`;
const tok = (n: number) => `day-${String(n).padStart(6, '0')}`;
type R = ReturnType<typeof veloStep>;
const ok = (r: R) => {
  assert.ok(!('error' in r), `expected ok, got ${JSON.stringify(r)}`);
  return r as Exclude<R, { error: string }>;
};
const bad = (r: R, re?: RegExp, code?: string) => {
  assert.ok('error' in r, `expected error, got ok`);
  if (re) assert.match(r.error, re);
  if (code) assert.equal(r.code, code);
  return r;
};
const step = (s: ThrowingState, op: VeloOp, c: VeloCtx, rev: number | null = null, r = rid()) => veloStep(s, { runId: RUN, rid: r, rev, ...op }, c);

function started(o: Record<string, unknown> = {}, today = '2026-12-23'): ThrowingState {
  const r = startPlan(emptyThrowingState(), {
    runId: RUN,
    programId: 'offseason-velocity',
    variant: null,
    anchor: null,
    confirmations: ['coach', 'equipment'],
    expectedRunId: null,
    today,
    age: 25,
    velo: { role: 'starter', startOn: START, drills: ['step-back', 'drop-step'], rollIn: null, hybridB: null, confirms: ['ready', 'rehab', 'drills'], ...o },
    now: `${today}T03:00:00.000Z`,
  });
  assert.ok(!('error' in r), JSON.stringify(r));
  return (r as { state: ThrowingState }).state;
}
const valuesFor = (it: VeloItemPlan, set: VeloSetPlan = it.sets[0]) => {
  const inputs = set ? setInputs(it, set) : it.inputs;
  return { reps: inputs.includes('reps') ? 5 : null, yards: inputs.includes('yards') ? 10 : null, seconds: inputs.includes('seconds') ? 30 : null };
};

/** 하루를 끝까지 — 순서대로 세트 · 다음 · 마침 */
function doDay(s: ThrowingState, n: number, c: VeloCtx, o: { form?: 'short' | 'long'; appeared?: boolean } = {}): { state: ThrowingState; logs: number } {
  s = ok(step(s, { op: 'open', n, token: tok(n) }, c)).state;
  const v = veloView(s, c)!;
  const token = v.day!.token;
  if (v.day!.blocked.consecutive) s = ok(step(s, { op: 'consecutive', token }, c)).state;
  /* 시작 때 하이브리드 강도를 정하지 않았으면 첫 하이브리드 날에 코치가 정한다 */
  if (v.day!.blocked.hybrid) s = ok(step(s, { op: 'hybridB', value: '70-80', coach: true }, c)).state;
  if (v.day!.plan.load === 'game')
    s = ok(step(s, { op: 'game', token, appeared: o.appeared ?? false, log: o.appeared ? { id: `game-${n}`, pitches: 70, type: '경기' } : null }, c)).state;
  /* 구성을 고르면 가중구 칸이 생기므로 매 동작마다 순서를 다시 읽는다 */
  for (let idx = 0; ; idx++) {
    const items = veloItemsOf(veloView(s, c)!.day!.plan);
    if (idx >= items.length) break;
    const it = items[idx];
    if (it.id === 'main.wb-config') s = ok(step(s, { op: 'form', token, form: o.form ?? 'long' }, c)).state;
    else {
      if (it.needsCoach) s = ok(step(s, { op: 'coach', token, item: it.id, text: '코치 지정 내용' }, c)).state;
      for (const set of it.sets) s = ok(step(s, { op: 'record', token, item: it.id, set: set.key, values: valuesFor(it, set) }, c)).state;
    }
    s = ok(step(s, { op: 'advance', token, from: it.id }, c)).state;
  }
  const r = ok(step(s, { op: 'finish', token, effort: 60, link: null }, c));
  return { state: r.state, logs: r.logs.length };
}

t('시작 — 역할 · 월요일 · 서로 다른 드릴 두 개 · 롤인 색 · 확인 항목 · 성인 · 코치 · 장비', () => {
  const base = {
    runId: RUN,
    programId: 'offseason-velocity',
    variant: null,
    anchor: null,
    confirmations: ['coach', 'equipment'],
    expectedRunId: null,
    today: '2026-12-23',
    age: 25 as number | null,
    now: '2026-12-23T03:00:00.000Z',
  };
  const velo = { role: 'starter', startOn: START, drills: ['step-back', 'drop-step'], rollIn: null, hybridB: null, confirms: ['ready', 'rehab', 'drills'] };
  const e = (patch: object, v: object = {}) => startPlan(emptyThrowingState(), { ...base, ...patch, velo: { ...velo, ...v } });
  assert.match((e({}, { role: 'x' }) as { error: string }).error, /역할/);
  assert.match((e({}, { startOn: '2026-12-29' }) as { error: string }).error, /월요일/);
  assert.match((e({}, { drills: ['step-back', 'step-back'] }) as { error: string }).error, /서로 다른/);
  assert.match((e({}, { drills: ['roll-in', 'rocker'] }) as { error: string }).error, /롤인/);
  assert.ok(!('error' in e({}, { drills: ['roll-in', 'rocker'], rollIn: 'blue-red' })));
  assert.match((e({}, { confirms: ['ready'] }) as { error: string }).error, /확인 항목/);
  assert.match((e({ confirmations: ['coach'] }) as { error: string }).error, /확인 항목/);
  assert.match((e({ age: 17 }) as { error: string }).error, /18세/);
  assert.match((e({ age: null }) as { error: string }).error, /생년월일/);
  assert.match((startPlan(emptyThrowingState(), { ...base, programId: 'weighted-ball-intro', velo }) as { error: string }).error, /비시즌 구속 훈련/);
  /* 저장 → 다시 읽기 그대로, 같은 runId 다시 보내기는 already */
  const s = started();
  const round = readThrowingState(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(round, s);
  const back = readProgramState(programStateJson({ ...freshState(null), throwing: s })).throwing!;
  assert.deepEqual(back.run!.velo, s.run!.velo);
  assert.equal((startPlan(s, { ...base, velo }) as { already?: true }).already, true);
  assert.equal(readVeloRun({ ...s.run!.velo, drills: ['x', 'y'] }), null);
});

t('예전 방식 · 예전 앱 — 새 일정 run 은 예전 세션을 막고, 예전 run 은 새 동작을 받지 않는다', () => {
  const s = started();
  const o = openSession(s, { runId: RUN, stepKey: 'adapt', token: 'tok-legacy-01', today: dk(1), now: 'x', age: 25, fold: null, guided: true });
  assert.ok('error' in o && o.error === VELO_LEGACY_BLOCK);
  const lv = throwingView(s, { today: dk(1), age: 25, fold: null });
  assert.equal(lv.active!.blocked, VELO_LEGACY_BLOCK);
  assert.equal(lv.active!.today, null);
  const legacy = startPlan(emptyThrowingState(), {
    runId: 'legacy-run-01',
    programId: 'offseason-velocity',
    variant: null,
    anchor: null,
    confirmations: ['coach', 'equipment'],
    expectedRunId: null,
    today: dk(1),
    age: 25,
  });
  assert.ok(!('error' in legacy));
  const ls = (legacy as { state: ThrowingState }).state;
  assert.equal(ls.run!.velo, undefined);
  bad(veloStep(ls, { runId: 'legacy-run-01', rid: rid(), rev: null, op: 'open', n: 1, token: tok(1) }, ctxOf(1)), /변경/, 'stale');
});

t('하루 진행 — 순서 · 앞서 적기 막기 · 다음 · 같은 요청 · 오래된 화면 · 마침에 강도 · 투구 기록 한 번', () => {
  let s = started();
  const c = ctxOf(1);
  bad(step(s, { op: 'open', n: 2, token: tok(2) }, c), /오늘 일정만/);
  s = ok(step(s, { op: 'open', n: 1, token: tok(1) }, c)).state;
  const rev = s.run!.velo!.rev;
  /* 다른 기기 — 다른 토큰으로 열면 그 토큰을 돌려주고 쓰지 않는다 */
  const again = ok(step(s, { op: 'open', n: 1, token: 'other-dev-01' }, c));
  assert.equal(again.token, tok(1));
  assert.equal(again.state, s);
  const items = veloItemsOf(veloView(s, c)!.day!.plan);
  bad(step(s, { op: 'record', token: tok(1), item: items[2].id, set: 's1', values: { reps: 10 } }, c), /지금 동작/, 'order');
  bad(step(s, { op: 'advance', token: tok(1), from: items[0].id }, c), /세트/, 'order');
  bad(step(s, { op: 'record', token: tok(1), item: items[0].id, set: 's1', values: { reps: null } }, c), /횟수/);
  bad(step(s, { op: 'record', token: tok(1), item: items[0].id, set: 's1', values: { reps: 5.5 } }, c), /확인/);
  const same = rid();
  const r1 = ok(step(s, { op: 'record', token: tok(1), item: items[0].id, set: 's1', values: { reps: 10 } }, c, rev, same));
  const r2 = ok(step(r1.state, { op: 'record', token: tok(1), item: items[0].id, set: 's1', values: { reps: 10 } }, c, rev, same));
  assert.equal(r2.already, true);
  assert.equal(r2.state, r1.state);
  bad(step(r1.state, { op: 'advance', token: tok(1), from: items[0].id }, c, rev), /다른 기기/, 'stale');
  s = ok(step(r1.state, { op: 'advance', token: tok(1), from: items[0].id }, c, r1.state.run!.velo!.rev)).state;
  bad(step(s, { op: 'finish', token: tok(1), effort: 60, link: null }, c), /남은 동작/, 'order');
  /* 나머지 */
  for (const it of items.slice(1)) {
    for (const set of it.sets) s = ok(step(s, { op: 'record', token: tok(1), item: it.id, set: set.key, values: valuesFor(it, set) }, c)).state;
    s = ok(step(s, { op: 'advance', token: tok(1), from: it.id }, c)).state;
  }
  assert.equal(s.run!.velo!.days[0].pos, VELO_END);
  const v = veloView(s, c)!;
  assert.equal(v.card.action, 'resume');
  assert.equal(v.card.step!.at, items.length);
  bad(step(s, { op: 'finish', token: tok(1), effort: null, link: null }, c), /강도/, 'order');
  bad(step(s, { op: 'finish', token: tok(1), effort: 62, link: null }, c), /강도/);
  const fin = ok(step(s, { op: 'finish', token: tok(1), effort: 55, link: null }, c));
  assert.equal(fin.logs.length, 1);
  assert.equal(fin.logs[0].id, 'log-1');
  const day1 = fin.state.run!.velo!.days[0];
  assert.equal(day1.status, 'done');
  assert.equal(day1.throws, 25, 'reverse 2 colors + pivot 2 colors + catch, 5 each');
  assert.deepEqual(day1.log, { id: 'log-1', kind: 'own', pitches: 25 });
  assert.equal(fin.state.history.at(-1)!.load, 'arm');
  bad(step(fin.state, { op: 'finish', token: tok(1), effort: 55, link: null }, c), /이미 마친/);
  bad(step(fin.state, { op: 'open', n: 1, token: tok(1) }, c), /마쳤습니다/);
  assert.equal(veloView(fin.state, c)!.card.action, 'done');
});

t('접는 날 · 연속 투구 — 던지는 동작만 막고, 코치 확인은 그날만, 접기는 확인을 이긴다', () => {
  /* 2일차는 하이브리드 날(B) — 강도는 시작 때 코치가 정한 것으로(정하지 않은 경우는 '13:56 반영'에서 본다) */
  let s = doDay(started({ hybridB: '70-80' }), 1, ctxOf(1)).state;
  const c2 = ctxOf(2);
  s = ok(step(s, { op: 'open', n: 2, token: tok(2) }, c2)).state;
  const v = veloView(s, c2)!;
  assert.ok(v.day!.blocked.consecutive);
  /* 준비(밴드)는 된다 */
  for (const it of veloItemsOf(v.day!.plan).filter((i) => i.block === 'prep')) {
    s = ok(step(s, { op: 'record', token: tok(2), item: it.id, set: 's1', values: { reps: 10 } }, c2)).state;
    s = ok(step(s, { op: 'advance', token: tok(2), from: it.id }, c2)).state;
  }
  bad(step(s, { op: 'record', token: tok(2), item: 'main.reverse', set: 'c1', values: { reps: 5 } }, c2), /연속 투구/, 'gate');
  bad(step(s, { op: 'consecutive', token: tok(2) }, { ...c2, fold: PAIN }), /어깨/, 'fold');
  s = ok(step(s, { op: 'consecutive', token: tok(2) }, c2)).state;
  s = ok(step(s, { op: 'record', token: tok(2), item: 'main.reverse', set: 'c1', values: { reps: 5 } }, c2)).state;
  bad(step(s, { op: 'record', token: tok(2), item: 'main.reverse', set: 'c2', values: { reps: 5 } }, { ...c2, fold: PAIN }), /어깨/, 'fold');
  /* 제한이 생기면 던지기 · 건너뛰기 · 다음 동작은 막고 멈춤만 — 통증은 건너뛰기 까닭이 아니다. 이미 던진 5구는 남는다 */
  bad(step(s, { op: 'skip', token: tok(2), item: 'main.reverse', why: 'pain' as never }, c2), /멈춤/, 'order');
  bad(step(s, { op: 'skip', token: tok(2), item: 'main.reverse', why: 'time' }, { ...c2, fold: PAIN }), /어깨/, 'fold');
  bad(step(s, { op: 'advance', token: tok(2), from: 'main.reverse' }, { ...c2, fold: PAIN }), /어깨/, 'fold');
  /* 던진 날은 강도 없이 멈출 수 없다(고강도 날의 부하가 빠지지 않게) */
  bad(step(s, { op: 'stop', token: tok(2), why: 'pain', effort: null }, { ...c2, fold: PAIN }), /체감 강도/, 'order');
  const stopped = ok(step(s, { op: 'stop', token: tok(2), why: 'pain', effort: 50 }, { ...c2, fold: PAIN }));
  const d2 = stopped.state.run!.velo!.days.find((d) => d.n === 2)!;
  assert.equal(d2.status, 'stopped');
  assert.equal(d2.throws, 5);
  assert.equal(stopped.logs.length, 1);
  assert.deepEqual([stopped.logs[0].throws, stopped.logs[0].effort], [5, 50]);
  assert.equal(veloView(stopped.state, ctxOf(3))!.progress.done, 1);
  assert.equal(veloView(stopped.state, ctxOf(3))!.progress.stopped, 1);
  /* 다음 날(3일차) — 2일차에 던졌으니 다시 확인이 필요하다 */
  const s3 = ok(step(stopped.state, { op: 'open', n: 3, token: tok(3) }, ctxOf(3))).state;
  assert.ok(veloView(s3, ctxOf(3))!.day!.blocked.consecutive);
  assert.equal(s3.run!.velo!.days.find((d) => d.n === 3)!.consecutiveOk, null);
});

t('자정 — 안 마친 날은 다음 쓰기 때 부분 기록(세트 강도로 투구 기록 한 번), 지난날은 이어 하지 않는다', () => {
  let s = started();
  s = ok(step(s, { op: 'open', n: 1, token: tok(1) }, ctxOf(1))).state;
  for (const it of veloItemsOf(veloView(s, ctxOf(1))!.day!.plan).slice(0, 10)) {
    s = ok(step(s, { op: 'record', token: tok(1), item: it.id, set: 's1', values: { reps: 10 } }, ctxOf(1))).state;
    s = ok(step(s, { op: 'advance', token: tok(1), from: it.id }, ctxOf(1))).state;
  }
  s = ok(step(s, { op: 'record', token: tok(1), item: 'main.reverse', set: 'c1', values: { reps: 6, effort: 55 } }, ctxOf(1))).state;
  /* 다음 날 화면은 부분 기록으로 보인다(쓰지 않음) */
  const v2 = veloView(s, ctxOf(2))!;
  assert.equal(v2.calendar[0].status, 'partial');
  assert.equal(v2.day, null);
  bad(step(s, { op: 'record', token: tok(1), item: 'main.reverse', set: 'c2', values: { reps: 5 } }, ctxOf(2)), /어제/, 'stale');
  const r = ok(step(s, { op: 'open', n: 2, token: tok(2) }, ctxOf(2)));
  assert.equal(r.logs.length, 1);
  assert.deepEqual([r.logs[0].n, r.logs[0].on, r.logs[0].throws, r.logs[0].effort], [1, dk(1), 6, 55]);
  const d1 = r.state.run!.velo!.days[0];
  assert.equal(d1.status, 'partial');
  assert.equal(r.state.history.filter((e) => e.id === tok(1)).length, 1);
  /* 다시 쓰기에 다시 닫지 않는다 */
  const again = ok(step(r.state, { op: 'consecutive', token: tok(2) }, ctxOf(2)));
  assert.equal(again.logs.length, 0);
});

t('휴식일 · 경기 · 가중구 구성 · 연결 기록 다시 쓰지 않기', () => {
  let s = started();
  for (let n = 1; n <= 6; n++) s = doDay(s, n, ctxOf(n)).state;
  bad(step(s, { op: 'open', n: 7, token: tok(7) }, ctxOf(7)), /완전 휴식/, 'gate');
  const v7 = veloView(s, ctxOf(7))!;
  assert.equal(v7.card.action, 'rest');
  assert.equal(v7.progress.due, 6);
  assert.equal(v7.progress.done, 6);
  assert.equal(v7.calendar[6].status, 'rest');
  /* 가중구 — 고르기 전에는 투구 칸이 없고, 고른 뒤 기록하면 바꿀 수 없다 */
  let w = started();
  w.run!.velo!.days = [];
  for (let n = 1; n <= 28; n++) if (veloCodeOf('starter', n) !== 'O') w = doDay(w, n, ctxOf(n)).state;
  for (const n of [29, 30, 31, 32, 33]) w = doDay(w, n, ctxOf(n)).state;
  const c34 = ctxOf(34);
  w = ok(step(w, { op: 'open', n: 34, token: tok(34) }, c34)).state;
  assert.equal(veloView(w, c34)!.day!.plan.code, 'W');
  w = ok(step(w, { op: 'consecutive', token: tok(34) }, c34)).state;
  bad(step(w, { op: 'form', token: tok(34), form: 'short' }, c34), /지금 동작/, 'order');
  const items = veloItemsOf(veloView(w, c34)!.day!.plan);
  for (const it of items.slice(0, items.findIndex((i) => i.id === 'main.wb-config'))) {
    if (it.needsCoach) w = ok(step(w, { op: 'coach', token: tok(34), item: it.id, text: '플라이오 리버스 5회' }, c34)).state;
    for (const set of it.sets) w = ok(step(w, { op: 'record', token: tok(34), item: it.id, set: set.key, values: valuesFor(it, set) }, c34)).state;
    w = ok(step(w, { op: 'advance', token: tok(34), from: it.id }, c34)).state;
  }
  bad(step(w, { op: 'record', token: tok(34), item: 'main.wb-mound', set: 'w1', values: { reps: 3 } }, c34), /구성/);
  bad(step(w, { op: 'record', token: tok(34), item: 'main.wb-config', set: 's1', values: {} }, c34), /구성/);
  bad(step(w, { op: 'advance', token: tok(34), from: 'main.wb-config' }, c34), /세트/);
  w = ok(step(w, { op: 'form', token: tok(34), form: 'short' }, c34)).state;
  w = ok(step(w, { op: 'advance', token: tok(34), from: 'main.wb-config' }, c34)).state;
  /* 세트는 순서대로 — 처음 적는 세트가 앞 세트를 건너뛰지 않는다(4oz 를 먼저 적지 못한다) */
  bad(step(w, { op: 'record', token: tok(34), item: 'main.wb-mound', set: 'w3', values: { reps: 3 } }, c34), /앞 세트/, 'order');
  w = ok(step(w, { op: 'record', token: tok(34), item: 'main.wb-mound', set: 'w1', values: { reps: 3, speed: 121.5 } }, c34)).state;
  bad(step(w, { op: 'form', token: tok(34), form: 'long' }, c34), /바꿀 수 없/);
  bad(step(w, { op: 'advance', token: tok(34), from: 'main.wb-mound' }, c34), /세트를 모두/, 'order');
  w = ok(step(w, { op: 'record', token: tok(34), item: 'main.wb-mound', set: 'w2', values: { reps: 3 } }, c34)).state;
  w = ok(step(w, { op: 'record', token: tok(34), item: 'main.wb-mound', set: 'w3', values: { reps: 3 } }, c34)).state;
  /* 이미 적은 세트는 고칠 수 있다 */
  w = ok(step(w, { op: 'record', token: tok(34), item: 'main.wb-mound', set: 'w1', values: { reps: 4, speed: 122 } }, c34)).state;
  const plan34 = veloView(w, c34)!.day!.plan;
  for (const it of veloItemsOf(plan34).slice(veloItemsOf(plan34).findIndex((i) => i.id === 'main.wb-mound'))) {
    if (it.id !== 'main.wb-mound') for (const set of it.sets) w = ok(step(w, { op: 'record', token: tok(34), item: it.id, set: set.key, values: valuesFor(it, set) }, c34)).state;
    w = ok(step(w, { op: 'advance', token: tok(34), from: it.id }, c34)).state;
  }
  const d34 = w.run!.velo!.days.find((d) => d.n === 34)!;
  assert.equal(d34.throws, 5 + 4 + 3 + 3, 'plyo prep 5 + w1 4 (corrected) + w2 3 + w3 3');
  /* 마침에 기존 기록을 고르면 새 줄을 만들지 않는다 — 같은 종류 · 같거나 많은 투구 수만 */
  bad(step(w, { op: 'finish', token: tok(34), effort: null, link: { id: 'catch-34', pitches: 30, type: '캐치볼' } }, c34), /'불펜'/);
  bad(step(w, { op: 'finish', token: tok(34), effort: null, link: { id: 'bullpen-short', pitches: 3, type: '불펜' } }, c34), /적습니다/);
  const linked = ok(step(w, { op: 'finish', token: tok(34), effort: null, link: { id: 'bullpen-34', pitches: 30, type: '불펜' } }, c34));
  assert.equal(linked.logs.length, 0);
  assert.deepEqual(linked.state.run!.velo!.days.find((d) => d.n === 34)!.log, { id: 'bullpen-34', kind: 'linked', pitches: 30 });
  assert.equal(veloView(linked.state, c34)!.calendar[33].throws, 30, 'linked count shown');
  assert.equal(veloView(linked.state, c34)!.calendar[33].status, 'done');
});

t('적응 보류 · 남은 일정 재승인 · 15주 재확인 · 경기일 조정 · 웨이트 충돌', () => {
  let s = started();
  /* 1~28 중 하루(3일차)를 건너뛴다 */
  for (let n = 1; n <= 30; n++) {
    if (veloCodeOf('starter', n) === 'O' || n === 3 || n === 30) continue;
    s = doDay(s, n, ctxOf(n)).state;
  }
  const c30 = ctxOf(30);
  assert.equal(veloCodeOf('starter', 30), 'A');
  assert.equal(veloView(s, c30)!.card.action, 'blocked');
  assert.equal(veloView(s, c30)!.card.fix, 'future');
  assert.deepEqual(veloView(s, c30)!.adaptation.missing, [3]);
  bad(step(s, { op: 'open', n: 30, token: tok(30) }, c30), /적응 기간/, 'hold');
  s = ok(step(s, { op: 'future' }, c30)).state;
  assert.equal(s.run!.velo!.futureOk!.from, 30);
  s = ok(step(s, { op: 'open', n: 30, token: tok(30) }, c30)).state;
  /* 재확인 — 13주 전에는 못 하고, 15주 첫날은 재확인 전 막힌다 */
  const t2 = started();
  bad(step(t2, { op: 'roleCheck', role: 'starter', same: true, games: [], coach: false }, ctxOf(40)), /85일차/);
  bad(step(t2, { op: 'open', n: 99, token: tok(99) }, ctxOf(99)), /15주차 전/, 'hold');
  bad(step(t2, { op: 'roleCheck', role: 'reliever', same: false, games: [dk(102)], coach: false }, ctxOf(90)), /코치/, 'gate');
  bad(step(t2, { op: 'roleCheck', role: 'reliever', same: false, games: [dk(50)], coach: true }, ctxOf(90)), /15~16주/);
  const rc = ok(step(t2, { op: 'roleCheck', role: 'starter', same: false, games: [dk(102), dk(109)], coach: true }, ctxOf(90))).state;
  const view = veloView(rc, ctxOf(90))!;
  assert.equal(view.calendar[101].code, 'G');
  assert.equal(view.calendar[101].adjusted, 'game');
  assert.equal(view.calendar[101].original!.code, 'B');
  assert.equal(view.calendar[103].status, 'noGame');
  assert.equal(view.calendar[103].original!.code, 'G');
  bad(step(rc, { op: 'open', n: 104, token: tok(104) }, ctxOf(104)), /경기가 없어진/);
  /* 옮긴 경기(102 · 109일차) 다음 날은 코치가 회복 계획을 정할 때까지 시작하지 않는다(짧은 불펜을 그대로 열지 않는다) */
  assert.equal(view.calendar[102].status, 'afterGame');
  assert.equal(view.calendar[109].status, 'afterGame');
  bad(step(rc, { op: 'open', n: 103, token: tok(103) }, ctxOf(103)), /회복 계획/);
  assert.equal(veloView(rc, ctxOf(103))!.card.action, 'rest');
  /* 106일차 재확인은 106일차부터 — 지난날(99~105)의 일정 · 상태는 그대로 */
  const later = ok(step(rc, { op: 'roleCheck', role: 'reliever', same: true, games: [], coach: false }, ctxOf(106))).state;
  const lv = veloView(later, ctxOf(106))!;
  assert.equal(lv.calendar[103].status, 'noGame');
  assert.equal(lv.calendar[101].code, 'G');
  assert.equal(lv.calendar[106].code, 'I');
  assert.equal(lv.roleCheck.latest!.from, 106);
  /* 연 날은 경기일로 바꾸지 못한다 */
  let opened = ok(step(rc, { op: 'roleCheck', role: 'starter', same: true, games: [], coach: false }, ctxOf(99))).state;
  opened = ok(step(opened, { op: 'open', n: 99, token: tok(99) }, ctxOf(99))).state;
  bad(step(opened, { op: 'roleCheck', role: 'starter', same: false, games: [dk(99)], coach: true }, ctxOf(99)), /아직 시작하지 않은/);
  assert.equal(veloView(ok(step(opened, { op: 'roleCheck', role: 'reliever', same: true, games: [], coach: false }, ctxOf(99))).state, ctxOf(99))!.day!.plan.code, 'N');
  /* 역할이 바뀌면 15~16주만 */
  const rel = ok(step(t2, { op: 'roleCheck', role: 'reliever', same: true, games: [], coach: false }, ctxOf(86))).state;
  assert.equal(veloView(rel, ctxOf(86))!.calendar[99].code, 'I');
  assert.equal(veloView(rel, ctxOf(86))!.calendar[50].code, veloCodeOf('starter', 51));
  /* 웨이트 — 회복 · 휴식 · 경기일 막기, 잠긴 줄 코치 값, 겹침 확인 */
  const st = started();
  const c0 = { ...ctxOf(1), today: '2026-12-23', now: '2026-12-23T03:00:00.000Z' };
  const plan = (weekdays: [number, number, number], season: 'off' | 'in' = 'off', coachValues: Record<string, string> = {}) => ({ season, startOn: START, weekdays, coachValues });
  const lockedOff = Object.fromEntries(lockedStrengthRows('off').map((r) => [r.key, '2세트 × 4회']));
  bad(step(st, { op: 'strength', plan: plan([0, 1, 3], 'off', lockedOff), overlap: true }, c0), /회복 · 휴식 · 경기일/, 'gate');
  bad(step(st, { op: 'strength', plan: plan([1, 3, 5]), overlap: true }, c0), /코치가 정해/, 'gate');
  bad(step(st, { op: 'strength', plan: plan([1, 3, 5], 'off', lockedOff), overlap: false }, c0), /운동 탭/, 'gate');
  const sp = ok(step(st, { op: 'strength', plan: plan([1, 3, 5], 'off', lockedOff), overlap: true }, c0)).state;
  assert.equal(veloView(sp, c0)!.strength!.dates.length, 18);
  assert.equal(veloView(sp, c0)!.calendar[1].strength, true);
  assert.equal(veloView(sp, c0)!.calendar[0].strength, false);
  /* 시즌 중 예시를 15~16주와 겹치게 두면(구원 15주 화 · 토는 등판) 막는다 */
  const lockedIn = Object.fromEntries(lockedStrengthRows('in').map((r) => [r.key, '3세트 × 10회']));
  const late = { season: 'in' as const, startOn: dk(71), weekdays: [1, 3, 5] as [number, number, number], coachValues: lockedIn };
  bad(step(st, { op: 'strength', plan: late, overlap: true }, c0), /둘 수 없습니다/);
});

t('경기 등판 — 기록 없이 등판 저장 안 됨, 같은 기록을 두 날에 잇지 않음, 미등판은 완료가 아니다', () => {
  let s = started({ role: 'reliever' });
  s.run!.velo!.roleChecks = [{ at: 'x', from: 99, role: 'reliever', same: true, games: [], coachAt: null }];
  const c = ctxOf(100);
  s = ok(step(s, { op: 'open', n: 100, token: tok(100) }, c)).state;
  bad(step(s, { op: 'game', token: tok(100), appeared: true, log: null }, c), /먼저 남긴/, 'order');
  bad(step(s, { op: 'game', token: tok(100), appeared: true, log: { id: 'bp-a', pitches: 18, type: '불펜' } }, c), /경기 종류/);
  bad(step(s, { op: 'advance', token: tok(100), from: 'game.team' }, c), /세트/);
  s = ok(step(s, { op: 'game', token: tok(100), appeared: true, log: { id: 'game-a', pitches: 18, type: '경기' } }, c)).state;
  for (const it of veloItemsOf(veloView(s, c)!.day!.plan)) {
    s = ok(step(s, { op: 'record', token: tok(100), item: it.id, set: 's1', values: { note: '괜찮음' } }, c)).state;
    s = ok(step(s, { op: 'advance', token: tok(100), from: it.id }, c)).state;
  }
  const fin = ok(step(s, { op: 'finish', token: tok(100), effort: null, link: null }, c));
  assert.equal(fin.logs.length, 0, 'linked game log is not added again');
  assert.equal(fin.state.history.at(-1)!.load, 'arm');
  const c104 = ctxOf(104);
  let s2 = ok(step(fin.state, { op: 'open', n: 104, token: tok(104) }, c104)).state;
  bad(step(s2, { op: 'game', token: tok(104), appeared: true, log: { id: 'game-a', pitches: 18, type: '경기' } }, c104), /이미 다른 날/);
  assert.equal(veloView(s2, c104)!.calendar[99].throws, 18, 'linked game pitches shown on the calendar');
  s2 = ok(step(s2, { op: 'game', token: tok(104), appeared: false, log: null }, c104)).state;
  for (const it of veloItemsOf(veloView(s2, c104)!.day!.plan)) {
    s2 = ok(step(s2, { op: 'record', token: tok(104), item: it.id, set: 's1', values: {} }, c104)).state;
    s2 = ok(step(s2, { op: 'advance', token: tok(104), from: it.id }, c104)).state;
  }
  const f2 = ok(step(s2, { op: 'finish', token: tok(104), effort: null, link: null }, c104));
  const d = f2.state.run!.velo!.days.find((x) => x.n === 104)!;
  assert.equal(d.status, 'done');
  assert.equal(veloView(f2.state, c104)!.progress.done, 1, 'no-show is not a completed day');
});

t('검토 반영 — 재승인은 지난 빠진 날만 · 새로 빠지면 다시, 자정 강도 나중에 묻기, 웨이트 완료 표시 유지, 코치 값 정리, 모두 건너뛴 날', () => {
  /* 1. 첫날 · 빠진 날이 없으면 승인할 것이 없다 */
  const s0 = started();
  bad(step(s0, { op: 'future' }, ctxOf(1)), /보류 일정이 없/);
  /* 3일차를 빠뜨린 뒤 5일차에 승인 → 5일차도 빠뜨리면 30일차에 다시 보류 */
  let s = started();
  for (const n of [1, 2, 4]) s = doDay(s, n, ctxOf(n)).state;
  s = ok(step(s, { op: 'future' }, ctxOf(5))).state;
  assert.deepEqual(s.run!.velo!.futureOk!.missed, [3]);
  for (let n = 6; n <= 29; n++) if (veloCodeOf('starter', n) !== 'O') s = doDay(s, n, ctxOf(n)).state;
  const v30 = veloView(s, ctxOf(30))!;
  assert.deepEqual(v30.adaptation.missing, [3, 5]);
  assert.equal(v30.adaptation.hold, true);
  bad(step(s, { op: 'open', n: 30, token: tok(30) }, ctxOf(30)), /적응 기간/, 'hold');
  s = ok(step(s, { op: 'future' }, ctxOf(30))).state;
  ok(step(s, { op: 'open', n: 30, token: tok(30) }, ctxOf(30)));

  /* 2. 자정에 닫힌 날 강도가 없으면 투구 기록을 미루고 묻는다 — 한 번만 남긴다 */
  let e = started();
  e = ok(step(e, { op: 'open', n: 1, token: tok(1) }, ctxOf(1))).state;
  for (const it of veloItemsOf(veloView(e, ctxOf(1))!.day!.plan).slice(0, 10)) {
    e = ok(step(e, { op: 'record', token: tok(1), item: it.id, set: 's1', values: { reps: 10 } }, ctxOf(1))).state;
    e = ok(step(e, { op: 'advance', token: tok(1), from: it.id }, ctxOf(1))).state;
  }
  e = ok(step(e, { op: 'record', token: tok(1), item: 'main.reverse', set: 'c1', values: { reps: 8 } }, ctxOf(1))).state;
  const opened = ok(step(e, { op: 'open', n: 2, token: tok(2) }, ctxOf(2)));
  assert.equal(opened.logs.length, 0);
  assert.deepEqual(veloView(opened.state, ctxOf(2))!.pendingEffort.map((p) => [p.n, p.throws]), [[1, 8]]);
  bad(step(opened.state, { op: 'effort', n: 1, effort: 47 }, ctxOf(2)), /5%/);
  const eff = ok(step(opened.state, { op: 'effort', n: 1, effort: 45 }, ctxOf(2)));
  assert.deepEqual([eff.logs.length, eff.logs[0].id, eff.logs[0].on, eff.logs[0].effort], [1, 'log-1', dk(1), 45]);
  assert.equal(veloView(eff.state, ctxOf(2))!.pendingEffort.length, 0);
  bad(step(eff.state, { op: 'effort', n: 1, effort: 45 }, ctxOf(2)), /남길 기록이 없/);

  /* 3 · 5. 웨이트를 한 날은 세트가 줄어든 뒤에도 완료로 남고, 일정을 바꿀 수 없다. 코치 값은 잠긴 줄 열쇠만 남는다 */
  let w = started();
  const c0 = { ...ctxOf(1), today: '2026-12-23', now: '2026-12-23T03:00:00.000Z' };
  const lockedOff = Object.fromEntries(lockedStrengthRows('off').map((r) => [r.key, '2세트 × 4회']));
  const junk = { ...lockedOff, 'off-1-1-A1': 'x'.repeat(500_000), extra: 'y' };
  w = ok(step(w, { op: 'strength', plan: { season: 'off', startOn: START, weekdays: [1, 3, 5], coachValues: junk }, overlap: true }, c0)).state;
  assert.deepEqual(Object.keys(w.run!.velo!.strength!.coachValues).sort(), Object.keys(lockedOff).sort());
  w = doDay(w, 1, ctxOf(1)).state;
  w = doDay(w, 2, ctxOf(2)).state;
  assert.equal(veloView(w, ctxOf(2))!.strength!.dates[0].done, true);
  for (let n = 3; n <= 29; n++) if (veloCodeOf('starter', n) !== 'O') w = doDay(w, n, ctxOf(n)).state;
  assert.equal(w.run!.velo!.days.find((d) => d.n === 2)!.sets.length, 0, 'compacted');
  assert.equal(veloView(w, ctxOf(29))!.strength!.dates[0].done, true);
  bad(step(w, { op: 'strength', plan: null, overlap: true }, ctxOf(29)), /이미 진행한 웨이트/);

  /* 6. 던지는 날 던지는 동작을 모두 건너뛰고 마치면 '완료 아님'으로 센다 */
  let k = started();
  const c1 = ctxOf(1);
  k = ok(step(k, { op: 'open', n: 1, token: tok(1) }, c1)).state;
  for (const it of veloItemsOf(veloView(k, c1)!.day!.plan)) {
    if (it.throwing) k = ok(step(k, { op: 'skip', token: tok(1), item: it.id, why: 'time' }, c1)).state;
    else {
      for (const set of it.sets) k = ok(step(k, { op: 'record', token: tok(1), item: it.id, set: set.key, values: valuesFor(it, set) }, c1)).state;
      k = ok(step(k, { op: 'advance', token: tok(1), from: it.id }, c1)).state;
    }
  }
  k = ok(step(k, { op: 'finish', token: tok(1), effort: null, link: null }, c1)).state;
  const vk = veloView(k, ctxOf(2))!;
  assert.equal(vk.calendar[0].status, 'incomplete');
  assert.deepEqual([vk.progress.done, vk.progress.incomplete, vk.progress.due], [0, 1, 1]);
  assert.equal(vk.weeks[0].done, 0);
});

t('두 역할 112일 전부 — 휴식 말고 모두 열고 마쳐 투구 기록은 던진 날마다 한 번, 끝나면 마치기', () => {
  for (const role of ['starter', 'reliever'] as const) {
    let s = started({ role, drills: ['roll-in', 'janitor'], rollIn: 'blue-red', hybridB: '70-80' });
    /* 다른 프로그램의 지난 기록 60줄 — 16주 일정이 밀어내지 않아야 한다 */
    s.history = Array.from({ length: 60 }, (_, k) => ({
      id: `wb-${String(k).padStart(6, '0')}`,
      runId: 'old-run-0001',
      programId: 'weighted-ball-intro',
      variant: null,
      stepKey: 'intro',
      title: '입문',
      load: 'none' as const,
      on: '2026-11-01',
      completedAt: 'x',
      annotation: false,
    }));
    let logs = 0;
    for (let n = 1; n <= VELO_DAYS; n++) {
      const c = ctxOf(n);
      if (n === 85) s = ok(step(s, { op: 'roleCheck', role, same: true, games: [], coach: false }, c)).state;
      if (veloCodeOf(role, n) === 'O') {
        bad(step(s, { op: 'open', n, token: tok(n) }, c), /휴식/);
        continue;
      }
      const r = doDay(s, n, c, { appeared: GAME_CODES.has(veloCodeOf(role, n)), form: n % 2 ? 'long' : 'short' });
      s = r.state;
      logs += r.logs;
    }
    const v = veloView(s, ctxOf(VELO_DAYS))!;
    const throwing = v.calendar.filter((c) => !['rest', 'noThrow', 'game'].includes(c.load)).length;
    assert.equal(logs, throwing, `${role}: one PitchLog per throwing day`);
    assert.equal(v.progress.done, VELO_DAYS - v.calendar.filter((c) => c.status === 'rest').length);
    assert.ok(v.calendar.every((c) => c.status === 'done' || c.status === 'rest'));
    assert.ok(v.calendar.filter((c) => HIGH_CODES.has(c.code)).every((c) => c.status === 'done'));
    /* 오래된 날은 요약만 */
    assert.ok(s.run!.velo!.days.filter((d) => d.on < addDays(dk(VELO_DAYS), -21)).every((d) => d.sets.length === 0 && d.summary));
    assert.ok(JSON.stringify(s).length < 400_000, `progress size ${JSON.stringify(s).length}`);
    assert.equal(s.history.filter((e) => e.programId === 'weighted-ball-intro').length, 60);
    assert.equal(s.history.filter((e) => e.programId === 'offseason-velocity').length, 14);
    assert.ok(JSON.stringify(s.run!.velo!.days.at(-1)!.sets).indexOf('null') < 0, 'empty set fields are not stored');
    assert.equal(v.canFinish, true);
    const f = finishVeloRun(s, { runId: RUN, today: dk(VELO_DAYS), now: 'x', canFinish: v.canFinish, hand: 'R' });
    assert.ok(!('error' in f));
    const fs = (f as { state: ThrowingState }).state;
    assert.equal(fs.run, null);
    assert.equal(fs.runs.at(-1)!.reason, 'finished');
    /* 응답을 잃고 다시 보낸 마치기 — 바꾸지 않고 성공(같은 상태) */
    const again = finishVeloRun(fs, { runId: RUN, today: dk(VELO_DAYS), now: 'y', canFinish: false, hand: 'R' });
    assert.ok(!('error' in again), JSON.stringify(again));
    assert.equal((again as { state: ThrowingState }).state, fs);
  }
  const early = finishVeloRun(started(), { runId: RUN, today: dk(10), now: 'x', canFinish: false, hand: 'R' });
  assert.ok('error' in early);
});

t('바꾸기 — 오늘 연 훈련은 먼저 마치게 하고, 지난날 열린 날은 부분 기록으로 닫는다(던진 공 없으면 투구 기록 없음), 지난 기록은 남는다', () => {
  let s = doDay(started(), 1, ctxOf(1)).state;
  s = ok(step(s, { op: 'open', n: 2, token: tok(2) }, ctxOf(2))).state;
  s = ok(step(s, { op: 'record', token: tok(2), item: 'prep.band-forward', set: 's1', values: { reps: 10 } }, ctxOf(2))).state;
  const swap = (day: number) =>
    startPlan(s, {
      runId: 'other-run-01',
      programId: 'weighted-ball-intro',
      variant: null,
      anchor: null,
      confirmations: ['coach', 'equipment'],
      expectedRunId: RUN,
      today: dk(day),
      age: 25,
      now: `${dk(day)}T05:00:00.000Z`,
      hand: 'R',
      logIdOf: (runId, n) => `${runId}:${n}`,
    });
  const same = swap(2);
  assert.ok('error' in same && /오늘 훈련/.test(same.error) && same.code === 'order', JSON.stringify(same));
  const r = swap(3);
  assert.ok(!('error' in r), JSON.stringify(r));
  const next = (r as { state: ThrowingState; logs?: unknown[] }).state;
  assert.equal((r as { logs?: unknown[] }).logs, undefined, 'no throws on the open day → no PitchLog');
  assert.equal(next.runs.at(-1)!.reason, 'replaced');
  assert.equal(next.runs.at(-1)!.sessions, 2);
  assert.ok(next.history.some((e) => e.id === tok(2) && e.annotation));
});

t('13:56 반영 — 제한에도 경기 · 무투구 날의 던지지 않는 동작은 진행, 지난날 강도 바로 묻기, 하이브리드 강도 확인', () => {
  const withRecheck = (s: ThrowingState) => {
    const next = structuredClone(s);
    next.run!.velo!.roleChecks = [{ at: 'x', from: 99, role: 'starter', same: true, games: [], coachAt: null }];
    return next;
  };
  /* 경기 날(선발 104일차) — 경기 기록을 남기면 팔을 다 쓴 날(접기)이 되지만, 등판 연결 · 확인 동작 · 마침은 된다 */
  const cG = ctxOf(104, { fold: { because: 'armSpent', reason: '오늘 등판으로 팔을 다 썼습니다' } as unknown as ThrowingFold });
  let g = ok(step(withRecheck(started()), { op: 'open', n: 104, token: tok(104) }, cG)).state;
  g = ok(step(g, { op: 'game', token: tok(104), appeared: true, log: { id: 'game-104', pitches: 88, type: '경기' } }, cG)).state;
  for (const it of veloItemsOf(veloView(g, cG)!.day!.plan)) {
    assert.equal(it.throwing, false);
    g = ok(step(g, { op: 'record', token: tok(104), item: it.id, set: 's1', values: { note: '괜찮음' } }, cG)).state;
    g = ok(step(g, { op: 'advance', token: tok(104), from: it.id }, cG)).state;
  }
  const gDone = ok(step(g, { op: 'finish', token: tok(104), effort: null, link: null }, cG));
  assert.equal(gDone.state.run!.velo!.days.find((d) => d.n === 104)!.status, 'done');
  assert.equal(gDone.logs.length, 0, 'the linked game log is not written again');

  /* 무투구 회복 날(선발 99일차) — 통증이 있어도 던지지 않는 동작은 끝까지 */
  const cN = ctxOf(99, { fold: PAIN });
  let nS = ok(step(withRecheck(started()), { op: 'open', n: 99, token: tok(99) }, cN)).state;
  for (const it of veloItemsOf(veloView(nS, cN)!.day!.plan)) {
    assert.equal(it.throwing, false);
    for (const set of it.sets) nS = ok(step(nS, { op: 'record', token: tok(99), item: it.id, set: set.key, values: valuesFor(it, set) }, cN)).state;
    nS = ok(step(nS, { op: 'advance', token: tok(99), from: it.id }, cN)).state;
  }
  assert.equal(ok(step(nS, { op: 'finish', token: tok(99), effort: null, link: null }, cN)).state.run!.velo!.days.find((d) => d.n === 99)!.status, 'done');

  /* 던지는 날(1일차)은 제한이면 던지지 않는 준비 동작도 넘기지 못한다 — 멈춤만 */
  let r = ok(step(started(), { op: 'open', n: 1, token: tok(1) }, ctxOf(1))).state;
  r = ok(step(r, { op: 'record', token: tok(1), item: 'prep.band-forward', set: 's1', values: { reps: 10 } }, ctxOf(1, { fold: PAIN }))).state;
  bad(step(r, { op: 'advance', token: tok(1), from: 'prep.band-forward' }, ctxOf(1, { fold: PAIN })), /어깨/, 'fold');
  bad(step(r, { op: 'skip', token: tok(1), item: 'prep.band-forward', why: 'time' }, ctxOf(1, { fold: PAIN })), /어깨/, 'fold');

  /* 지난날 열어 두고 강도 없이 던진 날 — 다음 쓰기 전에도 화면이 바로 묻고, 강도를 남기면 투구 기록 한 줄 */
  let e = ok(step(started(), { op: 'open', n: 1, token: tok(1) }, ctxOf(1))).state;
  for (const it of veloItemsOf(veloView(e, ctxOf(1))!.day!.plan).slice(0, 10)) {
    e = ok(step(e, { op: 'record', token: tok(1), item: it.id, set: 's1', values: { reps: 10 } }, ctxOf(1))).state;
    e = ok(step(e, { op: 'advance', token: tok(1), from: it.id }, ctxOf(1))).state;
  }
  e = ok(step(e, { op: 'record', token: tok(1), item: 'main.reverse', set: 'c1', values: { reps: 6 } }, ctxOf(1))).state;
  const ve = veloView(e, ctxOf(2))!;
  assert.deepEqual(ve.pendingEffort.map((d) => [d.n, d.throws]), [[1, 6]], 'expired open day with throws and no effort is asked at once');
  assert.match(ve.unresolved ?? '', /강도/);
  const eff = ok(step(e, { op: 'effort', n: 1, effort: 55 }, ctxOf(2)));
  assert.deepEqual(eff.logs.map((l) => [l.n, l.throws, l.effort]), [[1, 6, 55]]);
  assert.deepEqual(veloView(eff.state, ctxOf(2))!.pendingEffort, []);

  /* 하이브리드 날(2일차 B) — 시작 때 강도를 정하지 않았으면 코치가 정하기 전에는 던지지 않는다. 한 번만 정한다 */
  let h = doDay(started(), 1, ctxOf(1)).state;
  const c2 = ctxOf(2);
  h = ok(step(h, { op: 'open', n: 2, token: tok(2) }, c2)).state;
  assert.match(veloView(h, c2)!.day!.blocked.hybrid ?? '', /하이브리드/);
  h = ok(step(h, { op: 'consecutive', token: tok(2) }, c2)).state;
  for (const it of veloItemsOf(veloView(h, c2)!.day!.plan).filter((i) => i.block === 'prep')) {
    h = ok(step(h, { op: 'record', token: tok(2), item: it.id, set: 's1', values: { reps: 10 } }, c2)).state;
    h = ok(step(h, { op: 'advance', token: tok(2), from: it.id }, c2)).state;
  }
  bad(step(h, { op: 'record', token: tok(2), item: 'main.reverse', set: 'c1', values: { reps: 5 } }, c2), /하이브리드/, 'order');
  bad(step(h, { op: 'hybridB', value: '60-70', coach: false }, c2), /코치/, 'gate');
  h = ok(step(h, { op: 'hybridB', value: '60-70', coach: true }, c2)).state;
  assert.equal(h.run!.velo!.hybridB, '60-70');
  assert.equal(veloView(h, c2)!.day!.blocked.hybrid, null);
  const extension = veloItemsOf(veloView(h, c2)!.day!.plan).find((i) => i.id === 'main.extension')!;
  assert.equal(extension.values.find((v) => v.label === '강도')!.value.source, 'coach');
  h = ok(step(h, { op: 'record', token: tok(2), item: 'main.reverse', set: 'c1', values: { reps: 5 } }, c2)).state;
  bad(step(h, { op: 'hybridB', value: '70-80', coach: true }, c2), /이미/, 'stale');
});

console.log(`throwing-velo selftest: ${groups} groups passed`);
