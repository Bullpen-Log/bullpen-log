import { useEffect, useRef, useState, useSyncExternalStore, type ElementRef } from 'react';
import {
  AccessibilityInfo, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput,
} from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { useAppCoachLocale } from '~/lib/app-language';
import { CONTROL, RADIUS, TYPE, usePalette } from '~/lib/ui';
import {
  chooseAppDialog, dismissAppDialog, getAppDialog, subscribeAppDialog, type AppDialog,
} from '~/shell/app-dialog';
import { EntryDialog } from '~/shell/entry-dialog';

const LABELS = {
  ko: { ok: '확인', cancel: '취소', menu: '선택 메뉴' },
  en: { ok: 'OK', cancel: 'Cancel', menu: 'Options' },
  ja: { ok: 'OK', cancel: 'キャンセル', menu: '選択メニュー' },
} as const;

export function AppDialogHost() {
  const dialog = useSyncExternalStore(subscribeAppDialog, getAppDialog);
  if (!dialog) return null;
  const dismiss = () => dismissAppDialog(dialog.id);
  const panel = <DialogPanel key={dialog.id} dialog={dialog} dismiss={dismiss} />;
  // The same app window can sit above a screen already presented as a sheet or modal.
  if (Platform.OS === 'ios') {
    return <FullWindowOverlay unstable_accessibilityContainerViewIsModal>{panel}</FullWindowOverlay>;
  }
  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent visible onRequestClose={dismiss}>
      {panel}
    </Modal>
  );
}

function DialogPanel({ dialog, dismiss }: { dialog: AppDialog; dismiss: () => void }) {
  const colors = usePalette();
  const labels = LABELS[useAppCoachLocale()];
  const heading = useRef<ElementRef<typeof Text>>(null);
  const menu = dialog.kind === 'menu';
  const prompt = dialog.kind === 'prompt' ? dialog : null;
  const [text, setText] = useState(prompt?.defaultValue ?? '');

  useEffect(() => {
    if (prompt) return;
    const frame = requestAnimationFrame(() => {
      if (heading.current) AccessibilityInfo.sendAccessibilityEvent?.(heading.current, 'focus');
    });
    return () => cancelAnimationFrame(frame);
  }, [prompt]);

  const buttons = dialog.buttons.map((button, index) => ({ button, index }));
  const choices = buttons.filter(({ button }) => button.style !== 'cancel');
  const cancels = buttons.filter(({ button }) => button.style === 'cancel');
  const destructive = choices.some(({ button }) => button.style === 'destructive');
  const order = menu || destructive ? [...choices, ...cancels] : buttons;
  const actions = order.map(({ button, index }) => ({
    label: button.text || (button.style === 'cancel' ? labels.cancel : labels.ok),
    disabled: button.disabled,
    primary: button.style === 'cancel'
      ? destructive
      : button.style !== 'destructive' && (button.isPreferred || (!menu && !destructive && choices.length === 1)),
    onPress: () => chooseAppDialog(dialog.id, index, text),
  }));
  const title = dialog.title || (menu ? labels.menu : labels.ok);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' && prompt ? 'padding' : undefined} style={StyleSheet.absoluteFill}>
      <EntryDialog
        title={title}
        titleRef={heading}
        message={dialog.message}
        actions={actions}
        stack={menu}
        dismiss={dialog.canDismiss ? dismiss : undefined}
      >
        {prompt ? (
          <TextInput
            accessibilityLabel={dialog.message || title}
            autoFocus
            keyboardType={prompt.keyboardType}
            value={text}
            onChangeText={setText}
            selectionColor={colors.link}
            style={[styles.input, TYPE.reading, { color: colors.ink, borderColor: colors.lineStrong, backgroundColor: colors.card }]}
          />
        ) : null}
      </EntryDialog>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: CONTROL.height, borderWidth: 1, borderRadius: RADIUS.control, paddingHorizontal: 12, paddingVertical: 10 },
});
