/** Native responder callbacks, with rendering/animation drivers replaced by deterministic doubles.
 * Run: node scripts/native-tab-bar-selftest.mjs
 * UIKit refraction and spring appearance still require an iPhone check.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(path.join(root, 'native/package.json'));
const ts = require('typescript');
let checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };

function harness({ count = 5, reduce = false, glass = true, width = 390, height = 0, deferSpring = false, transparency = false, theme = 'light' } = {}) {
  let cursor = 0, effects = [], tree, clock = 1000, nextTimer = 1, retaps = 0;
  const slots = [], timers = new Map(), calls = [], pulses = [];
  let tabs = Array.from({ length: count }, (_, i) => ({ href: `/tab-${i}`, label: `Tab ${i}`, icon: 'home' }));
  let props = { tabs, active: tabs[0]?.href ?? null, onPress: t => calls.push(t.href) };
  const ref = initial => slots[cursor++] ??= { current: initial };
  const React = {
    useRef: ref,
    useState: initial => { const s = ref(typeof initial === 'function' ? initial() : initial); return [s.current, value => { s.current = typeof value === 'function' ? value(s.current) : value; }]; },
    useEffect: (effect, deps) => {
      const s = ref({ deps: undefined, cleanup: undefined });
      if (!deps || !s.current.deps || deps.some((v, i) => !Object.is(v, s.current.deps[i]))) {
        effects.push(() => { s.current.cleanup?.(); s.current.cleanup = effect(); s.current.deps = deps; });
      }
    },
  };
  const shared = initial => {
    const s = ref(initial);
    return s.shared ??= { get: () => s.current, set: v => { if (!v?.deferredSpring) s.current = v; }, get value() { return s.current; }, set value(v) { s.current = v; } };
  };
  const interpolate = (v, input, output) => {
    for (let i = 1; i < input.length; i++) if (v <= input[i]) return output[i - 1] + Math.max(0, (v - input[i - 1]) / (input[i] - input[i - 1])) * (output[i] - output[i - 1]);
    return output.at(-1);
  };
  const Animated = { View: 'AnimatedView' };
  const listeners = new Map();
  let resolveMotion;
  const AccessibilityInfo = {
    isReduceTransparencyEnabled: () => ({ then: f => f(transparency) }),
    isReduceMotionEnabled: () => new Promise(resolve => { resolveMotion = resolve; }),
    addEventListener: (key, f) => {
      listeners.set(key, f);
      return { remove: () => listeners.delete(key) };
    },
  };
  const native = { Platform: { OS: 'ios', isPad: false }, AccessibilityInfo, Pressable: 'Pressable', Text: 'Text', View: 'View', useWindowDimensions: () => ({ width, height }), StyleSheet: { create: x => x, absoluteFill: {} } };
  const makeMutable = initial => {
    let current = initial;
    return { get: () => current, set: v => { if (!v?.deferredSpring) current = v; }, get value() { return current; }, set value(v) { current = v; } };
  };
  const mocks = {
    react: React,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' },
    'react-native': native,
    'react-native-reanimated': { __esModule: true, default: Animated, ReduceMotion: {Never:'never'}, Easing: { bezier: () => 0 }, Extrapolation: { CLAMP: 'clamp' }, interpolate, useAnimatedStyle: fn => ({ sample: fn }), useReducedMotion: () => reduce, useSharedValue: shared, makeMutable, withDelay: (_, animation) => animation, withSpring: (v, c, cb) => { cb?.(true); return deferSpring ? { deferredSpring: true, target: v } : v; }, withSequence: (...steps) => { if (steps[0] === 'never') steps.shift(); else if (reduce) return steps.at(-1); pulses.push(steps); return steps.at(-1); }, withTiming: (v, c, cb) => { cb?.(true); return v; }, runOnJS: fn => fn },
    'expo-haptics': { selectionAsync: () => {} },
    'expo-glass-effect': { GlassContainer: 'GlassContainer', GlassView: 'GlassView', isLiquidGlassAvailable: () => glass },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 34, left: 0, right: 0 }) },
    '~/lib/ui': { usePalette: () => ({ sky: '#0070c9', muted: '#666666', ink: '#111111' }), useTheme: () => theme, withAlpha: () => 'rgba(0,0,0,.1)' },
    '~/shell/icon': { Icon: 'Icon' },
    /* 잠긴 탭 그림(2026-10-30 베타) — 시험은 잠김 모양을 안 본다 */
    '~/shell/locked': { LOCK_DIM: 0.38, LockBadge: 'LockBadge' },
    'react-native-screens': { Tabs: { Host: 'Host', Screen: 'Screen' } },
    './tab-pager': { emitRetap: () => retaps++ },
  };
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const exports = {}; cache.set(file, exports);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
    const get = id => id.endsWith('.png') ? 1 : mocks[id] ?? load(id.startsWith('~/') ? path.join(root, 'native/src', id.slice(2) + '.ts') : path.resolve(path.dirname(file), id + (id === './system-tab-bar' ? '.tsx' : '.ts')));
    vm.runInNewContext('(function(require,exports){' + code + '\n})', { setTimeout: fn => { const id = nextTimer++; timers.set(id, fn); return id; }, clearTimeout: id => timers.delete(id), Date: { now: () => clock } })(get, exports);
    return exports;
  }
  const { TabBar } = load(path.join(root, 'native/src/shell/tab-bar.tsx'));
  const dockProgress = load(path.join(root, 'native/src/shell/tab-bar-compact.ts')).sinkerDockProgress;
  const compactValue = load(path.join(root, 'native/src/shell/tab-bar-compact.ts')).sinkerBarCompact;
  function render(next = {}) { props = { ...props, ...next }; cursor = 0; effects = []; tree = TabBar(props); for (const effect of effects) effect(); return tree; }
  const visit = (node, predicate) => {
    if (!node || typeof node !== 'object') return undefined;
    if (predicate(node)) return node;
    const children = [node.props?.children].flat(Infinity);
    for (const child of children) { const got = visit(child, predicate); if (got) return got; }
  };
  render();
  const preview = () => visit(tree, n => n.type?.name === 'TabFace')?.props.preview.get();
  const press = (i, advance = 500) => { clock += advance; visit(tree, n => n.type === 'Pressable' && n.props.accessibilityLabel === `Tab ${i}`).props.onPress(); };
  const surface = () => visit(tree, n => n.props?.onResponderGrant);
  const fire = (name, e = {}) => {
    const { x = 34.2, y = 26, fingers = name === 'onResponderRelease' ? 0 : 1, ...rest } = e;
    clock += 16;
    return surface().props[name]?.({ nativeEvent: {
      locationX: x, locationY: y, pageX: 100 + x, pageY: 700 + y,
      timestamp: clock, touches: Array.from({ length: fingers }, (_, identifier) => ({ identifier })), ...rest,
    } });
  };
  /* Sinker rail: sampled animated frames (useAnimatedStyle mock returns { sample }) */
  const flat = st => Object.assign({}, ...[st].flat(Infinity).filter(Boolean).map(x => (x.sample ? x.sample() : x)));
  const box = () => visit(tree, n => n.props?.onLayout && flat(n.props.style).height === 62);
  /* The painted rail, resting selection and held lens share one glass container (rendered as one glass system); open it */
  const boxKids = () => [box().props.children].flat(Infinity).filter(Boolean);
  /* r2: the rail drop shadow is its own layer behind the glass container (so it never draws over the held lens) */
  const isShadow = n => n.type !== 'GlassContainer' && !n.props.children && typeof flat(n.props.style).boxShadow === 'string';
  const shadowPiece = () => boxKids().find(isShadow);
  const pieces = () => boxKids().filter(n => !isShadow(n))
    .flatMap(n => (n.type === 'GlassContainer' ? [n.props.children].flat(Infinity).filter(Boolean) : [n]));
  const container = () => [box().props.children].flat(Infinity).find(n => n && n.type === 'GlassContainer');
  const call = node => node.type(node.props);
  return { listeners, dockProgress, initialMotion: v => resolveMotion(v), render, fire, press, calls, pulses, preview, timers, surface, flat, box, pieces, container, shadowPiece, call, visit: p => visit(tree, p), compactValue, get retaps() { return retaps; }, expire: () => { for (const fn of [...timers.values()]) fn(); timers.clear(); }, cloneTabs: () => tabs.map(t => ({ ...t })) };

}
function mountedIPhone() {
  const h = harness({count:4,width:393,height:852});
  const tabs = h.cloneTabs().map((tab, i) => ({...tab, icon:['home','baseball','dumbbell','records'][i]}));
  h.render({tabs, compact:false, trail:70});
  h.box().props.onLayout({nativeEvent:{layout:{width:283}}});
  h.render();
  const host = () => h.call(h.visit(n => n.type?.name === 'SystemTabBar')).props.children.props.children;
  return {h,tabs,host};
}
{
  const {h,tabs,host} = mountedIPhone();
  const send = (i, provenance, actionOrigin='user') => host().props.onTabSelected({nativeEvent:{
    selectedScreenKey:tabs[i].href, provenance, isRepeated:false, actionOrigin,
  }});
  send(1,1);
  h.render({active:tabs[2].href});
  send(2,2,'programmatic-js');
  send(1,3);
  check(h.calls, ['/tab-1','/tab-1'], 'honor a fresh selection after a programmatic redirect');
  h.listeners.get('reduceTransparencyChanged')(true);
  h.render();
  check(h.preview(), 2, 'changing renderer cancels pending native selection');
  check(h.timers.size, 0, 'no stale timeout on a new renderer');
  h.fire('onResponderGrant', {x:100});
  h.fire('onResponderRelease', {x:100});
  check(h.preview(), 1, 'preview reflects the new fallback choice');
  h.render({tabs: tabs.map((t, i) => i === 1 ? {...t, locked:true, lockReason:'beta'} : t)});
  check(h.preview(), 2, 'a newly locked tab loses pending selection');
  check(h.timers.size, 0, 'no timeout remains for a locked destination');
}
{
  const {h,tabs} = mountedIPhone();
  const locked = tabs.map((t,i) => i === 1 ? {...t,locked:true,lockReason:'beta'} : t);
  h.render({tabs:locked});
  h.fire('onResponderGrant',{x:235});
  const stale = h.surface().props.onResponderRelease;
  h.render({tabs});
  h.render({active:tabs[2].href});
  h.render({tabs:locked});
  check(h.preview(),2,'a replaced responder cannot leave the old preview lifted');
  stale({nativeEvent:{pageX:335,pageY:726}});
  check(h.calls,[],'late release after a renderer change cannot navigate');
}
{
  const h = harness({count:4});
  h.render({compact:false,trail:70});
  h.listeners.get('reduceMotionChanged')?.(true);
  h.initialMotion(false);
  await Promise.resolve();
  h.render();
  h.fire('onResponderGrant',{x:100});
  h.fire('onResponderRelease',{x:100});
  check(h.pulses.length,0,'live Reduce Motion wins over delayed launch preference');
  h.listeners.get('reduceMotionChanged')(false);
  h.render();
  h.fire('onResponderGrant',{x:235});
  h.fire('onResponderRelease',{x:235});
  check(h.pulses.length,1,'turning motion back on restores animation');
}
{
  const h = harness({ count: 4, reduce: true });
  h.render({ compact: false, trail: 70 });
  h.listeners.get('reduceMotionChanged')(false);
  h.render();
  h.fire('onResponderGrant', { x: 100 });
  h.fire('onResponderRelease', { x: 100 });
  check(h.pulses.length, 1, 'a reduced launch must not disable feedback after motion is enabled');
}
for (const compact of [false, true]) {
  const h = harness({count:4,width:393});
  h.render({compact, trail:70});
  h.box().props.onLayout({nativeEvent:{layout:{width:283}}});
  h.render();
  const mid = 283 * (compact ? .88 : 1) / 2;
  for (const direction of [1,-1]) {
    h.fire('onResponderGrant', {x:mid-direction});
    h.fire('onResponderMove', {x:mid+direction});
    h.fire('onResponderRelease', {x:mid+direction});
  }
  check(h.calls, ['/tab-1','/tab-2'], 'sub-threshold finger jitter stays on the previewed side');
}
// Deliver real UIKit component callbacks before the shell can render the first change.
for (const [events, expected, retaps] of [
  [[3, 0], [3, 0], 0], [[3, 1, 0], [3, 1, 0], 0], [[3, 3], [3], 0], [[0, 0], [], 2],
]) {
  const h = harness({count:4,width:393,height:852});
  const tabs = h.cloneTabs().map((tab, i) => ({...tab, icon:['home','baseball','dumbbell','records'][i]}));
  h.render({tabs, compact:false, trail:70});
  h.box().props.onLayout({nativeEvent:{layout:{width:283}}});
  h.render();
  const system = h.visit(n => n.type?.name === 'SystemTabBar');
  const frame = h.call(system);
  const host = frame.props.children.props.children;
  check(h.flat(frame.props.style).width, 283, '8pt at rest between UIKit and the fixed Coach disc');
  // A scale transform is centered by Reanimated. The unscaled host must stay put.
  for (const k of [0.25, 0.5, 0.75, 1]) {
    h.compactValue.set(k);
    const painted = h.flat(frame.props.style);
    check(Math.abs(painted.left) < 1e-9, true, 'UIKit rail compaction uses its own center');
    check(Math.abs(painted.transform[0].scale - (1 - 0.12 * k)) < 1e-9, true, 'UIKit keeps the original scaling ratio');
  }
  h.compactValue.set(0);
  check(host.type, 'Host', 'renders UIKit on eligible iPhones');
  for (const p of [0, 0.12, 0.5, 0.78, 0.96, 1, 0.85, 0.4, 0]) {
    h.dockProgress.set(p);
    const painted = h.flat(frame.props.style);
    const right = painted.left + painted.width * (1 + painted.transform[0].scale) / 2;
    check(right <= 283.001, true, 'folding rail never enters the Coach gap');
    check(painted.opacity, p === 1 ? 0 : 1, 'native rail keeps its material until folded');
    check(painted.transform[0].scale > 0 && painted.transform[0].scale <= 1, true, 'uniform folding scale');
    check(host.props.ios.tabBarTintColor, '#0070c9', 'same selected tint through return');
  }
  check(h.flat(frame.props.style).left, 0, 'native rail returns to its exact origin');
  frame.props.onTouchStart({nativeEvent:{pageX:256}});
  const checkRim = () => {
    const style = h.flat(frame.props.style);
    const halfTrim = style.width * (1 - style.transform[0].scale) / 2;
    check(style.left + halfTrim >= -4.001, true, 'keep the expanded left rim inside the viewport');
    check(Math.abs(style.left - halfTrim + 14) < 1e-6, true, 'keep full clearance for the right lens');
  };
  checkRim();
  frame.props.onTouchCancel();
  check(h.flat(frame.props.style).left, 0, 'cancel restores the resting gap');
  frame.props.onTouchMove({nativeEvent:{pageX:290}});
  checkRim();
  frame.props.onTouchEnd();
  check(h.flat(frame.props.style).left, 0, 'release restores the resting gap');
  check(host.props.children.map(t => t.props.tabBarItemAccessibilityLabel).join(','), tabs.map(t => t.label).join(','), 'all tabs have accessibility labels');
  let selected = 0;
  events.forEach((i, n) => {
    host.props.onTabSelected({nativeEvent:{selectedScreenKey:tabs[i].href, actionOrigin:'user', provenance:n+1, isRepeated:i === selected}});
    selected = i;
  });
  check(h.calls, expected.map(i => tabs[i].href), 'last rapid tap wins without duplicate dispatch');
  check(h.retaps, retaps, 'retap only a presented screen');
}


