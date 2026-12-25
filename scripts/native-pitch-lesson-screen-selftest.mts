/**
 * 투구 레슨 화면(PITCH-LESSON-01 R2) — 실제 화면 코드(pane.tsx · player.tsx · course-list.tsx)를 붙여, 셈(gate.ts · progress.ts)의 결과가
 * 화면에 그대로 닿는지 본다: 잠긴 질문이 감추는 것, 멈춘 날 · 방을 못 읽은 때 보이는 말, 다시 불러오기, 강의를 마친 순간, 계정이 바뀐 뒤의 늦은 저장.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-pitch-lesson-screen-selftest.mts
 * 화면 흉내(그리기 · 효과의 차례 · React Compiler 로 옮긴 코드)는 scripts/native-pitch-recheck-selftest.mts 의 것을 그대로 옮겼다. 서버 · 계정 · 폰 저장소 ·
 * 재생기 · 질문 칸만 흉내 낸다. 기기 화면 · 실제 배치 · VoiceOver 는 아니다(그것은 기기 검수가 본다). DB · 네트워크 · AI 를 쓰지 않는다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { SELECTOR_DRILLS } from '@/lib/mechanics/drill-selector-data';
import { isHeldDrill } from '@/lib/mechanics/hold';
import { LESSON_DRILL_NAMES, lessonIssue } from '@/lib/mechanics/lesson-issues';
import { EMPTY_CONDITIONS } from '@/lib/mechanics/lesson-match';
import { LESSON_HOLD_TEXT, LESSON_PAIN_TEXT, LESSON_SCOPE_TEXT } from '@/lib/mechanics/lesson-turn';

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
/* 옮긴 글은 파일마다 한 번만 만든다 — 화면을 띄울 때마다 다시 컴파일하면 이 묶음이 1분 가까이 걸린다. 모듈의 값은 화면마다 새로 */
const built = new Map<string, string>();
function modules(real: string[], over: Record<string, unknown>, compile: string[] = []) {
  const cache = new Map<string, Any>();
  const load = (file: string): Any => {
    if (cache.has(file)) return cache.get(file).exports;
    const m = { exports: {} as Any };
    cache.set(file, m);
    const whole = compile.some((name) => file === path.join(ROOT, 'native/src', `${name}.tsx`));
    const slot = `${whole}:${file}`;
    const js = built.get(slot) ?? ts.transpileModule(whole ? compiled(file) : fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }, fileName: file }).outputText;
    built.set(slot, js);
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
    console.error(`✗ ${name}\n  ${(e as Error).message.split('\n').slice(0, 3).join(' | ')}`);
    process.exitCode = 1;
  }
};
/* 재생이 재는 시각 — 벽시계 대신 시험이 돌린다 */
const realNow = Date.now;
let clock = 1_000_000;
Date.now = () => clock;
const tick = () => new Promise((r) => setImmediate(r));
const count = (list: readonly string[], x: string) => list.filter((t) => t === x).length;

/* ─────────────── 준비물 ─────────────── */

const TODAY = '2026-12-24';
const STORE_KEY = 'pitch-lesson-course:v1:';
const DRILLS = SELECTOR_DRILLS.filter((d) => d.drill && !d.powerOnly && !d.deferred && !d.provisional && !isHeldDrill(d.id)).map((d) => ({
  id: d.id,
  title: d.title,
  videoPath: 'x.mp4',
  referenceVideoId: null,
  stage: '기초',
  focusPoints: [],
}));
type Data = { today: string; drills: Any[]; hold: string | null; cap: number | null; ai: { ready: boolean; why?: string; left?: number } };
const DATA: Data = { today: TODAY, drills: DRILLS, hold: null, cap: null, ai: { ready: true, left: 5 } };
/** 어제 받아 둔 값 — 오늘 몸 상태로 믿지 않는다(방을 못 읽은 것과 같다) */
const STALE = { data: { ...DATA, today: '2026-12-23' }, fresh: false };
const watched = (k: string) => ({ [k]: { rev: 'demo-r1', spans: [[0, 30]], ended: true, complete: true, position: 30, duration: 30, updated: 1 } });
const stored = (...keys: string[]) => ({ v: 1, items: { demo: Object.assign({}, ...keys.map(watched)) } });
const EARLY = { kind: 'issue', id: 'opens-early' };
const SEP = 'hip-shoulder-separation';
const REASON = lessonIssue('opens-early')!.reason;
const HOOK = LESSON_DRILL_NAMES['훅엠 드릴'];
const HOVER = LESSON_DRILL_NAMES['호버 드릴'];
const HOW = '뒷다리를 굽혀 낮게 나가요.';
const none = { target: null, conditions: EMPTY_CONDITIONS };
const early = { target: EARLY, conditions: EMPTY_CONDITIONS };
const DRILL = { kind: 'drill', state: none, drill: HOOK, reply: HOW };
const SCOPE = { kind: 'scope', state: none, reply: LESSON_SCOPE_TEXT };
const PAIN = { kind: 'pain', state: none, reply: LESSON_PAIN_TEXT };
const CLARIFY = { kind: 'clarify', state: none, options: ['opens-early', 'arm-late'], reply: '어떤 고민에 가까운가요?' };
const UNREAD = '강의 진도를 불러오지 못했어요.';
const UNWRITTEN = '강의를 본 기록을 이 폰에 저장하지 못했어요. 앱을 끄면 사라질 수 있어요.';
const ROOM_UNREAD = '드릴 목록을 불러오지 못했어요.';
const ROOM_LOADING = '드릴 목록을 불러오는 중이에요.';
/** 계정 확인을 걸어 두었다가 손으로 끝낸다 */
const held = () => {
  let ok: (v: { userId: string }) => void = () => {};
  let fail: (e: Error) => void = () => {};
  const wait = new Promise<{ userId: string }>((a, b) => ((ok = a), (fail = b)));
  return { wait, ok: (userId: string) => ok({ userId }), fail: () => fail(new Error('offline')) };
};
const offline = async (): Promise<{ userId: string }> => {
  throw new Error('offline');
};

/* ─────────────── 레슨 칸 ─────────────── */

/** 진짜 레슨 칸(pane.tsx · course-list.tsx · 대화 · 진도 · 셈 파일) — 서버 · 계정 · 폰 저장소 · 강의 화면 · 질문 칸만 흉내 */
function pane(o: { data?: Data | null; fresh?: boolean; failed?: string | null; online?: boolean; done?: string[]; me?: () => Promise<{ userId: string }>; readFails?: boolean } = {}) {
  const net = { online: o.online ?? true, saveFails: false, readFails: o.readFails ?? false };
  const disk = new Map<string, unknown>([[`${STORE_KEY}u`, stored(...(o.done ?? []))]]);
  const spoken: string[] = [];
  const log = { load: 0, me: 0, scrolls: [] as Any[] };
  const screen: Any = { data: o.data === undefined ? DATA : o.data, fresh: o.fresh ?? true, failed: o.failed ?? null, refreshing: false };
  const asks: { args: Any; ok: (r: Any) => void }[] = [];
  const load = () => {
    log.load += 1;
  };
  /* 칸을 다시 열 때 화면이 부르는 것 */
  const hooks: { tab: () => void } = { tab() {} };
  const get = modules(
    [
      'pitch/lesson/pane',
      'pitch/lesson/course',
      'pitch/lesson/course-list',
      'pitch/lesson/course-store',
      'pitch/lesson/store',
      'pitch/lesson/gate',
      'pitch/lesson/progress',
      'pitch/lesson/space',
      'pitch/lesson/watch',
      'pitch/lesson/state',
      'pitch/lesson/room',
      'pitch/lesson/focus',
      'coach/dock-lesson',
      'pitch/drills/rows',
    ],
    {
      ...COMMON,
      'react-native': withStub('react-native', {
        useWindowDimensions: () => WIN,
        StyleSheet: { create: (x: unknown) => x, absoluteFill: {}, hairlineWidth: 0.5 },
        AccessibilityInfo: { announceForAccessibility: (t: string) => spoken.push(t) },
      }),
      'react-native-reanimated': withStub('react-native-reanimated', { useAnimatedStyle: (f: Any) => f() }),
      'expo-router': withStub('expo-router', { useIsFocused: () => true }),
      'shell/tab-pager': {
        useTabActive: () => true,
        useOnTabActive(f: () => void) {
          hooks.tab = f;
        },
        useRetapTop() {},
      },
      'shell/tab-motion-preference': { useTabReduceMotion: () => false },
      'shell/tab-bar-compact': { sinkerLessonLift: { value: 0 } },
      'shell/release': { canOpen: () => true, pushOpen() {}, useRelease: () => ({}) },
      'training/screen': { useScreenData: () => ({ ...screen, load, refresh: load }) },
      'pitch/pitch-back': { usePitchInner() {} },
      'pitch/pane': withStub('pitch/pane', { paneSide: () => 16, useCloseOnLeave() {} }),
      'pitch/lesson/player': withStub('player', {}),
      'pitch/lesson/field': withStub('field', {}),
      'lib/rpc': { sessionEpoch: () => 1, rpc: (_a: string, args: Any) => new Promise((ok) => asks.push({ args, ok })) },
      'lib/store': {
        cacheEpoch: () => 1,
        tryLoadJson: async (k: string) => net.readFails ? { ok: false } : { ok: true, value: disk.get(k) ?? null },
        trySaveJson: async (k: string, v: unknown) => !net.saveFails && (disk.set(k, structuredClone(v)), true),
      },
      'pitch/velocity-ui': { newId: () => `q${asks.length + 1}` },
      'mechanics/parts': { leave() {} },
      'pitch/api': {
        loadMe: async () => {
          log.me += 1;
          if (o.me) return o.me();
          if (!net.online) throw new Error('offline');
          return { userId: 'u' };
        },
      },
    },
    ['pitch/lesson/pane', 'pitch/lesson/course-list']
  );
  const { LessonPane } = get('pitch/lesson/pane');
  const { lessonRoom } = get('pitch/lesson/store');
  const { courseStore } = get('pitch/lesson/course-store');
  let root: Any = null;
  const all = (ok: (h: Any) => boolean) => {
    const out: Any[] = [];
    root.find((h: Any) => {
      if (ok(h)) out.push(h);
      return false;
    });
    return out;
  };
  /* 굴리는 본문의 ref — 맨 위로 보낸 횟수를 센다 */
  const refs = () => {
    const s = root?.find((h: Any) => h.props?.testID === 'lesson-scroll')?.node;
    if (s?.props.ref) s.props.ref.current = { scrollTo: (x: Any) => log.scrolls.push(x) };
  };
  const settle = async () => {
    for (let i = 0; i < 5; i += 1) {
      await tick();
      root?.flush();
      refs();
    }
  };
  const strings = (h: Any, out: string[]) => {
    const k = h.props?.children;
    for (const x of Array.isArray(k) ? k : [k]) if (typeof x === 'string') out.push(x);
    if (typeof h.props?.label === 'string') out.push(h.props.label);
  };
  const id = (t: string) => all((h) => h.props?.testID === t)[0] ?? null;
  return {
    spoken,
    log,
    screen,
    net,
    asks,
    lessonRoom,
    courseStore,
    settle,
    all,
    id,
    async open() {
      root = mount(() => element(LessonPane, { today: TODAY, bottom: 85, visit: 1, onDrills() {}, onTab() {} }));
      refs();
      await settle();
    },
    /** 화면에 보이는 글(단추 이름 포함) */
    texts(): string[] {
      const out: string[] = [];
      all((h) => (strings(h, out), false));
      return out;
    },
    /** 그 칸 안에 보이는 글 */
    inside(h: Any): string[] {
      const out: string[] = [];
      const walk = (x: Any) => (strings(x, out), x.kids.forEach(walk));
      walk(h);
      return out;
    },
    label: (t: string) => all((h) => h.props?.accessibilityLabel === t && h.props?.onPress)[0] ?? null,
    host: (n: string) => all((h) => h.name.endsWith(n))[0] ?? null,
    async press(h: Any) {
      assert.ok(h, '누를 것이 없다');
      h.props.onPress();
      root.flush();
      await settle();
    },
    async act(run: () => void) {
      run();
      root.flush();
      await settle();
    },
    /** 다른 칸에 갔다가 이 칸으로 돌아옴 */
    tabOn: () => hooks.tab(),
    answer(a: Any) {
      const last = asks.at(-1)!;
      last.ok({ ok: true, requestId: last.args.requestId, answer: a, left: 3 });
    },
    close: () => root.unmount(),
  };
}
const pick = async (p: ReturnType<typeof pane>, target: Any = EARLY) => {
  p.lessonRoom.dispatch({ type: 'pick', target });
  await p.settle();
};
const say = async (p: ReturnType<typeof pane>, text: string, answer: Any) => {
  p.lessonRoom.send(text);
  await p.settle();
  p.answer(answer);
  await p.settle();
};
const guideLinks = (p: ReturnType<typeof pane>) => p.all((h) => String(h.props?.accessibilityLabel).endsWith('동작 자세히')).length;

