import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/**
 * 굴리는 영역의 끝자락(PITCH-LESSON-01 R2) — 아래에 고정된 것(질문 칸 · 돌아가기 단추) 위에서 잘리는 줄이 바탕색으로 스며든다.
 * 꾸밈이 아니라 영역의 끝 표시다(굴릴 것이 더 있다는 뜻이기도 하다). 누르는 자리 · 화면 읽기 대상이 아니다.
 * 부모의 아래 끝에 붙는다(lift 로 띄우면 고정된 것의 위 끝). id 는 한 화면에 둘이 있을 때 서로 다른 이름으로.
 */
export function EdgeFade({ id, height, color, lift = 0 }: { id: string; height: number; color: string; lift?: number }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[st.fade, { height, bottom: lift }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset="1" stopColor={color} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const st = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0 },
});
