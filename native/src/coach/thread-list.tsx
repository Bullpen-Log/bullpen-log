import { useCallback, useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { ActivityIndicator, FlatList, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import type { loadCoachThreads } from '@/app/actions/coach-chat';
import { TYPE, type Palette } from '~/lib/ui';
import { SheetHead } from '~/home/sheet-head';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';
import { dropCoachThread } from './chat-cache';
import { coachRpc } from './coach-rpc';
import { useThreadActions } from './thread-actions';
import { useCoachPanels } from './coach-panels';
import { DrawerRows } from './drawer-focus';
import { CoachMark } from './coach-mark';
import { CoachGlassButton, CoachGlassFace, GLASS_PAIR_CELL } from './coach-glass';
import { useThreadStore } from './thread-store';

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

export type ThreadListDone = 'pick' | 'new';

/**
 * 코치 대화 목록(2026-12-07 대화 여러 개, 설계 5-5 → 12-09 같은 창 안의 서랍) — 최근 활동 순, 제목으로 찾기, 열린 대화 표시, 안 읽은 점.
 * 줄을 고르면 그 대화로, [⋯] · 길게 누르면 이름 바꾸기 · 이 대화 지우기. 최근 30일 대화만 서버에 남는다.
 * - drawer: 코치 창 안 왼쪽 서랍(app/coach-chat.tsx) — 제목 · 찾기는 위에, '새 대화'는 굴리기와 떨어진 밑에 고정. 찾기는 누를 때만 자판.
 * - sheet: 따로 뜨는 목록 화면(app/coach-chats.tsx) — 예전 모양 그대로.
 * 고르기 · 새 대화는 저장소(thread-store)를 바꾸고 onDone 으로 알린다(부르는 쪽이 서랍 · 화면을 닫는다). 보내지 않은 글이 있는 새 대화에서 떠나면 먼저 묻는다.
 */
export function CoachThreadList({
  c,
  owner,
  variant,
  listWidth,
  onDone,
  onClose,
  bottomInset = 0,
  onSettings,
  onRename,
  titleRef,
}: {
  c: Palette;
  owner: string;
  variant: 'drawer' | 'sheet';
  listWidth?: number;
  onDone: (why: ThreadListDone) => void;
  onClose?: () => void;
  bottomInset?: number;
  /** 서랍이 열릴 때 화면 읽기 초점을 받을 제목 */
  onSettings?: () => void;
  onRename?: (id: string, title: string) => void;
  titleRef?: Ref<ComponentRef<typeof View>>;
}) {
  const store = useThreadStore(owner);
  const panels = useCoachPanels();
  const actions = useThreadActions();
  const [list, setList] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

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
  useEffect(load, [load]);

  const open = store.open();
  const q = query.trim().toLocaleLowerCase();
  /* 메인 대화(2026-12-09)는 늘 맨 위에 고정 — 찾는 중에도 돌아갈 수 있게. 주제 대화는 그 밑에 최근 순 · 찾기 */
  const mainRow = (list ?? []).find((t) => t.main) ?? null;
  const topics = (list ?? []).filter((t) => t !== mainRow && (!q || t.title.toLocaleLowerCase().includes(q)));
  const shown = mainRow ? [mainRow, ...topics] : topics;

  const leaveDraft = (then: () => void) => {
    const cur = store.open();
    if (!cur || !store.isBusyDraft(cur)) return then();
    panels.show({ kind: 'form', title: '보내지 않은 글이 있어요', detail: '다른 대화로 가면 쓰던 글은 사라져요.', submit: '떠나기', danger: true,
      apply: () => { store.forget(cur); then(); } });
  };
  const pick = (id: string) => {
    /* 지금 열린 대화를 다시 고르면 쓰던 글을 묻지 않고 그대로 돌아간다 */
    if (id === store.open()) return onDone('pick');
    leaveDraft(() => {
      store.markSaved(id);
      store.setOpen(id);
      onDone('pick');
    });
  };
  const startNew = () =>
    leaveDraft(() => {
      store.newDraft();
      onDone('new');
    });
  const menu = (t: Row) => panels.show({ kind: 'menu', title: t.title, choices: [
    { label: '이름 바꾸기', icon: 'pencil', run: () => actions.rename(t.id, t.title, (title) => {
      setList(cur => cur?.map(row => row.id === t.id ? { ...row, title } : row) ?? cur);
      onRename?.(t.id, title);
      dropCoachThread(owner, t.id);
    }) },
    { label: '이 대화 지우기', icon: 'trash2', danger: true, run: () => actions.remove(t.id, () => {
      dropCoachThread(owner, t.id);
      store.forget(t.id);
      setList(cur => cur?.filter(row => row.id !== t.id) ?? cur);
      toast('대화를 지웠어요');
    }) },
  ] });

  const drawer = variant === 'drawer';
  const [showLoading, setShowLoading] = useState(!drawer);
  useEffect(() => {
    if (!drawer || list || error) return;
    const timer = setTimeout(() => setShowLoading(true), 300);
    return () => clearTimeout(timer);
  }, [drawer, list, error]);
  const sheetSearch = (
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
  );

  const rows = list ? (
        <FlatList
          style={{ flex: 1, width: drawer ? listWidth : undefined }}
          data={shown}
          keyExtractor={(t) => t.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 8, paddingTop: drawer ? 8 : 12, paddingBottom: drawer ? 12 : bottomInset + 24 }}
          ListEmptyComponent={
            <Text style={[TYPE.body, { color: c.muted, paddingHorizontal: 8, paddingVertical: 16 }]}>{q ? '검색 결과가 없어요.' : '코치와 대화를 시작해보세요!'}</Text>
          }
          ListFooterComponent={
            <>
              {mainRow && q && !topics.length ? <Text style={[TYPE.body, { color: c.muted, paddingHorizontal: 8, paddingVertical: 16 }]}>검색 결과가 없어요.</Text> : null}
              {!drawer && list.length > 0 ? <Text style={[TYPE.sub, { color: c.muted, paddingHorizontal: 8, paddingTop: 16 }]}>최근 30일 대화만 남아요.</Text> : null}
            </>
          }
          renderItem={({ item }) => (
            <ThreadRow
              c={c}
              t={item}
              open={item.id === open}
              unread={item.unread > 0 || store.unread(item.id)}
              compact={drawer}
              pinned={item === mainRow}
              onPress={() => pick(item.id)}
              onMenu={item === mainRow ? undefined : () => menu(item)}
            />
          )}
        />
  ) : null;

  return (
    <View pointerEvents="box-none" style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: drawer ? 23 : 12, gap: 12 }}>
        {drawer ? (
          <DrawerSearch
            c={c}
            query={query}
            setQuery={setQuery}
            open={searchOpen}
            onOpen={() => setSearchOpen(true)}
            titleRef={titleRef}
            onClose={onClose}
            onCloseSearch={() => {
              Keyboard.dismiss();
              setQuery('');
              setSearchOpen(false);
            }}
          />
        ) : (
          <SheetHead c={c} title="대화" onClose={onClose} />
        )}
        {drawer ? null : sheetSearch}
        {drawer ? null : <ActionButton label="새 대화" icon="pencil" onPress={startNew} />}
      </View>
      {showLoading && !list && !error ? <ActivityIndicator color={c.action} style={{ marginTop: 24 }} /> : null}
      {error ? (
        <View style={{ padding: 16, gap: 10 }}>
          <Text style={[TYPE.body, { color: c.danger }]}>{error}</Text>
          <ActionButton label="다시 확인" compact tone="secondary" onPress={() => { setError(null); load(); }} />
        </View>
      ) : null}
      {rows ? (drawer ? <View pointerEvents="box-none" style={{ flex: 1, width: listWidth }}><DrawerRows c={c}>{rows}</DrawerRows></View> : rows) : <View pointerEvents="none" style={{ flex: 1 }} />}
      {/* 서랍 — '새 대화'는 굴리기와 떨어진 밑에 고정 */}
      {drawer ? (
        <View pointerEvents="box-none" style={[st.pinned, { paddingBottom: 12 + bottomInset }]}>
          <Press accessibilityRole="button" accessibilityLabel="새 대화" onPress={startNew} style={[st.newChat, { backgroundColor: c.action }]}>
            <Icon name="pencil" size={16} color={c.onAction} />
            <Text style={[TYPE.body, { color: c.onAction, fontWeight: '700' }]}>새 대화</Text>
          </Press>
          {onSettings && <CoachGlassButton c={c} icon="settings" label="코치 설정" onPress={onSettings} />}
        </View>
      ) : null}
    </View>
  );
}