await test('방을 못 읽었어도 안 본 강의의 이유 · 동작 자세히는 감추고 강의 안내를 보인다 — 강의를 봤으면 보인다', async () => {
  for (const data of [null, DATA]) {
    const p = pane({ data });
    await p.open();
    await pick(p);
    assert.ok(!p.texts().includes(REASON), '이유 한 줄');
    assert.equal(guideLinks(p), 0, '동작 자세히');
    assert.ok(p.id('lesson-teaser'), '강의 안내');
    p.close();
    const q = pane({ data, done: [SEP] });
    await q.open();
    await pick(q);
    assert.ok(q.texts().includes(REASON));
    assert.equal(guideLinks(q), 1);
    assert.equal(q.id('lesson-teaser'), null);
    q.close();
  }
});
await test('통증인 날 — 안 본 강의면 이유 · 동작 자세히를 감춘 채 멈춤만 보인다. 체크인 단추는 오늘 읽은 값일 때만', async () => {
  for (const hold of ['pain', 'painUnknown'] as const) {
    const p = pane({ data: { ...DATA, hold } });
    await p.open();
    await pick(p);
    assert.ok(!p.texts().includes(REASON));
    assert.equal(guideLinks(p), 0);
    assert.equal(p.id('lesson-teaser'), null, '멈춘 날에는 강의 안내를 얹지 않는다');
    assert.ok(p.texts().includes(LESSON_HOLD_TEXT[hold]));
    assert.equal(p.texts().includes('오늘 체크인하기'), hold === 'painUnknown');
    p.close();
  }
  const stale = pane({ ...STALE, data: { ...STALE.data, hold: 'painUnknown' } });
  await stale.open();
  await pick(stale);
  await say(stale, '아파요', { ...PAIN, state: early });
  assert.equal(count(stale.texts(), LESSON_PAIN_TEXT), 1, '방이 없어도 멈춤 글');
  assert.ok(!stale.texts().includes('오늘 체크인하기'), '어제 값으로 권하지 않는다');
  stale.close();
});
await test('고민 없이 아프다고 함 · 방 없음 — 멈춤 한 줄이 한 번 보이고 화면 읽기도 한 번 말한다', async () => {
  const p = pane({ data: null });
  await p.open();
  await say(p, '팔꿈치가 아파요', PAIN);
  assert.equal(count(p.texts(), LESSON_PAIN_TEXT), 1, p.texts().join('|'));
  assert.deepEqual(p.spoken, [LESSON_PAIN_TEXT]);
  p.close();
});
await test('진도를 못 읽음 — 까닭과 다시 불러오기가 보이고, 누르면 진도와 드릴 목록을 모두 다시 읽는다(고른 질문 · 드릴만 물은 질문)', async () => {
  for (const which of ['target', 'drill']) {
    const p = pane({ online: false, done: [SEP, 'drop'] });
    await p.open();
    if (which === 'target') await pick(p);
    else await say(p, '훅엠 드릴?', DRILL);
    assert.equal(count(p.texts(), UNREAD), 1, which);
    assert.equal(p.id('lesson-teaser'), null, '진도를 모르면 잠겼다고도 하지 않는다');
    p.net.online = true;
    const loads = p.log.load;
    const reads = p.log.me;
    await p.press(p.id('lesson-progress-retry'));
    assert.ok(p.log.load > loads, `${which} 드릴 목록`);
    assert.ok(p.log.me > reads, `${which} 진도`);
    assert.equal(p.id('lesson-progress-retry'), null, '읽히면 사라진다');
    p.close();
  }
});
await test('진도를 기다리거나 못 읽은 동안에도 레슨 밖이라는 답은 화면에 보인다 — 화면 읽기에만 말하고 화면에서 빠지지 않는다', async () => {
  for (const online of [false, true]) {
    const p = pane({ online, done: [] });
    await p.open();
    await pick(p);
    await say(p, '오늘 날씨 어때요?', { ...SCOPE, state: early });
    assert.equal(count(p.texts(), LESSON_SCOPE_TEXT), 1, `${online} ${p.texts().join('|')}`);
    assert.deepEqual(p.spoken, [LESSON_SCOPE_TEXT]);
    /* 못 읽었으면 다시 불러오기, 읽었으면 강의 안내가 그 밑에 그대로 */
    assert.equal(Boolean(p.id('lesson-progress-retry')), !online);
    assert.equal(Boolean(p.id('lesson-teaser')), online);
    p.close();
  }
});
await test('방을 못 읽은 동안에도 답은 보인다 — 되묻는 물음과 보기, 레슨 밖 한 줄, 드릴 질문의 강의 안내. 빈 글을 읽히지 않는다', async () => {
  const world = () => pane({ ...STALE, failed: '오류' });
  const a = world();
  await a.open();
  await say(a, '잘 안 돼요', CLARIFY);
  assert.equal(count(a.texts(), CLARIFY.reply), 1, a.texts().join('|'));
  /* 보기 단추 — 아래 고르기 목록의 같은 글과 헷갈리지 않게 단추만 센다 */
  assert.deepEqual(a.all((h) => h.name.endsWith('.EmptyAction')).map((h) => h.props.label), ['몸이 일찍 열려요', '팔이 늦게 따라와요']);
  assert.deepEqual(a.spoken, [CLARIFY.reply]);
  a.close();
  const b = world();
  await b.open();
  await say(b, '오늘 날씨 어때요?', SCOPE);
  assert.equal(count(b.texts(), LESSON_SCOPE_TEXT), 1);
  assert.deepEqual(b.spoken, [LESSON_SCOPE_TEXT]);
  b.close();
  /* 드릴만 물음 — 강의를 안 봤으면 방을 기다리지 않고 강의 안내 */
  const c = world();
  await c.open();
  await say(c, '훅엠 드릴 어떻게 해요?', DRILL);
  assert.ok(c.id('lesson-teaser'), c.texts().join('|'));
  assert.ok(!c.texts().includes(HOW), '설명은 감춘다');
  assert.equal(c.id('lesson-asked-drill'), null);
  c.close();
  /* 강의를 봤으면 드릴 목록을 기다린다 — 못 읽었으면 그렇게 말하고 다시 불러오기 */
  const d = pane({ ...STALE, failed: '오류', done: ['drop'] });
  await d.open();
  await say(d, '훅엠 드릴 어떻게 해요?', DRILL);
  assert.equal(count(d.texts(), ROOM_UNREAD), 1, d.texts().join('|'));
  assert.ok(!d.texts().includes(HOW), '자격을 모른 채 설명하지 않는다');
  assert.ok(!d.spoken.includes(''), '빈 글을 읽히지 않는다');
  const loads = d.log.load;
  await d.press(d.id('lesson-progress-retry'));
  assert.ok(d.log.load > loads);
  /* 읽히면 그 드릴 칸이 선다 */
  await d.act(() => Object.assign(d.screen, { data: DATA, fresh: true, failed: null }));
  assert.ok(d.id('lesson-asked-drill'));
  assert.equal(count(d.texts(), HOW), 1);
  assert.equal(d.id('lesson-progress-retry'), null);
  d.close();
  /* 고른 질문 + 레슨 밖 — 강의 안내 위에, 본 강의면 기다리는 자리 위에 */
  for (const done of [[], [SEP]]) {
    const e = pane({ ...STALE, failed: '오류', done });
    await e.open();
    await pick(e);
    await say(e, '오늘 날씨 어때요?', { ...SCOPE, state: early });
    assert.equal(count(e.texts(), LESSON_SCOPE_TEXT), 1, `${done.length} ${e.texts().join('|')}`);
    e.close();
  }
});
await test('드릴만 물은 답 — 그 드릴 한 칸에 설명이 한 번. 다음 질문을 읽는 동안은 접고, 레슨 밖의 말은 드릴 칸 밖에 따로 한 줄', async () => {
  const p = pane({ done: ['drop'] });
  await p.open();
  await say(p, '훅엠 드릴 어떻게 해요?', DRILL);
  assert.ok(p.id('lesson-asked-drill'));
  assert.equal(count(p.texts(), HOW), 1, p.texts().join('|'));
  p.lessonRoom.send('비 와요?');
  await p.settle();
  assert.equal(p.id('lesson-asked-drill'), null, '읽는 동안에는 앞 답을 접는다');
  p.answer(SCOPE);
  await p.settle();
  assert.ok(p.id('lesson-asked-drill'));
  assert.equal(count(p.texts(), LESSON_SCOPE_TEXT), 1, p.texts().join('|'));
  assert.ok(!p.inside(p.id('lesson-asked-drill')).includes(LESSON_SCOPE_TEXT), '드릴 설명 자리가 아니다');
  /* 영상 보기는 그 드릴의 상세를 연다 */
  await p.press(p.label('훅엠 드릴 영상 보기'));
  assert.equal(p.host('.DrillPanel')?.props.drill.id, HOOK);
  p.close();
});
await test('드릴만 물은 질문 — 강의를 본 뒤 그 드릴이 오늘은 쉬는 드릴이면 그렇게 말한다(빈 화면으로 돌아오지 않는다)', async () => {
  const p = pane({ data: { ...DATA, hold: 'armSpent' }, done: ['arm-at-contact'] });
  await p.open();
  await say(p, '호버 드릴 어떻게 해요?', { ...DRILL, drill: HOVER });
  assert.equal(p.id('lesson-asked-drill'), null);
  assert.equal(count(p.texts(), '오늘 팔을 많이 써서 물어본 드릴은 쉬어요.'), 1, p.texts().join('|'));
  assert.deepEqual(p.spoken, ['오늘 팔을 많이 써서 물어본 드릴은 쉬어요.']);
  p.close();
});
await test('고른 질문 안의 짚은 드릴 — 설명은 한 번, 레슨 밖의 말은 한 번, 추천이 비었을 때의 까닭은 남는다', async () => {
  const p = pane({ done: [SEP] });
  await p.open();
  await pick(p);
  await say(p, '훅엠 드릴?', { ...DRILL, state: early });
  assert.equal(count(p.texts(), HOW), 1, p.texts().join('|'));
  await say(p, '비 와요?', { ...SCOPE, state: early });
  assert.equal(count(p.texts(), LESSON_SCOPE_TEXT), 1, p.texts().join('|'));
  p.close();
  const q = pane({ done: [SEP], data: { ...DATA, drills: [] } });
  await q.open();
  await pick(q);
  assert.ok(q.texts().includes('지금 볼 수 있는 드릴이 없어요.'), q.texts().join('|'));
  q.close();
});
await test('한도로 막혀 읽혀도 기다리던 질문을 거두지 않고, 끝나면 이용 상태를 한 번 더 읽는다. 동의를 거두면 거둔다', async () => {
  const reply = { kind: 'clarify', state: early, options: [], reply: '네' };
  const p = pane({ done: [SEP] });
  await p.open();
  await pick(p);
  p.lessonRoom.send('공 없이');
  await p.settle();
  await p.act(() => (p.screen.data = { ...DATA, ai: { ready: false, why: 'daily' } }));
  assert.notEqual(p.lessonRoom.now().pending, null, '한도로 읽혀도 기다린다');
  const loads = p.log.load;
  p.answer(reply);
  await p.settle();
  assert.equal(p.log.load, loads + 1, '끝나면 한 번 더 읽는다');
  await p.settle();
  assert.equal(p.log.load, loads + 1, '되풀이하지 않는다');
  p.close();
  const q = pane({ done: [SEP] });
  await q.open();
  await pick(q);
  q.lessonRoom.send('공 없이');
  await q.settle();
  const before = q.log.load;
  await q.act(() => (q.screen.data = { ...DATA, ai: { ready: false, why: 'consent' } }));
  assert.equal(q.lessonRoom.now().pending, null, '동의를 거두면 거둔다');
  assert.equal(q.log.load, before, '거둔 것은 다시 읽지 않는다');
  q.close();
  const r = pane({ done: [SEP] });
  await r.open();
  await pick(r);
  r.lessonRoom.send('공 없이');
  await r.settle();
  const usual = r.log.load;
  r.answer(reply);
  await r.settle();
  assert.equal(r.log.load, usual, '평소에는 다시 읽지 않는다');
  r.close();
});
await test('강의를 열고 돌아오기 — 강의가 연 질문이면 맨 위로, 이미 열린 질문이면 굴린 자리 그대로. 다른 강의를 봐도 돌아갈 질문을 잊지 않는다', async () => {
  const p = pane({});
  await p.open();
  await pick(p);
  await p.press(p.id('lesson-teaser-play'));
  assert.equal(p.host('.LecturePlayer').props.lectureKey, SEP);
  await p.courseStore.record(SEP, { spans: [[0, 30]], ended: true, complete: true, position: 30, duration: 30 });
  await p.settle();
  let player = p.host('.LecturePlayer').props;
  assert.ok(player.onReturn, '돌아갈 질문');
  assert.ok(player.returnView.picks > 0);
  assert.equal(player.returnView.title, '몸이 일찍 열려요');
  assert.equal(player.practice.status, 'ok');
  p.log.scrolls.length = 0;
  await p.act(() => player.onReturn());
  assert.equal(p.log.scrolls.length, 1, '맨 위로');
  assert.equal(p.host('.LecturePlayer'), null);
  assert.equal(p.spoken.at(-1)?.startsWith('질문으로 돌아왔어요.'), true);
  /* 이미 열린 질문에서 목록으로 강의를 다시 봄 */
  await p.press(p.id('lesson-course-line'));
  await p.press(p.id(`lesson-lecture-${SEP}`));
  player = p.host('.LecturePlayer').props;
  assert.ok(player.onReturn);
  p.log.scrolls.length = 0;
  await p.act(() => player.onReturn());
  assert.equal(p.log.scrolls.length, 0, '굴린 자리 그대로');
  p.close();
  const q = pane({});
  await q.open();
  await pick(q);
  await q.press(q.id('lesson-teaser-play'));
  await q.act(() => q.host('.LecturePlayer').props.onNext('drift'));
  assert.equal(q.host('.LecturePlayer').props.onReturn, null, '다른 강의에서는 돌아가기를 권하지 않는다');
  await q.act(() => q.host('.LecturePlayer').props.onNext(SEP));
  assert.ok(q.host('.LecturePlayer').props.onReturn, '그 강의로 오면 다시');
  q.close();
});
await test('멈춘 동안 지난 질문을 펼쳐도 드릴 설명이 없다', async () => {
  const p = pane({ done: ['drop'] });
  await p.open();
  await say(p, '훅엠 드릴?', DRILL);
  await say(p, '팔꿈치가 아파요', PAIN);
  await p.press(p.all((h) => h.props?.accessibilityState?.expanded === false && h.props.onPress && h.props.testID !== 'lesson-more')[0]);
  assert.ok(!p.texts().includes(HOW), p.texts().join('|'));
  assert.ok(p.texts().includes(LESSON_PAIN_TEXT));
  p.close();
});
await test('드릴 상세 — 지금 볼 수 있는 드릴만 열리고, 멈추면 닫힌 채 다시 열리지 않는다. 강의 연습의 드릴도 같은 문으로', async () => {
  const p = pane({ done: [SEP] });
  await p.open();
  await pick(p);
  const row = p.host('.DrillRow');
  await p.act(() => row.props.onOpen(row.props.drill.id));
  assert.ok(p.host('.DrillPanel'));
  await p.act(() => (p.screen.data = { ...DATA, hold: 'pain' }));
  assert.equal(p.host('.DrillPanel'), null);
  await p.act(() => (p.screen.data = DATA));
  assert.equal(p.host('.DrillPanel'), null, '다시 열리지 않는다');
  p.close();
  const q = pane({ done: [SEP] });
  await q.open();
  await q.press(q.id('lesson-course-line'));
  await q.press(q.id(`lesson-lecture-${SEP}`));
  const player = q.host('.LecturePlayer').props;
  await q.act(() => player.onOpenDrill(player.practice.ids[0]));
  assert.ok(q.host('.DrillPanel'), '강의 연습의 드릴');
  /* 연습 목록에 없는 드릴은 열리지 않는다 */
  await q.act(() => q.host('.DrillPanel').props.onClose());
  await q.act(() => player.onOpenDrill(HOOK));
  assert.equal(q.host('.DrillPanel'), null);
  q.close();
});
await test('강의 화면에 넘기는 것 — 다음 추천은 진도를 읽었을 때만, 드릴 목록을 못 읽었으면 다시 불러오기를 함께', async () => {
  const p = pane({ online: false });
  await p.open();
  await p.press(p.id('lesson-course-line'));
  await p.press(p.id('lesson-lecture-drift'));
  let player = p.host('.LecturePlayer').props;
  assert.equal(player.next, null, '진도를 못 읽었는데 1강을 권하지 않는다');
  assert.deepEqual([player.practice.status, player.practice.note, player.practice.retry], ['locked', UNREAD, '다시 불러오기']);
  const loads = p.log.load;
  await p.act(() => player.onReload());
  assert.ok(p.log.load > loads, '강의 화면의 다시 불러오기는 레슨 칸의 것과 같다');
  p.close();
  const q = pane({ ...STALE, failed: '오류', done: ['drift'] });
  await q.open();
  await q.press(q.id('lesson-course-line'));
  await q.press(q.id('lesson-lecture-drift'));
  player = q.host('.LecturePlayer').props;
  assert.equal(player.next?.key, 'coil', '읽었으면 안 본 다음 강의');
  assert.deepEqual([player.practice.status, player.practice.note, player.practice.retry], ['empty', ROOM_UNREAD, '다시 불러오기']);
  q.close();
});
await test('강의 줄 · 목록 — 진도를 못 읽었으면 0강을 봤다고 하지 않고, 읽었으면 본 수와 다음 추천을 말한다', async () => {
  const p = pane({ online: false });
  await p.open();
  const line = p.id('lesson-course-line');
  assert.equal(line.props.accessibilityLabel, '강의, 강의 진도를 불러오지 못했어요');
  assert.ok(!p.inside(line).some((t) => /\d/.test(t)), p.inside(line).join('|'));
  await p.press(line);
  const list = p.texts();
  assert.ok(!list.some((t) => /0강|0\/\d/.test(t)), list.join('|'));
  assert.ok(!list.includes('다음 추천'), '못 읽었는데 1강을 권하지 않는다');
  assert.ok(list.some((t) => t.startsWith(UNREAD)), '못 읽었다는 말과 다시 불러오기');
  p.close();
  const q = pane({ done: ['drift'] });
  await q.open();
  assert.equal(q.id('lesson-course-line').props.accessibilityLabel, '강의, 다음 강의 · 2강 코일, 21강 가운데 1강 봤어요');
  await q.press(q.id('lesson-course-line'));
  assert.ok(q.texts().some((t) => t.startsWith('21강 가운데 1강을 봤어요.')));
  assert.ok(q.texts().includes('1/2') && q.texts().includes('다음 추천'));
  q.close();
});

