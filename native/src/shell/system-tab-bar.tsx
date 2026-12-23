import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { Tabs, type TabsScreenIconIOS } from 'react-native-screens';
import type { ShellTab } from './tab-bar';
import { lessonRail } from '~/coach/dock-lesson';
import { sinkerDockProgress, sinkerLessonDock, sinkerTabLift } from './tab-bar-compact';
import { ICON_BAR, systemTabLayout } from './tab-bar-motion';
import { userTabIndex } from './system-tab-model';

// 28 pt templates rasterized at 3x from lib/round-icons and the existing Records glyph.
// Supplying the images to UIKit lets its lens sample the actual artwork as it crosses a tab.
const filled: Record<string, number> = {
  home: require('../../assets/sinker-tabs/home.png'),
  baseball: require('../../assets/sinker-tabs/baseball.png'),
  dumbbell: require('../../assets/sinker-tabs/dumbbell.png'),
  records: require('../../assets/sinker-tabs/records.png'),
  book: require('../../assets/sinker-tabs/book.png'),
  pitcher: require('../../assets/sinker-tabs/pitcher.png'),
  video: require('../../assets/sinker-tabs/video.png'),
};
const outline: Record<string, number> = {
  home: require('../../assets/sinker-tabs/home-outline.png'),
  baseball: require('../../assets/sinker-tabs/baseball-outline.png'),
  dumbbell: require('../../assets/sinker-tabs/dumbbell-outline.png'),
  records: filled.records,
  book: require('../../assets/sinker-tabs/book-outline.png'),
  pitcher: require('../../assets/sinker-tabs/pitcher-outline.png'),
  video: require('../../assets/sinker-tabs/video-outline.png'),
};
const template = (imageSource: number): TabsScreenIconIOS => ({ type: 'imageSource', imageSource, renderingMode: 'template' });
const noRepeatEffect = { repeatedTabSelection: { popToRoot: false, scrollToTop: false } };
const transparent = { backgroundColor: 'transparent' };

/** The native controller owns only its tab items. All actual screens remain in the shell's pager. */
export function SystemTabBar({ lead, tabs, labels = false, active, line, beside, compact, gap, light, on, choose }: {
  lead: number; tabs: ShellTab[]; labels?: boolean; active: string; line: number; beside: boolean; compact: SharedValue<number>;
  gap: number; light: boolean; on: string; choose: (href: string, retap: boolean) => void;
}) {
  const last = useRef(0);
  const [base, setBase] = useState(0);
  const count = tabs.length;
  const { width } = useWindowDimensions();
  const lift = sinkerTabLift;
  useEffect(() => () => { lift.set(0); }, [lift]);
  const nearCoach = useRef(false);
  const reserveRim = (next: boolean, initial = false) => {
    if (next === nearCoach.current) return;
    nearCoach.current = next;
    // A quick tap should select the tab without shifting the entire rail.
    const motion = withTiming(next ? 1 : 0, { duration: next ? 105 : 210 });
    lift.set(next && initial ? withDelay(100, motion) : motion);
  };
  const trackRim = ({ nativeEvent }: GestureResponderEvent, initial = false) => {
    const free = lessonRail(sinkerLessonDock.get());
    const g = systemTabLayout(line, count, beside, compact.get(), 0, 0, free);
    const right = (width - line + lead) / 2 + g.railLeft + g.railWidth;
    /* No Coach disc beside the rail in Lesson: nothing to clear */
    reserveRim(beside && free < 0.5 && nativeEvent.pageX >= right - g.cell - g.pad, initial);
  };
  const frame = useAnimatedStyle(() => {
    const fold = sinkerDockProgress.value;
    const free = lessonRail(sinkerLessonDock.value);
    const g = systemTabLayout(line, count, beside, compact.value, Math.min(0.999, fold), lift.value, free);
    const full = systemTabLayout(line, count, beside, 0, 0, 0, free);
    return {
      left: g.railLeft - (full.railWidth - g.railWidth) / 2,
      width: full.railWidth,
      opacity: fold >= 1 ? 0 : 1,
      transform: [{ scale: g.scaleY }],
    };
  });

  return (
    <Animated.View style={[styles.frame, frame]} pointerEvents="box-none"
      onTouchStart={event => trackRim(event, true)} onTouchMove={trackRim}
      onTouchEnd={() => reserveRim(false)} onTouchCancel={() => reserveRim(false)}>
      {/* UIKit adds horizontal margins and bottom safe space. Restrict taps without clipping the lifted lens. */}
      <View style={[styles.host, { bottom: -gap }]} collapsable={false}
        hitSlop={{ left: -16, right: -16, top: 0, bottom: -gap }}>
        <Tabs.Host
          nativeContainerStyle={transparent}
          colorScheme={light ? 'light' : 'dark'}
          navStateRequest={{ selectedScreenKey: active, baseProvenance: base }}
          rejectStaleNavStateUpdates
          ios={{ tabBarTintColor: on, tabBarMinimizeBehavior: 'never', tabBarControllerMode: 'tabBar' }}
          onTabSelected={({ nativeEvent: event }) => {
            const index = userTabIndex(tabs, event, last.current);
            if (event.provenance < last.current) return;
            last.current = event.provenance;
            setBase(event.provenance);
            if (index !== -1) choose(tabs[index].href, event.isRepeated);
          }}
        >
          {tabs.map(tab => (
            <Tabs.Screen
              key={tab.href}
              screenKey={tab.href}
              title={labels ? tab.label : ''}
              tabBarItemAccessibilityLabel={tab.label}
              tabBarItemTestID={'sinker-tab-' + tab.icon}
              style={transparent}
              specialEffects={noRepeatEffect}
              ios={{
                icon: template((light ? outline : filled)[tab.icon]),
                selectedIcon: template(filled[tab.icon]),
              }}
            />
          ))}
        </Tabs.Host>
      </View>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  frame: { position: 'absolute', height: ICON_BAR.painted },
  host: { position: 'absolute', top: 0, left: -20, right: -20 },
});
