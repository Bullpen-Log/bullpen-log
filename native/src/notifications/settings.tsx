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
  Switch,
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
import { READABLE } from '~/lib/layout';
import { sessionRevision, subscribeToSession, sessionChanging } from '~/lib/rpc';
import { SPACE, SURFACE, TYPE, usePalette } from '~/lib/ui';
import { loadMe } from '~/pitch/api';
import { showAppAlert } from '~/shell/app-dialog';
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

export function NotificationSettings({ onClose, topic, category }: Props) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const locale = useAppCoachLocale();
  const access = useRelease();
  const { fontScale, width } = useWindowDimensions();
  const t = (ko: string, en: string, ja: string) =>
    locale === 'en' ? en : locale === 'ja' ? ja : ko;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<NotificationPrefs | null>(null);
  const [retry, setRetry] = useState(0);
  const [failure, setFailure] = useState(false);
  const [device, setDevice] = useState<Device | null>(null);
  const [deviceError, setDeviceError] = useState(false);
  const [coach, setCoach] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [deviceZone, setZone] = useState(deviceTimeZone);
  const guard = useRef(false);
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
  }, [retry, entry]);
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

  const update = (patch: Partial<NotificationPrefs>) =>
    setDraft((old) => (old ? { ...old, ...patch } : old));
  const dirty =
    !!draft && !!loaded && JSON.stringify(draft) !== JSON.stringify(loaded.prefs);
  const permitted = !!device && isPushEnabled(device.perm);
  const canAsk = !!device && !permitted && device.perm.canAskAgain;
  const cancel = t('닫기', 'Close', '閉じる');
  const retryText = t('다시 시도', 'Retry', '再試行');
  const close = () => {
    if (guard.current) return;
    if (coach) return setCoach(false);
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
    if (!loaded || !draft || guard.current || !validPrefs(draft) || !current()) return;
    guard.current = true;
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
      guard.current = false;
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
    mechanics: t('메커니즘 · 3D', 'Mechanics & 3D', 'メカニズム・3D'),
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
    best: t('개인 최고 기록', 'Personal bests', '自己ベスト'),
  };
  const modeText = {
    push: t('푸시 + 알림함', 'Push + inbox', 'プッシュ＋一覧'),
    inbox: t('알림함만', 'Inbox only', '一覧のみ'),
    off: t('끄기', 'Off', 'オフ'),
  };
  const note = (s: string, warn = false) => (
    <Text style={{ ...TYPE.body, color: warn ? c.danger : c.muted }}>{s}</Text>
  );
  const heading = (s: string) => (
    <Text accessibilityRole="header" style={{ ...TYPE.section, color: c.ink }}>
      {s}
    </Text>
  );
  const block = (children: ReactNode) => (
    <View style={{ ...SURFACE.card, backgroundColor: c.card, boxShadow: c.float }}>
      {children}
    </View>
  );
  const toggle = (
    label: string,
    value: boolean,
    onChange: (enabled: boolean) => void
  ) => (
    <View style={s.row}>
      <Text accessible={false} style={{ ...TYPE.body, flex: 1, color: c.ink }}>
        {label}
      </Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        disabled={busy}
        trackColor={{ true: c.action }}
      />
    </View>
  );
  const clock = (key: 'start' | 'end', label: string) =>
    draft ? (
      <View style={s.row}>
        <Text style={{ ...TYPE.body, flex: 1, color: c.ink }}>{label}</Text>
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
  const paused = draft?.pauseUntil && Date.parse(draft.pauseUntil) > now;
  const topics = draft ? [...new Set([...(topic ? [topic] : []), ...draft.muted])] : [];
  const order = category
    ? [category, ...categories.filter((k) => k !== category)]
    : categories;
  const stacked = fontScale > 1.2 || width < 375;
  const enabled = dirty && !busy && !invalid && !!draft && validPrefs(draft);
  if (!valid) return null;
  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <View accessibilityViewIsModal style={{ flex: 1, backgroundColor: c.page }}>
        {coach ? (
          <CoachNotifySettings embedded back="back" onBack={() => setCoach(false)} />
        ) : (
          <>
            <View
              style={[
                s.row,
                READABLE,
                { paddingHorizontal: SPACE.side, paddingTop: 10 },
              ]}
            >
              {<SettingAction label={cancel} action={close} disabled={busy} />}
              <Text
                accessibilityRole="header"
                style={{ ...TYPE.card, flex: 1, color: c.ink, textAlign: 'center' }}
              >
                {t('알림 설정', 'Notifications', '通知設定')}
              </Text>
              {busy ? (
                <ActivityIndicator />
              ) : (
                <SettingAction
                  label={t('저장', 'Save', '保存')}
                  action={() => void save()}
                  disabled={!enabled}
                />
              )}
            </View>
            <ScrollView
              automaticallyAdjustKeyboardInsets
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                READABLE,
                { gap: 16, padding: SPACE.side, paddingBottom: inset.bottom + 38 },
              ]}
            >
              {failure ? (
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
                  {topic &&
                    block(
                      <>
                        {heading(
                          topic.startsWith('team:')
                            ? t('이 팀', 'This team', 'このチーム')
                            : t('이 게시글', 'This post', 'この投稿')
                        )}
                        {toggle(
                          t(
                            '이 주제의 푸시 끄기',
                            'Mute this topic',
                            'このトピックをミュート'
                          ),
                          draft.muted.includes(topic),
                          () => update({ muted: toggleMuted(draft.muted, topic) })
                        )}
                        {note(
                          t(
                            '다른 팀과 게시글의 푸시 설정은 그대로예요.',
                            'Other teams and posts are unaffected.',
                            'ほかのチームや投稿には影響しません。'
                          )
                        )}
                      </>
                    )}
                  {block(
                    <>
                      {heading(t('이 기기의 알림', 'On this device', 'この端末の通知'))}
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
                  {heading(
                    t('종류별 수신 방법', 'Delivery by category', '種類別の受信方法')
                  )}
                  {block(
                    <>
                      {order.map((k) => (
                        <View key={k} style={{ gap: 8, paddingVertical: 4 }}>
                          <Text style={{ ...TYPE.card, color: c.ink }}>
                            {categoriesText[k]}
                          </Text>
                          <View
                            style={{
                              flexDirection: stacked ? 'column' : 'row',
                              gap: 4,
                              backgroundColor: c.chip,
                              borderRadius: 17,
                              padding: 3,
                            }}
                          >
                            {modes.map((mode) => {
                              const selected = draft.modes[k] === mode;
                              return (
                                <Press
                                  key={mode}
                                  select
                                  selected={selected}
                                  accessibilityRole="radio"
                                  accessibilityState={{ checked: selected }}
                                  accessibilityLabel={
                                    categoriesText[k] + ', ' + modeText[mode]
                                  }
                                  disabled={busy}
                                  onPress={() =>
                                    update({ modes: { ...draft.modes, [k]: mode } })
                                  }
                                  style={{
                                    flex: stacked
                                      ? undefined
                                      : mode === 'push'
                                        ? 1.4
                                        : mode === 'inbox'
                                          ? 1.1
                                          : 0.7,
                                    padding: 7,
                                    minHeight: 44,
                                    borderRadius: 14,
                                    backgroundColor: selected
                                      ? c.action
                                      : 'transparent',
                                    justifyContent: 'center',
                                  }}
                                >
                                  <Text
                                    style={{
                                      textAlign: 'center',
                                      fontSize: 14,
                                      fontWeight: '600',
                                      color: selected ? c.onAction : c.ink,
                                    }}
                                  >
                                    {modeText[mode]}
                                  </Text>
                                </Press>
                              );
                            })}
                          </View>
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
                  {heading(t('조용한 시간', 'Quiet hours', 'おやすみ時間'))}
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
                      {toggle(
                        t(
                          '운동 중에는 알림함에만 모으기',
                          'Inbox only during workouts',
                          '運動中は一覧にのみ配信'
                        ),
                        draft.workout,
                        (v) => update({ workout: v })
                      )}
                      {toggle(
                        t(
                          '당일 팀 일정이 바뀌면 예외 허용',
                          'Allow changes to today’s team schedule',
                          '当日のチーム予定変更は例外とする'
                        ),
                        draft.urgent,
                        (v) => update({ urgent: v })
                      )}
                      {note(
                        t(
                          '이 설정은 개인 일정 알람이나 운동 타이머를 끄지 않아요.',
                          'Personal calendar alarms and workout timers keep working.',
                          '個人の予定と運動タイマーには影響しません。'
                        )
                      )}
                    </>
                  )}
                  {block(
                    <>
                      {heading(
                        t(
                          '푸시 일시 중지',
                          'Pause push notifications',
                          'プッシュ通知を一時停止'
                        )
                      )}
                      {paused && draft.pauseUntil
                        ? note(
                            t('다시 시작', 'Resume', '再開') +
                              ' · ' +
                              new Date(draft.pauseUntil).toLocaleString(locale, {
                                timeZone: draft.zone,
                              })
                          )
                        : null}
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
                        {paused ? (
                          <SettingAction
                            label={t('지금 다시 시작', 'Resume now', '今すぐ再開')}
                            action={() => update({ pauseUntil: null })}
                          />
                        ) : (
                          ([1, 8, 24, 168] as const).map((hours) => (
                            <View key={hours}>
                              {
                                <SettingAction
                                  label={
                                    hours === 168
                                      ? t('일주일', '1 week', '1週間')
                                      : hours + t('시간', ' h', '時間')
                                  }
                                  action={() =>
                                    update({
                                      pauseUntil: new Date(
                                        Date.now() + hours * 3600000
                                      ).toISOString(),
                                    })
                                  }
                                />
                              }
                            </View>
                          ))
                        )}
                      </View>
                    </>
                  )}
                  {heading(t('선택 알림', 'Optional reminders', '任意のリマインダー'))}
                  {block(
                    <>
                      {note(
                        t(
                          '선택한 시간대 기준이며 위에서 고른 수신 방법을 따라요. 습관 알림은 합쳐서 하루 1회, 최근 7일 3회까지예요. 코치 설정에 따라 더 적게 올 수 있어요.',
                          'Times use your selected time zone and delivery settings. Habit reminders are limited to one a day and three in seven days. Coach settings can further reduce them.',
                          '選択した時間帯と受信方法を使用します。習慣の通知は合計で1日1回、直近7日間に3回までです。コーチの設定によりさらに少なくなる場合があります。'
                        )
                      )}
                      {reminders.map((k) => (
                        <View key={k}>
                          {toggle(
                            reminderText[k] +
                              ' · ' +
                              String(reminderHours[k]).padStart(2, '0') +
                              ':00',
                            draft.reminders[k],
                            (v) => update({ reminders: { ...draft.reminders, [k]: v } })
                          )}
                        </View>
                      ))}
                    </>
                  )}
                  {heading(
                    t('소리와 미리보기', 'Sound & previews', 'サウンドとプレビュー')
                  )}
                  {block(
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
                  {topics.some((k) => k !== topic)
                    ? block(
                        <>
                          {heading(
                            t('푸시를 끈 주제', 'Muted topics', 'ミュート中のトピック')
                          )}
                          {topics
                            .filter((k) => k !== topic)
                            .map((k) => (
                              <View key={k}>
                                {toggle(
                                  (k.startsWith('team:')
                                    ? t('팀', 'Team', 'チーム')
                                    : t('게시글', 'Post', '投稿')) +
                                    ' · ' +
                                    k.slice(-6),
                                  true,
                                  () => update({ muted: toggleMuted(draft.muted, k) })
                                )}
                              </View>
                            ))}
                        </>
                      )
                    : null}
                </>
              )}
            </ScrollView>
          </>
        )}
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: {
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
      <Text style={{ ...TYPE.button, color: disabled ? c.muted : c.link }}>
        {label}
      </Text>
    </Press>
  );
}