/* ── 마지막 검토가 찾은 빈틈 — 하나씩만 보이는가, 접히는가, 다시 읽는가 ── */

await test('고른 질문 안의 되물음 — 물음은 보기 위에 한 번뿐이다(잠긴 질문 · 열린 질문 · 진도를 모를 때 · 방이 없을 때)', async () => {
  const worlds = { locked: {}, open: { done: [SEP] }, unread: { online: false }, bareLocked: { ...STALE, failed: '오류' }, bareOpen: { ...STALE, failed: '오류', done: [SEP] } };
  for (const [name, o] of Object.entries(worlds)) {
    const p = pane(o);
    await p.open();
    await pick(p);
    await say(p, '음 잘 안 돼요', { ...CLARIFY, state: early });
    assert.equal(count(p.texts(), CLARIFY.reply), 1, `${name} ${p.texts().join('|')}`);
    assert.equal(p.all((h) => h.name.endsWith('.EmptyAction') && ['몸이 일찍 열려요', '팔이 늦게 따라와요'].includes(h.props.label)).length, 2, name);
    p.close();
  }
});
await test('방을 못 읽은 채 고른 질문 — 강의 안내 · 기다리는 자리는 결과 칸 안에 하나씩만 선다', async () => {
  const teasers = (p: ReturnType<typeof pane>) => p.all((h) => h.props?.testID === 'lesson-teaser').length;
  const faces = (p: ReturnType<typeof pane>) => p.all((h) => h.props?.testID === 'lesson-progress-face').length;
  const a = pane({ ...STALE });
  await a.open();
  await pick(a);
  assert.equal(teasers(a), 1, '강의 안내 하나');
  await say(a, '잘 모르겠어요', { ...CLARIFY, state: early });
  assert.equal(teasers(a), 1);
  a.close();
  /* 고른 질문 안의 짚은 드릴 · 강의는 봤다 — 기다리는 자리는 결과 칸의 것 하나, 못 읽었으면 그 까닭과 다시 불러오기 */
  const b = pane({ ...STALE, failed: '오류', done: [SEP] });
  await b.open();
  await pick(b);
  await say(b, '훅엠 드릴?', { ...DRILL, state: early });
  assert.equal(faces(b), 0, b.texts().join('|'));
  assert.equal(count(b.texts(), ROOM_UNREAD), 0);
  assert.equal(count(b.texts(), '추천 드릴을 불러오지 못했어요.'), 1, b.texts().join('|'));
  assert.equal(count(b.texts(), '다시 불러오기'), 1);
  const loads = b.log.load;
  await b.press(b.all((h) => h.props?.onPress && b.inside(h).includes('다시 불러오기'))[0]);
  assert.ok(b.log.load > loads);
  b.close();
});
await test('다음 질문을 읽는 동안에는 앞 답의 한 줄 · 기다리는 줄을 접는다. 드릴 목록을 읽는 중이면 단추 없이 기다리는 줄', async () => {
  const p = pane({});
  await p.open();
  await say(p, '오늘 날씨 어때요?', SCOPE);
  assert.equal(count(p.texts(), LESSON_SCOPE_TEXT), 1);
  p.lessonRoom.send('그럼 이건요?');
  await p.settle();
  assert.equal(count(p.texts(), LESSON_SCOPE_TEXT), 0, p.texts().join('|'));
  p.close();
  const a = pane({ ...STALE, done: ['drop'] });
  await a.open();
  await say(a, '훅엠 드릴?', DRILL);
  assert.equal(count(a.texts(), ROOM_LOADING), 1, a.texts().join('|'));
  assert.equal(a.id('lesson-progress-retry'), null, '읽는 중에는 단추가 없다');
  a.lessonRoom.send('비 와요?');
  await a.settle();
  assert.equal(a.id('lesson-progress-face'), null, '읽는 동안에는 접는다');
  a.close();
  /* 진도도 방도 못 읽었으면 진도의 까닭이 먼저 */
  const b = pane({ ...STALE, failed: '오류', online: false, done: ['drop'] });
  await b.open();
  await say(b, '훅엠 드릴?', DRILL);
  assert.equal(count(b.texts(), UNREAD), 1, b.texts().join('|'));
  assert.ok(b.id('lesson-progress-retry'));
  b.close();
});
await test('방을 못 읽은 채 답이 왔다 — 강의를 본 질문이면 화면 읽기가 기다리는 까닭을 말한다(아무 말 없이 두지 않는다)', async () => {
  const a = pane({ ...STALE, failed: '오류', done: ['drop'] });
  await a.open();
  await say(a, '훅엠 드릴 어떻게 해요?', DRILL);
  assert.deepEqual(a.spoken, [ROOM_UNREAD]);
  a.close();
  const b = pane({ ...STALE, done: [SEP] });
  await b.open();
  await pick(b);
  await say(b, '공 없이 할 수 있어요?', { kind: 'match', state: early, reply: '공 없이 할 수 있는 드릴로 골랐어요.' });
  assert.deepEqual(b.spoken, ['추천 드릴을 불러오는 중이에요.']);
  b.close();
});
await test('드릴만 물은 질문의 강의 안내는 그 드릴의 강의를 열고, 어느 강의에도 없는 드릴은 방이 없어도 되묻는다', async () => {
  const p = pane({});
  await p.open();
  await say(p, '훅엠 드릴 어떻게 해요?', DRILL);
  await p.press(p.id('lesson-teaser-play'));
  assert.equal(p.host('.LecturePlayer').props.lectureKey, 'drop');
  p.close();
  const q = pane({ ...STALE, failed: '오류' });
  await q.open();
  await say(q, '로커 스로우 어때요?', { ...DRILL, drill: LESSON_DRILL_NAMES['로커 스로우'] });
  assert.equal(count(q.texts(), CLARIFY.reply), 1, q.texts().join('|'));
  await say(q, '오늘 날씨 어때요?', SCOPE);
  assert.equal(count(q.texts(), LESSON_SCOPE_TEXT), 1, q.texts().join('|'));
  q.close();
});
await test('내 수준의 위 끝 · 영상 없는 드릴 — 강의의 드릴과 추천에 그대로 듣는다', async () => {
  /* 준비물의 드릴은 모두 기초 단계라 수준이 듣지 않는다 — 여기서는 실제 단계로 */
  const real = DRILLS.map((d) => ({ ...d, stage: SELECTOR_DRILLS.find((x) => x.id === d.id)!.stage }));
  const lecture = async (cap: number | null) => {
    const p = pane({ data: { ...DATA, drills: real, cap }, done: ['drift'] });
    await p.open();
    await p.press(p.id('lesson-course-line'));
    await p.press(p.id('lesson-lecture-drift'));
    const ids = p.host('.LecturePlayer').props.practice.ids as string[];
    p.close();
    return ids;
  };
  assert.equal((await lecture(null)).length, 3);
  assert.equal((await lecture(0)).length, 1, '기초 수준이면 기초 드릴만');
  const rows = async (drills: Any[]) => {
    const p = pane({ done: [SEP], data: { ...DATA, drills } });
    await p.open();
    await pick(p);
    const ids = p.all((h) => h.name.endsWith('.DrillRow')).map((h) => h.props.drill.id);
    p.close();
    return ids;
  };
  const [first] = await rows(DRILLS);
  assert.ok(first);
  assert.ok(!(await rows(DRILLS.map((d) => (d.id === first ? { ...d, videoPath: null } : d)))).includes(first), '영상이 없는 드릴');
});
await test('강의를 닫으면 오늘 몸 상태를 새로 읽고, 강의 · 목록이 덮은 동안 온 답은 말하지 않는다(질문 칸은 꺼져 있다)', async () => {
  const p = pane({});
  await p.open();
  await pick(p);
  await p.press(p.id('lesson-teaser-play'));
  const loads = p.log.load;
  await p.act(() => p.host('.LecturePlayer').props.onClose());
  assert.ok(p.log.load > loads, '돌아온 질문은 지금 자격으로 고른다');
  p.close();
  const q = pane({});
  await q.open();
  q.lessonRoom.send('오늘 날씨 어때요?');
  await q.settle();
  await q.press(q.id('lesson-course-line'));
  assert.equal(q.host('.LessonField').props.on, false, '덮인 질문 칸');
  q.answer(SCOPE);
  await q.settle();
  assert.deepEqual(q.spoken, []);
  q.close();
});
await test('진도를 읽는 중 — 강의 줄도 목록도 0강을 봤다고 하지 않고 다음 추천도 하지 않는다. 읽히면 본 수를 말한다', async () => {
  const hold = held();
  const p = pane({ me: () => hold.wait, done: ['drift'] });
  await p.open();
  const line = () => p.id('lesson-course-line');
  assert.equal(p.courseStore.now().status, 'loading');
  assert.ok(!p.inside(line()).some((t) => /\d/.test(t)), p.inside(line()).join('|'));
  assert.equal(line().props.accessibilityLabel, '강의, 강의 진도를 확인하고 있어요');
  await p.press(line());
  const list = p.inside(p.id('lesson-course'));
  assert.ok(!list.some((t) => /가운데 0강|0\/\d/.test(t)), list.join('|'));
  assert.ok(!list.includes('다음 추천'), '읽기 전에 권하지 않는다');
  hold.ok('u');
  await p.settle();
  assert.equal(line().props.accessibilityLabel, '강의, 다음 강의 · 2강 코일, 21강 가운데 1강 봤어요');
  p.close();
});
await test('못 읽은 진도는 다시 읽힌다 — 목록의 다시 불러오기 · 칸으로 돌아올 때 · 목록을 열 때 · 강의 화면의 다시 불러오기. 못 읽은 동안 장 머리는 강의 수만', async () => {
  const p = pane({ online: false, done: ['drift'] });
  await p.open();
  await p.press(p.id('lesson-course-line'));
  const heads = () => p.all((h) => h.props?.accessibilityRole === 'header' && typeof h.props.accessibilityLabel === 'string').map((h) => h.props.accessibilityLabel as string);
  assert.ok(heads().length >= 6 && !heads().some((t) => /봤어요/.test(t)), heads().join('|'));
  assert.ok(heads().includes('1장 이니셜 무브, 강의 2개'), heads().join('|'));
  p.net.online = true;
  await p.press(p.all((h) => h.props?.onPress && p.inside(h).includes('다시 불러오기'))[0]);
  assert.ok(p.texts().some((t) => t.startsWith('21강 가운데 1강을 봤어요.')), '목록의 다시 불러오기');
  p.close();
  const q = pane({ online: false, done: ['drift'] });
  await q.open();
  q.net.online = true;
  await q.act(() => q.tabOn());
  assert.equal(q.courseStore.now().status, 'ready', '칸으로 돌아올 때');
  q.close();
  const r = pane({ online: false, done: ['drift'] });
  await r.open();
  r.net.online = true;
  await r.press(r.id('lesson-course-line'));
  assert.equal(r.courseStore.now().status, 'ready', '목록을 열 때');
  r.close();
  const t = pane({ online: false, done: ['drift'] });
  await t.open();
  await t.press(t.id('lesson-course-line'));
  await t.press(t.id('lesson-lecture-drift'));
  t.net.online = true;
  await t.act(() => t.host('.LecturePlayer').props.onReload());
  assert.equal(t.host('.LecturePlayer').props.practice.status, 'ok', '강의 화면의 다시 불러오기');
  t.close();
});
await test('다음 추천은 이미 본 강의를 건너뛰고, 질문으로 돌아오면 지금 답의 한 줄을 화면 읽기가 함께 말한다', async () => {
  const p = pane({ done: ['drift'] });
  await p.open();
  await p.press(p.id('lesson-course-line'));
  await p.press(p.id('lesson-lecture-coil'));
  assert.equal(p.host('.LecturePlayer').props.next?.key, 'hip-hinge');
  p.close();
  const q = pane({ data: { ...DATA, hold: 'armSpent' } });
  await q.open();
  await say(q, '호버 드릴 어떻게 해요?', { ...DRILL, drill: HOVER });
  await q.press(q.id('lesson-teaser-play'));
  await q.courseStore.record('arm-at-contact', { spans: [[0, 30]], ended: true, complete: true, position: 30, duration: 30 });
  await q.settle();
  await q.act(() => q.host('.LecturePlayer').props.onReturn());
  assert.equal(q.spoken.at(-1), '질문으로 돌아왔어요. 오늘 팔을 많이 써서 물어본 드릴은 쉬어요.');
  q.close();
});

