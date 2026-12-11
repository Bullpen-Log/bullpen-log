import { useEffect, useRef, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import type { searchCoachChats } from '@/app/actions/coach-chat';
import { useAppCoachLocale } from '~/lib/app-language';
import { TYPE, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { coachCacheEpoch } from './chat-cache';
import { coachRpc } from './coach-rpc';
import { dockShellNow } from './dock-store';
import { coachCopy } from './i18n';
import { uxCopy } from './i18n-ux';
import { ownerGate } from './owner-gate';

type Search = Awaited<ReturnType<typeof searchCoachChats>>;
export type SearchHit = Extract<Search, { ok: true }>['hits'][number];
type State =
  | { status: 'loading' }
  | { status: 'ok'; titles: SearchHit[]; hits: SearchHit[]; next: string | null; more: boolean }
  | { status: 'error'; text: string | null };
/** 받은 결과 — 그 결과를 청한 찾는 말 · 시도(지금 찾는 말과 다르면 '찾는 중'으로 본다) */
type Held = { key: string; state: State };

/** 찾는 말을 멈추고 기다리는 때 — 글자마다 서버를 부르지 않는다 */
const DEBOUNCE_MS = 300;

/**
 * 코치 대화 찾기(COACH-UX-135 5) — 서버가 그 사람의 30일 안 메인 · 주제 본문과 제목에서 찾는다(AI 없음). 찾는 동안 목록에서 제목을 거르지 않는다
 * (실패해도 앱에 남은 옛 글로 대신 보이지 않는다). 메인 대화는 결과와 따로 맨 위에 고정. 결과를 누르면 그 대화의 그 자리로(부르는 쪽 onPick).
 * 늦게 온 답은 버린다 — 찾는 말이 바뀌었거나 기다리는 동안 계정이 바뀌면(감사 14) 쓰지 않는다.
 */
export function ThreadSearch({
  c,
  query,
  width,
  bottom,
  main,
  when,
  onPick,
}: {
  c: Palette;
  query: string;
  width?: number;
  bottom: number;
  /** 고정 메인 줄(결과와 따로) */
  main: ReactElement | null;
  /** 날짜 글(목록과 같은 꼴) */
  when: (iso: string) => string;
  onPick: (hit: SearchHit) => void;
}) {
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const u = uxCopy(locale);
  const [held, setHeld] = useState<Held | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${attempt}#${query}`;
  /* 지금 찾는 말의 결과가 아니면 '찾는 중' — 앞 찾는 말의 결과를 새 말의 결과처럼 보이지 않는다 */
  const state: State = held && held.key === key ? held.state : { status: 'loading' };
  const live = useRef(key);
  useEffect(() => {
    live.current = key;
  }, [key]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const gate = ownerGate(() => dockShellNow().owner);
      /* 이 기기에서 지우기 · AI 끄기로 세대가 바뀌면 늦은 답을 버린다(검토 07) */
      const epoch = coachCacheEpoch();
      coachRpc<Search>('coach-chat.searchCoachChats', query).then(
        (r) => {
          if (live.current !== key || !gate.still() || epoch !== coachCacheEpoch()) return;
          setHeld({ key, state: r.ok ? { status: 'ok', titles: r.titles, hits: r.hits, next: r.next, more: false } : { status: 'error', text: r.error } });
        },
        () => {
          if (live.current === key && gate.still()) setHeld({ key, state: { status: 'error', text: null } });
        }
      );
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [key, query]);

  const loadMore = () => {
    if (state.status !== 'ok' || !state.next || state.more) return;
    const gate = ownerGate(() => dockShellNow().owner);
    const epoch = coachCacheEpoch();
    const at = key;
    const cur = state;
    setHeld({ key: at, state: { ...cur, more: true } });
    coachRpc<Search>('coach-chat.searchCoachChats', query, cur.next).then(
      (r) => {
        if (live.current !== at || !gate.still()) return;
        /* 그새 기록이 바뀌었으면(서버 stale · 이 기기의 지우기) 앞서 보인 결과도 걷는다 — 지운 제목 · 구절을 남기지 않는다 */
        if (epoch !== coachCacheEpoch() || (!r.ok && r.code === 'stale')) return setHeld({ key: at, state: { status: 'error', text: r.ok ? null : r.error } });
        setHeld({ key: at, state: r.ok ? { ...cur, hits: [...cur.hits, ...r.hits], next: r.next, more: false } : { ...cur, more: false } });
      },
      () => {
        if (live.current === at) setHeld({ key: at, state: { ...cur, more: false } });
      }
    );
  };

  const rows = state.status === 'ok' ? [...state.titles, ...state.hits] : [];
  const head = (
    <View style={{ gap: 8 }}>
      {main}
      <View style={st.heading} accessible accessibilityRole="header" accessibilityLabel={`${u.searchHeading}. ${u.searchScope}`}>
        <Text style={[TYPE.card, { color: c.ink }]}>{u.searchHeading}</Text>
        <Text style={[TYPE.sub, { color: c.muted }]}>{u.searchScope}</Text>
      </View>
      {state.status === 'loading' ? (
        <View style={st.state} accessible accessibilityLiveRegion="polite" accessibilityLabel={u.searchLoading}>
          <ActivityIndicator color={c.action} />
          <Text style={[TYPE.sub, { color: c.muted }]}>{u.searchLoading}</Text>
        </View>
      ) : null}
      {state.status === 'error' ? (
        <View style={st.state} accessibilityLiveRegion="polite">
          <Text style={[TYPE.body, { color: c.danger }]}>{state.text ?? u.searchFailed}</Text>
          <ActionButton label={t.recheck} compact tone="secondary" onPress={() => setAttempt((n) => n + 1)} />
        </View>
      ) : null}
      {state.status === 'ok' && !rows.length ? (
        <Text accessibilityLiveRegion="polite" style={[TYPE.body, { color: c.muted, paddingHorizontal: 8, paddingVertical: 12 }]}>
          {u.searchNoResults(query.trim())}
        </Text>
      ) : null}
    </View>
  );
  return (
    <FlatList
      style={{ flex: 1, width }}
      data={rows}
      keyExtractor={(h) => `${h.threadId}:${h.messageId ?? 'title'}`}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 8, paddingBottom: 12 + bottom }}
      ListHeaderComponent={head}
      ListFooterComponent={
        state.status === 'ok' && state.next ? (
          <View style={{ paddingHorizontal: 8, paddingTop: 8 }}>
            <ActionButton label={u.searchMore} compact tone="secondary" busy={state.more} disabled={state.more} onPress={loadMore} />
          </View>
        ) : undefined
      }
      renderItem={({ item }) => {
        const date = when(item.at);
        const meta = item.messageId ? `${item.role === 'coach' ? u.searchRoleCoach : u.searchRoleMe} · ${date}` : `${u.searchTitleMatch} · ${date}`;
        return (
          <Press
            accessibilityRole="button"
            accessibilityLabel={u.searchHitA11y(item.title, item.snippet || item.title, meta)}
            accessibilityHint={u.searchHitHint}
            onPress={() => onPick(item)}
            style={st.hit}
          >
            <Icon name={item.messageId ? 'search' : 'messages-square'} size={16} color={c.link} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={1} style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>
                {item.title}
              </Text>
              {item.snippet ? (
                <Text numberOfLines={2} style={[TYPE.sub, { color: c.ink }]}>
                  {item.snippet}
                </Text>
              ) : null}
              <Text numberOfLines={1} style={[TYPE.sub, { color: c.muted }]}>
                {meta}
              </Text>
            </View>
          </Press>
        );
      }}
    />
  );
}

const st = StyleSheet.create({
  heading: { paddingHorizontal: 8, paddingTop: 10, gap: 2 },
  state: { paddingHorizontal: 8, paddingVertical: 10, gap: 8, alignItems: 'flex-start' },
  hit: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 56, paddingHorizontal: 8, paddingVertical: 10 },
});
