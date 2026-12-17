import { type Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { sessionRevision, subscribeToSession, sessionChanging } from '~/lib/rpc';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  AccessibilityInfo,
  AppState,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CenterItem, Category } from '@/lib/notification-center';
import { useAppCoachLocale } from '~/lib/app-language';
import { center, onInboxChange } from './client';
import { NotificationSettings } from './settings';
import { inboxCopy } from './inbox-copy';
import { isCalendarDate } from '@/lib/calendar-month';
import { toDateKey } from '@/lib/pitch-stats';
import { calendarDateLabel } from '~/calendar/parts';
import { homeSnapshot } from '~/home/tab';
import { cacheEpoch } from '~/lib/store';
import { SITE_URL } from '~/lib/site';
import { SPACE, TYPE, usePalette } from '~/lib/ui';
import { showAppAlert, type AppDialogButton } from '~/shell/app-dialog';
import { Icon, type IconName } from '~/shell/icon';
import { canOpen, useRelease, releaseOwnerNow } from '~/shell/release';
import { Press } from '~/shell/press';
import { leaveTo, openCheckin } from '~/shell/web-nav';
import { recordsHref } from '~/records/intent';
import { InboxList } from './list';
import { inboxIcon, inboxKind, safeInboxPath } from './model';
import { INBOX_WIDTH, InboxLink, InboxNotice, InboxSheet, InboxTile } from './parts';
import { inboxStore, useInbox } from './store';