/* ── 마지막 수정분 점검이 찾은 빈틈 — 방을 기다리는 말 ── */

await test('고른 질문 안에서 드릴을 이름으로 물었다 · 방을 못 읽음 — 화면 읽기도 추천 드릴 이야기를 하고, 레슨 밖이면 그 말만 한다', async () => {
  const p = pane({ ...STALE, failed: '오류', done: [SEP] });
  await p.open();
  await pick(p);
  await say(p, '훅엠 드릴?', { ...DRILL, state: early });
  assert.deepEqual(p.spoken, ['추천 드릴을 불러오지 못했어요.']);
  await say(p, '오늘 날씨 어때요?', { ...SCOPE, state: early });
  assert.deepEqual(p.spoken.slice(1), [LESSON_SCOPE_TEXT]);
  p.close();
  /* 기다리는 동안에는 말한 글과 돌개의 이름이 같다 */
  const q = pane({ ...STALE, done: [SEP] });
  await q.open();
  await pick(q);
  assert.equal(q.all((h) => h.props?.accessibilityLabel === '추천 드릴을 불러오는 중이에요.').length, 1);
  q.close();
});
await test('방을 못 읽은 채 질문으로 돌아오면 그 까닭을 함께 말한다', async () => {
  const p = pane({ ...STALE, failed: '오류' });
  await p.open();
  await pick(p);
  await p.press(p.id('lesson-teaser-play'));
  await p.courseStore.record(SEP, { spans: [[0, 30]], ended: true, complete: true, position: 30, duration: 30 });
  await p.settle();
  await p.act(() => p.host('.LecturePlayer').props.onReturn());
  assert.equal(p.spoken.at(-1), '질문으로 돌아왔어요. 추천 드릴을 불러오지 못했어요.');
  p.close();
});
await test('말할 것이 없는 답이면 화면 읽기에 빈 글을 보내지 않는다', async () => {
  const p = pane({ ...STALE });
  await p.open();
  await say(p, '음', { kind: 'match', state: none, reply: '골랐어요.' });
  assert.deepEqual(p.spoken, []);
  p.close();
});

