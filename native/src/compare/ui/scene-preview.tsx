import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { NativeLinkPreviewActionProps, NativeLinkPreviewContentProps, NativeLinkPreviewProps } from 'expo-router/build/link/preview/native';
import { Image } from 'expo-image';
import { VideoView, type VideoPlayer, type VideoThumbnail } from 'expo-video';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clock } from '~/compare/timing';
import { playerCall } from '~/videos/player-parts';
import { PALETTES } from '~/lib/design-tokens';

type Origin = { cx: number; cy: number; w: number; h: number };
export type HeldScene = { time: number; origin: Origin | null };

// Use the SDK 58 UIKit bridge directly. Router Link.Preview would prefetch an href
// and commit navigation when tapped. This interaction has no navigation target.
// Resolve the views only after the binary confirms it has this module. The
// high-level Link also consults a build-time EXPO_OS and owns route activation.
const moduleName = 'ExpoRouterNativeLinkPreview';
export const hasSystemScenePreview = Platform.OS === 'ios' && !Platform.isTV &&
  (globalThis as typeof globalThis & { RN$Bridgeless?: boolean }).RN$Bridgeless === true &&
  !!requireOptionalNativeModule(moduleName);
export const NativeLinkPreview = hasSystemScenePreview ? requireNativeView<NativeLinkPreviewProps>(moduleName, 'NativeLinkPreviewView') : null;
export const NativeLinkPreviewContent = hasSystemScenePreview ? requireNativeView<NativeLinkPreviewContentProps>(moduleName, 'NativeLinkPreviewContentView') : null;
export const NativeLinkPreviewAction = hasSystemScenePreview ? requireNativeView<NativeLinkPreviewActionProps>(moduleName, 'LinkPreviewNativeActionView') : null;

function useSceneFrame(player: VideoPlayer, time: number) {
  const [frame, setFrame] = useState<VideoThumbnail | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    let loaded: VideoThumbnail | undefined;
    // Omitting a size cap requests the original, orientation-corrected pixels.
    // The existing players stay mounted and the library's small poster is never used.
    void player.generateThumbnailsAsync([time]).then(([image]) => {
      if (!alive) {
        image?.release();
        return;
      }
      loaded = image;
      if (image) setFrame(image);
      else setFailed(true);
    }, () => { if (alive) setFailed(true); });
    return () => {
      alive = false;
      loaded?.release();
    };
  }, [player, time]);

  return { frame, failed };
}

function SystemSceneFrame({ player, time, mirror, label }: { player: VideoPlayer; time: number; mirror: boolean; label: string }) {
  const { frame, failed } = useSceneFrame(player, time);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label + ' ' + clock(time) + ' 장면 미리보기'}
      style={[StyleSheet.absoluteFill, st.nativeFrame]}>
      {frame ? <Image source={frame} contentFit="contain" accessibilityIgnoresInvertColors style={[StyleSheet.absoluteFill, mirror && st.mirror]} />
        : failed ? <Text style={st.error}>이 장면을 불러오지 못했어요</Text> : <ActivityIndicator color={PALETTES.navy.link} />}
    </View>
  );
}

