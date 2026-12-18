// Run from the repository root with node --import ./scripts/native-test-register.mjs --test native/src/training/pending-actions.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { FILM_VERDICTS } from '../../../lib/mechanics/program.ts';
import { base, compile, findAll, hookRuntime } from '../../../scripts/native-compare-regress-ui.mts';
import * as gears from '../../../lib/armcare/gear.ts';
import * as gates from './switch-state.ts';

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
    ...base(hooks.api), '~/shell/action-button': {}, '~/shell/instruction-text': {}, 'expo-symbols': {}, '@/lib/offline': {},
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

for (const inline of [true, false])
  for (const changed of [false, true])
    for (const cancel of [true, false]) {
      test(`armcare ${inline ? 'inline' : 'detail'} ${changed ? 'changed' : 'primary'} Start is locked through ${cancel ? 'cancel' : 'regeneration'} and refresh`, async () => {
        const hooks = hookRuntime(),
          mocks = base(hooks.api),
          write = Promise.withResolvers(),
          refresh = Promise.withResolvers(),
          calls = [],
          plays = [];
        let confirm;
        const { TodayCard } = compile('native/src/training/armcare-today.tsx', {
          ...mocks,
          '@/lib/armcare/gear': gears,
          '@/lib/pitch-stats': {},
          'expo-symbols': {},
          '~/armcare/outbox': { checkOutbox: { visible: () => [] } },
          '~/armcare/pain-guide-sheet': {},
          '~/armcare/send': {},
          '~/lib/ui': { ...mocks['~/lib/ui'], SURFACE: {}, SPACE: {}, RADIUS: {}, withAlpha: () => '' },
          '~/lib/store': { cacheEpoch: () => 1 },
          '~/mechanics/parts': {
            act: (name) => {
              calls.push(name);
              return write.promise;
            },
          },
          '~/records/intent': {},
          '~/shell/app-dialog': { showAppAlert: (t, m, a) => (confirm = a.find((b) => b.style === 'destructive').onPress) },
          '~/shell/home-card-light': {},
          '~/shell/tab-pager': {},
          '~/shell/web-nav': {},
          './armcare-parts': { useCheckIntents: () => new Map(), doneWith: () => false, openPlay: (...args) => plays.push(args) },
          './part-rows': { ARMCARE_TONE: { glyph: ['x', 'y'], pill: ['x'] } },
          './screen': { s: {} },
          './switch-state': gates,
          './today-start': { MoreButton: 'MoreButton' },
        });
        const data = {
          dateKey: '2026-12-18',
          revision: null,
          equipment: gears.ARMCARE_GEAR,
          custom: {
            kind: 'routine',
            decision: { kind: 'light' },
            routine: {
              kind: 'light',
              items: [{ exercise: { id: 'a', equipment: [] }, unsafe: changed }, { exercise: { id: 'b', equipment: [] } }],
              notes: [],
            },
          },
        };
        let selection = null;
        const render = () =>
          hooks.render(() =>
            TodayCard({
              inline,
              data,
              selection,
              onDraft: (draft) => { selection = draft; },
              ready: true,
              oldDay: false,
              failed: false,
              reload: () => refresh.promise,
              c: {},
            }),
          );
        const menu = () => first(render(), (n) => (changed ? n.type?.name === 'QuietLinks' : n.type === 'MoreButton')).props;
        const action = (label) => (changed ? menu().links : menu().items).find((i) => i.label === label);
        const start = () => (changed ? { ...action('이대로 시작'), disabled: menu().disabled } : button(render(), '시작하기'));
        const locked = () => {
          if (changed && !cancel && findAll(render(), n => n.props.label === '만드는 중…').length) {
            assert.equal(action('이대로 시작'), undefined);
            return button(render(), '만드는 중…').busy;
          }
          const s = start();
          return Boolean(s.disabled || s.busy);
        };
        const initial = start();
        assert.equal(locked(), false);
        if (changed && !cancel) {
          button(render(), '단계 · 장비 다시 선택').onPress();
          button(render(), '선택한 단계로 다시 만들기').onPress();
        } else {
          action(cancel ? '루틴 취소' : '다시 만들기').onPress();
        }
        if (cancel) confirm();
        assert.deepEqual(calls, [cancel ? 'armcare.cancelArmcareRoutine' : 'armcare.makeArmcareRoutine']);
        initial.onPress();
        assert.deepEqual(plays, [], 'a queued press cannot start the old routine');
        assert.equal(locked(), true);
        write.resolve({ ok: true });
        await flush();
        initial.onPress();
        assert.deepEqual(plays, []);
        assert.equal(locked(), true);
        refresh.resolve();
        await flush();
        assert.equal(locked(), false);
        start().onPress();
        start().onPress();
        assert.deepEqual(plays, [['today', 'd=' + data.dateKey]], 'double tap launches once');
      });
    }
