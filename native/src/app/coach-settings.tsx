import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { loadCoachThreads } from '@/app/actions/coach-chat';
import { READABLE } from '~/lib/layout';
import { coachOwnerKey, coachRpc } from '~/coach/coach-rpc';
import { RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { SheetHead } from '~/home/sheet-head';
import { ActionButton } from '~/shell/action-button';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';
import { clearCoachChatCache } from '~/coach/chat-cache';
import { dockShellNow } from '~/coach/dock-store';
import { resetThreadStores } from '~/coach/thread-store';

type Chat = Extract<Awaited<ReturnType<typeof loadCoachThreads>>, { ok: true }>;
type Confirm = 'off' | 'clear' | null;

/**
 * 코치 계획은 유지하면서 AI 동의와 대화 기록을 따로 관리한다.
 * 대화 여러 개(2026-12-07, 설계 5-6): 대화 수 · 지우는 방법 셋의 차이를 보이고, 모두 지우기 · AI 끄기 뒤에는 밑의 코치 창이 새 초안으로 바뀐다.
 */
const CLEAR_WAYS = [
  '이 대화 지우기(대화 메뉴): 그 대화만',
  '대화 기록 모두 지우기: 모든 대화. 정한 목표 · 계획 · AI 동의는 그대로',
  'AI 끄기: 동의를 거두고 모든 대화와 정한 목표를 지워요. 규칙 코치는 그대로',
];
export default function CoachSettingsScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [chat, setChat] = useState<Chat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    coachRpc<Awaited<ReturnType<typeof loadCoachThreads>>>('coach-chat.loadCoachThreads').then(
      (result) => {
        if (result.ok) { setChat(result); setError(null); }
        else setError(result.error);
      },
      () => setError('코치 설정을 불러오지 못했어요.')
    );
  }, []);
  useFocusEffect(load);

  /* 코치가 먼저 말 걸기(자비스 3단계) — 바로 바꾸고, 안 되면 되돌린다 */
  const setNudges = async (on: boolean) => {
    if (!chat) return;
    setChat({ ...chat, nudges: on });
    try {
      const r = await coachRpc<{ ok: true } | { error: string }>('coach-chat.setCoachNudges', on);
      if ('error' in r) throw new Error(r.error);
    } catch {
      setChat((current) => (current ? { ...current, nudges: !on } : current));
      toast('신호가 약해요. 다시 눌러 주세요.');
    }
  };

  const apply = async () => {
    if (!confirm || busy) return;
    setBusy(true);
    try {
      if (confirm === 'off') {
        await coachRpc<{ ok: true }>('coach-chat.revokeCoachAi');
        setChat((current) => current ? { ...current, consented: false, threads: [], left: 0 } : current);
        toast('AI 대화를 껐어요');
      } else {
        await coachRpc<{ ok: true }>('coach-chat.clearCoachChat');
        setChat((current) => current ? { ...current, threads: [] } : current);
        toast('대화를 지웠어요');
      }
      /* 밑의 코치 창 — 쓰던 글 · 받아 둔 대화를 버리고 새 초안으로(이 계정만) */
      clearCoachChatCache();
      resetThreadStores(coachOwnerKey(dockShellNow().owner ?? ''));
      setConfirm(null);
    } catch {
      toast('신호가 약해요. 다시 눌러 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingLeft: inset.left, paddingRight: inset.right }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}><SheetHead c={c} title="코치 설정" /></View>
      <ScrollView contentContainerStyle={[st.content, { paddingBottom: inset.bottom + 32 }, READABLE]}>
        <View><Text style={[TYPE.hero, { color: c.ink }]}>내 코치를 내 방식으로</Text><Text style={[TYPE.body, { color: c.muted, marginTop: 5 }]}>AI 대화 선택과 기록을 관리해요.</Text></View>
        {!chat && !error ? <ActivityIndicator color={c.action} style={{ marginTop: 24 }} /> : null}
        {error ? <View style={[st.notice, { backgroundColor: c.warnBg, borderColor: c.warnLine }]}><Text style={[TYPE.body, { color: c.ink }]}>{error}</Text><ActionButton label="다시 확인" compact tone="secondary" onPress={() => { setError(null); load(); }} /></View> : null}
        {chat ? <>
          <View style={[st.group, { backgroundColor: c.card, boxShadow: c.float }]}>
            <View style={st.row}><Text style={[TYPE.card, { flex: 1, color: c.ink }]}>AI 대화</Text><Text style={[TYPE.body, { color: chat.consented ? c.ok : c.muted }]}>{chat.consented ? '동의함' : '꺼짐'}</Text></View>
            <View style={[st.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}><Text style={[TYPE.card, { flex: 1, color: c.ink }]}>대화 기록</Text><Text style={[TYPE.body, { color: c.muted }]}>{chat.threads.length ? `대화 ${chat.threads.length}개 · 최근 30일` : '없음'}</Text></View>
          </View>
          <View style={[st.group, { backgroundColor: c.card, boxShadow: c.float }]}>
            <View style={st.row}>
              <View style={{ flex: 1, gap: 3, paddingVertical: 12 }}>
                <Text style={[TYPE.card, { color: c.ink }]}>코치가 먼저 말 걸기</Text>
                <Text style={[TYPE.sub, { color: c.muted }]}>정한 목표를 확인할 때 · 통증을 적은 날 알려요. 목표 알림은 하루 두 번까지예요.</Text>
              </View>
              <Switch value={chat.nudges} onValueChange={(on) => void setNudges(on)} accessibilityLabel="코치가 먼저 말 걸기" trackColor={{ true: c.action }} />
            </View>
          </View>
          {chat.block && chat.consented ? <Text style={[TYPE.sub, { color: c.muted }]}>{chat.block}</Text> : null}
          <View style={{ gap: 4 }}>
            <Text style={[TYPE.card, { color: c.ink }]}>지우는 방법이 셋이에요</Text>
            {CLEAR_WAYS.map((w) => <Text key={w} style={[TYPE.body, { color: c.muted }]}>· {w}</Text>)}
            <Text style={[TYPE.sub, { color: c.muted, marginTop: 4 }]}>AI를 다시 켜려면 동의 내용을 읽고 새로 동의해야 해요.</Text>
          </View>
          {confirm ? <View style={[st.notice, { backgroundColor: c.warnBg, borderColor: c.warnLine }]}>
            <Text style={[TYPE.card, { color: c.ink }]}>{confirm === 'off' ? 'AI 대화를 끌까요?' : '대화 기록을 모두 지울까요?'}</Text>
            <Text style={[TYPE.body, { color: c.muted }]}>{confirm === 'off' ? '동의를 거두고 모든 대화와 정한 목표를 지워요. 계획은 유지돼요.' : '모든 대화를 지워요. 정한 목표 · 계획 · AI 동의는 그대로예요. 되돌릴 수 없어요.'}</Text>
            <View style={st.actions}><ActionButton label="취소" tone="secondary" compact disabled={busy} onPress={() => setConfirm(null)} style={{ flex: 1 }} /><ActionButton label={confirm === 'off' ? 'AI 끄기' : '모두 지우기'} compact busy={busy} onPress={() => void apply()} style={{ flex: 1, backgroundColor: c.danger }} /></View>
          </View> : <View style={st.actions}>
            <Press accessibilityRole="button" disabled={!chat.threads.length} onPress={() => setConfirm('clear')} style={[st.option, { backgroundColor: c.card, borderColor: c.line, opacity: chat.threads.length ? 1 : 0.5 }]}><Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>대화 기록 모두 지우기</Text></Press>
            {chat.consented ? <Press accessibilityRole="button" onPress={() => setConfirm('off')} style={[st.option, { backgroundColor: c.card, borderColor: c.line }]}><Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>AI 끄기</Text></Press> : <Press accessibilityRole="button" onPress={() => router.push('/coach-chat')} style={[st.option, { backgroundColor: c.skyTint, borderColor: c.skyTint }]}><Text style={[TYPE.body, { color: c.link, fontWeight: '600' }]}>AI 대화 동의하기</Text></Press>}
          </View>}
        </> : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  content: { padding: SPACE.side, gap: SPACE.section },
  group: { borderRadius: RADIUS.card, overflow: 'hidden' },
  row: { minHeight: 57, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  actions: { flexDirection: 'row', gap: 8 },
  option: { flex: 1, minHeight: 48, borderWidth: StyleSheet.hairlineWidth, borderRadius: 13, alignItems: 'center', justifyContent: 'center', padding: 7 },
  notice: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 11 },
});