{
  const h = harness({ reduce: true });
  let expansions = 0;
  h.render({ compact: true, onExpand: () => { expansions++; } });
  h.press(0);
  check(expansions, 1, 'reselecting the active tab expands the compact bar');
  check(h.retaps, 1, 'restoring the bar preserves scroll-to-top');
}

for (const glass of [true, false]) for (const reduce of [true, false]) {
  const h = harness({ glass, reduce });
  check(h.surface().props.onStartShouldSetResponder(), true, 'input surface claims stationary touches');
  h.fire('onResponderGrant', { x: 171 });
  h.fire('onResponderRelease', { x: 171 });
  check(h.calls, ['/tab-2'], 'a stationary tap navigates without requiring a pan to activate');
  h.render({ active: '/tab-2' });
  h.fire('onResponderGrant', { x: 34.2 });
  h.fire('onResponderMove', { x: 307.8, locationX: 2 });
  check(h.calls.length, 1, 'scrubbing never navigates through intermediate tabs');
  check(h.preview(), 4, 'candidate uses page coordinates even when event target coordinates change');
  h.fire('onResponderRelease', { x: 307.8 });
  h.fire('onResponderRelease', { x: 307.8 });
  check(h.calls, ['/tab-2', '/tab-4'], 'release navigates exactly once');
  h.render({ tabs: h.cloneTabs() });
  check(h.preview(), 4, 'fresh arrays/old active route do not bounce selection back');
  h.render({ active: '/tab-4' });
  check(h.timers.size, 0, 'route acknowledgement clears rollback timer');
  h.fire('onResponderGrant', { x: 307.8 });
  h.fire('onResponderMove', { x: 100 });
  h.fire('onResponderTerminate');
  h.fire('onResponderRelease', { x: 100 });
  check(h.preview(), 4, 'cancel restores committed selection');
  check(h.calls.length, 2, 'system cancellation never navigates');
  h.fire('onResponderGrant', { x: 307.8 });
  h.fire('onResponderRelease', { x: 100, y: -100 });
  check(h.calls.length, 2, 'release far outside cancels');
  h.fire('onResponderGrant');
  h.fire('onResponderStart', { fingers: 2 });
  h.fire('onResponderRelease', { x: 100 });
  check(h.calls.length, 2, 'second finger cancels the entire contact');
}
{
  const h = harness({ deferSpring: true });
  for (const i of [3, 1, 4, 2, 0, 4]) {
    const x = (i + 0.5) * 68.4;
    h.fire('onResponderGrant', { x }); h.fire('onResponderRelease', { x });
    h.render({ active: `/tab-${i}` });
  }
  check(h.calls, ['/tab-3', '/tab-1', '/tab-4', '/tab-2', '/tab-0', '/tab-4'], 'rapid sequential taps are never blocked, even before springs finish');
  h.fire('onResponderGrant', { x: 307.8 }); h.render({ tabs: h.cloneTabs().slice(0, 3), active: '/tab-0' });
  h.fire('onResponderRelease', { x: 100 });
  check(h.calls.length, 6, 'menu changes invalidate the contact');
}
{
  const h = harness();
  h.fire('onResponderGrant', { x: 239.4 }); h.render();
  h.fire('onResponderRelease', { x: 239.4 });
  check(h.calls, ['/tab-3'], 'a render while pressed preserves contact ownership');
  h.expire(); check(h.preview(), 0, 'unacknowledged navigation rolls back');
  h.press(0, 0); check(h.retaps, 1, 'accessibility activation still emits retap');
  h.press(2, 0); check(h.calls.at(-1), '/tab-2', 'accessibility tab activation navigates directly');
}
// Full-width hit regions for sport/main bars and compact/large phones.
for (const count of [3, 5, 6]) for (const width of [320, 390, 480]) {
  const h = harness({ count, width });
  const cell = (Math.min(width - 40, 448) - 8) / count;
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) * cell;
    h.fire('onResponderGrant', { x }); h.fire('onResponderRelease', { x });
    if (i > 0) check(h.calls.at(-1), `/tab-${i}`, 'all tab centers remain tappable across phone/bar sizes');
    h.render({ active: `/tab-${i}` });
  }
}
// A fast tap must include a visible compression phase before the spring returns to rest.
for (const reduce of [false, true]) {
  const h = harness({ reduce });
  h.render({ compact: false });
  h.press(1);
  check(h.pulses.length, reduce ? 0 : 1, 'play one continuous tap pulse when motion is enabled');
  if (!reduce) {
    const [compression, rest] = h.pulses[0];
    check(compression > 0.9 && compression < 1 && rest === 1, true, 'soft compression and return');
  }
}
// SINKER-TAB-GLASS r1 — the rendered Sinker rail (icon-only, Coach beside it).
for (const reduce of [false, true]) {
  const h = harness({ count: 4, width: 393, reduce });
  const onPress = [];
  h.render({ compact: false, trail: 70, onPress: t => { h.calls.push(t.href); onPress.push(t.href); } });
  // The harness has no layout pass: report the measured box (line 353 - reserve 70) like onLayout does.
  h.box().props.onLayout({ nativeEvent: { layout: { width: 283 } } });
  h.render();
  const [rail, lens, glassLens, ...rest] = h.pieces();
  const surfaceNode = rest.at(-1);
  const cells = rest.slice(0, -1);
  check(cells.length, 4, 'one artwork cell per tab');
  const r = h.flat(rail.props.style);
  check([r.left, r.top, r.width, r.height], [0, 0, 283, 62], 'resting rail frame: 283 x 62, painted from the box bottom');
  const l = h.flat(lens.props.style);
  check([l.top, 62 - l.top - l.height, l.height, l.width], [4, 4, 54, (283 - 8) / 4], 'resting selection: equal 4 pt insets, cell width');
  const wrap = h.visit(n => n.props?.style?.[1]?.paddingBottom !== undefined && n.props.pointerEvents === 'box-none');
  check(wrap.props.style[1].paddingBottom, 21, 'painted lower edge follows the 63 px iPhone clearance');
  // r2 material (independent review against the App Store reference): one glass system, flat resting selection, no fixed rim.
  {
    const kids = [h.container().props.children].flat(Infinity).filter(Boolean);
    check(kids.length === 3 && kids[0] === rail && kids[1] === lens && kids[2] === glassLens, true, 'the glass container holds exactly the rail, resting selection and held lens');
    check(rest.every(n => !kids.includes(n)), true, 'artwork cells and the touch surface stay outside the glass container');
    const sh = h.shadowPiece();
    check(!!sh && /^0 1px 2px /.test(h.flat(sh.props.style).boxShadow) && h.flat(rail.props.style).boxShadow === undefined, true, 'rail drop shadow is a separate layer behind the glass, not on the rail inside it');
  }
  // VoiceOver semantics (VoiceOver itself cannot run in the Simulator): one tab per destination, selected state, labels,
  // and the decorative lens / raw touch surface stay out of the accessibility tree.
  {
    const tabsA = [];
    h.visit(n => { if (n.type === 'Pressable' && n.props.accessibilityRole === 'tab') tabsA.push(n); return false; });
    check(tabsA.length, 4, 'VoiceOver: four tab buttons');
    check(tabsA.filter(n => n.props.accessibilityState?.selected).length, 1, 'VoiceOver: exactly one tab is selected');
    check(tabsA.every(n => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.length > 0), true, 'VoiceOver: every tab has a label');
    check(glassLens.props.accessibilityElementsHidden === true && glassLens.props.importantForAccessibility === 'no-hide-descendants', true, 'VoiceOver: the held lens is hidden');
    check(surfaceNode.props.accessible, false, 'VoiceOver: the raw touch surface is not an element');
    const before = h.calls.length;
    tabsA.find(n => !n.props.accessibilityState?.selected).props.onPress();
    check(h.calls.length, before + 1, 'VoiceOver: activating a tab navigates');
    h.render();
  }
  check(h.flat(lens.props.style).boxShadow, undefined, 'resting selection is flat: no bevel highlight, no drop shadow');
  check(h.flat(glassLens.props.style).boxShadow, undefined, 'idle lens draws no rim');
  const railKids = () => [h.pieces()[0].props.children].flat(Infinity).filter(Boolean);
  const veilOf = () => railKids().at(-1);
  const rimOf = () => railKids().find(n => typeof h.flat(n.props.style).boxShadow === 'string' && h.flat(n.props.style).boxShadow.startsWith('inset'));
  const lensGV = () => [h.pieces()[2].props.children].flat(Infinity).find(n => n && n.type === 'GlassView');
  check(h.flat(veilOf().props.style).opacity, 0, 'rail touch veil is off at rest');
  check(h.flat(veilOf().props.style).backgroundColor === 'rgba(255,255,255,0.12)' && h.flat(veilOf().props.style).borderRadius === 999, true, 'touch veil paints the light-theme glow over the whole pill');
  check(h.flat(rimOf().props.style).opacity, 1, 'rim light shows at rest');
  check(lensGV().props.glassEffectStyle.style, 'none', 'idle lens glass is off');
  {
    h.fire('onResponderGrant', { x: 4 + 0.5 * ((283 - 8) / 4) });
    h.render();
    const held = h.flat(h.pieces()[2].props.style);
    // Harness theme is light: the native clear lens edge is enough there (no added shadow at all); a faint tint keeps it clear.
    check(held.boxShadow, undefined, 'held lens (light): no ring stack, no drop shadow');
    const lensGlassView = [h.pieces()[2].props.children].flat(Infinity).find(n => n && n.type === 'GlassView');
    check(lensGlassView.props.tintColor, 'rgba(20,30,50,0.26)', 'held lens (light): faint dark tint so clear glass stays transparent on a light rail');
    check(held.backgroundColor, undefined, 'held glass lens adds no fill of its own');
    check(h.flat(veilOf().props.style).opacity, 1, 'rail lights up while a tab is held');
    check(h.flat(rimOf().props.style).opacity, 0, 'rim light is hidden while held, so it never runs across the lens');
    check(lensGV().props.glassEffectStyle.style, 'clear', 'held lens is clear glass');
    h.fire('onResponderTerminate', {});
    h.render();
    check(lensGV().props.glassEffectStyle.style, 'none', 'after cancel the lens glass is off');
    check(h.flat(h.pieces()[2].props.style).boxShadow, undefined, 'after cancel the lens has no edge');
    check(h.flat(veilOf().props.style).opacity, 0, 'after cancel the touch veil is off');
    check(h.flat(rimOf().props.style).opacity, 1, 'after cancel the rim light is back');
    const x0 = 4 + 0.5 * ((283 - 8) / 4);
    h.fire('onResponderGrant', { x: x0 }); h.fire('onResponderRelease', { x: x0 }); h.render();
    check(lensGV().props.glassEffectStyle.style === 'none' && h.flat(veilOf().props.style).opacity === 0, true, 'after a normal release the lens and veil are off');
  }
  // Component-level clamp: a held lens pushed past the last tab keeps 4 pt clear of Coach (expanded and compact).
  for (const k of [0, 1]) {
    h.compactValue.set(k);
    const g = iconBarLayoutOf(353, 4, true, k);
    const xl = g.pad + 3.5 * g.cell;
    h.fire('onResponderGrant', { x: xl });
    for (const dx of [10, 20, 30, 40]) h.fire('onResponderMove', { x: xl + dx });
    h.render();
    const st = h.flat(h.pieces()[2].props.style);
    check(st.left + st.width <= g.discLeft - 4 + 1e-6, true, `rendered held lens stays 4 pt clear of Coach (k=${k})`);
    h.fire('onResponderTerminate', {}); h.render();
  }
  h.compactValue.set(0);
  // Artwork: each cell's frame and a uniform art scale only, in rest and compact.
  for (const k of [0, 1]) {
    h.compactValue.set(k);
    for (const node of cells) {
      const out = h.call(node);
      const art = h.flat(out.props.children.props.style);
      check(art.transform.length === 1 && Object.keys(art.transform[0]).join() === 'scale', true, 'artwork scales isotropically');
    }
    const face = h.call(h.visit(n => n.type?.name === 'TabFace'));
    const zoom = h.flat(face.props.style);
    check(zoom.transform.every(t => Object.keys(t).join() === 'scale'), true, 'held artwork zoom is isotropic');
  }
  h.compactValue.set(0);
  // Taps at every cell center, expanded.
  const cell = (283 - 8) / 4;
  for (let i = 1; i < 4; i++) {
    const x = 4 + (i + 0.5) * cell;
    h.fire('onResponderGrant', { x }); h.fire('onResponderRelease', { x });
    check(h.calls.at(-1), `/tab-${i}`, 'expanded rail: each tab center navigates');
    h.render({ active: `/tab-${i}` });
  }
  // The release cancel band is measured from the real 62 pt rail, not the 52 pt labeled bar (review fix).
  {
    const x = 4 + 2.5 * cell;
    h.fire('onResponderGrant', { x, y: 31 }); h.fire('onResponderRelease', { x, y: 91 });
    check(h.calls.at(-1), '/tab-2', 'release 29 pt below the 62 pt rail still commits (cancel band = rail + 32)');
    h.render({ active: '/tab-2' });
    const n = h.calls.length;
    h.fire('onResponderGrant', { x: 4 + 0.5 * cell, y: 31 }); h.fire('onResponderRelease', { x: 4 + 0.5 * cell, y: 31 + 70 });
    check(h.calls.length, n, 'release beyond rail + 32 pt cancels');
  }
  // The full-width box lets touches through outside the painted rail (compact leaves empty strips).
  check(h.box().props.pointerEvents, 'box-none', 'rail box passes touches outside the rail to the content');
  // Compact: smaller rail, mapped through the visible cells; the surface follows the visible rail.
  h.render({ compact: true, active: '/tab-0' });
  const c = h.flat(rail.props.style);
  check(Math.abs(c.width / 283 - 0.88) < 1e-9 && Math.abs(c.height / 62 - 0.88) < 1e-9, true, 'compact rail is 88% wide and tall');
  check(Math.abs(c.top + c.height / 2 - 31) < 1e-9, true, 'compact rail keeps the centerline');
  const sf = h.flat(surfaceNode.props.style);
  check(Math.abs(sf.left - c.left) < 1e-9 && Math.abs(sf.height - c.height) < 1e-9, true, 'touch surface matches the visible compact rail');
  const cc = (c.width - 2 * 4 * 0.88) / 4;
  for (const i of [0, 2, 3]) {
    const x = 4 * 0.88 + (i + 0.5) * cc;
    h.fire('onResponderGrant', { x }); h.fire('onResponderRelease', { x });
    if (i > 0) check(h.calls.at(-1), `/tab-${i}`, 'compact rail: first/middle/last tab centers navigate');
    h.render({ active: `/tab-${i}` });
  }
  // A scrub that starts compact keeps its frozen mapping even if the rail expands mid-gesture.
  h.render({ compact: true, active: '/tab-0' });
  const before = h.calls.length;
  const x0 = 4 * 0.88 + 0.5 * cc;
  h.fire('onResponderGrant', { x: x0 });
  h.render({ compact: false });
  h.fire('onResponderMove', { x: x0 + 2 * cc });
  h.fire('onResponderRelease', { x: x0 + 2 * cc });
  check(h.calls.length === before + 1 && h.calls.at(-1) === '/tab-2', true, 'mid-gesture expansion keeps compact hit testing');
  // Held lens: about 1.23 x 1.30 of the resting selection, centered on the midline, rail grows quietly.
  h.render({ compact: false, active: '/tab-1' });
  const beforeHold = h.calls.length;
  h.fire('onResponderGrant', { x: 4 + 1.5 * cell });
  const g = h.flat(glassLens.props.style);
  check(Math.abs(g.width / cell - 1.23) < 1e-9 && Math.abs(g.height / 54 - 1.3) < 1e-9, true, 'held lens is 1.23 x 1.30 of the selection');
  check(Math.abs(g.top + g.height / 2 - 31) < 1e-9 && g.top < 0 && g.top + g.height > 62, true, 'held lens is centered and rises past both rims');
  const grown = h.flat(rail.props.style);
  check(grown.width > 283 && grown.width < 283 * 1.05 && grown.left + grown.width - 283 <= 2 + 1e-9, true, 'held rail grows slightly, at most 2 pt toward Coach');
  h.fire('onResponderRelease', { x: 4 + 1.5 * cell });
  check(h.calls.length, beforeHold, 'stationary release on the active tab does not navigate again');
}
// Reduce Transparency: solid accessible face, no glass view in the rail.
{
  const h = harness({ count: 4, width: 393, transparency: true });
  h.render({ compact: false, trail: 70 });
  h.box().props.onLayout({ nativeEvent: { layout: { width: 283 } } });
  h.render();
  const [rail] = h.pieces();
  const face = [rail.props.children].flat(Infinity)[0];
  check(face.type === 'View' && face.props.style.flat().some(x => x && x.borderWidth === 1), true, 'Reduce Transparency uses the solid rail');
}

