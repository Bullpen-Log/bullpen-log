import { useEvent } from 'expo';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { Asset, AssetUriVersion } from 'expo-media-library';
import { useVideoPlayer, VideoView } from 'expo-video';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecentPhoto } from '~/compare/recent-photos';
import { Icon } from '~/shell/icon';

export type TileOrigin = { x: number; y: number; w: number; h: number };

function releasePreview(uri: string) {
  // Edited compositions can produce an SDK-owned temporary movie. Photos originals are retained.
  const normalize = (url: string) => url.replace('file:///private/var/', 'file:///var/');
  const docs = normalize(Paths.document.uri);
  if (!/\/Documents\/?$/.test(docs)) return;
  const prefix = docs.replace(/\/Documents\/?$/, '/tmp/MediaLibraryUriExtractorDirectory/slowMoVideo-');
  const path = normalize(uri);
  if (path.startsWith(prefix) && /^[\da-f-]{36}\.mov$/i.test(path.slice(prefix.length))) {
    try { new File(uri).delete(); } catch { /* Already purged. */ }
  }
}

function PreviewPlayer({ uri, playing, controls, onError, onFirstFrame }: { uri: string; playing: boolean; controls: boolean; onError: () => void; onFirstFrame: () => void }) {
  const player = useVideoPlayer(uri, p => { p.loop = true; });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  useEffect(() => { if (playing) player.play(); else player.pause(); }, [player, playing]);
  useEffect(() => { if (status === 'error') onError(); }, [status, onError]);
  return <VideoView player={player} nativeControls={controls} contentFit="contain" onFirstFrameRender={onFirstFrame}
    fullscreenOptions={{ enable: false }} style={StyleSheet.absoluteFill} />;
}

export function PhotoPreviewMovie({ photo, playing, controls = false }: { photo: RecentPhoto; playing: boolean; controls?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let open = true;
    let resolved: string | undefined;
    void new Asset(photo.uri).getUri({ version: AssetUriVersion.CURRENT }).then(uri => {
      if (!uri) { if (open) setFailed(true); return; }
      if (!open) return releasePreview(uri);
      resolved = uri;
      setUrl(uri);
    }, () => { if (open) setFailed(true); });
    return () => { open = false; if (resolved) releasePreview(resolved); };
  }, [photo.uri, attempt]);

  return <View testID="compare-photo-preview-movie" accessibilityLabel={photo.filename + ' 영상 미리보기'} style={st.movie}>
    {failed ? <>
      <Text accessibilityLiveRegion="polite" style={st.error}>영상을 재생할 수 없어요. 사진 접근 권한과 iCloud 연결을 확인해 주세요.</Text>
      {controls && <Pressable accessibilityRole="button" onPress={() => {
        setRendered(false); setUrl(null); setFailed(false); setAttempt(n => n + 1);
      }} style={st.retry}><Text style={st.retryText}>다시 시도</Text></Pressable>}
    </> : <>
      {url && <PreviewPlayer uri={url} playing={playing} controls={controls} onFirstFrame={() => setRendered(true)} onError={() => setFailed(true)} />}
      {!rendered && <View pointerEvents="none" style={st.loading}>
        <Image source={{ uri: photo.uri }} contentFit="contain" cachePolicy="memory" style={StyleSheet.absoluteFill} />
        <ActivityIndicator accessibilityLabel="미리보기 불러오는 중" color="white" />
      </View>}
    </>}
  </View>;
}

export function PhotoMoviePreview({ photo, origin, onClose }: { photo: RecentPhoto; origin: TileOrigin | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const lift = useSharedValue(0);
  const closing = useRef(false);
  const target = useRef<ComponentRef<typeof Pressable>>(null);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (reduce) return onClose();
    lift.set(withTiming(0, { duration: 150, easing: Easing.in(Easing.quad) }, done => {
      if (done) runOnJS(onClose)();
    }));
  };
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => { if (state === 'background') onClose(); });
    return () => sub.remove();
  }, [onClose]);
  const ratio = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 1;
  const availableW = Math.max(1, width - inset.left - inset.right - 28);
  const availableH = Math.max(1, height - inset.top - inset.bottom - 84);
  const w = Math.min(availableW, availableH * ratio);
  const h = w / ratio;
  const x = inset.left + (width - inset.left - inset.right - w) / 2;
  const y = inset.top + (height - inset.top - inset.bottom - h) / 2;
  const shade = useAnimatedStyle(() => ({ opacity: lift.value }));
  const card = useAnimatedStyle(() => ({
    transform: [
      { translateX: !reduce && origin ? (origin.x + origin.w / 2 - x - w / 2) * (1 - lift.value) : 0 },
      { translateY: !reduce && origin ? (origin.y + origin.h / 2 - y - h / 2) * (1 - lift.value) : 0 },
      { scaleX: reduce ? 1 : lift.value + (1 - lift.value) * (origin ? origin.w / w : 0.92) },
      { scaleY: reduce ? 1 : lift.value + (1 - lift.value) * (origin ? origin.h / h : 0.92) },
    ],
  }));
  return <Modal transparent animationType="none" supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}
    onRequestClose={close} onShow={() => {
      if (closing.current) return;
      lift.set(reduce ? 1 : withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) }));
      if (target.current) AccessibilityInfo.sendAccessibilityEvent?.(target.current, 'focus');
    }}>
    <View accessibilityViewIsModal onAccessibilityEscape={close} style={st.screen}>
      <Animated.View pointerEvents="none" style={[st.shade, shade]} />
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
      <Animated.View style={[st.card, { left: x, top: y, width: w, height: h }, card]}>
        <PhotoPreviewMovie photo={photo} playing controls />
      </Animated.View>
      <Pressable ref={target} accessibilityRole="button" accessibilityLabel="미리보기 닫기" onPress={close}
        style={[st.close, { top: inset.top + 4, right: inset.right + 12 }]}>
        <Icon name="x" size={23} color="white" />
      </Pressable>
    </View>
  </Modal>;
}

const st = StyleSheet.create({
  screen: { flex: 1 },
  movie: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  retryText: { color: '#B1EBFF', fontWeight: '600' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(4,12,22,0.72)' },
  card: { position: 'absolute', borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#000' },
  close: { position: 'absolute', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(23,34,45,0.86)' },
  error: { color: 'white', padding: 14, textAlign: 'center' },
});
