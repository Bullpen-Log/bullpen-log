/**
 * 비시즌 구속 훈련 16주 일정의 앱 화면(native/src/pitch/velocity-*.tsx)을 실제로 그리고 눌러 본다(VELO-16W-01).
 *   node --import ./scripts/alias-register.mjs scripts/throwing-velo-ui-test.mjs
 * 화면 파일(첫 등록 대화 velocity-survey.tsx 포함)과 서버 동작 · 상태 전이는 진짜 코드다. 폰에만 있는 조각(단추 · 메뉴 · 영상 · 통신 · 코치 말풍선 모양 ·
 * 코치 버튼 자리)만 흉내로 바꾸고, DB 는 메모리(throwing-velo-harness.mjs).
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
at['~/coach/chat-edges'] = pathToFileURL(path.join(REPO, 'native/src/coach/chat-edges.ts')).href;
for (const name of ['coach/dock-model', 'coach/dock-lesson', 'shell/tab-bar-motion', 'lib/design-tokens']) {
  at['~/' + name] = pathToFileURL(path.join(REPO, 'native/src', name + '.ts')).href;
}
const ui = { React, n: 0, props: new Map(), pick: () => -1, fault: null, rpc: null, dock: new Map(), scrolls: 0 };
globalThis.__veloUi = ui;
/* 대화 전달 시계만 직접 돌린다. 서버 · React의 타이머는 그대로 둔다. */
const timers = new Map();
let timerId = 0;
ui.clock = {
  setTimeout(fn, ms) {
    assert.ok(ms > 0);
    timers.set(++timerId, fn);
    return timerId;
  },
  clearTimeout(id) { timers.delete(id); },
};
async function tick() {
  assert.equal(timers.size, 1, '다음 말풍선 하나만 기다린다');
  const [id, fn] = timers.entries().next().value;
  timers.delete(id);
  await React.act(async () => fn());
}
async function settle() {
  for (let n = 0; timers.size && n < 20; n++) await tick();
  assert.equal(timers.size, 0, '한 차례의 대화가 끝난다');
}

