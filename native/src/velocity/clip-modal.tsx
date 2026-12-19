import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';

/** 다시 보기 머리 — 구속(큰 글) · 몇 번째 공인지, 앞뒤 공으로 넘기기. 안 주면 닫기만 */
export type ClipInfo = { title: string; sub?: string; onPrev?: () => void; onNext?: () => void };

/** 잰 공의 클립 다시 보기 — 앱 카메라가 tmp 에 둔 파일을 그대로(저장 전이라 서버엔 아직 없다). 소리 없음 · 되풀이 · 0.5배 */
export function ClipModal({ path, onClose, info }: { path: string | null; onClose: () => void; info?: ClipInfo | null }) {
  const uri = path ? (path.startsWith('file://') ? path : `file://${path}`) : null;
  return (
    <Modal visible={path != null} animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait']}>
      {/* 공을 넘기면 재생기를 새로(key) */}
      {uri ? <Clip key={uri} uri={uri} onClose={onClose} info={info ?? null} /> : null}
    </Modal>
  );
}

function Clip({ uri, onClose, info }: { uri: string; onClose: () => void; info: ClipInfo | null }) {
  const inset = useSafeAreaInsets();
  const [slow, setSlow] = useState(false);
  const player = useVideoPlayer(uri, (p) => {
    p.muted = true;
    p.loop = true;
    p.play();
  });
  const toggle = () => {
    setRate(player, slow ? 1 : 0.5);
    setSlow(!slow);
  };
  return (
    <View style={styles.root}>
      <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls contentFit="contain" />
      <View style={[styles.top, { top: inset.top + 8 }]} pointerEvents="box-none">
        <Press accessibilityRole="button" accessibilityLabel="닫기" onPress={onClose} style={styles.pill}>
          <Text style={styles.pillText}>닫기</Text>
        </Press>
        <Press accessibilityRole="button" accessibilityLabel={slow ? '보통 빠르기로' : '절반 빠르기로'} onPress={toggle} style={[styles.pill, slow && styles.pillOn]}>
          <Text style={[styles.pillText, slow && { color: '#0b1220' }]}>0.5배</Text>
        </Press>
      </View>
      {info ? (
        <View style={[styles.nav, { top: inset.top + 64 }]} pointerEvents="box-none">
          <Nav icon="chevron-left" label="앞 공" onPress={info.onPrev} />
          <View style={styles.info} accessible accessibilityLabel={`${info.title}${info.sub ? `, ${info.sub}` : ''}`}>
            <Text style={styles.title} maxFontSizeMultiplier={1.2}>
              {info.title}
            </Text>
            {info.sub ? <Text style={styles.sub}>{info.sub}</Text> : null}
          </View>
          <Nav icon="chevron-right" label="뒤 공" onPress={info.onNext} />
        </View>
      ) : null}
    </View>
  );
}

/* 재생기는 훅이 준 값이라 컴포넌트 안에서 바로 고치면 린트(react-hooks/immutability)에 걸린다 — 밖의 함수로(pitch/video.tsx 와 같은 길) */
function setRate(p: VideoPlayer, r: number) {
  p.playbackRate = r;
}

function Nav({ icon, label, onPress }: { icon: 'chevron-left' | 'chevron-right'; label: string; onPress?: () => void }) {
  if (!onPress) return <View style={{ width: 48 }} />;
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.round}>
      <Icon name={icon} size={20} color="#fff" />
    </Press>
  );
}

const SCRIM = 'rgba(5,9,17,0.82)';
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  pill: { height: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', backgroundColor: SCRIM },
  pillOn: { backgroundColor: '#7dd3fc' },
  pillText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  nav: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: SCRIM },
  info: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, alignItems: 'center', backgroundColor: SCRIM },
  title: { color: '#fff', fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sub: { color: '#94a3b8', fontSize: 13, marginTop: 2 },
});
