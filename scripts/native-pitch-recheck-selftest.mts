/**
 * 투구 네 화면 재검수(PITCH-FOUR-02-R1 recheck-r1) — 실제 화면 코드를 붙였다 떼며 본다: 비교 고르기의 찾는 글, 자판을 올린 채 드릴을 열 때의 S.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-pitch-recheck-selftest.mts
 * React 의 차례(부모를 그리고 → 자식을 그리고 → 자식 효과 → 부모 효과)와 한 장면씩 가는 움직임만 흉내 낸다. 기기 화면 · 실제 UIKit 자판은 아니다.
 * DB · 네트워크 · AI 를 쓰지 않는다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript') as typeof import('typescript');
const ROOT = new URL('../', import.meta.url).pathname;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ─────────────── 화면 흉내 ─────────────── */

/** 무엇을 물어도 자기 같은 것을 돌려주는 가짜 — 이 시험이 보지 않는 모듈 · RN 부품 */
const stubs = new WeakSet<object>();
function stub(name: string): Any {
  const made: Any = new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : k === '$name' ? name : stub(`${name}.${String(k)}`)),
    apply: () => stub(`${name}()`),
    construct: () => stub(`new ${name}`) as object,
  });
  stubs.add(made);
  return made;
}
const withStub = (name: string, real: Record<string, unknown>): Any => new Proxy(real, { get: (t, k) => (k in t ? t[k as string] : stub(`${name}.${String(k)}`)) });

type Cell = { v?: Any; deps?: unknown[]; clean?: Any; current?: Any };
type Inst = { cells: Cell[]; effects: (() => void)[]; cleans: (() => void)[]; seen: boolean };
type Host = { name: string; props: Any; kids: Host[] };
let cur: Inst | null = null;
let at = 0;
let again = false;
let dirty = false;
const cell = (make: () => Cell): Cell => {
  const n = at++;
  return (cur!.cells[n] ??= make());
};
const changed = (a?: unknown[], b?: unknown[]) => !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
const memo = (fn: () => unknown, deps?: unknown[]) => {
  const c = cell(() => ({}));
  if (!('v' in c) || changed(c.deps, deps)) Object.assign(c, { v: fn(), deps });
  return c.v;
};
const effect = (fn: () => unknown, deps?: unknown[]) => {
  const c = cell(() => ({}));
  if ('deps' in c && !changed(c.deps, deps)) return;
  const inst = cur!;
  inst.cleans.push(() => typeof c.clean === 'function' && c.clean());
  /* 버린 그림(그리는 중에 상태가 바뀌어 다시 그림)의 효과는 남기지 않는다 — 확정될 때 적는다 */
  inst.effects.push(() => {
    c.deps = deps;
    c.clean = fn();
  });
};
const react: Any = {
  useState(init: Any) {
    const c = cell(() => ({ v: typeof init === 'function' ? init() : init }));
    const inst = cur!;
    c.current ??= (next: Any) => {
      const v = typeof next === 'function' ? next(c.v) : next;
      if (Object.is(v, c.v)) return;
      c.v = v;
      if (cur === inst) again = true;
      else dirty = true;
    };
    return [c.v, c.current];
  },
  useRef: (v: unknown) => cell(() => ({ current: v })),
  useMemo: memo,
  useCallback: (fn: unknown, deps?: unknown[]) => memo(() => fn, deps),
  useEffect: effect,
  useLayoutEffect: effect,
  useDeferredValue: (v: unknown) => v,
  useId: () => memo(() => `id${Math.random()}`, []),
  useSyncExternalStore(sub: Any, get: () => unknown) {
    const now = get();
    const c = cell(() => ({}));
    c.v = now;
    c.current = get;
    const check = () => { if (!Object.is(c.current(), c.v)) dirty = true; };
    effect(() => {
      /* React 처럼 구독하기 전에 바뀐 것도 바로 본다 */
      check();
      return sub(check);
    }, [sub]);
    return now;
  },
  memo: (x: unknown) => x,
};
const element = (type: Any, props: Any, key?: unknown) => ({ type, props, key });
const FRAGMENT = Symbol('fragment');

function mount(render: () => Any) {
  let insts = new Map<string, Inst>();
  let tree: Host[] = [];
  const flush = () => {
    for (let guard = 0; guard < 50; guard += 1) {
      dirty = false;
      const next = new Map<string, Inst>();
      const order: Inst[] = [];
      const walk = (el: Any, where: string): Host[] => {
        if (Array.isArray(el)) return el.flatMap((x, i) => walk(x, `${where}/${x?.key ?? i}`));
        if (!el || typeof el !== 'object' || !('type' in el)) return [];
        const { type, props } = el;
        if (type === FRAGMENT) return walk(props.children, where);
        if (typeof type !== 'function' || stubs.has(type)) return [{ name: String(type?.$name ?? type), props, kids: walk(props?.children, `${where}/c`) }];
        const id = `${where}:${type.name}:${el.key ?? ''}`;
        const inst = insts.get(id) ?? { cells: [], effects: [], cleans: [], seen: false };
        next.set(id, inst);
        let out: Any;
        do {
          again = false;
          inst.effects = [];
          inst.cleans = [];
          cur = inst;
          at = 0;
          out = type(props);
          cur = null;
        } while (again);
        const kids = walk(out, id);
        order.push(inst);
        return kids;
      };
      tree = walk(render(), '');
      for (const [id, inst] of insts) if (!next.has(id)) inst.cells.forEach((c) => typeof c.clean === 'function' && c.clean());
      insts = next;
      order.forEach((i) => i.cleans.splice(0).forEach((f) => f()));
      order.forEach((i) => i.effects.splice(0).forEach((f) => f()));
      if (!dirty) return;
    }
    throw new Error('그리기가 멈추지 않는다');
  };
  flush();
  return {
    flush,
    /** 조건에 맞는 부품과 그 조상(바깥부터) */
    find(ok: (h: Host) => boolean): { node: Host; above: Host[] } | null {
      const go = (list: Host[], above: Host[]): { node: Host; above: Host[] } | null => {
        for (const h of list) {
          if (ok(h)) return { node: h, above };
          const hit = go(h.kids, [...above, h]);
          if (hit) return hit;
        }
        return null;
      };
      return go(tree, []);
    },
    unmount() {
      insts.forEach((inst) => inst.cells.forEach((c) => typeof c.clean === 'function' && c.clean()));
      insts = new Map();
    },
  };
}

/**
 * 앱과 같은 컴파일(React Compiler)로 옮긴 것 — 컴파일러가 앞 판정을 다시 쓰는 잘못은 그냥 옮긴 코드에서는 보이지 않는다. 움직임 코드(worklet)는 손대지 않는다.
 */
const nativeRequire = createRequire(path.join(ROOT, 'native/package.json'));
const viaExpo = createRequire(nativeRequire.resolve('expo/package.json'));
function compiled(file: string): string {
  const babel = viaExpo('@babel/core');
  const out = babel.transformFileSync(file, {
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [[nativeRequire.resolve('babel-plugin-react-compiler'), {}]],
  }).code as string;
  assert.match(out, /react\/compiler-runtime/, `${path.basename(file)} 가 컴파일되지 않았다`);
  return out;
}
/** react/compiler-runtime 의 c — 그림마다 이어지는 칸들 */
const COMPILER = { c: (size: number) => cell(() => ({ current: new Array(size).fill(Symbol.for('react.memo_cache_sentinel')) })).current };

