import assert from 'node:assert/strict';
import { test } from 'node:test';
import { base, compile, findAll, hookRuntime } from './native-compare-regress-ui.mts';

globalThis.requestAnimationFrame ??= callback => setTimeout(callback, 0);
const movie = { uri: 'ph://clip1', filename: '투구.mov', width: 1920, height: 1080 };
const source = file => 'native/src/compare/ui/' + file + '.tsx';
const find = (tree, type) => findAll(tree, n => n.type === type)[0]?.props;
const action = actionName => ({ nativeEvent: { actionName } });
function tile(native) {
  const h = hookRuntime();
  let taps = 0;
  let impacts = 0;
  const { PhotoPreviewTile } = compile(source('photo-preview-tile'), { ...base(h.api),
    '~/compare/ui/scene-preview': { NativeLinkPreview: native ? 'Native' : null, NativeLinkPreviewContent: 'Content', NativeLinkPreviewAction: 'Action' },
    '~/compare/ui/photo-movie-preview': { PhotoPreviewMovie: 'Movie', PhotoMoviePreview: 'Manual' },
    'expo-haptics': { ImpactFeedbackStyle: { Light: 'light' }, impactAsync: async () => impacts++ },
  });
  const props = { photo: movie, width: 110, height: 95, selected: false, busy: false, backgroundColor: '#123',
    label: movie.filename, hint: '미리보기', children: 'thumbnail', onSelect: () => taps++ };
  const render = () => h.render(() => PhotoPreviewTile(props));
  return { h, props, render, taps: () => taps, impacts: () => impacts };
}

test('UIKit owns the lift from the exact tile and loads only the held movie', () => {
  const t = tile(true);
  assert.equal(find(t.render(), 'Movie'), undefined);
  const native = () => find(t.render(), 'Native');
  const press = () => find(t.render(), 'Pressable');
  assert.equal(native().style.width, 110);
  assert.equal(native().style.height, 95);
  assert.equal(press().onLongPress, undefined);
  press().onPressIn();
  press().onPress();
  assert.equal(t.taps(), 1);
  press().onPressIn();
  native().onWillPreviewOpen();
  press().onPress();
  assert.equal(t.taps(), 1, 'A completed hold can never toggle its slot');
  const clip = find(t.render(), 'Movie');
  assert.equal(clip.photo, movie);
  assert.ok(clip.playing);
  assert.equal(t.impacts(), 0);
  native().onPreviewWillClose();
  assert.equal(find(t.render(), 'Movie').playing, false);
  native().onPreviewDidClose();
  assert.equal(find(t.render(), 'Movie'), undefined);
  press().onPressIn();
  press().onPress();
  assert.equal(t.taps(), 2);
  press().onAccessibilityAction(action('longpress'));
  assert.ok(find(t.render(), 'Manual'));
  assert.equal(t.taps(), 2);
  t.h.unmount();
});

test('fallback hold fires one haptic, suppresses selection and supports dismissal', () => {
  const t = tile(false);
  const press = () => find(t.render(), 'Pressable');
  press().ref.current = { measureInWindow: cb => cb(12, 190, 97, 97) };
  press().onPressIn();
  press().onLongPress();
  press().onLongPress();
  press().onPress();
  assert.equal(t.impacts(), 1);
  assert.equal(t.taps(), 0);
  assert.deepEqual(find(t.render(), 'Manual').origin, { x: 12, y: 190, w: 97, h: 97 });
  find(t.render(), 'Manual').onClose();
  assert.equal(find(t.render(), 'Manual'), undefined);
  press().onPressIn();
  press().onPress();
  assert.equal(t.taps(), 1);
  t.h.unmount();
});

function preview(getUri) {
  const outer = hookRuntime();
  const inner = hookRuntime();
  let running = outer;
  const react = new Proxy({}, { get: (_target, key) => running.api[key] });
  const reads = [];
  const deletions = [];
  const events = [];
  const player = { status: 'readyToPlay', play: () => events.push('play'), pause: () => events.push('pause') };
  const { PhotoPreviewMovie } = compile(source('photo-movie-preview'), { ...base(react),
    expo: { useEvent: () => ({ status: player.status }) },
    'expo-file-system': { Paths: { document: { uri: 'file:///var/container/Documents/' } }, File: class {
      constructor(uri) { this.uri = uri; } delete() { deletions.push(this.uri); }
    } },
    'expo-media-library': { AssetUriVersion: { CURRENT: 'current' }, Asset: class {
      constructor(id) { this.id = id; } getUri(opts) { reads.push([this.id, opts]); return getUri(); }
    } },
    'expo-video': { useVideoPlayer: (source, setup) => { setup(player); return player; }, VideoView: 'VideoView' },
    'expo-image': { Image: 'Image' }, 'react-native-reanimated': {}, '~/shell/icon': {},
  });
  const render = (playing = true) => {
    running = outer;
    return outer.render(() => PhotoPreviewMovie({ photo: movie, playing }));
  };
  const frame = (playing = true) => {
    const element = findAll(render(playing), node => node.type?.name === 'PreviewPlayer')[0];
    running = inner;
    return inner.render(() => element.type(element.props));
  };
  return { reads, deletions, player, events, render, frame, unmount: () => { inner.unmount(); outer.unmount(); } };
}

test('the lifted card opens the original CURRENT video, autoplays and pauses on dismissal', async () => {
  const original = 'file:///Photos/Media/DCIM/clip.mov#ticket';
  const p = preview(async () => original);
  p.render();
  await Promise.resolve();
  assert.deepEqual(p.reads, [[movie.uri, { version: 'current' }]]);
  const view = find(p.frame(), 'VideoView');
  assert.equal(view.player, p.player);
  assert.equal(view.contentFit, 'contain');
  assert.equal(view.nativeControls, false);
  assert.deepEqual(p.events, ['play']);
  assert.ok(find(p.render(), 'Image'), 'Keep the Photos poster visible during decoder startup');
  view.onFirstFrameRender();
  assert.equal(find(p.render(), 'Image'), undefined, 'The live video replaces the poster as soon as AVPlayer draws');
  p.frame(false);
  assert.deepEqual(p.events, ['play', 'pause']);
  p.unmount();
  assert.deepEqual(p.deletions, []);
});

test('dismissing before or after an iCloud resolution releases only an exported composition', async () => {
  const tmp = 'file:///private/var/container/tmp/MediaLibraryUriExtractorDirectory/slowMoVideo-412dee29-949c-48a2-bf25-7cfb792e74ea.mov';
  const original = 'file:///Photos/Media/DCIM/slowMoVideo-412dee29-949c-48a2-bf25-7cfb792e74ea.mov';
  for (const uri of [tmp, original]) {
    for (const earlyClose of [false, true]) {
      let resolve;
      const p = preview(() => new Promise(r => { resolve = r; }));
      p.render();
      if (earlyClose) p.unmount();
      resolve(uri);
      await Promise.resolve();
      if (!earlyClose) p.unmount();
      assert.deepEqual(p.events, []);
      assert.deepEqual(p.deletions, uri === tmp ? [tmp] : []);
    }
  }
});
