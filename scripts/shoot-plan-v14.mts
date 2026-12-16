/**
 * 촬영 계획 version 14(2026-12-16 김민) — 촬영 일정을 새로 짠다.
 *
 *   "분류를 실내에서 메디신볼, 공 던지는거. 실내 웨이트 + 실내에서 가능한거. 그다음 나머지 실외에서 뛰면서 넓은 공간 필요한거."
 *   "그 안에서도 운동장비에 따라서가 가장 중요해. 한 촬영구도, 같은 장비로 최대한 많이 찍어야 해. 어떤 기능인지는 상관없어 — 시범이니까."
 *
 * ■ 무엇을 찍나 — 숨기지 않았고 우리 영상(videoPath)이 아직 없는 운동 · 드릴 전부(지난 계획 밖에 있던 12월 새 운동까지). 빼는 것 둘:
 *   - 파워에 복사해 둔 드릴(같은 참고 영상) — 드릴을 찍으면 같은 영상이 저절로 붙는다(app/actions/shoot.ts attachShootClip)
 *   - '나중에 촬영' 분류의 운동 · 드릴 전부(2026-12-16 김민: "나중에 촬영은 넣지마") — 인스타 연결 드릴도 이 분류면 뺀다
 * ■ 세 칸
 *   1 실내 · 던지기  — 공이 손을 떠나는 것: 메디신볼을 던지는 것 · 야구공 · 플라이오볼(드롭 캐치 · 벽 던지기 포함)
 *   2 실내 · 웨이트  — 나머지 실내(기구 · 밴드 · 워터백 · 매트 · 제자리 점프 · 몸풀기)
 *   3 야외          — 맨몸으로 옆 · 앞으로 뛰어 나가는 것(바운드 · 스프린트 · 셔플 …)
 * ■ 칸 안 — 촬영 자리(같은 구도) → 같은 장비 묶음 → 자세(서서 → 무릎 → 네발 → 엎드려 → 옆 → 누워 → 앉아, 카메라를 점점 낮춘다) →
 *   같은 동작(큰 공 · 작은 공)끼리 → 이름. 운동인지 드릴 · 암케어인지는 안 본다.
 * ■ 미룸(later)으로 체크해 둔 것은 rescheduledAt 을 지금으로 — 새 일정에서 다시 찍을 차례. 찍은 것(영상 있음)은 '촬영 완료'로 모은다.
 *
 *   node --env-file=.env --import ./scripts/alias-register.mjs scripts/shoot-plan-v14.mts           # 무엇이 되나만
 *   node --env-file=.env --import ./scripts/alias-register.mjs scripts/shoot-plan-v14.mts --write   # 쓰기
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '@/lib/prisma';
import {
  BREAK_EVERY,
  BREAK_MINUTES,
  DONE_WEEK_LABEL,
  MOVE_MINUTES,
  SETUP_MINUTES,
  SWAP_MINUTES,
  bucketOf,
  demoCue,
  loadOf,
  postureOf,
  POSTURES,
  shotMinutes,
  stationOf,
  type Bucket,
  type PlanItem,
  type Posture,
  type PlanStation,
  type PlanWeek,
  type ShootExercise,
  type ShootPlan,
  type Station,
} from '@/lib/shoot/schedule';

const FILE = new URL('../lib/shoot/plan-data.json', import.meta.url);
const write = process.argv.includes('--write');
const plan = JSON.parse(readFileSync(FILE, 'utf8')) as ShootPlan;
if (plan.version >= 14) {
  console.log(`이미 version ${plan.version} — 멈춤`);
  process.exit(0);
}
const now = new Date();

const [exercises, drills, checks] = await Promise.all([
  prisma.exerciseVideo.findMany({
    where: { hiddenAt: null },
    select: {
      id: true, title: true, category: true, equipment: true, videoPath: true, referenceVideoId: true,
      bodyParts: true, movementPattern: true, intensity: true, holdSeconds: true, perSide: true,
    },
  }),
  prisma.mechanicsGuide.findMany({
    where: { hiddenAt: null },
    select: { id: true, title: true, category: true, equipment: true, videoPath: true, referenceVideoId: true, stage: true },
  }),
  prisma.shootCheck.findMany({ select: { exerciseId: true, status: true } }),
]);
await prisma.$disconnect();

const status = new Map(checks.map((c) => [c.exerciseId, c.status]));
const oldItem = new Map<string, { week: PlanWeek; item: PlanItem }>();
for (const w of plan.weeks) for (const s of w.stations) for (const it of s.items) oldItem.set(it.exerciseId, { week: w, item: it });

/* ─────────── 무엇을 찍나 ─────────── */

