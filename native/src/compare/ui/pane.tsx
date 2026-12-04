import { useEventListener } from 'expo';
import * as Haptics from 'expo-haptics';
import { useVideoPlayer, VideoView, type VideoPlayer, type VideoPlayerStatus } from 'expo-video';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type { Annotation, Geometry } from '~/compare/annotations';
import type { Calibration, Pt, ViewTransform } from '~/compare/geometry';
import { FS_MAX } from '~/compare/fit';
import { compareLocalUri } from '~/compare/playback-source';
import { clock } from '~/compare/timing';
import { isCropped, isFramed, layerMap, shownFraction, type DisplayMode, type LayerMap } from '~/compare/immersive/geometry';
import { hasSystemScenePreview, ScenePreview, SystemScenePreview, type HeldScene } from '~/compare/ui/scene-preview';
import { AnnotationLayer, type DrawTool } from '~/compare/ui/annotation-layer';
import { TYPE } from '~/lib/ui';
import { useComparePalette } from '~/compare/ui/compare-palette';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useScreenSettled } from '~/shell/transition';
import { playerCall, useDisplayAspect, useVideoSource } from '~/videos/player-parts';

export type SideKey = 'a' | 'b';

/* 재생기 값은 훅 밖 함수에서 바꾼다(player-parts playerCall 과 같은 까닭) — 놓인 재생기는 조용히 */
function setMuted(p: VideoPlayer, m: boolean) {
  try {
    p.muted = m;
  } catch {
    /* 놓인 재생기 */
  }
}
export type SideErr = { kind: 'missing' | 'server' | 'gone' | 'player'; message: string };
/** 칸이 위로 알리는 재생기 · 영상 정보(함께 재생은 위가 맡는다) */
export type SideInfo = {
  player: VideoPlayer;
  ready: boolean;
  duration: number | null;
  fps: number | null;
  aspect: number | null;
  codec: string | null;
  width: number | null;
  height: number | null;
  error: SideErr | null;
};

export type PaneDraw = {
  drawing: boolean;
  tool: DrawTool;
  color: string;
  width: number;
  selectedId: string | null;
  items: Annotation[];
  calibration: Calibration | null;
  onCreate: (g: Geometry) => void;
  onMove: (id: string, g: Geometry) => void;
  onSelect: (id: string | null) => void;
  onNeedText: (p: Pt) => void;
  onStroke?: (active: boolean) => void;
};

/** 칸 위 작은 표시(UI03 — 제목 줄 · 보조 줄 · 기준 줄 대신 영상 위에 작게) */
export type PaneBadge = { anchor: string | null; marked: boolean; title: string };

/** 겹쳐 보기의 한 겹(IM04 · IM05) — 두 칸이 같은 자리에 겹친다. 자리는 위(workbench)가 overlayTopMap 으로 셈한 LayerMap 하나 */
export type PaneLayer = {
  scale?: number;
  /** 원본 전체가 칸 안에 그려지는 사각형(칸 좌표) — null 이면 이 칸이 스스로 셈한다 */
  map: LayerMap | null;
  /** 영상 그림의 진하기 0~1 — 조작 · 표시 글자는 흐리게 하지 않는다 */
  opacity: number;
  /** 반반 비교 — 이 겹은 칸 폭의 이 몫(0~1)부터 오른쪽만 보인다 */
  clipLeft: number | null;
  /** 겹치는 순서. 어느 영상이 손가락 동작을 받을지는 interactive로 따로 정한다. */
  role: 'base' | 'top';
  /** Touch ownership follows the playback target even when the other layer is on top. */
  interactive?: boolean;
};

