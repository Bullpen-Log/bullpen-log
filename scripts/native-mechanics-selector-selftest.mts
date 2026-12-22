/**
 * 투구 드릴 목적·장비 선택(MECH 6ce496fc59) 시험 — 화면 없이 셈만.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/mechanics-selector-selftest.mts
 * .next/mech-qa 검수 입력이 있으면 실제 ID 연결 · 원래 선택기와 같은 결과까지 본다(없으면 그 묶음만 건너뛴다).
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { SELECTOR_DRILLS, SELECTOR_EQUIPMENT } from '@/lib/mechanics/drill-selector-data';
import {
  GOALS,
  KIT_KEYS,
  LANES,
  PRESETS,
  applyMethod,
  applyPreset,
  availabilityOf,
  drillOverlay,
  exerciseOverlay,
  facetsFor,
  initialQuery,
  kitFromProgram,
  levelFromKey,
  missingLabel,
  purposesOf,
  removeKit,
  selectDrills,
  selectorRecordByTitle,
  withApprovedTitle,
  type SelectorQuery,
} from '@/lib/mechanics/drill-selector';
import { isHeldDrill } from '@/lib/mechanics/hold';

let pass = 0;
const fails: string[] = [];
const tests: [string, () => void | Promise<void>][] = [];
const t = (name: string, fn: () => void | Promise<void>) => void tests.push([name, fn]);

const N63_DRILL = 'c0bcd6e6-23fa-4396-995c-91e400918782';
const N63_POWER = 'd62dbd19-45b0-48de-b011-6726b02514d2';
const N70_POWER = '35a1430a-8f25-4415-9aea-2ee587c1a463';
/** 큰 메디신볼이 꼭 있어야 하는 기초 드릴 — 앞다리 찹 스로우 (큰 공) */
const BIG_BALL = 46;
const byN = (n: number) => SELECTOR_DRILLS.find((d) => d.n === n)!;
const allOk = availabilityOf({ drills: SELECTOR_DRILLS.map((d) => ({ id: d.id, playable: true })), exercises: SELECTOR_DRILLS.flatMap((d) => (d.power ? [{ id: d.power.id, playable: true }] : [])) });
const ALL_KIT = Object.keys(SELECTOR_EQUIPMENT);
const q = (patch: Partial<SelectorQuery>): SelectorQuery => ({ goal: '로테이션', facet: null, lane: 'main', level: 1, kit: ALL_KIT, want: null, noRelease: false, ...patch });