/** 진짜로 읽을 모듈만 옮겨 부르고 나머지는 가짜. compile — 앱처럼 React Compiler 까지 거칠 모듈 */
function modules(real: string[], over: Record<string, unknown>, compile: string[] = []) {
  const cache = new Map<string, Any>();
  const load = (file: string): Any => {
    if (cache.has(file)) return cache.get(file).exports;
    const m = { exports: {} as Any };
    cache.set(file, m);
    const js = ts.transpileModule(compile.some((name) => file === path.join(ROOT, 'native/src', `${name}.tsx`)) ? compiled(file) : fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }, fileName: file }).outputText;
    const need = (id: string) => {
      const abs = id.startsWith('@/') ? path.join(ROOT, id.slice(2)) : id.startsWith('~/') ? path.join(ROOT, 'native/src', id.slice(2)) : id.startsWith('.') ? path.resolve(path.dirname(file), id) : null;
      const name = abs ? path.relative(ROOT, abs).replace(/^native\/src\//, '') : id;
      if (name in over) return over[name];
      if (abs && (name.startsWith('lib/') && id.startsWith('@/') || real.includes(name))) return load([`${abs}.ts`, `${abs}.tsx`].find((f) => fs.existsSync(f))!);
      return stub(name);
    };
    vm.runInThisContext(`(function (require, module, exports) {${js}\n})`, { filename: file })(need, m, m.exports);
    return m.exports;
  };
  return (name: string) => load([`${ROOT}native/src/${name}.ts`, `${ROOT}native/src/${name}.tsx`].find((f) => fs.existsSync(f))!);
}
const WIN = { width: 393, height: 852, fontScale: 1, scale: 3 };
const INSET = { top: 59, bottom: 34, left: 0, right: 0 };
const flat = (style: Any): Any => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style && typeof style === 'object' && style.run ? style.run() : style && !stubs.has(style) ? style : {});
const COMMON = {
  react,
  'react/compiler-runtime': COMPILER,
  'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: FRAGMENT },
  'react-native-safe-area-context': { useSafeAreaInsets: () => INSET },
};

let passed = 0;
const test = async (name: string, run: () => void | Promise<void>) => {
  try {
    await run();
    passed += 1;
  } catch (e) {
    console.error(`✗ ${name}\n  ${(e as Error).message.split('\n')[0]}`);
    process.exitCode = 1;
  }
};

/* ─────────────── 1. 비교 고르기의 찾는 글 ─────────────── */

function pickers() {
  const get = modules(['videos/filters', 'videos/pick-scope', 'compare/session-draft', 'compare/workspace-layout', 'compare/ui/compare-picker', 'lib/design-tokens', 'coach/dock-model', 'coach/dock-lesson', 'shell/tab-bar-motion'], {
    ...COMMON,
    'react-native': withStub('react-native', { useWindowDimensions: () => WIN, StyleSheet: { create: (x: unknown) => x } }),
    'lib/store': { loadJson: async () => null, saveJson: async () => {} },
    'videos/store': { useMyVideos: () => ({ items: [], error: null, loading: false }) },
    'videos/outbox': { videoOutbox: { subscribe: () => () => {}, snapshot: () => EMPTY } },
    'videos/text': { todayKey: () => '2026-12-23' },
    'compare/store': withStub('compare/store', { useCompareStore: () => ({ references: [] }), compareStorage: () => null }),
    'compare/sources': { todayVsPast: () => null },
    'compare/recent-photos': { recentPhotosSupported: false, useRecentPhotos: () => ({}) },
    'pitch/store': withStub('pitch/store', { usePathThumbs: () => ({}) }),
  });
  const ui = get('videos/filters');
  const { CompareSessionPicker } = get('compare/ui/session-picker');
  /** 목록의 찾는 글을 바꾼다(그 화면의 입력칸이 하는 일) */
  const type = (scope: string, text: string) => {
    const r = mount(() => element(function Pane() { const [v, set] = ui.useGalleryUi(scope); react.useEffect(() => set({ filter: { ...v.filter, text } }), []); return null; }, {}));
    r.unmount();
  };
  const read = (scope: string) => {
    let text = '';
    mount(() => element(function Read() { text = ui.useGalleryUi(scope)[0].filter.text; return null; }, {})).unmount();
    return text;
  };
  const open = (props: object) => {
    const r = mount(() => element(CompareSessionPicker, { owner: 'u', onBack() {}, onCreated() {}, ...props }));
    const input = () => r.find((h) => h.props?.accessibilityLabel === '영상 찾기')!.node.props;
    return { text: () => input().value as string, type: (v: string) => { input().onChangeText(v); r.flush(); }, close: r.unmount };
  };
  return { type, read, open };
}
const EMPTY: unknown[] = [];
const MINE = { pitchOnly: true, direct: true };
const HOME = { pitchOnly: true };

await test('내 영상에서 찾던 글이 비교 고르기에 그대로 — 첫 번째도, 다시 열어도, 고르며 바꾼 글은 목록에 안 옮긴다', () => {
  const p = pickers();
  p.type('pitch', '착지');
  for (let n = 1; n <= 3; n += 1) {
    const picker = p.open(MINE);
    assert.equal(picker.text(), '착지', `${n}번째 입력칸`);
    assert.equal(p.read('pick'), '착지', `${n}번째 고르기 조건`);
    picker.type('후면');
    assert.equal(p.read('pick'), '후면');
    picker.close();
    assert.equal(p.read('pitch'), '착지', '취소하면 보던 목록 그대로');
  }
  p.type('pitch', '');
  assert.equal(p.open(MINE).text(), '', '찾는 글을 지우고 열면 비어 있다');
});
await test('투구 홈에서 연 비교는 늘 빈 조건 — 앞서 찾던 글이 남지 않는다', () => {
  const p = pickers();
  p.type('pitch', '착지');
  p.type('main', '불펜');
  const mine = p.open(MINE);
  mine.close();
  for (let n = 1; n <= 2; n += 1) {
    const picker = p.open(HOME);
    assert.equal(picker.text(), '', `${n}번째`);
    picker.type('릴리스');
    picker.close();
  }
  assert.deepEqual([p.read('pitch'), p.read('main')], ['착지', '불펜']);
});
await test('투구가 아닌 길은 전체 목록의 조건으로 — 첫 번째도 다시 열어도', () => {
  const p = pickers();
  p.type('main', '불펜');
  for (let n = 1; n <= 2; n += 1) {
    const picker = p.open({});
    assert.equal(picker.text(), '불펜', `${n}번째`);
    picker.type('릴리스');
    picker.close();
    assert.equal(p.read('main'), '불펜');
  }
});

await test('비교를 연 뒤 영상을 바꿔 고를 때 — 내 영상에서 이어졌으면 그 조건, 투구 홈 · 저장한 비교면 빈 조건, 투구 밖은 전체 목록', () => {
  const route = (params: object) => {
    const Workbench = stub('Workbench');
    const Picker = stub('Picker');
    const get = modules(['videos/pick-scope'], {
      ...COMMON,
      'expo-router': withStub('expo-router', { useLocalSearchParams: () => params }),
      'compare/store': withStub('compare/store', { useCompareStore: () => ({ owner: 'u' }), compareStorage: () => null }),
      'videos/store': { useMyVideos: () => ({ items: [] }) },
      'compare/ui/workbench': withStub('workbench', { Workbench }),
      'compare/ui/session-picker': { CompareSessionPicker: Picker },
      'compare/ui/session-list': { CompareSessions: stub('Sessions') },
    });
    const r = mount(() => element(get('app/pitch/compare').default, {}));
    const props = (name: string) => r.find((h) => h.name === name)?.node.props;
    return { props, flush: r.flush };
  };
  const { pickStart } = modules(['videos/pick-scope'], COMMON)('videos/pick-scope');
  const from = (props: Any) => pickStart(props.pitchOnly ?? false, props.fromList ?? false);
  const made = (params: object) => {
    const r = route(params);
    r.props('Sessions')?.onNew();
    r.flush();
    const picker = r.props('Picker');
    picker.onCreated({ id: 'c1' });
    r.flush();
    return [pickStart(picker.pitchOnly, picker.direct), from(r.props('Workbench'))];
  };
  assert.deepEqual(made({ new: '1', pick: '1', src: 'my-videos', scope: 'pitch' }), ['pitch', 'pitch']);
  assert.deepEqual(made({ new: '1', src: 'pitch', scope: 'pitch' }), ['empty', 'empty']);
  assert.deepEqual(made({ new: '1', src: 'home' }), ['main', 'main']);
  assert.equal(from(route({ a: 'u/a.mov', src: 'my-videos', scope: 'pitch' }).props('Workbench')), 'pitch');
  assert.equal(from(route({ a: 'u/a.mov', src: 'my-videos' }).props('Workbench')), 'main');
});

