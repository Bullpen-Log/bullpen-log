import assert from 'node:assert/strict';
import test from 'node:test';
import { base, compile, findAll, hookRuntime } from './native-compare-regress-ui.mts';
import { activePair, createDocument, editPairTrim, startPairAtBeginning } from '../native/src/compare/doc.ts';
import { toggleVideoSlot } from '../native/src/compare/session-draft.ts';
import * as timing from '../native/src/compare/timing.ts';

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const one = (tree, type) => findAll(tree, n => n.type === type)[0]?.props;
const original = (id, owned = true) => ({
  path: 'account/local-' + id, origin: 'photos', owned, label: id, date: null,
  facts: timing.normalizeFacts({ durationSec: id === 'b' ? 8 : 12 }),
});

function picker() {
  const h = hookRuntime(), calls = [], opened = [], saves = [], discarded = [], holds = new Map();
  const config = { save: true, unavailable: null };
  const storage = { async save(doc) {
    saves.push(doc);
    return config.save ? { ok: true, doc: { ...doc, revision: 1 } } : { ok: false, reason: 'write' };
  } };
  let currentStorage = storage;
  const { CompareSessionPicker } = compile('native/src/compare/ui/session-picker.tsx', {
    ...base(h.api),
    '~/compare/session-draft': { toggleVideoSlot },
    '~/compare/sources': { todayVsPast: () => null },
    '~/compare/ui/session-trim': { SessionTrim: 'SessionTrim' },
    '~/compare/ui/compare-picker': { ComparePicker: 'ComparePicker' },
    '~/compare/ui/workbench': {},
    '~/shell/toast': { toast() {} }, '~/videos/filters': { startPickUi() {} },
    '~/videos/store': { useMyVideos: () => ({ items: [] }) }, '~/videos/text': { todayKey: () => '2026-11-30' },
    '~/compare/store': {
      useCompareStore: () => ({ references: config.references ?? [] }), compareStorage: () => currentStorage, filesPickSupported: () => true,
      holdPaths(key, paths) { holds.set(key, [...paths]); }, releaseHold(key) { holds.delete(key); },
      async discardImported(paths) { discarded.push(...paths); }, refreshRecent() {},
      async importForCompare() { return { sources: [original('retry')] }; },
      async importRecentForCompare(photos) {
        const sources = [], failedPhotoUris = [];
        for (const p of photos) {
          calls.push(p.id);
          if (config.throwOnce === p.id) { config.throwOnce = null; throw new Error('interrupted'); }
          if (config.wait) await config.wait;
          if (p.id === config.unavailable) failedPhotoUris.push(p.uri);
          else sources.push(original(p.id));
        }
        return { sources, error: failedPhotoUris.length ? 'original' : null, failedPhotoUris };
      },
    },
  });
  const render = () => h.render(() => CompareSessionPicker({ owner: 'account', onBack() {}, onCreated: doc => opened.push(doc) }));
  const select = () => one(render(), 'ComparePicker');
  const review = () => one(render(), 'SessionTrim');
  return { select, review, calls, opened, saves, discarded, holds, config,
    choose(id) { select().recentPhotos.onPick({ id, uri: 'ph://' + id, filename: id }); },
    leave: h.unmount, switchOwner() { currentStorage = {}; },
  };
}

test('select, trim, go back, replace only A and retry save without another import', async () => {
  const p = picker();
  p.choose('a'); p.choose('b');
  const next = p.select().confirm;
  next.onPress(); next.onPress(); await settle();
  assert.equal(p.saves.length, 0, 'the review must open before the first disk save');
  const review = p.review();
  assert.ok(review);
  assert.deepEqual(p.calls, ['a', 'b']);
  let doc = review.initial;
  for (const [side, edge, t] of [['a','start',2], ['b','start',3], ['b','end',6]]) {
    doc = editPairTrim(doc, side, edge, t, { a:12, b:8 }).doc;
  }
  review.onBack(doc);
  p.select().confirm.onPress(); await settle();
  assert.deepEqual(activePair(p.review().initial).trims, { a:{start:2,end:12}, b:{start:3,end:6} });
  p.review().onBack(p.review().initial);
  p.select().onRemove(0); p.choose('c');
  p.select().confirm.onPress(); await settle();
  const current = p.review();
  assert.deepEqual(p.calls, ['a','b','c']);
  assert.deepEqual(activePair(current.initial).trims, { a:null, b:{start:3,end:6} });
  assert.deepEqual(activePair(current.initial).anchors, { a:0, b:3 });
  assert.equal(activePair(current.initial).rel, 0);
  assert.ok(p.discarded.includes(original('a').path));
  p.config.save = false;
  current.onCreate(current.initial); await settle(); assert.equal(p.opened.length, 0);
  p.config.save = true;
  const retry = p.review(); retry.onCreate(retry.initial); retry.onCreate(retry.initial); await settle();
  assert.equal(p.saves.length, 2); assert.equal(p.saves[0].id, p.saves[1].id);
  assert.equal(p.opened.length, 1); assert.deepEqual(p.calls, ['a','b','c']);
  p.leave(); assert.equal(p.holds.size, 0);
  assert.ok(!p.discarded.includes(original('b').path));
});