const drillRefs = new Map(drills.filter((d) => d.referenceVideoId).map((d) => [d.referenceVideoId!, d]));
const copyOf = (e: (typeof exercises)[number]) =>
  e.category === '파워' && e.referenceVideoId ? drillRefs.get(e.referenceVideoId) : undefined;

const covered: string[] = [];
const stale: string[] = [];
const laterKept: string[] = [];
type Raw = {
  id: string;
  kind: 'exercise' | 'drill';
  title: string;
  category: string;
  equipment: string[];
  ex?: ShootExercise;
  stage?: string | null;
};
const pool: Raw[] = [];
for (const e of exercises) {
  if (e.videoPath) continue;
  const drill = copyOf(e);
  if (drill) {
    (drill.videoPath ? stale : covered).push(`${e.title} ← ${drill.title}`);
    continue;
  }
  if (e.category === '나중에 촬영') {
    laterKept.push(e.title);
    continue;
  }
  pool.push({
    id: e.id, kind: 'exercise', title: e.title, category: e.category, equipment: e.equipment,
    ex: { ...e, oldVideo: null },
  });
}
for (const d of drills) {
  if (d.videoPath) continue;
  if (d.category === '나중에 촬영') {
    laterKept.push(d.title);
    continue;
  }
  pool.push({ id: d.id, kind: 'drill', title: d.title, category: d.category, equipment: d.equipment, stage: d.stage });
}

/* ─────────── 장비 — 장비 칸에 없는 것(폼롤러 · 막대 · 랜드마인 …)은 이름에서 ─────────── */

const FROM_TITLE: [RegExp, string][] = [
  [/폼롤러/, '폼롤러'],
  [/막대|PVC/i, '막대'],
  [/랜드마인/, '랜드마인'],
  [/보수볼/, '보수볼'],
  [/미니밴드/, '미니밴드'],
  [/불가리안|Bulgarian/i, '불가리안 백'],
];
/** 앞일수록 그 장비로 자리를 세운다(벤치 · 박스 · 밴드는 받치는 것이라 뒤) */
const GEAR_RANK = [
  '메디신볼', '플라이오볼', '야구공', '머신', '케이블', '랜드마인', '바벨', 'TRX', '철봉', '원판', '케틀벨', '덤벨',
  '워터백', '워터볼', '불가리안 백', '짐볼', '보수볼', '폼롤러', '막대', '미니밴드', '밴드', '박스', '벤치',
];
function gearOf(x: { title: string; equipment: string[] }): string[] {
  const g = new Set(x.equipment.filter((e) => e !== '맨몸'));
  for (const [re, name] of FROM_TITLE) if (re.test(x.title)) g.add(name);
  if (g.has('미니밴드')) g.delete('밴드');
  if (g.has('랜드마인')) g.delete('바벨');
  const rank = (e: string) => (GEAR_RANK.includes(e) ? GEAR_RANK.indexOf(e) : GEAR_RANK.length);
  return [...g].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'ko'));
}
const gearRank = (g: string[]) => (g.length ? GEAR_RANK.indexOf(g[0]) : -1);

/* ─────────── 세 칸 ─────────── */

const THROW = /스로우|슬램|토스|패스|샷풋|숏풋|던지기/;
const RUN_OUT = /바운드|스프린트|셔플|스킵|카리오카|백 페달|브로드 점프|허들|셔틀|대시|템포 런/;

type Part = 'throw' | 'weight' | 'outdoor';
function partOf(r: Raw): Part {
  const eq = r.equipment;
  if (eq.includes('야구공') || eq.includes('플라이오볼')) return 'throw';
  if (eq.includes('메디신볼') && (r.kind === 'drill' || THROW.test(r.title))) return 'throw';
  if (!gearOf(r).length && RUN_OUT.test(r.title)) return 'outdoor';
  return 'weight';
}

/* ─────────── 촬영 자리 ─────────── */

