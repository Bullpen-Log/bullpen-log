import type { Topic, ItemChange } from '@/lib/coach/delegation';
import { notifyStatusOf, notifyStatusText } from '~/coach/notify-status';
import { DatePicker, Host } from '@expo/ui/swift-ui';
import { datePickerStyle } from '@expo/ui/swift-ui/modifiers';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { loadCoachNotify, replyCoachNudge, setCoachNotify } from '@/app/actions/coach-notify';
import { coachName } from '@/lib/coach/names';
import type { NotifyPatch } from '@/lib/coach/notify-prefs';
import type { CoachNotifyView } from '@/lib/coach/notify-view';
import { nudgeBody } from '@/lib/coach/proactive-copy';
import { useAppCoachLocale } from '~/lib/app-language';
import { READABLE } from '~/lib/layout';
import { TYPE, usePalette, useTheme, withAlpha, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';
import { CoachGlassButton } from './coach-glass';
import { CoachMark } from './coach-mark';
import { coachRpc } from './coach-rpc';
import { coachCopy, notifyErrorText, type CoachCopy } from './i18n';
import {
  dateKeyLabel,
  dateOfMinute,
  disablePatch,
  enablePatch,
  enableTz,
  eveningPatch,
  habitDaysLabel,
  habitPatch,
  hmOf,
  kindWhen,
  itemPatch,
  minuteOf,
  modePatch,
  notifyViewOf,
  parseHm,
  patchToast,
  pausePatch,
  pausedNow,
  previewPatch,
  quietPatch,
  roughPatch,
  ruleKind,
  rulePatch,
  startPatch,
  tzPatch,
  weeklyPatch,
} from './notify-model';

/**
 * 코치 알림 시간(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 4절) — 코치 설정의 '코치가 먼저 말 걸기' 밑 줄에서 연다(코치 창 안),
 * 주소로는 app/coach-notify.tsx. 시간 알림은 사용자가 따로 켠 뒤에만 — 켤 때 계정 시간대를 확인받는다(이 기기 시간대를 보여 주고 함께 보낸다).
 * 지금 코치가 보내는 알림과 잠금 화면 기본 문장(lib/coach/proactive-copy.ts nudgeBody — 생성 AI 없음)을 보여 주고, 필요한 시각만 정한다.
 * 김강단 거친 잠금 화면 문구는 강한 표현과 따로, 그 문구를 보고 확인한 때만. 습관 시각 제안은 묻는 카드 — 정하기 · 넘기기.
 * 오늘 '이미 했음' · '오늘 건너뛰기'는 그날 시작 알림만 막는다(운동 기록을 쓰지 않는다). 저장은 한 번에 하나, 서버가 돌려준 값을 그린다.
 * 바꾸기 모양은 notify-model.ts(순수, 시험 있음). 글은 i18n.ts.
 */
type LoadResult = Awaited<ReturnType<typeof loadCoachNotify>>;
type SetResult = Awaited<ReturnType<typeof setCoachNotify>>;
type ReplyResult = Awaited<ReturnType<typeof replyCoachNudge>>;
type Picker = { title: string; minute: number; apply: (minute: number) => void };
type Confirm = { kind: 'tz'; tz: string } | { kind: 'rough' };

export function CoachNotifySettings({ embedded = false, back, onBack }: { embedded?: boolean; back: 'back' | 'close'; onBack: () => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const locale = useAppCoachLocale();
  /* 상태 한 줄의 기준 시각 — 화면을 연 때(그리는 동안 바뀌지 않게) */
  const [expanded, setExpanded] = useState<Topic | null>(null);
  const [openedAt] = useState(() => new Date());
  const t = coachCopy(locale);
  const [view, setView] = useState<CoachNotifyView | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const confirmTitle = useRef<ComponentRef<typeof View>>(null);
  const focused = useIsFocused();

  useEffect(() => {
    if (!focused) return;
    let current = true;
    void coachRpc<LoadResult>('coach-notify.loadCoachNotify').then(
      (r) => {
        if (!current) return;
        const v = r.ok ? notifyViewOf(r.view) : null;
        setView(v);
        setFailed(!v);
      },
      () => current && setFailed(true)
    );
    return () => {
      current = false;
    };
  }, [focused, attempt]);

  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => {
      if (confirmTitle.current) AccessibilityInfo.sendAccessibilityEvent?.(confirmTitle.current, 'focus');
    }, 120);
    return () => clearTimeout(timer);
  }, [confirm]);

  const kangName = coachName('kang', locale).full;
  /** 바꾸기 하나 — 한 번에 하나. 서버가 돌려준 값을 그리고, 실패하면 까닭을 그 언어로 */
  async function save(patch: NotifyPatch | null) {
    if (!patch || lock.current) return;
    lock.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const r = await coachRpc<SetResult>('coach-notify.setCoachNotify', patch);
      const next = r.ok ? notifyViewOf(r.view) : null;
      if (r.ok && next) {
        setView(next);
        setConfirm(null);
        if (patch.item) setExpanded(null);
        const said = patchToast(t, patch);
        AccessibilityInfo.announceForAccessibility(said);
        toast(said);
      } else {
        if (!r.ok && r.view && patch.item) {
          const latest = notifyViewOf(r.view);
          if (latest) setView(latest);
        }
        const said = !r.ok && patch.item && r.code === 'invalid' ? t.notifyItemStale : notifyErrorText(t, r.ok ? undefined : r.code, kangName);
        setProblem(said);
        AccessibilityInfo.announceForAccessibility(said);
      }
    } catch {
      setProblem(t.notifySaveFailed);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  /** 오늘 시작 알림 막기 — 운동 기록은 쓰지 않는다 */
  async function reply(kind: 'done' | 'skip') {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setProblem(null);
    try {
      /* 그 화면의 날짜를 함께 — 자정을 넘겨 열어 둔 화면이 다음 날에 답하지 않게(감사 10, 날짜 없는 꼴은 옛 앱만) */
      const r = await coachRpc<ReplyResult>('coach-notify.replyCoachNudge', view ? { kind, date: view.today } : kind);
      if (!r.ok) {
        setProblem(r.code === 'expired' || r.code === 'not-found' ? t.kangBannerExpired : t.notifyReplyFailed);
        return;
      }
      setView((cur) => (cur ? { ...cur, todayReply: kind } : cur));
      AccessibilityInfo.announceForAccessibility(t.notifyReplyDone);
      toast(t.notifyReplyDone);
    } catch {
      setProblem(t.notifyReplyFailed);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const pickTime = (title: string, minute: number, apply: (m: number) => void) => setPicker({ title, minute, apply });

  function toggleOn(on: boolean) {
    if (!view) return;
    if (!on) return void save(disablePatch());
    const tz = enableTz(view);
    if (!tz) return setProblem(t.notifyTzMissing);
    setConfirm({ kind: 'tz', tz });
  }

  const body = (() => {
    if (!view) return null;
    if (confirm?.kind === 'tz')
      return (
        <ConfirmCard c={c} titleRef={confirmTitle} title={t.notifyTzTitle} body={t.notifyTzBody(confirm.tz)} cancel={t.cancel} confirm={t.notifyTzConfirm} busy={busy}
          onCancel={() => setConfirm(null)} onConfirm={() => void save(enablePatch(confirm.tz))} />
      );
    if (confirm?.kind === 'rough')
      return (
        <ConfirmCard c={c} titleRef={confirmTitle} title={t.notifyRoughTitle} body={t.notifyRoughBody} cancel={t.cancel} confirm={t.notifyRoughConfirm} busy={busy}
          onCancel={() => setConfirm(null)} onConfirm={() => void save(roughPatch(view, true))}
          sample={{ label: t.notifyRoughSampleLabel, text: view.roughSample }} />
      );
    const controls = (kind: Topic, enabled?: boolean) => {
      const item = view.items?.find(x => x.kind === kind);
      if (!view.on || !item) return null;
      const label = kind === 'workout-offer' ? t.notifyOfferName : t.notifyKindName[kind];
      const actions = t.notifyItemActions;
      const mode = enabled === false ? 'off' : item.once ? 'once' : 'repeat';
      const options: ItemChange['action'][] = enabled === undefined ? [] : ['once', 'repeat', 'off'];
      if (enabled !== false) {
        if (item.resumeOn) options.push('resume');
        else options.push('today', 'week');
      }
      const summary = item.resumeOn && enabled !== false
        ? [enabled === undefined ? '' : actions[mode], t.notifyItemFrom + ' ' + dateKeyLabel(t, item.resumeOn)].filter(Boolean).join(' · ')
        : enabled === undefined ? t.on : actions[mode];
      const open = expanded === kind;
      return (
        <View>
          <Press accessibilityRole="button" accessibilityLabel={label + ', ' + summary} accessibilityState={{ expanded: open }}
            disabled={busy} onPress={() => setExpanded(open ? null : kind)}
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 6 }}>
            <Text style={[TYPE.sub, { color: c.link, flexShrink: 1, fontWeight: '600' }]}>{summary}</Text>
            <Icon name={open ? 'chevron-down' : 'chevron-right'} size={15} color={c.muted} />
          </Press>
          {open && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {options.map(action => {
              const chosen = enabled !== undefined && action === mode;
              return (
                <Press key={action} accessibilityRole="button" accessibilityLabel={label + ', ' + actions[action]}
                  accessibilityState={{ selected: chosen }} disabled={busy || chosen}
                  onPress={() => void save(itemPatch(view, kind, action))}
                  style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 12,
                    borderWidth: 1, borderColor: chosen ? c.link : c.line, backgroundColor: c.raised }}>
                  <Text style={[TYPE.sub, { color: chosen ? c.link : c.ink, fontWeight: '600' }]}>{actions[action]}</Text>
                </Press>
              );
            })}
          </View>}
        </View>
      );
    };
    const name = coachName(view.coach, locale);
    const paused = pausedNow(view);
    /* 지금 상태 한 줄(UX-135 7) — 정해진 시각 알림인지 기록에 반응하는 알림만인지, 다음 후보와 그 조건. 화면을 연 때 기준 */
    const status = notifyStatusText(locale, notifyStatusOf(view, openedAt));
    return (
      <>
        <View style={[st.card, { backgroundColor: c.skyTint }]} accessible accessibilityLiveRegion="polite">
          <Text style={[TYPE.body, { color: c.ink }]}>{status}</Text>
        </View>
        {!view.nudges && <Note c={c} tone="warn" text={t.notifyUmbrellaOff} />}
        {!view.hasPush && <Note c={c} tone="warn" text={t.notifyNoPush} />}
        <Group c={c}>
          <View style={st.row}>
            <Icon name="bell" size={19} color={c.link} />
            <View style={st.grow}>
              <Text style={[TYPE.body, { color: c.ink }]}>{t.notifySwitch}</Text>
              <Text style={[TYPE.sub, { color: c.muted }]}>{t.notifySwitchSub}</Text>
            </View>
            <Switch disabled={busy} accessibilityLabel={t.notifySwitch} value={view.on} onValueChange={toggleOn} trackColor={{ true: c.action }} />
          </View>
          {view.on && (
            <View style={[st.row, st.divided, { borderColor: c.line }]}>
              <Icon name="map-pin" size={19} color={c.link} />
              <View style={st.grow}>
                <Text style={[TYPE.body, { color: c.ink }]}>{t.notifyTzRow}</Text>
                <Text style={[TYPE.sub, { color: c.muted }]}>{view.tz ?? t.none}</Text>
                {view.deviceTz && view.deviceTz !== view.tz ? (
                  <ActionButton compact tone="secondary" label={t.notifyTzUseDevice(view.deviceTz)} disabled={busy} onPress={() => void save(tzPatch(view.deviceTz!))} style={st.inlineAction} />
                ) : null}
              </View>
            </View>
          )}
        </Group>

        <Section c={c} title={t.notifyKindsHeading(name.full)}>
          <Group c={c}>
            {view.kinds.map((kind, i) => (
              <View key={kind} style={[st.block, i > 0 && [st.divided, { borderColor: c.line }]]}>
                <Text style={[TYPE.body, { color: c.ink, fontWeight: '700' }]}>{t.notifyKindName[kind]}</Text>
                <Text style={[TYPE.sub, { color: c.muted }]}>{kindWhen(t, view, kind)}</Text>
                {kind !== 'weekly' && controls(kind)}
                <View style={[st.quote, { borderColor: c.line, backgroundColor: c.page }]} accessible accessibilityLabel={`${t.notifyLockLabel}, ${nudgeBody(kind, locale).body}`}>
                  <Text style={[TYPE.sub, { color: c.muted }]}>{t.notifyLockLabel}</Text>
                  <Text style={[TYPE.body, { color: c.ink }]}>{nudgeBody(kind, locale).body}</Text>
                </View>
              </View>
            ))}
          </Group>
        </Section>

        {view.on && (
          <>
            {view.habit && (
              <View style={[st.card, { backgroundColor: c.skyTint }]}>
                <Text accessibilityRole="header" style={[TYPE.body, { color: c.ink, fontWeight: '700' }]}>
                  {t.notifyHabitTitle(habitDaysLabel(t, view.habit.days), t.timeOfDay(view.habit.minute))}
                </Text>
                <Text style={[TYPE.sub, { color: c.muted }]}>{t.notifyHabitSub}</Text>
                <View style={st.actions}>
                  <ActionButton compact tone="secondary" label={t.notifyHabitDismiss} disabled={busy} onPress={() => void save(habitPatch('dismiss'))} />
                  <ActionButton compact label={t.notifyHabitConfirm} disabled={busy} onPress={() => void save(habitPatch('confirm'))} />
                </View>
              </View>
            )}

            {view.coach === 'kang' && (
              <Section c={c} title={t.notifyTodayHeading}>
                <View style={[st.card, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15), borderWidth: StyleSheet.hairlineWidth }]}>
                  {view.todayReply ? (
                    <Text accessibilityLiveRegion="polite" style={[TYPE.body, { color: c.ink }]}>
                      {view.todayReply === 'done' ? t.notifyTodayDoneState : t.notifyTodaySkipState}
                    </Text>
                  ) : (
                    <>
                      <Text style={[TYPE.sub, { color: c.muted }]}>{t.notifyTodayHint}</Text>
                      <View style={st.actions}>
                        <ActionButton compact tone="secondary" label={t.notifyTodayDone} disabled={busy} onPress={() => void reply('done')} />
                        <ActionButton compact tone="secondary" label={t.notifyTodaySkip} disabled={busy} onPress={() => void reply('skip')} />
                      </View>
                    </>
                  )}
                </View>
              </Section>
            )}

            {view.kinds.includes('kang-start') && (
              <Section c={c} title={t.notifyStartHeading} sub={t.notifyStartSub}>
                <Group c={c}>
                  {view.start.map((minute, day) => {
                    const dayName = t.weekdayNamesSunFirst[day] ?? '';
                    const value = minute === null ? t.none : t.timeOfDay(minute);
                    return (
                      <View key={day} style={[st.row, day > 0 && [st.divided, { borderColor: c.line }]]}>
                        <Press
                          accessibilityRole="button"
                          accessibilityLabel={t.notifyStartA11y(dayName, value)}
                          accessibilityHint={t.notifySetTime}
                          disabled={busy}
                          onPress={() => pickTime(dayName, minute ?? 19 * 60, (m) => void save(startPatch(day, m)))}
                          style={st.pressRow}
                        >
                          <Text style={[TYPE.body, st.grow, { color: c.ink }]}>{dayName}</Text>
                          <Text style={[TYPE.body, { color: minute === null ? c.muted : c.link, fontWeight: '600' }]}>{value}</Text>
                        </Press>
                        {minute !== null && (
                          <Press accessibilityRole="button" accessibilityLabel={`${dayName} ${t.notifyClearTime}`} disabled={busy} onPress={() => void save(startPatch(day, null))} style={st.iconHit}>
                            <Icon name="x" size={16} color={c.muted} />
                          </Press>
                        )}
                      </View>
                    );
                  })}
                </Group>
              </Section>
            )}

            {view.kinds.includes('choi-evening') && (
              <Section c={c} title={t.notifyEveningHeading}>
                <Group c={c}>
                  <TimeRow c={c} icon="moon" label={t.notifyEveningHeading} value={t.timeOfDay(view.evening)} disabled={busy} hint={t.notifySetTime}
                    onPress={() => pickTime(t.notifyEveningHeading, view.evening, (m) => void save(eveningPatch(m)))} />
                </Group>
              </Section>
            )}

            <Section c={c} title={t.notifyWeeklyHeading}>
              <Group c={c}>
                <View accessibilityRole="radiogroup" style={[st.block, st.days]}>
                  {t.weekdaysSunFirst.map((d, day) => {
                    const on = view.weekly.day === day;
                    return (
                      <Press
                        key={day}
                        accessibilityRole="radio"
                        accessibilityLabel={t.weekdayNamesSunFirst[day]}
                        accessibilityState={{ checked: on, disabled: busy }}
                        disabled={busy}
                        onPress={() => void save(weeklyPatch(day, view.weekly.minute))}
                        style={[st.day, { borderColor: on ? c.action : c.line, backgroundColor: on ? withAlpha(c.action, 0.12) : c.card }]}
                      >
                        <Text style={[TYPE.sub, { color: on ? c.action : c.ink, fontWeight: on ? '700' : '500' }]}>{d}</Text>
                      </Press>
                    );
                  })}
                </View>
                <TimeRow c={c} icon="calendar-days" label={t.weekdayNamesSunFirst[view.weekly.day] ?? ''} value={t.timeOfDay(view.weekly.minute)} disabled={busy} hint={t.notifySetTime} divided
                  onPress={() => pickTime(t.notifyWeeklyHeading, view.weekly.minute, (m) => void save(weeklyPatch(view.weekly.day, m)))} />
              </Group>
            </Section>

            <Section c={c} title={t.notifyQuietHeading} sub={t.notifyQuietSub}>
              <Group c={c}>
                <TimeRow c={c} icon="moon-star" label={t.notifyQuietStart} value={t.timeOfDay(view.quiet.start)} disabled={busy} hint={t.notifySetTime}
                  onPress={() => pickTime(`${t.notifyQuietHeading} · ${t.notifyQuietStart}`, view.quiet.start, (m) => void save(quietPatch(m, view.quiet.end)))} />
                <TimeRow c={c} icon="sun" label={t.notifyQuietEnd} value={t.timeOfDay(view.quiet.end)} disabled={busy} hint={t.notifySetTime} divided
                  onPress={() => pickTime(`${t.notifyQuietHeading} · ${t.notifyQuietEnd}`, view.quiet.end, (m) => void save(quietPatch(view.quiet.start, m)))} />
              </Group>
            </Section>

            {!!view.rules?.length && (
              <Section c={c} title={t.notifyRulesHeading} sub={`${t.notifyRulesSub} ${t.notifyRuleZone(view.tz ?? '', t.timeOfDay(view.quiet.start), t.timeOfDay(view.quiet.end))}`}>
                <Group c={c}>
                  {view.rules.map((r, i) => (
                    <View key={r.id} style={[st.row, i > 0 && [st.divided, { borderColor: c.line }]]}>
                      <View style={st.grow}>
                        <Text style={[TYPE.body, { color: c.ink }]}>{t.notifyKindName[ruleKind(r.id)]}</Text>
                        <Text style={[TYPE.sub, { color: c.muted }]}>{kindWhen(t, view, ruleKind(r.id))}</Text>
                        {controls(ruleKind(r.id), r.on)}
                        {r.stale ? <Text style={[TYPE.sub, { color: c.danger }]}>{t.notifyRuleStale}</Text> : null}
                      </View>
                      {!view.items?.some(x => x.kind === ruleKind(r.id)) && <Switch disabled={busy} accessibilityLabel={t.notifyKindName[ruleKind(r.id)]} accessibilityHint={kindWhen(t, view, ruleKind(r.id))} value={r.on}
                        onValueChange={(on) => void save(rulePatch(r.id, on))} trackColor={{ true: c.action }} />}
                    </View>
                  ))}
                  {view.items?.some(x => x.kind === 'workout-offer') && (
                    <View style={[st.block, st.divided, { borderColor: c.line }]}>
                      <Text style={[TYPE.body, { color: c.ink }]}>{t.notifyOfferName}</Text>
                      <Text style={[TYPE.sub, { color: c.muted }]}>{t.notifyOfferWhen}</Text>
                      {controls('workout-offer')}
                    </View>
                  )}
                </Group>
                {!!view.ruleLog?.length && (
                  <View style={[st.card, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15), borderWidth: StyleSheet.hairlineWidth }]}>
                    <Text accessibilityRole="header" style={[TYPE.sub, { color: c.ink, fontWeight: '700' }]}>{t.notifyRuleLogHeading}</Text>
                    {view.ruleLog.map((x) => (
                      <Text key={x.id} style={[TYPE.sub, { color: c.muted }]}>
                        {[dateKeyLabel(t, x.on), t.notifyKindName[ruleKind(x.rule)], x.result === 'sent' ? t.notifyRuleSent : x.result === 'waiting' ? t.notifyRuleWaiting : t.notifyRuleStopped].join(' · ')}
                      </Text>
                    ))}
                  </View>
                )}
              </Section>
            )}

            <Section c={c} title={t.notifyModeHeading} sub={view.mode === 'brief' ? t.notifyModeBriefSub : t.notifyModeNormalSub}>
              <Segments c={c} disabled={busy} value={view.mode} options={[['normal', t.notifyModeNormal], ['brief', t.notifyModeBrief]]} onPick={(m) => void save(modePatch(m))} />
            </Section>

            <Section c={c} title={t.notifyPreviewHeading} sub={t.notifyPreviewSub(coachName('choi', locale).full)}>
              <Segments c={c} disabled={busy} value={view.preview} options={[['private', t.notifyPreviewPrivate], ['summary', t.notifyPreviewSummary]]} onPick={(p) => void save(previewPatch(p))} />
            </Section>

            {(view.roughAvailable || view.roughPush) && (
              <Section c={c} title={t.notifyRoughHeading}>
                <Group c={c}>
                  <View style={st.row}>
                    <Icon name="flame" size={19} color={c.link} />
                    <Text style={[TYPE.sub, st.grow, { color: c.muted }]}>{t.notifyRoughSub(kangName)}</Text>
                    <Switch
                      disabled={busy || (!view.roughPush && !view.roughAvailable)}
                      accessibilityLabel={t.notifyRoughHeading}
                      value={view.roughPush}
                      onValueChange={(on) => (on ? setConfirm({ kind: 'rough' }) : void save(roughPatch(view, false)))}
                      trackColor={{ true: c.action }}
                    />
                  </View>
                </Group>
              </Section>
            )}

            <Section c={c} title={t.notifyPauseHeading}>
              <View style={[st.card, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15), borderWidth: StyleSheet.hairlineWidth }]}>
                {paused && view.pausedUntil ? <Text style={[TYPE.body, { color: c.ink }]}>{t.notifyPausedUntil(dateKeyLabel(t, view.pausedUntil))}</Text> : null}
                <View style={st.actions}>
                  {paused ? (
                    <ActionButton compact tone="secondary" label={t.notifyResume} disabled={busy} onPress={() => void save(pausePatch('off'))} />
                  ) : (
                    <ActionButton compact tone="secondary" label={t.notifyPauseWeek} disabled={busy} onPress={() => void save(pausePatch('week'))} />
                  )}
                  <ActionButton compact tone="secondary" label={t.notifyTurnOff} disabled={busy} onPress={() => void save(disablePatch())} />
                </View>
              </View>
            </Section>
          </>
        )}
      </>
    );
  })();

  return (
    <View style={[st.screen, { backgroundColor: c.page, paddingLeft: inset.left, paddingRight: inset.right }]}>
      <View style={[st.header, { paddingTop: embedded ? 23 : 12 }]}>
        <CoachGlassButton c={c} icon={back === 'back' ? 'chevron-left' : 'x'} label={back === 'back' ? t.settingsBack : t.close} disabled={busy} onPress={onBack} />
        <Text accessibilityRole="header" style={[TYPE.card, st.heading, { color: c.ink }]}>
          {t.notifyTitle}
        </Text>
        <View style={st.brand}>
          <CoachMark size={24} />
        </View>
      </View>
      <ScrollView key={confirm?.kind ?? 'notify'} contentContainerStyle={[st.body, READABLE, { paddingBottom: inset.bottom + 20 }]}>
        {!view && !failed && <ActivityIndicator color={c.action} />}
        {failed && (
          <View style={st.section}>
            <Text style={[TYPE.body, { color: c.ink }]}>{t.notifyLoadFailed}</Text>
            <ActionButton
              label={t.recheck}
              compact
              tone="secondary"
              onPress={() => {
                setFailed(false);
                setAttempt((x) => x + 1);
              }}
            />
          </View>
        )}
        {problem ? <Note c={c} tone="danger" text={problem} live /> : null}
        {body}
      </ScrollView>
      {picker && <TimePicker c={c} t={t} picker={picker} onClose={() => setPicker(null)} />}
    </View>
  );
}

