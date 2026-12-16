import type { BlurView as NativeBlur } from 'expo-blur';
import { Image } from 'expo-image';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { useQuietSurface } from './chat-empty';
import { DM, type CoachAvatar, type CoachPortrait } from './chat-edges';

/* 목록 서랍과 같은 길 — iOS 에 흐림 모듈이 있을 때만(없으면 색 판으로) */
const BlurView: typeof NativeBlur | null =
  Platform.OS === 'ios' && requireOptionalNativeModule('ExpoBlur')
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('expo-blur') as typeof import('expo-blur')).BlurView
    : null;

/**
 * 머리 밑 점점 흐려지기(COACH-DM-1212) — 떠 있는 머리 뒤로 지나가는 대화는 머리 밑 약 28pt 띠에서부터 흐려지고 위로 갈수록 창 바탕색에 녹아든다.
 * 강한 한 장의 끝이 보이지 않도록 같은 수의 흐림 판을 긴 쪽부터 약하게 겹친다.
 * 글 · 단추는 항상 이 위에 그린다. 투명도 줄이기와 대비 높이기에서는 불투명한 판으로 바꾼다.
 */
const FEATHER_STEPS = [1, 2, 3, 4, 5, 6, 7, 9, 11] as const;

export function HeaderVeil({ c, height, feather = DM.feather }: { c: Palette; height: number; feather?: number }) {
  const quiet = useQuietSurface(c);
  const theme = useTheme();
  if (height <= 0) return null;
  const total = height + feather;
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
                  <B key={i} tint={tint} intensity={k} style={[st.fill, { height: Math.max(0, height + feather * 0.7 - (i * 5 * feather) / DM.feather) }]} />
                ))}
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

// Keep literal asset imports so Expo includes every localized portrait in the update.
const PORTRAITS: Record<CoachPortrait, number> = {
  'ko-ai': require('../../assets/coach/profiles/ko-ai.jpg'),
  'ko-kang': require('../../assets/coach/profiles/ko-kang.jpg'),
  'ko-park': require('../../assets/coach/profiles/ko-park.jpg'),
  'ko-choi': require('../../assets/coach/profiles/ko-choi.jpg'),
  'ko-kang-strong': require('../../assets/coach/profiles/ko-kang-strong.jpg'),
  'en-ai': require('../../assets/coach/profiles/en-ai.jpg'),
  'en-kang': require('../../assets/coach/profiles/en-kang.jpg'),
  'en-park': require('../../assets/coach/profiles/en-park.jpg'),
  'en-choi': require('../../assets/coach/profiles/en-choi.jpg'),
  'en-kang-strong': require('../../assets/coach/profiles/en-kang-strong.jpg'),
  'ja-ai': require('../../assets/coach/profiles/ja-ai.jpg'),
  'ja-kang': require('../../assets/coach/profiles/ja-kang.jpg'),
  'ja-park': require('../../assets/coach/profiles/ja-park.jpg'),
  'ja-choi': require('../../assets/coach/profiles/ja-choi.jpg'),
  'ja-kang-strong': require('../../assets/coach/profiles/ja-kang-strong.jpg'),
};

/** Names are read from the surrounding UI. The portrait is decorative. */
export function CoachAvatarView({ avatar, size, c }: { avatar: CoachAvatar; size: number; c: Palette }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[st.avatar, box, { backgroundColor: c.chip }]}
    >
      <Icon name="user-round" size={Math.round(size * 0.5)} strokeWidth={2.2} color={c.muted} />
      {avatar.kind === 'photo' ? (
        <>
          <Image
            source={PORTRAITS[avatar.portrait]}
            recyclingKey={avatar.portrait}
            accessible={false}
            contentFit="cover"
            cachePolicy="memory"
            style={StyleSheet.absoluteFill}
          />
          {avatar.strong ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, st.strongRing, { borderRadius: size / 2 }]} /> : null}
        </>
      ) : null}
    </View>
  );
}

/** 날짜 줄 — 가운데 · 옅은 글 · 틀 · 선 없음. 글씨 크기는 따라 커진다 */
export function DayDivider({ c, label, photo }: { c: Palette; label: string; photo?: boolean }) {
  return (
    <Text accessibilityRole="text" style={[st.day, { color: c.muted }, photo && [st.pill, { backgroundColor: c.page }]]}>
      {label}
    </Text>
  );
}

const st = StyleSheet.create({
  veil: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0 },
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  strongRing: { borderWidth: 1.5, borderColor: '#f59e0b' },
  pill: { alignSelf: 'center', borderRadius: 12, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 4 },
  day: { fontSize: 12, lineHeight: 16, fontWeight: '500', textAlign: 'center', marginTop: 18, marginBottom: 10 },
});
