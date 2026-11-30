import assert from 'node:assert/strict';
import { activePair, updatePair } from '../native/src/compare/doc.ts';
import { base, compile, findAll, hookRuntime, pairDoc, transportHarness, workbenchHarness } from './native-compare-regress-ui.mts';

const path = name => 'native/src/compare/ui/' + name + '.tsx';
const byId = (tree, id) => findAll(tree, n => n.props.testID === id)[0]?.props;
const offset = x => ({ nativeEvent: { contentOffset: { x, y: 0 } } });

{
  const h = hookRuntime();
  const commits = [];
  let dismissals = 0;
  const mocks = base(h.api);
  const { SpeedRail } = compile(path('speed-rail'), { ...mocks,
    '~/compare/ui/video-glass': { VideoGlass: 'VideoGlass' },
    'react-native-reanimated': { default: { View: 'Animated.View' }, useReducedMotion: () => true,
      useSharedValue: value => h.api.useState(() => ({ value, set(to) { this.value = to; } }))[0],
      useAnimatedStyle: f => f(), withTiming: v => v, Easing: { out: a => a, cubic: a => a } },
  });
  const props = { value: 0.5, width: 328, glass: 'native', onChange: n => commits.push(n), onDismiss: () => dismissals++ };
  const render = () => h.render(() => SpeedRail(props));
  const scroll = () => byId(render(), 'compare-speed-scroll');
  const cell = scroll().snapToInterval;
  assert.ok(cell >= 44);
  assert.equal(scroll().contentOffset.x, 2 * cell);
  assert.equal(scroll().contentContainerStyle.paddingHorizontal, (328 - cell) / 2);
  scroll().onScroll(offset(0));
  assert.deepEqual(commits, [], 'Initial native positioning is silent');
  scroll().onScrollBeginDrag();
  scroll().onScroll(offset(2.6 * cell));
  assert.deepEqual(commits, [], 'The centered highlight moves while dragging without writing intermediate rates');
  scroll().onScrollEndDrag({ nativeEvent: { contentOffset: { x: 2.6 * cell }, targetContentOffset: { x: 3 * cell } } });
  scroll().onMomentumScrollEnd(offset(3 * cell));
  assert.deepEqual(commits, [0.75], 'One new rate per settled native scroll');
  assert.equal(byId(render(), 'compare-speed-option-0.75').accessibilityState.selected, true);
  byId(render(), 'compare-speed-option-0.75').onPress();
  assert.deepEqual(commits, [0.75]);
  assert.equal(dismissals, 1);
  byId(render(), 'compare-speed-option-0.1').onPress();
  assert.deepEqual(commits, [0.75, 0.1]);
  assert.equal(dismissals, 2);
  scroll().onScrollBeginDrag();
  scroll().onScroll(offset(1.1 * cell));
  scroll().onScrollEndDrag(offset(1.1 * cell));
  scroll().onScroll(offset(cell));
  await new Promise(r => setTimeout(r, 140));
  assert.deepEqual(commits, [0.75, 0.1, 0.25], 'A release without momentum settles once at the last native offset');
  h.unmount();
}

{
  let changed;
  let removed = false;
  let initial;
  let capabilityChecks = 0;
  const h = hookRuntime();
  const mocks = base(h.api);
  const { useVideoGlass, VideoGlass } = compile(path('video-glass'), { ...mocks,
    'react-native': { ...mocks['react-native'], AccessibilityInfo: {
      isReduceTransparencyEnabled: () => new Promise(r => { initial = r; }),
      addEventListener: (_name, cb) => { changed = cb; return { remove: () => { removed = true; } }; },
    } },
    'expo-glass-effect': { GlassView: 'GlassView', isLiquidGlassAvailable: () => { capabilityChecks++; return true; }, isGlassEffectAPIAvailable: () => true },
  });
  assert.equal(h.render(useVideoGlass), 'opaque');
  changed(false);
  initial(true);
  await Promise.resolve();
  assert.equal(h.render(useVideoGlass), 'native', 'A newer accessibility setting wins over the initial async query');
  assert.equal(VideoGlass({ mode: 'native' }).type, 'GlassView');
  assert.equal(VideoGlass({ mode: 'tinted' }).type, 'View');
  h.render(useVideoGlass);
  h.render(useVideoGlass);
  assert.equal(capabilityChecks, 1, 'Capability probes stay off the playback tick path');
  changed(true);
  assert.equal(h.render(useVideoGlass), 'opaque');
  assert.equal(VideoGlass({ mode: 'opaque' }).type, 'View');
  h.unmount();
  assert.ok(removed);
}
{
  const initial = updatePair(pairDoc(1.4), { trims: { a: { start: 0.6, end: 8 }, b: { start: 1, end: 9 } }, loop: { start: 0, end: 3 } });
  const screen = workbenchHarness({ initial });
  screen.ready('a');
  screen.ready('b');
  await screen.settle();
  const root = {};
  screen.tree.props.ref.current = root;
  const toolbar = byId(screen.tree, 'compare-transport');
  toolbar.ref.current = { measureLayout(parent, done) { assert.equal(parent, root); done(16, 550, 330, 44); } };
  const pairBefore = activePair(screen.schedules.at(-1) ?? initial);
  const scheduledBefore = screen.schedules.length;
  const seeksBefore = screen.seeks.length;
  const playsBefore = screen.plays.length;
  const displayedBefore = screen.panes().map(pane => pane.props.time);
  screen.press('재생 속도 0.5×');
  const choice = screen.find(n => n.type === 'SpeedRail')[0].props;
  choice.onChange(0.25);
  choice.onChange(0.25);
  screen.render();
  assert.equal(screen.schedules.length, scheduledBefore + 1, 'Persist one edit for a changed rate');
  const saved = screen.schedules.at(-1);
  assert.equal(saved.transport.rate, 0.25);
  assert.deepEqual(activePair(saved), pairBefore, 'Pair, anchors, trims, loop and saved playhead survive a rate change');
  assert.deepEqual(screen.panes().map(pane => pane.props.time), displayedBefore);
  assert.equal(screen.seeks.length, seeksBefore);
  assert.equal(screen.plays.length, playsBefore);
  screen.back();
  assert.equal(byId(screen.tree, 'compare-speed-trigger').accessibilityLabel, '재생 속도 0.25×');
  assert.equal(screen.find(n => n.type === 'SpeedRail').length, 0);
  screen.unmount();
  const reopened = workbenchHarness({ initial: saved });
  assert.equal(byId(reopened.tree, 'compare-speed-trigger').accessibilityLabel, '재생 속도 0.25×');
  reopened.unmount();
}

{
  const playback = transportHarness({ ma: 2, mb: 3, range: { min: -1.4, max: 6 }, loop: { min: 0, max: 3 }, normalized: null });
  await playback.settle();
  playback.tr.play();
  await playback.settle();
  assert.equal(playback.tr.state.phase, 'playing');
  playback.pa.currentTime = 3.4;
  playback.pb.currentTime = 4.4;
  playback.opts.rate = 0.25;
  playback.render();
  for (const player of [playback.pa, playback.pb]) {
    assert.ok(player.playing);
    assert.equal(player.playbackRate, 0.25);
  }
  assert.deepEqual([playback.pa.currentTime, playback.pb.currentTime], [3.4, 4.4]);
  assert.equal(playback.tr.state.phase, 'playing');
  playback.unmount();
}
console.log('Passed inline speed selection, persistence, live playback, and accessible video glass checks');
