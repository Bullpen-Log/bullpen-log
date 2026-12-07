import { Image } from 'expo-image';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

/*
 * AI 코치 S 표시(2026-12-07 R3 · 사용자 승인 '싱커 프리즘 유리') — 승인된 그림 파일을 바이트 그대로 쓴다
 * (assets/coach/sinker-prism-glass.png = 시안 calm-edge-compact/sinker-prism-glass.png, 800×800 · 둥근 판 바깥은 투명).
 * 하단 버튼(52pt, 진짜 유리 위)과 코치 창 머리(28pt)가 같은 그림 — 작은 가운데 S, 조용한 가운데, 옅은 무지갯빛 테두리가 그림 안에 다 들어 있다.
 *
 * 그림의 둥근 판은 가로세로 800 가운데 794(테두리 3px 투명)라, 그대로 size 에 맞추면 판이 0.4% 작아 밑의 유리 가장자리 빛(inset rim)이
 * 실처럼 한 겹 더 보인다(두 겹 테두리). 판이 정확히 size 가 되게 그림을 800/794 배로 키워 가운데에 둔다 — 넘치는 것은 투명 칸뿐이다.
 * 하단바 ↔ 동그라미 어느 쪽에서든 같은 칸이 그대로 남아(다시 붙지 않는다) 끝 장면에 그림이 바뀌거나 깜빡이지 않는다.
 * 투명도 줄이기여도 그대로 — 판 안이 불투명한 그림이라 바탕이 비치지 않는다.
 *
 * 움직이는 S(R4, 하단 버튼): 같은 그림을 두 겹으로 — 바깥 겹(테두리 · 유리 판)은 눌리고(squash) 부풀고(길게 누르기), 안쪽 겹은 가운데 원(지름 74%,
 * S 글자가 다 드는 크기)만 잘라 거의 그대로 둔다(가운데 · S 가 읽히는 그대로 서 있다). 가만히 있을 때 두 겹은 같은 자리의 같은 그림이라 이음매가 없다.
 */
const LOGO = require('../../assets/coach/sinker-prism-glass.png');
/** 그림 한 변 ÷ 그 안 둥근 판 지름(800 / 794) */
const DISC_IN_ART = 800 / 794;
/** 안쪽 겹 — S 글자(판 반지름의 약 0.69 까지)가 다 드는 원 */
const INNER = 0.74;

type Moving = StyleProp<AnimatedStyle<StyleProp<ViewStyle>>>;

export function CoachMark({ size, outer, inner }: { size: number; outer?: Moving; inner?: Moving }) {
  const art = size * DISC_IN_ART;
  const off = (size - art) / 2;
  const image = (
    <Image
      source={LOGO}
      accessible={false}
      contentFit="contain"
      cachePolicy="memory"
      transition={null}
      style={{ position: 'absolute', left: off, top: off, width: art, height: art }}
    />
  );
  if (!outer && !inner) {
    return (
      <View pointerEvents="none" accessible={false} style={{ width: size, height: size }}>
        {image}
      </View>
    );
  }
  const ci = size * INNER;
  const edge = (size - ci) / 2;
  return (
    <View pointerEvents="none" accessible={false} style={{ width: size, height: size }}>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, outer]}>{image}</Animated.View>
      <Animated.View style={[{ position: 'absolute', left: edge, top: edge, width: ci, height: ci, borderRadius: ci / 2, overflow: 'hidden' }, inner]}>
        <Image
          source={LOGO}
          accessible={false}
          contentFit="contain"
          cachePolicy="memory"
          transition={null}
          style={{ position: 'absolute', left: off - edge, top: off - edge, width: art, height: art }}
        />
      </Animated.View>
    </View>
  );
}
