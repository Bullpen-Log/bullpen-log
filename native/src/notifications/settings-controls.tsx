import { useEffect, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { BlurView as NativeBlur } from 'expo-blur';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useQuietSurface } from '~/coach/chat-empty';
import { usePalette, useTheme, withAlpha } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { INBOX_WIDTH } from './parts';

const BlurView: typeof NativeBlur | null =
  Platform.OS === 'ios' && requireOptionalNativeModule('ExpoBlur')
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('expo-blur') as typeof import('expo-blur')).BlurView
    : null;

export function SettingsHeader({
  title,
  backLabel,
  back,
  disabled,
  action,
  top,
  onHeight,
  scrolled,
}: {
  title: string;
  backLabel: string;
  back: () => void;
  disabled: boolean;
  action: ReactNode;
  top: number;
  onHeight: (h: number) => void;
  scrolled: boolean;
}) {
  const c = usePalette(),
    theme = useTheme(),
    solid = useQuietSurface(c) || !scrolled;
  return (
    <View
      pointerEvents="box-none"
      style={[s.header, { paddingTop: top }]}
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {BlurView && !solid && (
          <BlurView
            tint={theme === 'light' ? 'light' : 'dark'}
            intensity={30}
            style={StyleSheet.absoluteFill}
          />
        )}
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: solid || !BlurView ? c.page : withAlpha(c.page, 0.69) },
          ]}
        />
      </View>
      <View style={[INBOX_WIDTH, s.toolbar]}>
        <View style={s.edge}>
          <Press
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            onPress={back}
            disabled={disabled}
            style={[
              s.circle,
              {
                backgroundColor: withAlpha(c.chip, 0.56),
                borderColor: withAlpha(c.ink, 0.12),
              },
            ]}
          >
            <Icon name="chevron-left" size={28} color={c.ink} strokeWidth={1.65} />
          </Press>
        </View>
        <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>
          {title}
        </Text>
        <View style={[s.edge, { alignItems: 'flex-end' }]}>{action}</View>
      </View>
    </View>
  );
}

export function SettingSwitch({
  label,
  detail,
  icon,
  value,
  onChange,
  disabled,
}: {
  label: string;
  detail?: string;
  icon?: IconName;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled: boolean;
}) {
  const c = usePalette();
  const reduced = useReducedMotion();
  const progress = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    progress.set(withTiming(value ? 1 : 0, { duration: reduced ? 0 : 175 }));
  }, [progress, reduced, value]);
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: 22 * progress.value }],
  }));
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [c.muted, c.link]),
  }));
  return (
    <Press
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={detail}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[s.row, detail ? s.lead : null, disabled && { opacity: 0.52 }]}
    >
      {icon && <Icon name={icon} color={c.ink} size={24} strokeWidth={1.85} />}
      <View style={{ flex: 1 }}>
        <Text style={[s.label, { color: c.ink }]}>{label}</Text>
        {detail && (
          <Text
            lineBreakStrategyIOS="hangul-word"
            style={[s.caption, { color: c.muted }]}
          >
            {detail}
          </Text>
        )}
      </View>
      <Animated.View style={[s.track, track]} pointerEvents="none">
        <Animated.View style={[s.thumb, { backgroundColor: c.page }, thumb]} />
      </Animated.View>
    </Press>
  );
}

const s = StyleSheet.create({
  header: { position: 'absolute', left: 0, right: 0, top: 0, zIndex: 2 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  edge: { width: 58, justifyContent: 'center' },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 21,
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    gap: 12,
    paddingVertical: 6,
  },
  lead: { minHeight: 61, paddingVertical: 12 },
  label: { fontSize: 15.5, lineHeight: 20, fontWeight: '400' },
  caption: { fontSize: 14, lineHeight: 17 },
  track: {
    width: 63,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  thumb: { width: 33, height: 21, borderRadius: 11 },
});