/* ─────────────── 2. 자판을 올린 채 드릴을 열 때의 S ─────────────── */

/** Reanimated 가 어림한 자판 높이(REAKeyboardEventObserver.mm) — ms 는 자판이 움직이기 시작한 때부터 */
const estimate = (ms: number, sec: number, [a2, b1, b2, c1, c2]: number[]) => {
  const x = Math.min(1, Math.max(0, ms / 1000 / sec));
  return 1 - (1 - x) ** a2 - b1 * x * (1 - x) ** b2 - c1 * x ** 2 * (1 - x) ** c2;
};
const FULL = 328.3;
const opening = (ms: number) => FULL * estimate(ms, 0.48, [4.62, 2.44, 9.82, 0.22, 2.09]);
const closing = (ms: number) => FULL * (1 - estimate(ms, 0.496, [5.65, 2.74, 8.38, 0.93, 3.29]));
/** 검수 녹화(key3.mp4, iPhone 16 · iOS 27)에서 잰 진짜 자판 높이 — [ms, pt] */
const REAL_OPEN = [[5, 26], [11, 37], [25, 58], [31, 95], [41, 115], [46, 138], [55, 159], [70, 188], [80, 210], [96, 238], [113, 261], [130, 279], [146, 292], [165, 301], [180, 309], [195, 314], [213, 318], [230, 321], [265, 325], [331, 327]];
const REAL_CLOSE = [[0, 328], [10, 320], [17, 302], [23, 286], [32, 265], [35, 245], [47, 217], [63, 173], [80, 134], [97, 103], [113, 78], [128, 57], [153, 47], [167, 30], [182, 27], [190, 0]];
const realAt = (table: number[][], ms: number) => {
  const i = table.findIndex(([t]) => t >= ms);
  if (i < 0) return table.at(-1)![1];
  if (i === 0) return table[0][1];
  const [[t0, h0], [t1, h1]] = [table[i - 1], table[i]];
  return h0 + ((h1 - h0) * (ms - t0)) / (t1 - t0);
};

function lessonScreen(compile: string[] = []) {
  const shared = (v: Any) => ({ value: v, get() { return this.value; }, set(n: Any) { this.value = n; } });
  const clocks = new Set<Any>();
  const reactions = new Set<Any>();
  const keyboard = { height: shared(0), state: shared(0) };
  const keys: Record<string, Set<(e: Any) => void>> = {};
  const nav = { state: { index: 0, routes: [{ name: 'index', key: 'index' }] } as Any };
  const timers = { setInterval: globalThis.setInterval };
  globalThis.setInterval = (() => 0) as never;
  globalThis.requestAnimationFrame ??= (() => 0) as never;
  globalThis.cancelAnimationFrame ??= (() => {}) as never;
  const reanimated = {
    default: stub('Animated'),
    makeMutable: shared,
    useSharedValue: (v: Any) => { const r = react.useRef(null); return (r.current ??= shared(v)); },
    useDerivedValue: (fn: () => Any) => { const r = react.useRef({ fn, get value() { return this.fn(); } }); r.current.fn = fn; return r.current; },
    useAnimatedStyle: (run: () => Any) => ({ run }),
    useAnimatedReaction(prepare: Any, act: Any) {
      const r = react.useRef({ last: undefined, first: true });
      Object.assign(r.current, { prepare, act });
      react.useEffect(() => { reactions.add(r.current); return () => reactions.delete(r.current); }, []);
    },
    useFrameCallback(run: Any) {
      const r = react.useRef(null);
      r.current ??= { on: false, fresh: true, setActive(on: boolean) { if (on !== this.on) Object.assign(this, { on, fresh: true }); } };
      r.current.run = run;
      react.useEffect(() => { clocks.add(r.current); return () => clocks.delete(r.current); }, []);
      return r.current;
    },
    useAnimatedKeyboard: () => keyboard,
    KeyboardState: { UNKNOWN: 0, OPENING: 1, OPEN: 2, CLOSING: 3, CLOSED: 4 },
    withTiming: (v: Any) => v,
    withSpring: (v: Any) => v,
    withSequence: (...a: Any[]) => a.at(-1),
    cancelAnimation() {},
    runOnJS: (f: Any) => f,
    Easing: stub('Easing'),
    SlideInRight: { duration: () => ({ withCallback: (f: Any) => { panel.landed = () => f(true); return {}; } }) },
    SlideOutRight: { duration: () => ({}) },
    ReduceMotion: { Never: 'never' },
  };
  const panel: { open: boolean; landed: (() => void) | null; age: number } = { open: false, landed: null, age: 0 };
  const get = modules(['pitch/drills/drill-panel', 'library/drill-detail', 'library/detail', 'coach/dock', 'coach/dock-model', 'coach/dock-lesson', 'coach/dock-store', 'shell/tab-bar-motion', 'shell/tab-bar-compact', 'pitch/lesson/field', 'pitch/navigation', 'lib/design-tokens'], {
    ...COMMON,
    'react-native-reanimated': reanimated,
    'react-native': withStub('react-native', {
      useWindowDimensions: () => WIN,
      StyleSheet: { create: (x: unknown) => x, absoluteFill: {} },
      Keyboard: { addListener: (n: string, f: Any) => { (keys[n] ??= new Set()).add(f); return { remove: () => keys[n].delete(f) }; }, dismiss() { log.dismissed += 1; dismissing?.(); } },
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    }),
    'expo-router': withStub('expo-router', { useRootNavigationState: () => nav.state, useRoute: () => nav.state.routes[nav.state.index] }),
    'expo-glass-effect': withStub('glass', { isLiquidGlassAvailable: () => true }),
    'lib/rpc': { rpc: () => new Promise(() => {}) },
    'lib/app-language': { useAppCoachLocale: () => 'ko' },
    'lib/ui': withStub('lib/ui', { useTheme: () => 'dark', withAlpha: () => '#000' }),
    'shell/tab-motion-preference': { useReduceTransparency: () => false, useTabReduceMotion: () => false },
    'shell/glass-feedback': { enabledMotion: {}, glassTapPulse: () => 1 },
    'pitch/lesson/store': { useLessonDraft: () => '', setLessonDraft() {} },
    'shell/tab-pager': { useTabActive: () => true },
    'pitch/pitch-back': { usePitchInner() {} },
    'pitch/pane': { paneSide: () => 16 },
    'training/favorites': { useFav: () => ({ on: false, busy: false, error: null }) },
  }, compile);
  const log = { dismissed: 0 };
  let dismissing: (() => void) | null = null;
  const store = get('coach/dock-store');
  const { CoachDock } = get('coach/dock');
  const { LessonField } = get('pitch/lesson/field');
  const { DrillPanel } = get('pitch/drills/drill-panel');
  const drill = { id: 'x', title: '힙 스위블', category: '무브먼트 패턴', stage: '기초', description: '', equipment: [], focusPoints: [], videoPath: 'library/x.mp4', referenceVideoId: null, aspectRatio: 16 / 9, thumbUrl: null, favorite: false };
  const { TAB_MOTION } = get('shell/tab-bar-motion');
  const compact = get('shell/tab-bar-compact');
  const shell = { ready: true, coach: true, barShown: true, inOrg: false, onCoachTab: false, shellHidden: false, lesson: true, labels: false, active: 'pitch:lesson', owner: 'u', openCoachTab: null, pressTab: null,
    tabs: ['/videos', 'pitch:drills', 'pitch:lesson', '/videos?view=videos'].map((href) => ({ href, label: href, icon: 'x' })) };
  const show = (over: object) => store.publishDockShell({ ...shell, ...over });
  const field = { on: true };
  /** 구속 프로그램의 16주 대화 — 화면을 다 쓰는 동안 버튼을 숨긴다(pitch/velocity-survey.tsx 와 같은 부름) */
  let surveying = false;
  const Survey = () => { store.useCoachDockSlot('hidden', 2); return null; };
  show({});
  const root = mount(() => [
    element(LessonField, { on: field.on, bottom: 85.3, ai: { ready: true, left: 5 }, busy: false, onHeight() {}, onSend() {}, onTab() {} }, 'field'),
    panel.open && element(DrillPanel, { drill, bottom: 85.3, onClose() {} }, 'panel'),
    surveying && element(Survey, {}, 'survey'),
    element(CoachDock, {}, 'dock'),
  ]);
  const reactNow = () => {
    for (const r of reactions) {
      const v = r.prepare();
      if (r.first || JSON.stringify(v) !== JSON.stringify(r.last)) r.act(v, r.first ? null : r.last);
      Object.assign(r, { first: false, last: v });
    }
  };
  const frame = (ms = 1000 / 60) => {
    reactNow();
    for (const c of clocks) if (c.on) { c.run({ timeSincePreviousFrame: c.fresh ? null : ms }); c.fresh = false; }
    /* 상세가 240ms 동안 밀려 들어온다 */
    if (panel.open && panel.age < 240 && (panel.age += ms) >= 240) panel.landed?.();
    root.flush();
  };
  const emit = (n: string, e: Any = { endCoordinates: { screenY: WIN.height - FULL, height: FULL }, duration: 250 }) => { keys[n]?.forEach((f) => f(e)); root.flush(); };
  /** 화면에 그려진 S(창 좌표) — 없으면 null */
  const s = () => {
    const hit = root.find((h) => h.name.endsWith('.CoachMark'));
    if (!hit) return null;
    const box = hit.above.map((h) => flat(h.props.style)).findLast((x) => typeof x.left === 'number' && typeof x.bottom === 'number' && typeof x.width === 'number');
    return { x: box.left + box.width / 2, y: WIN.height - TAB_MOTION.bottomRaise - box.bottom - box.height / 2, r: box.height / 2 };
  };
  const button = () => root.find((h) => h.props?.testID === 'coach-dock-button');
  const press = () => button() !== null;
  /** 하단바 줄의 한 점을 누르면 열리는 칸 — 칸이 아니면 null */
  const tabAt = (x: number, y: number, system: boolean): string | null => {
    let got: string | null = null;
    compact.setSystemTabs(system);
    show({ lesson: false, active: '', pressTab: (href: string) => { got = href; } });
    root.flush();
    button()!.node.props.onPress({ nativeEvent: { pageX: x, pageY: y } });
    return got;
  };
  /** 창 바닥에서 질문 칸 밑변까지 */
  const fieldBottom = () => {
    const f = root.find((h) => h.props?.testID === 'lesson-field')!.above.at(-1)!;
    const { bottom, transform } = flat(f.props.style);
    return bottom - transform[0].translateY;
  };
  return {
    frame, emit, s, press, tabAt, fieldBottom, keyboard, log, compact,
    key(state: number, height: number) { keyboard.state.value = state; keyboard.height.value = height; },
    react: reactNow,
    onDismiss(f: () => void) { dismissing = f; },
    settle(n = 60) { for (let i = 0; i < n; i += 1) frame(); },
    drill(open: boolean) { field.on = !open; Object.assign(panel, { open, age: 0 }); dirty = true; root.flush(); },
    /** 화면에 붙은 재생기(네이티브 영상) · 그 자리를 지키는 칸 */
    player: () => root.find((h) => h.name.endsWith('.ExerciseVideo')) !== null,
    waiting: () => root.find((h) => h.props?.accessibilityLabel === '영상을 불러오는 중') !== null,
    get landed() { return panel.open && panel.age >= 240; },
    lesson(on: boolean) { field.on = on; show({ lesson: on, active: on ? 'pitch:lesson' : 'pitch:drills' }); root.flush(); dirty = true; root.flush(); },
    survey(on: boolean) { surveying = on; dirty = true; root.flush(); },
    stack(...names: string[]) { const routes = ['index', ...names].map((name) => ({ name, key: name })); nav.state = { index: routes.length - 1, routes }; dirty = true; root.flush(); },
    done() { root.unmount(); globalThis.setInterval = timers.setInterval; },
  };
}
type Screen = ReturnType<typeof lessonScreen>;
/** 질문 칸을 눌러 자판을 끝까지 올린다 */
const raise = (r: Screen) => {
  r.settle();
  r.emit('keyboardWillShow');
  for (let ms = 0; ms <= 480; ms += 1000 / 60) {
    r.key(1, opening(ms));
    r.frame();
  }
  r.key(2, FULL);
  r.settle(3);
};
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