await test('강의 목록 — 읽기 오류가 기존 진도를 지우지 않는다', async () => {
  const p = pane({ done: ['drift'], readFails: true });
  await p.open();
  await p.press(p.id('lesson-course-line'));
  const listsError = p.texts().some((text) => text.startsWith(UNREAD));
  const coil = { spans: [[0, 30] as [number, number]], ended: true, complete: true, position: 30, duration: 30 };
  await p.courseStore.record('coil', coil);
  assert.equal(p.courseStore.done('coil'), false, '기존 진도를 읽기 전에는 새 진도를 저장하지 않는다');
  assert.ok(listsError, '빈 진도가 아닌 읽기 오류가 표시된다');
  p.net.readFails = false;
  await p.press(p.all((h) => h.props?.onPress && p.inside(h).includes('다시 불러오기'))[0]);
  assert.equal(p.courseStore.done('drift'), true, '다시 읽고 나면 기존 진도가 돌아온다');
  assert.equal(await p.courseStore.record('coil', coil), true);
  assert.equal(p.courseStore.done('drift'), true, '새 진도를 합치고 기존 진도를 보존한다');
  p.close();
});

await test('강의 목록 — 하단바 높이 위에서 스크롤을 자른다', async () => {
  const p = pane();
  await p.open();
  await p.press(p.id('lesson-course-line'));
  const list = p.id('lesson-course');
  const scroll = list.kids.find((h: Any) => h.name.endsWith('.ScrollView'));
  assert.ok(scroll && flat(scroll.props.style).marginBottom === 85, '하단바 뒤로 강의 행이 들어가지 않는다');
  assert.equal(flat(scroll.props.contentContainerStyle).paddingBottom, 24, '하단바 높이를 두 번 빼지 않는다');
  p.close();
});

await test('강의 목록 — 진도를 이 폰에 못 썼으면 그렇게 말하고 다시 저장할 수 있다. 저장되면 걷는다', async () => {
  const p = pane({ done: ['drift'] });
  await p.open();
  await p.press(p.id('lesson-course-line'));
  assert.equal(count(p.texts(), UNWRITTEN), 0);
  p.net.saveFails = true;
  await p.courseStore.record('coil', { spans: [[0, 30]], ended: true, complete: true, position: 30, duration: 30 });
  await p.settle();
  assert.equal(count(p.texts(), UNWRITTEN), 1, p.texts().join('|'));
  assert.ok(p.texts().some((t) => t.startsWith('21강 가운데 2강을 봤어요.')), '이 세션에서는 봤다');
  await p.press(p.id('lesson-progress-retry'));
  assert.equal(count(p.texts(), UNWRITTEN), 1, '또 못 쓰면 그대로');
  p.net.saveFails = false;
  await p.press(p.id('lesson-progress-retry'));
  assert.equal(count(p.texts(), UNWRITTEN), 0);
  assert.equal(p.courseStore.now().unwritten, false);
  p.close();
});

/* ─────────────── 강의 화면 ─────────────── */

const LIBRARY = DRILLS.map((d) => ({ id: d.id, playable: true, stage: d.stage }));
const DONE = '힙숄더 세퍼레이션 강의를 마쳤어요.';
const OPENED = '이제 ‘몸이 일찍 열려요’의 추천 드릴을 볼 수 있어요.';
const LOST = '강의 진도를 불러오지 못했어요. 방금 본 기록은 아직 남지 않았어요.';

