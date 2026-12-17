import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const app = new URL('../native/src/', import.meta.url);
const files = readdirSync(app, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.tsx?$/.test(path));

test('app menus, alerts and prompts use the custom presenter', () => {
  const nativeDialogs = files.filter((path) => /\b(?:Alert\.(?:alert|prompt)|ActionSheetIOS\.showActionSheetWithOptions)\s*\(/.test(
    readFileSync(new URL(path, app), 'utf8'),
  ));
  assert.deepEqual(nativeDialogs, []);
  for (const entry of ['app/_layout.tsx', 'dugout/app/_layout.tsx']) {
    assert.match(readFileSync(new URL(entry, app), 'utf8'), /<AppDialogHost\s*\/>/);
  }
});

const store = () => import('../native/src/shell/app-dialog.ts');

test('the workout menu opens a confirmation and only explicit deletion changes the schedule', async () => {
  const { showAppMenu, showAppAlert, getAppDialog, chooseAppDialog, dismissAppDialog } = await store();
  let cleared = 0;
  const workoutMenu = () => showAppMenu({
    options: ['다시 만들기', '일정 삭제', '취소'],
    cancelButtonIndex: 2,
    destructiveButtonIndex: 1,
  }, (index) => {
    if (index === 1) showAppAlert('오늘 일정을 삭제할까요?', '완료 체크는 남아요.', [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => cleared++ },
    ]);
  });
  workoutMenu();
  const menu = getAppDialog()!;
  chooseAppDialog(menu.id, 1);
  const confirm = getAppDialog()!;
  assert.equal(confirm.title, '오늘 일정을 삭제할까요?');
  assert.equal(confirm.message, '완료 체크는 남아요.');
  assert.equal(confirm.buttons[1].style, 'destructive');
  chooseAppDialog(menu.id, 1);
  dismissAppDialog(confirm.id);
  assert.equal(getAppDialog(), null);
  assert.equal(cleared, 0);

  workoutMenu();
  chooseAppDialog(getAppDialog()!.id, 1);
  const next = getAppDialog()!;
  chooseAppDialog(next.id, 1);
  chooseAppDialog(next.id, 1);
  assert.equal(getAppDialog(), null);
  assert.equal(cleared, 1);
});

test('option indexes survive disabled rows and background dismissal', async () => {
  const { showAppMenu, getAppDialog, chooseAppDialog, dismissAppDialog } = await store();
  const results: number[] = [];
  showAppMenu({ options: ['취소', '삭제', '비활성'], cancelButtonIndex: 0, destructiveButtonIndex: [1, 2], disabledButtonIndices: [2] }, (index) => results.push(index));
  const menu = getAppDialog()!;
  assert.equal(menu.buttons[1].style, 'destructive');
  assert.equal(menu.buttons[2].disabled, true);
  chooseAppDialog(menu.id, 2);
  assert.equal(getAppDialog(), menu);
  dismissAppDialog(menu.id);
  assert.deepEqual(results, [0]);
  assert.equal(getAppDialog(), null);
});

test('text prompts preserve their initial value and pass edited text only to the selected action', async () => {
  const { showAppPrompt, getAppDialog, chooseAppDialog, dismissAppDialog } = await store();
  const results: (string | undefined)[] = [];
  const open = () => showAppPrompt('투구 수 한도', '1~100', [
    { text: '취소', style: 'cancel' },
    { text: '저장', onPress: (value) => results.push(value) },
  ], { defaultValue: '40', keyboardType: 'number-pad' });
  open();
  const prompt = getAppDialog()!;
  assert.equal(prompt.kind, 'prompt');
  if (prompt.kind !== 'prompt') return;
  assert.equal(prompt.defaultValue, '40');
  assert.equal(prompt.keyboardType, 'number-pad');
  dismissAppDialog(prompt.id);
  open();
  chooseAppDialog(getAppDialog()!.id, 1, '55');
  assert.deepEqual(results, ['55']);
});

test('system back resolves a dismiss callback once and keeps a later notice open', async () => {
  const { showAppAlert, getAppDialog, chooseAppDialog, dismissAppDialog } = await store();
  let dismissed = 0;
  showAppAlert('선택', '', [{ text: '취소', style: 'cancel', onPress: () => assert.fail('dismissal chose the button') }], {
    cancelable: true,
    onDismiss: () => dismissed++,
  });
  const first = getAppDialog()!;
  showAppAlert('안내');
  dismissAppDialog(first.id);
  dismissAppDialog(first.id);
  assert.equal(dismissed, 1);
  const next = getAppDialog()!;
  assert.equal(next.title, '안내');
  dismissAppDialog(next.id);
  assert.equal(getAppDialog(), next);
  chooseAppDialog(next.id, 0);
  assert.equal(getAppDialog(), null);
});

test('embedded web views use the app confirmation surface', () => {
  for (const folder of ['app/', 'components/', 'lib/']) {
    const root = new URL(`../${folder}`, import.meta.url);
    const scripts = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((path) => /\.tsx?$/.test(path));
    const browserDialogs = scripts.filter((path) => /\bwindow\.(?:confirm|alert|prompt)\s*\(/.test(
      readFileSync(new URL(path, root), 'utf8'),
    ));
    assert.deepEqual(browserDialogs, []);
  }
  assert.match(readFileSync(new URL('../app/layout.tsx', import.meta.url), 'utf8'), /<AppConfirmHost\s*\/>/);
});

test('web confirmation distinguishes declining from closing a destructive choice', async () => {
  const ts = await import('typescript');
  const source = readFileSync(new URL('../components/app-confirm.tsx', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  type Rendered = { onConfirm: () => void; onCancel: () => void; onClose: () => void; confirmLabel: string };
  const exports = {} as {
    askAppConfirm: (question: { title: string; confirmLabel?: string }) => Promise<boolean | null>;
    AppConfirmHost: () => Rendered | null;
  };
  const imports = {
    react: { useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot() },
    'react/jsx-runtime': { jsx: (_type: unknown, props: Rendered) => props },
    '@/components/confirm-delete': { ConfirmDialog: () => null },
  };
  new Function('require', 'exports', outputText)((name: keyof typeof imports) => imports[name], exports);

  const first = exports.askAppConfirm({ title: '영상 바꾸기', confirmLabel: '바꾸기' });
  const old = exports.AppConfirmHost()!;
  assert.equal(old.confirmLabel, '바꾸기');
  assert.equal(await exports.askAppConfirm({ title: '동시에 온 요청' }), null);
  old.onClose();
  assert.equal(await first, null);

  const second = exports.askAppConfirm({ title: '영상 바꾸기' });
  old.onConfirm();
  exports.AppConfirmHost()!.onCancel();
  assert.equal(await second, false);

  const third = exports.askAppConfirm({ title: '영상 바꾸기' });
  exports.AppConfirmHost()!.onConfirm();
  assert.equal(await third, true);
  assert.equal(exports.AppConfirmHost(), null);
});