await test('자판을 올린 채 드릴을 열면 — S 는 보이던 자리에서 한 장면도 사라지지 않고 하단바 옆으로 돌아간다', () => {
  for (const late of [0, 4, 12, 24]) {
    const r = lessonScreen();
    r.settle();
    const rest = r.s()!;
    raise(r);
    const up = r.s()!;
    assert.ok(Math.abs(rest.y - up.y - (FULL - 97.3 + 8)) < 0.6 && up.x === rest.x, '질문 칸과 함께 올라 있다');
    r.drill(true);
    let last = r.s();
    assert.ok(last, '상세가 덮는 장면에 S 가 있다');
    assert.ok(dist(last!, up) < 1, '보이던 자리에서 떠난다');
    assert.equal(r.log.dismissed > 0, true, '자판은 내린다');
    for (let i = 1; i <= 60; i += 1) {
      const ms = (i * 1000) / 60;
      /* 앱의 JS 는 무거운 상세를 붙이느라 자판 소식을 늦게 받는다(검수 녹화 190ms) */
      if (i === late) r.emit('keyboardWillHide');
      r.key(ms < 500 ? 3 : 4, ms < 500 ? closing(ms) : 0);
      r.frame();
      const now = r.s();
      assert.ok(now, `${i}번째 장면(자판 소식 ${late})에 S 가 사라졌다`);
      assert.ok(dist(now!, last!) <= 393 * 0.13, `${i}번째 장면에 ${dist(now!, last!).toFixed(1)}pt 건너뛰었다`);
      assert.ok(now!.y + now!.r <= WIN.height - realAt(REAL_CLOSE, ms) + 0.5, `${i}번째 장면에 S 가 자판 뒤로 들어갔다`);
      const home = now!.x > 330 && r.compact.sinkerLessonDock.value === 0;
      assert.equal(r.press(), home, `${i}번째 장면의 코치 누르는 자리`);
      last = now;
    }
    if (late === 0) r.emit('keyboardWillHide');
    r.settle(5);
    assert.ok(r.press() && r.s()!.x > 330, '제자리에서 코치를 다시 누를 수 있다');
    /* 뒤로 — 자판 없이 질문 칸으로 */
    r.drill(false);
    assert.ok(!r.press());
    r.settle();
    assert.ok(dist(r.s()!, rest) < 0.5);
    r.done();
  }
});
/**
 * 화면이 멈췄다 풀리는 장면(key4.pts f322–f341) — at 번째 장면 뒤 stall 만큼 아무것도 그리지 못하고, 그동안 자판은 다 내려간다. 풀린 첫 장면에는 어림한 높이가 남아 있다가
 * 바로 0 이 된다.
 */
