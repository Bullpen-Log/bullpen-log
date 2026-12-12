import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { CenterFilter, CenterItem } from '@/lib/notification-center';
import { useAppCoachLocale } from '~/lib/app-language';
import { RADIUS, SPACE, TYPE, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { SwipeRow } from '~/shell/swipe-row';
import { inboxIcon, inboxKind, inboxSections, inboxTime } from './model';
import { inboxCopy } from './inbox-copy';
import { INBOX_WIDTH, InboxLink, InboxNotice, InboxTile } from './parts';
import { inboxStore, useInbox } from './store';

type Props = {
  c: Palette;
  onOpen: (n: CenterItem) => void;
  onMenu: (n: CenterItem) => void;
  onFilter: (f: CenterFilter) => void;
  selected: string[] | null;
  onSelect: (id: string) => void;
  onBulk: (target: 'all' | 'read') => void;
  footer?: ReactNode;
};

export function InboxList({
  c,
  onOpen,
  onMenu,
  onFilter,
  selected,
  onSelect,
  onBulk,
  footer,
}: Props) {
  const s = useInbox(),
    lang = useAppCoachLocale(),
    t = inboxCopy(lang);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const sections = useMemo(
    () => inboxSections(s.page?.items ?? [], now, lang),
    [s.page?.items, now, lang]
  );
  const busy = s.writing || !!s.pending || !s.ready;
  const bin = s.filter === 'trash';
  const unread = s.page ? s.page.total - s.page.readCount : 0;
  const reload = () => void inboxStore.load();
  const newer =
    !s.loading &&
    s.page?.total === 0 &&
    (s.unread ?? 0) > 0 &&
    (s.filter === 'all' || s.filter === 'unread');
  const filters: CenterFilter[] = bin ? ['all', 'trash'] : ['all', 'unread', 'action'];
  return (
    <SectionList<CenterItem, { title: string; data: CenterItem[] }>
      key={s.filter}
      sections={sections}
      keyExtractor={(n) => n.id}
      stickySectionHeadersEnabled={false}
      style={{ flex: 1 }}
      contentContainerStyle={[
        INBOX_WIDTH,
        { paddingHorizontal: SPACE.side, paddingBottom: 28 },
      ]}
      refreshControl={
        <RefreshControl
          refreshing={!!s.page && s.loading}
          onRefresh={reload}
          tintColor={c.link}
        />
      }
      initialNumToRender={12}
      maxToRenderPerBatch={12}
      windowSize={7}
      ListHeaderComponent={
        <>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 6,
              paddingVertical: 6,
            }}
          >
            {filters.map((f) => (
              <Press
                key={f}
                select
                selected={f === s.filter}
                accessibilityRole="tab"
                accessibilityState={{ selected: f === s.filter }}
                disabled={s.writing}
                onPress={() => onFilter(f)}
                style={{
                  minHeight: 44,
                  justifyContent: 'center',
                  alignItems: 'center',
                  borderRadius: 22,
                  paddingHorizontal: 12,
                  backgroundColor: s.filter === f ? c.skyTint : c.chip,
                }}
              >
                <Text
                  style={{
                    ...TYPE.buttonCompact,
                    color: s.filter === f ? c.link : c.muted,
                  }}
                >
                  {t[f]}
                </Text>
              </Press>
            ))}
          </View>
          {bin ? (
            <Text style={{ ...TYPE.sub, color: c.muted, marginTop: 8 }}>
              {t.trashHelp}
            </Text>
          ) : (
            <View style={styles.tools}>
              <Text
                accessibilityLiveRegion="polite"
                style={{ ...TYPE.sub, color: c.muted }}
              >
                {s.writing ? (
                  t.saving
                ) : selected ? (
                  t.selected(selected.length)
                ) : s.unread == null ? (
                  ''
                ) : (
                  <>
                    {t.unread}{' '}
                    <Text
                      style={{
                        fontWeight: '700',
                        fontSize: 16,
                        color: c.link,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {s.unread}
                    </Text>
                  </>
                )}
              </Text>
              {selected ? (
                <>
                  <InboxLink
                    c={c}
                    label={t.removeRead}
                    onPress={() => onBulk('read')}
                    disabled={busy || !s.page?.readCount}
                  />
                  <InboxLink
                    c={c}
                    label={t.removeAll}
                    onPress={() => onBulk('all')}
                    disabled={busy || !s.page?.total}
                  />
                </>
              ) : unread > 0 ? (
                <InboxLink
                  c={c}
                  label={s.filter === 'action' ? t.markFilter : t.markAll}
                  disabled={busy}
                  onPress={() => void inboxStore.change('read', 'all')}
                />
              ) : null}
            </View>
          )}
          {s.page && s.error ? (
            <InboxNotice
              c={c}
              text={t.stale}
              action={t.refresh}
              onPress={reload}
              busy={s.loading}
            />
          ) : null}
          {newer ? (
            <InboxNotice
              c={c}
              text={t.newer}
              action={t.refresh}
              onPress={reload}
              info
            />
          ) : null}
        </>
      }
      ListEmptyComponent={
        newer ? undefined : (
          <View style={{ paddingVertical: 44, alignItems: 'center', gap: 16 }}>
            {s.loading || s.writing ? (
              <ActivityIndicator accessibilityLabel={t.fetching} color={c.link} />
            ) : s.pending ? null : (
              <>
                <InboxTile
                  name={s.error ? 'info' : bin ? 'trash2' : 'bell'}
                  large
                  c={c}
                />
                <Text
                  accessibilityRole={s.error ? 'alert' : 'header'}
                  style={{ color: c.ink, ...TYPE.card, textAlign: 'center' }}
                >
                  {s.error ? t.loadError : t.empty[s.filter]}
                </Text>
                {s.error ? <InboxLink label={t.retry} onPress={reload} c={c} /> : null}
              </>
            )}
          </View>
        )
      }
      renderSectionHeader={({ section }) => (
        <Text
          accessibilityRole="header"
          style={{
            color: c.muted,
            ...TYPE.sub,
            fontWeight: '600',
            paddingTop: 16,
            paddingBottom: 10,
            paddingLeft: 4,
          }}
        >
          {section.title}
        </Text>
      )}
      renderItem={({ item: n, index, section }) => {
        const checked = !!selected?.includes(n.id);
        const time = inboxTime(n.at, now, lang),
          kind = inboxKind(n.kind, lang);
        const toggle = () => onSelect(n.id);
        const change = () => void inboxStore.change(bin ? 'restore' : 'delete', [n.id]);
        const face = (
          <View
            style={{
              backgroundColor: checked ? c.skyTint : c.card,
              paddingLeft: 14,
              paddingRight: 6,
              flexDirection: 'row',
              alignItems: 'center',
              borderTopWidth: index ? StyleSheet.hairlineWidth : 0,
              borderTopColor: c.line,
            }}
          >
            <Press
              accessibilityRole={selected ? 'checkbox' : 'button'}
              accessibilityState={selected ? { checked } : {}}
              accessibilityLabel={[
                n.read ? t.read : t.unread,
                n.action ? t.action : null,
                kind,
                n.title,
                n.body,
                time,
              ]
                .filter(Boolean)
                .join(', ')}
              onPress={selected ? toggle : () => onOpen(n)}
              style={{
                flex: 1,
                paddingVertical: 16,
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: 10,
              }}
            >
              {selected ? (
                <Icon
                  name={checked ? 'circle-check' : 'circle'}
                  size={23}
                  color={checked ? c.link : c.muted}
                />
              ) : (
                <InboxTile c={c} name={inboxIcon(n.kind)} />
              )}
              <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    flexWrap: 'wrap',
                  }}
                >
                  {!n.read && !bin ? (
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: c.link,
                      }}
                    />
                  ) : null}
                  <Text style={{ ...TYPE.sub, color: c.muted }}>{kind}</Text>
                  {n.action && !bin ? (
                    <Text style={{ ...TYPE.sub, fontWeight: '600', color: c.link }}>
                      {t.action}
                    </Text>
                  ) : null}
                  <Text
                    style={{
                      ...TYPE.sub,
                      color: c.muted,
                      fontVariant: ['tabular-nums'],
                      marginLeft: 'auto',
                    }}
                  >
                    {time}
                  </Text>
                </View>
                <Text
                  lineBreakStrategyIOS="hangul-word"
                  style={{
                    color: c.ink,
                    fontSize: 16,
                    lineHeight: 24,
                    fontWeight: n.read ? '400' : '600',
                  }}
                >
                  {n.title}
                </Text>
                {n.body ? (
                  <Text
                    lineBreakStrategyIOS="hangul-word"
                    numberOfLines={2}
                    style={{ ...TYPE.sub, color: c.muted }}
                  >
                    {n.body}
                  </Text>
                ) : null}
              </View>
            </Press>
            {selected ? null : bin ? (
              <InboxLink label={t.restore} disabled={busy} c={c} onPress={change} />
            ) : (
              <Press
                accessibilityRole="button"
                accessibilityLabel={n.title + ', ' + t.more}
                onPress={() => onMenu(n)}
                style={{
                  width: 44,
                  minHeight: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="ellipsis" size={21} color={c.muted} />
              </Press>
            )}
          </View>
        );
        const first = index === 0 ? RADIUS.card : 0,
          last = index === section.data.length - 1 ? RADIUS.card : 0;
        return (
          <View
            style={{
              borderTopLeftRadius: first,
              borderTopRightRadius: first,
              borderBottomLeftRadius: last,
              borderBottomRightRadius: last,
              overflow: 'hidden',
            }}
          >
            {selected || busy || bin ? (
              face
            ) : (
              <SwipeRow
                actions={[{ label: t.remove, color: '#c8001a', onPress: change }]}
              >
                {face}
              </SwipeRow>
            )}
          </View>
        );
      }}
      ListFooterComponent={
        <>
          {s.moreError ? (
            <InboxNotice
              text={t.loadError}
              action={t.retry}
              onPress={() => void inboxStore.more()}
              c={c}
            />
          ) : null}
          {s.page?.next && !s.moreError ? (
            <View style={{ alignItems: 'center', marginTop: 8 }}>
              <InboxLink
                c={c}
                label={s.more ? t.fetching : t.moreRows}
                disabled={s.more || s.loading || busy}
                onPress={() => void inboxStore.more()}
              />
            </View>
          ) : null}
          {!bin && !selected ? (
            <View style={styles.tools}>
              <InboxLink
                label={t.trash}
                disabled={s.writing}
                c={c}
                onPress={() => onFilter('trash')}
              />
              <InboxLink
                label={t.refresh}
                disabled={s.loading || s.writing}
                c={c}
                onPress={reload}
              />
            </View>
          ) : null}
          {s.filter === 'all' && !selected ? footer : null}
        </>
      }
    />
  );
}
const styles = StyleSheet.create({
  tools: {
    flexDirection: 'row',
    minHeight: 44,
    alignItems: 'center',
    alignContent: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
});