function Section({ c, title, sub, children }: { c: Palette; title: string; sub?: string; children: ReactNode }) {
  return (
    <View style={st.section}>
      <Text accessibilityRole="header" style={[TYPE.card, { color: c.muted }]}>
        {title}
      </Text>
      {children}
      {sub ? <Text style={[TYPE.sub, { color: c.muted }]}>{sub}</Text> : null}
    </View>
  );
}

function Group({ c, children }: { c: Palette; children: ReactNode }) {
  return <View style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>{children}</View>;
}

function Note({ c, tone, text, live = false }: { c: Palette; tone: 'warn' | 'danger'; text: string; live?: boolean }) {
  return (
    <View style={[st.card, { backgroundColor: c.warnBg, borderColor: c.warnLine, borderWidth: 1 }]} accessibilityLiveRegion={live ? 'polite' : 'none'}>
      <Text style={[TYPE.body, { color: tone === 'danger' ? c.danger : c.ink }]}>{text}</Text>
    </View>
  );
}

function TimeRow({ c, icon, label, value, hint, disabled, divided = false, onPress }: {
  c: Palette;
  icon: IconName;
  label: string;
  value: string;
  hint: string;
  disabled: boolean;
  divided?: boolean;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={onPress}
      style={[st.row, divided && [st.divided, { borderColor: c.line }], { opacity: disabled ? 0.6 : 1 }]}
    >
      <Icon name={icon} size={19} color={c.link} />
      <Text style={[TYPE.body, st.grow, { color: c.ink }]}>{label}</Text>
      <Text style={[TYPE.body, { color: c.link, fontWeight: '600' }]}>{value}</Text>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </Press>
  );
}

