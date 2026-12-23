/**
 * 비시즌 구속 훈련 16주 일정의 앱 화면(native/src/pitch/velocity-*.tsx)을 실제로 그리고 눌러 본다(VELO-16W-01).
 *   node --import ./scripts/alias-register.mjs scripts/throwing-velo-ui-test.mjs
 * 화면 세 파일과 서버 동작 · 상태 전이는 진짜 코드다. 폰에만 있는 조각(단추 · 메뉴 · 영상 · 통신)만 흉내로 바꾸고, DB 는 메모리(throwing-velo-harness.mjs).
 * 모양 · 간격 · 터치 · 자판은 보지 않는다 — 시뮬레이터에서 따로 확인한다.
 */
import assert from 'node:assert/strict';
import { createRequire, registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { find, installFakeDom } from './guide-card-render/fake-dom.mjs';
import { A, PAIN, START, test, velo } from './throwing-velo-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(`${REPO}/package.json`);
const ts = req('typescript');
const React = req('react');
const at = Object.fromEntries(['react', 'react/jsx-runtime', 'react-dom/client'].map((m) => [m, pathToFileURL(req.resolve(m)).href]));
const ui = { React, n: 0, props: new Map(), pick: () => -1, fault: null, rpc: null };
globalThis.__veloUi = ui;

/* 누를 것 · 적을 것은 번호를 단 요소로 그리고, 마지막으로 받은 속성을 번호로 찾는다 */
const KIT = `const u=globalThis.__veloUi,h=u.React.createElement;
const reg=(tag,kind)=>function C(p){const id=u.React.useRef(null);if(!id.current)id.current=kind+':'+(++u.n);u.props.set(id.current,p);return h(tag,{'data-k':id.current},kind==='action'?p.label:p.children)};`;
const STUBS = {
  'react-native': `${KIT}export const View=({children})=>h('div',null,children);export const Text=({children})=>h('span',null,children);export const TextInput=reg('i','input');export const StyleSheet={create:(x)=>x,hairlineWidth:1};`,
  '~/lib/rpc': `export class RpcError extends Error{constructor(c){super(c);this.code=c}};export const markWrite=()=>{};export const rpc=(...a)=>globalThis.__veloUi.rpc(...a);`,
  '~/lib/ui': `export const withAlpha=(c)=>c;`,
  '~/shell/press': `${KIT}export const Press=reg('button','press');`,
  '~/shell/action-button': `${KIT}export const ActionButton=reg('button','action');`,
  '~/shell/app-dialog': `const u=globalThis.__veloUi;export const showAppMenu=(o,cb)=>cb(u.pick(o.options));export const showAppAlert=(t,m,b)=>b[u.pick(b.map((x)=>x.text))]?.onPress?.();`,
  '~/training/screen': `const h=globalThis.__veloUi.React.createElement;export const SectionHead=({title,desc})=>h('div',null,h('span',null,title),h('span',null,desc));export const s=new Proxy({},{get:()=>({})});`,
  '~/workout/parts': `export const ExerciseVideo=(p)=>globalThis.__veloUi.React.createElement('div',null,'[영상 '+p.path+']');`,
};
registerHooks({
  resolve(s, context, next) {
    if (at[s]) return { url: at[s], shortCircuit: true };
    if (STUBS[s]) return { url: `data:text/javascript,${encodeURIComponent(STUBS[s])}`, shortCircuit: true };
    if (s.startsWith('./velocity-')) return { url: pathToFileURL(`${REPO}/native/src/pitch/${s.slice(2)}${s === './velocity-request' ? '.ts' : '.tsx'}`).href, shortCircuit: true };
    return next(s, context);
  },
  load(url, context, next) {
    if (!url.startsWith('file:') || !url.endsWith('.tsx')) return next(url, context);
    const compilerOptions = { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 };
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions }).outputText };
  },
});
const doc = installFakeDom();
const { createRoot } = await import(at['react-dom/client']);
const screen = (f) => import(pathToFileURL(`${REPO}/native/src/pitch/${f}`).href);
const { useVeloWrite } = await screen('velocity-ui.tsx');
const { VelocityPlan } = await screen('velocity-plan.tsx');
const { throwingProgram } = await import('@/lib/mechanics/throwing-catalog');
const { VELO_END } = await import('@/lib/mechanics/throwing-velo');
const { mechanicsFoldOf } = await import('@/lib/mechanics/fold');

