import { ActionButton } from '~/shell/action-button';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Href } from 'expo-router';
import type { answerCoachFollowup } from '@/app/actions/coach';
import { FOLLOWUP_WHYS, type FollowupWhy } from '@/lib/coach/followup';
import { useAppCoachLocale } from '~/lib/app-language';
import { rpc } from '~/lib/rpc';
import { RADIUS, CONTROL, SURFACE, TYPE, usePalette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { pushOpen } from '~/shell/release';
import { toast } from '~/shell/toast';
import { openCheckin } from '~/shell/web-nav';
import { coachCopy, followupLineOf } from './i18n';

export type FollowupData = { date: string; did: string[]; left: string[]; line: string };
/** 답 다음 걸음 — 글은 고른 까닭으로 앱 언어에서, 단추 종류는 서버가 준 그대로(lib/coach/followup.ts FOLLOWUP_NEXT) */
type Next = { why: FollowupWhy; action: 'adjust' | 'checkin' | 'training' | null };

/**
 * 어제 이어보기(lib/coach/followup.ts) — 어제 계획한 과제를 덜 한 날, 코치 탭 맨 위에 한 번. 한 번 누르면 답이 어제 칸에 남고(서버 answerCoachFollowup),
 * 다음 걸음 한 줄과 오늘 할 수 있는 일을 보인다. '넘어가기'도 답으로 남겨 다시 묻지 않는다.
 */
export function FollowupCard({ ask, onDone }: { ask: FollowupData; onDone: () => void }) {
  const c = usePalette();
  const t = coachCopy(useAppCoachLocale());
  const [busy, setBusy] = useState(false);
  const [next, setNext] = useState<Next | null>(null);
  const answer = async (why: FollowupWhy | 'skip') => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await rpc<Awaited<ReturnType<typeof answerCoachFollowup>>>('coach.answerCoachFollowup', ask.date, why);
      if ('error' in r) return toast(r.error);
      if (r.next && why !== 'skip') setNext({ why, action: r.next.action?.kind ?? null });
      else onDone();
    } catch {
      toast(t.weakTap);
    } finally {
      setBusy(false);
    }
  };
  const go = () => {
    const kind = next?.action;
    onDone();
    if (kind === 'checkin') openCheckin();
    else if (kind === 'training') pushOpen('/training-today' as Href);
  };
  return (
    <View style={[SURFACE.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[st.kicker, { color: c.link }]}>{t.followupKicker}</Text>
      <Text style={[TYPE.card, { color: c.ink }]}>{followupLineOf(t, ask)}</Text>
      {next ? (
        <>
          <Text style={[TYPE.body, { color: c.muted }]}>{t.followupNext[next.why].text}</Text>
          <View style={st.actions}>
            {next.action && next.action !== 'adjust' ? (
              <ActionButton label={t.followupActionLabel[next.action]} onPress={go} compact />
            ) : null}
            <Press accessibilityRole="button" onPress={onDone} style={[st.chip, { backgroundColor: c.card, borderColor: c.line }]}>
              <Text style={[TYPE.body, { color: c.ink }]}>{t.confirm}</Text>
            </Press>
          </View>
        </>
      ) : (
        <>
          <Text style={[TYPE.body, { color: c.muted }]}>{t.followupWhyTitle}</Text>
          <View style={st.chips}>
            {FOLLOWUP_WHYS.map((o) => (
              <Press key={o.value} accessibilityRole="button" disabled={busy} onPress={() => void answer(o.value)} style={[st.chip, { backgroundColor: c.card, borderColor: c.line }]}>
                <Text style={[TYPE.body, { color: c.ink }]}>{t.followupWhy[o.value]}</Text>
              </Press>
            ))}
          </View>
          <Press accessibilityRole="button" disabled={busy} onPress={() => void answer('skip')} style={st.skip}>
            <Text style={[TYPE.sub, { color: c.muted }]}>{t.followupSkip}</Text>
          </Press>
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: CONTROL.compact, paddingHorizontal: 14, borderRadius: RADIUS.pill, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skip: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
