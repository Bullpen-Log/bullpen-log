import type { KeyboardTypeOptions } from 'react-native';

export type AppDialogButton = {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  isPreferred?: boolean;
  onPress?: (text?: string) => void;
};

type DialogOptions = {
  cancelable?: boolean;
  onDismiss?: () => void;
};

type MenuOptions = {
  title?: string;
  message?: string;
  options: readonly string[];
  cancelButtonIndex?: number;
  destructiveButtonIndex?: number | readonly number[] | null;
  disabledButtonIndices?: readonly number[];
};

type Button = AppDialogButton & { disabled?: boolean };
type DialogBase = {
  id: number;
  title?: string;
  message?: string;
  buttons: readonly Button[];
  canDismiss: boolean;
  onDismiss?: () => void;
};
export type AppDialog = DialogBase & (
  | { kind: 'alert' | 'menu' }
  | { kind: 'prompt'; defaultValue: string; keyboardType: KeyboardTypeOptions }
);

let nextId = 0;
const queue: AppDialog[] = [];
const listeners = new Set<() => void>();
export const getAppDialog = () => queue[0] ?? null;

export function subscribeAppDialog(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify() {
  listeners.forEach((listener) => listener());
}

function enqueue(dialog: AppDialog) {
  queue.push(dialog);
  if (queue.length === 1) notify();
}

function alertOptions(title: string, message: string | undefined, buttons: readonly AppDialogButton[], options?: DialogOptions): DialogBase {
  return {
    id: ++nextId,
    title,
    message,
    buttons: buttons.length ? buttons : [{}],
    canDismiss: options?.cancelable ?? buttons.some((button) => button.style === 'cancel'),
    onDismiss: options?.onDismiss,
  };
}

export function showAppAlert(title: string, message?: string, buttons: readonly AppDialogButton[] = [], options?: DialogOptions) {
  enqueue({ ...alertOptions(title, message, buttons, options), kind: 'alert' });
}

export function showAppPrompt(
  title: string,
  message?: string,
  callbackOrButtons: ((text: string) => void) | readonly AppDialogButton[] = [],
  { defaultValue = '', keyboardType = 'default' }: { defaultValue?: string; keyboardType?: KeyboardTypeOptions } = {},
) {
  const buttons = typeof callbackOrButtons === 'function'
    ? [{ style: 'cancel' as const }, { onPress: (text?: string) => callbackOrButtons(text ?? '') }]
    : callbackOrButtons;
  enqueue({ ...alertOptions(title, message, buttons), kind: 'prompt', defaultValue, keyboardType });
}

export function showAppMenu(options: MenuOptions, callback: (index: number) => void) {
  if (options.options.length === 0) return;
  const marked = options.destructiveButtonIndex;
  const destructive = typeof marked === 'number' ? [marked] : marked;
  const buttons = options.options.map((text, index): Button => ({
    text,
    style: index === options.cancelButtonIndex ? 'cancel' : destructive?.includes(index) ? 'destructive' : 'default',
    disabled: options.disabledButtonIndices?.includes(index),
    onPress: () => callback(index),
  }));
  enqueue({ id: ++nextId, kind: 'menu', title: options.title, message: options.message, buttons, canDismiss: true });
}

export function chooseAppDialog(id: number, index: number, text?: string) {
  const dialog = getAppDialog();
  const button = dialog?.buttons[index];
  if (dialog?.id !== id || !button || button.disabled) return;
  queue.shift();
  notify();
  button.onPress?.(dialog.kind === 'prompt' ? text ?? dialog.defaultValue : undefined);
}

export function dismissAppDialog(id: number) {
  const dialog = getAppDialog();
  if (dialog?.id !== id || !dialog.canDismiss) return;
  const cancel = dialog.buttons.find((button) => button.style === 'cancel' && !button.disabled);
  queue.shift();
  notify();
  if (dialog.onDismiss) dialog.onDismiss();
  else cancel?.onPress?.();
}