/**
 * 비교 칸 하나 — 자기 재생기를 갖는다(영상이 바뀌면 key 로 새로). 칸(rect) = 무대를 나눈 자리(IM03, 2026-11-03 — 예전처럼 영상 맞춤 사각형이 아니다).
 * 칸 안에서 영상은 표시 방식(display: 채움 · 전체)대로 LayerMap 사각형에 그린다 — 원본 비율 그대로, 찌그러뜨리지 않는다. 그림 판도 같은 LayerMap 을 쓴다.
 * display 를 안 주면 예전처럼 칸 안 contain 가운데(같은 값).
 * 확대 · 이동 · 반전은 보기 변환(view)으로 영상과 그림에 같이 걸린다. rect 가 null 이면(다른 쪽 집중 보기) 재생기는 살려 두고 화면엔 안 그린다.
 * 배치가 바뀌어도(위아래 ↔ 나란히 · 돌림 · 도구 창) 같은 자리의 같은 부품이라 재생기 · 자리 · 그림이 그대로다(UI10).
 */
export function Pane({
  side,
  path,
  rate,
  time,
  rect,
  badge,
  aligning,
  focused,
  muted,
  view,
  onView,
  draw,
  onFocus,
  onInfo,
  onReplace,
  onPreviewStart,
  onExit,
  display,
  layer,
  overlayTop = 0,
  overlayBottom = 0,
}: {
  side: SideKey;
  path: string;
  rate: number;
  time: number;
  /** 무대 안 자리 — null 이면 그리지 않음(재생기는 살아 있음) */
  rect: { x: number; y: number; w: number; h: number } | null;
  badge: PaneBadge;
  aligning: boolean;
  focused: boolean;
  muted: boolean;
  view: ViewTransform;
  onView: (v: ViewTransform) => void;
  draw: PaneDraw | null;
  onFocus: () => void;
  onInfo: (s: SideInfo | null) => void;
  onReplace?: () => void;
  onPreviewStart?: () => void;
  onExit: () => void;
  /** 칸 안 영상 표시(채움 · 전체). 없으면 예전 contain 가운데 */
  display?: DisplayMode;
  /** 겹쳐 보기의 한 겹 — 없으면 보통 칸 */
  layer?: PaneLayer | null;
  /** 무대 위 끝에서 이 높이까지는 위의 머리 줄이 영상 위에 떠 있다 — 칸 위 표시를 그 밑으로(무대 좌표) */
  overlayTop?: number;
  /** The floating playback bar covers this far into the bottom edge. */
  overlayBottom?: number;
}) {
  const c = useComparePalette();
  const L = side.toUpperCase();
  const settled = useScreenSettled();
  const [attempt, setAttempt] = useState(0);
  const src = useVideoSource(settled ? path : null, attempt, compareLocalUri);
  const [rate0] = useState(rate);
  const player = useVideoPlayer(src.uri, (p) => playerCall.setup(p, rate0));
  const [status, setStatus] = useState<VideoPlayerStatus>('idle');
  const [meta, setMeta] = useState<{ duration: number | null; fps: number | null; codec: string | null; w: number | null; h: number | null }>({
    duration: null,
    fps: null,
    codec: null,
    w: null,
    h: null,
  });
  useEventListener(player, 'statusChange', ({ status: s }) => {
    setStatus(s);
    if (s === 'readyToPlay') {
      const tr = player.videoTrack;
      setMeta({
        duration: player.duration > 0 ? player.duration : null,
        fps: tr?.frameRate ?? null,
        codec: tr?.mimeType ?? null,
        w: tr?.size?.width ?? null,
        h: tr?.size?.height ?? null,
      });
    }
  });
  const ready = !!src.uri && status === 'readyToPlay';
  const aspect = useDisplayAspect(player, ready);
  const errKind: SideErr['kind'] | null = src.error?.kind ?? (status === 'error' ? 'player' : null);
  const errMessage = src.error?.message ?? '영상을 재생하지 못했어요. 다시 시도해 주세요.';
  const error = useMemo<SideErr | null>(() => (errKind ? { kind: errKind, message: errMessage } : null), [errKind, errMessage]);
  useEffect(() => {
    onInfo({ player, ready, duration: meta.duration, fps: meta.fps, aspect, codec: meta.codec, width: meta.w, height: meta.h, error });
  }, [onInfo, player, ready, meta, aspect, error]);
  useEffect(() => () => onInfo(null), [onInfo]);
  /* 소리 — 고른 쪽만(둘이 겹쳐 울리지 않게) */
  useEffect(() => setMuted(player, muted), [player, muted]);
  /* 준비되면(처음 · 다시 시도 · 돌아옴) 위가 정한 자리로 */
  const toTime = useEffectEvent(() => playerCall.seek(player, time));
  useEffect(() => {
    if (ready) toTime();
  }, [ready]);
  const [scene, setScene] = useState<HeldScene | null>(null);
  const paneButton = useRef<ComponentRef<typeof View>>(null);
  const closePreview = useCallback(() => {
    setScene(null);
    requestAnimationFrame(() => {
      if (paneButton.current) AccessibilityInfo.sendAccessibilityEvent?.(paneButton.current, 'focus');
    });
  }, []);

  const errText = !error
    ? null
    : error.kind === 'missing'
      ? '이 기기에 영상이 없어요'
      : error.kind === 'gone'
        ? '영상 파일을 찾지 못했어요'
        : error.kind === 'player'
          ? '영상을 재생하지 못했어요'
          : '영상을 불러오지 못했어요';
  const errAction = !error
    ? null
    : error.kind === 'missing' || error.kind === 'gone'
      ? onReplace
        ? { label: '다른 영상', run: onReplace }
        : { label: '돌아가기', run: onExit }
      : { label: '다시 시도', run: () => setAttempt((n) => n + 1) };

  const top = layer?.role === 'top';
  const interactive = layer?.interactive ?? !top;
  const canPreview = !!rect && rect.w >= 1 && rect.h >= 1 && !!onPreviewStart && ready && interactive && !draw?.drawing && !aligning;
  if (scene && !canPreview) setScene(null);
  if (!rect || rect.w < 1 || rect.h < 1) return null;
  const box = { w: rect.w, h: rect.h };
  const pane = { w: box.w, h: box.h, aspect: aspect ?? box.w / Math.max(1, box.h) };
  const mode: DisplayMode = display ?? 'full';
  const align = display ? 'top' : 'center';
  /* 원본 ↔ 칸 화면의 하나뿐인 변환 — 영상과 그림이 같은 사각형을 쓴다(IM05) */
  const map = layer?.map ?? layerMap(box, aspect, view, mode, align);
  const framed = isFramed(view);
  const cropped = display === 'fill' && isCropped(shownFraction(box, aspect, 'fill', view.crop));
  const scale = layer?.scale ?? view.zoom;
  const mediaW = map.w / scale;
  const mediaH = map.h / scale;
  // Keep the native player at its original layout size as the fingers move.
  const media = {
    position: 'absolute' as const, left: 0, top: 0, width: mediaW, height: mediaH,
    transform: [
      { translateX: map.x + (map.w - mediaW) / 2 },
      { translateY: map.y + (map.h - mediaH) / 2 },
      { scaleX: map.mirror ? -scale : scale },
      { scaleY: scale },
    ],
  };
  const tiny = box.w < 120 || box.h < 120;
  const clip = layer?.clipLeft ?? null;
  const openPreview = (origin: HeldScene['origin']) => {
    if (!canPreview || scene) return;
    const current = playerCall.time(player);
    onPreviewStart?.();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setScene({ time: Math.max(0, Math.min(current, meta.duration ?? current)), origin });
  };
  const systemHold = hasSystemScenePreview && canPreview;
  const customHold = canPreview && !systemHold;
  const hold = Gesture.LongPress().runOnJS(true).enabled(customHold && !scene)
    .numberOfPointers(1).minDuration(380).maxDistance(9)
    .onTouchesDown((event, manager) => { if (event.numberOfTouches > 1) manager.fail(); })
    .onStart(e => {
      const x1 = Math.max(0, map.x), x2 = Math.min(box.w, map.x + map.w);
      const y1 = Math.max(0, map.y), y2 = Math.min(box.h, map.y + map.h);
      openPreview({ cx: e.absoluteX - e.x + (x1 + x2) / 2, cy: e.absoluteY - e.y + (y1 + y2) / 2,
        w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1) });
    });
  const pixels = (
    <View
      style={[clip != null ? { position: 'absolute', top: 0, bottom: 0, left: box.w * clip, right: 0, overflow: 'hidden' } : StyleSheet.absoluteFill, { opacity: layer ? layer.opacity : 1 }]}
      pointerEvents="none"
    >
      <View style={{ position: 'absolute', top: 0, left: clip != null ? -box.w * clip : 0, width: box.w, height: box.h }}>
        <View style={media}>
          {/* 사각형이 이미 원본 비율이라 contain 이 꽉 찬다 — 비율을 아직 모를 때도 찌그러지지 않게 contain */}
          {ready ? <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} pointerEvents="none" /> : null}
        </View>
      </View>
    </View>
  );
  const controls = (
      <Pressable
        ref={paneButton}
        collapsable={false}
        accessibilityHint={canPreview ? '길게 누르면 현재 장면을 크게 봐요.' : undefined}
        accessibilityActions={[
          ...(canPreview ? [{ name: 'preview', label: '현재 장면 크게 보기' }] : []),
          ...(framed && interactive ? [{ name: 'resetView', label: '확대와 이동 되돌리기' }] : []),
        ]}
        onAccessibilityAction={e => {
          if (e.nativeEvent.actionName === 'preview') openPreview(null);
          if (e.nativeEvent.actionName === 'resetView') onView({ ...view, zoom: 1, panX: 0, panY: 0 });
        }}
        accessibilityRole="button"
        accessibilityLabel={`${L} 영상, ${badge.title}${badge.anchor ? `, ${badge.anchor}` : ''}${view.mirror ? ', 좌우 반전' : ''}${aligning ? ', 이 영상 고르기' : ''}${error ? `, ${errText}` : ready ? '' : ', 불러오는 중'}`}
        accessibilityState={{ selected: focused }}
        accessibilityElementsHidden={!interactive && !error}
        importantForAccessibility={!interactive && !error ? 'no-hide-descendants' : 'auto'}
        disabled={!!draw?.drawing || (!interactive && !error)}
        onPress={onFocus}
        style={StyleSheet.absoluteFill}
      >
        {clip != null && top ? <View pointerEvents="none" style={[st.wipe, { left: box.w * clip - 1 }]} /> : null}
        {customHold && !draw && (
          <GestureDetector gesture={hold}><View collapsable={false} style={StyleSheet.absoluteFill} /></GestureDetector>
        )}
        {ready && draw ? (
          <AnnotationLayer
            pane={pane}
            view={view}
            display={display}
            map={layer?.map ?? null}
            items={draw.items}
            drawing={draw.drawing}
            previewGesture={customHold ? hold : undefined}
            tool={draw.tool}
            color={draw.color}
            width={draw.width}
            selectedId={draw.selectedId}
            calibration={draw.calibration}
            onCreate={draw.onCreate}
            onMove={draw.onMove}
            onSelect={draw.onSelect}
            onView={onView}
            onNeedText={draw.onNeedText}
            onStroke={draw.onStroke}
          />
        ) : null}
        {error ? (
          <View style={[StyleSheet.absoluteFill, st.center]}>
            <Icon name={error.kind === 'missing' ? 'film' : 'circle-alert'} size={22} color="rgba(255,255,255,0.8)" />
            <Text maxFontSizeMultiplier={FS_MAX} style={st.errText} numberOfLines={4}>
              {errText}
            </Text>
            {errAction ? (
              <Press accessibilityRole="button" accessibilityLabel={`${L} ${errAction.label}`} onPress={errAction.run} style={st.errBtn}>
                <Text maxFontSizeMultiplier={FS_MAX} style={[TYPE.buttonCompact, { color: '#fff' }]}>
                  {errAction.label}
                </Text>
              </Press>
            ) : null}
          </View>
        ) : !ready ? (
          <View style={[StyleSheet.absoluteFill, st.center]} pointerEvents="none">
            <ActivityIndicator color="#fff" />
          </View>
        ) : null}
        {focused && !layer ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, st.focusRing, { borderColor: c.action }]} /> : null}
        {/* 작은 표시 — A/B · 반전 · 기준 (겹침의 위 겹은 오른쪽에) */}
        <View style={[st.topRow, top ? st.topRowEnd : null, { top: 6 + Math.max(0, overlayTop - rect.y) }]} pointerEvents="none">
          <Text style={[st.tag, { backgroundColor: side === 'a' ? 'rgba(16,40,59,0.78)' : c.action }]} maxFontSizeMultiplier={1.2}>
            {L}
            {view.mirror ? ' ⇋' : ''}
          </Text>
          {badge.anchor && !tiny ? (
            <Text numberOfLines={1} style={[st.tag, { backgroundColor: badge.marked ? 'rgba(16,40,59,0.78)' : 'rgba(16,40,59,0.5)', flexShrink: 1 }]} maxFontSizeMultiplier={1.2}>
              {badge.marked ? '✓ ' : ''}
              {badge.anchor}
            </Text>
          ) : null}
          {cropped && !tiny && !top ? (
            <Text numberOfLines={1} style={[st.tag, { backgroundColor: 'rgba(0,0,0,0.55)', flexShrink: 0 }]} maxFontSizeMultiplier={1.2} accessibilityLabel="채움, 영상 가장자리가 일부 잘려 보여요">
              일부 잘림
            </Text>
          ) : null}
        </View>
        {aligning && ready && !top && !tiny ? (
          <Text style={[st.timeChip, { bottom: overlayBottom + 6 }]} maxFontSizeMultiplier={1.2} accessibilityElementsHidden importantForAccessibility="no">
            {clock(time)}
          </Text>
        ) : null}
      </Pressable>
  );
  return (
    <View style={[st.media, { left: rect.x, top: rect.y, width: box.w, height: box.h, zIndex: top ? 2 : 1,
      backgroundColor: top ? 'transparent' : '#000' }]} pointerEvents={!interactive && !error ? 'none' : 'box-none'}>
      {hasSystemScenePreview ? (
        <SystemScenePreview player={player} aspect={pane.aspect} mirror={map.mirror} label={L + ' 영상'} onStart={systemHold ? onPreviewStart : undefined}>
          <View collapsable={false} style={StyleSheet.absoluteFill} pointerEvents={systemHold ? 'auto' : 'none'}>
            {pixels}
            {systemHold ? controls : null}
          </View>
        </SystemScenePreview>
      ) : pixels}
      {!systemHold && controls}
      {scene && canPreview && <ScenePreview scene={scene} player={player} aspect={pane.aspect} mirror={map.mirror}
        label={L + ' 영상'} onClose={closePreview} />}
    </View>
  );
}

const st = StyleSheet.create({
  /* 칸은 모서리 · 테두리 없이 검은 바탕 끝까지(IM02) — 고른 칸은 안쪽 가는 테두리로만 */
  media: { position: 'absolute', overflow: 'hidden' },
  focusRing: { borderWidth: 2 },
  wipe: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#fff' },
  topRowEnd: { justifyContent: 'flex-end' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 8, gap: 6 },
  errText: { color: 'rgba(255,255,255,0.9)', fontSize: 13, lineHeight: 18, textAlign: 'center' },
  errBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  topRow: { position: 'absolute', left: 6, right: 6, top: 6, flexDirection: 'row', gap: 4, alignItems: 'center' },
  tag: { color: '#fff', fontSize: 12, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  timeChip: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    color: '#fff',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: 'rgba(16,40,59,0.72)',
  },
});