function Segments<T extends string>({ c, value, options, disabled, onPick }: { c: Palette; value: T; options: [T, string][]; disabled: boolean; onPick: (v: T) => void }) {
  return (
    <View accessibilityRole="radiogroup" style={st.segments}>
      {options.map(([v, label]) => {
        const on = v === value;
        return (
          <Press
            key={v}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => (on ? undefined : onPick(v))}
            style={[st.segment, { borderColor: on ? c.action : c.line, backgroundColor: on ? withAlpha(c.action, 0.12) : c.card }]}
          >
            <Text style={[TYPE.body, { color: on ? c.action : c.ink, fontWeight: on ? '700' : '500', textAlign: 'center' }]}>{label}</Text>
          </Press>
        );
      })}
    </View>
  );
}

function ConfirmCard({ c, titleRef, title, body, cancel, confirm, busy, onCancel, onConfirm, sample }: {
  c: Palette;
  titleRef: Ref<ComponentRef<typeof View>>;
  title: string;
  body: string;
  cancel: string;
  confirm: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  sample?: { label: string; text: string };
}) {
  return (
    <View style={[st.card, { backgroundColor: c.warnBg, borderColor: c.warnLine, borderWidth: 1 }]} accessibilityViewIsModal onAccessibilityEscape={onCancel}>
      <View ref={titleRef} accessible accessibilityRole="header" accessibilityLabel={title}>
        <Text style={[TYPE.card, { color: c.ink }]}>{title}</Text>
      </View>
      <Text style={[TYPE.body, { color: c.ink }]}>{body}</Text>
      {sample ? (
        <View style={[st.quote, { borderColor: c.line, backgroundColor: c.card }]} accessible accessibilityLabel={`${sample.label}, ${sample.text}`}>
          <Text style={[TYPE.sub, { color: c.muted }]}>{sample.label}</Text>
          <Text style={[TYPE.body, { color: c.ink }]}>{sample.text}</Text>
        </View>
      ) : null}
      <View style={st.actions}>
        <ActionButton compact tone="secondary" label={cancel} disabled={busy} onPress={onCancel} />
        <ActionButton compact label={confirm} busy={busy} disabled={busy} onPress={onConfirm} />
      </View>
    </View>
  );
}

