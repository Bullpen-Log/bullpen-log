// Run from the repository root with node --import ./scripts/native-test-register.mjs --test native/src/training/pending-actions.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { FILM_VERDICTS } from '../../../lib/mechanics/program.ts';
import { base, compile, findAll, hookRuntime } from '../../../scripts/native-compare-regress-ui.mts';

const flush = () => new Promise(resolve => setImmediate(resolve));
const first = (tree, predicate) => {
  const [node] = findAll(tree, predicate);
  assert.ok(node, 'Expected control in rendered tree');
  return node;
};
const caption = node => Array.isArray(node) ? node.map(caption).join('') :
  typeof node === 'string' ? node : node?.props ? caption(node.props.children) : '';
const button = (tree, label) => first(tree, n => n.props.onPress &&
  (n.props.label === label || caption(n).trim() === label)).props;

function verdictFixture() {
  const hooks = hookRuntime();
  const write = Promise.withResolvers();
  const calls = [];
  const { FilmVerdictButtons } = compile('native/src/mechanics/parts.tsx', {
    ...base(hooks.api), '~/shell/action-button': {}, 'expo-symbols': {}, '@/lib/offline': {},
    '@/lib/mechanics/levels': {}, '@/lib/mechanics/program': { FILM_VERDICTS },
    '~/lib/rpc': { rpc: (...args) => { calls.push(args); return write.promise; } }, '~/shell/web-nav': {},
  });
  return { calls, write, render: () => hooks.render(() => FilmVerdictButtons({ session: 3, c: {} })) };
}

test('the selected arm response has a visible check that follows selection', () => {
  const { render } = verdictFixture();
  button(render(), '✓ 아직 몰라요');
  button(render(), '통증 있었어요').onPress();
  button(render(), '✓ 통증 있었어요');
  button(render(), '아직 몰라요');
});

test('saving locks every verdict, arm response and evidence checkbox and unlocks after failure', async () => {
  const { render, write, calls } = verdictFixture();
  const before = render();
  first(before, n => n.props.accessibilityRole === 'checkbox').props.onPress();
  button(render(), '좋아졌어요').onPress();
  const controls = findAll(render(), n => n.type === 'Press');
  assert.equal(controls.length, 2 + 3 + FILM_VERDICTS.length);
  assert.ok(controls.every(n => n.props.disabled && n.props.accessibilityState.disabled));
  button(before, '비슷해요').onPress();
  button(before, '통증 있었어요').onPress();
  first(before, n => n.props.accessibilityLabel === '드릴 밖 실제 투구에서도 유지됐어요').props.onPress();
  button(render(), '✓ 아직 몰라요');
  assert.equal(first(render(), n => n.props.accessibilityLabel === '드릴 밖 실제 투구에서도 유지됐어요').props.accessibilityState.checked, false);
  assert.deepEqual(calls, [['mechanics.recordMechanicsFilm', 'better', { comparable: true, transferred: false, response: 'unknown' }]]);
  write.resolve({ error: '저장 실패' });
  await flush();
  assert.ok(findAll(render(), n => n.type === 'Press').every(n => !n.props.disabled));
  assert.ok(caption(render()).includes('저장 실패'));
});

for (const changed of [false, true]) for (const cancel of [false, true]) {
  test(`armcare ${changed ? 'composition' : 'primary'} Start is locked through ${cancel ? 'cancel' : 'regeneration'} and refresh`, async () => {
    const hooks = hookRuntime();
    const mocks = base(hooks.api);
    const write = Promise.withResolvers();
    const refresh = Promise.withResolvers();
    const dateKey = '2026-12-02';
    const calls = [];
    const plays = [];
    let confirm;
    const data = { tab: 'today', dateKey, routines: [], custom: {
      kind: 'routine', decision: { kind: 'normal' },
      routine: { kind: changed ? 'other' : 'normal', items: [{ exercise: { id: 'x' } }], notes: [] },
    } };
    const { default: Screen } = compile('native/src/app/training-armcare.tsx', {
      ...mocks, 'expo-router': { useLocalSearchParams: () => ({}) },
      'react-native': { ...mocks['react-native'], Alert: { alert: (_title, _message, actions) => {
        confirm = actions.find(a => a.style === 'destructive').onPress;
      } } },
      '~/lib/ui': { ...mocks['~/lib/ui'], SURFACE: {} }, 'expo-symbols': {}, '~/shell/action-button': { ActionButton: 'ActionButton' },
      '@/lib/pitching-content': {}, '@/lib/pitch-stats': { toDateKey: () => dateKey },
      '~/armcare/guide': {}, '~/armcare/outbox': { onCheckResult: () => () => {}, drainChecks: () => {} },
      '~/armcare/send': {}, '~/armcare/pain-guide-sheet': {}, '~/shell/web-nav': {}, '~/records/intent': {},
      '~/mechanics/parts': { act: name => { calls.push(name); return write.promise; } },
      '~/training/armcare-parts': { useCheckIntents: () => new Map(), doneWith: () => false, openPlay: (...args) => plays.push(args) },
      '~/training/fav-button': {}, '~/training/remember': { useRememberPart: () => {} },
      '~/training/screen': { s: {}, useScreenData: () => ({ data, fresh: true, load: () => refresh.promise }) },
    });
    const child = (tree, name) => first(tree, n => n.type?.name === name);
    const render = () => hooks.render(() => {
      const tab = child(Screen(), 'TodayTab');
      const card = child(tab.type(tab.props), 'TodayCard');
      return card.type(card.props);
    });
    if (changed) button(render(), '바뀐 구성 확인').onPress();
    const start = () => {
      const tree = render();
      if (!changed) return button(tree, '시작하기');
      const comp = child(tree, 'Composition');
      return button(comp.type(comp.props), '이대로 시작하기');
    };
    const initial = start();
    assert.equal(initial.disabled, false);
    button(render(), cancel ? '루틴 취소' : '다시 만들기').onPress();
    if (cancel) confirm();
    assert.deepEqual(calls, [cancel ? 'armcare.cancelArmcareRoutine' : 'armcare.makeArmcareRoutine']);
    initial.onPress();
    assert.deepEqual(plays, [], 'a queued press cannot start the old routine');
    assert.equal(start().disabled, true);
    write.resolve({ ok: true });
    await flush();
    assert.equal(start().disabled, true);
    refresh.resolve();
    await flush();
    assert.equal(start().disabled, false);
    start().onPress();
    assert.deepEqual(plays, [['today', 'd=' + dateKey]]);
  });
}
