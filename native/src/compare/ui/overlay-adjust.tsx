import { useRef } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { normalizeReg, type Registration } from '~/compare/geometry';
import type { LayerMap } from '~/compare/immersive/geometry';

/** Move B relative to A. Positions are normalized to the displayed A frame so the
 * same adjustment survives rotation, mirroring, and a different screen size. */
export function OverlayAdjust({ base, value, onChange }: { base: LayerMap; value: Registration; onChange: (r: Registration) => void }) {
  const previous = useRef<{ x: number; y: number; distance: number; count: number } | null>(null);
  const latest = useRef(value);
  const move = (event: GestureResponderEvent) => {
    const [one, two] = event.nativeEvent.touches;
    if (!one || base.w <= 0 || base.h <= 0) return;
    const next = two
      ? { x: (one.locationX + two.locationX) / 2, y: (one.locationY + two.locationY) / 2, distance: Math.hypot(two.locationX - one.locationX, two.locationY - one.locationY), count: 2 }
      : { x: one.locationX, y: one.locationY, distance: 0, count: 1 };
    const prev = previous.current;
    previous.current = next;
    if (!prev || prev.count !== next.count) return;
    const current = latest.current;
    const scale = normalizeReg({ ...current, scale: current.scale * (next.distance > 0 && prev.distance > 0 ? next.distance / prev.distance : 1) }).scale;
    const ratio = scale / current.scale;
    const unitX = base.mirror ? -base.w : base.w;
    const centerX = base.x + base.w / 2 + current.dx * unitX;
    const centerY = base.y + base.h / 2 + current.dy * base.h;
    latest.current = normalizeReg({
      dx: current.dx + (next.x - prev.x + (ratio - 1) * (centerX - prev.x)) / unitX,
      dy: current.dy + (next.y - prev.y + (ratio - 1) * (centerY - prev.y)) / base.h,
      scale,
    });
    onChange(latest.current);
  };
  return <View accessible={false} style={[StyleSheet.absoluteFill, { zIndex: 3 }]} onStartShouldSetResponder={() => true}
    onResponderGrant={event => { latest.current = value; previous.current = null; move(event); }}
    onResponderMove={move} onResponderRelease={() => { previous.current = null; }} onResponderTerminate={() => { previous.current = null; }} />;
}
