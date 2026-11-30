import assert from 'node:assert/strict';
import { scrubFraction, scrubReadout } from '../native/src/compare/ui/photo-scrub.ts';

// Expanding the rail under a stationary finger must not move the chosen scene.
// Either bezel remains reachable after starting near the other end of the rail.
for (const width of [120, 282, 640]) {
  for (const left of [0, 40]) {
    for (const right of [0, 40]) {
      for (const start of [1, width / 3, width - 1]) {
        assert.equal(scrubFraction(start, start, width, left, right), start / width);
        assert.equal(scrubFraction(-left - 20, start, width, left, right), 0);
        assert.equal(scrubFraction(width + right + 20, start, width, left, right), 1);
        let previous = 0;
        for (let x = -left; x <= width + right; x++) {
          const value = scrubFraction(x, start, width, left, right);
          assert.ok(value >= previous && value <= 1);
          previous = value;
        }
      }
    }
  }
}
assert.deepEqual(scrubReadout(-2.04, -6, 4), { elapsed: '00:03.96', remaining: '00:07' });
assert.deepEqual(scrubReadout(59.999, 0, 60), { elapsed: '01:00.00', remaining: '00:01' });
assert.deepEqual(scrubReadout(12, 1, 11), { elapsed: '00:10.00', remaining: '00:00' });
assert.deepEqual(scrubReadout(-7, -6, 4), { elapsed: '00:00.00', remaining: '00:10' });
console.log('Passed Photos scrub continuity, clamping, and readouts');

import { base, compile, findAll, hookRuntime } from './native-compare-regress-ui.mts';
import { PALETTES } from '../native/src/lib/design-tokens.ts';
import * as layout from '../native/src/compare/workspace-layout.ts';
import * as photoScrub from '../native/src/compare/ui/photo-scrub.ts';

const file = name => 'native/src/compare/ui/' + name + '.tsx';
function builder() {
  const props = {};
  const chain = new Proxy(props, {
    get(target, name) {
      if (name in target) return target[name];
      return value => { target[name] = value; return chain; };
    },
  });
  return chain;
}
function gestureMocks() {
  return { GestureDetector: 'GestureDetector', Gesture: { Pan: builder, LongPress: builder, Race: (...choices) => choices } };
}
function animationMocks(h) {
  return {
    default: { View: 'Animated.View' },
    useAnimatedStyle: fn => fn(),
    useSharedValue: value => h.api.useState(() => ({ value, set(to) { this.value = to; } }))[0],
    useReducedMotion: () => true, withTiming: value => value,
    Easing: { linear: x => x, out: x => x, cubic: x => x },
  };
}
const one = (tree, type) => findAll(tree, n => n.type === type)[0]?.props;
const action = actionName => ({ nativeEvent: { actionName } });

{
  const h = hookRuntime();
  const events = [];
  const props = { value: 5, min: 0, max: 10, step: 0.1, valueText: '5', markers: [], loop: null,
    leading: 'play', trailing: 'mute', onStart: () => events.push('start'), onSeek: t => events.push(t),
    onEnd: () => events.push('end'), onJump: m => events.push(m.key), onCluster: () => events.push('cluster'),
    onHandleSelect: edge => events.push(edge), onHandle: (edge, time) => events.push({ edge, time }) };
  const { Timeline } = compile(file('timeline'), { ...base(h.api), 'react-native-gesture-handler': gestureMocks(),
    'react-native-reanimated': animationMocks(h), '~/lib/design-tokens': { PALETTES },
    '~/compare/workspace-layout': layout, '~/compare/ui/photo-scrub': photoScrub });
  const render = () => h.render(() => Timeline(props));
  const slider = tree => findAll(tree, n => n.props.accessibilityRole === 'adjustable')[0].props;
  let tree = render();
  slider(tree).onLayout({ nativeEvent: { layout: { width: 200 } } });
  tree = render();
  const pan = () => one(render(), 'GestureDetector').gesture;
  let g = pan();
  assert.equal(g.maxPointers, 1);
  g.onBegin({ x: 100 });
  assert.deepEqual(events, ['start', 5]);
  tree = render();
  assert.equal(tree.props.style.height, 64);
  g = pan();
  g.onUpdate({ x: 400 });
  g.onFinalize({ x: 400 }, true);
  assert.equal(events.at(-2), 10);
  assert.equal(events.at(-1), 'end');
  assert.equal(render().props.style.height, 44);
  events.length = 0;
  g = pan();
  g.onBegin({ x: 100 });
  g.onFinalize({ x: 200 }, false);
  assert.deepEqual(events, ['start', 5]);
  props.markers = [{ key: 'A', t: 3, kind: 'event' }];
  g = pan();
  g.onBegin({ x: 63 });
  g.onFinalize({ x: 63 }, true);
  assert.equal(events.at(-1), 'A');
  props.loop = { min: 2, max: 5 };
  props.loopEdit = true;
  g = pan();
  g.onBegin({ x: 46 });
  g.onUpdate({ x: 55 });
  g.onFinalize({ x: 56 }, true);
  assert.equal(events.at(-1).edge, 'start');
  assert.ok(events.at(-1).time > 2 && events.at(-1).time < 2.5, 'Loop handle drag starts at the edge time, including the larger hit area');
  slider(render()).onAccessibilityAction(action('increment'));
  assert.deepEqual(events.slice(-3), ['start', 5.1, 'end']);
  props.disabled = true;
  events.length = 0;
  slider(render()).onAccessibilityAction(action('decrement'));
  assert.deepEqual(events, []);
  h.unmount();
}

