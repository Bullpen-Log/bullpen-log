import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

// Reanimated gives us a synchronous launch value. A live event can beat the initial async read.
function usePreference(event: 'reduceMotionChanged' | 'reduceTransparencyChanged', initial: boolean) {
  const [on, setOn] = useState(initial);
  useEffect(() => {
    let awaitingInitial = true;
    const sub = AccessibilityInfo.addEventListener(event, value => {
      awaitingInitial = false;
      setOn(value);
    });
    const read = event === 'reduceMotionChanged'
      ? AccessibilityInfo.isReduceMotionEnabled()
      : AccessibilityInfo.isReduceTransparencyEnabled();
    void read.then(value => { if (awaitingInitial) setOn(value); }, () => {});
    return () => {
      awaitingInitial = false;
      sub.remove();
    };
  }, [event]);
  return on;
}

export function useTabReduceMotion() {
  return usePreference('reduceMotionChanged', useReducedMotion());
}

export function useReduceTransparency() {
  return usePreference('reduceTransparencyChanged', false);
}
