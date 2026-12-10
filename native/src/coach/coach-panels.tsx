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
import Animated, { Easing, FadeIn, runOnJS, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useAppCoachLocale } from '~/lib/app-language';
import { TYPE, usePalette, withAlpha } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { CoachGlassButton } from './coach-glass';
import { CoachOverlay } from './coach-overlay';
import { DRAWER_MOTION } from './drawer-model';
import { coachCopy } from './i18n';

type Choice = { label: string; icon: IconName; run: () => void; danger?: boolean };
type Menu = { kind: 'menu'; title: string; choices: Choice[]; onDismiss?: () => void };
type Panel =
  | Menu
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
export function CoachPanels({ children, embedded = false }: { children: ReactNode; embedded?: boolean }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [closing, setClosing] = useState(false);
  const current = useRef<Panel | null>(null);
  const busy = useRef(false);
  const dismissing = useRef(false);
  const reduced = useReducedMotion();
  const c = usePalette();
  const progress = useSharedValue(0);
  const present = useCallback((next: Panel | null) => {
    current.current = next;
    dismissing.current = false;
    setClosing(false);
    setPanel(next);
  }, []);
  const finishMenu = useCallback(() => {
    if (!dismissing.current || current.current?.kind !== 'menu') return;
    const onDismiss = current.current.onDismiss;
    present(null);
    if (onDismiss) requestAnimationFrame(onDismiss);
  }, [present]);
  const close = useCallback(() => {
    if (busy.current || dismissing.current) return;
    Keyboard.dismiss();
    if (current.current?.kind !== 'menu') return present(null);
    dismissing.current = true;
    setClosing(true);
    progress.set(withTiming(0, {
      duration: reduced ? DRAWER_MOTION.fadeMs : DRAWER_MOTION.listOutMs,
      easing: Easing.bezier(0.4, 0, 0.6, 1),
    }, (done) => { if (done) runOnJS(finishMenu)(); }));
  }, [finishMenu, present, progress, reduced]);
  const show = useCallback((next: Panel) => {
    Keyboard.dismiss();
    present(next);
    if (next.kind !== 'menu') return;
    progress.set(0);
    progress.set(withTiming(1, {
      duration: reduced ? DRAWER_MOTION.fadeMs : DRAWER_MOTION.listOnlyMs,
      easing: Easing.bezier(0.34, 0.12, 0.22, 1),
    }));
  }, [present, progress, reduced]);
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
        {panel?.kind === 'menu' ? (
          <CoachOverlay c={c} edge="right" progress={progress} closing={closing} reduced={reduced} onClose={close}>
            <ChatMenu key={panel.title} c={c} menu={panel} embedded={embedded} close={close} onChoose={(choice) => {
              if (dismissing.current) return;
              present(null);
              choice.run();
            }} />
          </CoachOverlay>
        ) : panel && (
          <Animated.View
            key={panel.kind}
            entering={reduced ? undefined : FadeIn.duration(140)}
            accessibilityViewIsModal
            onAccessibilityEscape={close}
            style={StyleSheet.absoluteFill}
          >
            {panel.kind === 'page' ? panel.content : (
              <ActionPanel key={panel.title} panel={panel} close={close} lock={(value) => { busy.current = value; }} />
            )}
          </Animated.View>
        )}
      </View>
    </Context.Provider>
  );
}

function ChatMenu({ c, menu, embedded, close, onChoose }: {
  c: ReturnType<typeof usePalette>;
  menu: Menu;
  embedded: boolean;
  close: () => void;
  onChoose: (choice: Choice) => void;
}) {
  const heading = usePanelHeading();
  const t = coachCopy(useAppCoachLocale());
  return (
    <View style={[st.menu, { paddingTop: embedded ? 23 : 12 }]}>
      <View style={st.head}>
        <Text ref={heading} accessibilityRole="header" numberOfLines={2} style={[st.title, { color: c.ink }]}>
          {menu.title}
        </Text>
        <CoachGlassButton c={c} icon="x" label={t.menuClose} onPress={close} />
      </View>
      <ScrollView style={st.menuRows} keyboardShouldPersistTaps="handled" bounces={false}>
        {menu.choices.map((choice) => (
          <Press key={choice.label} accessibilityRole="button" onPress={() => onChoose(choice)} style={st.item}>
            <Icon name={choice.icon} size={19} color={choice.danger ? c.danger : c.ink} />
            <Text style={[TYPE.body, { color: choice.danger ? c.danger : c.ink, flex: 1 }]}>{choice.label}</Text>
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}

function usePanelHeading() {
  const heading = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (heading.current) AccessibilityInfo.sendAccessibilityEvent?.(heading.current, 'focus');
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return heading;
}

function ActionPanel({
  panel,
  close,
  lock,
}: {
  panel: Extract<Panel, { kind: 'form' }>;
  close: () => void;
  lock: (v: boolean) => void;
}) {
  const c = usePalette();
  const t = coachCopy(useAppCoachLocale());
  const [value, setValue] = useState(panel.initial ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const running = useRef(false);
  const heading = usePanelHeading();
  async function submit() {
    if (running.current) return;
    running.current = true;
    lock(true);
    setSaving(true);
    try {
      await panel.apply(value);
      lock(false);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : t.tryAgain);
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
            <CoachGlassButton c={c} icon="x" label={t.menuClose} disabled={saving} onPress={close} />
          </View>
          <Text style={[TYPE.body, { color: c.muted, marginVertical: 6 }]}>{panel.detail}</Text>
          {panel.initial !== undefined && (
            <TextInput
              value={value}
              onChangeText={setValue}
              accessibilityLabel={t.panelNameA11y}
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
              <Text style={[TYPE.body, { color: c.ink }]}>{t.cancel}</Text>
            </Press>
            <Press
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void submit()}
              style={[st.chip, { backgroundColor: panel.danger ? c.danger : c.action }]}
            >
              <Text style={[TYPE.body, { color: c.onAction }]}>{saving ? t.processing : panel.submit}</Text>
            </Press>
          </View>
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
  menu: { width: '84%', maxWidth: 426, maxHeight: '100%', alignSelf: 'flex-end', paddingHorizontal: 16, paddingBottom: 16 },
  menuRows: { flexGrow: 0, marginTop: 10 },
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
