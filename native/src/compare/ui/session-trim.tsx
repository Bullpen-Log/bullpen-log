import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer, type VideoPlayerStatus } from 'expo-video';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DOCK } from '~/coach/dock-model';
import { useCoachDockSlot } from '~/coach/dock-store';
import { activePair, editPairTrim, updatePair, updateSource, type ComparisonDocument } from '~/compare/doc';
import { compareLocalUri } from '~/compare/playback-source';
import { clock, MIN_TRIM_SEC, normalizeFacts, trimmedRange } from '~/compare/timing';
import { useSidePlayback, type Side } from '~/compare/ui/side-playback';
import { TrimControl } from '~/compare/ui/trim-control';
import { IconBtn, Seg, TextBtn } from '~/compare/ui/workspace-parts';
import { RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { playerCall, Scrubber, useVideoSource } from '~/videos/player-parts';

function setupPreview(p: VideoPlayer) {
  playerCall.setup(p, 1);
  p.muted = false;
}

function useOriginal(path: string, start: number, onDuration: (duration: number) => void) {
  const [attempt, setAttempt] = useState(0);
  const source = useVideoSource(path, attempt, compareLocalUri);
  const player = useVideoPlayer(source.uri, setupPreview);
  const [observed, setObserved] = useState<{ player: VideoPlayer; status: VideoPlayerStatus } | null>(null);
  const status = observed?.player === player ? observed.status : player.status;
  const ready = !!source.uri && status === 'readyToPlay';
  useEventListener(player, 'statusChange', e => setObserved({ player, status: e.status }));
  useEventListener(player, 'sourceLoad', e => onDuration(e.duration));
  const initialized = useRef<VideoPlayer | null>(null);
  const onReady = useEffectEvent(() => {
    onDuration(player.duration);
    if (initialized.current !== player) {
      initialized.current = player;
      playerCall.seek(player, start);
    }
  });
  useEffect(() => { if (ready) onReady(); }, [ready, player]);
  const error = source.error?.message ?? (status === 'error' ? '이 원본을 재생하지 못했어요. 다시 시도하거나 다른 영상을 골라 주세요.' : null);
  return { player, ready, error, retry: () => setAttempt(n => n + 1) };
}

type Props = {
  initial: ComparisonDocument;
  busy: boolean;
  onBack: (doc: ComparisonDocument) => void;
  onCreate: (doc: ComparisonDocument) => void;
};

export function SessionTrim({ initial, busy, onBack, onCreate }: Props) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const [doc, setDoc] = useState(initial);
  const [side, setSide] = useState<Side>('a');
  const pair = activePair(doc)!;
  const [times, setTimes] = useState({ a: pair.trims.a?.start ?? 0, b: pair.trims.b?.start ?? 0 });
  const [a, b] = doc.sources;
  const durations = { a: a.facts?.durationSec ?? null, b: b.facts?.durationSec ?? null };
  const ranges = { a: trimmedRange(durations.a, pair.trims.a), b: trimmedRange(durations.b, pair.trims.b) };
  const measure = (s: Side, duration: number) => {
    if (!Number.isFinite(duration) || duration <= 0) return;
    setDoc(d => {
      const p = activePair(d)!;
      const src = d.sources[s === 'a' ? 0 : 1];
      if (src.facts?.durationSec === duration) return d;
      const measured = updateSource(d, src.id, { facts: normalizeFacts({ ...src.facts, durationSec: duration }) });
      const cut = p.trims[s];
      if (!cut || cut.end <= duration) return measured;
      const clipped = trimmedRange(duration, cut);
      const retained = clipped && clipped.end - clipped.start >= MIN_TRIM_SEC && clipped.start > 0 ? clipped : null;
      return updatePair(measured, { trims: { ...p.trims, [s]: retained }, anchors: { ...p.anchors, [s]: retained?.start ?? 0 } });
    });
  };
  const originalA = useOriginal(a.path, ranges.a?.start ?? 0, duration => measure('a', duration));
  const originalB = useOriginal(b.path, ranges.b?.start ?? 0, duration => measure('b', duration));
  const current = side === 'a' ? originalA : originalB;
  const playback = useSidePlayback({
    pa: originalA.player, pb: originalB.player, rate: 1, ranges,
    onTime: (s, t) => setTimes(old => ({ ...old, [s]: t })),
  });
  const finish = (action: Props['onCreate']) => {
    if (busy) return;
    playback.stopAll();
    action(doc);
  };
  const goBack = useEffectEvent(() => finish(onBack));
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { goBack(); return true; });
    return () => sub.remove();
  }, []);
  const edit = (edge: 'start' | 'end' | 'reset', t: number) => {
    if (!busy) setDoc(d => editPairTrim(d, side, edge, t, durations)?.doc ?? d);
  };
  const seek = (t: number) => {
    if (!current.ready || busy) return;
    playback.stopAll();
    playerCall.seek(current.player, t);
    setTimes(old => ({ ...old, [side]: t }));
  };
  const range = ranges[side];
  const playing = playback.playing === side;
  const label = side.toUpperCase();
  const selected = side === 'a' ? a : b;
  // AI 코치 버튼은 맨 아래 안내 줄 오른쪽 52pt 칸에 선다(12-07 R3) — 구간 손잡이 · 재생 줄과 겹치지 않게(그 칸은 이 줄 안에만 있다).
  const pageBottom = Math.max(8, inset.bottom);
  const { width: pageW } = useWindowDimensions();
  const dockReserve = useCoachDockSlot({ left: pageW - inset.right - SPACE.side - DOCK.button, bottom: pageBottom }, 1);
  const hint = !durations[side] && current.ready
    ? '길이를 확인할 수 없어 이 영상은 전체 구간을 사용해요.'
    : '양 끝을 움직여 비교할 구간을 고르세요. 그대로 시작하면 영상 전체를 사용해요.';

  return (
    <View style={[st.page, { backgroundColor: c.page, paddingTop: inset.top, paddingBottom: pageBottom,
      paddingLeft: inset.left + SPACE.side, paddingRight: inset.right + SPACE.side }]}>
      <View style={st.header}>
        <IconBtn icon="back" label="영상 선택으로 돌아가기" disabled={busy} onPress={() => finish(onBack)} />
        <Text accessibilityRole="header" numberOfLines={1} style={[TYPE.card, st.heading, { color: c.ink }]}>비교 구간 선택</Text>
        <TextBtn label={busy ? '저장 중…' : '비교 시작'} primary disabled={busy} onPress={() => finish(onCreate)} />
      </View>
      <View style={[st.body, wide && st.wide]}>
        <View style={st.video}>
          {current.error ? <View style={[st.feedback, { backgroundColor: c.card }]}>
            <Text style={[TYPE.body, { color: c.ink }]}>{current.error}</Text>
            <TextBtn label="원본 다시 열기" disabled={busy} onPress={current.retry} />
          </View> : <>
            <VideoView key={side} player={current.player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain" allowsPictureInPicture={false} />
            {!current.ready && <ActivityIndicator accessibilityLabel="원본 여는 중" color={c.onAction} />}
          </>}
        </View>
        <ScrollView style={wide ? st.wideControls : st.controls} contentContainerStyle={st.controlsContent} bounces={false}>
          <View style={st.selection}>
            <Seg label="자를 영상" value={side} onChange={s => { playback.stopAll(); setSide(s); }}
              options={[{ value: 'a', label: 'A 영상', disabled: busy }, { value: 'b', label: 'B 영상', disabled: busy }]} />
            <Text style={[TYPE.sub, st.name, { color: c.muted }]} numberOfLines={1}>{selected.label ?? label + ' 영상'}</Text>
          </View>
          <View style={st.transport}>
            <IconBtn icon={playing ? 'pause' : 'play'} label={label + (playing ? ' 영상 일시정지' : ' 영상 재생')} disabled={!current.ready || busy}
              onPress={() => { if (current.ready && !busy) playback.toggle(side); }} />
            <View style={st.seek}>
              <Scrubber key={side} min={range?.start ?? 0} max={range?.end ?? 0} value={times[side]} step={0.1}
                label={label + ' 영상 미리보기 위치'} valueText={clock(times[side])} disabled={!range || !current.ready || busy}
                onSeek={t => { if (range) seek(Math.max(range.start, Math.min(range.end, t))); }} />
            </View>
            <Text style={[TYPE.sub, TYPE.numInline, { color: c.ink }]}>{clock(times[side])}</Text>
          </View>
          <TrimControl key={side} side={side} range={pair.trims[side]} duration={current.ready && !busy ? durations[side] : null}
            playhead={times[side]} onPreview={seek} onCommit={edit} onReset={() => { seek(0); edit('reset', 0); }} />
        </ScrollView>
      </View>
      <View style={[st.foot, dockReserve && st.footWithDock]}>
        <Text style={[TYPE.sub, st.hint, { color: c.muted }]}>{hint}</Text>
        {dockReserve && <View style={st.dockSlot} />}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  heading: { flex: 1 },
  body: { flex: 1, gap: 12 },
  wide: { flexDirection: 'row' },
  video: { flex: 1, backgroundColor: '#101113', justifyContent: 'center', alignItems: 'center', overflow: 'hidden', borderRadius: RADIUS.inset },
  feedback: { maxWidth: '90%', gap: 8, borderRadius: RADIUS.inset, padding: 12 },
  controls: { flexGrow: 0, flexShrink: 1, maxHeight: '65%' },
  wideControls: { flex: 1 },
  controlsContent: { gap: 8 },
  selection: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { flex: 1 },
  transport: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  seek: { flex: 1 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footWithDock: { minHeight: DOCK.button },
  dockSlot: { width: DOCK.button, height: DOCK.button },
  hint: { flex: 1, minWidth: 0 },
});