const frozen = (at: number, stall: number) => {
  let ms = 0;
  return (i: number) => {
    const dt = i === at + 1 ? stall : 1000 / 60;
    ms += dt;
    const over = i > at + 1;
    return { dt, state: over ? 4 : 3, height: over ? 0 : closing(i === at + 1 ? Math.min(ms, 240) : ms) };
  };
};
await test('자판이 내려가는 동안 화면이 멈췄다 풀려도 S 는 한 번에 떨어지지 않는다(key4: 202ms 멈춤 뒤 143pt)', () => {
  /* 0 — S 가 첫 걸음을 떼기도 전에 멈춘다 */
  for (const at of [0, 1, 3, 5, 8, 12, 15, 18, 24]) {
    for (const stall of [60, 202, 450]) {
      for (const back of [0, 2, 5, 10, 16, 24]) {
        const r = lessonScreen();
        raise(r);
        const next = frozen(at, stall);
        let last = r.s()!;
        r.drill(true);
        for (let i = 1; i <= 80; i += 1) {
          if (back && i === back) r.drill(false);
          const f = next(i);
          r.key(f.state, f.height);
          if (i === at + 2) r.emit('keyboardWillHide');
          r.frame(f.dt);
          const now = r.s();
          const where = `${at}번째 뒤 ${stall}ms 멈춤${back ? ' · 뒤로' : ''}, ${i}번째 장면`;
          assert.ok(now, `${where}에 S 가 없다`);
          /* 되돌아와 질문 칸에 다시 선 S 만 칸과 한 몸으로 자판을 따른다(나가는 길에는 예외가 없다). 오가는 동안은 첫 검수(R1)의 기준 — 멈춘 뒤에도 한 장면은 시계 상한(22ms)만큼만 */
          const seated = back > 0 && i >= back && Math.abs(WIN.height - r.fieldBottom() - 28 - now!.y) < 1.5 && Math.abs(now!.x - 47.7) < 1;
          assert.ok(seated || dist(now!, last) <= 393 * 0.1, `${where}에 ${dist(now!, last).toFixed(0)}pt`);
          if (!back) assert.ok(now!.x >= last.x - 0.01, `${where} — 되돌아가지 않는다`);
          last = now!;
        }
        assert.equal(r.press(), !back);
        assert.ok(back ? Math.abs(last.x - 47.7) < 1 && Math.abs(last.y - 726.7) < 1.5 : last.x > 330, '끝 자리');
        r.done();
      }
    }
  }
});
await test('자판을 내리라는 말과 함께 자판이 바로 사라져도 S 는 보이던 높이에서 떠난다 · 되돌아오던 중에 또 열어도 이어진다', () => {
  for (const how of ['drill', 'tab'] as const) {
    const r = lessonScreen();
    raise(r);
    const up = r.s()!;
    r.onDismiss(() => {
      r.key(4, 0);
      r.react();
    });
    if (how === 'drill') r.drill(true);
    else r.lesson(false);
    assert.ok(dist(r.s()!, up) < 1, `${how}: 떠나는 장면에 ${dist(r.s()!, up).toFixed(0)}pt`);
    r.frame(202);
    assert.ok(dist(r.s()!, up) <= 393 * 0.1, `${how}: 첫 장면에 ${dist(r.s()!, up).toFixed(0)}pt`);
    r.settle();
    assert.ok(r.press());
    r.done();
  }
  const r = lessonScreen();
  raise(r);
  let last = r.s()!;
  for (let i = 0; i < 90; i += 1) {
    if (i === 0 || i === 13) r.drill(true);
    if (i === 6 || i === 17) r.drill(false);
    const ms = (i * 1000) / 60;
    r.key(ms < 230 ? 3 : 4, ms < 230 ? closing(ms) : 0);
    r.frame();
    const now = r.s()!;
    assert.ok(dist(now, last) <= 393 * 0.1, `${i}번째 장면에 ${dist(now, last).toFixed(0)}pt`);
    last = now;
  }
  assert.ok(Math.abs(last.y - 726.7) < 1.5, '질문 칸에 다시 선다');
  /* 그 뒤의 자판도 칸과 함께 따른다(쥔 높이가 남지 않는다) */
  raise(r);
  assert.ok(Math.abs(WIN.height - r.fieldBottom() - 28 - r.s()!.y) < 1.5);
  r.done();
});
await test('재생기는 상세가 다 들어오고 S 가 제자리에 선 뒤에 붙는다 — 그동안은 같은 높이의 빈 칸, 먼저 닫으면 아예 안 붙인다', () => {
  for (const keys of [true, false]) {
    const r = lessonScreen();
    if (keys) raise(r);
    else r.settle();
    const next = frozen(99, 0);
    r.drill(true);
    let mounted = 0;
    for (let i = 1; i <= 60; i += 1) {
      const f = next(i);
      if (keys) r.key(f.state, f.height);
      r.frame(f.dt);
      const still = r.landed && r.press();
      assert.equal(r.player(), still, `${i}번째 장면에 ${still ? '재생기가 없다' : '재생기가 붙었다'}`);
      assert.equal(r.waiting(), !still, '빈 칸');
      if (still) mounted ||= i;
    }
    /* 평소 380ms, 자판 위에서 돌아오면 길이 길어 475ms 남짓 */
    assert.ok(keys ? mounted >= 28 && mounted <= 32 : mounted >= 22 && mounted <= 26, `${mounted}번째 장면`);
    r.drill(false);
    r.settle();
    r.drill(true);
    assert.ok(!r.player(), '다시 열어도 처음부터 기다린다');
    r.settle(6);
    r.drill(false);
    r.settle();
    assert.ok(!r.player());
    r.done();
  }
});
await test('내려가던 중에 되돌리거나 다른 투구 칸으로 가도 S 는 이어진다', () => {
  for (const how of ['back', 'tab'] as const) {
    const r = lessonScreen();
    raise(r);
    let last = r.s()!;
    if (how === 'back') r.drill(true);
    else r.lesson(false);
    for (let i = 1; i <= 70; i += 1) {
      if (how === 'back' && i === 9) r.drill(false);
      if (i === 14) r.emit('keyboardWillHide');
      const ms = (i * 1000) / 60;
      r.key(ms < 500 ? 3 : 4, ms < 500 ? closing(ms) : 0);
      r.frame();
      const now = r.s();
      assert.ok(now && dist(now, last) <= 393 * 0.13, `${how} ${i}번째 장면`);
      last = now!;
    }
    assert.equal(r.press(), how === 'tab');
    r.done();
  }
});
await test('레슨 밖의 자판 규칙은 그대로 — 다른 칸의 찾기 · 위에 쌓인 화면의 자판은 코치를 숨긴다', () => {
  const r = lessonScreen();
  raise(r);
  r.lesson(false);
  r.settle(4);
  r.emit('keyboardWillHide');
  r.key(4, 0);
  r.settle();
  assert.ok(r.s() && r.press());
  r.emit('keyboardWillShow');
  assert.equal(r.s(), null, '드릴 찾기의 자판');
  r.emit('keyboardWillHide');
  assert.ok(r.s());
  r.lesson(true);
  r.settle();
  assert.ok(r.s());
  r.stack('library/drill');
  r.emit('keyboardWillShow');
  assert.equal(r.s(), null, '위에 쌓인 화면의 자판');
  r.done();
});

/* ─────────────── 3. 자판이 오를 때의 질문 칸 ─────────────── */