function DrawerSearch({ c, query, setQuery, open, onOpen, onClose, onCloseSearch, titleRef }: {
  c: Palette;
  query: string;
  setQuery: (query: string) => void;
  open: boolean;
  onOpen: () => void;
  onClose?: () => void;
  onCloseSearch: () => void;
  titleRef?: Ref<ComponentRef<typeof View>>;
}) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const pairWidth = GLASS_PAIR_CELL * 2;
  const [width, setWidth] = useState(pairWidth);
  const reduced = useReducedMotion();
  const reveal = useSharedValue(0);
  const capsule = useAnimatedStyle(() => ({ width: pairWidth + reveal.value * (width - pairWidth) }));
  const title = useAnimatedStyle(() => ({ opacity: 1 - reveal.value }));
  const field = useAnimatedStyle(() => ({ opacity: reveal.value }));
  useEffect(() => {
    reveal.set(withTiming(open ? 1 : 0, { duration: reduced ? 0 : 260, easing: Easing.out(Easing.cubic) }));
    if (!open) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, reduced, reveal]);

  return (
    <View style={st.searchTray} onLayout={(event) => setWidth(Math.max(pairWidth, event.nativeEvent.layout.width))}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, title]} accessibilityElementsHidden={open}>
        <View ref={open ? undefined : titleRef} accessible accessibilityRole="header" accessibilityLabel="대화 목록" style={st.drawerHead}>
          <CoachMark size={22} />
          <Text style={[TYPE.card, { color: c.ink }]} numberOfLines={1}>코치 대화</Text>
        </View>
      </Animated.View>
      <Animated.View style={[st.capsule, capsule]} pointerEvents="box-none">
        <CoachGlassFace c={c} joined />
        {open && (
          <Animated.View style={[st.capsuleRow, field, { width: width - GLASS_PAIR_CELL }]}>
            <View style={st.searchIcon} accessible={false}>
              <Icon name="search" size={18} color={c.ink} />
            </View>
            <TextInput
              ref={input}
              value={query}
              onChangeText={setQuery}
              placeholder="채팅 검색"
              placeholderTextColor={c.muted}
              accessibilityLabel="채팅 검색"
              returnKeyType="search"
              clearButtonMode="while-editing"
              autoCorrect={false}
              style={[st.searchInput, { color: c.ink, paddingRight: 12 }]}
            />
          </Animated.View>
        )}
        {!open && (
          <View style={st.searchTrigger}>
            <CoachGlassButton c={c} joined icon="search" label="채팅 검색" hint="검색창 열기" onPress={onOpen} />
          </View>
        )}
        <View style={st.drawerClose}>
          <CoachGlassButton
            c={c}
            joined
            icon="x"
            label={open ? '검색 닫기' : '목록 닫기'}
            hint={open ? '전체 대화 목록으로 돌아가요' : '대화로 돌아가요'}
            onPress={open ? onCloseSearch : onClose}
          />
        </View>
      </Animated.View>
    </View>
  );
}

