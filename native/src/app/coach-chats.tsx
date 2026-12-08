import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { loadCoachThreads } from '@/app/actions/coach-chat';
import { coachOwnerKey, coachRpc } from '~/coach/coach-rpc';
import { TYPE, usePalette, type Palette } from '~/lib/ui';
import { SheetHead } from '~/home/sheet-head';
import { dropCoachThread } from '~/coach/chat-cache';
import { dockShellNow } from '~/coach/dock-store';
import { confirmDeleteThread, promptRename } from '~/coach/thread-actions';
import { useThreadStore } from '~/coach/thread-store';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';

type List = Extract<Awaited<ReturnType<typeof loadCoachThreads>>, { ok: true }>;
type Row = List['threads'][number];

/** 마지막 활동 — 오늘 14:20 · 어제 · 12월 5일(이 기기 시간대) */
function activityLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return `오늘 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (diff === 1) return '어제';
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/**
 * 코치 대화 목록(2026-12-07 대화 여러 개, 설계 5-5) — 코치 창 위에 뜨는 시트. 최근 활동 순, 제목으로 찾기, 열린 대화 표시, 안 읽은 점.
 * 줄을 고르면 그 대화로 돌아가고, [⋯] · 길게 누르면 이름 바꾸기 · 이 대화 지우기. 최근 30일 대화만 서버에 남는다.
 */
export default function CoachChatsScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const owner = coachOwnerKey(dockShellNow().owner ?? '');
  const store = useThreadStore(owner);
  const [list, setList] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(() => {
    coachRpc<Awaited<ReturnType<typeof loadCoachThreads>>>('coach-chat.loadCoachThreads').then(
      (r) => {
        if (r.ok) {
          setError(null);
          setList(r.threads);
        } else setError(r.error);
      },
      () => setError('신호가 약해 대화 목록을 불러오지 못했어요.')
    );
  }, []);
  useFocusEffect(load);

  const open = store.open();
  const q = query.trim().toLocaleLowerCase();
  const shown = (list ?? []).filter((t) => !q || t.title.toLocaleLowerCase().includes(q));

  /* 보내지 않은 글이 있는 새 대화에서 떠나면 그 글은 다시 찾을 길이 없다(목록에 없다) — 먼저 묻는다 */
  const leaveDraft = (then: () => void) => {
    const cur = store.open();
    if (!cur || !store.isBusyDraft(cur)) return then();
    Alert.alert('보내지 않은 글이 있어요', '다른 대화로 가면 쓰던 글은 사라져요.', [
      { text: '머무르기', style: 'cancel' },
      {
        text: '떠나기',
        style: 'destructive',
        onPress: () => {
          store.forget(cur);
          then();
        },
      },
    ]);
  };
  const pick = (id: string) =>
    leaveDraft(() => {
      store.markSaved(id);
      store.setOpen(id);
      router.back();
    });
  const startNew = () =>
    leaveDraft(() => {
      store.newDraft();
      router.back();
    });
  const menu = (t: Row) =>
    ActionSheetIOS.showActionSheetWithOptions(
      { title: t.title, options: ['이름 바꾸기', '이 대화 지우기', '취소'], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
      (i) => {
        if (i === 0)
          void promptRename(t.id, t.title).then((title) => {
            if (title) setList((cur) => cur?.map((x) => (x.id === t.id ? { ...x, title } : x)) ?? cur);
          });
        if (i === 1)
          void confirmDeleteThread(t.id).then((done) => {
            if (!done) return;
            dropCoachThread(owner, t.id);
            /* 열린 대화를 지웠으면 코치 창은 새 초안으로(저장소가 알린다) */
            store.forget(t.id);
            setList((cur) => cur?.filter((x) => x.id !== t.id) ?? cur);
            toast('대화를 지웠어요');
          });
      }
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingLeft: inset.left, paddingRight: inset.right }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 12 }}>
        <SheetHead c={c} title="대화" />
        <View style={[st.search, { backgroundColor: c.card, borderColor: c.line }]}>
          <Icon name="search" size={17} color={c.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="제목으로 찾기"
            placeholderTextColor={c.muted}
            accessibilityLabel="제목으로 찾기"
            returnKeyType="search"
            clearButtonMode="while-editing"
            style={[st.searchInput, { color: c.ink }]}
          />
        </View>
        <ActionButton label="새 대화" icon="pencil" onPress={startNew} />
      </View>
      {!list && !error ? <ActivityIndicator color={c.action} style={{ marginTop: 24 }} /> : null}
      {error ? (
        <View style={{ padding: 16, gap: 10 }}>
          <Text style={[TYPE.body, { color: c.danger }]}>{error}</Text>
          <ActionButton label="다시 확인" compact tone="secondary" onPress={() => { setError(null); load(); }} />
        </View>
      ) : null}
      {list ? (
        <FlatList
          data={shown}
          keyExtractor={(t) => t.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 12, paddingBottom: inset.bottom + 24 }}
          ListEmptyComponent={
            <Text style={[TYPE.body, { color: c.muted, paddingHorizontal: 8, paddingVertical: 16 }]}>{q ? '찾는 제목의 대화가 없어요.' : '아직 대화가 없어요.'}</Text>
          }
          ListFooterComponent={<Text style={[TYPE.sub, { color: c.muted, paddingHorizontal: 8, paddingTop: 16 }]}>최근 30일 대화만 남아요.</Text>}
          renderItem={({ item }) => (
            <ThreadRow c={c} t={item} open={item.id === open} unread={item.unread > 0 || store.unread(item.id)} onPress={() => pick(item.id)} onMenu={() => menu(item)} />
          )}
        />
      ) : null}
    </View>
  );
}

function ThreadRow({ c, t, open, unread, onPress, onMenu }: { c: Palette; t: Row; open: boolean; unread: boolean; onPress: () => void; onMenu: () => void }) {
  const when = activityLabel(t.lastActiveAt);
  return (
    <View style={[st.row, open ? { backgroundColor: c.skyTint } : null]}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${t.title}, ${when}${unread ? ', 새 답' : ''}${t.record ? ', 기록 대화' : ''}`}
        accessibilityState={{ selected: open }}
        accessibilityHint="이 대화를 열어요. 길게 누르면 이름 바꾸기 · 지우기"
        onPress={onPress}
        onLongPress={onMenu}
        style={st.rowMain}
      >
        <View style={[st.dot, { backgroundColor: unread ? c.action : 'transparent' }]} />
        {/* 제목은 두 줄까지 — 긴 제목도 무슨 대화인지 읽히게. 때 · 기록 대화는 그 밑 한 줄 */}
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={2} ellipsizeMode="tail" style={[TYPE.body, { color: c.ink, fontWeight: open || unread ? '700' : '500' }]}>
            {t.title}
          </Text>
          <Text numberOfLines={1} style={[TYPE.sub, { color: c.muted }]}>
            {t.record ? `${when} · 기록 대화` : when}
          </Text>
        </View>
      </Press>
      <Press accessibilityRole="button" accessibilityLabel={`${t.title} 메뉴`} onPress={onMenu} style={st.more}>
        <Icon name="ellipsis" size={18} color={c.muted} />
      </Press>
    </View>
  );
}

const st = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12 },
  searchInput: { flex: 1, minHeight: 44, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, marginBottom: 2 },
  rowMain: { flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 8, paddingRight: 4, paddingVertical: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
