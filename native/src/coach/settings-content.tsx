import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View, type ScrollViewInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { loadCoachStyle, loadCoachThreads, setCoachStyle } from '@/app/actions/coach-chat';
import type { loadCoachStart, saveCoachAnswer } from '@/app/actions/coach';
import type { CoachLimit } from '@/lib/coach/answers';
import { trainingLimitOptions, trainingLimits, sameLimits } from '@/lib/coach/training-limits';
import { sameEnds } from '@/lib/coach/period';
import { LimitPeriod, selectedEnds, type Ends } from './limit-period';
import type { loadCoachMemory } from '@/app/actions/coach-memory';
import type { loadCoachNotify } from '@/app/actions/coach-notify';
import { coachName } from '@/lib/coach/names';
import type { StylePatch } from '@/lib/coach/style';
import { isCoachLocale } from '@/lib/coach/locale';
import { rememberServerCoachLocale, useAppCoachLocale } from '~/lib/app-language';
import { READABLE } from '~/lib/layout';
import { TYPE, usePalette, withAlpha } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';
import { clearCoachChatCache, rememberCoachId } from './chat-cache';
import { CoachGlassButton } from './coach-glass';
import { coachAvatar } from './chat-edges';
import { CoachAvatarView } from './chat-veil';
import { CoachMark } from './coach-mark';
import { CoachStylePicker, type StyleSaveResult } from './coach-style-picker';
import { coachOwnerKey, coachRpc } from './coach-rpc';
import { dockShellNow } from './dock-store';
import { ownerGate } from './owner-gate';
import { coachCopy } from './i18n';
import { uxCopy } from './i18n-ux';
import { CoachMemorySettings } from './memory-settings';
import { CoachNotifySettings } from './notify-settings';
import { styleViewOf, type saveKind, type StyleView } from './style-draft';
import { resetThreadStores } from './thread-store';

/** 지금 셸의 계정 — 답을 기다린 뒤 쓸지는 ownerGate 로 가린다(감사 14) */
const shellOwner = () => dockShellNow().owner;

type Data = Extract<Awaited<ReturnType<typeof loadCoachThreads>>, { ok: true }>;
type Reset = 'off' | 'clear';
type Props = {
  embedded?: boolean;
  onClose: () => void;
  onConsent: () => void;
  onReset?: (why: Reset) => void;
  /** 내 코치 값을 읽거나 저장했을 때 — 대화 머리의 코치 이름을 맞춘다(옛 이름이 남지 않게) */
  /** from — 그 값을 읽은 계정(감사 14). 부르는 쪽은 지금 계정과 같을 때만 쓴다 */
  onStyle?: (style: StyleView, from: string | null) => void;
};

