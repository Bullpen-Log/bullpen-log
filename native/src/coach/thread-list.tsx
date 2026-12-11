import { useCallback, useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { ActivityIndicator, FlatList, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import type { loadCoachThreads } from '@/app/actions/coach-chat';
import { useAppCoachLocale } from '~/lib/app-language';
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
import { featuresOf } from './send-state';
import { listRowsOf, useThreadStore } from './thread-store';
import { coachCopy, type CoachCopy } from './i18n';
import { uxCopy, type UxCopy } from './i18n-ux';
import { ThreadSearch, type SearchHit } from './thread-search';

type List = Extract<Awaited<ReturnType<typeof loadCoachThreads>>, { ok: true }>;
type Row = List['threads'][number];
/** 신호 끊김 표시(글은 그릴 때 앱 언어로) — 서버가 준 막힘 글은 그대로 */
const WEAK = '\u0000weak';

/** 마지막 활동 — 오늘 14:20 · 어제 · 12월 5일(이 기기 시간대, 앱 언어의 글) */
function activityLabel(t: CoachCopy, iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return t.listToday(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  if (diff === 1) return t.listYesterday;
  return t.dateShort(d.getMonth() + 1, d.getDate());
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
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const u = uxCopy(locale);
  const [list, setList] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  /* 서버 본문 찾기(searchCoachChats)를 받는 서버인가(R2) — 옛 서버는 없어서 예전처럼 제목만 앱에서 거른다 */
  const [canSearch, setCanSearch] = useState(false);

  const load = useCallback(() => {
    coachRpc<Awaited<ReturnType<typeof loadCoachThreads>>>('coach-chat.loadCoachThreads').then(
      (r) => {
        if (r.ok) {
          setError(null);
          setList(r.threads);
          setCanSearch(featuresOf(r).search);
        } else setError(r.error);
      },
      () => setError(WEAK)
    );
  }, []);
  useEffect(load, [load]);

  const open = store.open();
  const q = query.trim().toLocaleLowerCase();
  /*
   * 메인 대화(2026-12-09)는 늘 맨 위에 고정. 찾는 말이 있으면 서버 찾기(본문 · 제목, coach/thread-search.tsx — UX-135 5)로 바꾸고 목록 제목을 앱에서 거르지 않는다
   * (서버가 못 찾을 때 앱에 남은 옛 제목으로 대신 보이지 않게). 찾지 않을 때는 서버가 준 차례(최근 순)
   */
  const searching = q.length > 0 && canSearch;
  /* 서버 찾기가 없으면(옛 서버) 제목만 앱에서 거른다 */
  const { main: mainRow, rows: shown } = listRowsOf(list, canSearch ? '' : query);
  /* 이어서 쓰기(UX-135 5) — 지금 연 대화가 아닌 가장 최근 초안 하나(제목만, 글은 보이지 않는다) */
  const resume = store.latestDraft(open);
  const resumeRow = resume && !resume.unsaved ? (list?.find((r) => r.id === resume.key) ?? null) : null;
  const resumeTitle = !resume ? null : resume.unsaved ? u.draftNewTitle : resumeRow ? (resumeRow.main ? t.mainTitle : resumeRow.title) : null;
  /*
   * 다른 대화로 옮겨도 쓰던 글은 지우지 않는다(검토 05) — 저장 전 새 대화도 저장소에 남아 '이어서 쓰기'로 돌아온다. 지우기는 그 줄의 따로 된 단추만
   */
  const leaveDraft = (then: () => void) => {
    const cur = store.open();
    if (cur && store.isBusyDraft(cur)) toast(u.draftKept);
    then();
  };
  const discardResume = () => {
    if (!resume) return;
    const k = resume.key;
    panels.show({ kind: 'form', title: u.discardDraftTitle, detail: u.discardDraftBody, submit: u.discardDraft, danger: true,
      apply: () => store.discardDraft(k) });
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
  const openResume = () => {
    if (!resume) return;
    if (resume.key === store.open()) return onDone('pick');
    leaveDraft(() => {
      if (!store.isDraft(resume.key)) store.markSaved(resume.key);
      store.setOpen(resume.key);
      onDone('pick');
    });
  };
  /* 찾은 결과 — 그 대화의 그 마디로 연다(대화 화면이 그 자리를 읽는다) */
  const pickHit = (hit: SearchHit) => {
    if (hit.messageId) store.setJump(hit.threadId, hit.messageId);
    pick(hit.threadId);
  };

  const startNew = () =>
    leaveDraft(() => {
      store.newDraft();
      onDone('new');
    });
  const menu = (target: Row) => panels.show({ kind: 'menu', title: target.title, choices: [
    { label: t.listRename, icon: 'pencil', run: () => actions.rename(target.id, target.title, (title) => {
      setList(cur => cur?.map(row => row.id === target.id ? { ...row, title } : row) ?? cur);
      onRename?.(target.id, title);
      dropCoachThread(owner, target.id);
    }) },
    { label: t.listDelete, icon: 'trash2', danger: true, run: () => actions.remove(target.id, () => {
      dropCoachThread(owner, target.id);
      store.forget(target.id);
      setList(cur => cur?.filter(row => row.id !== target.id) ?? cur);
      toast(t.listDeleted);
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
        placeholder={t.listSearchTitle}
        placeholderTextColor={c.muted}
        accessibilityLabel={t.listSearchTitle}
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
          keyExtractor={(row) => row.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 8, paddingTop: drawer ? 8 : 12, paddingBottom: drawer ? 12 : bottomInset + 24 }}
          ListEmptyComponent={
            <Text style={[TYPE.body, { color: c.muted, paddingHorizontal: 8, paddingVertical: 16 }]}>{q ? t.listNoResults : t.listEmpty}</Text>
          }
          ListHeaderComponent={resume && resumeTitle ? <ResumeDraft c={c} u={u} title={resumeTitle} onPress={openResume} onDiscard={discardResume} /> : undefined}
          ListFooterComponent={
            <>
              {!drawer && list.length > 0 ? <Text style={[TYPE.sub, { color: c.muted, paddingHorizontal: 8, paddingTop: 16 }]}>{t.listKeep30}</Text> : null}
            </>
          }
          renderItem={({ item }) => (
            <ThreadRow
              c={c}
              copy={t}
              row={item}
              open={item.id === open}
              unread={item.unread > 0 || store.unread(item.id)}
              compact={drawer}
              pinned={item === mainRow}
              drafting={store.hasDraft(item.id) ? u.draftingTag : null}
              onPress={() => pick(item.id)}
              onMenu={item === mainRow ? undefined : () => menu(item)}
            />
          )}
        />
  ) : null;
  /* 찾는 중 — 서버 결과만(메인은 결과와 따로 위에 고정) */
  const searchRows = list ? (
    <ThreadSearch
      c={c}
      query={query}
      width={drawer ? listWidth : undefined}
      bottom={drawer ? 0 : bottomInset + 12}
      when={(iso) => activityLabel(t, iso)}
      onPick={pickHit}
      main={
        mainRow ? (
          <ThreadRow c={c} copy={t} row={mainRow} open={mainRow.id === open} unread={mainRow.unread > 0 || store.unread(mainRow.id)} compact={drawer} pinned drafting={store.hasDraft(mainRow.id) ? u.draftingTag : null} onPress={() => pick(mainRow.id)} />
        ) : null
      }
    />
  ) : null;
  const body = searching ? searchRows : rows;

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
          <SheetHead c={c} title={t.listSheetTitle} onClose={onClose} />
        )}
        {drawer ? null : sheetSearch}
        {drawer ? null : <ActionButton label={t.newChat} icon="pencil" onPress={startNew} />}
      </View>
      {showLoading && !list && !error ? <ActivityIndicator color={c.action} style={{ marginTop: 24 }} /> : null}
      {error ? (
        <View style={{ padding: 16, gap: 10 }}>
          <Text style={[TYPE.body, { color: c.danger }]}>{error === WEAK ? t.listLoadFailed : error}</Text>
          <ActionButton label={t.recheck} compact tone="secondary" onPress={() => { setError(null); load(); }} />
        </View>
      ) : null}
      {body ? (drawer ? <View pointerEvents="box-none" style={{ flex: 1, width: listWidth }}><DrawerRows c={c}>{body}</DrawerRows></View> : body) : <View pointerEvents="none" style={{ flex: 1 }} />}
      {/* 서랍 — '새 대화'는 굴리기와 떨어진 밑에 고정 */}
      {drawer ? (
        <View pointerEvents="box-none" style={[st.pinned, { paddingBottom: 12 + bottomInset }]}>
          <Press accessibilityRole="button" accessibilityLabel={t.newChat} onPress={startNew} style={[st.newChat, { backgroundColor: c.action }]}>
            <Icon name="pencil" size={16} color={c.onAction} />
            <Text style={[TYPE.body, { color: c.onAction, fontWeight: '700' }]}>{t.newChat}</Text>
          </Press>
          {onSettings && <CoachGlassButton c={c} icon="settings" label={t.settingsTitle} onPress={onSettings} />}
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
  const t = coachCopy(useAppCoachLocale());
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
        <View ref={open ? undefined : titleRef} accessible accessibilityRole="header" accessibilityLabel={t.headerList} style={st.drawerHead}>
          <CoachMark size={22} />
          <Text style={[TYPE.card, { color: c.ink }]} numberOfLines={1}>{t.listDrawerTitle}</Text>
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
              placeholder={t.listChatSearch}
              placeholderTextColor={c.muted}
              accessibilityLabel={t.listChatSearch}
              returnKeyType="search"
              clearButtonMode="while-editing"
              autoCorrect={false}
              style={[st.searchInput, { color: c.ink, paddingRight: 12 }]}
            />
          </Animated.View>
        )}
        {!open && (
          <View style={st.searchTrigger}>
            <CoachGlassButton c={c} joined icon="search" label={t.listChatSearch} hint={t.listSearchOpenHint} onPress={onOpen} />
          </View>
        )}
        <View style={st.drawerClose}>
          <CoachGlassButton
            c={c}
            joined
            icon="x"
            label={open ? t.listSearchClose : t.listClose}
            hint={open ? t.listSearchCloseHint : t.listCloseHint}
            onPress={open ? onCloseSearch : onClose}
          />
        </View>
      </Animated.View>
    </View>
  );
}

/** pinned — 메인 대화(맨 위 고정, 메뉴 없음: 비우기는 대화 화면 [⋯]에서). 메인 이름은 앱 언어로(서버에 남은 제목은 한국어) */
/** 이어서 쓰기(UX-135 5) — 제목만(쓰던 글은 보이지 않는다), 누르면 그 대화로(보내지 않는다) */
function ResumeDraft({ c, u, title, onPress, onDiscard }: { c: Palette; u: UxCopy; title: string; onPress: () => void; onDiscard: () => void }) {
  const label = u.resumeDraft(title);
  return (
    <View style={[st.resume, { borderColor: c.line, backgroundColor: c.skyTint }]}>
      <Press accessibilityRole="button" accessibilityLabel={label} accessibilityHint={u.resumeDraftHint} onPress={onPress} style={st.resumeMain}>
        <Icon name="pencil" size={16} color={c.link} />
        <Text numberOfLines={1} style={[TYPE.body, { color: c.ink, fontWeight: '600', flex: 1 }]}>
          {label}
        </Text>
      </Press>
      {/* 지우기는 따로(묻고 지움) — 줄을 누르면 늘 이어서 쓰기 */}
      <Press accessibilityRole="button" accessibilityLabel={u.discardDraftA11y(title)} onPress={onDiscard} style={st.resumeX} hitSlop={6}>
        <Icon name="x" size={16} color={c.muted} />
      </Press>
    </View>
  );
}

/** drafting — 이 대화에 보내지 않은 글이 있으면 '작성 중'(글은 보이지 않는다, UX-135 5) */
function ThreadRow({ c, copy, row, open, unread, compact, pinned = false, drafting = null, onPress, onMenu }: { c: Palette; copy: CoachCopy; row: Row; open: boolean; unread: boolean; compact: boolean; pinned?: boolean; drafting?: string | null; onPress: () => void; onMenu?: () => void }) {
  const when = activityLabel(copy, row.lastActiveAt);
  const title = row.main ? copy.mainTitle : row.title;
  return (
    <View style={[st.row, open && !compact ? { backgroundColor: c.skyTint } : null, pinned ? [st.pinnedRow, { borderColor: c.line }] : null]}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${copy.listRowA11y(title, pinned, when, unread, row.record)}${drafting ? `, ${drafting}` : ''}`}
        accessibilityState={{ selected: open }}
        accessibilityHint={pinned ? copy.listRowHintMain : copy.listRowHint}
        onPress={onPress}
        onLongPress={onMenu}
        style={[st.rowMain, compact ? st.rowCompact : null]}
      >
        <View style={[st.dot, { backgroundColor: unread ? c.action : 'transparent' }, compact && open && !unread && [st.selectedMark, { backgroundColor: c.link }]]} />
        {/* 제목은 두 줄까지 — 긴 제목도 무슨 대화인지 읽히게. 때 · 기록 대화는 그 밑 한 줄 */}
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={2} ellipsizeMode="tail" style={[TYPE.body, { color: c.ink, fontWeight: open || unread ? '700' : '500' }]}>
            {title}
          </Text>
          <Text numberOfLines={1} style={[TYPE.sub, { color: c.muted }]}>
            {row.record ? `${when} · ${copy.listRecordChat}` : when}
            {drafting ? <Text style={{ color: c.warn, fontWeight: '600' }}>{` · ${drafting}`}</Text> : null}
          </Text>
        </View>
      </Press>
      {onMenu ? (
        <Press accessibilityRole="button" accessibilityLabel={copy.listRowMenuA11y(title)} onPress={onMenu} style={st.more}>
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
  resume: { flexDirection: 'row', alignItems: 'center', minHeight: 48, marginHorizontal: 4, marginBottom: 6, paddingLeft: 12, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  resumeMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  resumeX: { width: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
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
