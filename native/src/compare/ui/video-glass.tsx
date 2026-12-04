import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';

type GlassMode = 'native' | 'tinted' | 'opaque';

export function useVideoGlass(): GlassMode {
  const [supported] = useState(() => Platform.OS === 'ios' && isGlassEffectAPIAvailable() && isLiquidGlassAvailable());
  const [reduced, setReduced] = useState(Platform.OS === 'ios');
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let acceptInitial = true;
    const setting = AccessibilityInfo.addEventListener('reduceTransparencyChanged', value => {
      acceptInitial = false;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceTransparencyEnabled().then(value => {
      if (acceptInitial) setReduced(value);
    }, () => undefined);
    return () => { acceptInitial = false; setting.remove(); };
  }, []);
  if (reduced) return 'opaque';
  return supported ? 'native' : 'tinted';
}

/** Sits behind the controls as a sibling so their press feedback never dims the material. */
export function VideoGlass({ mode }: { mode: GlassMode }) {
  if (mode === 'native') {
    return <GlassView pointerEvents="none" accessible={false} glassEffectStyle="regular" colorScheme="dark"
      tintColor="rgba(22,55,77,0.24)" style={st.face} />;
  }
  return <View pointerEvents="none" style={[st.face, st.edge, { backgroundColor: mode === 'opaque' ? '#1A2D3E' : 'rgba(20,42,59,0.9)' }]} />;
}

const st = StyleSheet.create({
  face: { ...StyleSheet.absoluteFill, borderRadius: 999 },
  edge: { borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(198,224,241,0.35)' },
});
