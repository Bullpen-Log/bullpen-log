import * as Notifications from 'expo-notifications';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  categories,
  reminders,
  reminderHours,
  validPrefs,
  type NotificationPrefs,
  type Category,
} from '@/lib/notification-center';
import { deviceTimeZone } from '@/lib/time-zone';
import { CoachNotifySettings } from '~/coach/notify-settings';
import { useAppCoachLocale } from '~/lib/app-language';
import Animated, { FadeOut, useReducedMotion } from 'react-native-reanimated';
import { Icon, type IconName } from '~/shell/icon';
import { viewSwap } from '~/shell/motion';
import { StatsPicker } from '~/records/stats-picker';
import { SettingsHeader, SettingSwitch } from './settings-controls';
import { INBOX_WIDTH } from './parts';
import { inboxCopy } from './inbox-copy';
import { useInbox } from './store';
import {
  applySettingsEdit,
  type SettingsEdit,
  deliveryGroups,
  deliveryKeys,
  groupFor,
  groupMode,
  pausedUntil,
  reminderGroups,
  extraSections,
  pauseHours,
  pauseEnd,
  type SettingsPage,
} from './settings-model';
import { sessionRevision, subscribeToSession, sessionChanging } from '~/lib/rpc';
import { SPACE, TYPE, usePalette } from '~/lib/ui';
import { loadMe } from '~/pitch/api';
import { showAppAlert, showAppMenu } from '~/shell/app-dialog';
import { Press } from '~/shell/press';
import { registrationKnown, registerPush } from '~/shell/push';
import { canOpen, releaseOwnerNow, useRelease } from '~/shell/release';
import { center } from './client';
import { isPushEnabled, quietDigits, toggleMuted, validQuiet } from './push-model';

type Props = { onClose: () => void; category?: Category; topic?: string };
type Device = {
  perm: Notifications.NotificationPermissionsStatus;
  registered: boolean;
};
type Loaded = { owner: string; prefs: NotificationPrefs; version: string | null };

function useSettingsDraft() {
  const guard = useRef(false);
  const [draft, setDraft] = useState<NotificationPrefs | null>(null);
  const update = (patch: SettingsEdit) => {
    if (guard.current) return;
    setDraft((old) => (old ? applySettingsEdit(old, patch) : old));
  };
  const saving = () => guard.current;
  const setSaving = (value: boolean) => {
    guard.current = value;
  };
  return { draft, setDraft, saving, setSaving, update };
}

