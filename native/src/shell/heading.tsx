import { type Href, router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { CONTROL, RADIUS, TYPE, usePalette } from '~/lib/ui';
import { Press } from './press';
import { Icon } from '~/shell/icon';

/**
 * 탭 첫 화면 머리 — 웹 휴대폰과 같은 꼴(components/ui.tsx PageHeading inlineAction · analysis-link.tsx · segmented.tsx):
 * 큰 제목(34 · 800 · 좁은 자간) 오른쪽에 도구 단추, 그 밑 줄에 고르개. 앱 화면 모두 이것을 쓴다(네이티브2 · 3 도).
 */
export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  const c = usePalette();
  return (
    <View style={st.head}>
      <Text accessibilityRole="header" style={[TYPE.title, { flex: 1, color: c.ink }]}>
        {title}
      </Text>
      {children ? <View style={st.tools}>{children}</View> : null}
    </View>
  );
}

/** 보이는 제목 없이 화면 읽기에만 화면 이름을 남긴다 — 위 고정 막대 · 하단 탭이 지금 탭을 이미 보인다 */
export function ScreenName({ title }: { title: string }) {
  return (
    <Text accessibilityRole="header" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}>
      {title}
    </Text>
  );
}

/**
 * 구역 제목 — 카드 무리 위의 이름(20 · 700, 2026-10-21). 카드끼리 같은 모양이라 무엇이 무엇에 딸렸는지 안 보이던 것.
 * 오른쪽에 '전체 보기' 같은 글 단추를 둘 수 있다.
 */
export function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const c = usePalette();
  return (
    <View style={st.section}>
      <Text accessibilityRole="header" style={[TYPE.section, { flex: 1, color: c.ink }]}>
        {title}
      </Text>
      {action && onAction ? (
        <Press accessibilityRole="button" accessibilityLabel={`${title} ${action}`} onPress={onAction} style={st.sectionAction}>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>{action}</Text>
        </Press>
      ) : null}
    </View>
  );
}

/** '분석' 알약 — 44pt · 옅은 면 · 파란 그래프 그림(웹 AnalysisLink) */
export function AnalysisPill({ view }: { view: 'pitch' | 'training' }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(`/analysis?view=${view}` as Href)}
      style={({ pressed }) => [st.pill, { backgroundColor: c.chip }, pressed && { opacity: 0.6 }]}
    >
      <Icon name="chart-no-axes-column" size={16} color={c.link} />
      <Text style={{ color: c.ink, fontSize: 15, fontWeight: '600' }}>분석</Text>
    </Pressable>
  );
}

/**
 * 아이폰 고르개 — 옅은 회색 바탕 위로 흰 칸이 미끄러지고 고른 글자만 굵어진다(웹 Segmented tone raised · 칸 폭 같음 · 칸 40pt).
 */
export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
  size = 'sm',
  flow = false,
}: {
  options: readonly { value: V; label: string }[];
  /** 고른 것이 없으면(빈 값) 흰 표시를 숨긴다 */
  value: V;
  onChange: (v: V) => void;
  label: string;
  /** md = 글자 14(웹 size='md' — 폼 안 강도 · 만족도) */
  size?: 'sm' | 'md';
  /** 칸을 글자 폭만큼(웹 layout='flow' — 단위 고르기처럼 오른쪽에 작게) */
  flow?: boolean;
}) {
  const c = usePalette();
  /* 지난번 잰 폭부터 — 0 으로 두면 판을 오갈 때마다 흰 표시가 한 장면 늦게 떴다(2026-10-24 두 번째 검토) */
  const [w, setWRaw] = useState(() => SEG_WIDTH.get(label) ?? 0);
  const setW = (v: number) => {
    SEG_WIDTH.set(label, v);
    setWRaw(v);
  };
  const found = options.findIndex((o) => o.value === value);
  const index = Math.max(0, found);
  const cell = w > 0 ? (w - PAD * 2 - GAP * (options.length - 1)) / options.length : 0;
  const reduce = useReducedMotion();
  const x = useSharedValue(index);
  /* 흰 표시가 미끄러진다 — 웹 use-sliding-thumb.ts: 260ms cubic-bezier(0.2,0,0,1), 처음 자리 잡을 때는 안 움직임 */
  useEffect(() => {
    x.value = reduce ? index : withTiming(index, { duration: 260, easing: Easing.bezier(0.2, 0, 0, 1) });
  }, [index, x, reduce]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * (cell + GAP) }] }));
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[st.seg, { backgroundColor: c.chip }, flow && { alignSelf: 'flex-start' }]}
    >
      {!flow && cell > 0 && found >= 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[st.thumb, { width: cell, backgroundColor: c.raised, boxShadow: c.float }, thumb]}
        />
      ) : null}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              void Haptics.selectionAsync();
              onChange(o.value);
            }}
            style={[st.segItem, flow && { flex: 0, minWidth: 52, paddingHorizontal: 10 }, flow && on && { backgroundColor: c.raised, boxShadow: c.float }]}
          >
            <Text style={{ color: on ? c.ink : c.muted, opacity: 1, textAlign: 'center', fontSize: size === 'md' ? 15 : 13, fontWeight: on ? '600' : '500', fontVariant: ['tabular-nums'] }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const PAD = 4;
const GAP = 4;
/** 고르개마다(이름표로) 잰 폭 */
const SEG_WIDTH = new Map<string, number>();
const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  section: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32, paddingHorizontal: 4 },
  sectionAction: { minHeight: CONTROL.compact, minWidth: CONTROL.compact, alignItems: 'flex-end', justifyContent: 'center' },
  tools: { flexDirection: 'row', flexShrink: 1, flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  pill: { minHeight: CONTROL.compact, borderRadius: RADIUS.pill, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  seg: { flexDirection: 'row', padding: PAD, gap: GAP, borderRadius: 28 },
  thumb: { position: 'absolute', top: PAD, bottom: PAD, left: PAD, borderRadius: 20 },
  segItem: { flex: 1, minHeight: CONTROL.compact, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
});