/** 진짜 강의 화면(player.tsx · course-list.tsx · 진도 · 셈 파일)을 붙이고, 재생기 · 폰 저장소 · 계정만 흉내 낸다. 연습 칸은 레슨 칸처럼 gate.ts 로 셈해 넘긴다 */
function player(o: { key?: string; disk?: Record<string, unknown>; hold?: string | null; room?: 'ok' | 'loading' | 'failed'; back?: boolean; next?: string; reduce?: boolean } = {}) {
  const key = o.key ?? SEP;
  const disk = new Map<string, string>(Object.entries(o.disk ?? {}).map(([k, v]) => [k, JSON.stringify(v)]));
  const spoken: string[] = [];
  const writes: string[] = [];
  /** 계정 확인 — 시험이 바꿔 끼운다(누구인지 · 끊김 · 걸어 두기) */
  const world = { me: async (): Promise<{ userId: string }> => ({ userId: 'u' }), saveFails: false, active: true, room: o.room ?? 'ok', back: o.back ?? true, epoch: 1, cache: 1 };
  const listeners = new Map<string, Set<Any>>();
  const emit = (n: string, e: Any) => listeners.get(n)?.forEach((f) => f(e));
  const on = (n: string, f: Any) => {
    const s = listeners.get(n) ?? new Set();
    s.add(f);
    listeners.set(n, s);
    return () => void s.delete(f);
  };
  const video: Any = {
    currentTime: 0,
    playing: false,
    playbackRate: 1,
    duration: 30,
    play() {
      if (!video.playing) {
        video.playing = true;
        emit('playingChange', { isPlaying: true });
      }
    },
    pause() {
      if (video.playing) {
        video.playing = false;
        emit('playingChange', { isPlaying: false });
      }
    },
  };
  const get = modules(
    [
      'pitch/lesson/player',
      'pitch/lesson/course',
      'pitch/lesson/course-list',
      'pitch/lesson/course-store',
      'pitch/lesson/gate',
      'pitch/lesson/progress',
      'pitch/lesson/space',
      'pitch/lesson/watch',
      'pitch/lesson/state',
      'coach/dock-lesson',
    ],
    {
      ...COMMON,
      'react-native': withStub('react-native', {
        useWindowDimensions: () => WIN,
        StyleSheet: { create: (x: unknown) => x, absoluteFill: {}, hairlineWidth: 0.5 },
        AccessibilityInfo: { announceForAccessibility: (t: string) => spoken.push(t) },
      }),
      expo: {
        useEvent: (_p: Any, n: string, init: Any) => {
          const [v, set] = react.useState(init);
          react.useEffect(() => on(n, set), []);
          return v;
        },
        useEventListener: (_p: Any, n: string, f: Any) => {
          const r = react.useRef(f);
          r.current = f;
          react.useEffect(() => on(n, (e: Any) => r.current(e)), []);
        },
      },
      'expo-video': withStub('expo-video', {
        useVideoPlayer: (_a: Any, setup: Any) =>
          react.useMemo(() => {
            setup(video);
            return video;
          }, []),
      }),
      'videos/player-parts': withStub('player-parts', {
        playerCall: { play: (x: Any) => x.play(), pause: (x: Any) => x.pause(), seek: (x: Any, t: number) => void (x.currentTime = t) },
        secText: (t: Any) => String(t),
      }),
      'workout/exercise-video-active': { activeExerciseVideo: { activate() {}, release() {} }, nextVideoId: (x: string) => `${x}-1` },
      'workout/exercise-video-visibility': { useExerciseVideoLifecycle() {} },
      'shell/tab-pager': { useTabActive: () => world.active },
      'shell/tab-motion-preference': { useTabReduceMotion: () => o.reduce === true },
      'pitch/pitch-back': { usePitchInner() {} },
      'pitch/pane': { paneSide: () => 16 },
      'pitch/lesson/media': { lectureSource: () => ({ asset: 1, demo: true, revision: 'demo-r1', label: '테스트 영상' }) },
      'lib/rpc': { sessionEpoch: () => world.epoch },
      'lib/store': {
        cacheEpoch: () => world.cache,
        tryLoadJson: async (k: string) => ({ ok: true, value: disk.has(k) ? JSON.parse(disk.get(k)!) : null }),
        trySaveJson: async (k: string, v: unknown) => {
          writes.push(k);
          if (world.saveFails) return false;
          disk.set(k, JSON.stringify(v));
          return true;
        },
      },
      'pitch/api': { loadMe: () => world.me() },
    },
    ['pitch/lesson/player', 'pitch/lesson/course-list']
  );
  const { LecturePlayer } = get('pitch/lesson/player');
  const store = get('pitch/lesson/course-store');
  const gate = get('pitch/lesson/gate');
  const { EMPTY_LESSON } = get('pitch/lesson/state');
  const log = { returned: 0, closed: 0, reloads: 0, next: [] as string[] };
  /* 레슨 칸(pane.tsx)처럼 진도 · 방에서 연습 칸을 셈해 넘긴다 */
  const App = () => {
    const v = store.useCourse();
    const course = { ready: v.status === 'ready', failed: v.status === 'failed', done: (k: string) => v.status === 'ready' && v.items[k]?.complete === true };
    const room = world.room === 'ok' ? { library: LIBRARY, hold: o.hold ?? null, cap: null } : null;
    const practice = gate.practiceOf(key, EMPTY_LESSON, room, course, world.room === 'failed');
    const view = { title: '몸이 일찍 열려요', picks: course.done(key) && room && !o.hold ? 2 : 0, drill: false };
    return element(LecturePlayer, {
      lectureKey: key,
      bottom: 85,
      practice,
      drills: DRILLS,
      next: o.next ? get('pitch/lesson/course').lectureOf(o.next) : null,
      onNext: (k: string) => void log.next.push(k),
      onReturn: world.back ? () => void (log.returned += 1) : null,
      returnView: view,
      onOpenDrill() {},
      onReload: () => {
        log.reloads += 1;
        void store.courseStore.ensure();
      },
      onClose: () => void (log.closed += 1),
    });
  };
  let root: Any = null;
  const settle = async () => {
    for (let i = 0; i < 6; i += 1) {
      await tick();
      root?.flush();
    }
  };
  const has = (id: string) => root.find((h: Any) => h.props?.testID === id)?.node ?? null;
  return {
    key,
    spoken,
    writes,
    disk,
    world,
    log,
    store: store.courseStore,
    reset: store.resetCourse,
    settle,
    has,
    async open() {
      root = mount(() => element(App, {}));
      await settle();
    },
    texts(): string[] {
      const out: string[] = [];
      root.find((h: Any) => {
        const k = h.props?.children;
        for (const x of Array.isArray(k) ? k : [k]) if (typeof x === 'string') out.push(x);
        return false;
      });
      return out;
    },
    /** 이어서 재생 — 0.25초마다 알림. 끝(30초)까지 가면 끝 알림도 */
    async watch(to = 30) {
      emit('statusChange', { status: 'readyToPlay' });
      root.flush();
      if (!video.playing) video.play();
      while (video.currentTime < to - 1e-9) {
        video.currentTime = Math.min(to, video.currentTime + 0.25);
        clock += 250;
        emit('timeUpdate', { currentTime: video.currentTime });
      }
      if (to >= 30) {
        video.playing = false;
        emit('playingChange', { isPlaying: false });
        clock += 20;
        emit('playToEnd', {});
      }
      root.flush();
      await settle();
    },
    async press(id: string) {
      const h = has(id);
      assert.ok(h, `${id} 가 없다`);
      h.props.onPress();
      root.flush();
      await settle();
    },
    /** 굴리는 내용의 끝 여백 */
    scrollEnd: () => flat(has('lesson-player-scroll').props.contentContainerStyle).paddingBottom,
    video,
    /** 영상이 재생할 준비가 됐다 */
    ready() {
      emit('statusChange', { status: 'readyToPlay' });
      root.flush();
    },
    host: (n: string) => root.find((h: Any) => h.name.endsWith(n))?.node ?? null,
    flush: () => root.flush(),
    close: () => root.unmount(),
    done: () => store.courseStore.done(key),
  };
}
const diskOf = (...keys: string[]) => ({ [`${STORE_KEY}u`]: stored(...keys) });

await test('끝까지 보면 진도에 남고 — 돌아가기 · 열린 것 한 줄 · 화면 읽기 한 번. 굴리는 내용은 돌아가기 자리 위에서 끝난다', async () => {
  const a = player();
  await a.store.ensure();
  await a.open();
  assert.equal(a.has('lesson-player-return'), null);
  assert.equal(a.scrollEnd(), 85 + 24);
  await a.watch();
  assert.equal(a.done(), true);
  assert.ok(a.has('lesson-player-return'));
  assert.equal(a.scrollEnd(), 8 + 52 + 85 + 12 + 24, '재기 전에도 아는 높이로 — 한 장면 줄었다 늘지 않는다');
  assert.ok(a.texts().includes(OPENED), a.texts().join('|'));
  assert.deepEqual(a.spoken, [`${DONE} ${OPENED}`]);
  await a.settle();
  assert.deepEqual(a.spoken, [`${DONE} ${OPENED}`], '되풀이하지 않는다');
  a.has('lesson-player-foot').props.onLayout({ nativeEvent: { layout: { height: 190 } } });
  a.flush();
  assert.equal(a.scrollEnd(), 190 + 24, '잰 높이로');
  await a.press('lesson-player-return');
  assert.equal(a.log.returned, 1);
  a.close();
});
await test('이미 마친 강의를 다시 열면 — 새로 열린 것이 없으니 말하지도 보이지도 않는다. 돌아가기는 그대로 있다', async () => {
  const a = player({ disk: diskOf(SEP) });
  await a.store.ensure();
  await a.open();
  assert.ok(a.has('lesson-player-return'));
  assert.ok(!a.texts().some((t) => t.startsWith('이제 ')), a.texts().join('|'));
  await a.watch();
  assert.deepEqual(a.spoken, []);
  assert.ok(!a.texts().some((t) => t.startsWith('이제 ') || t.endsWith('열렸어요.')), a.texts().join('|'));
  a.close();
  /* 목록에서 다시 본 강의도 '열렸어요'를 되풀이하지 않는다 */
  const b = player({ disk: diskOf(SEP), back: false });
  await b.store.ensure();
  await b.open();
  assert.ok(!b.texts().some((t) => t.endsWith('열렸어요.')), b.texts().join('|'));
  b.close();
});
await test('진도를 늦게 읽어 마침으로 바뀐 것은 말하지 않는다', async () => {
  const me = held();
  const a = player({ disk: diskOf(SEP) });
  a.world.me = () => me.wait;
  void a.store.ensure();
  await a.open();
  me.ok('u');
  await a.settle();
  assert.equal(a.done(), true);
  assert.deepEqual(a.spoken, []);
  assert.ok(!a.texts().some((t) => t.startsWith('이제 ')));
  a.close();
});
await test('진도를 못 읽은 채 끝까지 봄 — 돌아가기를 권하지 않고, 까닭과 다시 불러오기를 보인다. 누르면 읽고 남긴다', async () => {
  const a = player();
  a.world.me = offline;
  await a.store.ensure();
  await a.open();
  await a.watch();
  assert.equal(a.has('lesson-player-return'), null, '남기 전에는 돌아가기를 권하지 않는다');
  assert.equal(count(a.texts(), LOST), 1, a.texts().join('|'));
  assert.ok(!a.texts().includes(OPENED));
  assert.ok(a.texts().includes('방금 본 기록이 남으면 이 강의의 드릴을 볼 수 있어요.'), a.texts().join('|'));
  assert.equal(count(a.texts(), '다시 불러오기'), 1, '다시 불러오기는 한 곳에만');
  assert.deepEqual(a.spoken, [`${DONE} ${LOST}`]);
  a.world.me = async () => ({ userId: 'u' });
  await a.press('lesson-progress-retry');
  assert.equal(a.done(), true, '다시 불러오기가 남긴다');
  assert.ok(a.has('lesson-player-return'));
  assert.ok(!a.texts().includes(LOST));
  assert.deepEqual(a.spoken, [`${DONE} ${LOST}`, OPENED]);
  a.close();
});
await test('다른 곳에서 진도를 다시 읽어도 남지 않은 시청이 저절로 남는다', async () => {
  const a = player();
  a.world.me = offline;
  await a.store.ensure();
  await a.open();
  await a.watch();
  a.world.me = async () => ({ userId: 'u' });
  await a.store.ensure();
  await a.settle();
  assert.equal(a.done(), true);
  a.close();
});
await test('진도를 읽는 중에 끝까지 봄 — 못 읽고 끝나면 그 까닭을 뒤늦게 한 번, 읽히면 남지 않았다는 말 없이 바로 남는다', async () => {
  const me = held();
  const a = player();
  a.world.me = () => me.wait;
  void a.store.ensure();
  await a.open();
  await a.watch();
  assert.deepEqual(a.spoken, [DONE]);
  assert.ok(a.texts().includes('방금 본 기록을 남기고 있어요.'), a.texts().join('|'));
  me.fail();
  await a.settle();
  assert.deepEqual(a.spoken, [DONE, LOST]);
  a.close();
  const ok = held();
  const b = player();
  b.world.me = () => ok.wait;
  void b.store.ensure();
  await b.open();
  await b.watch();
  ok.ok('u');
  await b.settle();
  assert.equal(b.done(), true);
  assert.deepEqual(b.spoken, [DONE, OPENED], '남는 순간에 남지 않았다고 말하지 않는다');
  assert.ok(!b.texts().some((t) => t.includes('남지 않았어요')));
  b.close();
});
await test('늦은 저장은 계정을 넘지 않는다 — 다시 불러오기를 누른 채 로그아웃하고 다른 계정이 들어와도 앞사람의 강의가 그 계정에 남지 않는다', async () => {
  const a = player();
  a.world.me = offline;
  await a.store.ensure();
  await a.open();
  await a.watch();
  /* 다시 불러오기 — 계정 확인이 걸려 있다 */
  const mine = held();
  a.world.me = () => mine.wait;
  a.has('lesson-progress-retry').props.onPress();
  a.close();
  a.reset();
  a.world.epoch = 2;
  a.world.me = async () => ({ userId: 'b' });
  await a.store.ensure();
  assert.equal(a.store.now().owner, 'b');
  mine.fail();
  await a.settle();
  await tick();
  assert.equal(a.done(), false, '다음 사람의 질문이 열리지 않는다');
  assert.equal(a.disk.has(`${STORE_KEY}b`), false, '다음 사람의 열쇠에 쓰지 않는다');
});
await test('폰에 쓰지 못했으면 화면을 떠날 때 다시 쓴다 — 이 세션에서는 마친 것으로 열려 있다', async () => {
  const a = player();
  await a.store.ensure();
  await a.open();
  a.world.saveFails = true;
  await a.watch();
  assert.equal(a.disk.has(`${STORE_KEY}u`), false, '폰에는 아직 없다');
  assert.equal(a.done(), true, '이 세션의 진도에는 있다');
  assert.ok(a.has('lesson-player-return'));
  a.world.saveFails = false;
  a.close();
  await tick();
  await tick();
  assert.equal(JSON.parse(a.disk.get(`${STORE_KEY}u`)!).items.demo[SEP].complete, true, '같은 값이어도 남지 않았으면 다시 쓴다');
});
await test('가려진 칸에서는 마쳐도 말하지 않는다', async () => {
  const a = player();
  await a.store.ensure();
  await a.open();
  await a.watch(29.75);
  a.world.active = false;
  await a.watch(30);
  assert.deepEqual(a.spoken, []);
  a.close();
});
await test('돌아갈 질문이 없으면 이 강의와 함께 해 볼 드릴 수를 말하고, 그 수만큼 줄이 선다', async () => {
  const a = player({ back: false });
  await a.store.ensure();
  await a.open();
  await a.watch();
  assert.equal(a.has('lesson-player-return'), null);
  assert.ok(a.texts().includes('함께 해 볼 드릴 3개가 열렸어요.'), a.texts().join('|'));
  a.close();
});
await test('강의의 드릴 칸 — 진도를 못 읽었으면 보기 전에도 다시 불러오기가 있고, 드릴 목록을 못 읽었으면 본 뒤에 그렇게 말한다', async () => {
  const a = player();
  a.world.me = offline;
  await a.store.ensure();
  await a.open();
  assert.equal(count(a.texts(), UNREAD), 1, a.texts().join('|'));
  a.world.me = async () => ({ userId: 'u' });
  await a.press('lesson-progress-retry');
  assert.equal(a.log.reloads, 1);
  assert.ok(a.texts().includes('끝까지 보면 이 강의의 드릴을 볼 수 있어요.'), a.texts().join('|'));
  assert.equal(a.has('lesson-progress-retry'), null);
  a.close();
  const b = player({ disk: diskOf(SEP), room: 'failed' });
  await b.store.ensure();
  await b.open();
  assert.equal(count(b.texts(), ROOM_UNREAD), 1, b.texts().join('|'));
  await b.press('lesson-progress-retry');
  assert.equal(b.log.reloads, 1);
  b.close();
  const c = player({ disk: diskOf(SEP), room: 'loading' });
  await c.store.ensure();
  await c.open();
  assert.ok(c.texts().includes('드릴 목록을 불러오는 중이에요.'));
  assert.equal(c.has('lesson-progress-retry'), null, '읽는 중에는 단추가 없다');
  c.close();
});
await test('드릴이 없는 강의 · 오늘은 맞는 드릴이 없는 강의 — 보기 전에도 끝까지 보면 드릴을 볼 수 있다고 하지 않는다', async () => {
  const a = player({ key: 'layback' });
  await a.store.ensure();
  await a.open();
  assert.ok(a.texts().includes('이 강의에 맞는 드릴은 아직 고르는 중이에요.'), a.texts().join('|'));
  assert.ok(!a.texts().some((t) => t.includes('끝까지 보면 이 강의의 드릴')));
  a.close();
  const b = player({ key: 'drop', hold: 'armSpent' });
  await b.store.ensure();
  await b.open();
  assert.ok(b.texts().includes('오늘 팔을 많이 써서 이 강의의 드릴은 쉬어요.'), b.texts().join('|'));
  assert.ok(!b.texts().some((t) => t.includes('끝까지 보면 이 강의의 드릴')));
  b.close();
});