/* ---------------- 데이터 · 158 연결 ---------------- */
t('158개 · 안정 ID 고유', () => {
  assert.equal(SELECTOR_DRILLS.length, 158);
  assert.equal(new Set(SELECTOR_DRILLS.map((d) => d.id)).size, 158);
  assert.equal(new Set(SELECTOR_DRILLS.map((d) => d.order)).size, 158);
});
t('데이터에 URL · 검수 메모 없음', () => {
  const text = JSON.stringify(SELECTOR_DRILLS);
  assert.ok(!/https?:|youtube|instagram/i.test(text));
  for (const k of ['reason', 'proof', 'note', 'orig', 'issue', 'observed', 'prev', 'top', 'reqText']) assert.ok(!text.includes(`"${k}"`), k);
});
t('63 은 예전 드릴 ID · 두 제목', () => {
  const r = byN(63);
  assert.equal(r.id, N63_DRILL);
  assert.equal(r.title, '앞다리 블록 회전 스로우 (큰 공)');
  assert.equal(r.liveTitle, '회전 앞다리 슬램 (큰 공)');
  assert.equal(r.power?.id, N63_POWER);
  assert.equal(r.power?.title, '앞다리 블록 메디신볼 회전 스로우 (큰 공)');
});
t('예전 제목으로 찾기(별칭)', () => {
  assert.equal(selectorRecordByTitle('회전 앞다리 슬램 (큰 공)')?.id, N63_DRILL);
  assert.equal(selectorRecordByTitle('회전 앞다리 메디신볼 슬램 (큰 공)')?.id, N63_DRILL);
  assert.equal(selectorRecordByTitle('앞다리 블록 회전 스로우 (큰 공)')?.id, N63_DRILL);
  assert.equal(selectorRecordByTitle('없는 드릴'), null);
});
t('파워 승인 17 · 파워 전용 1', () => {
  assert.equal(SELECTOR_DRILLS.filter((d) => d.power).length, 17);
  assert.deepEqual(SELECTOR_DRILLS.filter((d) => d.powerOnly).map((d) => d.n), [70]);
  assert.equal(byN(70).power?.id, N70_POWER);
});
t('수행 방법 교정은 8 + 21 · 63 만', () => {
  const withSteps = SELECTOR_DRILLS.filter((d) => d.steps).map((d) => d.n).sort((a, b) => a - b);
  assert.deepEqual(withSteps, [2, 5, 20, 21, 31, 32, 63, 126, 148, 187]);
});
t('숨긴 드릴 · 촬영 대기는 드릴로 못 감', () => {
  const held = SELECTOR_DRILLS.filter((d) => isHeldDrill(d.id));
  assert.ok(held.length >= 50);
  for (const d of held)
    for (const goal of d.goals)
      for (const lane of ['main', 'learn', 'prep', 'throw'] as const)
        for (const level of [0, 1, 2, 3] as const) assert.ok(!selectDrills(q({ goal, lane, level }), allOk).picks.some((p) => p.drill.id === d.id), d.title);
  assert.equal(SELECTOR_DRILLS.filter((d) => d.deferred).length, 53);
});
t('목적 · 장비 칸은 지금 고를 수 있는 것만', () => {
  for (const goal of GOALS) {
    const any = LANES.some((l) => [0, 1, 2, 3].some((level) => selectDrills(q({ goal, lane: l.value, level: level as 0 }), allOk).picks.length > 0));
    assert.ok(any, goal);
  }
  for (const k of ['a', 'step', 'd2', 'z', 'v']) assert.ok(!KIT_KEYS.includes(k), `${k} 는 숨긴 드릴만 쓴다`);
  for (const p of PRESETS) assert.ok(p.add.every((k) => KIT_KEYS.includes(k)), p.label);
});
t('목적 목록에 탑 포지션 없음', () => {
  assert.ok(GOALS.length > 0);
  assert.ok(!GOALS.some((g) => g.includes('탑')));
  for (const d of SELECTOR_DRILLS) assert.ok(!purposesOf(d.id)!.some((g) => g.includes('탑')));
});

/* ---------------- 덮어쓰기(제목 · 방법 · 목적) ---------------- */
t('드릴 경로 덮어쓰기 — 63 제목만, 원래 ID 그대로', () => {
  assert.equal(drillOverlay(N63_DRILL)?.title, '앞다리 블록 회전 스로우 (큰 공)');
  assert.equal(drillOverlay(byN(21).id)?.title, undefined);
  assert.ok(drillOverlay(byN(21).id)?.steps?.[0].startsWith('큰 메디신볼'));
  assert.equal(drillOverlay(byN(0).id)?.steps, undefined);
  assert.equal(drillOverlay('00000000-0000-0000-0000-000000000000'), null);
});
t('파워 경로 덮어쓰기 — 63 만 이름 · 방법', () => {
  assert.equal(exerciseOverlay(N63_POWER)?.title, '앞다리 블록 메디신볼 회전 스로우 (큰 공)');
  assert.ok(exerciseOverlay(N63_POWER)?.steps?.length === 4);
  assert.equal(exerciseOverlay(N70_POWER), null);
  assert.equal(exerciseOverlay(N63_DRILL), null);
});
t('방법 바꾸기 — 그 칸만, 나머지 그대로', () => {
  const text = '■ 소개\n소개 글\n■ 이렇게 하세요\n1. 옛 하나\n2. 옛 둘\n■ 주의\n조심';
  const out = applyMethod(text, ['새 하나.', '새 둘.']);
  assert.equal(out, '■ 소개\n소개 글\n■ 이렇게 하세요\n1. 새 하나.\n2. 새 둘.\n■ 주의\n조심');
  const side = applyMethod('그냥 글', ['하나.'], byN(20).side);
  assert.ok(side.startsWith('■ 이렇게 하세요\n1. 하나.'));
  assert.ok(side.includes('왼손 투수는 좌우를 바꿉니다.'));
  assert.ok(!side.includes('그냥 글'));
});

