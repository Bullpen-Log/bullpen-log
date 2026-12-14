import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import type { ProgramShelf } from '@/lib/report/training-home-data';
import { rpc } from '~/lib/rpc';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { programChoiceList } from '@/lib/program/program';
import { READABLE } from '~/lib/layout';
import { CONTROL, RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { FlowBar } from '~/videos/flow-parts';
import { Cover, weeksText } from './program-cards';
import { useDockBottom } from '~/coach/dock-room';

/** 진행 중 프로그램·오늘 일정과 독립된 둘러보기. 시작 가능 여부는 기존 상세가 판정한다. */
export function ProgramBrowser() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const dockPad = useDockBottom(Math.max(40, inset.bottom + 24));
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [shelf, setShelf] = useState<ProgramShelf | null>(null);
  const lastOpen = useRef(0);
  useFocusEffect(useCallback(() => {
    let live = true;
    void rpc<{ ok: boolean; programs?: ProgramShelf | null }>('app.loadAppTraining', false).then((r) => {
      if (live && r.ok) setShelf(r.programs ?? null);
    }).catch(() => undefined);
    return () => { live = false; };
  }, []));
  const items = programChoiceList().map((p) => ({
    p, active: p.id === shelf?.activeId, blocked: shelf?.items.find((it) => it.id === p.id)?.blocked,
  })).sort((a, b) => Number(b.active) - Number(a.active));
  const two = width >= 600 && (width - SPACE.gap) / 2 >= 280 * Math.max(1, fontScale);
  return (
    <View style={{ flex: 1, paddingTop: inset.top, backgroundColor: c.page }}>
      <FlowBar title="프로그램" onBack={() => router.canGoBack() ? router.back() : router.replace('/')} />
      <ScrollView contentContainerStyle={[{ padding: SPACE.side, paddingBottom: dockPad }, READABLE]}>
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={s.grid}>
          {items.map(({ p, active, blocked }) => (
            <Press key={p.id} card accessibilityRole="button" accessibilityLabel={`${p.name}, ${weeksText(p)}${active ? ', 진행 중' : blocked ? `, ${blocked}` : ''}, 상세 보기`}
              onPress={() => {
                const now = Date.now();
                if (now - lastOpen.current < 1000) return;
                lastOpen.current = now;
                router.push(`/training/program/${p.id}` as Href);
              }}
              style={[s.card, { width: two ? (width - SPACE.gap) / 2 : '100%', backgroundColor: c.card, boxShadow: c.float }]}>
              <Cover p={p} c={c} active={active} />
              <View style={s.copy}>
                <Text style={[TYPE.section, { color: c.ink }]}>{p.name}</Text>
                <Text style={[TYPE.sub, { color: c.muted }]}>{weeksText(p)}</Text>
                <Text style={[TYPE.body, { color: c.muted }]}>{p.summary}</Text>
                {!active && blocked ? <Text style={[TYPE.sub, { color: c.muted }]}>{blocked}</Text> : null}
              </View>
            </Press>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.gap },
  card: { borderRadius: RADIUS.card, overflow: 'hidden' },
  copy: { padding: SPACE.pad, gap: CONTROL.gap },
});
