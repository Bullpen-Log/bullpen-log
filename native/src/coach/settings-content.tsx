import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CoachStyleView, loadCoachStyle, loadCoachThreads, setCoachStyle } from '@/app/actions/coach-chat';
import type { StylePatch } from '@/lib/coach/style';
import { READABLE } from '~/lib/layout';
import { TYPE, usePalette, withAlpha } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';
import { clearCoachChatCache } from './chat-cache';
import { CoachGlassButton } from './coach-glass';
import { CoachMark } from './coach-mark';
import { CoachStylePicker, type StyleSaveResult } from './coach-style-picker';
import { coachOwnerKey, coachRpc } from './coach-rpc';
import { dockShellNow } from './dock-store';
import { resetThreadStores } from './thread-store';

type Data = Extract<Awaited<ReturnType<typeof loadCoachThreads>>, { ok: true }>;
type Reset = 'off' | 'clear';
type Props = { embedded?: boolean; onClose: () => void; onConsent: () => void; onReset?: (why: Reset) => void };

export function CoachSettingsContent({ embedded = false, onClose, onConsent, onReset }: Props) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [chat, setChat] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<Reset | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [attempt, setAttempt] = useState(0);
  /* 내 코치(2026-12-09) — 마지막으로 서버가 확인한 값 · 고르기 화면 · 저장 중 */
  const [style, setStyle] = useState<CoachStyleView | null>(null);
  const [page, setPage] = useState<'main' | 'coach'>('main');
  const [savingStyle, setSavingStyle] = useState(false);
  const styleLock = useRef(false);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    let current = true;
    async function load() {
      /* 열 때 · 돌아올 때마다 지금 계정의 값(다른 기기에서 바꿨거나 계정이 바뀌어도 옛 값을 쓰지 않는다) */
      const [r, st] = await Promise.all([
        coachRpc<Awaited<ReturnType<typeof loadCoachThreads>>>('coach-chat.loadCoachThreads').catch(() => null),
        coachRpc<Awaited<ReturnType<typeof loadCoachStyle>>>('coach-chat.loadCoachStyle').catch(() => null),
      ]);
      if (!current) return;
      if (st?.ok) setStyle(st.style);
      else if (r?.ok) setStyle(r.style);
      if (r?.ok) {
        setChat(r);
        setError('');
      } else setError(r?.error ?? '코치 설정을 불러오지 못했어요.');
    }
    void load();
    return () => {
      current = false;
    };
  }, [focused, attempt]);

  async function change(revise: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await revise();
    } catch {
      toast('변경을 저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  /** 내 코치 저장 — 한 번에 하나. 서버가 돌려준 값을 그리고, 실패하면 마지막으로 확인된 코치를 그대로 둔다 */
  async function saveStyle(patch: StylePatch, coachChanged: boolean): Promise<StyleSaveResult> {
    if (styleLock.current) return { ok: false, error: '저장하는 중이에요.' };
    styleLock.current = true;
    setSavingStyle(true);
    try {
      const r = await coachRpc<Awaited<ReturnType<typeof setCoachStyle>>>('coach-chat.setCoachStyle', patch);
      if ('ok' in r) {
        setStyle(r.style);
        const said = coachChanged ? `${r.style.name}로 바꿨어요. 다음 답변부터 적용돼요.` : '코치 설정을 저장했어요.';
        /* 초점은 그대로 두고 읽어만 준다 */
        AccessibilityInfo.announceForAccessibility(said);
        toast(said);
        return { ok: true };
      }
      if (r.style) setStyle(r.style);
      return { ok: false, error: r.error };
    } catch {
      return { ok: false, error: coachChanged ? '코치를 바꾸지 못했어요. 신호를 확인하고 다시 시도해 주세요.' : '설정을 저장하지 못했어요. 다시 시도해 주세요.' };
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
      setChat((cur) => cur && { ...cur, threads: [], ...(why === 'off' ? { consented: false, left: 0 } : {}) });
      setConfirm(null);
      onReset?.(why);
      toast(why === 'off' ? 'AI 대화를 껐어요' : '대화를 지웠어요');
    });
  }

  return (
    <View style={[st.screen, { backgroundColor: c.page, paddingLeft: inset.left, paddingRight: inset.right }]}>
      <View style={[st.header, { paddingTop: embedded ? 23 : 12 }]}>
        {page === 'coach' ? (
          <CoachGlassButton c={c} icon="chevron-left" label="코치 설정으로 돌아가기" disabled={savingStyle} onPress={() => setPage('main')} />
        ) : (
          <CoachGlassButton c={c} icon="x" label="설정 닫기" onPress={onClose} />
        )}
        <Text accessibilityRole="header" style={[TYPE.card, st.heading, { color: c.ink }]}>{page === 'coach' ? '내 코치' : '코치 설정'}</Text>
        <View style={st.brand}><CoachMark size={24} /></View>
      </View>
      <ScrollView
        key={page === 'coach' ? 'coach' : (confirm ?? 'settings')}
        contentContainerStyle={[st.body, READABLE, { paddingBottom: inset.bottom + 20 }]}
      >
        {!chat && !error && <ActivityIndicator color={c.action} />}
        {!!error && (
          <View style={st.section}>
            <Text style={[TYPE.body, { color: c.ink }]}>{error}</Text>
            <ActionButton
              label="다시 확인"
              compact
              tone="secondary"
              onPress={() => {
                setError('');
                setAttempt((x) => x + 1);
              }}
            />
          </View>
        )}
        {page === 'coach' && style && <CoachStylePicker c={c} saved={style} busy={savingStyle} onSave={saveStyle} />}
        {chat && !confirm && page === 'main' && (
          <>
            <View style={st.section}>
              <Text style={[TYPE.card, { color: c.muted }]}>내 코치</Text>
              <View style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={`내 코치, ${style?.name ?? '불러오는 중'}`}
                  accessibilityHint="코치와 말투를 골라요"
                  disabled={!style}
                  onPress={() => setPage('coach')}
                  style={[st.row, { opacity: style ? 1 : 0.5 }]}
                >
                  <Icon name="user-round" size={19} color={c.link} />
                  <Text style={[TYPE.body, st.grow, { color: c.ink }]}>내 코치</Text>
                  <Text style={[TYPE.sub, { color: c.muted }]}>{style?.name ?? ''}</Text>
                  <Icon name="chevron-right" size={16} color={c.muted} />
                </Press>
              </View>
            </View>
            <View style={st.section}>
              <Text style={[TYPE.card, { color: c.muted }]}>대화 환경</Text>
              <View style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
                <View style={st.row}>
                  <Icon name="shield" size={19} color={c.link} />
                  <Text style={[TYPE.body, st.grow, { color: c.ink }]}>AI 대화 동의</Text>
                  <Text style={[TYPE.sub, { color: c.muted }]}>{chat.consented ? '동의함' : '꺼짐'}</Text>
                </View>
                <View style={[st.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}>
                  <Icon name="bell" size={19} color={c.link} />
                  <View style={st.grow}>
                    <Text style={[TYPE.body, { color: c.ink }]}>코치가 먼저 말 걸기</Text>
                    <Text style={[TYPE.sub, { color: c.muted }]}>
                      목표·통증 기록에 맞춰 알려요.
                    </Text>
                  </View>
                  <Switch
                    disabled={busy}
                    accessibilityLabel="코치가 먼저 말 걸기"
                    value={chat.nudges}
                    onValueChange={nudge}
                    trackColor={{ true: c.action }}
                  />
                </View>
              </View>
              {!!chat.block && chat.consented && <Text style={[TYPE.sub, { color: c.muted }]}>{chat.block}</Text>}
            </View>
            <View style={st.section}>
              <Text style={[TYPE.card, { color: c.muted }]}>대화 기록</Text>
              <View style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
                <View style={st.row}>
                  <Icon name="history" size={19} color={c.link} />
                  <Text style={[TYPE.body, st.grow, { color: c.ink }]}>최근 30일</Text>
                  <Text style={[TYPE.sub, { color: c.muted }]}>{chat.threads.length}개</Text>
                </View>
                <SettingsAction
                  icon="trash2"
                  label="대화 기록 모두 지우기"
                  disabled={busy || !chat.threads.length}
                  onPress={() => setConfirm('clear')}
                />
                <SettingsAction
                  icon="shield"
                  label={chat.consented ? 'AI 끄기' : 'AI 대화 동의하기'}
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
              {confirm === 'off' ? 'AI 대화를 끌까요?' : '대화 기록을 모두 지울까요?'}
            </Text>
            <Text style={[TYPE.body, { color: c.ink }]}>
              {confirm === 'off'
                ? '동의를 철회하고 대화와 목표를 지워요. 훈련 계획은 유지돼요.'
                : '대화만 지워요. 지운 대화는 복구할 수 없어요.'}
            </Text>
            <View style={st.actions}>
              <ActionButton compact tone="secondary" label="취소" disabled={busy} onPress={() => setConfirm(null)} />
              <ActionButton
                compact
                label={confirm === 'off' ? 'AI 끄기 확인' : '모두 지우기'}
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

function SettingsAction({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: IconName;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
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
  confirm: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