{
  const h = hookRuntime();
  const gesture = gestureMocks();
  let status;
  let pauses = 0;
  let haptics = 0;
  const scenes = { ScenePreview: 'ScenePreview', SystemScenePreview: 'SystemScenePreview', hasSystemScenePreview: false };
  const player = { currentTime: 7.25, videoTrack: { size: { width: 1080, height: 1920 } }, duration: 24 };
  const { Pane } = compile(file('pane'), { ...base(h.api),
    '~/compare/playback-source': { compareLocalUri: uri => uri },
    expo: { useEventListener: (_p, _e, fn) => { status = fn; } },
    'expo-haptics': { ImpactFeedbackStyle: { Light: 'Light' }, impactAsync: async () => { haptics++; } },
    'expo-image': { Image: 'Image' }, 'expo-video': { useVideoPlayer: () => player, VideoView: 'VideoView' },
    'react-native-gesture-handler': gesture, '~/compare/ui/annotation-layer': { AnnotationLayer: 'AnnotationLayer' },
    '~/compare/ui/scene-preview': scenes,
    '~/pitch/store': { usePathThumbs: () => ({ original: 'library-poster' }), thumbSource: x => x },
    '~/shell/transition': { useScreenSettled: () => true },
    '~/videos/player-parts': { playerCall: { seek() {}, time: p => p.currentTime }, useVideoSource: () => ({ uri: 'file:///original.mov' }), useDisplayAspect: () => 9 / 16 },
  });
  const props = { side: 'b', path: 'original', time: 7, rate: 1, rect: { x: 0, y: 0, w: 180, h: 360 },
    badge: { title: 'B' }, view: { zoom: 1, panX: 0, panY: 0, mirror: false, crop: null },
    draw: { items: [], drawing: false }, onInfo() {}, onFocus() {}, onExit() {}, onView() {},
    layer: { role: 'top', interactive: true, opacity: 0.5 }, onPreviewStart: () => { pauses++; } };
  const render = () => h.render(() => Pane(props));
  assert.equal(one(render(), 'Image'), undefined, 'Never substitute a low-resolution library poster while the original loads');
  status({ status: 'readyToPlay' });
  const button = () => one(render(), 'Pressable');
  const hold = () => one(render(), 'AnnotationLayer')?.previewGesture;
  assert.equal(hold().enabled, true);
  assert.equal(hold().numberOfPointers, 1);
  let failed = 0;
  hold().onTouchesDown({ numberOfTouches: 2 }, { fail: () => { failed++; } });
  assert.equal(failed, 1);
  props.draw.drawing = true;
  assert.equal(hold(), undefined);
  props.draw.drawing = false;
  props.aligning = true;
  assert.equal(hold(), undefined);
  props.aligning = false;
  props.layer.interactive = false;
  assert.equal(hold(), undefined);
  assert.equal(button().disabled, true);
  props.layer.interactive = true;
  assert.ok(button().accessibilityActions.some(a => a.name === 'preview'));
  hold().onStart({ absoluteX: 160, absoluteY: 260, x: 60, y: 60 });
  const scene = one(render(), 'ScenePreview');
  assert.equal(scene.player, player);
  assert.equal(scene.scene.time, 7.25);
  assert.equal(pauses, 1);
  assert.equal(haptics, 1);
  assert.ok(scene.scene.origin.w > 0 && scene.scene.origin.h > 0);
  scenes.hasSystemScenePreview = true;
  props.draw.drawing = true;
  const nativeHost = () => one(render(), 'SystemScenePreview');
  assert.ok(nativeHost());
  assert.equal(nativeHost().onStart, undefined, 'drawing disables UIKit hold');
  const disabledHost = nativeHost().children;
  assert.equal(disabledHost.props.pointerEvents, 'none');
  const drawingVideo = one(disabledHost, 'VideoView');
  assert.equal(drawingVideo.player, player);
  props.draw.drawing = false;
  const enabledHost = nativeHost().children;
  assert.equal(enabledHost.type, disabledHost.type);
  assert.equal(enabledHost.props.pointerEvents, 'auto');
  assert.equal(enabledHost.props.children[0].type, disabledHost.props.children[0].type);
  assert.equal(one(enabledHost.props.children[0], 'VideoView').player, player);
  assert.equal(hold(), undefined, 'iOS installs just the system hold alongside the transform gesture');
  assert.equal(nativeHost().onStart, props.onPreviewStart);
  h.unmount();
}
console.log('Passed rendered playback controls, cancellation, markers, loop, accessibility and pane preview ownership');