export function SystemScenePreview({ player, aspect, mirror, label, onStart, children }: {
  player: VideoPlayer; aspect: number; mirror: boolean; label: string; onStart?: () => void; children: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const [time, setTime] = useState<number | null>(null);
  if (!NativeLinkPreview || !NativeLinkPreviewContent || !NativeLinkPreviewAction) return children;
  const w = Math.min(width - inset.left - inset.right - 24, (height - inset.top - inset.bottom - 92) * aspect);
  const size = { width: Math.max(1, w), height: Math.max(1, w / aspect) };
  return (
    <NativeLinkPreview pointerEvents={onStart ? 'auto' : 'none'} previewActivationPath={undefined} style={StyleSheet.absoluteFill}
      onWillPreviewOpen={() => {
        // UIKit owns both the lift and its haptic. A second impact would fire twice.
        if (!onStart) return;
        const current = playerCall.time(player);
        onStart();
        setTime(Math.max(0, current));
      }}
      onPreviewDidClose={() => setTime(null)}>
      {children}
      {/* UIKit may choose a smaller card. Its controller supplies the actual shadow-node bounds. */}
      <NativeLinkPreviewContent preferredContentSize={size} style={[st.nativeFrame, { position: 'absolute', top: 0, left: 0 }]}>
        {time != null ? <SystemSceneFrame player={player} time={time} mirror={mirror} label={label} /> : null}
      </NativeLinkPreviewContent>
      <NativeLinkPreviewAction identifier="dismiss-scene-preview" title="미리보기 닫기" icon="xmark" onSelected={() => {}} />
    </NativeLinkPreview>
  );
}

export function ScenePreview({ scene, player, aspect, mirror, label, onClose }: {
  scene: HeldScene;
  player: VideoPlayer;
  aspect: number;
  mirror: boolean;
  label: string;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const lift = useSharedValue(0);
  const closing = useRef(false);
  const target = useRef<ComponentRef<typeof View>>(null);
  const { frame, failed } = useSceneFrame(player, scene.time);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => { if (state !== 'active') onClose(); });
    return () => sub.remove();
  }, [onClose]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (reduce) return onClose();
    lift.set(withTiming(0, { duration: 155, easing: Easing.in(Easing.quad) }, done => {
      if (done) runOnJS(onClose)();
    }));
  };

  const ratio = frame && frame.height > 0 ? frame.width / frame.height : aspect;
  const availableW = Math.max(1, width - inset.left - inset.right - 28);
  const availableH = Math.max(1, height - inset.top - inset.bottom - 32);
  const w = Math.min(availableW, availableH * ratio);
  const h = w / ratio;
  const x = inset.left + (width - inset.left - inset.right - w) / 2;
  const y = inset.top + (height - inset.top - inset.bottom - h) / 2;
  const from = scene.origin;
  const dx = from ? from.cx - x - w / 2 : 0;
  const dy = from ? from.cy - y - h / 2 : 0;
  const scale = from ? Math.max(0.15, Math.min(0.94, from.w / w, from.h / h)) : 0.92;
  const veil = useAnimatedStyle(() => ({ opacity: lift.value }));
  const card = useAnimatedStyle(() => ({
    opacity: reduce ? 1 : 0.45 + 0.55 * lift.value,
    transform: [
      { translateX: reduce ? 0 : dx * (1 - lift.value) },
      { translateY: reduce ? 0 : dy * (1 - lift.value) },
      { scale: reduce ? 1 : scale + (1 - scale) * lift.value },
    ],
  }));

  const a11y = label + ' ' + clock(scene.time) + (failed ? ', 장면을 불러오지 못했어요' : ', 장면 미리보기') + ', 닫기';
  return (
    <Modal transparent animationType="none" supportedOrientations={['portrait', 'landscape-left', 'landscape-right']} onRequestClose={close}
      onShow={() => {
        if (closing.current) return;
        lift.set(reduce ? 1 : withTiming(1, { duration: 240, easing: Easing.bezier(0.18, 0.86, 0.2, 1) }));
        if (target.current) AccessibilityInfo.sendAccessibilityEvent?.(target.current, 'focus');
      }}>
      <View style={st.screen} accessibilityViewIsModal onAccessibilityEscape={close}>
        <Animated.View style={[StyleSheet.absoluteFill, st.veil, veil]} pointerEvents="none" />
        <Pressable ref={target} accessibilityRole="button" accessibilityLabel={a11y} onAccessibilityEscape={close} onPress={close} style={StyleSheet.absoluteFill}>
          <Animated.View pointerEvents="none" style={[st.card, { left: x, top: y, width: w, height: h }, card]}>
            {Platform.OS === 'web'
              ? <VideoView player={player} nativeControls={false} contentFit="contain" style={[StyleSheet.absoluteFill, mirror && st.mirror]} />
              : frame ? <Image source={frame} contentFit="contain" accessibilityIgnoresInvertColors style={[StyleSheet.absoluteFill, mirror && st.mirror]} />
              : failed ? <Text style={st.error}>이 장면을 불러오지 못했어요</Text>
              : <ActivityIndicator color={PALETTES.navy.link} />}
          </Animated.View>
        </Pressable>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1 },
  nativeFrame: { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  veil: { backgroundColor: 'rgba(4,12,22,0.68)' },
  card: { position: 'absolute', borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', boxShadow: '0 12px 35px rgba(0,0,0,0.36)' },
  mirror: { transform: [{ scaleX: -1 }] },
  error: { color: PALETTES.navy.ink, padding: 12, textAlign: 'center' },
});