t('양쪽 공을 갖고 있어도 지정한 공으로 준비물을 표시한다', () => {
  const r = selectDrills(q({ goal: '로테이션', level: 0, kit: ['b', 'p', 'n'], want: 'p' }), allOk);
  assert.ok(r.picks.length);
  for (const pick of r.picks) assert.ok([...pick.drill.need, ...pick.option].includes('p'));
});
t('복수 종류 · 비투구 동작의 좌우 안내 · 같은 파워 영상의 수행 방법', () => {
  assert.equal(SELECTOR_DRILLS.filter((d) => d.kind?.includes(' / ')).length, 41);
  for (const n of [126, 148, 187]) assert.equal(byN(n).side, '오른쪽부터 하는 예시입니다.');
  assert.deepEqual(exerciseOverlay(byN(32).power!.id)?.steps, byN(32).steps);
});

/* ---------------- 고르기 ---------------- */
t('같은 질문은 같은 답 · 서로 다른 묶음 셋까지', () => {
  const a = selectDrills(q({}), allOk);
  const b = selectDrills(q({}), allOk);
  assert.deepEqual(a.picks.map((p) => p.drill.id), b.picks.map((p) => p.drill.id));
  assert.ok(a.picks.length <= 3 && a.picks.length > 0);
  assert.equal(new Set(a.picks.map((p) => p.drill.family)).size, a.picks.length);
});
t('채우지 않는다 — 맞는 것만', () => {
  const r = selectDrills(q({ goal: '역방향 팔 동작', lane: 'prep', kit: ['p', 'rear'] }), allOk);
  assert.deepEqual(r.picks.map((p) => p.drill.n), [20]);
});
t('장비 빼면 빠지고 모자란 조건을 알린다', () => {
  const kit = ['l', 'f', 'oh'];
  const id = byN(BIG_BALL).id;
  const full = selectDrills(q({ goal: '블록', level: 0, kit }), allOk);
  assert.ok(full.picks.some((p) => p.drill.id === id));
  const less = selectDrills(q({ goal: '블록', level: 0, kit: removeKit(kit, 'l') }), allOk);
  assert.ok(!less.picks.some((p) => p.drill.id === id));
  const near = less.near.find((x) => x.drill.id === id);
  assert.ok(near, '가까운 드릴에 큰 공 드릴');
  assert.deepEqual(near!.missing.need, ['l']);
  assert.equal(missingLabel(near!.missing), '큰 메디신볼');
});
t('작은 공 · 큰 공은 서로 대신하지 않는다', () => {
  const r = selectDrills(q({ goal: '블록', level: 0, kit: ['s', 'f', 't', 'walk', 'oh'] }), allOk);
  assert.ok(!r.picks.some((p) => p.drill.id === byN(BIG_BALL).id));
});
t('대체 장비 — 둘 중 하나면 된다', () => {
  const d = byN(59); // 피벗 픽오프 [[b,n],[p,n],[p,w]]
  const viaP = selectDrills(q({ goal: '로테이션', lane: 'prep', facet: '회전 준비', kit: ['p', 'w'] }), allOk);
  assert.ok(viaP.picks.some((p) => p.drill.id === d.id));
  const none = selectDrills(q({ goal: '로테이션', lane: 'prep', facet: '회전 준비', kit: ['w'] }), allOk);
  const near = none.near.find((x) => x.drill.id === d.id)!;
  assert.ok(near && near.missing.need.length === 0 && near.missing.options.length > 0);
});
t('보류 · 숨김 · 촬영 대기 · 재생 불가는 막는다', () => {
  const pick = selectDrills(q({}), allOk).picks[0].drill;
  const held = availabilityOf({ drills: SELECTOR_DRILLS.map((d) => ({ id: d.id, playable: true, held: d.id === pick.id })), exercises: [] });
  assert.ok(!selectDrills(q({}), held).picks.some((p) => p.drill.id === pick.id));
  const hidden = availabilityOf({ drills: SELECTOR_DRILLS.filter((d) => d.id !== pick.id).map((d) => ({ id: d.id, playable: true })), exercises: [] });
  assert.ok(!selectDrills(q({}), hidden).picks.some((p) => p.drill.id === pick.id));
  const broken = availabilityOf({ drills: SELECTOR_DRILLS.map((d) => ({ id: d.id, playable: d.id !== pick.id })), exercises: [] });
  const r = selectDrills(q({}), broken);
  assert.ok(!r.picks.some((p) => p.drill.id === pick.id));
  assert.ok((r.blocked['재생 불가'] ?? 0) >= 1);
  const later = availabilityOf({ drills: SELECTOR_DRILLS.map((d) => ({ id: d.id, playable: true, later: d.id === pick.id })), exercises: [] });
  assert.ok(!selectDrills(q({}), later).picks.some((p) => p.drill.id === pick.id));
  for (const d of SELECTOR_DRILLS.filter((x) => x.deferred)) {
    for (const goal of d.goals) assert.ok(!selectDrills(q({ goal, level: 3, lane: 'learn' }), allOk).picks.some((p) => p.drill.id === d.id), `${d.n}`);
  }
});
t('파워 전용 70 은 드릴로 안 나오고 파워에서만 자기 운동 ID', () => {
  for (const lane of ['main', 'learn', 'prep', 'throw'] as const) assert.ok(!selectDrills(q({ goal: '전신 파워', lane, level: 3 }), allOk).picks.some((p) => p.drill.n === 70));
  const r = selectDrills(q({ goal: '전신 파워', lane: 'power', level: 3 }), allOk);
  assert.deepEqual(r.picks.map((p) => [p.route.kind, p.route.id]), [['exercise', N70_POWER]]);
});
t('파워 — 운동 ID 의 공개 · 재생으로만 판단', () => {
  const r = selectDrills(q({ goal: '블록', lane: 'power', level: 3 }), allOk);
  const p63 = r.picks.find((p) => p.drill.n === 63);
  assert.ok(p63 && p63.route.kind === 'exercise' && p63.route.id === N63_POWER && p63.title === '앞다리 블록 메디신볼 회전 스로우 (큰 공)');
  const noEx = availabilityOf({ drills: SELECTOR_DRILLS.map((d) => ({ id: d.id, playable: true })), exercises: [] });
  assert.equal(selectDrills(q({ goal: '블록', lane: 'power', level: 3 }), noEx).picks.length, 0);
});
t('공 크기 확정 전은 드릴 · 파워 모두 막는다', () => {
  const prov = SELECTOR_DRILLS.filter((d) => d.provisional);
  assert.equal(prov.length, 10);
  for (const d of prov)
    for (const goal of d.goals)
      for (const lane of ['main', 'learn', 'power'] as const) assert.ok(!selectDrills(q({ goal, lane, level: 3 }), allOk).picks.some((p) => p.drill.id === d.id), `${d.n}`);
});
t('공을 놓지 않기 · 던지기 칸', () => {
  for (const p of selectDrills(q({ noRelease: true, level: 3 }), allOk).picks) assert.equal(p.drill.release, false);
  for (const p of selectDrills(q({ lane: 'throw', level: 3 }), allOk).picks) assert.equal(p.drill.release, true);
});
t('팔 각도는 그 각도를 골랐을 때만', () => {
  const angled = SELECTOR_DRILLS.filter((d) => d.mode);
  assert.equal(angled.length, 4);
  /* 넷 다 촬영 대기 — 움직임 칸에도 안 보인다(채우지 않는다) */
  for (const d of angled) {
    assert.ok(d.deferred);
    assert.ok(!facetsFor(d.goals[0], 'main').includes(d.mode!));
  }
  /* 촬영을 마친 것처럼 둔 사본으로 각도 규칙만 본다 */
  const ready = angled.map((d) => ({ ...d, drill: true, deferred: undefined }));
  const avail = availabilityOf({ drills: ready.map((d) => ({ id: d.id, playable: true })), exercises: [] });
  for (const d of ready) {
    const base = { goal: d.goals[0], level: 3 as const, kit: ALL_KIT };
    assert.ok(!selectDrills(q(base), avail, ready).picks.some((p) => p.drill.id === d.id), `${d.n} 각도 없이`);
    assert.ok(selectDrills(q({ ...base, facet: d.mode! }), avail, ready).picks.some((p) => p.drill.id === d.id), `${d.n} 각도 고름`);
  }
});
t('준비 · 본훈련 구분', () => {
  const r = selectDrills(q({ goal: '역방향 팔 동작', lane: 'prep', level: 0, kit: ['p', 'rear'] }), allOk);
  assert.ok(r.picks.length > 0);
  for (const p of r.picks) assert.equal(p.role, '준비');
  for (const p of selectDrills(q({}), allOk).picks) assert.ok(p.role === '본훈련' || p.role === '준비');
});
t('지정 장비', () => {
  const r = selectDrills(q({ goal: '로테이션', want: 'a', level: 3 }), allOk);
  for (const p of r.picks) assert.ok(p.drill.need.includes('a') || p.drill.alt.some((o) => o.includes('a')));
});
t('빠른 고르기 · 하나씩 빼기', () => {
  for (const label of ['상급자 워밍업', '피벗 워밍업', '작은 공', '큰 공']) assert.ok(PRESETS.some((p) => p.label === label), label);
  const big = applyPreset(q({ kit: [] }), PRESETS.find((p) => p.label === '큰 공')!);
  assert.deepEqual([...big.kit], ['l']);
  assert.deepEqual(removeKit(big.kit, 'l'), []);
  const adv = applyPreset(q({ kit: [] }), PRESETS.find((p) => p.label === '상급자 워밍업')!);
  assert.equal(adv.lane, 'prep');
  assert.equal(adv.level, 3);
  assert.deepEqual(selectDrills(adv, allOk).picks.map((p) => p.drill.n), [20]);
  const pivot = applyPreset(q({ kit: [] }), PRESETS.find((p) => p.label === '피벗 워밍업')!);
  assert.ok(selectDrills(pivot, allOk).picks.some((p) => p.drill.n === 59));
});
t('둘러보기 — 새 이름 · 예전 이름 모두로 찾고 ID 는 그대로', async () => {
  const { browseDrills, EMPTY_DRILL_VIEW } = await import('~/library/drill-browse');
  const live = { id: N63_DRILL, title: '회전 앞다리 슬램 (큰 공)', category: '메디신볼 드릴', focusPoints: ['브레이크'], equipment: ['메디신볼'], stage: '기초', sortOrder: 1 };
  const other = { ...live, id: byN(0).id, title: byN(0).title };
  const shown = [live, other].map(withApprovedTitle);
  assert.equal(shown[0].title, '앞다리 블록 회전 스로우 (큰 공)');
  assert.equal(shown[0].id, N63_DRILL);
  assert.equal(shown[1], other);
  for (const query of ['회전 앞다리 슬램', '앞다리 블록 회전']) assert.deepEqual(browseDrills(shown, { ...EMPTY_DRILL_VIEW, query }, () => false).map((g) => g.id), [N63_DRILL], query);
});
t('둘러보기 — 승인된 종류와 목적은 각각 검색하고 원본 3D 요소는 보존한다', async () => {
  const { browseDrills, EMPTY_DRILL_VIEW, classifiedDrills } = await import('~/library/drill-browse');
  const input = SELECTOR_DRILLS.map(d => ({ id: d.id, title: d.liveTitle ?? d.title, category: d.deferred ? '나중에 촬영' : '구분', focusPoints: ['스로잉'], equipment: [], stage: d.stage, sortOrder: d.n }));
  const rows = classifiedDrills(input);
  assert.equal(rows.length, 157);
  for (const d of SELECTOR_DRILLS.filter(d => !d.powerOnly)) {
    for (const category of d.kind.split(' / ')) for (const goal of d.goals) {
      const found = browseDrills(rows, { ...EMPTY_DRILL_VIEW, filters: { ...EMPTY_DRILL_VIEW.filters, category: [category + ' 드릴'], focusPoints: [goal] } }, () => false);
      assert.ok(found.some(x => x.id === d.id), d.title + category + goal);
    }
  }
  assert.ok(input.every(x => x.focusPoints[0] === '스로잉'));
});
t('도구를 지정하면 다른 도구나 맨몸으로 채우지 않는다', () => {
  const selected = applyPreset(q({ goal: '블록', level: 0, kit: ['f', 'oh', 't', 'walk'] }), PRESETS.find((p) => p.label === '큰 공')!);
  const picks = selectDrills(selected, allOk).picks;
  assert.ok(picks.length > 0);
  for (const p of picks) assert.ok(p.drill.need.includes('l'), p.title);
  assert.equal(selectDrills({ ...selected, kit: [] }, allOk).picks.length, 0);
});
t('운동 영상에서도 같은 파워 이름과 예전 이름을 찾는다', async () => {
  const { matchesQuery, searchTerms } = await import('~/library/browse');
  const { withPowerTitle } = await import('@/lib/mechanics/drill-selector');
  const row = {id: N63_POWER, title: '회전 앞다리 메디신볼 슬램 (큰 공)', category:'파워', equipment:['메디신볼'], bodyParts:[], intensity:''};
  const view = withPowerTitle(row);
  assert.equal(view.title, '앞다리 블록 메디신볼 회전 스로우 (큰 공)');
  assert.equal(view.id, row.id);
  for (const name of [view.title, row.title]) assert.ok(matchesQuery(view, searchTerms(name)));
});
t('수량 라벨', () => {
  assert.equal(missingLabel({ need: ['d', 'd2'], options: [] }), '밴드 2개');
  assert.equal(missingLabel({ need: ['p', 'p2'], options: [] }), '플라이오볼 2개');
});
t('처음 값 — 고른 값 > 메커니즘 장비 · 난이도 > 기본', () => {
  const base = initialQuery({});
  assert.deepEqual(base.kit, ['b']);
  assert.equal(base.level, 1);
  assert.equal(base.goal, GOALS[0]);
  const fromProgram = initialQuery({ programGear: ['밴드'], levelKey: 'advanced' });
  assert.deepEqual([...fromProgram.kit].sort(), ['b', 'd']);
  assert.equal(fromProgram.level, 3);
  const saved = { ...base, goal: '블록', kit: ['l'] };
  assert.equal(initialQuery({ saved, programGear: ['밴드'], levelKey: 'intro' }), saved);
  assert.equal(initialQuery({ saved: { ...base, goal: '없는 목적' } }).goal, GOALS[0]);
  assert.equal(levelFromKey('bogus'), null);
});
t('기존 장비 · 난이도 이어 받기', () => {
  assert.deepEqual(kitFromProgram(['밴드', '워터백', '메디신볼', '맨몸']).sort(), ['a', 'b', 'd']);
  assert.ok(LANES.some((l) => l.value === 'prep') && LANES.some((l) => l.value === 'power'));
});