// Dark and navy held lens: stronger light at the upper edge, no fill or surrounding glow.
for (const theme of ['dark', 'navy']) {
  const h = harness({ count: 4, width: 393, theme });
  h.render({ compact: false, trail: 70 });
  h.box().props.onLayout({ nativeEvent: { layout: { width: 283 } } });
  h.render();
  check(h.flat(h.pieces()[1].props.style).boxShadow, undefined, `${theme}: resting selection is flat`);
  h.fire('onResponderGrant', { x: 4 + 0.5 * ((283 - 8) / 4) });
  h.render();
  const held = h.flat(h.pieces()[2].props.style);
  const edge = (held.boxShadow ?? '').match(/^inset 0 1px 1px rgba\(\d+,\d+,\d+,([\d.]+)\), inset 0 -1px 1px rgba\(\d+,\d+,\d+,([\d.]+)\)$/);
  check(!!edge && Number(edge[1]) > Number(edge[2]) && Number(edge[2]) > 0, true, `${theme}: held lens has a stronger upper highlight and no surrounding glow`);
  check(held.backgroundColor, undefined, `${theme}: held lens adds no fill`);
  const gv = [h.pieces()[2].props.children].flat(Infinity).find(n => n && n.type === 'GlassView');
  check(gv.props.tintColor, undefined, `${theme}: held lens glass is untinted`);
}

