import type { BlurView as BlurViewType } from 'expo-blur';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useTheme, withAlpha, type Palette } from '~/lib/ui';
import { useQuietSurface } from './chat-empty';
import { drawerVeilFor } from './surface-model';
import { CoachThreadList, type ThreadListDone } from './thread-list';

const BlurView: typeof BlurViewType | null = requireOptionalNativeModule('ExpoBlur')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('expo-blur') as typeof import('expo-blur')).BlurView
  : null;

/**
 * 코치 창 안 대화 목록 서랍(12-09, sinker-coach-reference-review) — 열기 · 닫기 순서는 coach/drawer-model.ts, 움직임 값 progress(0 닫힘 ~ 1 열림)는 부르는 쪽.
 * - 밑의 대화는 지우거나 다시 만들지 않고 그 자리에 둔 채 흐리고 조금 어둡게 덮는다(한 장의 흐림 면). 오른쪽에 흐린 대화가 조금 비친다.
 * - 목록 면은 불투명해 글과 누를 곳이 선명하다. 왼쪽에서 들어온다(움직임 줄이기면 그 자리에서 옅어지기만).
 * - 투명도 줄이기 · 대비 높이기 · 흐림 없는 앱: 흐림 대신 거의 불투명한 바탕색으로 덮어 밑의 글이 비치지 않게.
 * - 열린 동안 누름 · 화면 읽기 초점은 목록 안에만(밑의 대화 · 입력은 부르는 쪽이 숨긴다). 오른쪽 비친 곳을 누르거나 '나가기'면 목록만 닫는다.
 */
export function ThreadDrawer({
  c,
  owner,
  progress,
  width,
  reduceMotion,
  onCancel,
  onDone,
  onSettings,
  bottomInset,
  onRename,
  titleRef,
}: {
  c: Palette;
  owner: string;
  progress: SharedValue<number>;
  width: number;
  reduceMotion: boolean;
  onCancel: () => void;
  onDone: (why: ThreadListDone) => void;
  onSettings: () => void;
  bottomInset: number;
  onRename: (id: string, title: string) => void;
  titleRef: Ref<ComponentRef<typeof View>>;
}) {
  const theme = useTheme();
  const quiet = useQuietSurface(c) || !BlurView;
  const veilLook = drawerVeilFor(quiet);
  const veil = useAnimatedStyle(() => ({ opacity: progress.value }));
  const panel = useAnimatedStyle(() =>
    reduceMotion ? { opacity: progress.value, transform: [{ translateX: 0 }] } : { opacity: 1, transform: [{ translateX: -(width + 24) * (1 - progress.value) }] }
  );
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* 밑의 대화 — 흐리고 조금 어둡게. 누르면 목록만 닫는다(화면 읽기에는 숨김: 목록 안 '닫기' 동작 · 나가기로) */}
      <Animated.View style={[StyleSheet.absoluteFill, veil]}>
        <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={onCancel}>
          {veilLook.blur && BlurView ? <BlurView intensity={18} tint={theme === 'light' ? 'light' : 'dark'} style={StyleSheet.absoluteFill} /> : null}
          {/* 투명도 줄이기 · 대비 높이기 · 흐림 없음 — 완전히 불투명한 바탕색(밑의 글 · 단추가 비치지 않는다) */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(c.page, veilLook.alpha) }]} />
        </Pressable>
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={onCancel}
        accessibilityActions={[{ name: 'escape', label: '목록 닫기' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'escape') onCancel();
        }}
        style={[
          st.panel,
          { width, backgroundColor: c.page, borderRightColor: withAlpha(theme === 'light' ? '#0b1220' : '#ffffff', 0.12), boxShadow: `8px 0 28px ${withAlpha('#000000', theme === 'light' ? 0.16 : 0.42)}` },
          panel,
        ]}
      >
        <CoachThreadList c={c} owner={owner} variant="drawer" onDone={onDone} onClose={onCancel} onSettings={onSettings} bottomInset={bottomInset} onRename={onRename} titleRef={titleRef} />
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  panel: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRightWidth: StyleSheet.hairlineWidth, borderTopRightRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden', borderCurve: 'continuous' },
});