const STATION_ORDER: Record<Part, Station[]> = {
  throw: ['메디신볼 벽', '투구 그물'],
  weight: [
    '넓은 바닥(이동)', '매트', '공 · 워터백(벽 앞)', '밴드(고정 기둥)', '덤벨 · 케틀벨', '벤치', '박스', '철봉 · TRX',
    '랙 · 바벨 · 원판', '케이블', '머신',
  ],
  outdoor: ['넓은 잔디(이동)'],
};
const BAG = ['워터백', '워터볼', '짐볼', '불가리안 백', '보수볼'];
/*
 * 구도(자세) — schedule.ts postureOf 에 이름으로 못 가르는 것 몇을 더한다. 어깨 '90/90'(팔을 90도로 든 자세)은 서서 하는데
 * postureOf 는 고관절 90/90(앉아)으로 본다.
 */
const POSTURE_FIX: [RegExp, Posture][] = [
  [/돌핀/, '네발'],
  [/폼롤러 흉추|암바/, '누워'],
  [/펜던트/, '엎드려'],
  [/티비알리스/, '앉아'],
];
function postureFor(r: Pick<Raw, 'title' | 'category'>): Posture {
  const fix = POSTURE_FIX.find(([re]) => re.test(r.title));
  if (fix) return fix[1];
  const p = postureOf(r.title);
  if (
    p === '앉아' && /90\/90/.test(r.title) && !/시티드|앉아|롱싯|스트래들|프레첼|월 싯|하프 스플릿/.test(r.title) &&
    !['모빌리티', '워밍업', '회복 및 보강'].includes(r.category)
  )
    return '서서';
  return p;
}

function stationFor(r: Raw, part: Part): Station {
  const g = gearOf(r);
  if (part === 'outdoor') return '넓은 잔디(이동)';
  if (part === 'throw') {
    /* 메디신볼 · 플라이오볼 벽(던지기 · 드롭 캐치) → 투구 그물(야구공 · 플라이오볼 드릴) */
    return g[0] === '메디신볼' || r.kind === 'exercise' ? '메디신볼 벽' : '투구 그물';
  }
  if (r.kind === 'drill') {
    if (g.some((e) => BAG.includes(e))) return '공 · 워터백(벽 앞)';
    if (g.includes('밴드') || g.includes('미니밴드')) return '밴드(고정 기둥)';
    return postureFor(r) === '서서' ? '넓은 바닥(이동)' : '매트';
  }
  const base = stationOf(r.ex!);
  if (g.every((e) => ['폼롤러', '막대'].includes(e))) {
    /* 맨몸 · 폼롤러 · 막대 — 서서 하는 것은 넓은 바닥, 바닥에 내려가면 매트 */
    if (g.includes('폼롤러')) return '매트';
    return postureFor(r) === '서서' || base === '넓은 바닥(이동)' ? '넓은 바닥(이동)' : '매트';
  }
  if (base !== '넓은 바닥(이동)' && base !== '매트') return base;
  /* 유산소 · 캐리처럼 이름으로 넓은 바닥에 간 것도 장비가 있으면 그 장비 자리로 */
  const by: [string[], Station][] = [
    [['머신'], '머신'], [['케이블'], '케이블'], [['바벨', '원판', '랜드마인'], '랙 · 바벨 · 원판'], [['철봉', 'TRX'], '철봉 · TRX'],
    [['박스'], '박스'], [['벤치'], '벤치'], [['덤벨', '케틀벨'], '덤벨 · 케틀벨'], [[...BAG, '메디신볼'], '공 · 워터백(벽 앞)'],
    [['밴드', '미니밴드'], '밴드(고정 기둥)'],
  ];
  return by.find(([eqs]) => g.some((e) => eqs.includes(e)))?.[1] ?? base;
}

/* ─────────── 한 줄(Row) ─────────── */

type Row = {
  raw: Raw;
  part: Part;
  station: Station;
  gear: string[];
  posture: Posture;
  family: string;
  warm: boolean;
  item: Omit<PlanItem, 'no' | 'at' | 'breakAfter' | 'station'>;
};
const FAMILY = (t: string) =>
  t.replace(/\s*\((큰|작은) (공|메디신볼)\)\s*$/, '').replace(/^P\d+\s+/, '').trim();