export function NotificationSettings({ onClose, topic, category }: Props) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const locale = useAppCoachLocale();
  const access = useRelease();
  const reduce = useReducedMotion();
  const [headerHeight, setHeaderHeight] = useState(0);
  const inbox = useInbox();
  const copy = inboxCopy(locale);
  const [indexScrolled, setIndexScrolled] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [page, setPage] = useState<SettingsPage>(() =>
    category ? groupFor(category) : topic ? 'muted' : 'index'
  );
  const navigate = (next: SettingsPage) => {
    setScrolled(false);
    setPage(next);
  };
  const group = deliveryKeys.find((key) => key === page);
  const back = () => {
    if (saving()) return;
    if (coach) return setCoach(false);
    if (page === 'index') return close();
    navigate(group || page === 'muted' ? 'delivery' : 'index');
  };
  const { fontScale, width } = useWindowDimensions();
  const t = (ko: string, en: string, ja: string) =>
    locale === 'en' ? en : locale === 'ja' ? ja : ko;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const { draft, setDraft, saving, setSaving, update } = useSettingsDraft();
  const [retry, setRetry] = useState(0);
  const [failure, setFailure] = useState(false);
  const [device, setDevice] = useState<Device | null>(null);
  const [deviceError, setDeviceError] = useState(false);
  const [coach, setCoach] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [deviceZone, setZone] = useState(deviceTimeZone);

  const firstRevision = useSyncExternalStore(subscribeToSession, sessionRevision);
  const [entry] = useState(firstRevision);
  const valid =
    firstRevision === entry &&
    !sessionChanging() &&
    (!loaded || loaded.owner === releaseOwnerNow());
  const active = useRef(true);
  const current = () =>
    active.current && sessionRevision() === entry && !sessionChanging();
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!valid) onClose();
  }, [valid, onClose]);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const owner = (await loadMe()).userId;
        if (!live || sessionRevision() !== entry) return;
        const r = await center({ op: 'prefs' }, owner);
        if (!live || sessionRevision() !== entry) return;
        if (!r.ok || !r.prefs || !validPrefs(r.prefs)) throw Error();
        setLoaded({ owner, prefs: r.prefs, version: r.version ?? null });
        setDraft(r.prefs);
        setFailure(false);
      } catch {
        if (live) setFailure(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [retry, entry, setDraft]);
  const owner = loaded?.owner;
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let live = true;
    const check = async () => {
      try {
        const perm = await Notifications.getPermissionsAsync();
        const registered = !!owner && (await registrationKnown(owner));
        if (live) {
          setDevice({ perm, registered });
          setDeviceError(false);
          setZone(deviceTimeZone());
          setNow(Date.now());
        }
      } catch {
        if (live) setDeviceError(true);
      }
    };
    void check();
    const change = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => {
      live = false;
      change.remove();
      clearInterval(tick);
    };
  }, [owner, refresh]);

  const dirty =
    !!draft && !!loaded && JSON.stringify(draft) !== JSON.stringify(loaded.prefs);
  const permitted = !!device && isPushEnabled(device.perm);
  const canAsk = !!device && !permitted && device.perm.canAskAgain;
  const cancel = t('닫기', 'Close', '閉じる');
  const retryText = t('다시 시도', 'Retry', '再試行');
  const close = () => {
    if (!dirty) return onClose();
    showAppAlert(
      t('변경 내용을 버릴까요?', 'Discard changes?', '変更を破棄しますか？'),
      undefined,
      [
        { text: t('계속 편집', 'Keep editing', '編集を続ける'), style: 'cancel' },
        {
          text: t('버리기', 'Discard', '破棄'),
          style: 'destructive',
          onPress: onClose,
        },
      ]
    );
  };
  const reload = () => {
    setFailure(false);
    setDraft(null);
    setLoaded(null);
    setRetry((x) => x + 1);
  };
  const invalid = !!draft && !validQuiet(draft.start, draft.end) && draft.quiet;
  const save = async () => {
    if (!loaded || !draft || saving() || !validPrefs(draft) || !current()) return;
    setSaving(true);
    setBusy(true);
    try {
      const r = await center(
        { op: 'save', prefs: draft, version: loaded.version },
        loaded.owner
      );
      if (!current() || releaseOwnerNow() !== loaded.owner) return;
      if (!r.ok) throw Error();
      onClose();
    } catch {
      if (current())
        showAppAlert(
          t(
            '저장을 확인하지 못했어요',
            'Could not confirm the save',
            '保存を確認できませんでした'
          ),
          t(
            '다른 기기에서 바꾼 설정이 있을 수 있어요. 다시 불러오면 편집 중인 내용이 사라져요.',
            'Another device may have changed these settings. Reloading replaces your draft.',
            '別の端末で変更された可能性があります。再読み込みすると編集中の内容は失われます。'
          ),
          [
            { text: cancel, style: 'cancel' },
            { text: t('다시 불러오기', 'Reload', '再読み込み'), onPress: reload },
          ]
        );
    } finally {
      setSaving(false);
      if (current()) setBusy(false);
    }
  };
  const permission = async () => {
    if (!owner || !current() || releaseOwnerNow() !== owner) return;
    try {
      if (canAsk) {
        const perm = await Notifications.requestPermissionsAsync();
        if (isPushEnabled(perm) && current() && owner === releaseOwnerNow())
          await registerPush(owner);
      } else await Linking.openSettings();
      if (current()) setRefresh((x) => x + 1);
    } catch {
      if (current()) setDeviceError(true);
    }
  };
  const categoriesText: Record<Category, string> = {
    training: t('운동 · 프로그램', 'Workouts & programs', 'トレーニング・プログラム'),
    record: t('투구 · 기록', 'Pitching & records', '投球・記録'),
    mechanics: t('투구 레슨 · 3D', 'Pitching lessons & 3D', '投球レッスン・3D'),
    care: t('체크인 · 암케어', 'Check-in & arm care', 'チェックイン・アームケア'),
    coach: t('AI 코치', 'AI Coach', 'AIコーチ'),
    team: t('팀 · 레슨', 'Team & lessons', 'チーム・レッスン'),
    social: t('커뮤니티 · 대화', 'Community & chat', 'コミュニティ・チャット'),
    service: t('공지 · 문의 답변', 'Notices & support', 'お知らせ・お問い合わせ'),
  };
  const reminderText: Record<(typeof reminders)[number], string> = {
    deadline: t(
      '과제 마감 전날',
      'Day before the assignment is due',
      '課題の締め切り前日'
    ),
    checkin: t('훈련일 체크인', 'Training day check-in', '練習日のチェックイン'),
    pitch: t('예정된 투구 기록', 'Scheduled pitching log', '投球予定日の記録'),
    training: t('훈련 일정', 'Training reminders', '練習のリマインダー'),
    care: t('암케어 일정', 'Arm care reminders', 'アームケアの予定'),
    weekly: t(
      '주간 변화 요약 · 일요일',
      'Weekly changes · Sunday',
      '週間サマリー・日曜'
    ),
    best: t('최고 구속', 'Peak pitch velocity', '最高球速'),
  };
  const modeText = {
    push: t('푸시 + 알림함', 'Push + inbox', 'プッシュ＋一覧'),
    inbox: t('알림함만', 'Inbox only', '一覧のみ'),
    off: t('끄기', 'Off', 'オフ'),
  };

  const labels: Record<SettingsPage, string> = {
    index: copy.title,
    device: t('이 기기의 알림', 'On this device', 'この端末の通知'),
    delivery: t('알림 받는 방법', 'Notification delivery', '通知の受け取り方'),
    reminders: t('알림 시간', 'Reminder times', 'リマインダーの時刻'),
    quiet: t('방해 금지 모드', 'Quiet hours', 'おやすみモード'),
    sound: t('소리 및 잠금 화면', 'Sound & lock screen', 'サウンドとロック画面'),
    coach: copy.groups.coach,
    activity: copy.groups.activity,
    community: copy.groups.community,
    service: t('공지·문의', 'Notices & support', 'お知らせ・お問い合わせ'),
    muted: t('음소거 관리', 'Muted topics', 'ミュートの管理'),
  };
  const icons: Record<Exclude<SettingsPage, 'index'>, IconName> = {
    device: 'bell',
    delivery: 'settings2',
    reminders: 'calendar-days',
    quiet: 'moon',
    sound: 'volume-2',
    coach: 'user-round',
    activity: 'baseball',
    community: 'messages-square',
    service: 'info',
    muted: 'volume-x',
  };
  type Reminder = keyof NotificationPrefs['reminders'];
  const reminderIcons: Record<Reminder, IconName> = {
    checkin: 'heart-pulse',
    training: 'activity',
    pitch: 'target',
    care: 'shield-plus',
    weekly: 'chart-no-axes-column',
    best: 'trophy',
    deadline: 'clipboard-list',
  };
  const pauseLabel = t(
    '푸시 알림 일시 중단',
    'Pause push notifications',
    'プッシュ通知を一時停止'
  );
  const changePause = (pause: boolean) => {
    if (saving() || !current()) return;
    if (!pause) {
      update({ pauseUntil: null });
      return;
    }
    showAppMenu(
      {
        title: pauseLabel,
        options: [
          ...pauseHours.map((h) =>
            h === 168 ? t('일주일', '1 week', '1週間') : h + t('시간', ' h', '時間')
          ),
          t('취소', 'Cancel', 'キャンセル'),
        ],
        cancelButtonIndex: pauseHours.length,
      },
      (i) => {
        const hours = pauseHours[i];
        if (hours && current() && owner === releaseOwnerNow())
          update({ pauseUntil: pauseEnd(hours, Date.now()) });
      }
    );
  };
  const paused = pausedUntil(draft?.pauseUntil ?? null, now);
  const count = (n: number) => t(n + '개', String(n), n + '件');
  const off = t('꺼짐', 'Off', 'オフ');
  const on = t('켜짐', 'On', 'オン');
  const mixed = t('개별 설정', 'Custom', '個別設定');
  const deviceState = deviceError
    ? t('확인 필요', 'Check settings', '要確認')
    : !device
      ? t('확인 중', 'Checking', '確認中')
      : !permitted
        ? canAsk
          ? t('허용 필요', 'Permission needed', '許可が必要')
          : off
        : !device.registered
          ? t('등록 확인 필요', 'Check registration', '登録を確認')
          : device.perm.ios?.allowsAlert === false || device.perm.ios?.status === 3
            ? t('조용히 전달', 'Quiet delivery', '静かに配信')
            : t('허용됨', 'Allowed', '許可済み');
  const summary = (prefs: NotificationPrefs) => {
    const active = reminders.filter((k) => prefs.reminders[k]).length;
    const time = paused?.toLocaleString(locale, {
      timeZone: prefs.zone,
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return {
      device: deviceState,
      delivery: categories.every((k) => prefs.modes[k] === prefs.modes.coach)
        ? modeText[prefs.modes.coach]
        : mixed,
      reminders: active
        ? t(count(active) + ' 사용 중', active + ' enabled', count(active) + 'オン')
        : off,
      pause: time
        ? t(
            time + '까지 푸시를 중단합니다',
            'Paused until ' + time,
            time + 'まで一時停止'
          )
        : t(
            '선택한 시간 동안 푸시를 받지 않습니다',
            'Pause push alerts for a set time.',
            '選んだ時間だけ通知を停止します'
          ),
      quiet: invalid
        ? t('시간을 다시 확인해 주세요', 'Check times', '時刻を確認してください')
        : prefs.quiet
          ? t('매일 ', 'Daily ', '毎日 ') +
            prefs.start +
            '–' +
            prefs.end +
            t('에는 푸시를 받지 않습니다', '', 'は通知を停止します')
          : t(
              '정해진 시간에 푸시를 자동으로 중단합니다',
              'Silence pushes on a schedule.',
              '指定した時間に通知を停止します'
            ),
      sound:
        t('소리 ', 'Sound ', 'サウンド') +
        (prefs.sound ? on : off) +
        ' · ' +
        t('미리보기 ', 'Previews ', 'プレビュー') +
        (prefs.preview ? on : off),
    };
  };
  const note = (text: string, warn = false) => (
    <Text style={[s.caption, { color: warn ? c.danger : c.muted }]}>{text}</Text>
  );
  const heading = (text: string) => (
    <Text accessibilityRole="header" style={[s.section, { color: c.muted }]}>
      {text}
    </Text>
  );
  const block = (children: ReactNode) => <View style={{ gap: 6 }}>{children}</View>;
  const nav = (dest: Exclude<SettingsPage, 'index'>, detail: string, warn = false) => (
    <Press
      key={dest}
      accessibilityRole="button"
      accessibilityLabel={labels[dest]}
      accessibilityValue={{ text: detail }}
      disabled={busy}
      onPress={() => navigate(dest)}
      style={[s.row, dest === 'quiet' && s.lead]}
    >
      {dest !== 'quiet' && (
        <Icon name={icons[dest]} color={c.ink} size={24} strokeWidth={1.85} />
      )}
      <View style={{ flex: 1 }}>
        <Text style={[s.label, { color: c.ink }]}>{labels[dest]}</Text>
        {(dest === 'quiet' || stacked) && note(detail, warn)}
      </View>
      {dest !== 'quiet' && !stacked && note(detail, warn)}
      <Icon name="chevron-right" size={21} color={c.muted} strokeWidth={1.8} />
    </Press>
  );
  const toggle = (
    label: string,
    value: boolean,
    onChange: (v: boolean) => void,
    locked = false,
    icon?: IconName,
    detail?: string
  ) => (
    <SettingSwitch
      label={label}
      value={value}
      onChange={onChange}
      disabled={busy || locked}
      icon={icon}
      detail={detail}
    />
  );
  const section = (label: string) => (
    <View style={[s.sectionBar, { borderTopColor: c.chip }]}>{heading(label)}</View>
  );
  const reminderSwitch = (key: Reminder) =>
    draft ? (
      <View key={key}>
        {toggle(
          reminderText[key],
          draft.reminders[key],
          (value) => update({ reminders: { [key]: value } }),
          false,
          reminderIcons[key]
        )}
      </View>
    ) : null;
  const clock = (key: 'start' | 'end', label: string) =>
    draft ? (
      <View style={s.row}>
        <Text style={{ ...s.label, flex: 1, color: c.ink }}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          keyboardType="number-pad"
          placeholder="HH:mm"
          value={draft[key]}
          editable={!busy}
          onChangeText={(v) => update({ [key]: quietDigits(v) })}
          style={{
            ...TYPE.card,
            ...TYPE.numInline,
            paddingHorizontal: 16,
            minHeight: 44,
            backgroundColor: c.chip,
            borderRadius: 14,
            color: c.ink,
          }}
        />
      </View>
    ) : null;
  const modes = ['push', 'inbox', 'off'] as const;

  const topics = [
    ...new Set([
      ...(topic ? [topic] : []),
      ...(loaded?.prefs.muted ?? []),
      ...(draft?.muted ?? []),
    ]),
  ];
  const topicControl = (prefs: NotificationPrefs, id: string, i: number) => {
    const team = id.startsWith('team:');
    const title = inbox.page?.items.find((n) => n.topic === id && !n.deletedAt)?.title;
    const label =
      id === topic
        ? team
          ? t('이 팀의 푸시 끄기', 'Mute this team', 'このチームをミュート')
          : t('이 게시글의 푸시 끄기', 'Mute this post', 'この投稿をミュート')
        : (team ? t('팀', 'Team', 'チーム') : t('게시글', 'Post', '投稿')) +
          ' ' +
          (i + 1) +
          (title ? ' · ' + title : '');
    const muted = prefs.muted.includes(id);
    const full = !muted && prefs.muted.length >= 200;
    return (
      <View key={id}>
        {toggle(
          label,
          muted,
          () => update({ muted: (ids) => toggleMuted(ids, id) }),
          full
        )}
        {full &&
          note(
            t(
              '다른 음소거를 먼저 해제해 주세요.',
              'Unmute another topic first.',
              'ほかのミュートを先に解除してください。'
            ),
            true
          )}
      </View>
    );
  };
  const stacked = fontScale > 1.12 || width < 390 || locale !== 'ko';
  const enabled = dirty && !busy && !invalid && !!draft && validPrefs(draft);
  const groupItems: readonly Category[] = group ? deliveryGroups[group] : [];
  const order =
    category && groupItems.includes(category)
      ? [category, ...groupItems.filter((k) => k !== category)]
      : groupItems;
  const overview = draft ? summary(draft) : null;
  if (!valid) return null;
  // Keep the overview mounted underneath details so Back preserves its scroll position.
  const panel = (key: SettingsPage, content: ReactNode) => {
    const primary = key === 'index';
    const covered = primary && page !== 'index';
    return (
      <Animated.View
        key={key}
        style={[StyleSheet.absoluteFill, { backgroundColor: c.page }]}
        pointerEvents={covered ? 'none' : 'auto'}
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
        entering={reduce ? undefined : viewSwap}
        exiting={reduce || primary ? undefined : FadeOut.duration(140)}
      >
        <ScrollView
          scrollsToTop={!covered && !coach}
          automaticallyAdjustsScrollIndicatorInsets={false}
          contentInsetAdjustmentBehavior="never"
          scrollEventThrottle={32}
          onScroll={({ nativeEvent }) => {
            const behind = nativeEvent.contentOffset.y > 6;
            if (primary) {
              if (behind !== indexScrolled) setIndexScrolled(behind);
            } else if (behind !== scrolled) setScrolled(behind);
          }}
          scrollIndicatorInsets={{ top: headerHeight || inset.top + 48 }}
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            INBOX_WIDTH,
            {
              gap: primary || key === 'delivery' ? 0 : 10,
              paddingHorizontal: SPACE.side,
              paddingTop: (headerHeight || inset.top + 48) + 5,
              paddingBottom: inset.bottom + 38,
            },
          ]}
        >
          {content}
        </ScrollView>
      </Animated.View>
    );
  };
  return (
    <Modal
      visible
      animationType={reduce ? 'none' : 'slide'}
      presentationStyle="overFullScreen"
      onRequestClose={back}
    >
      <View
        accessibilityViewIsModal
        style={{
          flex: 1,
          backgroundColor: c.page,
          paddingLeft: inset.left,
          paddingRight: inset.right,
        }}
      >
        <View
          style={{ flex: 1 }}
          pointerEvents={coach ? 'none' : 'auto'}
          accessibilityElementsHidden={coach}
          importantForAccessibility={coach ? 'no-hide-descendants' : 'auto'}
        >
          {draft &&
            overview &&
            panel(
              'index',
              <>
                {nav('quiet', overview.quiet, invalid)}
                <SettingSwitch
                  label={pauseLabel}
                  value={!!paused}
                  onChange={changePause}
                  detail={overview.pause}
                  disabled={busy}
                />
                {toggle(
                  t('운동 중 알림 제한', 'Focus during workouts', '運動中の通知を制限'),
                  draft.workout,
                  (v) => update({ workout: v }),
                  false,
                  undefined,
                  t(
                    '운동 중에는 푸시를 잠시 멈춥니다. 받은 알림은 알림함에서 확인할 수 있습니다',
                    'During workouts, alerts go to your inbox without a push.',
                    '運動中はプッシュを送らず、通知一覧にのみ表示します'
                  )
                )}
                {toggle(
                  t(
                    '당일 팀 일정 변경 알림',
                    'Same-day team changes',
                    '当日のチーム予定変更'
                  ),
                  draft.urgent,
                  (v) => update({ urgent: v }),
                  false,
                  undefined,
                  t(
                    '오늘 팀 일정이 바뀌면 방해 금지 시간이나 운동 중에도 알려 드립니다',
                    'Allow changes to today’s team schedule through quiet hours and workouts.',
                    'おやすみ時間や運動中でも、当日のチーム予定の変更をお知らせします'
                  )
                )}
                {section(t('훈련 및 기록', 'Training & records', 'トレーニングと記録'))}
                {reminderGroups.activity.map(reminderSwitch)}
                {section(t('팀', 'Team', 'チーム'))}
                {reminderGroups.team.map(reminderSwitch)}
                {section(t('기타', 'Other', 'その他'))}
                {extraSections.map((key) => nav(key, overview[key]))}
              </>
            )}
          {(!draft || page !== 'index') &&
            panel(
              page,
              failure ? (
                <>
                  {note(
                    t(
                      '알림 설정을 불러오지 못했어요.',
                      'Unable to load your settings.',
                      '通知設定を読み込めませんでした。'
                    ),
                    true
                  )}
                  <SettingAction label={retryText} action={reload} />
                  <SettingAction
                    label={t(
                      '기기 설정 열기',
                      'Open device settings',
                      '端末の設定を開く'
                    )}
                    action={() => void Linking.openSettings().catch(() => undefined)}
                  />
                </>
              ) : !draft ? (
                <ActivityIndicator />
              ) : (
                <>
                  {page === 'device' && (
                    <>
                      {deviceError && (
                        <SettingAction
                          label={retryText}
                          action={() => setRefresh((x) => x + 1)}
                        />
                      )}
                      {deviceError ? (
                        note(
                          t(
                            '권한을 확인할 수 없어요.',
                            'Unable to check permissions.',
                            '通知の許可を確認できません。'
                          ),
                          true
                        )
                      ) : !device ? (
                        <ActivityIndicator />
                      ) : (
                        note(
                          permitted
                            ? device.perm.ios?.allowsAlert === false ||
                              device.perm.ios?.status === 3
                              ? t(
                                  '배너가 꺼져 있거나 조용히 전달돼요.',
                                  'Banners are off or delivery is quiet.',
                                  'バナーがオフか、静かに配信されます。'
                                )
                              : t(
                                  '알림이 허용되어 있어요.',
                                  'Notifications allowed.',
                                  '通知は許可されています。'
                                )
                            : canAsk
                              ? t(
                                  '일정과 선택한 소식을 받으려면 알림을 허용해 주세요.',
                                  'Allow notifications for reminders and updates you choose.',
                                  '予定や選択したお知らせを受け取るには通知を許可してください。'
                                )
                              : t(
                                  '기기 알림이 꺼져 있어요. 알림함은 계속 사용할 수 있어요.',
                                  'Device notifications are off. Your inbox still works.',
                                  '端末の通知はオフです。通知一覧は引き続き使えます。'
                                )
                        )
                      )}
                      {permitted && device?.perm.ios?.allowsSound === false
                        ? note(
                            t(
                              '기기에서 소리가 꺼져 있어요.',
                              'Sounds are off on the device.',
                              '端末のサウンドはオフです。'
                            )
                          )
                        : null}
                      {permitted && !device?.registered ? (
                        <>
                          {note(
                            t(
                              '이 계정의 푸시 등록을 확인하지 못했어요.',
                              'Push registration is unconfirmed for this account.',
                              'このアカウントのプッシュ登録を確認できません。'
                            )
                          )}
                          {
                            <SettingAction
                              label={t(
                                '기기 등록 다시 시도',
                                'Retry registration',
                                '登録を再試行'
                              )}
                              action={() => {
                                if (owner && current())
                                  void registerPush(owner).then(() =>
                                    setRefresh((x) => x + 1)
                                  );
                              }}
                            />
                          }
                        </>
                      ) : null}
                      {
                        <SettingAction
                          label={
                            canAsk
                              ? t('알림 허용', 'Allow notifications', '通知を許可')
                              : t(
                                  '기기 설정 열기',
                                  'Open device settings',
                                  '端末の設定を開く'
                                )
                          }
                          action={() => void permission()}
                        />
                      }
                    </>
                  )}
                  {page === 'delivery' && (
                    <>
                      {deliveryKeys.map((key) => {
                        const mode = groupMode(draft.modes, key);
                        return nav(key, mode === 'mixed' ? mixed : modeText[mode]);
                      })}
                      {topics.length > 0 && nav('muted', count(draft.muted.length))}
                      <View style={{ paddingVertical: 16 }}>
                        {note(
                          t(
                            '알림함만 선택하면 푸시 없이 알림함에 남아요. 끄면 새 알림이 저장되지 않아요.',
                            'Inbox only keeps notifications without sending a push. Off stops new entries.',
                            '一覧のみではプッシュせず一覧に残します。オフでは新しい通知を保存しません。'
                          )
                        )}
                      </View>
                    </>
                  )}
                  {page === 'muted' && (
                    <>
                      {note(
                        t(
                          '음소거한 팀과 게시글은 푸시만 꺼져요.',
                          'Muting a team or post silences push only.',
                          'チームや投稿のプッシュのみを停止します。'
                        )
                      )}
                      {topics.map((id, i) => topicControl(draft, id, i))}
                    </>
                  )}
                  {group && (
                    <>
                      {topic &&
                        (category
                          ? groupFor(category) === group
                          : group === 'community') &&
                        topicControl(draft, topic, 0)}
                      {order.map((k) => (
                        <View key={k} style={{ gap: 8, paddingVertical: 4 }}>
                          <StatsPicker
                            title={categoriesText[k]}
                            c={c}
                            minWidth={195}
                            closeLabel={cancel}
                            options={modes.map((mode) => ({
                              value: mode,
                              label: modeText[mode],
                              icon:
                                mode === 'push'
                                  ? 'bell'
                                  : mode === 'inbox'
                                    ? 'list'
                                    : 'volume-x',
                            }))}
                            selected={draft.modes[k]}
                            onSelect={(mode) => update({ modes: { [k]: mode } })}
                            trigger={(open, expanded) => (
                              <Press
                                accessibilityRole="button"
                                accessibilityState={{ expanded, disabled: busy }}
                                accessibilityLabel={categoriesText[k]}
                                accessibilityValue={{
                                  text: modeText[draft.modes[k]],
                                }}
                                disabled={busy}
                                onPress={open}
                                style={[
                                  s.row,
                                  {
                                    minHeight: 52,
                                    borderBottomWidth: StyleSheet.hairlineWidth,
                                    borderBottomColor: c.line,
                                  },
                                ]}
                              >
                                <View
                                  style={
                                    stacked
                                      ? { flex: 1, paddingVertical: 8, gap: 3 }
                                      : {
                                          flex: 1,
                                          flexDirection: 'row',
                                          gap: 10,
                                          alignItems: 'center',
                                        }
                                  }
                                >
                                  <Text
                                    style={[
                                      s.label,
                                      { color: c.ink, flexShrink: 1 },
                                      !stacked && { flex: 1 },
                                    ]}
                                  >
                                    {categoriesText[k]}
                                  </Text>
                                  <Text
                                    style={[
                                      s.caption,
                                      { color: c.link, fontWeight: '600' },
                                    ]}
                                  >
                                    {modeText[draft.modes[k]]}
                                  </Text>
                                </View>
                                <Icon
                                  name="chevrons-up-down"
                                  color={c.muted}
                                  size={16}
                                />
                              </Press>
                            )}
                          />
                          {k === 'coach' && canOpen('/coach-notify', access) ? (
                            <>
                              {note(
                                t(
                                  '코치의 먼저 말 걸기와 시간 알림 조건도 적용돼요.',
                                  'Coach check-in and schedule preferences still apply.',
                                  'コーチの声かけと時刻の設定も適用されます。'
                                )
                              )}
                              {
                                <SettingAction
                                  label={t(
                                    '코치 알림 시간과 다음 예정 보기',
                                    'Coach schedule and next reminder',
                                    'コーチの通知時刻と次回の予定'
                                  )}
                                  action={() => setCoach(true)}
                                  disabled={busy}
                                />
                              }
                            </>
                          ) : null}
                        </View>
                      ))}
                    </>
                  )}
                  {page === 'quiet' && (
                    <>
                      {block(
                        <>
                          {toggle(
                            t('방해 금지', 'Quiet hours', 'おやすみ時間を使う'),
                            draft.quiet,
                            (v) =>
                              update({
                                quiet: v,
                                ...(!v && !validQuiet(draft.start, draft.end)
                                  ? { start: '21:30', end: '08:00' }
                                  : {}),
                              })
                          )}
                          {draft.quiet ? (
                            <>
                              {clock('start', t('시작', 'Start', '開始'))}
                              {clock('end', t('종료', 'End', '終了'))}
                              {invalid
                                ? note(
                                    t(
                                      '서로 다른 시간을 24시간 형식으로 입력해 주세요.',
                                      'Use two different times in 24-hour format.',
                                      '24時間形式で異なる時刻を入力してください。'
                                    ),
                                    true
                                  )
                                : null}
                            </>
                          ) : null}
                          {note(
                            t('적용 시간대', 'Time zone', '適用する時間帯') +
                              ' · ' +
                              draft.zone
                          )}
                          {deviceZone && deviceZone !== draft.zone ? (
                            <SettingAction
                              disabled={busy}
                              label={
                                t(
                                  '현재 기기 시간대로 변경',
                                  'Use device time zone',
                                  '端末の時間帯を使用'
                                ) +
                                ' · ' +
                                deviceZone
                              }
                              action={() => update({ zone: deviceZone })}
                            />
                          ) : null}
                          {note(
                            t(
                              '이 설정은 개인 일정 알람이나 운동 타이머를 끄지 않아요.',
                              'Personal calendar alarms and workout timers keep working.',
                              '個人の予定と運動タイマーには影響しません。'
                            )
                          )}
                        </>
                      )}
                    </>
                  )}
                  {page === 'reminders' && (
                    <>
                      {Object.values(reminderGroups)
                        .flat()
                        .map((k) => (
                          <View key={k} style={s.row}>
                            <Icon
                              name={reminderIcons[k]}
                              size={24}
                              color={c.ink}
                              strokeWidth={1.85}
                            />
                            <Text style={[s.label, { flex: 1, color: c.ink }]}>
                              {reminderText[k]}
                            </Text>
                            <Text
                              style={[
                                s.label,
                                TYPE.numInline,
                                { color: draft.reminders[k] ? c.link : c.muted },
                              ]}
                            >
                              {String(reminderHours[k]).padStart(2, '0') + ':00'}
                            </Text>
                          </View>
                        ))}
                      {note(draft.zone)}
                      {note(
                        t(
                          '선택한 시간대 기준이며 종류별 수신 방법을 따라요. 습관 알림은 합쳐서 하루 1회, 최근 7일 3회까지예요. 코치 설정에 따라 더 적게 올 수 있어요.',
                          'Times use your selected time zone and delivery settings. Habit reminders are limited to one a day and three in seven days. Coach settings can further reduce them.',
                          '選択した時間帯と受信方法を使用します。習慣の通知は合計で1日1回、直近7日間に3回までです。コーチの設定によりさらに少なくなる場合があります。'
                        )
                      )}
                    </>
                  )}
                  {page === 'sound' && (
                    <>
                      {toggle(
                        t('푸시 알림 소리', 'Push sounds', 'プッシュ通知音'),
                        draft.sound,
                        (v) => update({ sound: v })
                      )}
                      {toggle(
                        t(
                          '잠금 화면에 간단한 요약 표시',
                          'Show short previews',
                          '短いプレビューを表示'
                        ),
                        draft.preview,
                        (v) => update({ preview: v })
                      )}
                      {note(
                        t(
                          '일정 메모와 건강 기록 원문은 표시하지 않아요.',
                          'Calendar notes and health records stay private.',
                          '予定のメモと健康記録の原文は表示されません。'
                        )
                      )}
                    </>
                  )}
                </>
              )
            )}
          <SettingsHeader
            title={labels[page]}
            backLabel={page === 'index' ? cancel : copy.back}
            back={back}
            disabled={busy}
            top={inset.top}
            onHeight={setHeaderHeight}
            scrolled={page === 'index' ? indexScrolled : scrolled}
            action={
              busy ? (
                <ActivityIndicator />
              ) : dirty ? (
                <SettingAction
                  label={t('저장', 'Save', '保存')}
                  action={() => void save()}
                  disabled={!enabled}
                />
              ) : null
            }
          />
        </View>
        {coach && (
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                paddingTop: inset.top,
                paddingLeft: inset.left,
                paddingRight: inset.right,
                backgroundColor: c.page,
              },
            ]}
          >
            <CoachNotifySettings embedded back="back" onBack={() => setCoach(false)} />
          </View>
        )}
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  lead: { minHeight: 61, paddingVertical: 12 },
  label: { fontSize: 15.5, fontWeight: '400', lineHeight: 20 },
  caption: { fontSize: 14, lineHeight: 17 },
  sectionBar: {
    borderTopWidth: 6,
    marginHorizontal: -SPACE.side,
    paddingHorizontal: SPACE.side,
    marginTop: 1,
    minHeight: 54,
    justifyContent: 'center',
  },
  section: { fontSize: 14, fontWeight: '600', lineHeight: 18 },
  link: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    flexShrink: 1,
  },
});
function SettingAction({
  label,
  action,
  disabled = false,
}: {
  label: string;
  action: () => void;
  disabled?: boolean;
}) {
  const c = usePalette();
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={action}
      style={s.link}
    >
      <Text style={{ ...TYPE.buttonCompact, color: disabled ? c.muted : c.link }}>
        {label}
      </Text>
    </Press>
  );
}
