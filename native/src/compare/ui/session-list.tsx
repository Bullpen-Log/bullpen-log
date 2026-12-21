import { Stack } from 'expo-router';
import { useDeferredValue, useEffect, useEffectEvent, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecentEntry } from '~/compare/doc';
import { compareStorage, useCompareStore } from '~/compare/store';
import { IconBtn } from '~/compare/ui/workspace-parts';
import { READABLE } from '~/lib/layout';
import { CONTROL, RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { DOCK_CLEARANCE } from '~/coach/dock-model';
import { useCoachDockSlot } from '~/coach/dock-store';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';

function SessionCard({ entry, onOpen }: { entry: RecentEntry; onOpen: () => void }) {
  const c = usePalette();
  const labels = Array.isArray(entry.labels) ? entry.labels.slice(0, 2) : [];
  const updated = new Date(entry.updatedAt);
  const date = Number.isFinite(updated.getTime())
    ? updated.toLocaleString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : null;
  return (
    <Press accessibilityRole="button" accessibilityLabel={[entry.title, ...labels.map((label, i) => `${i === 0 ? 'A' : 'B'} ${label}`), date].filter(Boolean).join(', ')}
      accessibilityHint="저장한 비교를 열어요" onPress={onOpen} style={[st.card, { backgroundColor: c.card, boxShadow: c.float, borderColor: c.line }]}>
      <View style={[st.icon, { backgroundColor: c.chip }]}>
        <Icon name="film" color={c.ink} size={20} />
      </View>
      <View style={st.details}>
        <Text numberOfLines={2} style={[TYPE.card, { color: c.ink }]}>{entry.title}</Text>
        {labels.map((label, i) => (
          <View key={i} style={st.source}>
            <Text style={[TYPE.sub, { color: c.link }]}>{i === 0 ? 'A' : 'B'}</Text>
            <Text numberOfLines={1} style={[TYPE.sub, { color: c.ink, flex: 1 }]}>{label}</Text>
          </View>
        ))}
        {date && <Text style={[TYPE.sub, { color: c.muted }]}>{date}</Text>}
      </View>
      <Icon name="chevron-right" color={c.muted} size={18} />
    </Press>
  );
}

export function CompareSessions({ onNew, onOpen, onBack, onEmpty }: { onNew: () => void; onOpen: (id: string) => void; onBack: () => void; onEmpty?: () => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { owner, version } = useCompareStore();
  const [entries, setEntries] = useState<RecentEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [text, setText] = useState('');
  const query = useDeferredValue(text).trim().toLocaleLowerCase();
  /* 저장한 비교가 하나도 없으면 목록 대신 고르기로(부르는 쪽이 원할 때) */
  const empty = useEffectEvent(() => (onEmpty ? (onEmpty(), true) : false));
  useEffect(() => {
    const storage = compareStorage();
    if (!owner || !storage) return;
    let alive = true;
    void storage.recent(Infinity).then((result) => {
      if (!alive) return;
      if (!result.length && empty()) return;
      setEntries(result);
      setFailed(false);
    }, () => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [owner, version, retry]);
  /* AI 코치 하단 버튼 — 기본 자리(왼쪽 아래). 목록 끝 줄이 그 밑에 깔리지 않게 그만큼 더 비운다 */
  const dockReserve = useCoachDockSlot(null);
  const found = query ? entries?.filter(entry =>
    [entry.title, ...(Array.isArray(entry.labels) ? entry.labels : [])].some(label => typeof label === 'string' && label.toLocaleLowerCase().includes(query))
  ) : entries;

  return (
    <View style={[st.screen, { backgroundColor: c.page, paddingTop: inset.top, paddingLeft: inset.left, paddingRight: inset.right }]}>
      <Stack.Screen options={{ gestureEnabled: true }} />
      <View style={[READABLE, st.content]}>
        <View style={st.header}>
          <IconBtn icon="back" label="뒤로" onPress={onBack} />
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[TYPE.section, st.title, { color: c.ink }]}>영상 비교</Text>
          <View style={{ width: CONTROL.icon }} />
        </View>
        <ActionButton label="새 비교 세션" icon="plus" onPress={onNew} disabled={!owner} />
        {!!entries?.length && (
          <View style={[st.search, { backgroundColor: c.card, borderColor: c.line }]}>
            <Icon name="search" size={18} color={c.muted} />
            <TextInput accessibilityLabel="비교 세션 찾기" placeholder="세션 이름 · 영상 찾기" placeholderTextColor={c.muted}
              value={text} onChangeText={setText} returnKeyType="search" style={[st.input, { color: c.ink }]} />
          </View>
        )}
        {failed ? (
          <View style={st.empty}>
            <Text style={[TYPE.body, { color: c.muted }]}>세션을 불러오지 못했어요.</Text>
            <ActionButton label="다시 시도" tone="secondary" compact onPress={() => setRetry(n => n + 1)} />
          </View>
        ) : entries ? (
          <FlatList style={st.screen} data={found ?? []} keyExtractor={entry => entry.id}
            contentContainerStyle={[st.list, { paddingBottom: inset.bottom + SPACE.side + (dockReserve ? DOCK_CLEARANCE : 0) }]} keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => <SessionCard entry={item} onOpen={() => onOpen(item.id)} />}
            ListEmptyComponent={
              <View style={st.empty}>
                <Text style={[TYPE.body, { color: c.muted, textAlign: 'center' }]}>
                  {query ? '검색에 맞는 세션이 없어요.' : '두 영상을 골라 첫 비교를 만들어 보세요.'}
                </Text>
              </View>
            } />
        ) : <ActivityIndicator style={st.empty} color={c.muted} accessibilityLabel="비교 세션 불러오는 중" />}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, gap: SPACE.gap, paddingHorizontal: SPACE.side },
  header: { flexDirection: 'row', alignItems: 'center', gap: CONTROL.gap },
  title: { flex: 1, textAlign: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: CONTROL.gap, paddingHorizontal: 12, borderRadius: RADIUS.inset, borderWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: CONTROL.compact, paddingVertical: 6, fontSize: 16 },
  list: { gap: SPACE.gap },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: SPACE.pad, borderRadius: RADIUS.card, borderWidth: StyleSheet.hairlineWidth },
  icon: { width: CONTROL.icon, height: CONTROL.icon, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center' },
  details: { flex: 1, gap: 4 },
  source: { flexDirection: 'row', alignItems: 'center', gap: CONTROL.gap },
  empty: { alignItems: 'center', gap: CONTROL.gap, paddingVertical: SPACE.section },
});
