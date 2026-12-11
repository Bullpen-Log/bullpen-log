import { StyleSheet, Text, View } from 'react-native';
import { useAppCoachLocale } from '~/lib/app-language';
import { TYPE, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { readingParagraphs } from './chat-follow';
import { coachCopy } from './i18n';

/**
 * 대화 마디 모양(2026-12-08 대화 화면 다시 그리기) — 내 말은 오른쪽 말풍선(최대 82%, skyTint 바탕 · ink 글자),
 * 코치 답은 말풍선 없이 읽기 글(15/22)과 문단 사이 여백. 답 글은 길게 눌러 고르고 복사할 수 있다.
 * 보내는 중인 내 말은 흐리게, 못 보낸 말 밑에는 [다시 보내기] [고치기].
 */
export function MineBubble({ c, text, state }: { c: Palette; text: string; state?: 'sending' | 'failed' }) {
  const t = coachCopy(useAppCoachLocale());
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <View
        accessible
        accessibilityLabel={`${t.bubbleMine(text)}${state === 'sending' ? t.bubbleSendingMark : state === 'failed' ? t.bubbleFailedMark : ''}`}
        style={[st.mine, { backgroundColor: c.skyTint, opacity: state === 'sending' ? 0.6 : 1 }]}>
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>{text}</Text>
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
    <View style={{ gap: 9 }}>
      {by ? <Text style={[TYPE.sub, { color: c.muted }]}>{by}</Text> : null}
      {paragraphs.map((p, i) => (
        <Text key={i} selectable lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
          {p}
        </Text>
      ))}
    </View>
  );
}

/** 못 보낸 말 밑 줄 — [다시 보내기]는 같은 보내기 번호로(이미 저장됐으면 저장된 답만 받는다), [고치기]는 글을 입력칸으로 */
export function FailedRow({ c, onRetry, onEdit }: { c: Palette; onRetry: () => void; onEdit: () => void }) {
  const t = coachCopy(useAppCoachLocale());
  return (
    <View style={st.failed}>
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
  mine: { maxWidth: '82%', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
  failed: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  small: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