/* 누를 것 · 적을 것은 번호를 단 요소로 그리고, 마지막으로 받은 속성을 번호로 찾는다 */
const KIT = `const u=globalThis.__veloUi,h=u.React.createElement;
const reg=(tag,kind)=>function C(p){const id=u.React.useRef(null);if(!id.current)id.current=kind+':'+(++u.n);u.props.set(id.current,p);return h(tag,{'data-k':id.current},kind==='action'?p.label:p.children)};`;
const STUBS = {
  'react-native-reanimated': `const h=globalThis.__veloUi.React.createElement;export default {View:({children,testID})=>h('div',{'data-dot':testID==='velocity-typing-dot'?'1':'0','data-arrival':testID==='velocity-arrival'?'1':'0','data-sending':testID==='velocity-sending'?'1':'0'},children)};export const useReducedMotion=()=>!!globalThis.__veloUi.reduced,useSharedValue=(value)=>({value,set(){},get:()=>value}),useAnimatedStyle=()=>({}),withRepeat=()=>0,withTiming=()=>0,cancelAnimation=()=>{},interpolate=()=>1,Easing={linear:()=>0,bezier:()=>()=>0};`,
  'react-native-safe-area-context': `export const useSafeAreaInsets=()=>({top:45,bottom:24,left:0,right:0});`,
  '~/shell/icon': `export const Icon=()=>null;`,
  '~/coach/chat-composer': `export const ComposerGlow=()=>null;`,
  '~/coach/chat-follow': `export const GLOW={height:100,below:20};`,
  '~/coach/coach-glass': `${KIT}export const CoachGlassButton=reg('button','press');`,
  'react-native': `${KIT}export const Image=({source,style,resizeMode})=>h('div',{'data-fit':style.width==='100%'&&style.height==='100%'&&resizeMode==='contain'?'1':'0','data-gear':source.endsWith('velocity-first-day.jpg')?'1':'0'});export const KeyboardAvoidingView=({children})=>children,RefreshControl=()=>null;export const ScrollView=u.React.forwardRef(({children,...props},ref)=>{if(props.onMomentumScrollEnd)u.transcript=props;u.React.useImperativeHandle(ref,()=>({scrollToEnd(){u.scrolls++},scrollTo(){u.scrolls++}}));return h('div',null,children)});export const View=({children,onLayout,style})=>{u.React.useEffect(()=>{onLayout?.({nativeEvent:{layout:{x:0,y:0,width:u.width??390,height:100}}})});return h('div',{'data-cap':Object.assign({},...[style].flat()).maxWidth},children)};export const Text=({children})=>h('span',null,children);export const TextInput=reg('i','input');export const StyleSheet={create:(x)=>x,hairlineWidth:1,absoluteFill:{}};export const Keyboard={dismiss(){},addListener:()=>({remove(){}})};export const Platform={OS:'ios'};export const useWindowDimensions=()=>({width:u.width??390,height:844,fontScale:u.fontScale??1});`,
  /* 코치 대화 모양(말풍선 · 얼굴 · DM 치수)과 코치 버튼 자리 — 말풍선은 누가 말했는지 표시만 남긴다 */
  '~/coach/chat-bubbles': `const h=globalThis.__veloUi.React.createElement;export const MineBubble=({text,maxWidth})=>h('span',{'data-me':'1','data-width':maxWidth},text);export const CoachBubble=({text,by,maxWidth})=>h('span',{'data-coach':'1','data-width':maxWidth},(by?by+' ':'')+text);`,
  '~/coach/chat-veil': `export const CoachAvatarView=()=>null,HeaderVeil=()=>null,DayDivider=()=>null;`,
  '~/coach/dock-store': `const u=globalThis.__veloUi;export function useCoachDockSlot(slot,priority){const id=u.React.useId();u.React.useEffect(()=>{u.dock.set(id,[slot,priority]);return()=>{u.dock.delete(id)}},[id,slot,priority]);return true}`,
  '~/lib/rpc': `export class RpcError extends Error{constructor(c){super(c);this.code=c}};export const markWrite=()=>{};export const rpc=(...a)=>globalThis.__veloUi.rpc(...a);`,
  '~/lib/ui': `export { SPACE } from '~/lib/design-tokens';export const withAlpha=(c)=>c;`,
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
    if (s === '~/training/velocity-survey-model') return { url: pathToFileURL(`${REPO}/native/src/training/velocity-survey-model.ts`).href, shortCircuit: true };
    return next(s, context);
  },
  load(url, context, next) {
    if (!url.startsWith('file:') || !url.endsWith('.tsx')) return next(url, context);
    const compilerOptions = { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 };
    return { format: 'module', shortCircuit: true, source: (url.endsWith('/velocity-survey.tsx') ? 'const require=(path)=>path;const {setTimeout,clearTimeout}=globalThis.__veloUi.clock;\n' : '') + ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions }).outputText };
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
ui.sent = [];
ui.rpc = async (action, input) => {
  const name = action.replace('mechanics.', '');
  if (name === 'startVelocityPlan') ui.sent.push(JSON.parse(JSON.stringify(input)));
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
  return React.createElement(VelocityPlan, { program: throwingProgram('offseason-velocity'), loaded, other, fresh: true, write, toTop() {}, onClose() {}, c: colors });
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
    return { p, node: n, label: p.label ?? (n.textContent || p.accessibilityLabel || '') };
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
  await openRaw(other);
  await settle();
}
async function openRaw(other = null) {
  if (root) await act(() => root.unmount());
  ui.props.clear();
  host = doc.createElement('div');
  root = createRoot(host);
  const first = await ui.rpc('mechanics.loadVelocityPlan', '');
  await act(() => root.render(React.createElement(App, { first, other })));
  looksRight();
}
async function tap(label) {
  await tapRaw(label);
  await settle();
}
async function tapRaw(label) {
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
const INTRO = ['네, 좋습니다', '첫 주에는 뭘 하나요?', '어떤 장비가 필요한가요?', '제 일정도 정해 볼까요?'];
const { THROWING_CONFIRM_TEXT } = await import('@/lib/mechanics/throwing-catalog');
const { VELO_CONFIRM_TEXT } = await import('@/lib/mechanics/throwing-velo');
const YES5 = [THROWING_CONFIRM_TEXT.coach, THROWING_CONFIRM_TEXT.equipment, ...Object.values(VELO_CONFIRM_TEXT)];
/** 대화 답 — 한 번에 하나씩, 지금 보이는 빠른 답만 누를 수 있다 */
async function answer(labels) {
  for (const label of labels) await tap(label);
}
const mine = () => find(host, (n) => n.attributes['data-me'] === '1').map((n) => n.textContent);
async function tapA11y(label) {
  const b = nodes('press').find((x) => x.p.accessibilityLabel === label && !x.p.disabled) ?? nodes('action').find((x) => x.p.a11yLabel === label && !x.p.disabled);
  assert.ok(b, `'${label}' 단추가 없다`);
  await act(() => b.p.onPress());
  await settle();
  looksRight();
}
async function signUp() {
  reset();
  await open();
  await answer([...INTRO, '선발', '12월 28일', '스텝백', '드롭 스텝', '체감 60~70%', ...YES5]);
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

await t('16주 일정 — 주차와 날짜, 펼친 운동의 누르기 영역은 오른쪽 코치 버튼 앞에서 끝난다', async () => {
  await signUp();
  try {
    // 402pt 기기에서 실제 원의 왼쪽은 328pt. 넓은 화면에서는 원과 본문의 최대 폭이 다르다.
    for (const [width, scale, circleLeft] of [[402, 1, 328], [320, 1.8, 246], [375, 1, 301], [430, 1, 356], [1024, 1, 682]]) {
      ui.width = width;
      ui.fontScale = scale;
      await onDay(1);
      await tapA11y('12월 31일(목) 4일차 하이브리드 B, 예정');
      const previews = nodes('press').filter(({ label }) => label.includes('시범 확인 필요'));
      assert.ok(previews.length > 0, '펼친 날짜의 시범 상태');
      const rows = nodes('press').filter(({ p, label }) => p.accessibilityLabel?.includes('일차 ') || /^\d+주완료/.test(label));
      assert.equal(rows.length, 16 + 7);
      for (const { p } of rows) assert.ok(Object.assign({}, ...[p.style].flat()).minHeight >= 44);
      for (const { label, node } of [...rows, ...previews]) {
        const left = Math.max(0, (width - 720) / 2) + 32;
        let available = width - 2 * left;
        for (let parent = node.parentNode; parent; parent = parent.parentNode) {
          const cap = Number(parent.attributes?.['data-cap']);
          if (Number.isFinite(cap)) available = Math.min(available, cap);
        }
        const right = left + available;
        assert.ok(right <= circleLeft - 8, width + 'pt ' + label + ' 행 끝 ' + right + ', 코치 왼쪽 ' + circleLeft);
      }
      assert.ok(has('오늘 훈련 시작'));
    }
  } finally {
    delete ui.width;
    delete ui.fontScale;
  }
});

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

await t('등록 안내 — 바꿀 때 지금 진행의 시작일과 마지막 기록, 바꾸기 확인 뒤에만 시작', async () => {
  reset();
  const other = { runId: 'old-run-0001', programId: 'offseason-velocity', name: '비시즌 구속 훈련', startedOn: '2026-11-02', lastOn: '2026-12-20' };
  await open(other);
  assert.match(text(), /11월 2일\(월\) 시작/);
  assert.match(text(), /마지막 기록 12월 20일\(일\)/);
  await answer([...INTRO, '선발', '12월 28일']);
  assert.equal(has('16주 일정 시작'), false, '모두 답하기 전에는 시작 단추가 없다');
  await answer(['스텝백', '드롭 스텝', '미정', ...YES5]);
  const sent = ui.sent.length;
  ui.pick = choose('취소');
  await tap('16주 일정 시작');
  assert.equal(ui.sent.length, sent, '취소하면 보내지 않는다');
  ui.pick = choose('바꾸기');
  await tap('16주 일정 시작');
  ui.pick = () => -1;
  const last = ui.sent.at(-1);
  assert.equal(ui.sent.length, sent + 1);
  assert.deepEqual([last.expectedRunId, last.schedule, last.hybridB, last.confirmations, last.confirms], ['old-run-0001', 'velo-16w-1', null, ['coach', 'equipment'], ['ready', 'rehab', 'drills']]);
  /* 이 시험 DB 에는 바꿀 진행이 없어 서버가 막는다 — 막히면 그 자리에 알리고 쓰지 않는다 */
  assert.equal(test.row, null);
  assert.match(text(), /다시|확인/);
});

await t('입력 중 점 세 개 다음에 한 메시지씩 도착하고 중단하면 예약이 사라진다', async () => {
  reset();
  const count = (key) => find(host, (n) => n.attributes[key] === '1').length;
  await openRaw();
  assert.equal(count('data-dot'), 3, '첫 말보다 먼저 입력 중 표시');
  assert.equal(count('data-coach'), 0);
  assert.ok(!has(INTRO[0]));
  await tick();
  assert.equal(count('data-coach'), 1);
  assert.equal(count('data-arrival'), 1, '막 도착한 말풍선 하나만 펼친다');
  const arrived = find(host, (n) => n.attributes['data-coach'] === '1')[0];
  assert.equal(count('data-dot'), 0, '다음 입력 표시가 도착 중인 문장을 덮지 않는다');
  assert.ok(!has(INTRO[0]));
  await tick();
  assert.equal(count('data-arrival'), 0);
  assert.ok(find(host, (n) => n.attributes['data-coach'] === '1')[0] === arrived, '도착이 끝나도 같은 본문 노드가 남는다');
  assert.equal(count('data-dot'), 3);
  assert.ok(!has(INTRO[0]));
  await tick();
  assert.equal(count('data-coach'), 2);
  assert.equal(count('data-dot'), 0);
  assert.ok(!has(INTRO[0]), '말풍선이 열리기 전에 답이 노출되지 않는다');
  await tick();
  assert.ok(has(INTRO[0]));
  assert.doesNotMatch(text(), /답변은 언제든|마지막에 시작|(?:안내|질문) \d+\//);
  await tapRaw(INTRO[0]);
  assert.deepEqual(mine(), [INTRO[0]]);
  assert.ok(has('이전으로'));
  assert.deepEqual(buttons().filter((b) => b.p.icon).map((b) => b.p.icon), ['x'], '상단에는 닫기만 남긴다');
  assert.equal(count('data-coach'), 2);
  assert.equal(count('data-dot'), 3);
  await tick();
  assert.equal(count('data-coach'), 3);
  assert.ok(!has(INTRO[1]));
  assert.equal(count('data-arrival'), 1);
  const late = timers.values().next().value;
  await tapRaw('이전으로');
  await React.act(async () => late());
  assert.equal(timers.size, 0);
  assert.ok(has(INTRO[0]));
  assert.equal(count('data-coach'), 2);
  await tapRaw(INTRO[0]);
  await tapRaw('이전으로');
  assert.equal(timers.size, 0, '입력 중 이전으로 돌아가면 남은 대화가 없다');
  await tapRaw(INTRO[0]);
  await act(() => root.unmount());
  root = null;
  assert.equal(timers.size, 0);
  assert.equal(ui.dock.size, 0);
  assert.equal(test.row, null);
});

await t('스크롤 전에는 내 답이 먼저 나타나고, 같은 말풍선을 유지한 채 코치가 입력을 시작한다', async () => {
  reset();
  await open();
  const marked = (key) => find(host, (n) => n.attributes[key] === '1');
  const layout = (used) => {
    ui.transcript.onLayout({ nativeEvent: { layout: { width: 402, height: 760 } } });
    ui.transcript.onContentSizeChange(402, used);
  };
  layout(300);
  await tapRaw(INTRO[0]);
  assert.deepEqual(mine(), [INTRO[0]]);
  assert.equal(marked('data-sending').length, 1, '방금 고른 답만 부드럽게 보낸다');
  assert.equal(marked('data-dot').length, 0, '처음부터 입력 점을 같이 띄우지 않는다');
  assert.ok(has('이전으로') && !has(INTRO[1]));
  const interrupted = timers.values().next().value;
  await tapRaw('이전으로');
  await React.act(async () => interrupted());
  assert.deepEqual(mine(), []);
  assert.equal(timers.size, 0);
  assert.ok(has(INTRO[0]));
  await tapRaw(INTRO[0]);
  const mineNode = marked('data-me')[0];
  await tick();
  assert.ok(marked('data-me')[0] === mineNode, '전송 뒤에도 같은 말풍선이다');
  assert.equal(marked('data-sending').length, 0);
  assert.equal(marked('data-dot').length, 3);
  assert.equal(marked('data-coach').length, 2);
  await settle();
  assert.ok(has(INTRO[1]));
  layout(730);
  await tapRaw(INTRO[1]);
  assert.equal(marked('data-sending').length, 0, '스크롤이 시작되면 추가 움직임이 없다');
  assert.equal(marked('data-dot').length, 3);
  await settle();
  await answer(INTRO.slice(2));
  layout(260);
  await tapRaw('선발');
  assert.equal(marked('data-sending').length, 0, '이후 설문 순서는 그대로다');
  assert.equal(marked('data-dot').length, 3);
  await settle();
});

await t('자동 스크롤의 늦은 완료가 다음 답변을 가리지 않는다', async () => {
  reset();
  await open();
  await tapRaw(INTRO[0]);
  const above = { nativeEvent: { contentOffset: { y: 150 }, contentSize: { height: 1200 }, layoutMeasurement: { height: 700 } } };
  await tick();
  await React.act(() => ui.transcript.onMomentumScrollEnd(above));
  await settle();
  assert.ok(has(INTRO[1]), '새 메시지가 도착해도 답이 보인다');
  assert.ok(!has('최근 대화로'));
  await React.act(() => {
    ui.transcript.onScrollBeginDrag();
    ui.transcript.onScrollEndDrag(above);
  });
  assert.ok(has('최근 대화로') && !has(INTRO[1]));
  await tap('최근 대화로');
  assert.ok(has(INTRO[1]));
});

await t('동작 줄이기에서는 도착 애니메이션 없이 질문 순서를 지킨다', async () => {
  reset();
  ui.reduced = true;
  try {
    await openRaw();
    await tick();
    assert.ok(!has(INTRO[0]));
    await tick();
    assert.ok(has(INTRO[0]));
    assert.equal(timers.size, 0);
    ui.transcript.onLayout({ nativeEvent: { layout: { width: 402, height: 760 } } });
    ui.transcript.onContentSizeChange(402, 300);
    await tapRaw(INTRO[0]);
    assert.equal(find(host, (n) => n.attributes['data-sending'] === '1').length, 0);
    assert.equal(find(host, (n) => n.attributes['data-dot'] === '1').length, 3);
    await settle();
  } finally {
    ui.reduced = false;
  }
});

await t('프로그램 대화 — 인사, 일정표, 첫날 사진, 내 답변 모두 같은 너비 상한을 사용한다', async () => {
  reset();
  try {
    for (const width of [320, 393, 402, 430, 1024]) {
      ui.width = width;
      ui.fontScale = width === 320 ? 1.8 : 1;
      await open();
      await answer(INTRO.slice(0, 3));
      const bubbles = find(host, (n) => n.attributes['data-me'] || n.attributes['data-coach']);
      assert.equal(bubbles.length, 10);
      for (const node of bubbles) {
        const column = Math.min(width, 668);
        const cap = Number(node.attributes['data-width']);
        assert.ok(Math.abs(cap / column - 0.715) < 0.02, width + 'pt 대화의 말풍선 너비 ' + cap);
        assert.ok(cap <= column - 96, '좁은 화면에도 얼굴과 반대쪽 여백을 확보한다');
      }
    }
  } finally {
    delete ui.width;
    delete ui.fontScale;
  }
});

await t('일정 카드와 준비물 사진 — 다음 주 장비를 펼쳐도 답하거나 저장하지 않는다', async () => {
  reset();
  await open();
  await answer(INTRO.slice(0, 2));
  assert.match(text(), /월·수·금/);
  assert.match(text(), /화·목·토/);
  assert.equal(find(host, (n) => n.attributes['data-gear'] === '1').length, 0);
  await tap(INTRO[2]);
  assert.equal(find(host, (n) => n.attributes['data-gear'] === '1').length, 1);
  assert.equal(find(host, (n) => n.attributes['data-fit'] === '1').length, 1, '사진의 실제 픽셀 크기 대신 카드의 가로와 세로에 모두 맞춘다');
  assert.match(text(), /분홍.*녹색/);
  await answer([INTRO[3], '선발', '12월 28일', '스텝백', '드롭 스텝', '미정', YES5[0]]);
  const before = mine();
  assert.doesNotMatch(text(), /숄더 튜브/);
  await tap('이후 준비물 보기');
  assert.match(text(), /숄더 튜브/);
  await tap('이후 준비물 접기');
  assert.doesNotMatch(text(), /숄더 튜브/);
  assert.deepEqual(mine(), before);
  assert.equal(test.row, null);
});

await t('대화 등록 — 한 번에 한 질문, 이전 · 아직 · 고치기, 시작 전에는 쓰지 않는다', async () => {
  reset();
  await open();
  assert.deepEqual([...ui.dock.values()], [['hidden', 2]], '대화 동안 코치 버튼을 숨긴다');
  assert.match(text(), /프로그램 코치/);
  assert.equal(has('선발'), false, '아직 묻지 않은 질문의 답은 없다');
  assert.equal(has('이전'), false);
  const scrolls = ui.scrolls;
  await answer(INTRO);
  assert.ok(ui.scrolls > scrolls, '질문이 바뀌면 지금 질문으로 내려간다');
  assert.match(text(), /16주 훈련 순서/);
  assert.match(text(), /첫날 준비물/);
  assert.match(text(), /캐치볼 파트너.*벽.*그물/);
  assert.ok(has('구원') && !has('12월 28일'), '역할만 묻는다');
  /* 같은 답을 빠르게 두 번 — 한 번만 */
  const role = buttons().find((b) => b.label === '선발');
  await act(async () => {
    role.p.onPress();
    role.p.onPress();
  });
  assert.equal(mine().filter((x) => x === '선발').length, 1);
  await tap('이전');
  assert.ok(has('선발'), '이전은 마지막 답을 되돌리고 다시 묻는다');
  await answer(['구원', '1월 4일', '롤인', '로커']);
  assert.ok(has('녹색 → 파랑') && has('파랑 → 빨강'), '롤인을 고르면 색 순서를 묻는다');
  await answer(['파랑 → 빨강', '체감 70~80%', YES5[0]]);
  await tap('아직입니다');
  assert.match(text(), /준비물을 갖추기 전에는 시작하지 않습니다/);
  assert.equal(has('16주 일정 시작'), false);
  assert.equal(has(YES5[1]), false, '미준비 안내에 동의해 버릴 수 없다');
  const undo = buttons().find((b) => b.label === '이전으로').p.onPress;
  await act(() => { undo(); undo(); });
  assert.match(text(), /장비는 모두 준비됐나요/);
  assert.ok(has('아직입니다'));
  await answer(YES5.slice(1));
  await tap('이전으로');
  assert.ok(has(YES5[4]) && !has('16주 일정 시작'));
  await tap(YES5[4]);
  assert.doesNotMatch(text(), /고치면 그 질문|미리보기에서 날짜를 선택|답변은 언제든|시작을 눌러야/);
  assert.doesNotMatch(text(), /첫 주 준비물 ·/);
  await tap('첫 주 미리보기');
  assert.match(text(), /첫 주 준비물 ·/);
  await tap('첫 주 미리보기');
  assert.match(text(), /① 롤인/);
  assert.match(text(), /② 로커/);
  /* 앞을 고치면 뒤 답 · 색 · 확인이 지워진다 */
  await tapA11y('개인 드릴 고치기');
  assert.equal(has('16주 일정 시작'), false);
  assert.doesNotMatch(mine().join('|'), /파랑 → 빨강|코치가 함께 진행합니다/);
  await answer(['재니터', '로커', '미정', ...YES5]);
  assert.equal(test.row, null, '마지막 단추 전에는 쓰지 않는다');
  await tap('16주 일정 시작');
  assert.deepEqual([velo().role, velo().startOn, velo().drills, velo().rollIn, velo().hybridB], ['reliever', '2027-01-04', ['janitor', 'rocker'], null, null]);
  assert.equal(ui.dock.size, 0, '시작하면 코치 버튼이 돌아온다');
});

await t('직접 입력 — 틀린 날짜는 알리고, 제안 밖 월요일도 받는다', async () => {
  reset();
  await open();
  await answer([...INTRO, '선발', '직접 입력']);
  assert.match(text(), /20261228/, '가장 가까운 월요일을 예시로 보인다');
  await fill('시작 월요일 직접 입력', '2026-12-281');
  await tap('보내기');
  assert.match(text(), /숫자 여덟 자리/);
  await fill('시작 월요일 직접 입력', '20270126');
  await tap('보내기');
  assert.match(text(), /월요일/);
  assert.equal(mine().includes('1월 26일(화)'), false);
  await fill('시작 월요일 직접 입력', '2027-03-01');
  await tap('보내기');
  assert.match(text(), /8주/);
  await tap('이전으로');
  assert.ok(has('12월 28일'), '고르기로 돌아간다');
  await tap('직접 입력');
  await fill('시작 월요일 직접 입력', '20270125');
  await tap('보내기');
  assert.ok(mine().includes('1월 25일(월)'));
  await answer(['스텝백', '드롭 스텝', '미정', ...YES5]);
  ui.fault = 'offline';
  await tap('16주 일정 시작');
  assert.equal(test.row, null);
  assert.match(text(), /연결을 확인/);
  await tap('16주 일정 시작');
  assert.equal(velo().startOn, '2027-01-25');
});

await t('빠르게 한 번 더 눌러도 다음 확인을 승인하지 않음', async () => {
  reset();
  await open();
  await answer([...INTRO, '선발', '12월 28일', '스텝백', '드롭 스텝', '미정']);
  const pressAt = async (timestamp) => {
    const yes = buttons().find((b) => YES5.includes(b.label));
    await act(() => yes.p.onPress({ nativeEvent: { timestamp } }));
    await settle();
  };
  await pressAt(10000);
  await pressAt(10120);
  assert.equal(mine().filter((x) => YES5.includes(x)).length, 1);
  await pressAt(10600);
  assert.equal(mine().filter((x) => YES5.includes(x)).length, 2);
  assert.equal(test.row, null);
});

if (!process.exitCode) console.log(`throwing-velo ui test: ${groups} groups passed (real screens and server actions, in-memory DB, no simulator)`);
else console.log(`${groups} groups passed`);
process.exit();
