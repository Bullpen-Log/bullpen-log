import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { TYPE, usePalette, withAlpha } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';

type Choice = { label: string; icon: IconName; run: () => void; danger?: boolean };
type Panel =
  | { kind: 'menu'; title: string; choices: Choice[] }
  | {
      kind: 'form';
      title: string;
      detail: string;
      submit: string;
      initial?: string;
      danger?: boolean;
      apply: (value: string) => Promise<void> | void;
    }
  | { kind: 'page'; content: ReactNode };

type Panels = { active: boolean; show: (panel: Panel) => void; close: () => void };
const Context = createContext<Panels | null>(null);

export function useCoachPanels(): Panels {
  const panels = useContext(Context);
  if (!panels) throw new Error('CoachPanels is missing');
  return panels;
}

/** Render inside the current sheet so opening a menu cannot replace the chat or its draft. */
export function CoachPanels({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const busy = useRef(false);
  const reduced = useReducedMotion();
  const close = useCallback(() => {
    if (busy.current) return;
    Keyboard.dismiss();
    setPanel(null);
  }, []);
  const show = useCallback((next: Panel) => {
    Keyboard.dismiss();
    setPanel(next);
  }, []);
  return (
    <Context.Provider value={{ active: !!panel, show, close }}>
      <View style={st.fill}>
        <View
          style={st.fill}
          pointerEvents={panel ? 'none' : 'auto'}
          accessibilityElementsHidden={!!panel}
          importantForAccessibility={panel ? 'no-hide-descendants' : 'auto'}
        >
          {children}
        </View>
        {panel && (
          <Animated.View
            key={panel.kind}
            entering={reduced ? undefined : FadeIn.duration(140)}
            accessibilityViewIsModal
            onAccessibilityEscape={close}
            style={StyleSheet.absoluteFill}
          >
            {panel.kind === 'page' ? (
              panel.content
            ) : (
              <ActionPanel
                key={panel.kind + panel.title}
                panel={panel}
                close={close}
                lock={(value) => {
                  busy.current = value;
                }}
              />
            )}
          </Animated.View>
        )}
      </View>
    </Context.Provider>
  );
}

function ActionPanel({
  panel,
  close,
  lock,
}: {
  panel: Exclude<Panel, { kind: 'page' }>;
  close: () => void;
  lock: (v: boolean) => void;
}) {
  const c = usePalette();
  const [value, setValue] = useState(panel.kind === 'form' ? (panel.initial ?? '') : '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const running = useRef(false);
  const heading = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (heading.current) AccessibilityInfo.sendAccessibilityEvent?.(heading.current, 'focus');
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  async function submit() {
    if (panel.kind !== 'form' || running.current) return;
    running.current = true;
    lock(true);
    setSaving(true);
    try {
      await panel.apply(value);
      lock(false);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : '다시 시도해 주세요.');
    } finally {
      running.current = false;
      lock(false);
      setSaving(false);
    }
  }

  return (
    <View style={st.overlay}>
      <Pressable
        accessible={false}
        style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha('#060d18', 0.5) }]}
        onPress={close}
      />
      <View style={[st.card, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={st.pad}>
          <View style={st.head}>
            <Text ref={heading} accessibilityRole="header" style={[st.title, { color: c.ink }]}>
              {panel.title}
            </Text>
            <Press
              accessibilityRole="button"
              accessibilityLabel="메뉴 닫기"
              onPress={close}
              disabled={saving}
              style={st.hit}
            >
              <Icon name="x" size={18} color={c.muted} />
            </Press>
          </View>
          {panel.kind === 'menu' ? (
            panel.choices.map(({ label, icon, run, danger }) => (
              <Press
                key={label}
                accessibilityRole="button"
                onPress={() => {
                  close();
                  run();
                }}
                style={st.item}
              >
                <Icon name={icon} size={18} color={danger ? c.danger : c.link} />
                <Text style={[TYPE.body, { color: danger ? c.danger : c.ink }]}>{label}</Text>
              </Press>
            ))
          ) : (
            <>
              <Text style={[TYPE.body, { color: c.muted, marginVertical: 6 }]}>{panel.detail}</Text>
              {panel.initial !== undefined && (
                <TextInput
                  value={value}
                  onChangeText={setValue}
                  accessibilityLabel="대화 이름"
                  editable={!saving}
                  returnKeyType="done"
                  onSubmitEditing={() => void submit()}
                  style={[st.field, { color: c.ink, borderColor: c.line, backgroundColor: c.page }]}
                />
              )}
              {!!error && (
                <Text accessibilityLiveRegion="polite" style={[TYPE.sub, { color: c.danger }]}>
                  {error}
                </Text>
              )}
              <View style={st.actions}>
                <Press
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={close}
                  style={[st.chip, { backgroundColor: c.chip }]}
                >
                  <Text style={[TYPE.body, { color: c.ink }]}>취소</Text>
                </Press>
                <Press
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => void submit()}
                  style={[st.chip, { backgroundColor: panel.danger ? c.danger : c.action }]}
                >
                  <Text style={[TYPE.body, { color: c.onAction }]}>{saving ? '처리 중…' : panel.submit}</Text>
                </Press>
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  overlay: { flex: 1, alignItems: 'flex-end', paddingHorizontal: 12, paddingTop: 18, paddingBottom: 12 },
  card: {
    width: '100%',
    maxWidth: 320,
    maxHeight: '100%',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    borderCurve: 'continuous',
  },
  pad: { paddingHorizontal: 14, paddingBottom: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
  title: { ...TYPE.card, flex: 1 },
  hit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  item: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
  field: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 10,
    minHeight: 46,
    marginVertical: 6,
    fontSize: 16,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 10 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 16 },
});
