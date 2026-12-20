import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, KeyboardAvoidingView, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CoachMemoryView, loadCoachMemory } from '@/app/actions/coach-memory';
import { useAppCoachLocale } from '~/lib/app-language';
import { READABLE } from '~/lib/layout';
import { TYPE, usePalette, withAlpha } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { toast } from '~/shell/toast';
import { CoachGlassButton } from './coach-glass';
import { CoachMark } from './coach-mark';
import { coachRpc } from './coach-rpc';
import { coachCopy } from './i18n';
import { canSaveEdit, localDay, memoryViewOf } from './memory-model';
import { dateKeyLabel } from './notify-model';

/**
 * 코치가 기억하는 것(COACH-V2-5000-R2) — 켜고 끄기, 저장한 글을 하나씩 고치거나 지우기, 모두 지우기, 최근 바뀐 때. 코치 설정에서 열고 주소로는
 * app/coach-memory.tsx. 지우기는 한 번 더 묻고 어디까지 지우는지 알린다. 저장은 한 번에 하나, 서버가 돌려준 값을 그린다.
 */
type Result = Awaited<ReturnType<typeof loadCoachMemory>>;
type Ask = { kind: 'delete'; id: string; revision: number; text: string } | { kind: 'clear' };

export function CoachMemorySettings({ embedded = false, back, onBack }: { embedded?: boolean; back: 'back' | 'close'; onBack: () => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const t = coachCopy(useAppCoachLocale());
  const labels = t.memoryPeriod;
  const [view, setView] = useState<CoachMemoryView | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id: string; revision: number; before: string; draft: string } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const askTitle = useRef<ComponentRef<typeof View>>(null);
  const focused = useIsFocused();

  useEffect(() => {
    if (!focused) return;
    let current = true;
    void coachRpc<Result>('coach-memory.loadCoachMemory').then(
      (r) => {
        if (!current) return;
        const v = r.ok ? memoryViewOf(r.view) : null;
        setView(v);
        setFailed(!v);
      },
      () => current && setFailed(true)
    );
    return () => {
      current = false;
    };
  }, [focused, attempt]);
  useEffect(() => {
    if (!ask) return;
    const timer = setTimeout(() => askTitle.current && AccessibilityInfo.sendAccessibilityEvent?.(askTitle.current, 'focus'), 120);
    return () => clearTimeout(timer);
  }, [ask]);

  async function run(action: string, arg: unknown, said: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const r = await coachRpc<Result & { view?: CoachMemoryView }>(action, ...(arg === undefined ? [] : [arg]));
      const next = memoryViewOf(r.view);
      if (next) setView(next);
      if (r.ok && next) {
        setEdit(null);
        setAsk(null);
        AccessibilityInfo.announceForAccessibility(said);
        toast(said);
      } else {
        const why = r.ok ? t.memoryFailed : r.error || t.memoryFailed;
        setAsk(null);
        setProblem(why);
        AccessibilityInfo.announceForAccessibility(why);
      }
    } catch {
      setProblem(t.memoryFailed);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const card = [st.card, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }];

  let body: ReactNode = null;
  if (view && ask)
    body = (
      <View style={[st.card, { backgroundColor: c.warnBg, borderColor: c.warnLine }]}>
        <View ref={askTitle} accessible accessibilityRole="header">
          <Text style={[TYPE.card, { color: c.ink }]}>{ask.kind === 'clear' ? t.memoryClearTitle : t.memoryDeleteTitle}</Text>
        </View>
        {ask.kind === 'delete' && <Text style={[TYPE.body, { color: c.ink }]}>{ask.text}</Text>}
        <Text style={[TYPE.body, { color: c.ink }]}>{t.memoryDeleteBody}</Text>
        <View style={st.actions}>
          <ActionButton compact tone="secondary" label={t.cancel} disabled={busy} onPress={() => setAsk(null)} />
          <ActionButton compact label={ask.kind === 'clear' ? t.memoryClearAll : t.memoryDelete} busy={busy} style={{ backgroundColor: c.danger }}
            onPress={() => void (ask.kind === 'clear' ? run('coach-memory.clearCoachMemory', undefined, t.memoryDeleted) : run('coach-memory.deleteCoachMemory', { id: ask.id, revision: ask.revision }, t.memoryDeleted))} />
        </View>
      </View>
    );
  else if (view)
    body = (
      <>
        <View style={card}>
          <View style={st.row}>
            <View style={st.grow}>
              <Text style={[TYPE.body, { color: c.ink }]}>{t.memorySwitch}</Text>
              <Text style={[TYPE.sub, { color: c.muted }]}>{t.memorySwitchSub}</Text>
            </View>
            <Switch disabled={busy} accessibilityLabel={t.memorySwitch} accessibilityHint={t.memorySwitchSub} value={view.on} trackColor={{ true: c.action }}
              onValueChange={(on) => void run('coach-memory.setCoachMemoryOn', on, on ? t.memoryOnDone : t.memoryOffDone)} />
          </View>
        </View>
        {!view.on && view.items.length > 0 && <Text style={[TYPE.sub, { color: c.muted }]}>{t.memoryOffNote}</Text>}
        <View style={st.section}>
          <View style={st.row}>
            <Text accessibilityRole="header" style={[TYPE.card, st.grow, { color: c.muted }]}>
              {t.memoryTitle}
            </Text>
            <Text style={[TYPE.sub, { color: c.muted }]}>{t.memoryCount(view.items.length, view.max)}</Text>
          </View>
          {!view.items.length && <Text style={[TYPE.body, { color: c.muted }]}>{view.on ? t.memoryEmptyOn : t.memoryEmptyOff}</Text>}
          {view.items.map((m) => {
            const day = localDay(m.confirmedAt);
            const editing = edit?.id === m.id ? edit : null;
            return (
              <View key={m.id} style={card}>
                {editing ? (
                  <TextInput autoFocus multiline maxLength={120} accessibilityLabel={t.memoryInputA11y} value={editing.draft} onChangeText={(draft) => setEdit({ ...editing, draft })}
                    style={[TYPE.body, st.input, { color: c.ink, borderColor: c.line, backgroundColor: c.page }]} />
                ) : (
                  <Text style={[TYPE.body, { color: c.ink }]}>{m.text}</Text>
                )}
                <Text style={[TYPE.sub, { color: c.link }]}>{labels[m.preference ? 0 : 1]} · {m.until ? m.until + labels[3] : labels[2]}</Text>
                {day ? <Text style={[TYPE.sub, { color: c.muted }]}>{t.memoryConfirmed(dateKeyLabel(t, day))}</Text> : null}
                <View style={st.actions}>
                  {editing ? (
                    <>
                      <ActionButton compact tone="secondary" label={t.cancel} disabled={busy} onPress={() => setEdit(null)} />
                      <ActionButton compact label={t.memorySave} busy={busy} disabled={busy || !canSaveEdit(editing.before, editing.draft)}
                        onPress={() => void run('coach-memory.editCoachMemory', { id: editing.id, revision: editing.revision, text: editing.draft }, t.memorySaved)} />
                    </>
                  ) : (
                    <>
                      {view.on && (
                        <ActionButton compact tone="secondary" label={t.memoryEdit} a11yLabel={t.memoryEditA11y(m.text)} disabled={busy}
                          onPress={() => setEdit({ id: m.id, revision: m.revision, before: m.text, draft: m.text })} />
                      )}
                      <ActionButton compact tone="secondary" label={t.memoryDelete} a11yLabel={t.memoryDeleteA11y(m.text)} disabled={busy}
                        onPress={() => setAsk({ kind: 'delete', id: m.id, revision: m.revision, text: m.text })} />
                    </>
                  )}
                </View>
              </View>
            );
          })}
          {view.items.length > 1 && <ActionButton compact tone="secondary" label={t.memoryClearAll} disabled={busy} onPress={() => setAsk({ kind: 'clear' })} />}
        </View>
        {view.log.length > 0 && (
          <View style={st.section}>
            <Text accessibilityRole="header" style={[TYPE.card, { color: c.muted }]}>
              {t.memoryLogHeading}
            </Text>
            {view.log.map((e) => (
              <Text key={e.id} style={[TYPE.sub, { color: c.muted }]}>
                {`${dateKeyLabel(t, localDay(e.at))} · ${t.memoryOp[e.op]}`}
              </Text>
            ))}
          </View>
        )}
      </>
    );

  return (
    <KeyboardAvoidingView behavior="padding" style={[st.screen, { backgroundColor: c.page, paddingLeft: inset.left, paddingRight: inset.right }]}>
      <View style={[st.header, { paddingTop: embedded ? 23 : 12 }]}>
        <CoachGlassButton c={c} icon={back === 'back' ? 'chevron-left' : 'x'} label={back === 'back' ? t.settingsBack : t.close} disabled={busy} onPress={onBack} />
        <Text accessibilityRole="header" style={[TYPE.card, st.heading, { color: c.ink }]}>
          {t.memoryTitle}
        </Text>
        <View style={st.brand}>
          <CoachMark size={24} />
        </View>
      </View>
      <ScrollView key={ask?.kind ?? 'list'} keyboardShouldPersistTaps="handled" contentContainerStyle={[st.body, READABLE, { paddingBottom: inset.bottom + 20 }]}>
        {!view && !failed && <ActivityIndicator color={c.action} />}
        {failed && (
          <View style={st.section}>
            <Text style={[TYPE.body, { color: c.ink }]}>{t.memoryLoadFailed}</Text>
            <ActionButton compact tone="secondary" label={t.recheck} onPress={() => { setFailed(false); setAttempt((x) => x + 1); }} />
          </View>
        )}
        {problem ? (
          <View style={[st.card, { backgroundColor: c.warnBg, borderColor: c.warnLine }]} accessibilityLiveRegion="polite">
            <Text style={[TYPE.body, { color: c.danger }]}>{problem}</Text>
          </View>
        ) : null}
        {body}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 16, gap: 9 },
  heading: { flex: 1, textAlign: 'center' },
  brand: { width: 44, alignItems: 'center' },
  body: { padding: 18, paddingTop: 26, gap: 24 },
  section: { gap: 10 },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 10, minHeight: 64, textAlignVertical: 'top' },
});
