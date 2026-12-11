import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Tabs, type TabsScreenIconIOS } from 'react-native-screens';
import type { ShellTab } from './tab-bar';
import { ICON_BAR, systemTabLayout } from './tab-bar-motion';
import { userTabIndex } from './system-tab-model';

// 28 pt templates rasterized at 3x from lib/round-icons and the existing Records glyph.
// Supplying the images to UIKit lets its lens sample the actual artwork as it crosses a tab.
const filled: Record<string, number> = {
  home: require('../../assets/sinker-tabs/home.png'),
  baseball: require('../../assets/sinker-tabs/baseball.png'),
  dumbbell: require('../../assets/sinker-tabs/dumbbell.png'),
  records: require('../../assets/sinker-tabs/records.png'),
};
const outline: Record<string, number> = {
  home: require('../../assets/sinker-tabs/home-outline.png'),
  baseball: require('../../assets/sinker-tabs/baseball-outline.png'),
  dumbbell: require('../../assets/sinker-tabs/dumbbell-outline.png'),
  records: filled.records,
};
const template = (imageSource: number): TabsScreenIconIOS => ({ type: 'imageSource', imageSource, renderingMode: 'template' });
const noRepeatEffect = { repeatedTabSelection: { popToRoot: false, scrollToTop: false } };
const transparent = { backgroundColor: 'transparent' };

/** The native controller owns only its tab items. All actual screens remain in the shell's pager. */
export function SystemTabBar({ tabs, active, line, beside, compact, gap, light, on, choose }: {
  tabs: ShellTab[]; active: string; line: number; beside: boolean; compact: SharedValue<number>;
  gap: number; light: boolean; on: string; choose: (href: string, retap: boolean) => void;
}) {
  const last = useRef(0);
  const [base, setBase] = useState(0);
  const count = tabs.length;
  const frame = useAnimatedStyle(() => {
    const g = systemTabLayout(line, count, beside, compact.value);
    const full = systemTabLayout(line, count, beside, 0);
    return {
      left: g.railLeft + (g.railWidth - full.railWidth) / 2,
      width: full.railWidth,
      transform: [{ scale: g.scaleY }],
    };
  });

  return (
    <Animated.View style={[styles.frame, frame]} pointerEvents="box-none">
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
              title=""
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