/* 통신 — JSON 으로 오간다. fault 'lost' 는 서버가 처리한 뒤 응답만 잃은 것, 'offline' 은 닿지 않은 것 */
ui.rpc = async (action, input) => {
  const name = action.replace('mechanics.', '');
  const call = async () => JSON.parse(JSON.stringify(await A[name](input === undefined ? undefined : JSON.parse(JSON.stringify(input)))));
  const fault = name.startsWith('load') ? null : ui.fault;
  if (!fault) return call();
  ui.fault = null;
  if (fault === 'lost') await call();
  throw new Error('network');
};

const colors = new Proxy({}, { get: (_, k) => String(k) });
let host, root;
function App({ first, other }) {
  const [loaded, setLoaded] = React.useState(first);
  const write = useVeloWrite(async () => setLoaded(await ui.rpc('mechanics.loadVelocityPlan', '')));
  return React.createElement(VelocityPlan, { program: throwingProgram('offseason-velocity'), loaded, other, fresh: true, write, toTop() {}, c: colors });
}
const act = (fn) =>
  React.act(async () => {
    await fn();
    for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
  });
const text = () => host.textContent;
const nodes = (kind) =>
  find(host, (n) => !!n.attributes['data-k']?.startsWith(kind)).map((n) => {
    const p = ui.props.get(n.attributes['data-k']);
    return { p, label: p.label ?? n.textContent };
  });