await test('자판이 오르는 동안 질문 칸이 자판 뒤에 숨지 않는다 — 검수 녹화의 자판 높이로', () => {
  for (const [lag, news] of [[0, 0], [17, 0], [0, 6]]) {
    const r = lessonScreen();
    r.settle();
    if (news === 0) r.emit('keyboardWillShow');
    let last = r.fieldBottom();
    REAL_OPEN.forEach(([ms, real], i) => {
      if (news && i === news) r.emit('keyboardWillShow');
      r.key(1, opening(Math.max(0, ms - lag)));
      r.frame();
      const now = r.fieldBottom();
      assert.ok(now >= real - 0.5, `${ms}ms(늦음 ${lag}) 자판 ${real} 에 질문 칸 ${now.toFixed(0)}`);
      assert.ok(now >= last - 0.5 && now <= FULL + 8.5, '되돌아가거나 넘치지 않는다');
      last = now;
    });
    r.key(2, FULL);
    r.frame();
    assert.ok(Math.abs(r.fieldBottom() - FULL - 8) < 0.6, '다 오르면 자판 위 8pt');
    r.done();
  }
});
await test('자판 높이가 바뀌거나 그냥 내려도 질문 칸이 튀지 않는다', () => {
  const r = lessonScreen();
  raise(r);
  const go = (from: number, to: number) => {
    r.emit('keyboardWillShow', { endCoordinates: { screenY: WIN.height - to, height: to }, duration: 250 });
    let last = r.fieldBottom();
    for (let i = 1; i <= 15; i += 1) {
      const h = from + ((to - from) * i) / 15;
      r.key(1, h);
      r.frame();
      assert.ok(Math.abs(r.fieldBottom() - last) <= Math.abs(to - from) / 15 + 0.5, `${from}→${to}`);
      last = r.fieldBottom();
      assert.ok(Math.abs(last - h - 8) < 0.6);
    }
    r.key(2, to);
    r.frame();
    assert.ok(Math.abs(r.fieldBottom() - to - 8) < 0.6);
  };
  go(FULL, 372);
  go(372, FULL);
  /* 보내기 · 끌어 내리기 — iOS 는 어림이 끝나기 전(250ms)에 다 내렸다고 알린다 */
  let last = r.fieldBottom();
  for (let ms = 17; ms <= 250; ms += 17) {
    r.key(3, closing(ms));
    r.frame();
    assert.ok(r.fieldBottom() <= last + 0.01);
    last = r.fieldBottom();
  }
  r.key(4, 0);
  r.frame();
  assert.ok(last - r.fieldBottom() < 3, `끝에서 ${(last - r.fieldBottom()).toFixed(1)}pt 떨어졌다`);
  assert.ok(Math.abs(r.fieldBottom() - 97.3) < 0.1);
  r.done();
});

/* ─────────────── 4. 합친 뒤 — 왼쪽 나가기 단추(08) · 구속 대화(04) · 레슨이 한 버튼 층을 쓴다 ─────────────── */

await test('왼쪽 나가기 단추만큼 밀린 투구 하단바 — 보이는 칸을 누르면 그 칸이 열리고, 나가기 자리는 어느 칸도 아니다', () => {
  const { iconBarLayout, systemTabLayout, pitchLead, iconBarPaintedBottom, ICON_BAR } = modules(['shell/tab-bar-motion'], COMMON)('shell/tab-bar-motion');
  const hrefs = ['/videos', 'pitch:drills', 'pitch:lesson', '/videos?view=videos'];
  const row = WIN.width - 40;
  const lead = pitchLead(row - 70);
  const y = WIN.height - iconBarPaintedBottom(INSET.bottom) - ICON_BAR.painted / 2;
  for (const system of [true, false]) {
    const r = lessonScreen(['coach/dock']);
    r.lesson(false);
    r.settle();
    const g = (system ? systemTabLayout : iconBarLayout)(row - lead, 4, true, 0);
    const left = 20 + lead + g.railLeft + g.pad;
    hrefs.forEach((href, i) => {
      for (const at of [0.1, 0.5, 0.9]) assert.equal(r.tabAt(left + (i + at) * g.cell, y, system), href, `${system ? 'UIKit' : '직접 그린'} 하단바 ${i + 1}번째 칸 ${at}`);
    });
    for (let x = 20; x < 20 + lead - ICON_BAR.coachGap; x += 5) assert.equal(r.tabAt(x, y, system), null, `나가기 단추 자리 ${x}`);
    r.done();
  }
});
await test('구속 대화가 같은 화면에서 열리고 닫히면 코치 버튼도 바로 숨고 돌아온다(앱과 같은 컴파일)', () => {
  const r = lessonScreen(['coach/dock']);
  r.lesson(false);
  r.settle();
  r.stack('training-mechanics/programs');
  r.settle();
  assert.ok(r.press(), '프로그램 화면에는 버튼이 있다');
  for (let i = 0; i < 3; i += 1) {
    r.survey(true);
    assert.ok(!r.press(), '대화가 화면을 다 쓰는 동안에는 없다');
    r.survey(false);
    assert.ok(r.press(), '대화를 닫으면 돌아온다');
  }
  /* 대화 안에서 자판이 오르내려도 버튼이 끼어들지 않는다 */
  r.survey(true);
  r.emit('keyboardWillShow');
  assert.ok(!r.press());
  r.emit('keyboardWillHide');
  assert.ok(!r.press());
  r.done();
});
await test('레슨에서 자판을 올린 S 는 구속 대화를 다녀와도 제자리를 잃지 않는다(앱과 같은 컴파일)', () => {
  const r = lessonScreen(['coach/dock']);
  raise(r);
  assert.ok(r.s(), '레슨 자판은 S 를 숨기지 않는다');
  r.key(4, 0);
  r.emit('keyboardWillHide');
  r.settle();
  const seat = r.s()!;
  r.stack('training-mechanics/programs');
  r.survey(true);
  assert.equal(r.s(), null, '대화 위에는 S 가 없다');
  r.emit('keyboardWillShow');
  assert.equal(r.s(), null, '대화의 자판은 레슨 자판이 아니다');
  r.emit('keyboardWillHide');
  r.survey(false);
  r.stack();
  r.settle();
  assert.ok(dist(r.s()!, seat) < 0.5 && !r.press(), '돌아오면 질문 칸에 그대로 있다');
  r.done();
});

