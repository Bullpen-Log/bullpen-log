import type { ComponentProps } from 'react';
import { CoachGlassFace } from '~/coach/coach-glass';
import { type Palette } from '~/lib/ui';
import { Press } from './press';

/** Keep the existing Press behavior and place the decorative surface below its label. */
export function GlassPress({ c, radius, tint, soft, compact, children, ...press }: ComponentProps<typeof Press> & {
  c: Palette;
  compact?: boolean;
  radius?: number;
  tint?: string;
  soft?: boolean;
}) {
  return (
    <Press {...press}>
      <CoachGlassFace c={c} radius={radius} tint={tint} soft={soft} insetY={compact ? 6 : 0} />
      {children}
    </Press>
  );
}
