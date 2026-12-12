import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AppState, Dimensions, Linking, Pressable, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { referenceWatchUrl } from '@/lib/reference-video';
import { segmentHtml, type GuideReference } from '@/lib/workout/guide/reference';
import { SITE_URL } from '~/lib/site';
import { TYPE, usePalette } from '~/lib/ui';
import { activeExerciseVideo, nextVideoId } from '../exercise-video-active';
import { useExerciseVideoLifecycle, useOffscreenPause, visibleFraction } from '../exercise-video-visibility';

function openSource(url: string) {
  if (/^https:\/\/(?:(?:www|m)\.)?(?:youtube\.com|youtu\.be)\//i.test(url)) void Linking.openURL(url).catch(() => undefined);
}

/** 촬영본이 없는 동안 원작자의 공식 재생기로 투구 장면만 반복한다. */
export function GuideReferencePlayer({ segment, active, reduce }: { segment: GuideReference; active: boolean; reduce: boolean | null }) {
  const c = usePalette();
  const [pid] = useState(() => nextVideoId('purpose'));
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const box = useRef<ComponentRef<typeof View>>(null);
  const auto = useRef(true);
  const loaded = useRef(false);
  const source = useMemo(() => ({ html: segmentHtml(segment, SITE_URL), baseUrl: SITE_URL }), [segment]);
  const watch = referenceWatchUrl(segment.videoId) + '&t=' + Math.floor(segment.start) + 's';
  const revoked = useRef(false);
  const pause = useCallback(() => {
    revoked.current = true;
    auto.current = false;
    web.current?.injectJavaScript('window.pauseSegment && window.pauseSegment(); true;');
    activeExerciseVideo.release(pid);
  }, [pid]);
  const play = useCallback(() => {
    if (!active || !ready || !web.current || AppState.currentState !== 'active') return;
    revoked.current = false;
    activeExerciseVideo.activate(pid, pause);
    web.current.injectJavaScript('window.playSegment && window.playSegment(); true;');
  }, [active, ready, pid, pause]);
  useExerciseVideoLifecycle(pause);
  useOffscreenPause(box, playing, pause, 0.5);
  useEffect(() => {
    if (failed || ready) return;
    const timer = setTimeout(() => setFailed(true), 12000);
    return () => clearTimeout(timer);
  }, [ready, failed]);
  useEffect(
    () => () => {
      activeExerciseVideo.release(pid);
    },
    [pid]
  );
  useEffect(() => {
    if (!active || failed || reduce) {
      pause();
      return;
    }
    if (!ready || reduce === null || !auto.current) return;
    let live = true;
    box.current?.measureInWindow((x, y, width, height) => {
      if (!live || !auto.current || AppState.currentState !== 'active') return;
      auto.current = false;
      if (visibleFraction({ x, y, width, height }, Dimensions.get('window')) <= 0.5) return;
      play();
    });
    return () => {
      live = false;
    };
  }, [active, failed, pid, ready, reduce, pause, play]);
  if (failed)
    return (
      <Pressable accessibilityRole="link" onPress={() => openSource(watch)} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={[TYPE.sub, { color: c.link }]}>야마모토 투구 영상 · YouTube에서 보기</Text>
      </Pressable>
    );
  return (
    <View style={{ gap: 6 }}>
      <View
        ref={box}
        onTouchStart={() => {
          if (!active || AppState.currentState !== 'active') return;
          revoked.current = false;
          web.current?.injectJavaScript('window.userGesture && window.userGesture(); true;');
        }}
        collapsable={false}
        style={{ height: 200, minWidth: 200, backgroundColor: '#000' }}
      >
        <WebView
          ref={web}
          source={source}
          originWhitelist={['*']}
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          scrollEnabled={false}
          onLoadEnd={() => {
            loaded.current = true;
          }}
          onShouldStartLoadWithRequest={(r) => {
            if (r.isTopFrame === false || r.url === 'about:blank') return true;
            if (!loaded.current && (r.url === SITE_URL || r.url === SITE_URL + '/')) return true;
            openSource(r.url);
            return false;
          }}
          onOpenWindow={(event) => openSource(event.nativeEvent.targetUrl)}
          onError={() => setFailed(true)}
          onContentProcessDidTerminate={() => setFailed(true)}
          onMessage={({ nativeEvent: { data } }) => {
            if (data === 'ready') setReady(true);
            if (data === 'error') setFailed(true);
            if (data === 'paused') {
              setPlaying(false);
              activeExerciseVideo.release(pid);
            }
            if (data === 'playing') {
              if (!active || revoked.current || AppState.currentState !== 'active') {
                pause();
                return;
              }
              activeExerciseVideo.activate(pid, pause);
              setPlaying(true);
            }
          }}
          style={{ backgroundColor: '#000' }}
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="야마모토 투구 원본 영상"
          onPress={() => openSource(watch)}
          style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}
        >
          <Text style={[TYPE.sub, { color: c.muted }]}>야마모토 · Paradigm Pitching</Text>
          <Text style={[TYPE.sub, { color: c.muted }]}>원본 속도 3회 · 0.5배속 1회</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? '구간 일시정지' : '구간 재생'}
          disabled={!active || !ready}
          onPress={playing ? pause : play}
          style={{ minHeight: 44, minWidth: 52, justifyContent: 'center', alignItems: 'center' }}
        >
          <Text style={[TYPE.sub, { color: c.link, fontWeight: '700' }]}>{playing ? '일시정지' : '재생'}</Text>
        </Pressable>
      </View>
    </View>
  );
}