test('unreadable original can be replaced without copying the successful slot again', async () => {
  const p = picker(); p.config.unavailable = 'b';
  p.choose('a'); p.choose('b');
  p.select().confirm.onPress(); await settle();
  assert.equal(p.saves.length, 0); assert.equal(p.review(), undefined);
  p.select().actions.find(action => action.label === 'B 원본 다시 선택').onPress(); await settle();
  p.select().confirm.onPress(); await settle();
  assert.deepEqual(p.calls, ['a', 'b']);
  assert.deepEqual(p.review().initial.sources.map(source => source.path), [original('a').path, original('retry').path]);
  p.leave();
  assert.deepEqual(new Set(p.discarded), new Set([original('a').path, original('retry').path]));
});

test('a failed second acquisition retries only the missing original', async () => {
  const p = picker(); p.config.throwOnce = 'b';
  p.choose('a'); p.choose('b');
  p.select().confirm.onPress(); await settle();
  assert.equal(p.saves.length, 0);
  p.select().confirm.onPress(); await settle();
  assert.deepEqual(p.calls, ['a', 'b', 'b']);
  assert.ok(p.review()); p.leave();
});

test('leaving while preparing releases acquired originals without saving or opening', async () => {
  const p = picker();
  let resume;
  p.config.wait = new Promise(resolve => { resume = resolve; });
  p.choose('a'); p.choose('b'); p.select().confirm.onPress(); await settle();
  p.leave(); resume(); await settle();
  assert.deepEqual(p.discarded, [original('a').path]);
  assert.equal(p.holds.size, 0); assert.equal(p.saves.length, 0); assert.equal(p.opened.length, 0);
});


test('a pinned reference stays held during review and retains its source markings', async () => {
  const p = picker();
  const reference = { ...createDocument('account', [original('ref')], '2026-11-30').sources[0], events: { release: 3.5 } };
  p.config.references = [reference];
  p.select().extra.items[0].onPress(); p.choose('b');
  p.select().confirm.onPress(); await settle();
  const review = p.review();
  assert.ok([...p.holds.values()].some(paths => paths.includes(reference.path)));
  assert.equal(review.initial.sources[0].events.release, 3.5);
  review.onCreate(review.initial); await settle();
  assert.deepEqual(p.calls, ['b']);
  assert.equal(p.opened[0].sources[0].path, reference.path);
  p.leave(); assert.equal(p.holds.size, 0);
});

test('an account switch cannot save an old review into another account', async () => {
  const p = picker();
  p.choose('a'); p.choose('b'); p.select().confirm.onPress(); await settle();
  const review = p.review();
  p.switchOwner(); review.onCreate(review.initial); await settle();
  assert.equal(p.saves.length, 0); assert.equal(p.opened.length, 0);
  p.leave(); assert.deepEqual(new Set(p.discarded), new Set([original('a').path, original('b').path]));
});

