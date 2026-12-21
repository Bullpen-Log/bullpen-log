import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Icon } from '~/shell/icon';
import { inboxSwipeEnd, REVEAL } from './swipe-policy';

function feedback() {
  void Haptics.selectionAsync().catch(() => {});
}

type Props = {
  children: ReactNode;
  label: string;
  open: boolean;
  onReveal: (open: boolean) => void;
  onRemove: () => void;
};

export function InboxSwipe({ children, label, open, onReveal, onRemove }: Props) {
  const [width, setWidth] = useState(0);
  const distance = useSharedValue(0);
  const start = useSharedValue(0);
  const armed = useSharedValue(false);
  useEffect(() => {
    distance.set(withTiming(open ? REVEAL : 0, { duration: 155 }));
  }, [open, distance]);
  const remove = () => {
    onReveal(false);
    distance.set(withTiming(0, { duration: 155 }));
    onRemove();
  };
  const pan = Gesture.Pan()
    .enabled(width > 0)
    .maxPointers(1)
    .activeOffsetX(open ? [-10, 10] : -10)
    .failOffsetY([-10, 10])
    .onStart(() => {
      if (!open) runOnJS(onReveal)(false);
      start.set(distance.get());
      armed.set(false);
    })
    .onUpdate((e) => {
      const x = Math.min(width, Math.max(0, start.get() - e.translationX));
      distance.set(x);
      const ready = inboxSwipeEnd(x, width, true) === 'delete';
      if (ready && !armed.get()) runOnJS(feedback)();
      armed.set(ready);
    })
    .onEnd((e, success) => {
      const result = inboxSwipeEnd(start.get() - e.translationX, width, success);
      armed.set(false);
      if (result === 'delete') {
        runOnJS(remove)();
        return;
      }
      const reveal = result === 'reveal';
      distance.set(withTiming(reveal ? REVEAL : 0, { duration: 155 }));
      runOnJS(onReveal)(reveal);
    });
  const face = useAnimatedStyle(() => ({
    transform: [{ translateX: -distance.get() }],
  }));
  const rail = useAnimatedStyle(() => ({
    width: distance.get(),
    backgroundColor: armed.get() ? '#b50826' : '#d71637',
  }));
  return (
    <GestureDetector gesture={pan}>
      <View
        style={{ overflow: 'hidden' }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        <Animated.View
          style={[styles.rail, rail]}
          pointerEvents={open ? 'auto' : 'none'}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={remove}
            style={styles.button}
          >
            <Icon name="trash2" color="#fff" size={21} strokeWidth={2} />
          </Pressable>
        </Animated.View>
        <Animated.View style={face}>
          {children}
          {open ? (
            <Pressable
              accessible={false}
              onPress={() => onReveal(false)}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
const styles = StyleSheet.create({
  rail: {
    position: 'absolute',
    right: 0,
    top: 2,
    bottom: 2,
    overflow: 'hidden',
    borderRadius: 12,
  },
  button: { flex: 1, minWidth: REVEAL, alignItems: 'center', justifyContent: 'center' },
});
