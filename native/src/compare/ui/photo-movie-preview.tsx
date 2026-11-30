import { useEvent } from 'expo';
import { File, Paths } from 'expo-file-system';
import { Asset, AssetUriVersion } from 'expo-media-library';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecentPhoto } from '~/compare/recent-photos';
import { IconBtn, TextBtn } from '~/compare/ui/workspace-parts';
import { TYPE, usePalette } from '~/lib/ui';

function releasePreview(uri: string) {
  // Only edited compositions produce an SDK-owned temporary movie. Never remove a Photos resource.
  const normalize = (url: string) => url.replace('file:///private/var/', 'file:///var/');
  const prefix = normalize(Paths.document.uri).replace(/\/Documents\/?$/, '/tmp/MediaLibraryUriExtractorDirectory/slowMoVideo-');
  const path = normalize(uri);
  if (path.startsWith(prefix) && /^[\da-f-]{36}\.mov$/i.test(path.slice(prefix.length))) {
    try { new File(uri).delete(); } catch { /* Already purged. */ }
  }
}

function PreviewPlayer({ uri, onError }: { uri: string; onError: () => void }) {
  const player = useVideoPlayer(uri, p => { p.play(); });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  useEffect(() => { if (status === 'error') onError(); }, [status, onError]);
  return <View style={st.fill}>
    <VideoView player={player} nativeControls contentFit="contain" fullscreenOptions={{ enable: false }} style={st.fill} />
    {status === 'loading' && <ActivityIndicator pointerEvents="none" color="white" style={StyleSheet.absoluteFill} />}
  </View>;
}

export function PhotoMoviePreview({ photo, onClose }: { photo: RecentPhoto; onClose: () => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let open = true;
    let resolved: string | undefined;
    // SDK 58 requests iCloud access and resolves the asset with its Photos edits.
    void new Asset(photo.uri).getUri({ version: AssetUriVersion.CURRENT }).then(uri => {
      resolved = uri;
      if (!open) return releasePreview(uri);
      if (!uri) return setFailed(true);
      setUrl(uri);
    }, () => { if (open) setFailed(true); });
    return () => { open = false; if (resolved) releasePreview(resolved); };
  }, [photo.uri, attempt]);

  return (
    <Modal animationType="fade" presentationStyle="fullScreen" supportedOrientations={['portrait', 'landscape-left', 'landscape-right']} onRequestClose={onClose}>
      <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[st.screen, { paddingTop: inset.top, paddingBottom: inset.bottom,
        paddingLeft: inset.left, paddingRight: inset.right, backgroundColor: c.card }]}>
        <View style={st.bar}>
          <Text accessibilityRole="header" numberOfLines={1} style={[TYPE.card, st.fill, { color: c.ink }]}>{photo.filename || '영상 미리보기'}</Text>
          <IconBtn icon="x" label="미리보기 닫기" onPress={onClose} />
        </View>
        {failed ? <View style={st.center}>
          <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>영상을 재생할 수 없어요. 사진 접근 권한과 iCloud 연결을 확인해 주세요.</Text>
          <TextBtn label="다시 시도" onPress={() => { setFailed(false); setUrl(null); setAttempt(n => n + 1); }} />
        </View> : url ? <PreviewPlayer uri={url} onError={() => setFailed(true)} /> : <ActivityIndicator accessibilityLabel="미리보기 불러오는 중" color={c.link} style={st.fill} />}
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, minHeight: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16 },
});
