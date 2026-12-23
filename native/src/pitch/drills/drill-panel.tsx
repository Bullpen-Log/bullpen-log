import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { SlideInRight, SlideOutRight, runOnJS } from 'react-native-reanimated';
import { useLessonMoving } from '~/coach/dock-store';
import { READABLE } from '~/lib/layout';
import { TYPE, usePalette } from '~/lib/ui';
import { DrillDetail } from '~/library/drill-detail';
import { drillOverlay } from '@/lib/mechanics/drill-selector';
import type { DrillEntry } from '~/library/drill-browse';
import type { Drill } from '~/library/parts';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useTabActive } from '~/shell/tab-pager';
import { useTabReduceMotion } from '~/shell/tab-motion-preference';
import { useFav } from '~/training/favorites';
import { paneSide } from '../pane';
import { usePitchInner } from '../pitch-back';

/** 들어오는 움직임(240ms)의 끝 알림을 기다리는 가장 긴 시간 */
const LAND_MS = 1200;
const ENTRY: DrillEntry = { from: 'library', result: null, el: null, pos: null, phase: null };

/**
 * 투구 안에서 여는 드릴 상세 — 드릴 영상 · 레슨이 같은 것을 쓰고, 본문은 라이브러리 상세(~/library/drill-detail)와 같다. 닫으면 보던 목록 · 고른 고민이
 * 그대로다. 위 막대의 뒤로도 이것부터 닫는다. 다른 칸으로 가 있는 동안은 재생기를 떼어 소리 · 재생이 남지 않는다.
 * 재생기는 상세가 다 들어오고 코치 S 가 제자리에 선 뒤에 붙인다 — 붙는 순간 화면이 0.2초 멈춰, 움직이는 중이면 S 와 상세가 끊겼다(시뮬레이터 key4).
 */
export function DrillPanel({ drill, bottom, onClose }: { drill: Drill; bottom: number; onClose: () => void }) {
  const c = usePalette();
  const { width } = useWindowDimensions();
  const active = useTabActive();
  const reduce = useTabReduceMotion();
  usePitchInner(active, onClose, 1);
  const moving = useLessonMoving();
  const [landed, setLanded] = useState(reduce);
  const [ready, setReady] = useState(false);
  if (landed && !moving && !ready) setReady(true);
  /* 다 들어왔다는 알림을 잃어도 영상은 나온다 */
  useEffect(() => {
    if (landed) return;
    const t = setTimeout(() => setLanded(true), LAND_MS);
    return () => clearTimeout(t);
  }, [landed]);
  const name = drillOverlay(drill.id)?.title;
  const item = useMemo(() => (name ? { ...drill, title: name } : drill), [drill, name]);
  const star = useFav('drill', drill.id, drill.favorite);
  return (
    <Animated.View
      testID="drill-panel"
      /* 덮인 목록 · 질문 칸은 읽지 않는다 */
      accessibilityViewIsModal
      entering={
        reduce
          ? undefined
          : SlideInRight.duration(240).withCallback(() => {
              'worklet';
              runOnJS(setLanded)(true);
            })
      }
      exiting={reduce ? undefined : SlideOutRight.duration(200)}
      style={[StyleSheet.absoluteFill, { backgroundColor: c.page }]}
    >
      <ScrollView contentContainerStyle={[{ paddingTop: 4, paddingBottom: bottom + 24, paddingHorizontal: paneSide(width), gap: 8 }, READABLE]}>
        <View style={st.tools}>
          <Press
            onPress={star.toggle}
            accessibilityRole="button"
            accessibilityLabel={star.on ? `${item.title} 즐겨찾기 해제` : `${item.title} 즐겨찾기 추가`}
            accessibilityState={{ selected: star.on, busy: star.busy }}
            style={st.icon}
          >
            <Icon name="star" size={22} color={star.on ? c.link : c.muted} fill={star.on ? c.link : 'none'} />
          </Press>
          <Press onPress={onClose} testID="drill-close" accessibilityRole="button" accessibilityLabel="드릴 상세 닫기" style={st.icon}>
            <Icon name="x" size={20} color={c.ink} />
          </Press>
        </View>
        {star.error ? (
          <Press onPress={star.retry} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={[TYPE.sub, { color: c.danger }]}>
              {star.error} <Text style={{ color: c.link, fontWeight: '600' }}>다시 시도</Text>
            </Text>
          </Press>
        ) : null}
        <DrillDetail key={item.id} item={item} entry={ENTRY} onReturn={null} media={active} hold={!ready} c={c} />
      </ScrollView>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  tools: { flexDirection: 'row', justifyContent: 'flex-end', marginRight: -11 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
