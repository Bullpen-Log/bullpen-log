import {
  router,
  useNavigation,
  useFocusEffect,
  useLocalSearchParams,
} from 'expo-router';
import type { BlurView as NativeBlur } from 'expo-blur';
import { requireOptionalNativeModule } from 'expo-modules-core';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { sessionRevision, subscribeToSession, sessionChanging } from '~/lib/rpc';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  useWindowDimensions,
  AccessibilityInfo,
  AppState,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  FadeIn,
  FadeInLeft,
  FadeInRight,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CenterItem, CenterFilter, Category } from '@/lib/notification-center';
import { useAppCoachLocale } from '~/lib/app-language';
import { center, onInboxChange } from './client';
import { NotificationSettings } from './settings';
import { inboxCopy } from './inbox-copy';
import { cacheEpoch } from '~/lib/store';
import { SITE_URL } from '~/lib/site';
import { SPACE, TYPE, usePalette, useTheme } from '~/lib/ui';
import { showAppAlert, type AppDialogButton } from '~/shell/app-dialog';
import { Icon, type IconName } from '~/shell/icon';
import { canOpen, releaseOwnerNow } from '~/shell/release';
import { Press } from '~/shell/press';
import { leaveTo } from '~/shell/web-nav';
import { useQuietSurface } from '~/coach/chat-empty';
import { StatsPicker, type PickerAction } from '~/records/stats-picker';
import { InboxList } from './list';
import {
  inboxCategoryView,
  type InboxGroup,
  inboxTabDirection,
  inboxTabOrder,
  inboxIcon,
  inboxKind,
  inboxTimestamp,
  safeInboxPath,
} from './model';
import { INBOX_WIDTH, InboxLink, InboxNotice, InboxSheet, InboxTile } from './parts';
import { inboxStore, useInbox } from './store';

const groupIcons = {
  all: 'bell',
  coach: 'user-round',
  activity: 'baseball',
  community: 'messages-square',
} as const satisfies Record<InboxGroup, IconName>;

const tabFromLeft = FadeInLeft.duration(250)
  .easing(Easing.out(Easing.cubic))
  .withInitialValues({ opacity: 1, transform: [{ translateX: -88 }] });
const tabFromRight = FadeInRight.duration(250)
  .easing(Easing.out(Easing.cubic))
  .withInitialValues({ opacity: 1, transform: [{ translateX: 88 }] });
const filterIn = FadeIn.duration(180).easing(Easing.out(Easing.cubic));

type FilterAction = CenterFilter | 'refresh' | 'mark-read' | 'edit';
const statusIcons = {
  all: 'bell',
  unread: 'circle-dot',
  action: 'clipboard-list',
  trash: 'trash2',
} as const;
const BlurView: typeof NativeBlur | null =
  Platform.OS === 'ios' && requireOptionalNativeModule('ExpoBlur')
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('expo-blur') as typeof import('expo-blur')).BlurView
    : null;

