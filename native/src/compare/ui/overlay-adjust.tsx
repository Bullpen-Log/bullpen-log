import { StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { normalizeReg, type Registration } from '~/compare/geometry';
import type { LayerMap } from '~/compare/immersive/geometry';
import { useTransformGesture } from '~/compare/transform-touch';

/** Move B relative to A. Positions are normalized to the displayed A frame so the
 * same adjustment survives rotation, mirroring, and a different screen size. */
export function OverlayAdjust({ base, value, onChange }: { base: LayerMap; value: Registration; onChange: (r: Registration) => void }) {
  const gesture = useTransformGesture({
    value,
    allowDrag: true,
    layoutKey: `${base.x}:${base.y}:${base.w}:${base.h}:${base.mirror}`,
    onChange,
    transform: (current, motion) => {
      if (base.w <= 0 || base.h <= 0) return current;
      const { from, to } = motion;
      const scale = normalizeReg({ ...current, scale: current.scale * motion.scale }).scale;
      const ratio = scale / current.scale;
      const unitX = base.mirror ? -base.w : base.w;
      const centerX = base.x + base.w / 2 + current.dx * unitX;
      const centerY = base.y + base.h / 2 + current.dy * base.h;
      return normalizeReg({
        dx: current.dx + (to.x - from.x + (ratio - 1) * (centerX - from.x)) / unitX,
        dy: current.dy + (to.y - from.y + (ratio - 1) * (centerY - from.y)) / base.h,
        scale,
      });
    },
  });
  return (
    <GestureDetector gesture={gesture}>
      <View accessible={false} collapsable={false} style={[StyleSheet.absoluteFill, { zIndex: 3 }]} />
    </GestureDetector>
  );
}
