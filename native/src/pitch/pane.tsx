import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { TYPE, usePalette } from '~/lib/ui';
import { TabActiveProvider, useTabActive } from '~/shell/tab-pager';

/** 양옆 여백 — 싱커 홈과 같다(좁은 폰 16 · 보통 22 · 넓은 폰 28) */
export const paneSide = (width: number) => (width < 360 ? 16 : width < 400 ? 22 : 28);

/**
 * 투구 안의 한 판 — 한 번 연 판은 붙여 두고 옆으로 비켜 둔다. 그래서 돌아오면 굴린 자리 · 검색 · 고른 것이 그대로다. 비켜난 판은 손가락 · 화면 읽기를
 * 받지 않고, 다시 받기 · 맨 위로(useOnTabActive · useRetapTop)도 보이는 판만 한다.
 */
export function PitchPaneFrame({ on, children }: { on: boolean; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const tab = useTabActive();
  return (
    <View
      style={[StyleSheet.absoluteFill, !on && { transform: [{ translateX: width * 2 }] }]}
      pointerEvents={on ? 'auto' : 'none'}
      accessibilityElementsHidden={!on}
      importantForAccessibility={on ? 'auto' : 'no-hide-descendants'}
    >
      <TabActiveProvider value={tab && on}>{children}</TabActiveProvider>
    </View>
  );
}

/** 투구를 떠난 횟수가 바뀌면 열어 둔 상세를 접는다(그리는 중에) — 다시 들어오면 목록부터, 굴린 자리 · 검색 · 고른 고민은 그대로 */
export function useCloseOnLeave(visit: number, close: () => void) {
  const [seen, setSeen] = useState(visit);
  if (seen === visit) return;
  setSeen(visit);
  close();
}

/** 판 제목 줄 — 제목 30, 오른쪽 단추. 큰 글씨면 단추가 다음 줄로 */
export function PaneTitle({ title, children }: { title: string; children?: ReactNode }) {
  const c = usePalette();
  const { fontScale } = useWindowDimensions();
  const stack = fontScale >= 1.35;
  return (
    <View style={[st.head, stack && st.stack]}>
      <Text accessibilityRole="header" style={[TYPE.hero, !stack && { flex: 1 }, { color: c.ink }]}>
        {title}
      </Text>
      {children ? <View style={st.tools}>{children}</View> : null}
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 },
  stack: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