/* ── 마지막 검토가 찾은 빈틈 — 진도를 읽기 전에 연 강의, 계정 세대, 기기에서 본 흐름 ── */

const partial = (key: string, from: number, to: number, ended: boolean) => ({
  [`${STORE_KEY}u`]: { v: 1, items: { demo: { [key]: { rev: 'demo-r1', spans: [[from, to]], ended, complete: false, position: to, duration: 30, updated: 1 } } } },
});
await test('진도를 읽기 전에 연, 이미 마친 강의 — 끝까지 다시 봐도 새로 마쳤다고도 열렸다고도 하지 않는다', async () => {
  const me = held();
  const a = player({ disk: diskOf(SEP) });
  a.world.me = () => me.wait;
  void a.store.ensure();
  await a.open();
  me.ok('u');
  await a.settle();
  assert.equal(a.done(), true);
  await a.watch();
  assert.deepEqual(a.spoken, []);
  assert.ok(!a.texts().some((t) => t.startsWith('이제 ') || t.endsWith('열렸어요.')), a.texts().join('|'));
  assert.ok(a.has('lesson-player-return'), '돌아가기는 그대로');
  a.close();
});
await test('진도를 읽기 전에 연 강의 — 앞서 본 몫과 합쳐 마치면 그 순간을 한 번 말하고 열린 것을 보인다', async () => {
  const me = held();
  const a = player({ disk: partial(SEP, 0, 16, false) });
  a.world.me = () => me.wait;
  void a.store.ensure();
  await a.open();
  /* 앞은 건너뛰고 15초부터 끝까지 — 이 재생만으로는 절반이다 */
  a.video.currentTime = 15;
  await a.watch();
  assert.deepEqual(a.spoken, [], '이 재생만으로는 마치지 않았다');
  me.ok('u');
  await a.settle();
  assert.equal(a.done(), true, '합치면 끝까지 본 셈');
  assert.ok(a.has('lesson-player-return'));
  assert.ok(a.texts().includes(OPENED), a.texts().join('|'));
  assert.deepEqual(a.spoken, [`${DONE} ${OPENED}`]);
  await a.settle();
  assert.deepEqual(a.spoken, [`${DONE} ${OPENED}`], '되풀이하지 않는다');
  a.close();
});
await test('진도를 못 읽은 채 본 강의 · 오늘은 팔을 쉬는 날 — 기록이 남으면 드릴을 볼 수 있다고 하지 않는다', async () => {
  const a = player({ key: 'drop', hold: 'armSpent' });
  a.world.me = offline;
  await a.store.ensure();
  await a.open();
  assert.equal(count(a.texts(), '오늘 팔을 많이 써서 이 강의의 드릴은 쉬어요.'), 1, a.texts().join('|'));
  await a.watch();
  assert.equal(count(a.texts(), '강의 진도를 불러오지 못했어요. 방금 본 기록은 아직 남지 않았어요.'), 1, a.texts().join('|'));
  assert.ok(!a.texts().some((t) => t.includes('드릴을 볼 수 있어요')), a.texts().join('|'));
  assert.equal(count(a.texts(), '오늘 팔을 많이 써서 이 강의의 드릴은 쉬어요.'), 1);
  assert.equal(count(a.texts(), '다시 불러오기'), 1);
  a.close();
});
await test('가려진 동안 늦게 남은 시청은 그때 말하지 않고, 돌아오면 열린 것을 한 번 말한다', async () => {
  const a = player();
  a.world.me = offline;
  await a.store.ensure();
  await a.open();
  await a.watch();
  a.world.active = false;
  a.flush();
  a.world.me = async () => ({ userId: 'u' });
  await a.store.ensure();
  await a.settle();
  assert.equal(a.done(), true);
  assert.deepEqual(a.spoken, [`${DONE} ${LOST}`], '가려진 동안에는 말하지 않는다');
  a.world.active = true;
  a.flush();
  await a.settle();
  assert.deepEqual(a.spoken, [`${DONE} ${LOST}`, OPENED]);
  a.close();
});
await test('세션 세대 · 로그아웃 세대 어느 하나만 바뀌어도 앞사람 진도로 열지 않는다', async () => {
  for (const which of ['epoch', 'cache'] as const) {
    const a = player({ disk: diskOf(SEP) });
    await a.store.ensure();
    assert.equal(a.done(), true);
    a.world[which] = 2;
    assert.equal(a.done(), false, which);
    assert.equal(a.store.snapshot().status, 'idle', which);
  }
});
await test('팔을 많이 쓴 날의 열린 드릴 밑에는 던지지 않는 드릴만 골랐다고 밝히고, 다음 추천 강의는 마친 뒤에만 보인다', async () => {
  const a = player({ disk: diskOf('drift'), key: 'drift', hold: 'armSpent' });
  await a.store.ensure();
  await a.open();
  assert.ok(a.texts().includes(LESSON_HOLD_TEXT.armSpent), a.texts().join('|'));
  a.close();
  const b = player({ next: 'block' });
  await b.store.ensure();
  await b.open();
  assert.equal(b.has('lesson-player-next'), null, '보기 전');
  await b.watch();
  await b.press('lesson-player-next');
  assert.deepEqual(b.log.next, ['block']);
  b.close();
});
await test('나눠 보기 — 닫을 때 남기고, 다시 열면 그 자리부터 이어 본다. 마침 칸의 묶은 글에 열린 것도 읽힌다', async () => {
  const a = player();
  await a.store.ensure();
  await a.open();
  await a.watch(16);
  assert.equal(a.done(), false);
  a.close();
  await tick();
  await tick();
  assert.ok(Math.abs(a.store.now().items[SEP].position - 16) < 0.01, String(a.store.now().items[SEP]?.position));
  const b = player({ disk: Object.fromEntries([...a.disk].map(([k, v]) => [k, JSON.parse(v)])) });
  await b.store.ensure();
  await b.open();
  b.ready();
  assert.ok(Math.abs(b.video.currentTime - 16) < 0.01, `이어 볼 자리 ${b.video.currentTime}`);
  await b.watch(30);
  assert.equal(b.done(), true);
  assert.equal(b.has('lesson-player-done').props.accessibilityLabel, `강의를 끝까지 봤어요. ${OPENED}`);
  b.close();
});
await test('투구의 다른 칸으로 가면 멈추고 남긴다. 동작 줄이기면 저절로 재생하지 않는다', async () => {
  const a = player();
  await a.store.ensure();
  await a.open();
  await a.watch(10);
  assert.equal(a.video.playing, true);
  a.world.active = false;
  a.flush();
  await a.settle();
  assert.equal(a.video.playing, false);
  assert.ok(Math.abs(a.store.now().items[SEP].position - 10) < 0.01);
  a.close();
  const b = player({ reduce: true });
  await b.store.ensure();
  await b.open();
  b.ready();
  assert.equal(b.video.playing, false);
  b.close();
});
await test('끝으로 끌어 넘겨도 마치지 않고, 놓친 곳부터 볼 수 있다', async () => {
  const a = player();
  await a.store.ensure();
  await a.open();
  await a.watch(5);
  const bar = a.host('.Scrubber');
  bar.props.onStart();
  bar.props.onSeek(28);
  a.flush();
  a.host('.Scrubber').props.onEnd();
  await a.watch(30);
  assert.equal(a.done(), false);
  assert.ok(a.has('lesson-player-gap'), a.texts().join('|'));
  a.close();
});