export default function NoticeScreen() {
  // Drop the selection and any private detail modal as soon as the session changes.
  const revision = useSyncExternalStore(subscribeToSession, sessionRevision);
  return sessionChanging() ? null : <InboxContent key={revision} />;
}
function InboxContent() {
  const c = usePalette(),
    inset = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    date?: string;
    settings?: string;
    notificationId?: string;
    checkin?: string;
    pitch?: string;
    locked?: string;
    only?: string;
  }>();
  const home = homeSnapshot();
  const date = isCalendarDate(params.date)
    ? params.date
    : (home?.today ?? toDateKey(new Date()));
  const current = home?.today === date ? home : null;
  const checkinDone = current?.checkinDone ?? params.checkin === '1',
    pitchDone = current?.pitchDone ?? params.pitch === '1',
    locked = current?.pitchLocked ?? params.locked === '1';
  const release = useRelease();
  const pitchHref = locked ? '/setup/pitch' : `/pitch/${date}`;
  const pitchPending = !pitchDone && canOpen(pitchHref, release);
  const remaining = Number(!checkinDone) + Number(pitchPending);
  const s = useInbox();
  const lang = useAppCoachLocale(),
    t = inboxCopy(lang);
  const [sheet, setSheet] = useState<'tasks' | 'blocked' | CenterItem | null>(null);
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
    showAppAlert(n.title, n.pitchReminder === true ? t.skipHint : undefined, choices);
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
      void inboxStore.load('all');
      const reload = () => {
        if (!inboxStore.snapshot().writing) void inboxStore.load();
      };
      const stop = onInboxChange(reload);
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') reload();
      });
      return () => {
        stop();
        subscription.remove();
      };
    }, [])
  );
  const close = () => (router.canGoBack() ? router.back() : leaveTo('/today'));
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
  const go = (path: string) => {
    setSheet(null);
    router.replace(path as Href);
  };
  const task = (title: string, sub: string, icon: IconName, onPress: () => void) => (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 88,
        paddingVertical: 16,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: c.line,
      }}
    >
      <InboxTile name={icon} c={c} />
      <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
        <Text style={{ ...TYPE.card, color: c.ink }}>{title}</Text>
        <Text style={{ color: c.muted, fontSize: 13 }}>{sub}</Text>
      </View>
      <Icon name="chevron-right" color={c.muted} size={14} />
    </Press>
  );
  const todo =
    params.only !== '1' && remaining > 0 ? (
      <Press
        accessibilityRole="button"
        accessibilityLabel={t.tasks + ' ' + remaining}
        onPress={() => setSheet('tasks')}
        style={{
          backgroundColor: c.skyTint,
          marginTop: 24,
          padding: 15,
          borderRadius: 22,
          minHeight: 76,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <InboxTile name="clipboard-list" c={c} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 7,
              flexWrap: 'wrap',
            }}
          >
            <Text style={{ ...TYPE.card, color: c.ink }}>{t.tasks}</Text>
            <Text
              style={{
                color: c.link,
                backgroundColor: c.card,
                borderRadius: 7,
                paddingHorizontal: 7,
                paddingVertical: 1,
                fontSize: 13,
                fontWeight: '600',
              }}
            >
              {remaining}
            </Text>
          </View>
          <Text style={{ color: c.muted, fontSize: 13 }}>
            {[
              !checkinDone ? t.checkin : null,
              pitchPending ? (locked ? t.pitchSetup : t.pitch) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Icon name="chevron-right" color={c.muted} size={14} />
      </Press>
    ) : null;
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: c.page,
        paddingBottom: Math.max(12, inset.bottom),
      }}
    >
      {/* 납작하게 접지 않는다(2026-11-30 P1) — 접히면 목록(ScrollView)이 시트 안쪽 틀의 바로 밑 자식이 되고, react-native-screens 의 formSheet 가
       * 그 목록을 찾아 자리를 시트 맨 위(0,0)로 덮어쓴다(RNSScreen correctScrollViewFrame). 그러면 '안 읽음 · 모두 읽음' 줄이 머리 '알림 · 새로고침 · X' 위로
       * 겹쳐 누름을 가로챘다 — X 를 누르면 '모두 읽음'이 눌려 안 읽음 3 → 0. 이 틀이 남으면 목록은 머리 밑 제자리(flex)에 놓인다 */}
      <View
        collapsable={false}
        accessibilityElementsHidden={!!sheet || !!settings}
        importantForAccessibility={sheet || settings ? 'no-hide-descendants' : 'auto'}
        style={{ flex: 1 }}
      >
        <View
          style={[
            INBOX_WIDTH,
            {
              paddingHorizontal: SPACE.side,
              paddingTop: 16,
              paddingBottom: 8,
              flexDirection: 'row',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 6,
            },
          ]}
        >
          <Text
            accessibilityRole="header"
            style={{ flexGrow: 1, flexShrink: 1, color: c.ink, ...TYPE.hero }}
          >
            {t.title}
          </Text>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              marginLeft: 'auto',
            }}
          >
            {s.filter !== 'trash' ? (
              <InboxLink
                c={c}
                label={selected ? t.done : t.edit}
                disabled={!selected && (busy || !s.page)}
                onPress={() =>
                  setSelection(
                    !selected && s.page ? { ids: [], before: s.page.before } : null
                  )
                }
              />
            ) : null}
            <Press
              accessibilityRole="button"
              accessibilityLabel={t.settings}
              onPress={() => setSettings({})}
              style={styles.icon}
            >
              <Icon name="settings" color={c.muted} size={21} />
            </Press>
            <Press
              accessibilityRole="button"
              accessibilityLabel={t.close}
              onPress={close}
              style={[styles.icon, { backgroundColor: c.chip, borderRadius: 22 }]}
            >
              <Icon name="x" color={c.muted} size={20} />
            </Press>
          </View>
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
        <InboxList
          c={c}
          onOpen={open}
          onMenu={menu}
          onSelect={select}
          selected={selected}
          onBulk={bulk}
          onFilter={(f) => {
            setSelection(null);
            void inboxStore.load(f);
          }}
          footer={todo}
        />
        {selected && selected.length > 0 ? (
          <View style={[INBOX_WIDTH, { paddingHorizontal: SPACE.side }]}>
            <Press
              accessibilityRole="button"
              disabled={busy}
              onPress={() => bulk(selected)}
              style={{
                alignItems: 'center',
                justifyContent: 'center',
                padding: 12,
                borderRadius: 16,
                minHeight: 48,
                backgroundColor: c.dangerBg,
              }}
            >
              <Text style={{ ...TYPE.buttonCompact, color: c.danger }}>
                {t.remove} ({selected.length})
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
          title={
            sheet === 'tasks' ? t.tasks : sheet === 'blocked' ? t.title : t.details
          }
          onClose={() => setSheet(null)}
          c={c}
        >
          {sheet === 'tasks' ? (
            <>
              <Text style={{ color: c.muted, fontSize: 13, marginBottom: 12 }}>
                {lang === 'ko' ? calendarDateLabel(date) : date}
              </Text>
              {!checkinDone
                ? task(t.checkin, t.checkinInfo, 'heart-pulse', () => {
                    setSheet(null);
                    openCheckin();
                  })
                : null}
              {pitchPending
                ? task(
                    locked ? t.pitchSetup : t.pitch,
                    locked ? t.basicInfo : t.pitchRest,
                    'circle-dot',
                    () => go(pitchHref)
                  )
                : null}
              <View
                style={{
                  flexDirection: 'row',
                  gap: 16,
                  flexWrap: 'wrap',
                  marginTop: 10,
                }}
              >
                {checkinDone ? (
                  <InboxLink
                    label={t.checkinView}
                    onPress={() => {
                      setSheet(null);
                      leaveTo(recordsHref({ date, category: 'condition' }));
                    }}
                    c={c}
                  />
                ) : null}
                {pitchDone ? (
                  <InboxLink
                    label={t.pitchView}
                    onPress={() => {
                      /* 남긴 투구 읽기 — 기록 탭 그날 · 투구로(PITCH-RECORDS-MINIMAL01 R2) */
                      setSheet(null);
                      leaveTo(recordsHref({ date, category: 'pitch' }));
                    }}
                    c={c}
                  />
                ) : null}
              </View>
            </>
          ) : sheet === 'blocked' ? (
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

              <InboxLink label={t.returnToList} onPress={() => setSheet(null)} c={c} />
            </View>
          ) : (
            <View style={{ gap: 18, paddingTop: 8, paddingBottom: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                <Icon name={inboxIcon(sheet.kind)} color={c.muted} size={18} />
                <Text style={{ color: c.muted, fontSize: 13 }}>
                  {inboxKind(sheet.kind, lang)}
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
                <Text selectable style={{ color: c.ink, fontSize: 16, lineHeight: 27 }}>
                  {sheet.body}
                </Text>
              ) : null}
            </View>
          )}
        </InboxSheet>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  icon: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