/** pinned — 메인 대화(맨 위 고정, 메뉴 없음: 비우기는 대화 화면 [⋯]에서) */
function ThreadRow({ c, t, open, unread, compact, pinned = false, onPress, onMenu }: { c: Palette; t: Row; open: boolean; unread: boolean; compact: boolean; pinned?: boolean; onPress: () => void; onMenu?: () => void }) {
  const when = activityLabel(t.lastActiveAt);
  return (
    <View style={[st.row, open && !compact ? { backgroundColor: c.skyTint } : null, pinned ? [st.pinnedRow, { borderColor: c.line }] : null]}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${t.title}${pinned ? ', 맨 위 고정' : ''}, ${when}${unread ? ', 새 답' : ''}${t.record ? ', 기록 대화' : ''}`}
        accessibilityState={{ selected: open }}
        accessibilityHint={pinned ? '메인 대화를 열어요' : '이 대화를 열어요. 길게 누르면 이름 바꾸기 · 지우기'}
        onPress={onPress}
        onLongPress={onMenu}
        style={[st.rowMain, compact ? st.rowCompact : null]}
      >
        <View style={[st.dot, { backgroundColor: unread ? c.action : 'transparent' }, compact && open && !unread && [st.selectedMark, { backgroundColor: c.link }]]} />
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
      {onMenu ? (
        <Press accessibilityRole="button" accessibilityLabel={`${t.title} 메뉴`} onPress={onMenu} style={st.more}>
          <Icon name="ellipsis" size={18} color={c.muted} />
        </Press>
      ) : (
        <View style={st.more} accessible={false}>
          <Icon name="messages-square" size={17} color={c.link} />
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  drawerHead: { flex: 1, minHeight: GLASS_PAIR_CELL, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 2, paddingRight: GLASS_PAIR_CELL * 2 + 8 },
  searchTray: { minWidth: GLASS_PAIR_CELL * 2, height: GLASS_PAIR_CELL },
  searchTrigger: { position: 'absolute', right: GLASS_PAIR_CELL, top: 0 },
  drawerClose: { position: 'absolute', right: 0, top: 0 },
  capsule: { position: 'absolute', right: 0, top: 0, height: GLASS_PAIR_CELL, overflow: 'hidden', borderRadius: GLASS_PAIR_CELL / 2 },
  capsuleRow: { position: 'absolute', right: GLASS_PAIR_CELL, top: 0, flexDirection: 'row', alignItems: 'center' },
  searchIcon: { width: GLASS_PAIR_CELL, height: GLASS_PAIR_CELL, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, marginBottom: 2 },
  pinnedRow: { borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: 0, marginBottom: 6, paddingBottom: 4 },
  rowMain: { flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 8, paddingRight: 4, paddingVertical: 8 },
  rowCompact: { minHeight: 52, paddingVertical: 6 },
  selectedMark: { width: 3, height: 17, marginHorizontal: 2.5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pinned: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingTop: 10 },
  newChat: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 18, borderRadius: 22 },
});
