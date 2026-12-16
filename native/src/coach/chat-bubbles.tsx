import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useAppCoachLocale } from '~/lib/app-language';
import { TYPE, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { readingParagraphs } from './chat-follow';
import { DM } from './chat-edges';
import { coachCopy } from './i18n';

/**
 * 대화 마디 모양(2026-12-08 다시 그리기 → COACH-DM-1212 말풍선) — 내 말은 오른쪽 파란 말풍선, 코치 답은 왼쪽 중립 말풍선(작은 얼굴은 부르는 쪽).
 * 같은 사람 · 같은 날의 이어진 마디는 한 묶음: 바깥 모서리 20, 이어진 안쪽 모서리 4(coach/chat-edges.ts timeline).
 * 답 글은 길게 눌러 고르고 복사할 수 있고 문단 구조는 그대로. 보내는 중인 내 말은 흐리게, 못 보낸 말 밑에는 [다시 보내기] [고치기].
 */
const corners = (side: 'left' | 'right', first: boolean, last: boolean) => {
  const o = DM.outerRadius;
  const i = DM.innerRadius;
  return side === 'right'
    ? { borderTopLeftRadius: o, borderBottomLeftRadius: o, borderTopRightRadius: first ? o : i, borderBottomRightRadius: last ? o : i }
    : { borderTopRightRadius: o, borderBottomRightRadius: o, borderTopLeftRadius: first ? o : i, borderBottomLeftRadius: last ? o : i };
};

export function MineBubble({ c, text, state, first = true, last = true, maxWidth }: { maxWidth?: number; c: Palette; text: string; state?: 'sending' | 'failed'; first?: boolean; last?: boolean }) {
  const t = coachCopy(useAppCoachLocale());
  return (
    <View pointerEvents="box-none" style={st.mine}>
      {state === 'sending' ? <ActivityIndicator accessible={false} size="small" color={c.muted} style={[st.sending, { backgroundColor: c.page, borderRadius: 12 }]} /> : null}
      <View
        accessible
        accessibilityLabel={`${t.bubbleMine(text)}${state === 'sending' ? t.bubbleSendingMark : state === 'failed' ? t.bubbleFailedMark : ''}`}
        style={[st.bubble, corners('right', first, last), { maxWidth, backgroundColor: c.action }]}>
        <Text lineBreakStrategyIOS="hangul-word" style={[st.body, { color: c.onAction }]}>{text}</Text>
      </View>
    </View>
  );
}

/**
 * 코치 답 — 빈 줄에서 문단을 나눈다(글은 평문 그대로, 표시 언어 없음). by — 이 답을 쓴 코치 이름표(지금 코치와 다를 때만, 2026-12-11 감사 9).
 * 누가 썼는지 모르는 옛 답은 지금 코치 이름을 붙이지 않고 중립 이름표.
 */
export function CoachText({ c, text, by }: { c: Palette; text: string; by?: string | null }) {
  const paragraphs = readingParagraphs(text);
  return (
    <View style={{ gap: DM.paraGap }}>
      {by ? <Text style={[TYPE.sub, { color: c.muted }]}>{by}</Text> : null}
      {paragraphs.map((p, i) => (
        <Text key={i} selectable lineBreakStrategyIOS="hangul-word" style={[st.body, { color: c.ink }]}>
          {p}
        </Text>
      ))}
    </View>
  );
}

/** 코치 답 말풍선(COACH-DM-1212) — 중립 바탕, 문단 · 고르기 그대로. 이름표(by)는 말풍선 밖 위 */
export function CoachBubble({ c, text, by, first = true, last = true, maxWidth, photo }: { photo?: boolean; maxWidth?: number; c: Palette; text: string; by?: string | null; first?: boolean; last?: boolean }) {
  const paragraphs = readingParagraphs(text);
  return (
    <View pointerEvents="box-none" style={{ alignItems: 'flex-start', gap: 4 }}>
      {by ? <Text style={[TYPE.sub, { color: c.muted, paddingHorizontal: 6 }, photo && { backgroundColor: c.page, borderRadius: 9, overflow: 'hidden', paddingVertical: 2 }]}>{by}</Text> : null}
      <View style={[st.bubble, st.coach, corners('left', first, last), { maxWidth, backgroundColor: c.chip }]}>
        {paragraphs.map((p, i) => (
          <Text key={i} selectable lineBreakStrategyIOS="hangul-word" style={[st.body, { color: c.ink }]}>
            {p}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** 못 보낸 말 밑 줄 — [다시 보내기]는 같은 보내기 번호로(이미 저장됐으면 저장된 답만 받는다), [고치기]는 글을 입력칸으로 */
export function FailedRow({ c, onRetry, onEdit }: { c: Palette; onRetry: () => void; onEdit: () => void }) {
  const t = coachCopy(useAppCoachLocale());
  return (
    <View style={[st.failed, { backgroundColor: c.page, borderRadius: 12, paddingLeft: 8 }]}>
      <Text style={[TYPE.sub, { color: c.danger, flexShrink: 1 }]}>{t.bubbleNotSent}</Text>
      <Press accessibilityRole="button" onPress={onRetry} style={[st.small, { backgroundColor: c.action }]}>
        <Text style={[TYPE.sub, { color: c.onAction, fontWeight: '700' }]}>{t.bubbleResend}</Text>
      </Press>
      <Press accessibilityRole="button" onPress={onEdit} style={[st.small, { backgroundColor: c.chip }]}>
        <Text style={[TYPE.sub, { color: c.ink, fontWeight: '600' }]}>{t.bubbleEdit}</Text>
      </Press>
    </View>
  );
}

const st = StyleSheet.create({
  bubble: { paddingHorizontal: DM.padX, paddingVertical: DM.padY, borderCurve: 'circular', flexShrink: 1 },
  body: { fontSize: DM.body, lineHeight: DM.line, fontWeight: '400' },
  mine: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'flex-end' },
  sending: { marginRight: 6, marginBottom: 8 },
  coach: { gap: DM.paraGap },
  failed: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  small: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