/** 투구를 드나드는 동안 대신 그리는 하단바 — 실제 부품을 붙여 그려진 자리를 잰다 */
function railScreen(win: number, active: string) {
  const shared = (v: Any) => ({ value: v, get() { return this.value; }, set(n: Any) { this.value = n; } });
  const clocks = new Set<Any>();
  const get = modules(['shell/pitch-rail', 'shell/tab-bar-motion', 'shell/tab-bar-compact', 'shell/system-tab-model', 'coach/dock-lesson', 'coach/dock-model', 'pitch/navigation'], {
    ...COMMON,
    'react-native-reanimated': withStub('reanimated', {
      default: stub('Animated'),
      makeMutable: shared,
      useSharedValue: (v: Any) => { const r = react.useRef(null); return (r.current ??= shared(v)); },
      useDerivedValue: (fn: () => Any) => { const r = react.useRef({ fn, get value() { return this.fn(); } }); r.current.fn = fn; return r.current; },
      useAnimatedStyle: (run: () => Any) => ({ run }),
      useFrameCallback(run: Any) { const r = react.useRef({}); r.current.run = run; react.useEffect(() => { clocks.add(r.current); return () => clocks.delete(r.current); }, []); },
      runOnJS: (f: Any) => f,
    }),
    'react-native': withStub('react-native', { useWindowDimensions: () => ({ ...WIN, width: win }), StyleSheet: { create: (x: unknown) => x, absoluteFill: {} }, Platform: { OS: 'ios', isPad: false } }),
    'expo-device': { isDevice: false },
    'expo-glass-effect': withStub('glass', { isLiquidGlassAvailable: () => true }),
    'lib/ui': withStub('lib/ui', { useTheme: () => 'dark', withAlpha: () => '#000' }),
    'shell/tab-motion-preference': { useReduceTransparency: () => false, useTabReduceMotion: () => false },
    'shell/tab-bar': withStub('shell/tab-bar', { TAB_GLYPH: {}, tabColors: () => ({}) }),
  });
  const { PitchRail } = get('shell/pitch-rail');
  const { dockBarFrames, dockBarReserve, dockGeometry } = get('coach/dock-model');
  const { pitchLead } = get('shell/tab-bar-motion');
  const { sinkerLessonDock } = get('shell/tab-bar-compact');
  const { lessonClockStep, lessonRail } = get('coach/dock-lesson');
  const { pitchTabs } = get('pitch/navigation');
  const root = [['/videos', 'baseball'], ['/today', 'home'], ['/training', 'dumbbell'], ['/records', 'records']].map(([href, icon]) => ({ href, icon, label: href }));
  const trail = dockBarReserve(win, INSET, 4, true);
  const now = { pitching: true, active };
  let exits = 0;
  const line = Math.min(448, win - 40);
  const lead = pitchLead(line - trail);
  const ui = mount(() => element(PitchRail, { ...now, compact: false, root, pitch: pitchTabs(true, true), lead, lineWidth: line, rootTrail: dockBarReserve(win, INSET, 4), pitchTrail: trail,
    onExit: () => { exits += 1; }, inside: now.active !== '/videos', children: null }, 'rail'));
  const cells = () => ui.find((h) => h.props?.pointerEvents === 'box-only');
  return {
    line, lead, trail, lesson: sinkerLessonDock,
    rest: (pitching: boolean, t: number) => dockBarFrames(dockGeometry(win, INSET, 4, pitching), 0, true, 0, 0, lessonRail(t)).rail,
    go(pitching: boolean, to: string) { Object.assign(now, { pitching, active: to }); dirty = true; ui.flush(); },
    frame(ms = 1000 / 60) {
      if (sinkerLessonDock.get() > 0 && now.active !== 'pitch:lesson') sinkerLessonDock.set(lessonClockStep(sinkerLessonDock.get(), 0, ms));
      clocks.forEach((c) => c.run({ timeSincePreviousFrame: ms }));
      ui.flush();
    },
    swapping: () => cells() !== null,
    /** 그려진 하단바(하단바 줄 왼쪽 끝에서) */
    drawn() {
      const [freed, rail] = [cells()!.node.kids[0], cells()!.node.kids[0].kids[0]].map((h) => flat(h.props.style));
      const width = line - trail - rail.left;
      const center = rail.left + width / 2 + freed.transform[0].translateX;
      return { left: center - (width * rail.transform[0].scaleX) / 2, right: center + (width * rail.transform[0].scaleX) / 2 };
    },
    disc() {
      const hit = ui.find((h) => h.props?.testID === 'pitch-exit');
      if (!hit) return null;
      const box = flat(hit.above.at(-1)!.props.style);
      const [{ translateX }, { scale }] = box.transform;
      return { width: box.width, right: box.width / 2 + translateX + (box.width * scale) / 2, label: hit.node.props.accessibilityLabel, role: hit.node.props.accessibilityRole, press: hit.node.props.onPress };
    },
    exits: () => exits,
    done: () => ui.unmount(),
  };
}
await test('레슨에서 바로 투구를 나가도 — 넓어진 하단바가 제 폭에서 이어지고, 왼쪽 나가기 단추 쪽은 레슨이 아닐 때와 똑같이 움직인다', () => {
  for (const win of [375, 393, 430]) {
    const r = railScreen(win, 'pitch:lesson');
    const plain = railScreen(win, 'pitch:drills');
    plain.go(false, '/today');
    r.lesson.set(1);
    const from = r.rest(true, 1);
    r.go(false, '/today');
    assert.ok(r.swapping(), '하단바 전체가 바뀌는 그림');
    let last = r.drawn();
    assert.ok(Math.abs(last.left - (from.left - 20)) < 0.6 && Math.abs(last.right - r.line) < 0.6, `${win} 떠나는 장면 ${last.left} ${last.right}`);
    for (let i = 0; i < 80 && r.swapping(); i += 1) {
      const d = r.drawn();
      assert.ok(d.right <= r.line + 0.6 && d.left >= -0.6, `${win} ${i}번째 장면 줄 밖 ${d.left} ${d.right}`);
      assert.ok(Math.abs(d.left - last.left) < 9 && Math.abs(d.right - last.right) < 9, `${win} ${i}번째 장면에 튀었다`);
      assert.ok(Math.abs(d.left - plain.drawn().left) < 0.1 && Math.abs(r.disc()!.right - plain.disc()!.right) < 0.1, `${win} ${i}번째 장면 왼쪽이 다르다`);
      last = d;
      r.frame();
      plain.frame();
    }
    assert.ok(!r.swapping(), '끝난다');
    const to = r.rest(false, 0);
    assert.ok(Math.abs(last.left - (to.left - 20)) < 1.5 && Math.abs(last.right - (to.left - 20 + to.width)) < 1.5, `${win} 닿는 장면 ${last.left} ${last.right}`);
    r.done();
    plain.done();
  }
});
await test('왼쪽 나가기 단추 — 44pt 이상, 이름은 갈 곳을 말하고, 투구 밖에서는 없다', () => {
  for (const win of [320, 360, 375, 393, 430]) {
    const r = railScreen(win, 'pitch:lesson');
    const x = r.disc()!;
    assert.ok(x.width >= 44 && x.role === 'button' && x.label === '뒤로');
    x.press();
    assert.equal(r.exits(), 1);
    r.go(true, '/videos');
    assert.equal(r.disc()!.label, '투구 나가기');
    r.go(false, '/today');
    for (let i = 0; i < 80; i += 1) r.frame();
    assert.equal(r.disc(), null);
    r.done();
  }
});

/* ─────────────── 5. 자판이 하단바를 덮을 때의 나가기 ─────────────── */