// Read health-related settings only when the athlete opens this row.
function MovementSettings({ disabled }: { disabled: boolean }) {
  const c = usePalette();
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const label = t.limitTitle;
  const hint = t.limitHint;
  const [draft, setDraft] = useState<{
    owner: string; day: string; before: CoachLimit[]; beforeEnds: Ends; limits: CoachLimit[]; ends: Ends;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const lock = useRef(false);
  const busy = disabled || loading;
  const open = async () => {
    if (draft) return setDraft(null);
    const gate = ownerGate(shellOwner);
    if (lock.current || !gate.from) return;
    lock.current = true;
    setLoading(true);
    try {
      const r = await coachRpc<Awaited<ReturnType<typeof loadCoachStart>>>('coach.loadCoachStart');
      if (!gate.still()) return;
      if (r.gate !== 'ready' || r.status !== 'active' || !r.periodDay) {
        toast(r.gate === 'consent' ? t.startConsentDesc : t.settingsLoadFailed, 'error');
        return;
      }
      const limits = trainingLimits(r.answers.limits);
      const ends = r.answers.limitUntil ?? {};
      setDraft({ owner: gate.from, day: r.periodDay, before: limits, beforeEnds: ends, limits, ends });
    } catch {
      if (gate.still()) toast(t.settingsLoadFailed, 'error');
    } finally {
      setLoading(false);
      lock.current = false;
    }
  };
  const ends = draft && selectedEnds(draft.limits, draft.ends);
  const unchanged = draft && sameLimits(draft.before, draft.limits) && sameEnds(draft.beforeEnds, ends);
  const save = async () => {
    const gate = ownerGate(shellOwner);
    if (!draft || !ends || lock.current || gate.from !== draft.owner) return;
    lock.current = true;
    setLoading(true);
    try {
      const result = await coachRpc<Awaited<ReturnType<typeof saveCoachAnswer>>>('coach.saveCoachAnswer', 'limits', {
        previousLimits: draft.before, previousLimitUntil: draft.beforeEnds, periodDay: draft.day,
        limits: draft.limits, limitUntil: ends,
      });
      if (!gate.still()) return;
      setDraft(null);
      if ('error' in result) toast(result.error, 'error');
      else toast(t.memorySaved);
    } catch {
      if (gate.still()) toast(t.startSaveFailed, 'error');
    } finally {
      setLoading(false);
      lock.current = false;
    }
  };
  return (
    <>
      <Press accessibilityRole="button" accessibilityState={{ expanded: !!draft }} disabled={busy}
        onPress={() => void open()} style={[st.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}>
        <Icon name="clipboard-list" size={19} color={c.link} />
        <Text style={[TYPE.body, st.grow, { color: c.ink }]}>{label}</Text>
        {loading ? <ActivityIndicator color={c.link} /> : <Icon name={draft ? 'chevron-down' : 'chevron-right'} size={16} color={c.muted} />}
      </Press>
      {draft && draft.owner === shellOwner() && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
          <Text style={[TYPE.sub, { color: c.muted }]}>{hint}</Text>
          {trainingLimitOptions.map(({ value }) => {
            const name = t.startLimit[value];
            const checked = draft.limits.includes(value);
            return (
              <View key={value}>
                <View style={st.row}>
                  <Text style={[TYPE.body, st.grow, { color: c.ink }]}>{name}</Text>
                  <Switch disabled={busy} accessibilityLabel={name} value={checked} trackColor={{ true: c.action }}
                    onValueChange={on => setDraft({ ...draft, limits: on ? [...draft.limits, value] : draft.limits.filter(k => k !== value) })} />
                </View>
                {checked && <LimitPeriod label={name} day={draft.day} value={draft.ends[value]} disabled={busy}
                  change={end => setDraft({ ...draft, ends: { ...draft.ends, [value]: end } })} />}
              </View>
            );
          })}
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
            <ActionButton compact tone="secondary" label={t.cancel} disabled={busy} onPress={() => setDraft(null)} />
            <ActionButton compact label={t.save} disabled={busy || !!unchanged} onPress={() => void save()} />
          </View>
        </View>
      )}
    </>
  );
}

export function CoachSettingsContent({ embedded = false, onClose, onConsent, onReset, onStyle }: Props) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const u = uxCopy(locale);
  const [chat, setChat] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<Reset | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [attempt, setAttempt] = useState(0);
  /* 내 코치(2026-12-09) — 마지막으로 서버가 확인한 값 · 고르기 화면 · 저장 중 */
  const [style, setStyle] = useState<StyleView | null>(null);
  /* 그 값을 읽은 계정 — 고르기 화면은 계정마다 새로 그린다(앞 계정의 고른 줄 · 실패 표시가 남지 않게, UX-135 1) */
  const [styleFrom, setStyleFrom] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const [page, setPage] = useState<'main' | 'coach' | 'notify' | 'memory'>('main');
  const [savingStyle, setSavingStyle] = useState(false);
  /* 코치 알림 시간(2026-12-11) — 줄에 켜짐 · 꺼짐만(자세한 것은 그 화면이 읽는다). 아직 없는 서버면 null */
  const [notifyOn, setNotifyOn] = useState<boolean | null>(null);
  /* 기억(COACH-V2-5000-R2) — 서버가 연 때만 줄이 보인다. null 이면 아직 없는 기능 */
  const [memoryOn, setMemoryOn] = useState<boolean | null>(null);
  const styleLock = useRef(false);
  const focused = useIsFocused();
  type Loaded = [
    Awaited<ReturnType<typeof loadCoachThreads>> | null,
    Awaited<ReturnType<typeof loadCoachStyle>> | null,
    Awaited<ReturnType<typeof loadCoachNotify>> | null,
    Awaited<ReturnType<typeof loadCoachMemory>> | null,
  ];
  /* 읽은 값 그리기 — 부르는 쪽 onStyle 은 그릴 때마다 새로 만든다(다시 읽는 때는 열림 · 돌아옴 · [다시 확인]만) */
  const settle = useEffectEvent(([r, st, nt, mem]: Loaded, from: string | null) => {
    const next = (st?.ok ? styleViewOf(st.style, locale) : null) ?? (r?.ok ? styleViewOf(r.style, locale) : null);
    /* 앱 언어가 지원 밖이면 서버가 쓴 언어로 화면 글을 맞춘다(서버가 알려 준 값만 — 옛 서버면 그대로) */
    const served = (st?.ok ? (st.style as { locale?: unknown }) : r?.ok ? (r.style as { locale?: unknown }) : null)?.locale;
    if (isCoachLocale(served)) rememberServerCoachLocale(served, from);
    if (next) {
      setStyle(next);
      setStyleFrom(from);
      onStyle?.(next, from);
    }
    setNotifyOn(nt?.ok ? nt.view.on === true : null);
    setMemoryOn(mem?.ok && mem.view.ready === true ? mem.view.on === true : null);
    if (r?.ok) {
      setChat(r);
      setError('');
    } else setError(t.settingsLoadFailed);
  });
  useEffect(() => {
    if (!focused || page !== 'main') return;
    let current = true;
    /* 읽기를 시작한 계정 — 기다리는 동안 계정이 바뀌면 이 답은 쓰지 않는다(감사 14) */
    const gate = ownerGate(shellOwner);
    /* 열 때 · 돌아올 때마다 지금 계정의 값(다른 기기에서 바꿨거나 계정이 바뀌어도 옛 값을 쓰지 않는다) */
    void Promise.all([
      coachRpc<Awaited<ReturnType<typeof loadCoachThreads>>>('coach-chat.loadCoachThreads').catch(() => null),
      coachRpc<Awaited<ReturnType<typeof loadCoachStyle>>>('coach-chat.loadCoachStyle').catch(() => null),
      coachRpc<Awaited<ReturnType<typeof loadCoachNotify>>>('coach-notify.loadCoachNotify').catch(() => null),
      coachRpc<Awaited<ReturnType<typeof loadCoachMemory>>>('coach-memory.loadCoachMemory').catch(() => null),
    ]).then((loaded) => {
      if (current && gate.still()) settle(loaded, gate.from);
    });
    return () => {
      current = false;
    };
  }, [focused, attempt, page]);

  async function change(revise: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await revise();
    } catch {
      toast(t.settingsChangeFailed);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  /** 내 코치 저장 — 한 번에 하나. 서버가 돌려준 값을 그리고, 실패하면 마지막으로 확인된 코치를 그대로 둔다 */
  async function saveStyle(patch: StylePatch, coachChanged: boolean, kind: ReturnType<typeof saveKind>): Promise<StyleSaveResult> {
    if (styleLock.current) return { ok: false, error: t.pickerSaving };
    styleLock.current = true;
    setSavingStyle(true);
    const gate = ownerGate(shellOwner);
    try {
      const r = await coachRpc<Awaited<ReturnType<typeof setCoachStyle>>>('coach-chat.setCoachStyle', patch);
      /* 저장을 기다리는 동안 계정이 바뀌었다 — 새 계정 화면에 앞 계정의 코치를 쓰지 않는다(감사 14). 실패로 보이지 않고 고르기 화면이 초안을 되돌린다(UX-135 1) */
      if (!gate.still()) return { ok: false, stale: true };
      if ('ok' in r) {
        const next = styleViewOf(r.style, locale);
        if (!next) return { ok: false, error: coachChanged ? t.pickerSwitchFailed : t.pickerSaveFailed };
        setStyle(next);
        onStyle?.(next, gate.from);
        rememberCoachId(coachOwnerKey(gate.from ?? ''), next.coach);
        const said =
          kind === 'switch'
            ? t.pickerSavedSwitch(coachName(next.coach, locale).full)
            : kind === 'tough-on'
              ? t.pickerToughOn
              : kind === 'tough-off'
                ? t.pickerToughOff
                : t.pickerSaved;
        /* 초점은 그대로 두고 읽어만 준다 */
        AccessibilityInfo.announceForAccessibility(said);
        toast(said);
        return { ok: true };
      }
      const back = r.style ? styleViewOf(r.style, locale) : null;
      if (!gate.still()) return { ok: false, stale: true };
      if (back) {
        setStyle(back);
        onStyle?.(back, gate.from);
      }
      return { ok: false, error: r.error || (coachChanged ? t.pickerSwitchFailed : t.pickerSaveFailed) };
    } catch {
      if (!gate.still()) return { ok: false, stale: true };
      return { ok: false, error: coachChanged ? t.pickerSwitchFailed : t.pickerSaveFailed };
    } finally {
      styleLock.current = false;
      setSavingStyle(false);
    }
  }
  function nudge(on: boolean) {
    void change(async () => {
      const r = await coachRpc<{ ok: true } | { error: string }>('coach-chat.setCoachNudges', on);
      if ('error' in r) throw new Error(r.error);
      setChat((cur) => cur && { ...cur, nudges: on });
    });
  }
  function apply(why: Reset) {
    const owner = coachOwnerKey(dockShellNow().owner ?? '');
    void change(async () => {
      await coachRpc(why === 'off' ? 'coach-chat.revokeCoachAi' : 'coach-chat.clearCoachChat');
      clearCoachChatCache();
      resetThreadStores(owner);
      setChat((cur) => cur && { ...cur, threads: [], ...(why === 'off' ? { consented: false, renewalPending: false, left: 0 } : {}) });
      /* 서버가 기억을 지우고 껐다(dropMemory) — 다시 읽을 때까지 '켜짐'으로 남지 않게 */
      if (why === 'off') setMemoryOn((cur) => (cur === null ? null : false));
      setConfirm(null);
      onReset?.(why);
      toast(why === 'off' ? t.settingsAiOffDone : t.settingsClearedDone);
    });
  }

  /* 코치 알림 시간 — 같은 창 안의 다음 쪽(시각 고르기 판이 화면 전체를 덮어야 해서 이 화면 대신 그린다) */
  if (page === 'notify') return <CoachNotifySettings embedded={embedded} back="back" onBack={() => setPage('main')} />;

  if (page === 'memory') return <CoachMemorySettings embedded={embedded} back="back" onBack={() => setPage('main')} />;

  const name = style ? coachName(style.coach, locale) : null;
  return (
    <View style={[st.screen, { backgroundColor: c.page, paddingLeft: inset.left, paddingRight: inset.right }]}>
      <View style={[st.header, { paddingTop: embedded ? 23 : 12 }]}>
        {page === 'coach' ? (
          <CoachGlassButton c={c} icon="chevron-left" label={t.settingsBack} disabled={savingStyle} onPress={() => setPage('main')} />
        ) : (
          <CoachGlassButton c={c} icon="x" label={t.settingsCloseA11y} onPress={onClose} />
        )}
        <Text accessibilityRole="header" style={[TYPE.card, st.heading, { color: c.ink }]}>
          {page === 'coach' ? t.settingsMyCoach : t.settingsTitle}
        </Text>
        <View style={st.brand}>
          <CoachMark size={24} />
        </View>
      </View>
      <ScrollView ref={scroll} key={page === 'coach' ? 'coach' : (confirm ?? 'settings')} contentContainerStyle={[st.body, READABLE, { paddingBottom: inset.bottom + 20 }]}>
        {!chat && !error && <ActivityIndicator color={c.action} />}
        {!!error && (
          <View style={st.section}>
            <Text style={[TYPE.body, { color: c.ink }]}>{error}</Text>
            <ActionButton
              label={t.recheck}
              compact
              tone="secondary"
              onPress={() => {
                setError('');
                setAttempt((x) => x + 1);
              }}
            />
          </View>
        )}
        {page === 'coach' && style && (
          <CoachStylePicker
            key={styleFrom ?? 'none'}
            c={c}
            saved={style}
            busy={savingStyle}
            onSave={saveStyle}
            /* 저장 중 · 실패는 맨 위 상태 줄에 — [저장]을 누른 자리(맨 아래)에서 그 줄로 올린다(UX-135 1, 움직임 줄이기는 바로) */
            onStatus={() => scroll.current?.scrollTo({ y: 0, animated: !reduceMotion })}
          />
        )}
        {chat && !confirm && page === 'main' && (
          <>
            <View style={st.section}>
              <Text style={[TYPE.card, { color: c.muted }]}>{t.settingsMyCoach}</Text>
              <View style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={`${t.settingsMyCoach}, ${name?.a11y ?? t.loading}`}
                  accessibilityHint={t.settingsMyCoachHint}
                  disabled={!style}
                  onPress={() => setPage('coach')}
                  style={[st.row, { opacity: style ? 1 : 0.5 }]}
                >
                  <CoachAvatarView avatar={coachAvatar(style?.coach ?? null, locale, style?.kangStrong)} size={30} c={c} />
                  <Text style={[TYPE.body, st.grow, { color: c.ink }]}>{t.settingsMyCoach}</Text>
                  <Text style={[TYPE.sub, st.value, { color: c.muted }]} numberOfLines={1}>
                    {name?.full ?? ''}
                  </Text>
                  <Icon name="chevron-right" size={16} color={c.muted} />
                </Press>
              </View>
            </View>
            <View style={st.section}>
              <Text style={[TYPE.card, { color: c.muted }]}>{t.settingsChatSection}</Text>
              <View style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
                <View style={st.row}>
                  <Icon name="shield" size={19} color={c.link} />
                  <Text style={[TYPE.body, st.grow, { color: c.ink }]}>{t.settingsConsent}</Text>
                  <Text style={[TYPE.sub, { color: c.muted }]}>{chat.consented ? t.settingsConsentOn : t.off}</Text>
                </View>
                <View style={[st.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}>
                  <Icon name="bell" size={19} color={c.link} />
                  <View style={st.grow}>
                    <Text style={[TYPE.body, { color: c.ink }]}>{t.settingsNudges}</Text>
                    <Text style={[TYPE.sub, { color: c.muted }]}>{t.settingsNudgesSub}</Text>
                  </View>
                  <Switch disabled={busy} accessibilityLabel={t.settingsNudges} value={chat.nudges} onValueChange={nudge} trackColor={{ true: c.action }} />
                </View>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={notifyOn === null ? t.settingsNotify : `${t.settingsNotify}, ${notifyOn ? t.on : t.off}`}
                  accessibilityHint={t.settingsNotifyHint}
                  disabled={busy}
                  onPress={() => setPage('notify')}
                  style={[st.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}
                >
                  <Icon name="clock-3" size={19} color={c.link} />
                  <Text style={[TYPE.body, st.grow, { color: c.ink }]}>{t.settingsNotify}</Text>
                  {notifyOn !== null && <Text style={[TYPE.sub, { color: c.muted }]}>{notifyOn ? t.on : t.off}</Text>}
                  <Icon name="chevron-right" size={16} color={c.muted} />
                </Press>
                <MovementSettings key={shellOwner()} disabled={busy} />
                {memoryOn !== null && (
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={`${t.memoryTitle}, ${memoryOn ? t.on : t.off}`}
                    accessibilityHint={t.memoryHint}
                    disabled={busy}
                    onPress={() => setPage('memory')}
                    style={[st.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}
                  >
                    <Icon name="book-open" size={19} color={c.link} />
                    <Text style={[TYPE.body, st.grow, { color: c.ink }]}>{t.memoryTitle}</Text>
                    <Text style={[TYPE.sub, { color: c.muted }]}>{memoryOn ? t.on : t.off}</Text>
                    <Icon name="chevron-right" size={16} color={c.muted} />
                  </Press>
                )}
              </View>
              {!!chat.block && chat.consented && <Text style={[TYPE.sub, { color: c.muted }]}>{chat.block}</Text>}
            </View>
            <View style={st.section}>
              <Text style={[TYPE.card, { color: c.muted }]}>{t.settingsHistory}</Text>
              <View style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
                <View style={st.row}>
                  <Icon name="history" size={19} color={c.link} />
                  <Text style={[TYPE.body, st.grow, { color: c.ink }]}>{t.settingsRecent30}</Text>
                  <Text style={[TYPE.sub, { color: c.muted }]}>{t.settingsCount(chat.threads.length)}</Text>
                </View>
                <SettingsAction icon="trash2" label={t.settingsClearAll} disabled={busy || !chat.threads.length} onPress={() => setConfirm('clear')} />
                {chat.renewalPending && <SettingsAction icon="shield" label={t.settingsAiOff} disabled={busy} onPress={() => setConfirm('off')} />}
                <SettingsAction
                  icon="shield"
                  label={chat.consented ? t.settingsAiOff : t.settingsAiAgree}
                  disabled={busy}
                  onPress={() => (chat.consented ? setConfirm('off') : onConsent())}
                />
              </View>
            </View>
          </>
        )}
        {confirm && page === 'main' && (
          <View style={[st.confirm, { backgroundColor: c.warnBg, borderColor: c.warnLine }]}>
            <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink }]}>
              {confirm === 'off' ? t.settingsOffTitle : t.settingsClearTitle}
            </Text>
            <Text style={[TYPE.body, { color: c.ink }]}>{confirm === 'off' ? u.aiOffBody : t.settingsClearBody}</Text>
            <View style={st.actions}>
              <ActionButton compact tone="secondary" label={t.cancel} disabled={busy} onPress={() => setConfirm(null)} />
              <ActionButton
                compact
                label={confirm === 'off' ? t.settingsOffConfirm : t.settingsClearConfirm}
                busy={busy}
                onPress={() => apply(confirm)}
                style={{ backgroundColor: c.danger }}
              />
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function SettingsAction({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled: boolean; onPress: () => void }) {
  const c = usePalette();
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[st.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line, opacity: disabled ? 0.5 : 1 }]}
    >
      <Icon name={icon} size={19} color={c.muted} />
      <Text style={[TYPE.body, st.grow, { color: c.ink }]}>{label}</Text>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </Press>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 16, gap: 9 },
  heading: { flex: 1, textAlign: 'center' },
  brand: { width: 44, alignItems: 'center' },
  body: { padding: 18, paddingTop: 26, gap: 28 },
  section: { gap: 8 },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 24, overflow: 'hidden', borderCurve: 'continuous' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  grow: { flex: 1, gap: 4 },
  value: { maxWidth: '50%' },
  confirm: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