const DRILL_BUCKET: Record<string, Bucket> = {
  '스로잉 드릴': '스로잉 드릴',
  '메디신볼 드릴': '메디신볼 드릴',
};
const rescheduledAt = now.toISOString();
const rows: Row[] = pool.map((r) => {
  const part = partOf(r);
  const old = oldItem.get(r.id)?.item;
  const later = status.get(r.id) === 'later';
  let item: Row['item'];
  if (r.kind === 'exercise') {
    const bucket = bucketOf(r.ex!);
    item = {
      exerciseId: r.id, title: r.title, bucket, equipment: r.equipment, minutes: shotMinutes(r.ex!),
      load: loadOf(r.ex!), cue: demoCue(r.ex!, bucket), perSide: r.ex!.perSide,
    };
  } else {
    item = {
      exerciseId: r.id, title: r.title, kind: 'drill',
      bucket: old?.bucket ?? DRILL_BUCKET[r.category] ?? (part === 'throw' ? '스로잉 드릴' : '무브먼트 패턴 드릴'),
      equipment: r.equipment, minutes: old?.minutes ?? 2, load: old?.load ?? 1, cue: old?.cue ?? '3회',
      perSide: old?.perSide ?? false,
      ...((r.stage ?? old?.group) ? { group: r.stage ?? old?.group } : {}),
    };
  }
  if (later) item.rescheduledAt = rescheduledAt;
  return {
    raw: r,
    part,
    station: stationFor(r, part),
    gear: gearOf(r),
    posture: postureFor(r),
    family: FAMILY(r.title),
    warm: item.bucket === '모빌리티' || item.bucket === '유산소',
    item,
  };
});

/* ─────────── 차례 · 시각 ─────────── */

const gearKey = (g: string[]) => g.join('+') || '맨몸';
function orderRows(list: Row[]): Row[] {
  return [...list].sort(
    (a, b) =>
      gearRank(a.gear) - gearRank(b.gear) ||
      a.gear.length - b.gear.length ||
      gearKey(a.gear).localeCompare(gearKey(b.gear), 'ko') ||
      POSTURES.indexOf(a.posture) - POSTURES.indexOf(b.posture) ||
      Number(b.warm) - Number(a.warm) ||
      a.family.localeCompare(b.family, 'ko') ||
      a.raw.title.localeCompare(b.raw.title, 'ko') ||
      a.raw.id.localeCompare(b.raw.id)
  );
}

function layout(
  week: number,
  groups: { station: Station; rows: { item: Row['item']; key: string }[] }[],
  extra: Partial<PlanWeek>
): PlanWeek {
  let clock = SETUP_MINUTES;
  let since = 0;
  let n = 0;
  let prevKey: string | null = null;
  const stations: PlanStation[] = [];
  const load: Partial<Record<Bucket, number>> = {};
  for (const g of groups) {
    if (!g.rows.length) continue;
    if (stations.length) {
      clock += MOVE_MINUTES;
      since += MOVE_MINUTES;
      prevKey = null;
    }
    const start = clock;
    const items: PlanItem[] = [];
    for (const { item: base, key } of g.rows) {
      if (prevKey !== null && prevKey !== key) {
        clock += SWAP_MINUTES;
        since += SWAP_MINUTES;
      }
      prevKey = key;
      const item: PlanItem = {
        ...base,
        no: `${week}-${String(++n).padStart(2, '0')}`,
        station: g.station,
        at: Math.round(clock * 10) / 10,
        breakAfter: false,
      };
      items.push(item);
      load[item.bucket] = Math.round(((load[item.bucket] ?? 0) + item.load) * 10) / 10;
      clock += item.minutes;
      since += item.minutes;
      if (since >= BREAK_EVERY) {
        item.breakAfter = true;
        clock += BREAK_MINUTES;
        since = 0;
      }
    }
    stations.push({ station: g.station, start: Math.round(start * 10) / 10, end: Math.round(clock * 10) / 10, items });
  }
  return { week, end: Math.round(clock * 10) / 10, stations, load, ...extra };
}

function partWeek(week: number, part: Part, extra: Partial<PlanWeek>): PlanWeek {
  const mine = rows.filter((r) => r.part === part);
  return layout(
    week,
    STATION_ORDER[part].map((station) => ({
      station,
      rows: orderRows(mine.filter((r) => r.station === station)).map((r) => ({ item: r.item, key: gearKey(r.gear) })),
    })),
    extra
  );
}