/* ── 마지막 수정분 점검이 찾은 빈틈 — 늦게 읽힌 진도, 남길 수 없는 재생 ── */

await test('진도를 읽는 중에 · 못 읽은 채 끝까지 본, 이미 마친 강의 — 뒤늦게 읽혀도 열렸다고 하지 않는다', async () => {
  for (const read of ['loading', 'failed'] as const) {
    const me = held();
    const a = player({ disk: diskOf(SEP) });
    a.world.me = read === 'loading' ? () => me.wait : offline;
    void a.store.ensure();
    await a.open();
    await a.watch();
    const said = read === 'loading' ? DONE : `${DONE} ${LOST}`;
    assert.deepEqual(a.spoken, [said], read);
    if (read === 'loading') me.ok('u');
    else {
      a.world.me = async () => ({ userId: 'u' });
      await a.press('lesson-progress-retry');
    }
    await a.settle();
    assert.equal(a.done(), true);
    assert.ok(a.has('lesson-player-return'));
    assert.deepEqual(a.spoken, [said], `${read} — 이미 마친 강의다`);
    assert.ok(!a.texts().some((t) => t.startsWith('이제 ') || t.endsWith('열렸어요.')), a.texts().join('|'));
    a.close();
  }
});
await test('늦게 읽혀 이미 마친 것으로 안 강의 — 다른 칸에 갔다 와도 마쳤다고 하지 않는다', async () => {
  const me = held();
  const a = player({ disk: diskOf(SEP) });
  a.world.me = () => me.wait;
  void a.store.ensure();
  await a.open();
  me.ok('u');
  await a.settle();
  for (const active of [false, true]) {
    a.world.active = active;
    a.flush();
    await a.settle();
  }
  assert.deepEqual(a.spoken, []);
  a.close();
});
await test('진도를 읽기 전에 연 재생 — 한 번 남긴 뒤에는 로그인 세대만 바뀌어도 같은 계정이면 이어 남긴다', async () => {
  const me = held();
  const a = player();
  a.world.me = () => me.wait;
  void a.store.ensure();
  await a.open();
  me.ok('u');
  await a.settle();
  await a.watch(10);
  a.video.pause();
  a.flush();
  await a.settle();
  assert.ok(Math.abs(a.store.now().items[SEP].position - 10) < 0.01);
  a.world.epoch = 2;
  a.world.me = async () => ({ userId: 'u' });
  await a.store.ensure();
  await a.settle();
  a.video.play();
  await a.watch(30);
  assert.equal(a.done(), true);
  assert.ok(!a.has('lesson-player-refused'));
  a.close();
});
await test('진도를 읽기 전에 본 재생 · 그새 로그인 세대가 바뀜 — 누구 것인지 몰라 남길 수 없으면 그렇게 말하고, 다시 열어 보면 남는다', async () => {
  for (const read of ['loading', 'failed'] as const) {
    const me = held();
    const a = player();
    a.world.me = read === 'loading' ? () => me.wait : offline;
    void a.store.ensure();
    await a.open();
    await a.watch();
    assert.equal(a.has('lesson-player-refused'), null, '아직 모른다');
    a.world.epoch = 2;
    a.world.cache = 2;
    a.world.me = async () => ({ userId: 'u' });
    if (read === 'loading') {
      /* 앞 세대의 계정 확인이 끝나면 버리고, 새 세대로 다시 읽는다 */
      me.ok('u');
      await a.settle();
      await a.store.ensure();
    }
    else await a.press('lesson-progress-retry');
    await a.settle();
    assert.equal(a.store.now().status, 'ready');
    assert.equal(a.done(), false);
    const refused = '이 재생은 기록에 남길 수 없어요. 강의를 닫고 다시 봐 주세요.';
    assert.equal(count(a.texts(), refused), 1, `${read} ${a.texts().join('|')}`);
    /* 다시 불러오기를 누른 사람도 그 결과를 듣는다 — 한 번만 */
    assert.deepEqual(a.spoken, [read === 'loading' ? DONE : `${DONE} ${LOST}`, refused], read);
    await a.settle();
    assert.equal(a.spoken.length, 2);
    assert.equal(a.has('lesson-player-return'), null);
    assert.equal(a.has('lesson-progress-face'), null, '기다리는 것도, 다시 해 볼 것도 아니다');
    assert.equal(a.host('.ActivityIndicator'), null, '돌개를 돌리지 않는다');
    a.close();
    /* 다시 열어 끝까지 본다 */
    a.video.currentTime = 0;
    await a.open();
    assert.equal(a.has('lesson-player-refused'), null);
    await a.watch();
    assert.equal(a.done(), true);
    assert.equal(a.has('lesson-player-refused'), null);
    assert.ok(a.has('lesson-player-return'));
    a.close();
  }
});
await test('진도를 못 읽었으면 드릴 칸의 까닭이 무엇이든 진도를 다시 읽을 수 있고, 다 보기 전의 몫도 남는다', async () => {
  const cases = {
    rest: { key: 'drop', hold: 'armSpent' },
    pain: { key: 'drop', hold: 'pain' },
    noDrill: { key: 'layback' },
    locked: { key: 'drop' },
  };
  for (const [name, o] of Object.entries(cases)) {
    const a = player(o);
    a.world.me = offline;
    await a.store.ensure();
    await a.open();
    await a.watch(16);
    assert.equal(count(a.texts(), UNREAD), 1, `${name} ${a.texts().join('|')}`);
    assert.equal(count(a.texts(), '다시 불러오기'), 1, name);
    a.world.me = async () => ({ userId: 'u' });
    await a.press('lesson-progress-retry');
    assert.equal(a.has('lesson-progress-face'), null, `${name} — 읽혔으면 걷는다`);
    a.close();
    await tick();
    await tick();
    assert.ok(Math.abs((a.store.now().items[o.key]?.position ?? 0) - 16) < 0.01, name);
  }
  /* 끝까지 본 뒤에는 못 남긴 까닭의 단추 하나뿐이다 */
  const b = player({ key: 'drop', hold: 'armSpent' });
  b.world.me = offline;
  await b.store.ensure();
  await b.open();
  await b.watch();
  assert.equal(count(b.texts(), '다시 불러오기'), 1, b.texts().join('|'));
  assert.equal(count(b.texts(), UNREAD), 0);
  b.close();
});

await test('마쳤는데 폰에 못 썼다 — 질문은 열리지만 기록이 사라질 수 있다고 한 번 말하고, 다시 저장하면 걷는다', async () => {
  const a = player();
  await a.store.ensure();
  await a.open();
  a.world.saveFails = true;
  await a.watch();
  await a.settle();
  assert.ok(a.has('lesson-player-return'), '이 세션에서는 열려 있다');
  assert.ok(a.texts().includes(OPENED));
  assert.equal(count(a.texts(), UNWRITTEN), 1, a.texts().join('|'));
  assert.equal(count(a.texts(), '다시 저장하기'), 1);
  assert.deepEqual(a.spoken, [`${DONE} ${OPENED}`, UNWRITTEN]);
  await a.press('lesson-progress-retry');
  assert.equal(count(a.texts(), UNWRITTEN), 1, '또 못 쓰면 그대로');
  assert.equal(a.disk.has(`${STORE_KEY}u`), false);
  a.world.saveFails = false;
  await a.press('lesson-progress-retry');
  assert.equal(count(a.texts(), UNWRITTEN), 0);
  assert.equal(a.has('lesson-progress-face'), null);
  assert.equal(JSON.parse(a.disk.get(`${STORE_KEY}u`)!).items.demo[SEP].complete, true);
  assert.equal(a.spoken.length, 2, '되풀이하지 않는다');
  a.close();
});
await test('보는 중에 한 번 못 쓴 것은 재생을 막지 않고, 다음 저장이 되면 아무 말도 남지 않는다', async () => {
  const a = player();
  await a.store.ensure();
  await a.open();
  a.world.saveFails = true;
  await a.watch(8);
  a.video.pause();
  await a.settle();
  assert.equal(a.store.now().unwritten, true);
  assert.equal(count(a.texts(), UNWRITTEN), 0, '다 보기 전에는 재생 화면에 끼어들지 않는다');
  a.world.saveFails = false;
  a.video.play();
  await a.watch();
  await a.settle();
  assert.equal(count(a.texts(), UNWRITTEN), 0);
  assert.deepEqual(a.spoken, [`${DONE} ${OPENED}`]);
  a.close();
});

Date.now = realNow;
console.log(`투구 레슨 화면 — ${passed}개 통과`);
/* 답을 기다리던 질문의 시간 제한(25초)이 남아 있어도 기다리지 않는다 */
process.exit(process.exitCode ?? 0);