/** 앱 껍데기(app/index.tsx) 전체를 앱과 같은 컴파일로 — 웹뷰의 알림 · 하단바 누름 · 자판 소식만 넣고, 화면에 선 나가기 단추를 센다. 판 안쪽과 웹뷰는 가짜 */
async function shellScreen(coach: boolean) {
  const keys: Record<string, Set<() => void>> = {};
  let dismissed = 0;
  const timers = { setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval };
  const shared = (v: Any) => ({ value: v, get() { return this.value; }, set(n: Any) { this.value = n; } });
  const ME = { today: '2026-12-23', userId: 'u', coachPaid: coach, access: null };
  const hrefs = [['/videos', 'baseball', '투구'], ['/today', 'home', '홈'], ['/training', 'dumbbell', '트레이닝'], ['/records', 'records', '기록']];
  const get = modules(
    ['app/index', 'coach/fixed-header', 'coach/dock-model', 'coach/dock-lesson', 'coach/dock-store', 'pitch/navigation', 'notifications/push-model', 'pitch/pitch-back', 'pitch/tab', 'records/intent', 'shell/pitch-rail', 'shell/system-tab-model', 'shell/tab-bar-compact', 'shell/tab-bar-motion', 'shell/web-route'],
    {
      ...COMMON,
      'react-native-safe-area-context': { useSafeAreaInsets: () => INSET, SafeAreaInsetsContext: { Provider: stub('Provider') } },
      'react-native': withStub('react-native', {
        useWindowDimensions: () => WIN,
        StyleSheet: { create: (x: unknown) => x, absoluteFill: {} },
        Platform: { OS: 'ios', isPad: false },
        Keyboard: { addListener: (n: string, f: Any) => { (keys[n] ??= new Set()).add(f); return { remove: () => keys[n].delete(f) }; }, dismiss() { dismissed += 1; } },
        AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
        BackHandler: { addEventListener: () => ({ remove() {} }) },
      }),
      'react-native-reanimated': withStub('reanimated', {
        default: stub('Animated'),
        makeMutable: shared,
        useSharedValue: (v: Any) => { const r = react.useRef(null); return (r.current ??= shared(v)); },
        useDerivedValue: (fn: () => Any) => { const r = react.useRef({ fn, get value() { return this.fn(); } }); r.current.fn = fn; return r.current; },
        useAnimatedStyle: (run: () => Any) => ({ run }),
        useFrameCallback() {},
      }),
      'expo-device': { isDevice: false },
      'expo-glass-effect': withStub('glass', { isLiquidGlassAvailable: () => true }),
      'expo-router': withStub('expo-router', { useFocusEffect: (f: Any) => react.useEffect(f, [f]) }),
      'lib/ui': withStub('lib/ui', { useTheme: () => 'dark', withAlpha: () => '#000' }),
      'lib/rpc': withStub('lib/rpc', { rpc: () => new Promise(() => {}), RpcError: class extends Error {} }),
      'lib/site': { APP_UA: '', SITE_HOST: 'x.test', SITE_URL: 'https://x.test', START_PATH: '/today' },
      'lib/country-store': withStub('country', { useCountry: () => 'KR', countryNow: () => 'KR', followStorefront: async () => {} }),
      'lib/store': withStub('store', { loadJson: async () => null, saveJson: async () => {}, adoptWebValues: async () => {} }),
      'lib/prefs': withStub('prefs', { PREF_KEYS: [], onPrefsChange: () => () => {} }),
      'pitch/api': { loadMe: async () => ME, resetMe() {} },
      'org/space-store': withStub('space', { useSpace: () => ({ key: 'me', tabs: {}, spaces: [] }), spaceNow: () => ({ key: 'me', tabs: {}, spaces: [] }), refreshSpaces: async () => {} }),
      'shell/release': withStub('release', { canOpen: () => true, isBetaView: () => false, useRelease: () => ({}), useReleaseDecided: () => true, decidedNow: () => true, noticeLocked: () => false, restoreRelease: async () => {}, releaseOwnerNow: () => 'u', savedReleaseOwner: async () => 'u' }),
      'shell/web-nav': withStub('web-nav', { WEB_WAIT_MS: 4000, useWebNav() {}, webArrived() {}, setDestinationOf() {}, openWebAfter() {} }),
      'shell/transition': withStub('transition', { whenStill: (f: Any) => { f(); return () => {}; } }),
      'shell/push': { registerPush: async () => {}, usePushTaps() {} },
      'notifications/client': { onInboxChange: () => () => {} },
      'records/tab': withStub('records', { RECORDS_PATH: '/records' }),
      'coach/tab': withStub('coach', { COACH_PATH: '/coach' }),
      'dugout/home-tab': withStub('dugout', { isDugoutHome: () => false }),
      'notifications/delivered': { openDelivered: async () => {}, syncDelivered: async () => {} },
      'shell/tab-motion-preference': { useReduceTransparency: () => false, useTabReduceMotion: () => true },
      'shell/tab-pager': withStub('tab-pager', { useTabActive: () => true, TabPager: ({ index, slots }: Any) => slots[index] }),
      'shell/tab-bar': withStub('shell/tab-bar', {
        TAB_GLYPH: {}, tabColors: () => ({}), useTabBarOcclusion: () => 85, withoutDugout: (x: Any) => x, DEFAULT_SPORT_BARS: {},
        DEFAULT_TABS: hrefs.map(([href, icon, label]) => ({ href, icon, label })),
      }),
      'workout/outbox': { drainOutbox: async () => {}, setOutboxOwner() {} },
      'armcare/outbox': withStub('armcare', { drainChecks: async () => {} }),
      'videos/outbox': { drainVideos: async () => {} },
    },
    ['app/index']
  );
  globalThis.setInterval = (() => 0) as never;
  globalThis.setTimeout = ((f: Any, ms: number) => (ms ? 0 : timers.setTimeout(f, 0))) as never;
  const Shell = get('app/index').default;
  const ui = mount(() => element(Shell, {}, 'shell'));
  const settle = async () => { for (let i = 0; i < 6; i += 1) { await new Promise((ok) => timers.setTimeout(ok, 0)); ui.flush(); } };
  const say = async (msg: object) => {
    ui.find((h) => typeof h.props?.onMessage === 'function')!.node.props.onMessage({ nativeEvent: { data: JSON.stringify(msg), url: 'https://x.test/today' } });
    await settle();
  };
  await settle();
  await say({ t: 'tabbar', on: true });
  const bar = () => ui.find((h) => h.name.endsWith('.TabBar'))!.node.props;
  const all = (ok: (h: Host) => boolean) => {
    const out: { node: Host; above: Host[] }[] = [];
    ui.find((h) => { if (ok(h)) out.push(ui.find((x) => x === h)!); return false; });
    return out;
  };
  return {
    settle, bar,
    async tab(href: string) { bar().onPress(bar().tabs.find((t: Any) => t.href === href)); await settle(); },
    async key(name: string) { keys[name]?.forEach((f) => f()); await settle(); },
    /** 손가락과 화면 읽기가 닿는 나가기 단추 — row: 자판이 덮는 하단바 줄에 서 있다 */
    exits: () => all((h) => h.props?.testID === 'pitch-exit')
      .filter((x) => !x.above.some((h) => h.props?.accessibilityElementsHidden === true || h.props?.pointerEvents === 'none'))
      .map((x) => ({ row: x.above.some((h) => typeof flat(h.props?.style)?.bottom === 'number'), label: x.node.props.accessibilityLabel, press: x.node.props.onPress })),
    drawnInRow: () => all((h) => h.props?.testID === 'pitch-exit').filter((x) => x.above.some((h) => typeof flat(h.props?.style)?.bottom === 'number')).length,
    get dismissed() { return dismissed; },
    done() { ui.unmount(); Object.assign(globalThis, timers); },
  };
}
const places = (r: Awaited<ReturnType<typeof shellScreen>>) => r.exits().map((x) => (x.row ? 'row' : 'header'));

await test('레슨 · 드릴 검색에서 자판이 하단바를 덮어도 나가기는 늘 하나가 보이는 곳에 있고, 자판이 내려가면 하단바 옆으로 돌아온다', async () => {
  /* coach — 싱커 고정 막대가 있는 계정 · 없는 계정(투구 안의 막대) */
  for (const coach of [true, false]) {
    for (const href of ['pitch:drills', 'pitch:lesson']) {
      const r = await shellScreen(coach);
      const where = `${coach ? '고정 막대' : '투구 막대'} ${href}`;
      await r.tab('/videos');
      assert.deepEqual(places(r), ['row'], `${where} 투구에 들어오면 하단바 옆`);
      await r.tab(href);
      assert.equal(r.bar().active, href);
      assert.deepEqual(places(r), ['row'], `${where} 자판이 없으면 하단바 옆 하나`);
      await r.key('keyboardWillShow');
      assert.deepEqual(places(r), ['header'], `${where} 자판이 오르기 시작하면 위 막대에`);
      await r.key('keyboardDidShow');
      assert.deepEqual(places(r), ['header'], `${where} 자판이 떠 있는 동안 위 막대에 하나`);
      assert.equal(r.exits()[0].label, '뒤로');
      await r.key('keyboardWillHide');
      assert.deepEqual(places(r), ['header'], `${where} 아직 덮여 있다`);
      await r.key('keyboardDidHide');
      assert.deepEqual(places(r), ['row'], `${where} 다 내려가면 제자리로`);
      r.done();
    }
  }
});
await test('자판 위의 나가기를 누르면 자판을 내리고 한 걸음 뒤로 — 투구 홈, 그다음 싱커 홈', async () => {
  const r = await shellScreen(true);
  await r.tab('/videos');
  await r.tab('pitch:drills');
  await r.key('keyboardWillShow');
  await r.key('keyboardDidShow');
  const before = r.dismissed;
  r.exits()[0].press();
  await r.settle();
  assert.ok(r.dismissed > before, '자판을 내린다');
  assert.equal(r.bar().active, '/videos', '투구 홈으로');
  await r.key('keyboardWillHide');
  await r.key('keyboardDidHide');
  assert.deepEqual(r.exits().map((x) => [x.row, x.label]), [[true, '투구 나가기']]);
  r.exits()[0].press();
  await r.settle();
  assert.equal(r.bar().active, '/today', '싱커 홈으로');
  assert.deepEqual(places(r), [], '투구 밖에는 없다');
  r.done();
});
await test('투구 밖의 자판은 나가기를 만들지 않고, 하단바 옆 단추의 그림은 자판이 오가도 그대로 있다', async () => {
  const r = await shellScreen(true);
  await r.key('keyboardWillShow');
  await r.key('keyboardDidShow');
  assert.deepEqual(places(r), []);
  await r.key('keyboardDidHide');
  await r.tab('/videos');
  await r.tab('pitch:lesson');
  for (const n of ['keyboardWillShow', 'keyboardDidShow', 'keyboardWillHide', 'keyboardDidHide']) {
    await r.key(n);
    assert.equal(r.drawnInRow(), 1, `${n} — 자판이 지나가는 동안 하단바 줄이 달라 보이지 않는다`);
  }
  r.done();
});

console.log(`투구 재검수 — ${passed}개 통과`);