/* 지난 계획에서 찍은 것(영상 있음) — 촬영 완료로. 숨긴 것은 뺀다 */
const visible = new Map<string, { title: string; videoPath: string | null }>([
  ...exercises.map((e) => [e.id, e] as const),
  ...drills.map((d) => [d.id, d] as const),
]);
const poolIds = new Set(pool.map((r) => r.id));
const doneWeekOld = plan.weeks.find((w) => w.label === DONE_WEEK_LABEL);
const doneRows = new Map<Station, PlanItem[]>();
for (const w of [doneWeekOld, ...plan.weeks.filter((w) => w !== doneWeekOld)]) {
  for (const s of w?.stations ?? [])
    for (const it of s.items) {
      const v = visible.get(it.exerciseId);
      /* 영상이 없으면 아직 안 찍은 것 — 촬영 완료에 넣지 않는다(일정 밖으로 뺀 나중에 촬영 · 파워 복사본) */
      if (!v?.videoPath || poolIds.has(it.exerciseId)) continue;
      doneRows.set(s.station, [...(doneRows.get(s.station) ?? []), { ...it, title: v.title }]);
    }
}
const ALL_ORDER: Station[] = [...new Set([...STATION_ORDER.weight, ...STATION_ORDER.throw, '넓은 잔디(이동)', '잔디 · 밴드 기둥'] as Station[])];
const doneGroups = [...doneRows.keys()]
  .sort((a, b) => ALL_ORDER.indexOf(a) - ALL_ORDER.indexOf(b))
  .map((station) => ({
    station,
    rows: doneRows.get(station)!.map((it) => ({
      /* 자리 · 번호 · 시각은 layout 이 새로 단다 · 찍은 것이라 다시 일정 표시는 뗀다 */
      item: Object.fromEntries(
        Object.entries(it).filter(([k]) => !['no', 'at', 'breakAfter', 'station', 'rescheduledAt'].includes(k))
      ) as Row['item'],
      key: [...it.equipment].sort().join('+'),
    })),
  }));

const weeks: PlanWeek[] = [
  partWeek(1, 'throw', { label: '실내 · 던지기' }),
  partWeek(2, 'weight', { label: '실내 · 웨이트' }),
  partWeek(3, 'outdoor', { label: '야외', outdoor: true }),
  { week: 4, end: 0, stations: [], load: {}, deferred: true },
  layout(5, doneGroups, { label: DONE_WEEK_LABEL }),
];
const next: ShootPlan = { ...plan, version: 14, createdOn: now.toISOString().slice(0, 10), weeks };

/* ─────────── 확인 ─────────── */

const fmt = (m: number) => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;
for (const w of weeks.slice(0, 3)) {
  const n = w.stations.reduce((a, s) => a + s.items.length, 0);
  console.log(`\n■ ${w.week} ${w.label} — ${n}개 · 약 ${fmt(w.end)}`);
  for (const s of w.stations) {
    console.log(`  ${s.station} ${s.items.length}개 (${fmt(s.start)}~${fmt(s.end)})`);
    const byGear = new Map<string, Map<string, string[]>>();
    for (const it of s.items) {
      const r = rows.find((x) => x.raw.id === it.exerciseId)!;
      const gk = gearKey(r.gear);
      const pm = byGear.get(gk) ?? new Map<string, string[]>();
      pm.set(r.posture, [...(pm.get(r.posture) ?? []), `${it.no} ${it.title}`]);
      byGear.set(gk, pm);
    }
    for (const [gk, pm] of byGear)
      for (const [p, its] of pm) console.log(`    [${gk} · ${p}] ${its.length} — ${its.join(' / ')}`);
  }
}
console.log(`\n■ 촬영 완료 ${weeks[4].stations.reduce((a, s) => a + s.items.length, 0)}개`);
console.log(`■ 미룸이던 것 다시 일정에 ${rows.filter((r) => r.item.rescheduledAt).length}개`);
console.log(`■ 뺌 — 파워 복사본(드릴을 찍으면 같이 붙음) ${covered.length}개, '나중에 촬영' ${laterKept.length}개`);
if (stale.length) console.log(`■ 확인 — 드릴은 찍었는데 파워 복사본에 영상이 없다: ${stale.join(', ')}`);

const ids = weeks.flatMap((w) => w.stations.flatMap((s) => s.items.map((i) => i.exerciseId)));
if (new Set(ids).size !== ids.length) throw new Error('같은 운동이 두 번 들었다');

if (write) {
  writeFileSync(FILE, JSON.stringify(next, null, 1) + '\n');
  console.log('\nlib/shoot/plan-data.json 씀(version 14)');
} else console.log('\n--write 로 쓴다.');