test('the native review measures both originals, independently previews their cuts, and allows whole clips', async () => {
  const h = hookRuntime();
  const calls = [];
  const players = new Map();
  const path = value => original(value).path;
  for (const [id, duration] of [['a', 15], ['b', 9]]) {
    const player = { duration, status: 'readyToPlay', currentTime: 0, playing: false };
    players.set(path(id), player);
  }
  const events = new Map();
  let live, result;
  const { SessionTrim } = compile('native/src/compare/ui/session-trim.tsx', {
    ...base(h.api),
    expo: { useEventListener(player, kind, listener) { if (!events.has(player)) events.set(player, {}); events.get(player)[kind] = listener; } },
    '~/compare/ui/workspace-parts': { IconBtn: 'IconBtn', TextBtn: 'TextBtn', Seg: 'Seg' },
    'expo-video': { VideoView: 'VideoView', useVideoPlayer: uri => players.get(uri) },
    '~/compare/timing': timing,
    '~/compare/playback-source': { compareLocalUri: () => {} },
    '~/compare/ui/side-playback': { useSidePlayback(options) {
      live = options;
      return { playing:null, stopAll() { calls.push('pause'); }, toggle(side) { calls.push(side); } };
    } },
    '~/videos/player-parts': {
      Scrubber: 'Scrubber', useVideoSource: path => ({ uri: path, error: null }),
      playerCall: { setup() {}, seek(p,t) { p.currentTime = t; } },
    },
  });
  const initial = startPairAtBeginning(createDocument('account', [original('a'), original('b')], '2026-11-30'));
  const render = () => h.render(() => SessionTrim({ initial, busy:false, onBack() {}, onCreate: d => { result=d; } }));
  const button = label => findAll(render(), n => n.props.label === label)[0].props;
  const trim = () => one(render(), 'TrimControl');
  assert.equal(trim().duration, 15);
  trim().onCommit('start',2); trim().onCommit('end',7);
  trim().onPreview(4); assert.equal(players.get(path('a')).currentTime, 4);
  one(render(),'Scrubber').onSeek(90); assert.equal(players.get(path('a')).currentTime, 7);
  button('A 영상 재생').onPress(); assert.equal(calls.at(-1),'a');
  const pa = players.get(path('a'));
  pa.currentTime = 4;
  events.get(pa).statusChange({ status:'loading' }); render();
  events.get(pa).statusChange({ status:'readyToPlay' }); render();
  assert.equal(pa.currentTime, 4, 'a recovered buffer keeps its position in the selected clip');
  button('자를 영상').onChange('b');
  assert.equal(trim().duration, 9); assert.equal(trim().range, null);
  trim().onCommit('start',3); render(); assert.deepEqual(live.ranges, { a:{start:2,end:7}, b:{start:3,end:9} });
  button('B 영상 재생').onPress(); assert.equal(calls.at(-1),'b');
  trim().onReset(); button('비교 시작').onPress();
  assert.equal(result.sources[0].facts.durationSec,15); assert.equal(result.sources[1].facts.durationSec,9);
  assert.deepEqual(activePair(result).trims, { a:{start:2,end:7}, b:null });
  assert.deepEqual(activePair(result).anchors, { a:2, b:0 }); assert.equal(activePair(result).rel, 0);
  h.unmount();
});

test('preview stops at each cut and a second video without duration can still use its whole original', async () => {
  const h = hookRuntime(), mocks = base(h.api);
  const originalA = original('a'), originalB = { ...original('b'), facts: null };
  function player(duration) {
    return { duration, currentTime: 0, playing: false, status: 'readyToPlay',
      play() { this.playing = true; }, pause() { this.playing = false; },
      addListener() { return { remove() {} }; },
    };
  }
  const pa = player(12), pb = player(0), sourceEvents = new Map();
  const { useSidePlayback } = compile('native/src/compare/ui/side-playback.ts', mocks);
  const { SessionTrim } = compile('native/src/compare/ui/session-trim.tsx', {
    ...mocks,
    expo: { useEventListener(p, name, callback) { if (name === 'sourceLoad') sourceEvents.set(p, callback); } },
    'expo-video': { VideoView: 'VideoView', useVideoPlayer: uri => uri === originalA.path ? pa : pb },
    '~/compare/playback-source': { compareLocalUri() {} }, '~/compare/ui/side-playback': { useSidePlayback },
    '~/compare/ui/workspace-parts': { IconBtn: 'IconBtn', TextBtn: 'TextBtn', Seg: 'Seg' },
    '~/videos/player-parts': { ...mocks['~/videos/player-parts'], useVideoSource: path => ({ uri:path, error:null }) },
  });
  const initial = startPairAtBeginning(createDocument('account', [originalA, originalB], '2026-11-30'));
  let result;
  const render = () => h.render(() => SessionTrim({ initial, busy:false, onBack() {}, onCreate: d => { result = d; } }));
  const button = label => findAll(render(), n => n.props.label === label)[0].props;
  const trim = () => one(render(), 'TrimControl');
  try {
    trim().onCommit('start',2); trim().onCommit('end',4);
    button('A 영상 재생').onPress(); render();
    assert.equal(pa.currentTime,2); assert.equal(pa.playing,true);
    pa.currentTime = 4.3; await new Promise(r => setTimeout(r,150)); render();
    assert.equal(pa.currentTime,4); assert.equal(pa.playing,false);
    button('자를 영상').onChange('b');
    assert.equal(trim().duration,null);
    button('비교 시작').onPress();
    assert.equal(result.sources[1].facts,null); assert.equal(activePair(result).trims.b,null);
    pb.duration = 9; sourceEvents.get(pb)({ duration:9 }); render();
    trim().onCommit('start',3); trim().onCommit('end',7);
    button('B 영상 재생').onPress(); render();
    assert.equal(pb.currentTime,3);
    pb.currentTime = 8; await new Promise(r => setTimeout(r,150)); render();
    assert.equal(pb.currentTime,7); assert.equal(pb.playing,false);
    assert.equal(pa.currentTime,4);
  } finally {
    h.unmount();
  }
});
