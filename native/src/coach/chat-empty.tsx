import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useAppCoachLocale } from '~/lib/app-language';
import { PALETTES, TYPE, useTheme, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { emptyHeadlineType, type Topic } from './chat-follow';
import { coachCopy } from './i18n';

/**
 * 새 대화 첫 화면(12-09, sinker-coach-reference-review) — 짧은 한 문장과 그 밑 넓은 주제 카드 한 장(아이콘 · 제목 · 한 줄 설명).
 * 카드는 입력 칸의 초안만 채운다(보내지 않는다). 좁은 폭 · 큰 글씨에서는 글이 줄을 바꿔 카드가 길어진다(옆으로 잘리지 않음).
 * S 는 머리에 한 번만 — 여기서 다시 그리지 않는다. 대화가 시작되면 부르는 쪽이 뗀다(답이 먼저).
 */
export function ChatEmpty({ c, compact, topics, intro, onPick }: { c: Palette; compact: boolean; topics: Topic[]; intro: string | null; onPick: (t: Topic) => void }) {
  const t = coachCopy(useAppCoachLocale());
  return (
    <View style={{ gap: compact ? 12 : 16, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
      <Text accessibilityRole="header" style={[st.headline, emptyHeadlineType(compact), { color: c.ink }]}>
        {t.emptyHeadline}
      </Text>
      {/* 처음 쓰는 사람에게만 — 코치가 무엇을 읽고 답하는지(UX-135 6) */}
      {intro ? <Text style={[TYPE.sub, { color: c.muted }]}>{intro}</Text> : null}
      {topics.map((topic) => (
        <TopicCard key={topic.draft} c={c} topic={topic} hint={t.emptyPickHint} onPick={onPick} />
      ))}
    </View>
  );
}

function TopicCard({ c, topic, hint, onPick }: { c: Palette; topic: Topic; hint: string; onPick: (t: Topic) => void }) {
  return (
      <Press
        select
        accessibilityRole="button"
        accessibilityLabel={`${topic.title}. ${topic.sub}`}
        accessibilityHint={hint}
        onPress={() => onPick(topic)}
        style={[st.card, { backgroundColor: c.card, borderColor: c.line }]}>
        <View style={[st.icon, { backgroundColor: c.skyTint }]}>
          <Icon name={topic.icon} size={18} color={c.skyStrong} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[st.sub, { color: c.muted }]}>{topic.sub}</Text>
          <Text style={[st.title, { color: c.ink }]}>{topic.title}</Text>
        </View>
        <Icon name="arrow-up-right" size={16} color={c.muted} />
      </Press>
  );
}

/** 투명도 줄이기 — 빛 · 흐림 대신 불투명한 면 */
export function useReduceTransparency(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceTransparencyEnabled().then((v) => live && setOn(v));
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setOn);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return on;
}

/** 빛 · 흐림을 쓰지 않을 때 — 투명도 줄이기 또는 대비 높이기(팔레트가 대비 높이기 선 색을 쓴다) */
export function useQuietSurface(c: Palette): boolean {
  const theme = useTheme();
  const reduceTransparency = useReduceTransparency();
  return reduceTransparency || c.line !== PALETTES[theme].line;
}

const st = StyleSheet.create({
  headline: { fontWeight: '600', letterSpacing: -0.5, textAlign: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingVertical: 12, borderCurve: 'continuous' },
  icon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { ...TYPE.body, fontSize: 16, lineHeight: 21, fontWeight: '600' },
  sub: { fontSize: 13, lineHeight: 18 },
});
