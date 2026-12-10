import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GUIDE_A11Y, GUIDE_LABELS, GUIDE_MESSAGES } from '@/lib/workout/guide/copy';
import { guideKeyString, type GuideHiddenItem } from '@/lib/workout/guide/contract';
import { Bar } from '~/community/parts';
import { READABLE } from '~/lib/layout';
import { SPACE, TYPE, usePalette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { toast } from '~/shell/toast';
import { useDockBottom } from '~/coach/dock-room';
import { subscribeOutboxOwner } from '~/workout/outbox';
import { guideGate, useGuideHost } from '~/workout/guide/use-guide';

/**
 * 가이드 다시 보기(FIRST-EXERCISE-GUIDE r1) — '다시 보지 않기'로 숨긴 운동 · 드릴의 가이드. [가이드 보기]는 숨김을 그대로 두고 보기만 한다(운동을
 * 시작하지 않는다). [다시 자동 표시]는 숨김을 풀고 다음 한 번 자동으로 다시 띄운다(이미 해 본 운동이어도). 같은 줄을 다시 눌러도(신호가 끊겨 다시
 * 보내도) 같은 요청 번호라 한 번만 풀린다.
 */
type ListState = { kind: 'loading' } | { kind: 'failed'; message: string } | { kind: 'ready'; items: GuideHiddenItem[] };

export default function TrainingGuidesScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const dockPad = useDockBottom(inset.bottom + 32);
  const host = useGuideHost();
  const [list, setList] = useState<ListState>({ kind: 'loading' });
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const requests = useRef(new Map<string, string>());
  const openers = useRef(new Map<string, ComponentRef<typeof View> | null>());

  useEffect(() => {
    let live = true;
    void guideGate()
      .loadHidden()
      .then((r) => {
        if (!live) return;
        if (r.ok) setList({ kind: 'ready', items: r.items });
        else setList({ kind: 'failed', message: r.error === 'unavailable' ? GUIDE_MESSAGES.storeUnavailable : GUIDE_MESSAGES.listFailed });
      });
    return () => {
      live = false;
    };
  }, [tries]);
  /* 계정이 바뀌면 앞 계정의 목록 · 요청 번호를 버리고 다시 읽는다 */
  useEffect(
    () =>
      subscribeOutboxOwner(() => {
        requests.current.clear();
        setErrors({});
        setList({ kind: 'loading' });
        setTries((n) => n + 1);
      }),
    []
  );

  const rearm = async (h: GuideHiddenItem) => {
    const k = guideKeyString(h.key);
    if (busy[k]) return;
    setBusy((b) => ({ ...b, [k]: true }));
    setErrors((e) => ({ ...e, [k]: '' }));
    const r = await guideGate().rearm(h.key, requests.current.has(k) ? { requestId: requests.current.get(k)! } : undefined);
    requests.current.set(k, r.requestId);
    setBusy((b) => ({ ...b, [k]: false }));
    if (r.ok && r.hidden) {
      /* 재전송한 다시 표시가 그 사이 다른 기기의 숨김에 졌다 — 저장됐다고 하지 않고 목록을 다시 읽는다 */
      requests.current.delete(k);
      toast(GUIDE_MESSAGES.hiddenElsewhere);
      setTries((n) => n + 1);
      return;
    }
    if (r.ok) {
      requests.current.delete(k);
      toast(GUIDE_MESSAGES.rearmSaved);
      setList((cur) => (cur.kind === 'ready' ? { kind: 'ready', items: cur.items.filter((x) => guideKeyString(x.key) !== k) } : cur));
      return;
    }
    /* 저장되지 않았으면 저장됐다고 하지 않는다 — 목록에 그대로 두고 다시 시도하게 */
    setErrors((e) => ({ ...e, [k]: r.error === 'offline' ? GUIDE_MESSAGES.saveOffline : r.error === 'unavailable' ? GUIDE_MESSAGES.storeUnavailable : GUIDE_MESSAGES.saveFailed }));
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Bar back="트레이닝 설정" title={GUIDE_LABELS.settingsTitle} c={c} />
      <ScrollView contentContainerStyle={[st.content, { paddingBottom: dockPad }, READABLE]}>
        <Text style={[TYPE.body, { color: c.muted }]}>{GUIDE_LABELS.settingsHint}</Text>
        {list.kind === 'loading' ? (
          <View accessible accessibilityLabel={GUIDE_LABELS.settingsLoading} style={{ paddingVertical: 32 }}>
            <ActivityIndicator />
          </View>
        ) : list.kind === 'failed' ? (
          <View style={[st.card, { backgroundColor: c.card }]}>
            <Text accessibilityRole="alert" style={[TYPE.body, { color: c.danger }]}>
              {list.message}
            </Text>
            <ActionButton
              label={GUIDE_LABELS.retry}
              tone="secondary"
              compact
              onPress={() => {
                setList({ kind: 'loading' });
                setTries((n) => n + 1);
              }}
            />
          </View>
        ) : list.items.length === 0 ? (
          <View style={[st.card, { backgroundColor: c.card }]}>
            <Text style={[TYPE.body, { color: c.muted }]}>{GUIDE_LABELS.settingsEmpty}</Text>
          </View>
        ) : (
          list.items.map((h) => {
            const k = guideKeyString(h.key);
            const err = errors[k];
            return (
              <View key={k} style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
                <View style={{ gap: 2 }}>
                  <Text style={[TYPE.sub, { color: c.muted }]}>{h.key.kind === 'drill' ? GUIDE_LABELS.kindDrill : GUIDE_LABELS.kindExercise}</Text>
                  <Text style={[TYPE.card, { color: c.ink }]}>{h.item.title}</Text>
                </View>
                <View style={st.actions}>
                  <View
                    ref={(v) => {
                      openers.current.set(k, v);
                    }}
                    style={{ flex: 1 }}
                  >
                    <ActionButton
                      label={GUIDE_LABELS.open}
                      tone="secondary"
                      compact
                      onPress={() =>
                        host.open({
                          item: h.item,
                          mode: 'preview',
                          canStart: false,
                          opener: { current: openers.current.get(k) ?? null },
                        })
                      }
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <ActionButton label={err ? GUIDE_LABELS.retry : GUIDE_LABELS.rearm} compact busy={!!busy[k]} onPress={() => void rearm(h)} />
                  </View>
                </View>
                <Text style={[TYPE.sub, { color: c.muted }]}>{GUIDE_A11Y.rearmHint}</Text>
                {err ? (
                  <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[TYPE.sub, { color: c.danger }]}>
                    {err}
                  </Text>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
      {host.element}
    </View>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: SPACE.side, paddingTop: SPACE.pad, gap: SPACE.gap },
  card: { borderRadius: 17, padding: 15, gap: 10 },
  actions: { flexDirection: 'row', gap: 8 },
});
