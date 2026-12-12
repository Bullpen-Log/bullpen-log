import type { BlurView as NativeBlur } from 'expo-blur';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { CoachMark } from './coach-mark';
import { useQuietSurface } from './chat-empty';
import { DM, type CoachAvatar } from './chat-edges';

/* 목록 서랍과 같은 길 — iOS 에 흐림 모듈이 있을 때만(없으면 색 판으로) */
const BlurView: typeof NativeBlur | null =
  Platform.OS === 'ios' && requireOptionalNativeModule('ExpoBlur')
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('expo-blur') as typeof import('expo-blur')).BlurView
    : null;

/**
 * 머리 밑 점점 흐려지기(COACH-DM-1212) — 떠 있는 머리 뒤로 지나가는 대화는 머리 밑 약 28pt 띠에서부터 흐려지고 위로 갈수록 창 바탕색에 녹아든다.
 * 조작 밑은 진한 흐림 한 장, 그 밑 띠는 얇은 흐림 판 여덟을 위에서부터 겹쳐(맨 아래 끝일수록 약하다) 한 번에 바뀌는 선이 없게 하고,
 * 바탕색 그라데이션이 그 끝을 다시 부드럽게 덮는다.
 * 움직이지 않는다(굴릴 때 JS 로 흐림을 바꾸지 않는다). 투명도 줄이기 · 대비 높이기는 불투명한 바탕 + 짧은 페이드, 흐림이 없으면 진한 색 판.
 * 머리의 단추 · 이름은 이 위에 그려져 늘 또렷하다. 누름 · 화면 읽기는 받지 않는다.
 */
/* 띠의 얇은 흐림 판 여덟 — i = 0 이 가장 길고 가장 약하다(맨 아래 끝선이 보이지 않게). 큰 글씨에서도 끝선이 덜 보이도록 세기를 점점 */
const FEATHER_STEPS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5] as const;
/* 조작 밑(머리 높이 - 10pt 까지)은 한 장 더 — 지나가는 글이 비쳐 읽히지 않게 */
const UNDER_CONTROLS = 28;

export function HeaderVeil({ c, height }: { c: Palette; height: number }) {
  const quiet = useQuietSurface(c);
  const theme = useTheme();
  if (height <= 0) return null;
  const total = height + DM.feather;
  const blur = !quiet && BlurView;
  /* 바탕색 덮개의 진하기 — 맨 위 · 머리 밑 끝 · 띠 끝(0) */
  const [a0, a1] = quiet ? [1, 1] : blur ? [0.94, 0.64] : [0.98, 0.94];
  const solid = height / total;
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[st.veil, { height: total }]}>
      {blur
        ? (() => {
            const B = blur;
            const tint = theme === 'light' ? 'light' : 'dark';
            return (
              <>
                {FEATHER_STEPS.map((k, i) => (
                  /* i = 0 이 가장 길다(띠 끝 가까이까지), 갈수록 머리 쪽에서 끝난다 */
                  <B key={i} tint={tint} intensity={k} style={[st.fill, { height: height - 4 + DM.feather * 0.9 * (1 - i / FEATHER_STEPS.length) }]} />
                ))}
                <B tint={tint} intensity={UNDER_CONTROLS} style={[st.fill, { height: Math.max(0, height - 10) }]} />
              </>
            );
          })()
        : null}
      <Svg width="100%" height={total} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="coach-head-veil" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.page} stopOpacity={a0} />
            <Stop offset={Math.max(0, solid - 0.04)} stopColor={c.page} stopOpacity={a1} />
            <Stop offset={Math.min(1, solid + (1 - solid) * 0.45)} stopColor={c.page} stopOpacity={a1 * 0.35} />
            <Stop offset="1" stopColor={c.page} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={total} fill="url(#coach-head-veil)" />
      </Svg>
    </View>
  );
}

/**
 * 코치 얼굴(COACH-DM-1212) — 기본 코치는 지금의 S, 이름 있는 코치는 짧은 이름 첫 글자에 그 코치의 옅은 빛, 모르면 중립. 사진 · 접속 표시는 없다.
 * 꾸밈이라 화면 읽기는 읽지 않는다(이름은 머리 · 말풍선 글이 읽는다)
 */
export function CoachAvatarView({ avatar, size, c }: { avatar: CoachAvatar; size: number; c: Palette }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (avatar.kind === 'mark')
    return (
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={[st.avatar, box]}>
        <CoachMark size={size} />
      </View>
    );
  if (avatar.kind === 'mono')
    return (
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={[st.avatar, box, { backgroundColor: withAlpha(avatar.accent, 0.16), borderColor: withAlpha(avatar.accent, 0.55), borderWidth: StyleSheet.hairlineWidth }]}
      >
        <Text allowFontScaling={false} style={{ color: c.ink, fontSize: Math.round(size * 0.44), fontWeight: '700' }}>
          {avatar.glyph}
        </Text>
      </View>
    );
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[st.avatar, box, { backgroundColor: c.chip }]}>
      <Icon name="user-round" size={Math.round(size * 0.5)} strokeWidth={2.2} color={c.muted} />
    </View>
  );
}

/** 날짜 줄 — 가운데 · 옅은 글 · 틀 · 선 없음. 글씨 크기는 따라 커진다 */
export function DayDivider({ c, label }: { c: Palette; label: string }) {
  return (
    <Text accessibilityRole="text" style={[st.day, { color: c.muted }]}>
      {label}
    </Text>
  );
}

const st = StyleSheet.create({
  veil: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0 },
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  day: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', textAlign: 'center', marginTop: 18, marginBottom: 10 },
});