export default function NoticeScreen() {
  // Drop the selection and any private detail modal as soon as the session changes.
  const revision = useSyncExternalStore(subscribeToSession, sessionRevision);
  return sessionChanging() ? null : <InboxContent key={revision} />;
}
function InboxContent() {
  const c = usePalette(),
    inset = useSafeAreaInsets();
  const theme = useTheme();
  const solidHeader = useQuietSurface(c);
  const [{ group, direction }, setTab] = useState<{
    group: InboxGroup;
    direction: number;
  }>({
    group: 'all',
    direction: 0,
  });
  const categorized = group !== 'all';
  const [headerHeight, setHeaderHeight] = useState(0);
  const feedTop = headerHeight || inset.top + 93;
  const params = useLocalSearchParams<{
    settings?: string;
    notificationId?: string;
  }>();
  const [now, setNow] = useState(Date.now);
  const s = useInbox();
  const view = useMemo(
    () => inboxCategoryView(s.page?.items ?? [], group, !!s.page?.next),
    [s.page, group]
  );
  const allowBulk = !categorized || view.complete;
  const showingResult = !!s.page || s.error;
  const [scrollBackdropFilter, setScrollBackdropFilter] = useState<CenterFilter | null>(
    null
  );
  const listBehindHeader = scrollBackdropFilter === s.filter;
  const lang = useAppCoachLocale(),
    t = inboxCopy(lang);
  const [sheet, setSheet] = useState<'blocked' | CenterItem | null>(null);
  const [settings, setSettings] = useState<{
    topic?: string;
    category?: Category;
  } | null>(params.settings === '1' ? {} : null);
  const [selection, setSelection] = useState<{ ids: string[]; before: string } | null>(
    null
  );
  const selected =
    selection && selection.before === s.page?.before ? selection.ids : null;
  const busy = s.writing || !!s.pending || !s.ready;
  const epoch = cacheEpoch();
  const bulk = (target: 'all' | 'read' | string[]) => {
    if (!s.page || busy) return;
    const { before, total, readCount, items } = s.page;
    if (categorized && !Array.isArray(target)) {
      if (!allowBulk) return;
      const readOnly = target === 'read';
      target = view.items.filter((n) => !readOnly || n.read).map((n) => n.id);
    }
    const size = Array.isArray(target)
      ? target.length
      : target === 'all'
        ? total
        : readCount;
    const unread = Array.isArray(target)
      ? items.filter((n) => target.includes(n.id) && !n.read).length
      : target === 'read'
        ? 0
        : total - readCount;
    if (!size) return;
    showAppAlert(t.confirm(size, unread), t.confirmHelp, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.remove,
        style: 'destructive',
        onPress: () => {
          if (cacheEpoch() !== epoch) return;
          setSelection(null);
          void inboxStore.change('delete', target, { before, filter: s.filter });
        },
      },
    ]);
  };
  const select = (id: string) => {
    if (!s.page || !selected) return;
    if (selected.length >= 200 && !selected.includes(id)) return showAppAlert(t.limit);
    setSelection({
      before: s.page.before,
      ids: selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id],
    });
  };
  const menu = (n: CenterItem) => {
    if (!s.page) return;
    const scope = { before: s.page.before, filter: s.filter };
    const action = (kind: 'delete' | 'read' | 'unread') => {
      if (cacheEpoch() === epoch) void inboxStore.change(kind, [n.id], scope);
    };
    const choices: AppDialogButton[] = [];
    if (!busy && n.pitchReminder === true)
      choices.push({ text: t.skipPitch, onPress: () => action('delete') });
    if (!busy)
      choices.push({
        text: n.read ? t.markUnread : t.markRead,
        onPress: () => action(n.read ? 'unread' : 'read'),
      });
    choices.push({
      text: n.topic ? t.topic : t.category,
      onPress: () => {
        if (cacheEpoch() === epoch)
          setSettings({ topic: n.topic ?? undefined, category: n.category });
      },
    });
    if (!busy)
      choices.push({
        text: t.remove,
        style: 'destructive',
        onPress: () => action('delete'),
      });
    choices.push({ text: t.cancel, style: 'cancel' });
    const info = [
      inboxTimestamp(n.at, lang),
      n.pitchReminder === true ? t.skipHint : null,
    ]
      .filter(Boolean)
      .join('\n');
    showAppAlert(n.title, info, choices);
  };
  const { undo } = s;
  useEffect(() => {
    if (!undo) return;
    AccessibilityInfo.announceForAccessibility(inboxCopy(lang).removed(undo.count));
    const timer = setTimeout(
      () => inboxStore.clearUndo(undo.until),
      Math.max(0, undo.until - Date.now())
    );
    return () => clearTimeout(timer);
  }, [undo, lang]);
  const id = params.notificationId;
  useEffect(() => {
    if (!id) return;
    let active = true;
    const owner = releaseOwnerNow();
    if (!owner) return;
    const current = () =>
      active && cacheEpoch() === epoch && owner === releaseOwnerNow();
    void center({ op: 'lookup', ids: [id] }, owner)
      .then((r) => {
        if (current())
          setSheet(
            r.ok
              ? (r.items?.find((n) => n.id === id) ?? r.latest ?? 'blocked')
              : 'blocked'
          );
      })
      .catch(() => {
        if (current()) setSheet('blocked');
      });
    return () => {
      active = false;
    };
  }, [id, epoch]);

  useFocusEffect(
    useCallback(() => {
      const tick = () => setNow(Date.now());
      tick();
      const clock = setInterval(tick, 30_000);
      void inboxStore.load('all');
      const reload = () => {
        tick();
        if (!inboxStore.snapshot().writing) void inboxStore.load();
      };
      const stop = onInboxChange(reload);
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') reload();
      });
      return () => {
        clearInterval(clock);
        stop();
        subscription.remove();
      };
    }, [])
  );
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const reduce = useReducedMotion();
  const offset = useSharedValue(reduce ? 0 : 1);
  const [closing, setClosing] = useState(false);
  // Cancel an interrupted dismissal before the inbox becomes visible again.
  useFocusEffect(
    useCallback(() => {
      setClosing(false);
      return () => {
        offset.set(0);
      };
    }, [offset])
  );
  useEffect(() => {
    offset.set(
      withTiming(0, {
        duration: reduce ? 0 : 280,
        easing: Easing.out(Easing.cubic),
      })
    );
  }, [offset, reduce]);
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.get() * width }],
  }));
  const finish = () => {
    if (!navigation.isFocused() || cacheEpoch() !== epoch) {
      offset.set(0);
      setClosing(false);
      return;
    }
    if (router.canGoBack()) router.back();
    else leaveTo('/today');
  };
  const close = () => {
    if (closing || !navigation.isFocused()) return;
    if (reduce) return finish();
    setClosing(true);
    offset.set(
      withTiming(1, { duration: 220, easing: Easing.inOut(Easing.cubic) }, (done) => {
        if (done) runOnJS(finish)();
      })
    );
  };
  const edge = Gesture.Pan()
    .enabled(!sheet && !settings && !closing)
    .hitSlop({ left: 0, width: 24 })
    .activeOffsetX(10)
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      if (!reduce) offset.set(Math.max(0, Math.min(1, e.translationX / width)));
    })
    .onEnd((e, success) => {
      if (success && (e.translationX > width * 0.33 || e.velocityX > 750))
        runOnJS(close)();
      else offset.set(withTiming(0, { duration: 160 }));
    });
  const filter = (next: CenterFilter) => {
    if (s.writing) return;
    setSheet(null);
    setSelection(null);
    if (next !== s.filter) {
      setScrollBackdropFilter(null);
      void inboxStore.load(next);
    }
  };
  const open = (n: CenterItem) => {
    if (n.deletedAt) {
      setSheet(n);
      return;
    }
    if (!n.link) {
      setSheet(n);
      if (!n.read) void inboxStore.change('read', [n.id]);
      return;
    }
    const path = safeInboxPath(n.link, SITE_URL);
    if (!path || !canOpen(path)) {
      setSheet('blocked');
      return;
    }
    if (!n.read) void inboxStore.change('read', [n.id]);
    leaveTo(path);
  };
  const unreadHere = categorized
    ? view.unreadIds.length
    : s.page
      ? s.page.total - s.page.readCount
      : 0;
  const confirmRead = () => {
    if (busy || !allowBulk || !s.page || !unreadHere) return;
    const scope = { before: s.page.before, filter: s.filter };
    showAppAlert(t.confirmRead(unreadHere), undefined, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.markRead,
        onPress: () => {
          if (cacheEpoch() === epoch && navigation.isFocused())
            void inboxStore.change('read', categorized ? view.unreadIds : 'all', scope);
        },
      },
    ]);
  };
  const handleFilterAction = (action: FilterAction) => {
    if (cacheEpoch() !== epoch || !navigation.isFocused()) return;
    const live = inboxStore.snapshot();
    if (live.writing) return;
    switch (action) {
      case 'refresh':
        if (!live.loading) void inboxStore.load();
        return;
      case 'mark-read':
        confirmRead();
        return;
      case 'edit':
        if (!live.pending && live.ready && live.page)
          setSelection({ ids: [], before: live.page.before });
        return;
      default:
        filter(action);
    }
  };
  const filterActions: PickerAction<FilterAction>[] = [
    {
      value: 'refresh',
      label: t.refresh,
      icon: 'refresh-cw',
      disabled: s.loading || s.writing,
    },
  ];
  if (s.filter !== 'trash') {
    filterActions.push(
      {
        value: 'mark-read',
        label: categorized || s.filter === 'action' ? t.markFilter : t.markAll,
        icon: 'check',
        disabled: busy || !allowBulk || !unreadHere,
      },
      {
        value: 'edit',
        label: t.edit,
        icon: 'pencil',
        disabled: busy || !view.items.length,
      }
    );
  }
  return (
    <GestureDetector gesture={edge}>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={close}
        style={[
          {
            flex: 1,
            backgroundColor: c.page,
            paddingBottom: Math.max(12, inset.bottom),
          },
          slide,
        ]}
      >
        <View
          pointerEvents={closing ? 'none' : 'auto'}
          collapsable={false}
          accessibilityElementsHidden={closing || !!sheet || !!settings}
          importantForAccessibility={sheet || settings ? 'no-hide-descendants' : 'auto'}
          style={{ flex: 1 }}
        >
          <View
            pointerEvents="box-none"
            onLayout={({ nativeEvent }) => setHeaderHeight(nativeEvent.layout.height)}
            style={[styles.header, { paddingTop: inset.top }]}
          >
            <View
              pointerEvents="none"
              accessible={false}
              style={StyleSheet.absoluteFill}
            >
              {solidHeader ? (
                <View style={[StyleSheet.absoluteFill, { backgroundColor: c.page }]} />
              ) : (
                <>
                  {BlurView && listBehindHeader ? (
                    <BlurView
                      tint={theme === 'light' ? 'light' : 'dark'}
                      intensity={25}
                      style={StyleSheet.absoluteFill}
                    />
                  ) : null}
                  <Svg width="100%" height={feedTop + 15}>
                    <Defs>
                      <LinearGradient
                        id="inbox-header-shade"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <Stop offset="0" stopColor={c.page} stopOpacity={1} />
                        <Stop
                          offset={(feedTop - 12) / (feedTop + 15)}
                          stopColor={c.page}
                          stopOpacity={BlurView && listBehindHeader ? 0.46 : 1}
                        />
                        <Stop offset="1" stopColor={c.page} stopOpacity={0} />
                      </LinearGradient>
                    </Defs>
                    <Rect width="100%" height="100%" fill="url(#inbox-header-shade)" />
                  </Svg>
                </>
              )}
            </View>
            <View
              style={[
                INBOX_WIDTH,
                {
                  paddingHorizontal: 8,
                  paddingVertical: 2.5,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                },
              ]}
            >
              <Press
                accessibilityRole="button"
                accessibilityLabel={t.back}
                onPress={close}
                style={styles.icon}
              >
                <Icon name="chevron-left" size={25} strokeWidth={2} color={c.ink} />
              </Press>
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={{ flexShrink: 1, color: c.ink, fontSize: 18, fontWeight: '700' }}
              >
                {t.title}
              </Text>
              {!!s.unread && s.filter === 'all' ? (
                <View style={[styles.dot, { backgroundColor: c.warn }]} />
              ) : null}
              <View style={{ flex: 1 }} />
              {selected ? (
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={t.done}
                  onPress={() => setSelection(null)}
                  style={styles.icon}
                >
                  <Icon name="check" color={c.link} size={22} />
                </Press>
              ) : (
                <>
                  <StatsPicker<FilterAction>
                    title={t.filters}
                    closeLabel={t.close}
                    c={c}
                    minWidth={208}
                    selected={s.filter}
                    options={(['all', 'unread', 'action', 'trash'] as const).map(
                      (value) => ({
                        value,
                        label: t[value],
                        icon: statusIcons[value],
                      })
                    )}
                    onSelect={handleFilterAction}
                    actions={filterActions}
                    trigger={(openPopup, expanded) => (
                      <Press
                        accessibilityRole="button"
                        accessibilityLabel={t.filters + ', ' + t[s.filter]}
                        accessibilityValue={
                          s.filter === 'all' && s.unread != null
                            ? { text: t.unread + ' ' + s.unread }
                            : undefined
                        }
                        accessibilityState={{ disabled: s.writing, expanded }}
                        disabled={s.writing}
                        onPress={openPopup}
                        style={styles.icon}
                      >
                        <Icon
                          name="settings2"
                          size={21}
                          color={c.ink}
                          strokeWidth={2}
                        />
                        {s.filter !== 'all' ? (
                          <View
                            accessible={false}
                            style={[styles.filterDot, { backgroundColor: c.link }]}
                          />
                        ) : null}
                      </Press>
                    )}
                  />
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={t.settings}
                    onPress={() => setSettings({})}
                    style={styles.icon}
                  >
                    <Icon name="settings" size={21} color={c.ink} strokeWidth={2} />
                  </Press>
                </>
              )}
            </View>
            <View style={[INBOX_WIDTH, { flexDirection: 'row', paddingHorizontal: 8 }]}>
              {inboxTabOrder.map((k) => {
                const active = group === k && (k !== 'all' || s.filter === 'all');
                return (
                  <Press
                    key={k}
                    accessibilityRole="button"
                    accessibilityLabel={t.groups[k]}
                    accessibilityState={{
                      selected: active,
                      disabled: s.writing || !!selected,
                    }}
                    disabled={s.writing || !!selected}
                    onPress={() => {
                      if (active) return;
                      setScrollBackdropFilter(null);
                      setTab((current) =>
                        k === current.group
                          ? current
                          : { group: k, direction: inboxTabDirection(current.group, k) }
                      );
                      if (k === 'all') filter('all');
                    }}
                    style={[styles.icon, { flex: 1 }]}
                  >
                    <View
                      style={{
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 34,
                        height: 34,
                        borderRadius: 17,
                        backgroundColor: active ? c.skyTint : 'transparent',
                      }}
                    >
                      <Icon
                        name={groupIcons[k]}
                        size={20}
                        strokeWidth={2}
                        color={active ? c.link : c.muted}
                      />
                    </View>
                    {active ? (
                      <View
                        style={{
                          position: 'absolute',
                          bottom: 0,
                          height: 2,
                          width: 20,
                          borderRadius: 1,
                          backgroundColor: c.link,
                        }}
                      />
                    ) : null}
                  </Press>
                );
              })}
            </View>
          </View>
          <View style={styles.feed}>
            <Animated.View
              key={group}
              entering={
                reduce || direction === 0
                  ? undefined
                  : direction > 0
                    ? tabFromRight
                    : tabFromLeft
              }
              style={{ flex: 1 }}
            >
              <Animated.View
                key={`${s.filter}:${showingResult ? 'result' : 'loading'}`}
                entering={reduce || !showingResult ? undefined : filterIn}
                style={{ flex: 1 }}
              >
                <InboxList
                  items={view.items}
                  categorized={categorized}
                  allowBulk={allowBulk}
                  c={c}
                  onOpen={open}
                  onMenu={menu}
                  onSelect={select}
                  selected={selected}
                  onBulk={bulk}
                  topInset={feedTop}
                  now={now}
                  onScrollBehindHeader={(behind) =>
                    setScrollBackdropFilter(behind ? s.filter : null)
                  }
                />
              </Animated.View>
            </Animated.View>
          </View>
          {(s.pending && !s.writing) || s.retry || (!s.ready && s.page) ? (
            <View style={[INBOX_WIDTH, { paddingHorizontal: SPACE.side }]}>
              <InboxNotice
                c={c}
                text={s.pending ? t.pending : s.retry ? t.error : t.unsafe}
                action={s.pending ? t.sync : t.retry}
                onPress={() => void inboxStore.retry()}
                busy={s.writing}
              />
            </View>
          ) : null}
          {selected && selected.length > 0 ? (
            <View style={[INBOX_WIDTH, { paddingHorizontal: SPACE.side }]}>
              <Press
                accessibilityRole="button"
                disabled={busy}
                accessibilityLabel={t.remove + ' (' + selected.length + ')'}
                onPress={() => bulk(selected)}
                style={{
                  flexDirection: 'row',
                  gap: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 12,
                  borderRadius: 16,
                  minHeight: 48,
                  backgroundColor: c.dangerBg,
                }}
              >
                <Icon name="trash2" size={20} color={c.danger} strokeWidth={2} />
                <Text style={{ ...TYPE.buttonCompact, color: c.danger }}>
                  {selected.length}
                </Text>
              </Press>
            </View>
          ) : null}
          {undo ? (
            <View style={[INBOX_WIDTH, { paddingHorizontal: SPACE.side }]}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  backgroundColor: c.card,
                  borderRadius: 16,
                  paddingHorizontal: 16,
                  paddingVertical: 6,
                  gap: 8,
                }}
              >
                <Text
                  accessibilityLiveRegion="polite"
                  style={{ flexGrow: 1, color: c.ink, ...TYPE.body }}
                >
                  {t.removed(undo.count)}
                </Text>
                <InboxLink
                  label={t.undo}
                  c={c}
                  disabled={busy}
                  onPress={() => void inboxStore.undo()}
                />
              </View>
            </View>
          ) : null}
        </View>
        {settings ? (
          <NotificationSettings
            onClose={() => {
              setSettings(null);
              if (params.settings === '1') close();
            }}
            category={settings.category}
            topic={settings.topic}
          />
        ) : null}
        {sheet ? (
          <InboxSheet
            title={sheet === 'blocked' ? t.title : t.details}
            onClose={() => setSheet(null)}
            c={c}
          >
            {sheet === 'blocked' ? (
              <View style={{ paddingVertical: 35, alignItems: 'center', gap: 16 }}>
                <InboxTile name="info" large c={c} />
                <Text
                  accessibilityRole="header"
                  style={{
                    color: c.ink,
                    ...TYPE.section,
                    textAlign: 'center',
                  }}
                >
                  {t.missing}
                </Text>

                <InboxLink
                  label={t.returnToList}
                  onPress={() => setSheet(null)}
                  c={c}
                />
              </View>
            ) : (
              <View style={{ gap: 18, paddingTop: 8, paddingBottom: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                  <Icon name={inboxIcon(sheet.kind)} color={c.muted} size={18} />
                  <Text style={{ color: c.muted, fontSize: 13, flex: 1 }}>
                    {[inboxKind(sheet.kind, lang), inboxTimestamp(sheet.at, lang)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Text
                  style={{
                    color: c.ink,
                    fontSize: 24,
                    fontWeight: '700',
                    lineHeight: 33,
                  }}
                >
                  {sheet.title}
                </Text>
                {sheet.body ? (
                  <Text
                    selectable
                    style={{ color: c.ink, fontSize: 16, lineHeight: 27 }}
                  >
                    {sheet.body}
                  </Text>
                ) : null}
              </View>
            )}
          </InboxSheet>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}
const styles = StyleSheet.create({
  feed: { flex: 1, overflow: 'hidden' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  filterDot: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 3,
    right: 4,
    bottom: 6,
  },
  header: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1 },
  icon: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
