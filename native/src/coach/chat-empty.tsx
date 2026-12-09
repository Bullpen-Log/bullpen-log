import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { PALETTES, TYPE, useTheme, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { emptyHeadlineType, type Suggestion } from './chat-follow';

/** 새 대화 위쪽 빛의 높이 — 이 안에서 바탕으로 사라진다 */
const GLOW_H = 150;

/**
 * 새 대화 첫 화면(2026-12-08 대화 화면 다시 그리기) — 한 문장과 추천 두 개. 추천은 줄을 바꿔 둘 다 읽히고(옆으로 잘리지 않음),
 * 누르면 입력 칸의 초안만 채운다(보내지 않는다). S 는 머리에 한 번만 — 여기서 다시 그리지 않는다.
 */
export function ChatEmpty({ c, compact, suggestions, onPick }: { c: Palette; compact: boolean; suggestions: Suggestion[]; onPick: (s: Suggestion) => void }) {
  return (
    <View style={{ gap: 16 }}>
      <Text accessibilityRole="header" style={[st.headline, emptyHeadlineType(compact), { color: c.ink }]}>
        오늘 어떤 훈련을 했나요?
      </Text>
      <View style={st.chips}>
        {suggestions.map((s) => (
          <Press
            key={s.label}
            select
            accessibilityRole="button"
            accessibilityLabel={s.label}
            accessibilityHint="입력 칸에 넣어요. 고친 뒤 보내요."
            onPress={() => onPick(s)}
            style={[st.chip, { backgroundColor: c.card, borderColor: c.line }]}>
            <Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>{s.label}</Text>
          </Press>
        ))}
      </View>
    </View>
  );
}

function useReduceTransparency(): boolean {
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

/**
 * 새 대화 위쪽 빛 — 시안 약 10% · 보라 약 6%, 위 150pt 안에서 바탕으로 사라지는 멈춘 빛(움직임 없음). 대화가 시작되면 부르는 쪽이 뗀다.
 * 두 빛 모두 상자 네 변에서 0 이 되게 놓는다(변에 닿으면 손잡이 밑 · 오른쪽에 빛의 경계선이 보였다).
 * 대비 높이기 · 투명도 줄이기면 그리지 않는다(불투명한 읽기 면 먼저). 라이트는 같은 색을 조금 옅게.
 */
export function ChatGlow({ c }: { c: Palette }) {
  const theme = useTheme();
  const reduceTransparency = useReduceTransparency();
  const highContrast = c.line !== PALETTES[theme].line;
  if (reduceTransparency || highContrast) return null;
  const light = theme === 'light';
  const cyan = light ? 0.07 : 0.1;
  const violet = light ? 0.045 : 0.06;
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={st.glow}>
      <Svg width="100%" height={GLOW_H}>
        <Defs>
          <RadialGradient id="coach-cyan" cx="32%" cy="46%" rx="32%" ry="46%">
            <Stop offset="0" stopColor="#22d3ee" stopOpacity={cyan} />
            <Stop offset="1" stopColor="#22d3ee" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="coach-violet" cx="72%" cy="46%" rx="28%" ry="46%">
            <Stop offset="0" stopColor="#8b5cf6" stopOpacity={violet} />
            <Stop offset="1" stopColor="#8b5cf6" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={GLOW_H} fill="url(#coach-cyan)" />
        <Rect x="0" y="0" width="100%" height={GLOW_H} fill="url(#coach-violet)" />
      </Svg>
    </View>
  );
}

const st = StyleSheet.create({
  headline: { fontWeight: '700', letterSpacing: -0.6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  glow: { position: 'absolute', left: 0, right: 0, top: 0, height: GLOW_H },
});