/** 시각 고르기 — 창 안의 판(두 번째 시트를 띄우지 않는다, calendar/event-fields.tsx 와 같은 방식). 고른 뒤 [선택 완료]를 눌러야 저장 */
function TimePicker({ c, t, picker, onClose }: { c: Palette; t: CoachCopy; picker: Picker; onClose: () => void }) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const [date, setDate] = useState(() => dateOfMinute(picker.minute));
  const [raw, setRaw] = useState(() => hmOf(picker.minute));
  const typed = parseHm(raw);
  const ios = Platform.OS === 'ios';
  const apply = () => {
    const m = ios ? minuteOf(date) : typed;
    if (m === null) return;
    onClose();
    picker.apply(m);
  };
  return (
    <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[StyleSheet.absoluteFill, st.pickerVeil]}>
      <Animated.View entering={reduce ? undefined : FadeIn.duration(180)} style={[st.pickerSheet, { backgroundColor: c.page }]}>
        <View style={st.pickerHead}>
          <Text accessibilityRole="header" style={[TYPE.card, st.grow, { color: c.ink }]}>
            {picker.title || t.notifyTimeTitle}
          </Text>
          <Press accessibilityRole="button" accessibilityLabel={t.notifyTimeCancelA11y} onPress={onClose} style={st.iconHit}>
            <Icon name="x" size={20} color={c.muted} />
          </Press>
        </View>
        {ios ? (
          <Host colorScheme={theme === 'light' ? 'light' : 'dark'} seedColor={c.action} style={st.wheel}>
            <DatePicker title={t.notifyTimeTitle} selection={date} displayedComponents={['hourAndMinute']} onDateChange={setDate} modifiers={[datePickerStyle('wheel')]} />
          </Host>
        ) : (
          <TextInput
            accessibilityLabel={t.notifyTimeInputA11y}
            value={raw}
            onChangeText={setRaw}
            placeholder="HH:MM"
            style={[st.timeInput, { backgroundColor: c.card, color: c.ink }]}
          />
        )}
        <ActionButton label={t.notifyTimeApply} disabled={!ios && typed === null} onPress={apply} />
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 16, gap: 9 },
  heading: { flex: 1, textAlign: 'center' },
  brand: { width: 44, alignItems: 'center' },
  body: { padding: 18, paddingTop: 26, gap: 24 },
  section: { gap: 8 },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 24, overflow: 'hidden', borderCurve: 'continuous' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, paddingVertical: 12 },
  pressRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  block: { paddingHorizontal: 14, paddingVertical: 14, gap: 6 },
  quote: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 12, gap: 4, marginTop: 4 },
  grow: { flex: 1, gap: 4 },
  card: { padding: 14, borderRadius: 16, gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  inlineAction: { alignSelf: 'flex-start', marginTop: 6 },
  iconHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  day: { minWidth: 40, minHeight: 44, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segments: { flexDirection: 'row', gap: 8 },
  segment: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, paddingHorizontal: 8 },
  pickerVeil: { backgroundColor: 'rgba(0,0,0,0.36)', justifyContent: 'flex-end', alignItems: 'center' },
  pickerSheet: { width: '100%', maxWidth: 540, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 20, paddingBottom: 30, gap: 14 },
  pickerHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  wheel: { height: 210, width: '100%' },
  timeInput: { padding: 18, borderRadius: 16, fontSize: 22 },
});
