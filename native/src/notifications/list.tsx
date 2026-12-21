import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Image,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import type { CenterItem } from '@/lib/notification-center';
import { toDateKey } from '@/lib/pitch-stats';
import { SITE_URL } from '~/lib/site';
import { canOpen, useRelease } from '~/shell/release';
import { useAppCoachLocale } from '~/lib/app-language';
import { SPACE, TYPE, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { InboxSwipe } from './swipe';
import { cacheEpoch } from '~/lib/store';
import { coachAvatar } from '~/coach/chat-edges';
import { CoachAvatarView } from '~/coach/chat-veil';
import {
  inboxCoach,
  inboxDestination,
  safeInboxPath,
  inboxIcon,
  inboxKind,
  inboxSections,
  inboxSender,
  inboxTime,
  inboxTimestamp,
} from './model';
import { inboxCopy } from './inbox-copy';
import { INBOX_WIDTH, InboxLink, InboxNotice, InboxTile } from './parts';
import { inboxStore, useInbox } from './store';

type Props = {
  items: CenterItem[];
  categorized: boolean;
  allowBulk: boolean;
  c: Palette;
  onOpen: (n: CenterItem) => void;
  onMenu: (n: CenterItem) => void;
  selected: string[] | null;
  onSelect: (id: string) => void;
  onBulk: (target: 'all' | 'read') => void;
  tasks?: ReactNode;
  topInset: number;
  now: number;
  onScrollBehindHeader: (behind: boolean) => void;
};

export function InboxList({
  items,
  categorized,
  allowBulk,
  c,
  onOpen,
  onMenu,
  selected,
  onSelect,
  onBulk,
  tasks,
  topInset,
  now,
  onScrollBehindHeader,
}: Props) {
  const s = useInbox(),
    lang = useAppCoachLocale(),
    t = inboxCopy(lang);
  const release = useRelease();
  const [openId, setOpenId] = useState<string | null>(null);
  const epoch = cacheEpoch();
  const lastScroll = useRef(false);

  const today = toDateKey(new Date(now));
  const sections = useMemo(() => inboxSections(items, now, lang), [items, now, lang]);
  const busy = s.writing || !!s.pending || !s.ready;
  const bin = s.filter === 'trash';
  // Don't resurrect a revealed delete button after edit, refresh or undo.
  if (openId && (selected || busy || bin || !items.some((n) => n.id === openId)))
    setOpenId(null);
  const reload = () => void inboxStore.load();
  // Background sync must not pull down an already populated list on entry.
  const [pulling, setPulling] = useState(false);
  const pull = async () => {
    if (pulling || s.writing || s.loading) return;
    setPulling(true);
    try {
      await inboxStore.load();
    } finally {
      setPulling(false);
    }
  };
  const newer =
    !s.loading &&
    s.page?.total === 0 &&
    (s.unread ?? 0) > 0 &&
    (s.filter === 'all' || s.filter === 'unread');

  return (
    <SectionList<CenterItem, { title: string; data: CenterItem[] }>
      sections={sections}
      keyExtractor={(n) => n.id}
      stickySectionHeadersEnabled={false}
      style={{ flex: 1 }}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustsScrollIndicatorInsets={false}
      scrollIndicatorInsets={{ top: topInset }}
      onScrollBeginDrag={() => setOpenId(null)}
      scrollEventThrottle={32}
      onScroll={({ nativeEvent }) => {
        const behind = nativeEvent.contentOffset.y > 6;
        if (lastScroll.current === behind) return;
        lastScroll.current = behind;
        onScrollBehindHeader(behind);
      }}
      contentContainerStyle={[
        INBOX_WIDTH,
        { paddingTop: topInset, paddingHorizontal: SPACE.side, paddingBottom: 24 },
      ]}
      refreshControl={
        <RefreshControl
          refreshing={pulling && s.loading}
          onRefresh={pull}
          tintColor={c.link}
          progressViewOffset={topInset}
        />
      }
      initialNumToRender={12}
      maxToRenderPerBatch={12}
      windowSize={7}
      ListHeaderComponent={
        <>
          {s.filter === 'all' &&
          !categorized &&
          !selected &&
          (s.page || s.error || s.pending)
            ? tasks
            : null}
          {bin ? (
            <Text style={{ ...TYPE.sub, color: c.muted, marginVertical: 12 }}>
              {t.trashHelp}
            </Text>
          ) : selected || s.writing ? (
            <View style={styles.tools}>
              <Text
                accessibilityLiveRegion="polite"
                style={{ ...TYPE.sub, color: c.muted, flexGrow: 1 }}
              >
                {selected ? t.selected(selected.length) : t.saving}
              </Text>
              {selected && allowBulk ? (
                <>
                  {(['read', 'all'] as const).map((scope) => {
                    const readOnly = scope === 'read';
                    const available = readOnly
                      ? categorized
                        ? items.some((n) => n.read)
                        : s.page?.readCount
                      : categorized
                        ? items.length
                        : s.page?.total;
                    return (
                      <Press
                        key={scope}
                        accessibilityRole="button"
                        accessibilityLabel={readOnly ? t.removeRead : t.removeAll}
                        onPress={() => onBulk(scope)}
                        disabled={busy || !available}
                        style={{
                          minWidth: 50,
                          minHeight: 44,
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexDirection: 'row',
                          gap: 3,
                          opacity: busy || !available ? 0.35 : 1,
                        }}
                      >
                        <Icon
                          name={readOnly ? 'circle-check' : 'layers'}
                          size={16}
                          color={c.muted}
                          strokeWidth={2}
                        />
                        <Icon
                          name="trash2"
                          size={18}
                          color={c.danger}
                          strokeWidth={2}
                        />
                      </Press>
                    );
                  })}
                </>
              ) : null}
            </View>
          ) : null}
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
        newer || (categorized && s.page?.next) ? undefined : s.loading ||
          s.writing ||
          (!s.page && !s.error && !s.pending) ? (
          <View accessible accessibilityLabel={t.fetching} style={{ paddingTop: 20 }}>
            {Array.from({ length: 10 }, (_, i) => (
              <View
                key={i}
                style={[styles.row, { minHeight: 52, gap: 10, opacity: 0.5 }]}
              >
                <View style={[styles.photo, { backgroundColor: c.chip }]} />
                <View style={{ flex: 1, gap: 9 }}>
                  <View
                    style={[styles.line, { width: '75%', backgroundColor: c.chip }]}
                  />
                  <View
                    style={[styles.line, { width: '56%', backgroundColor: c.chip }]}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ paddingVertical: 44, alignItems: 'center', gap: 16 }}>
            {s.pending ? null : (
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
                  {s.error ? t.loadError : categorized ? t.noMatch : t.empty[s.filter]}
                </Text>
                {s.error ? <InboxLink label={t.retry} onPress={reload} c={c} /> : null}
              </>
            )}
          </View>
        )
      }
      renderSectionHeader={({ section }) => (
        <View style={[styles.tools, styles.period]}>
          <Text
            accessibilityRole="header"
            style={{ color: c.ink, fontSize: 14, fontWeight: '700' }}
          >
            {section.title}
          </Text>
        </View>
      )}
      renderItem={({ item: n }) => {
        const checked = !!selected?.includes(n.id);
        const time = inboxTime(n.at, now, lang);
        const kind = inboxKind(n.kind, lang);
        const coach = inboxCoach(n.kind, n.title);
        const sender = inboxSender(n.kind, n.title);
        const art =
          n.kind === 'coach'
            ? require('../../assets/coach/sinker-prism-glass.png')
            : n.kind === 'care'
              ? require('../../assets/home-highlights/armcare.webp')
              : n.kind === 'training'
                ? require('../../assets/home-actions/training-night.webp')
                : n.kind === 'mechanics'
                  ? require('../../assets/home-highlights/mechanics.webp')
                  : null;
        const change = () => {
          const live = inboxStore.snapshot();
          if (
            cacheEpoch() !== epoch ||
            live.filter !== s.filter ||
            !live.ready ||
            live.writing ||
            live.pending ||
            !live.page ||
            live.page.before !== s.page?.before ||
            !live.page.items.some((row) => row.id === n.id)
          )
            return;
          void inboxStore.change(bin ? 'restore' : 'delete', [n.id]);
        };
        const path = n.link && safeInboxPath(n.link, SITE_URL);
        const available = path && canOpen(path, release);
        const destination = available ? inboxDestination(path, today) : null;
        const label = destination
          ? t.destinations[destination.key]
          : n.action
            ? t.review
            : coach && available
              ? t.coachView
              : null;
        const showAction = !selected && !bin && !!label;
        const canMenu = !selected && !bin;
        const face = (
          <View
            style={[
              styles.row,
              { backgroundColor: checked ? c.skyTint : c.page, borderRadius: 14 },
            ]}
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
                destination?.week,
                showAction ? label : null,
                inboxTimestamp(n.at, lang),
              ]
                .filter(Boolean)
                .join(', ')}
              onPress={selected ? () => onSelect(n.id) : () => onOpen(n)}
              onLongPress={canMenu ? () => onMenu(n) : undefined}
              accessibilityActions={
                canMenu ? [{ name: 'more', label: t.more }] : undefined
              }
              onAccessibilityAction={
                canMenu
                  ? (e) => {
                      if (e.nativeEvent.actionName === 'more') onMenu(n);
                    }
                  : undefined
              }
              style={{
                flex: 1,
                paddingVertical: 7,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                minHeight: 52,
              }}
            >
              {selected ? (
                <Icon
                  name={checked ? 'circle-check' : 'circle'}
                  size={24}
                  color={checked ? c.link : c.muted}
                />
              ) : (
                <View style={[styles.photo, { backgroundColor: c.skyTint }]}>
                  {coach ? (
                    <>
                      {!n.read && !bin ? (
                        <Svg
                          pointerEvents="none"
                          width={40}
                          height={40}
                          style={{ position: 'absolute', left: -4, top: -4 }}
                        >
                          <Defs>
                            <LinearGradient
                              id="unread-ring"
                              x1="0"
                              y1="100%"
                              x2="65%"
                              y2="0"
                            >
                              <Stop offset="0" stopColor={c.sky} />
                              <Stop offset="1" stopColor={c.link} />
                            </LinearGradient>
                          </Defs>
                          <Circle
                            cx={20}
                            cy={20}
                            r={19}
                            strokeWidth={2}
                            stroke="url(#unread-ring)"
                            fill="none"
                          />
                        </Svg>
                      ) : null}
                      <CoachAvatarView
                        c={c}
                        avatar={coachAvatar(coach.id, coach.locale)}
                        size={32}
                      />
                    </>
                  ) : art ? (
                    <Image source={art} style={styles.photo} resizeMode="cover" />
                  ) : (
                    <Icon
                      name={inboxIcon(n.kind)}
                      color={c.link}
                      size={18}
                      strokeWidth={2}
                    />
                  )}
                  {!coach && !n.read && !bin ? (
                    <View
                      style={[
                        styles.dot,
                        { borderColor: c.page, backgroundColor: c.warn },
                      ]}
                    />
                  ) : null}
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text
                  lineBreakStrategyIOS="hangul-word"
                  style={{ color: c.ink, fontSize: 13, lineHeight: 17 }}
                >
                  {sender ? <Text style={{ fontWeight: '600' }}>{sender}</Text> : null}
                  {n.title.slice(sender.length)}
                  {n.body ? ' ' + n.body : null}
                  {time ? (
                    <Text style={{ fontSize: 11, color: c.muted }}>
                      {' ' +
                        time
                          .replace(/ /g, '\u00a0')
                          .replace(/(\d)([년월일分時間])/g, '$1\u2060$2')}
                    </Text>
                  ) : null}
                </Text>
                {destination?.week ? (
                  <Text style={{ fontSize: 12, fontWeight: '500', color: c.muted }}>
                    {destination.week}
                  </Text>
                ) : null}
              </View>
              {showAction ? (
                <View
                  style={{
                    width: 28,
                    height: 28,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 15,
                    backgroundColor: n.action ? c.action : n.read ? c.chip : c.skyTint,
                  }}
                >
                  <Icon
                    name={
                      n.action
                        ? 'clipboard-list'
                        : destination?.key === 'weekly'
                          ? 'calendar-days'
                          : destination?.key === 'stats'
                            ? 'chart-no-axes-column'
                            : destination?.key === 'coach' || coach
                              ? 'messages-square'
                              : 'arrow-up-right'
                    }
                    color={n.action ? c.onAction : n.read ? c.ink : c.link}
                    size={16}
                    strokeWidth={2}
                  />
                </View>
              ) : null}
            </Press>
            {bin ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel={t.restore}
                disabled={busy}
                onPress={change}
                style={{
                  width: 44,
                  height: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: busy ? 0.4 : 1,
                }}
              >
                <Icon name="rotate-ccw" color={c.link} size={20} />
              </Press>
            ) : null}
          </View>
        );
        return selected || busy || bin ? (
          face
        ) : (
          <View style={{ marginLeft: -4 }}>
            <InboxSwipe
              label={t.remove}
              open={openId === n.id}
              onReveal={(show) => setOpenId(show ? n.id : null)}
              onRemove={change}
            >
              <View style={{ paddingLeft: 4, backgroundColor: c.page }}>{face}</View>
            </InboxSwipe>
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
        </>
      }
    />
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  photo: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
    right: 0,
    bottom: 0,
  },
  line: { height: 12, borderRadius: 6 },
  period: { marginTop: 3, minHeight: 34 },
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
