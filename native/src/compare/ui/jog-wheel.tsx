import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { FS_MAX } from '~/compare/fit';
import { jogStep } from '~/compare/timing';

const TICK = 10;
const TICKS = 80;
const BUZZ_PX = 8;

/** 한 번 끄는 동안의 자리 — 그리는 값이 아니라 손가락 알림 사이에만 쓴다 */
function jogSession() {
  let x = 0;
  let carry = 0;
  let offset = 0;
  let buzzAt = 0;
  return {
    begin(px: number) {
      x = px;
      carry = 0;
    },
    move(px: number, speed: number) {
      const r = jogStep(carry, px - x, speed);
      offset += px - x;
      x = px;
      carry = r.carry;
      const buzz = r.frames !== 0 && Math.abs(offset - buzzAt) >= BUZZ_PX;
      if (buzz) buzzAt = offset;
      return { frames: r.frames, shift: ((offset % TICK) + TICK) % TICK, buzz };
    },
  };
}

/**
 * 조그 휠(2026-12-21 — Dartfish 식 싱크) — 옆으로 끌면 한 장면씩, 오른쪽이 앞. 빨리 밀면 여러 장면(compare/timing.ts jogStep).
 * 늘 어두운 영상 위 재생 카드 안에 놓여 색을 고정한다. 화면 읽기는 조절(위아래 쓸기)로 한 장면씩.
 */
export function JogWheel({ tag, label, valueText, disabled, onStart, onStep }: {
  tag?: string;
  label: string;
  valueText: string;
  disabled?: boolean;
  onStart: () => void;
  onStep: (frames: number) => void;
}) {
  const [shift, setShift] = useState(0);
  const [session] = useState(jogSession);
  const pan = Gesture.Pan().runOnJS(true).enabled(!disabled).maxPointers(1).minDistance(2).shouldCancelWhenOutside(false)
    .onBegin((e) => {
      session.begin(e.x);
      onStart();
    })
    .onUpdate((e) => {
      const r = session.move(e.x, e.velocityX / 1000);
      setShift(r.shift);
      if (!r.frames) return;
      onStep(r.frames);
      if (r.buzz) void Haptics.selectionAsync().catch(() => undefined);
    });
  const onAction = (e: AccessibilityActionEvent) => {
    const dir = e.nativeEvent.actionName === 'increment' ? 1 : e.nativeEvent.actionName === 'decrement' ? -1 : 0;
    if (!dir || disabled) return;
    onStart();
    onStep(dir);
  };
  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: valueText }}
        accessibilityState={{ disabled: !!disabled }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAction}
        style={[st.wheel, disabled && st.off]}
      >
        <View pointerEvents="none" style={[st.ticks, { transform: [{ translateX: shift - TICK }] }]}>
          {Array.from({ length: TICKS }, (_, i) => <View key={i} style={st.tick} />)}
        </View>
        <View pointerEvents="none" style={st.center} />
        {tag ? <Text pointerEvents="none" maxFontSizeMultiplier={FS_MAX} style={st.tag}>{tag}</Text> : null}
      </View>
    </GestureDetector>
  );
}

const st = StyleSheet.create({
  wheel: { flex: 1, minWidth: 64, height: 44, borderRadius: 12, overflow: 'hidden', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.07)' },
  off: { opacity: 0.4 },
  ticks: { position: 'absolute', left: 0, top: 11, bottom: 11, flexDirection: 'row' },
  tick: { width: 2, marginRight: TICK - 2, borderRadius: 1, backgroundColor: 'rgba(238,246,252,0.3)' },
  center: { position: 'absolute', left: '50%', marginLeft: -1, top: 6, bottom: 6, width: 2, borderRadius: 1, backgroundColor: '#7DD3FC' },
  tag: { position: 'absolute', left: 6, alignSelf: 'center', paddingHorizontal: 5, borderRadius: 6, overflow: 'hidden', fontSize: 11, fontWeight: '700', color: '#B1EBFF', backgroundColor: 'rgba(16,40,59,0.78)' },
});
