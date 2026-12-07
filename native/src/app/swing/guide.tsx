import { ActionButton } from '~/shell/action-button';
import { router, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LAB_MAX_VIDEO_MB, type LabHand } from '@/lib/pitch-lab-meta';
import {
  SWING_GUIDE_MOVE_NOTE,
  SWING_GUIDE_POINTS,
  SWING_GUIDE_SECTION_NAME,
  swingForHand,
  swingGuideUploadPoints,
  type SwingGuideSection,
} from '@/lib/swing-lab-meta';
import { Bar } from '~/community/parts';
import { Points, SwingChecklist, SwingPlaceArt } from '~/swing/parts';
import { TYPE, SURFACE, usePalette } from '~/lib/ui';
import { READABLE } from '~/lib/layout';
import { useDockBottom } from '~/coach/dock-room';

/**
 * 3D 스윙 분석 촬영 안내(앱) — 웹 /hitting/lab/guide 와 같은 글(lib/swing-lab-meta.ts SWING_GUIDE_*). 투구 안내(app/lab/guide.tsx)와 같은 짜임.
 * ?hand=L 이면 좌타 기준(1루 ↔ 3루).
 */
export default function SwingGuideScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const dockPad = useDockBottom(inset.bottom + 32);
  const { hand: handParam } = useLocalSearchParams<{ hand?: string }>();
  const hand: LabHand = handParam === 'L' ? 'L' : 'R';
  const section = (id: SwingGuideSection, children: ReactNode) => (
    <View key={id} style={{ ...SURFACE.card, backgroundColor: c.card, boxShadow: c.float }}>
      <Text style={{ ...TYPE.card, color: c.ink }}>{SWING_GUIDE_SECTION_NAME[id]}</Text>
      {children}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Bar back="3D 스윙" title="촬영 안내" c={c} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: dockPad }, READABLE]}>
        <Text style={{ color: c.muted, fontSize: 15, lineHeight: 21, paddingHorizontal: 4 }}>이대로 찍으면 3D 가 가장 정확해요.</Text>
        {section('checklist', <SwingChecklist hand={hand} c={c} />)}
        {section(
          'place',
          <>
            <SwingPlaceArt hand={hand} c={c} />
            <Points items={SWING_GUIDE_POINTS.place.map((t) => swingForHand(t, hand))} c={c} />
          </>
        )}
        {section('frame', <Points items={SWING_GUIDE_POINTS.frame} c={c} />)}
        {section('phone', <Points items={SWING_GUIDE_POINTS.phone} c={c} />)}
        {section(
          'steps',
          <View style={{ gap: 10 }}>
            {SWING_GUIDE_POINTS.steps.map((text, i) => (
              <View key={text} style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.action }}>
                  <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>{i + 1}</Text>
                </View>
                <Text style={{ flex: 1, color: c.ink, fontSize: 15, lineHeight: 22, paddingTop: 1 }}>{text}</Text>
              </View>
            ))}
          </View>
        )}
        {section(
          'move',
          <>
            <Points items={SWING_GUIDE_POINTS.move} c={c} />
            <Text style={{ color: c.ink, fontSize: 15, lineHeight: 22, borderRadius: 12, padding: 12, backgroundColor: c.page }}>{SWING_GUIDE_MOVE_NOTE}</Text>
          </>
        )}
        {section('upload', <Points items={swingGuideUploadPoints(LAB_MAX_VIDEO_MB)} c={c} />)}
        <ActionButton label="돌아가기" onPress={() => router.back()} />
      </ScrollView>
    </View>
  );
}