for (const dismissBeforeDecode of [false, true]) {
  const h = hookRuntime();
  const mocks = base(h.api);
  let complete;
  let request;
  let closed = 0;
  let released = 0;
  const frame = { width: 2160, height: 3840, release() { released++; } };
  const player = { generateThumbnailsAsync(...args) {
    request = args;
    return new Promise(resolve => { complete = resolve; });
  } };
  const { ScenePreview } = compile(file('scene-preview'), { ...mocks, expo: { requireOptionalNativeModule: () => null }, 'expo-image': { Image: 'Image' },
    'react-native-reanimated': animationMocks(h), '~/lib/design-tokens': { PALETTES } });
  const props = { scene: { time: 7.25, origin: null }, player, label: 'A', aspect: 9 / 16,
    mirror: true, onClose() { closed++; } };
  const render = () => h.render(() => ScenePreview(props));
  let tree = render();
  assert.deepEqual(request, [[7.25]], 'Full original frame requested at native playhead with no size cap');
  assert.ok(one(tree, 'ActivityIndicator'));
  const dismiss = () => one(tree, 'Modal').onRequestClose();
  if (dismissBeforeDecode) { dismiss(); h.unmount(); }
  complete([frame]);
  await Promise.resolve();
  if (!dismissBeforeDecode) {
    tree = render();
    assert.equal(one(tree, 'Image').source, frame);
    assert.ok(one(tree, 'Pressable').accessibilityLabel.includes('0:07.25'));
    one(tree, 'Pressable').onAccessibilityEscape();
    h.unmount();
  }
  assert.equal(closed, 1);
  assert.equal(released, 1);
}
console.log('Passed uncapped native frame, late decode cleanup, and VoiceOver dismissal');

{
  const h = hookRuntime();
  const transform = {};
  const hold = {};
  const { AnnotationLayer } = compile(file('annotation-layer'), { ...base(h.api),
    'react-native-gesture-handler': gestureMocks(), 'react-native-svg': {},
    '~/compare/shape-edit': {}, '~/compare/transform-touch': { useTransformGesture: () => transform } });
  const props = { view: { zoom: 1 }, pane: { w: 200, h: 400, aspect: 0.5 }, tool: 'select',
    items: [], previewGesture: hold, onView() {} };
  const render = () => h.render(() => AnnotationLayer(props));
  assert.deepEqual(one(render(), 'GestureDetector').gesture, [transform, hold], 'One native race owns pinch, pan, and hold');
  props.drawing = true;
  props.previewGesture = undefined;
  assert.equal(one(render(), 'GestureDetector').gesture, transform);
  const touches = length => ({ nativeEvent: { touches: Array.from({ length }, () => ({})) } });
  assert.equal(one(render(), 'View').onStartShouldSetResponder(touches(1)), true);
  assert.equal(one(render(), 'View').onStartShouldSetResponder(touches(2)), false);
  h.unmount();
}
console.log('Passed shared preview/transform recognizer and drawing touch ownership');

// iOS uses UIKit's context-menu recognizer, without arming a routing destination.
{
  const h = hookRuntime();
  const mocks = base(h.api);
  const native = { NativeLinkPreviewView: 'NativeLinkPreview', NativeLinkPreviewContentView: 'NativeLinkPreviewContent', LinkPreviewNativeActionView: 'NativeLinkPreviewAction' };
  const old = globalThis.RN$Bridgeless;
  globalThis.RN$Bridgeless = true;
  try {
    const { SystemScenePreview } = compile(file('scene-preview'), { ...mocks, expo: { requireOptionalNativeModule: () => ({}), requireNativeView: (_module, name) => native[name] }, 'expo-image': { Image: 'Image' }, 'react-native-reanimated': animationMocks(h), '~/lib/design-tokens': { PALETTES } });
    let paused = 0;
    const player = { currentTime: 3.25, generateThumbnailsAsync: async () => [] };
    const props = { player, aspect: 9 / 16, mirror: false, label: 'B 영상', onStart: () => { paused++; }, children: 'trigger' };
    const render = () => h.render(() => SystemScenePreview(props));
    const host = one(render(), 'NativeLinkPreview');
    assert.equal(host.previewActivationPath, undefined);
    assert.equal(host.onPreviewTapped, undefined);
    assert.equal(paused, 0);
    host.onWillPreviewOpen();
    assert.equal(paused, 1);
    const tree = render();
    const preview = one(tree, 'NativeLinkPreviewContent');
    assert.equal(preview.children.props.time, 3.25);
    assert.ok(preview.preferredContentSize.width < preview.preferredContentSize.height);
    assert.equal(Object.assign({}, ...[preview.style].flat()).width, undefined, 'UIKit supplies actual frame width after constraining the card');
    assert.equal(one(tree, 'NativeLinkPreviewAction').title, '미리보기 닫기');
    host.onPreviewDidClose();
    assert.equal(one(render(), 'NativeLinkPreviewContent').children, null);
  } finally { h.unmount(); globalThis.RN$Bridgeless = old; }
}

console.log('Passed iOS system context preview, native video ownership and no routing destination');