/* ---------------- 검수 입력과 대조(있을 때) ---------------- */
const QA = '.next/mech-qa';
if (existsSync(`${QA}/candidate.json`) && existsSync(`${QA}/selector.js`) && existsSync(`${QA}/ids.json`)) {
  const candidate = JSON.parse(readFileSync(`${QA}/candidate.json`, 'utf8'));
  const ids = JSON.parse(readFileSync(`${QA}/ids.json`, 'utf8'));
  const equipment = JSON.parse(readFileSync(`${QA}/equipment.json`, 'utf8'));
  t('158 실제 ID 연결 그대로', () => {
    assert.deepEqual(new Set(SELECTOR_DRILLS.map((d) => d.id)), new Set(ids.map((x: { id: string }) => x.id)));
    const powers = new Set(ids.filter((x: { powerid: string | null }) => x.powerid).map((x: { powerid: string }) => x.powerid));
    assert.deepEqual(new Set(SELECTOR_DRILLS.flatMap((d) => (d.power ? [d.power.id] : []))), powers);
  });
  t('원래 선택기와 같은 답(실행 가능 ID 전부일 때)', () => {
    const require = createRequire(import.meta.url);
    const testSelector = require(`${process.cwd()}/${QA}/selector.js`);
    const ref = testSelector(candidate, equipment, { rules: [] });
    const lanes: [SelectorQuery['lane'], string][] = [['main', ''], ['learn', '학습'], ['prep', '준비'], ['throw', '던지기'], ['power', '파워']];
    const kits = [ALL_KIT, ['b'], ['b', 'n'], ['a', 'walk', 'oh', 'step'], ['l', 't', 'walk', 'oh', 'f', 'y'], ['s', 't', 'walk'], ['d', 'd2', 'fix', 'post'], ['p', 'w', 'n', 'rear'], []];
    let n = 0;
    for (const goal of GOALS)
      for (const [lane, legacyLane] of lanes)
        for (let level = 0; level <= 3; level++)
          for (const kit of kits)
            for (const noRelease of [false, true]) {
              const theirs = ref.choose({ target: goal, lane: legacyLane, lv: level, kit, noRelease }).res.map((p: { d: { n: number } }) => p.d.n);
              const ours = selectDrills({ goal, facet: null, lane, level: level as 0, kit, want: null, noRelease }, allOk).picks.map((p) => p.drill.n);
              assert.deepEqual(ours, theirs, `${goal}/${lane}/${level}/${kit.join(',')}/${noRelease}`);
              n++;
            }
    assert.ok(n > 1000);
  });
} else {
  console.log('검수 입력 없음 — 실제 ID · 원래 선택기 대조는 건너뜀');
}

for (const [name, fn] of tests) {
  try {
    await fn();
    pass++;
  } catch (e) {
    fails.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
console.log(`mechanics-selector: ${pass} 통과 · ${fails.length} 실패`);
for (const f of fails) console.log(`  ✗ ${f}`);
process.exit(fails.length ? 1 : 0);