const buttons = () => [...nodes('action'), ...nodes('press')];
const has = (label) => buttons().some((b) => b.label.startsWith(label));
const enabled = (label) => buttons().some((b) => b.label.startsWith(label) && !b.p.disabled);
const looksRight = () => {
  const m = text().match(/.{0,20}(undefined|NaN|\[object|null).{0,20}/);
  assert.equal(m, null, `화면에 깨진 글: ${m?.[0]}`);
};
/** 앱을 새로 연 것처럼 다시 그린다 */
async function open(other = null) {
  if (root) await act(() => root.unmount());
  ui.props.clear();
  host = doc.createElement('div');
  root = createRoot(host);
  const first = await ui.rpc('mechanics.loadVelocityPlan', '');
  await act(() => root.render(React.createElement(App, { first, other })));
  looksRight();
}
async function tap(label) {
  const b = buttons().find((x) => x.label.startsWith(label) && !x.p.disabled);
  assert.ok(b, `누를 수 있는 '${label}' 이 없다: ${buttons().map((x) => x.label.slice(0, 20) + (x.p.disabled ? '(꺼짐)' : '')).join(' | ')}`);
  await act(() => b.p.onPress());
  looksRight();
}
async function fill(label, value) {
  const f = nodes('input').find((x) => x.p.accessibilityLabel === label);
  if (f) await act(() => f.p.onChangeText(String(value)));
}
async function checkAll(match = /./) {
  for (const b of nodes('press').filter((x) => x.p.accessibilityRole === 'checkbox' && match.test(x.label))) await act(() => b.p.onPress());
}
const choose = (want) => (options) => options.findIndex((o) => o.startsWith(want));
const dateOf = (n) => new Date(Date.parse(`${START}T00:00:00Z`) + (n - 1) * 86_400_000).toISOString().slice(0, 10);
const today = () => velo().days.find((d) => d.on === test.today);
const logs = () => [...test.logs.values()];
function reset() {
  test.row = null;
  test.logs.clear();
  test.blocked = null;
  test.today = '2026-12-23';
}
async function signUp() {
  reset();
  await open();
  for (const label of ['선발', '12월 28일', '스텝백', '드롭 스텝', '체감 60~70%']) await tap(label);
  await checkAll();
  await tap('16주 일정 시작');
  assert.equal(velo().startOn, START);
}
async function onDay(n) {
  test.today = dateOf(n);
  await open();
}
async function saveSet(reps = 5) {
  for (const [label, v] of [['실제 횟수', reps], ['거리(피트)', 60], ['거리(야드)', 10], ['시간(초)', 20], ['메모', '확인']]) await fill(label, v);
  await tap('이 세트 기록');
}
/** 화면에 보이는 단추만으로 동작 stopAt(없으면 끝)까지 진행한다 */
async function train(stopAt = VELO_END) {
  for (let guard = 0; guard < 300 && today().pos !== stopAt; guard++) {
    if (enabled('코치 확인 남기기')) {
      ui.pick = choose('코치가 확인');
      await tap('코치 확인 남기기');
    } else if (has('코치 지정 내용 남기기')) {
      await fill('코치가 정한 내용(120자 안)', '코치 지정');
      await tap('코치 지정 내용 남기기');
    } else if (today().pos === 'main.wb-config' && !today().form) await tap('전체 구성');
    else if (enabled('다음 동작')) await tap('다음 동작');
    else await saveSet();
  }
  assert.equal(today().pos, stopAt);
}

let groups = 0;
const t = async (name, fn) => {
  try {
    await fn();
    groups++;
  } catch (e) {
    console.error('FAIL', name, '\n    ', String(e?.message ?? e).split('\n').slice(0, 8).join(' | ').slice(0, 600));
    process.exitCode = 1;
  }
};

await t('등록 → 1일차 → 마침: 화면만으로 끝까지, 투구 기록 한 줄 · 다음 날짜', async () => {
  await signUp();
  assert.match(text(), /시작 전/);
  await onDay(1);
  await tap('오늘 훈련 시작');
  await train();
  assert.equal(enabled('오늘 훈련 마치기'), false, '강도를 고르기 전에는 마칠 수 없다');
  ui.pick = choose('60%');
  await tap('고르기');
  await tap('오늘 훈련 마치기');
  assert.deepEqual(logs().map((l) => [l.date, l.pitchCount, l.effortPct]), [[START, 25, 60]]);
  assert.match(text(), /오늘 기록을 마쳤습니다/);
  assert.match(text(), /다음 · 12월 29일/);
  assert.equal(has('오늘 훈련 시작'), false);
});

await t('응답을 잃은 뒤 같은 값으로 다시 — 한 번만 남고 이어진다', async () => {
  await signUp();
  await onDay(1);
  ui.fault = 'offline';
  await tap('오늘 훈련 시작');
  assert.equal(today(), undefined);
  assert.match(text(), /연결을 확인/);
  await tap('오늘 훈련 시작');
  ui.fault = 'lost';
  await saveSet(5);
  const rev = velo().rev;
  await tap('이 세트 기록');
  assert.equal(velo().rev, rev, '같은 요청은 다시 쓰지 않는다');
  assert.equal(today().sets.length, 1);
  assert.match(text(), /실제 · 5회/);
});

await t('응답을 잃은 뒤 값을 고쳐 다시 — 고친 값을 조용히 버리지 않는다', async () => {
  await signUp();
  await onDay(1);
  await tap('오늘 훈련 시작');
  ui.fault = 'lost';
  await saveSet(5);
  await saveSet(8);
  assert.match(text(), /앞서 보낸 기록이 이미 저장/, '이미 저장된 것을 알린다');
  assert.match(text(), /실제 · 5회/, '저장된 값을 보인다');
  await tap('실제 · 5회');
  await fill('실제 횟수', 8);
  await tap('고친 값 저장');
  assert.equal(today().sets[0].reps, 8);
  assert.doesNotMatch(text(), /앞서 보낸 기록/);
});

await t('응답을 잃은 마침 뒤 강도를 바꿔 다시 — 저장된 강도를 알린다', async () => {
  await signUp();
  await onDay(1);
  await tap('오늘 훈련 시작');
  await train();
  ui.pick = choose('60%');
  await tap('고르기');
  ui.fault = 'lost';
  await tap('오늘 훈련 마치기');
  ui.pick = choose('80%');
  await tap('60%');
  await tap('오늘 훈련 마치기');
  assert.deepEqual(logs().map((l) => l.effortPct), [60]);
  assert.match(text(), /앞서 보낸 기록이 이미 저장/);
  assert.match(text(), /체감 강도 60%/);
});

await t('진행 중 통증 — 다시 켜도 멈춤만 남고, 한 만큼 투구 기록에 남는다', async () => {
  await signUp();
  await onDay(1);
  await tap('오늘 훈련 시작');
  await train('main.pivot');
  test.blocked = PAIN;
  await open();
  for (const label of ['이 세트 기록', '다음 동작', '건너뛰기']) assert.equal(has(label), false, label);
  ui.pick = (o) => (o.some((x) => x.startsWith('통증')) ? choose('통증')(o) : choose('50%')(o));
  await tap('오늘 훈련 멈추기');
  assert.equal(today().status, 'stopped');
  assert.equal(logs().length, 1);
});

await t('가중구 날 — 재승인 뒤 시작, 자정이 지나면 휴식일에도 강도를 묻는다', async () => {
  await signUp();
  await onDay(34);
  assert.equal(has('오늘 훈련 시작'), false);
  await checkAll(/승인/);
  await tap('재승인 남기기');
  await tap('오늘 훈련 시작');
  await train('cool.band-forward');
  const throws = today().throws;
  await onDay(35);
  assert.match(text(), /체감 강도를 남기지 않은 투구/);
  ui.pick = choose('90%');
  await tap('강도 남기기');
  assert.deepEqual(logs().map((l) => [l.date, l.pitchCount, l.effortPct]), [[dateOf(34), throws, 90]]);
});

await t('가볍게 던진 날 — 실제로 느낀 낮은 강도도 그대로 남긴다', async () => {
  await signUp();
  await onDay(1);
  await tap('오늘 훈련 시작');
  await train();
  ui.pick = choose('20%');
  await tap('고르기');
  await tap('오늘 훈련 마치기');
  assert.deepEqual(logs().map((l) => l.effortPct), [20]);
});

await t('경기 날 — 경기 기록이 생겨 제한이 켜져도 이어서 마친다', async () => {
  await signUp();
  await onDay(104);
  await tap('원래 일정 그대로');
  await tap('재확인 남기기');
  await tap('오늘 훈련 시작');
  test.logs.set('game-1', { userId: 'test-user', date: test.today, sessionType: '경기', pitchCount: 88, createdAt: new Date() });
  test.blocked = mechanicsFoldOf({ todayKey: test.today, logsToday: logs(), checkins: [], age: 30 });
  assert.equal(test.blocked.because, 'armSpent');
  await open();
  await tap('오늘 경기 기록(88구) 연결');
  await train();
  await tap('오늘 훈련 마치기');
  assert.equal(today().status, 'done');
  assert.equal(logs().length, 1);
});

await t('지난 기록 — 달력에서 지난날을 누르면 계획과 함께 실제로 한 기록이 보인다', async () => {
  await signUp();
  await onDay(1);
  await tap('오늘 훈련 시작');
  await train('main.pivot');
  ui.pick = (o) => (o.some((x) => x === '시간 부족') ? choose('시간 부족')(o) : choose('50%')(o));
  await tap('오늘 훈련 멈추기');
  await onDay(3);
  const press = (n) => act(() => nodes('press').find((x) => x.p.accessibilityLabel?.includes(`${n}일차 `)).p.onPress());
  await press(1);
  assert.match(text(), /실제 기록 · 동작 11\/21 · 투구 10구 · 체감 강도 50% · 멈춘 까닭 시간 부족/);
  await press(1);
  await press(2);
  assert.doesNotMatch(text(), /실제 기록/, '하지 않은 날에는 기록을 지어내지 않는다');
});

await t('웨이트 묶음 — 미리보기에 두 운동의 시범 상태가 모두 보인다', async () => {
  await signUp();
  await onDay(1);
  await tap('웨이트 일정 등록');
  await tap('비시즌');
  for (const day of ['화', '목', '토']) await act(() => nodes('press').find((x) => x.label === day).p.onPress());
  await act(() => nodes('press').filter((x) => x.p.accessibilityRole === 'radio' && x.label.startsWith('12월 28일')).at(-1).p.onPress());
  for (const f of nodes('input').filter((x) => /주 · /.test(x.p.accessibilityLabel))) await act(() => f.p.onChangeText('2세트 × 4회'));
  await checkAll(/겹치면/);
  await tap('웨이트 일정 등록');
  assert.ok(velo().strength);
  await act(() => nodes('press').find((x) => x.p.accessibilityLabel?.includes('2일차 ')).p.onPress());
  const pair = nodes('press').find((x) => x.label.includes('A1 ') && x.label.includes(' ↔ '));
  assert.ok(pair, '묶음 줄');
  const names = pair.label.split(' · ')[0].split(' ↔ ').map((x) => x.replace(/^[A-Z]\d /, ''));
  await act(() => pair.p.onPress());
  const pending = text().split('시범 확인 필요').length - 1;
  await act(() => pair.p.onPress());
  assert.equal(pending - (text().split('시범 확인 필요').length - 1), names.length, `펼친 묶음의 시범 안내 수(${names.join(', ')})`);
});

await t('등록 안내 — 남은 항목의 조사, 바꿀 때 지금 진행의 시작일과 마지막 기록', async () => {
  reset();
  await open({ runId: 'old-run-0001', programId: 'offseason-velocity', name: '비시즌 구속 훈련', startedOn: '2026-11-02', lastOn: '2026-12-20' });
  assert.match(text(), /11월 2일\(월\) 시작/);
  assert.match(text(), /마지막 기록 12월 20일\(일\)/);
  await tap('선발');
  await tap('12월 28일');
  await checkAll();
  assert.match(text(), /개인 드릴 2개를 고르면 시작할 수 있습니다/);
});

if (!process.exitCode) console.log(`throwing-velo ui test: ${groups} groups passed (real screens and server actions, in-memory DB, no simulator)`);
else console.log(`${groups} groups passed`);
process.exit();
