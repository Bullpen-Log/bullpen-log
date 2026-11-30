import * as Haptics from 'expo-haptics';
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecentPhoto } from '~/compare/recent-photos';
import { PhotoMoviePreview, PhotoPreviewMovie, type TileOrigin } from '~/compare/ui/photo-movie-preview';
import { NativeLinkPreview, NativeLinkPreviewAction, NativeLinkPreviewContent } from '~/compare/ui/scene-preview';

export function PhotoPreviewTile({ photo, width, height, backgroundColor, selected, busy, label, hint, onSelect, children }: {
  photo: RecentPhoto; width: number; height: number; backgroundColor: string; selected: boolean; busy: boolean;
  label: string; hint: string; onSelect: () => void; children: ReactNode;
}) {
  const window = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const button = useRef<ComponentRef<typeof Pressable>>(null);
  const held = useRef(false);
  const [system, setSystem] = useState<'open' | 'closing' | null>(null);
  const [manual, setManual] = useState<{ origin: TileOrigin | null } | null>(null);
  const canLift = !!NativeLinkPreview && !!NativeLinkPreviewContent && !!NativeLinkPreviewAction && !busy;
  if (busy && system) setSystem(null);
  useEffect(() => {
    if (!system) return;
    const sub = AppState.addEventListener('change', state => { if (state === 'background') setSystem(null); });
    return () => sub.remove();
  }, [system]);
  const ratio = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 1;
  const cardW = Math.max(1, Math.min(window.width - inset.left - inset.right - 24, (window.height - inset.top - inset.bottom - 92) * ratio));

  const openManual = (tactile: boolean) => {
    if (busy || manual || (tactile && held.current)) return;
    held.current = true;
    if (tactile) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    if (!button.current) return setManual({ origin: null });
    button.current.measureInWindow((x, y, w, h) => setManual({ origin: w > 0 && h > 0 ? { x, y, w, h } : null }));
  };
  const dismissManual = () => {
    setManual(null);
    requestAnimationFrame(() => { if (button.current) AccessibilityInfo.sendAccessibilityEvent?.(button.current, 'focus'); });
  };
  const tile = (
    <Pressable ref={button} collapsable={false} accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled: busy }}
      accessibilityLabel={label} accessibilityHint={hint} accessibilityActions={[{ name: 'longpress', label: '영상 미리보기' }]}
      onAccessibilityAction={e => {
        if (e.nativeEvent.actionName === 'longpress') openManual(false);
        else if (e.nativeEvent.actionName === 'activate' && !busy && !manual && !system) onSelect();
      }}
      disabled={busy} onPressIn={() => { held.current = false; }}
      onPress={() => { if (!held.current && !busy && !manual && !system) onSelect(); }}
      onLongPress={canLift ? undefined : () => openManual(true)} delayLongPress={350}
      style={[st.tile, { width, height, backgroundColor }]}>
      {children}
    </Pressable>
  );
  return <>
    {canLift && NativeLinkPreview && NativeLinkPreviewContent && NativeLinkPreviewAction ? (
      <NativeLinkPreview style={{ width, height }} previewActivationPath={undefined}
        onWillPreviewOpen={() => { held.current = true; setSystem('open'); }}
        onPreviewWillClose={() => setSystem(current => current ? 'closing' : null)}
        onPreviewDidClose={() => setSystem(null)} onPreviewTappedAnimationCompleted={() => setSystem(null)}>
        {tile}
        <NativeLinkPreviewContent preferredContentSize={{ width: cardW, height: cardW / ratio }} style={st.nativeContent}>
          {system && <PhotoPreviewMovie photo={photo} playing={system === 'open'} />}
        </NativeLinkPreviewContent>
        <NativeLinkPreviewAction identifier="dismiss-photo-movie" title="미리보기 닫기" icon="xmark" onSelected={() => {}} />
      </NativeLinkPreview>
    ) : tile}
    {manual && <PhotoMoviePreview photo={photo} origin={manual.origin} onClose={dismissManual} />}
  </>;
}

const st = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  nativeContent: { position: 'absolute', top: 0, left: 0, backgroundColor: '#000' },
});