const geometryExports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'native/src/shell/tab-bar-motion.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: geometryExports });
const lessonExports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'native/src/coach/dock-lesson.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: lessonExports });
const dock = {};
vm.runInNewContext('(function(require,exports){' + ts.transpileModule(fs.readFileSync(path.join(root, 'native/src/coach/dock-model.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText + '\n})', {})((id) => { if (id === '~/shell/tab-bar-motion') return geometryExports; if (id === '~/coach/dock-lesson') return lessonExports; throw new Error(id); }, dock);
for (const [dx, dy] of [[0, 0], [22, 0], [-13, 18], [70, -60], [-300, -400]]) {
  const { x, y } = dock.dockFingerPull(dx, dy);
  check(Math.hypot(x, y) <= 5 && x * dx >= 0 && y * dy >= 0, true, 'pull stays bounded in every quadrant');
  check(Math.abs(x * dy - y * dx) < 0.001, true, 'diagonal pull preserves direction');
  check(dx || dy ? Math.hypot(x, y) > 0 : x === 0 && y === 0, true, 'center press is still');
}
const disc = { left: 80, bottom: 16, size: 52 };
const painted = dock.dockPaintedDisc(disc);
check(painted.size, 56, 'Coach has the larger 56pt painted face');
check(painted.left + painted.size / 2, disc.left + disc.size / 2, 'fixed horizontal touch center');
check(painted.bottom + painted.size / 2, disc.bottom + disc.size / 2, 'fixed vertical touch center');
// Geometry invariants cover narrow/sport bars as well as five tabs.
const { tabIndexAt, tabDragPosition, tabReleaseIndex, contentBarIntent, TAB_MOTION, ICON_BAR, ICON_BAR_RESERVE, iconBarLayout, iconBarPaintedBottom, iconBarOcclusion, iconBarHoldGrowth, iconBarLensCenter } = geometryExports;
check(contentBarIntent(2, -26, false), true, 'reading down compacts the bar');
check(contentBarIntent(1, 24, false), false, 'return scroll expands the bar');
check(contentBarIntent(50, -25, false), null, 'horizontal navigation leaves the bar alone');
check(contentBarIntent(2, 1, true), true, 'a content tap compacts the bar');
check(contentBarIntent(7, -9, true), null, 'a small drag is not a tap');
// SINKER-TAB-GLASS r1 — rail and Coach geometry (393 pt reference phone, 34 pt home indicator, four tabs beside Coach).
{
  const line = 393 - 40;
  const rest = iconBarLayout(line, 4, true, 0);
  const compact = iconBarLayout(line, 4, true, 1);
  check(rest.railHeight, 62, 'painted rail is 62 pt');
  check(rest.discSize, 62, 'Coach disc matches the rail height');
  check(rest.selection, 54, 'resting selection is 54 pt');
  check(rest.selection / rest.railHeight > 0.85 && rest.selection / rest.railHeight < 0.9, true, 'selection fills about 87% of the rail (was 75%)');
  check((rest.railHeight - rest.selection) / 2, 4, 'equal 4 pt insets above and below the selection');
  check(rest.railWidth, 283, 'expanded rail width beside Coach');
  check(rest.discLeft - (rest.railLeft + rest.railWidth), ICON_BAR.coachGap, '8 pt visible gap');
  const envelope = rest.discLeft + rest.discSize - rest.railLeft;
  check(envelope / 393 > 0.88 && envelope / 393 < 0.91, true, 'both controls occupy about 89% of the width');
  check(Math.abs(compact.railWidth / rest.railWidth - 0.88) < 1e-9 && Math.abs(compact.railHeight / rest.railHeight - 0.88) < 1e-9, true, 'visible compaction is 88% in both directions (was 96% width only)');
  check(compact.discSize, 62, 'Coach never shrinks while scrolling');
  check(Math.abs((compact.discLeft + compact.discSize / 2) - (rest.discLeft + rest.discSize / 2)) < 1e-9, true, 'Coach keeps its center');
  for (const k of [0.25, 0.5, 0.75, 1]) {
    const frame = iconBarLayout(line, 4, true, k);
    check(Math.abs(frame.railLeft + frame.railWidth / 2 - rest.railWidth / 2) < 1e-9, true, 'fallback rail compacts around its own center beside Coach');
  }
  check(compact.cell >= 44 && compact.railHeight >= 44, true, 'compact tabs stay at least 44 pt');
  check(Math.abs((compact.railHeight - compact.selection) / 2 - compact.pad) < 1e-9, true, 'compact selection insets stay equal');
  check(compact.glyph > 0.9 && compact.glyph < 0.93 && rest.glyph === 1, true, 'artwork scales uniformly 26 -> 24 pt');
  // Narrow rows clamp horizontal compaction first; height still compacts visibly.
  const narrow = iconBarLayout(300, 5, true, 1);
  check(narrow.cell >= 44 - 1e-9 && narrow.scaleX > narrow.scaleY && Math.abs(narrow.scaleY - 0.88) < 1e-9, true, 'tight rows protect 44 pt cells');
  check(iconBarLayout(280, 4, true, 1).cell >= 44, true, '320 pt phone keeps 44 pt compact cells');
  // Without Coach in the row the rail compacts around its own center.
  const alone0 = iconBarLayout(353, 4, false, 0);
  const alone1 = iconBarLayout(353, 4, false, 1);
  check(Math.abs(alone0.railLeft + alone0.railWidth / 2 - (alone1.railLeft + alone1.railWidth / 2)) < 1e-9 && alone0.discSize === 0, true, 'stacked or Coach-less rail compacts centered');
  // The reference has 63 px below the bar on a 3x screen.
  check(iconBarPaintedBottom(34), 21, 'reference bottom clearance on a home-indicator phone');
  check(iconBarPaintedBottom(0), 12, 'home-button phones retain a safe minimum gap');
  check(iconBarOcclusion(34), 21 + 62 + 2, 'content padding ends above the painted rail');
  check(ICON_BAR_RESERVE, 70, 'rail reserves the painted disc and the gap');
  const hold = iconBarHoldGrowth(1);
  check(hold.trail < ICON_BAR.coachGap && hold.lead > hold.trail, true, 'held rail grows mostly away from Coach and keeps a gap');
}
// Labeled bars keep the previous 60 pt row and 56 pt glass beside a 56 pt Coach face.
check(TAB_MOTION.height + 2 * TAB_MOTION.pillPadding - 2 * TAB_MOTION.iconBarGlassInsetY, painted.size, 'labeled bar geometry is unchanged');
for (const count of [1, 3, 5, 6]) for (const cell of [36, 52, 70, 90]) {
  for (let i = 0; i < count; i++) for (const grab of [-cell * 0.4, 0, cell * 0.4]) {
    const x = (i + 0.5) * cell + grab;
    check(tabIndexAt(x, cell, count), i, 'hit regions cover the full tab');
    assert.ok(Math.abs(tabDragPosition(x, grab, cell, count) - i) < 1e-10); checks++;
    check(tabReleaseIndex(x, 26, i, cell, count), i, 'release preserves a grabbed tab center');
  }
  for (const x of [-10000, -10, 0, cell * count, 10000]) {
    const position = tabDragPosition(x, 0, cell, count);
    assert.ok(Number.isFinite(position) && position > -0.2 && position < count - 1 + 0.2); checks++;
  }
}
check(tabIndexAt(NaN, 70, 5), -1, 'invalid coordinates never select a tab');
check(tabIndexAt(10, 0, 5), -1, 'unmeasured bars do not select');
check(tabReleaseIndex(10, 10, NaN, 70, 5), -1, 'invalid releases cancel');
check(tabReleaseIndex(10, 90, 0, 70, 4), -1, 'labeled bar: release 38 pt below a 52 pt bar cancels');
check(tabReleaseIndex(10, 90, 0, 70, 4, 62), 0, 'icon rail: the same release below a 62 pt rail still commits');
// r2: the held lens keeps >= 4 pt from the Coach disc at the last tab, even when the finger pushes past it.
for (const width of [320, 375, 393, 430]) {
  for (const k of [0, 1]) {
    const g = iconBarLayout(width - 40, 4, true, k);
    for (const extra of [0, 0.3, 0.6, 1.2]) {
      const w = g.cell * 1.29;
      const right = iconBarLensCenter(g, 3 + extra, w, true) + w / 2;
      check(right <= g.discLeft - 4 + 1e-9, true, `lens stays 4 pt clear of Coach (${width} pt, k=${k}, overscroll ${extra})`);
    }
    const free = iconBarLensCenter(g, 0, g.cell * 1.23, true);
    check(Math.abs(free - (g.railLeft + g.pad + 0.5 * g.cell)) < 1e-9, true, 'first tab lens is not moved by the Coach clamp');
  }
}
check(iconBarLensCenter(iconBarLayout(353, 4, false, 0), 9, 100, false) > 300, true, 'without Coach the lens is not clamped');
console.log(`Tab bar responder scenarios passed: ${checks}`);

/** Geometry for rendered-rail checks above (hoisted; loads tab-bar-motion.ts on first use). */
function iconBarLayoutOf(line, count, beside, k) {
  if (!iconBarLayoutOf.m) {
    iconBarLayoutOf.m = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'native/src/shell/tab-bar-motion.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: iconBarLayoutOf.m });
  }
  return iconBarLayoutOf.m.iconBarLayout(line, count, beside, k);
}
