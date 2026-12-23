import assert from 'node:assert/strict';
import test from 'node:test';
import { base, compile, findAll, hookRuntime } from './native-compare-regress-ui.mts';
import { activePair, createDocument } from '../native/src/compare/doc.ts';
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
    '~/compare/ui/compare-picker': { ComparePicker: 'ComparePicker' },
    '~/compare/ui/workbench': {},
    '~/shell/toast': { toast() {} }, '~/videos/filters': { startPickUi() {} }, '~/videos/pick-scope': { pickableVideos: items => items, pickStart: () => 'main' },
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
  return { select, calls, opened, saves, discarded, holds, config,
    choose(id) { select().recentPhotos.onPick({ id, uri: 'ph://' + id, filename: id }); },
    leave: h.unmount, switchOwner() { currentStorage = {}; },
  };
}

/*
 * 새 비교 만들기(2026-12-21 단순화) — 두 영상을 고르고 '비교 시작'을 누르면 원본을 열어 바로 저장하고 비교 화면을 연다(따로 자르는 단계 없음).
 * 이름은 예전 '미리 자르기' 시험 그대로 두고, 고르기 · 원본 열기 · 저장 실패 · 떠남 · 계정 바뀜만 본다.
 */
test('start saves once, a failed save retries without importing again, and replacing A only copies the new original', async () => {
  const p = picker();
  p.choose('a'); p.choose('b');
  assert.equal(p.select().confirm.label, '비교 시작');
  p.config.save = false;
  const go = p.select().confirm;
  go.onPress(); go.onPress(); await settle();
  assert.equal(p.saves.length, 1, 'a double tap saves once');
  assert.equal(p.opened.length, 0, 'a failed save does not open the comparison');
  assert.deepEqual(p.calls, ['a', 'b']);
  p.select().onRemove(0); p.choose('c');
  p.config.save = true;
  p.select().confirm.onPress(); await settle();
  assert.deepEqual(p.calls, ['a', 'b', 'c'], 'only the replaced slot is imported again');
  assert.equal(p.saves.length, 2); assert.equal(p.saves[0].id, p.saves[1].id);
  assert.equal(p.opened.length, 1);
  const pair = activePair(p.opened[0]);
  assert.equal(pair.semantic, 'start', 'a new comparison opens unlocked from the start');
  assert.deepEqual(pair.trims, { a: null, b: null });
  assert.ok(p.discarded.includes(original('a').path));
  p.leave(); assert.equal(p.holds.size, 0);
  assert.ok(!p.discarded.includes(original('b').path));
});

test('unreadable original can be replaced without copying the successful slot again', async () => {
  const p = picker(); p.config.unavailable = 'b';
  p.choose('a'); p.choose('b');
  p.select().confirm.onPress(); await settle();
  assert.equal(p.saves.length, 0); assert.equal(p.opened.length, 0);
  p.select().actions.find(action => action.label === 'B 원본 다시 선택').onPress(); await settle();
  p.select().confirm.onPress(); await settle();
  assert.deepEqual(p.calls, ['a', 'b']);
  assert.deepEqual(p.opened[0].sources.map(source => source.path), [original('a').path, original('retry').path]);
  p.leave();
  assert.ok(!p.discarded.includes(original('a').path) && !p.discarded.includes(original('retry').path), 'saved originals stay');
});

test('a failed second acquisition retries only the missing original', async () => {
  const p = picker(); p.config.throwOnce = 'b';
  p.choose('a'); p.choose('b');
  p.select().confirm.onPress(); await settle();
  assert.equal(p.saves.length, 0);
  p.select().confirm.onPress(); await settle();
  assert.deepEqual(p.calls, ['a', 'b', 'b']);
  assert.equal(p.opened.length, 1); p.leave();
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

test('a pinned reference stays held until the comparison is saved', async () => {
  const p = picker();
  const reference = createDocument('account', [original('ref')], '2026-11-30').sources[0];
  p.config.references = [reference];
  let resume;
  p.config.wait = new Promise(resolve => { resume = resolve; });
  p.select().extra.items[0].onPress(); p.choose('b');
  p.select().confirm.onPress(); await settle();
  assert.ok([...p.holds.values()].some(paths => paths.includes(reference.path)));
  resume(); await settle();
  assert.deepEqual(p.calls, ['b']);
  assert.equal(p.opened[0].sources[0].path, reference.path);
  p.leave(); assert.equal(p.holds.size, 0);
});

test('an account switch while opening originals cannot save into another account', async () => {
  const p = picker();
  let resume;
  p.config.wait = new Promise(resolve => { resume = resolve; });
  p.choose('a'); p.choose('b'); p.select().confirm.onPress(); await settle();
  p.switchOwner(); resume(); await settle();
  assert.equal(p.saves.length, 0); assert.equal(p.opened.length, 0);
  assert.deepEqual(p.calls, ['a'], 'stops opening originals once the account changed');
  p.leave(); assert.deepEqual(p.discarded, [original('a').path]);
});
