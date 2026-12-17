import { type ElementRef, type ReactNode, type Ref } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TYPE, usePalette } from '~/lib/ui';
import { ActionButton } from './action-button';
import { useEntrySheetSkin } from './entry-card';

type DialogAction = {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
};

export function EntryDialog({ title, message, actions, stack, dismiss, titleRef, children }: {
  title: string;
  message?: string;
  actions: readonly DialogAction[];
  stack?: boolean;
  dismiss?: () => void;
  titleRef?: Ref<ElementRef<typeof Text>>;
  children?: ReactNode;
}) {
  const c = usePalette();
  const skin = useEntrySheetSkin();
  const { fontScale, width } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const paired = !stack && actions.length === 2 && fontScale <= 1.3 && width >= 320;
  return (
    <View accessibilityViewIsModal onAccessibilityEscape={dismiss} style={[styles.layer, {
      paddingHorizontal: Math.max(24, inset.left + 12, inset.right + 12),
      paddingVertical: Math.max(inset.top, inset.bottom) + 8,
    }]}>
      <View style={styles.scrim} />
      {dismiss ? <Pressable accessible={false} importantForAccessibility="no" onPress={dismiss} style={StyleSheet.absoluteFill} /> : null}
      <View style={[styles.card, skin]}>
        <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <View style={styles.copy}>
            <Text ref={titleRef} accessible accessibilityRole="header" style={[TYPE.heading, styles.title, { color: c.ink }]}>{title}</Text>
            {message ? <Text style={[TYPE.body, styles.center, { color: c.muted }]}>{message}</Text> : null}
          </View>
          {children}
          <View style={[styles.actions, paired && styles.pair]}>
            {actions.map(({ label, onPress, primary, disabled }, index) => (
              <ActionButton
                key={index}
                label={label}
                onPress={onPress}
                tone={primary ? 'primary' : 'secondary'}
                disabled={disabled}
                style={paired ? styles.pairedButton : undefined}
              />
            ))}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(2,5,12,0.56)' },
  card: { width: '100%', maxWidth: 340, borderRadius: 26, flexShrink: 1 },
  content: { padding: 16, paddingTop: 26, gap: 24 },
  copy: { gap: 8 },
  title: { fontSize: 19, textAlign: 'center' },
  center: { textAlign: 'center' },
  actions: { gap: 8 },
  pair: { flexDirection: 'row' },
  pairedButton: { flex: 1, minWidth: 0, paddingHorizontal: 6 },
});
