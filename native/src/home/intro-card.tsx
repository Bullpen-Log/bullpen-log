import { useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { HIGHLIGHT_ART, type HomeHighlightKey } from '~/home/highlight-card';
import { RADIUS, TYPE, usePalette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon, type IconName } from '~/shell/icon';

/*
 * 기능 메인 맨 위 소개 카드(김민 12-22 영상 비교 'A 다듬음' → 3D 동작 분석도 같은 방식) — 홈 하이라이트 카드의 그림 · 색 그대로,
 * 그림 위 굵은 제목과 시작 단추 하나. 큰 글씨면 그림을 빼고 글에 자리를 준다(홈 카드와 같은 기준).
 */
const INTRO_MIN = 168;
/** 그림 비율 — 늘리지 않고 오른쪽 기준으로 채운다 */
function ratioOf(image: number | undefined): number {
  const s = image != null ? Image.resolveAssetSource(image) : null;
  return s?.width && s.height ? s.width / s.height : 2;
}

export function IntroCard({ art, title, action, a11yLabel, onStart, disabled }: {
  art: HomeHighlightKey; title: string; action: string; a11yLabel: string; onStart: () => void; disabled?: boolean;
}) {
  const c = usePalette();
  const look = HIGHLIGHT_ART[art];
  const ratio = ratioOf(look.image);
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const showArt = fontScale < 1.35;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[st.intro, { minHeight: showArt ? Math.max(INTRO_MIN, width / ratio) : INTRO_MIN, backgroundColor: look.background, borderColor: c.line, boxShadow: c.floatHero }]}>
      {showArt && look.image != null ? (
        <Image accessibilityIgnoresInvertColors source={look.image} style={[st.art, { aspectRatio: ratio }]} />
      ) : null}
      <View style={st.copy}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[st.title, showArt && st.titleArt, { color: look.ink }]}>{title}</Text>
        <ActionButton label={action} a11yLabel={a11yLabel} compact onPress={onStart} disabled={disabled} />
      </View>
    </View>
  );
}

/** 기록이 없을 때만 — 쓰는 법 세 칸 */
export function IntroSteps({ steps }: { steps: [IconName, string][] }) {
  const c = usePalette();
  return (
    <View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[TYPE.section, st.head, { color: c.ink }]}>쓰는 법</Text>
      <View style={[st.steps, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
        <HomeCardLight c={c} leftEdge={false} />
        {steps.map(([icon, label]) => (
          <View key={icon} style={st.step}>
            <View style={[st.stepIcon, { backgroundColor: c.chip }]}><Icon name={icon} size={22} color={c.link} /></View>
            <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.ink, textAlign: 'center' }]}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  intro: { borderRadius: RADIUS.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  art: { position: 'absolute', top: 0, right: 0, bottom: 0 },
  copy: { flex: 1, gap: 16, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 16, justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontSize: 23, lineHeight: 29, fontWeight: '800', letterSpacing: -0.78 },
  titleArt: { maxWidth: '55%' },
  head: { marginTop: 32, marginBottom: 12 },
  steps: { flexDirection: 'row', paddingTop: 20, paddingBottom: 18, paddingHorizontal: 8, borderRadius: RADIUS.card },
  step: { flex: 1, alignItems: 'center', gap: 10 },
  stepIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
