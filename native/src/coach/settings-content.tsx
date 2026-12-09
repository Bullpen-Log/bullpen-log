import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { loadCoachThreads } from '@/app/actions/coach-chat';
import { READABLE } from '~/lib/layout';
import { TYPE, usePalette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';
import { clearCoachChatCache } from './chat-cache';
import { CoachMark } from './coach-mark';
import { coachOwnerKey, coachRpc } from './coach-rpc';
import { dockShellNow } from './dock-store';
import { resetThreadStores } from './thread-store';

type Data = Extract<Awaited<ReturnType<typeof loadCoachThreads>>, { ok: true }>;
type Reset = 'off' | 'clear';
type Props = { onClose: () => void; onConsent: () => void; onReset?: (why: Reset) => void };

export function CoachSettingsContent({ onClose, onConsent, onReset }: Props) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [chat, setChat] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<Reset | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    let current = true;
    async function load() {
      const r = await coachRpc<Awaited<ReturnType<typeof loadCoachThreads>>>('coach-chat.loadCoachThreads').catch(
        () => null
      );
      if (!current) return;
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
      <View style={st.header}>
        <CoachMark size={24} />
        <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink, flex: 1 }]}>
          코치 설정
        </Text>
        <Press
          accessibilityRole="button"
          accessibilityLabel="설정 닫기"
          onPress={onClose}
          style={[st.close, { backgroundColor: c.chip }]}
        >
          <Icon name="x" size={18} color={c.muted} />
        </Press>
      </View>
      <ScrollView
        key={confirm ?? 'settings'}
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
        {chat && !confirm && (
          <>
            <View style={st.section}>
              <Text style={[TYPE.card, { color: c.muted }]}>대화 환경</Text>
              <View style={[st.group, { backgroundColor: c.card }]}>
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
                      목표를 확인하거나 통증을 기록한 날 알려요. 목표 알림은 하루 두 번까지예요.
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
              <View style={[st.group, { backgroundColor: c.card }]}>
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
        {confirm && (
          <View style={[st.confirm, { backgroundColor: c.warnBg, borderColor: c.warnLine }]}>
            <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink }]}>
              {confirm === 'off' ? 'AI 대화를 끌까요?' : '대화 기록을 모두 지울까요?'}
            </Text>
            <Text style={[TYPE.body, { color: c.ink }]}>
              {confirm === 'off'
                ? '동의를 철회하고 모든 대화와 목표를 지워요. 훈련 계획은 유지돼요. 다시 켜려면 새로 동의해야 해요.'
                : '모든 대화를 지워요. 목표와 훈련 계획, AI 동의는 유지돼요. 지운 대화는 복구할 수 없어요.'}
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
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingTop: 10, paddingHorizontal: 16, gap: 9 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 18, gap: 22 },
  section: { gap: 8 },
  group: { borderRadius: 18, overflow: 'hidden', borderCurve: 'continuous' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  grow: { flex: 1, gap: 4 },
  confirm: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
