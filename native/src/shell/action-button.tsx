import { ActivityIndicator, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { CONTROL, RADIUS, TYPE, usePalette } from '~/lib/ui';
import { Icon, type IconName } from './icon';
import { ClearGlassFace } from '~/shell/clear-glass';
import { Press } from './press';

/** 주요 행동은 색·글자·누름 영역을 공유한다. 긴 문구와 큰 글씨는 높이가 늘어난다. */
export function ActionButton({
  label,
  a11yLabel,
  onPress,
  icon,
  compact = false,
  tone = 'primary',
  disabled = false,
  busy = false,
  style,
  glass = false,
}: {
  label: string;
  /** 화면 읽기가 읽을 긴 말(무엇이 바뀌는지까지) — 없으면 보이는 글 그대로 */
  a11yLabel?: string;
  onPress: () => void;
  icon?: IconName;
  compact?: boolean;
  tone?: 'primary' | 'secondary';
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  glass?: boolean;
}) {
  const c = usePalette();
  const blocked = disabled || busy;
  const color = !glass && tone === 'primary' ? c.onAction : c.link;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      accessibilityState={{ disabled: blocked, busy }}
      disabled={blocked}
      onPress={(event) => {
        event.stopPropagation();
        onPress();
      }}
      style={[
        styles.button,
        { minHeight: compact ? CONTROL.compact : CONTROL.height, backgroundColor: glass ? 'transparent' : tone === 'primary' ? c.action : c.chip },
        style,
        blocked && { opacity: 0.55 },
      ]}
    >
      {glass && <ClearGlassFace c={c} />}
      {busy ? <ActivityIndicator size="small" color={color} /> : icon ? <Icon name={icon} size={16} color={color} /> : null}
      <Text style={[compact ? TYPE.buttonCompact : TYPE.button, styles.label, { color }]}>{label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: CONTROL.gap, borderRadius: RADIUS.pill, paddingHorizontal: 20, paddingVertical: 10 },
  label: { flexShrink: 1, textAlign: 'center' },
});
