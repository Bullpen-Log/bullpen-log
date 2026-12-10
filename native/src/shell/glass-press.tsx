import type { ComponentProps } from 'react';
import { ClearGlassFace } from '~/shell/clear-glass';
import { type Palette } from '~/lib/ui';
import { Press } from './press';

/** Keep the existing Press behavior and place the decorative surface below its label. */
export function GlassPress({ c, radius, compact, children, ...press }: ComponentProps<typeof Press> & {
  c: Palette;
  compact?: boolean;
  radius?: number;
}) {
  return (
    <Press {...press}>
      <ClearGlassFace c={c} radius={radius} insetY={compact ? 6 : 0} />
      {children}
    </Press>
  );
}
