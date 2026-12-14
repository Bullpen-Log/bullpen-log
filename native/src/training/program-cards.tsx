import * as Haptics from 'expo-haptics';
import { Image, type ImageContentPosition } from 'expo-image';
import { type Href, router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';
import { GOAL_LABELS, programChoiceList, type ProgramChoice } from '@/lib/program/program';
import type { ProgramShelf } from '@/lib/report/training-home-data';
import { RADIUS, SPACE, usePalette, useTheme, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';

/**
 * 트레이닝 탭 '프로그램' — 옆으로 넘기는 큰 커버 카드(2026-10-29 확정 디자인). 다음 카드가 조금 보이고 카드 폭마다 멈춘다, 밑에 위치 점 · 'n / N' ·
 * 이전 · 다음 단추(손가락 말고도 넘기게). 목록 · 자격은 서버(lib/report/training-home-data.ts programShelfData), 글은 프로그램 정의(lib/program/program.ts) 그대로 —
 * 기간 · 빈도 · 한 줄 설명을 시안 글로 박지 않는다. 카드를 누르면 프로그램 상세(/training/program/[id] — 시작 준비 · 오늘 운동은 거기서).
 * 스크롤로 넘기다 손을 뗀 것은 누름이 아니다(ScrollView 가 응답을 가져간다).
 */
const GAP = 12;
/* 탭 화면의 옆 여백(SPACE.side) — 카드 줄만 화면 끝까지 */
const BLEED = SPACE.side;
/* 카드 높이 — 김민: 너무 커서 280 → 220(2026-12-06) → 190(12-07). 큰 글씨면 글만큼 늘어난다 */
const CARD_H = 190;
/* 사진 위 글자 — 밑을 어둡게 깐 위라 테마와 상관없이 밝은 색 */
export const OVER = { ink: '#ffffff', meta: '#c9d6e6', warn: '#fcd34d' } as const;
/** 사진 위 글 — 어둡게 깔지 않고(2026-12-05 김민) 글에만 그림자 */
export const OVER_SHADOW = { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } } as const;

export const weeksText = (p: ProgramChoice) =>
  `${p.weeks.length}주 · 주 ${p.perWeek.length > 1 ? `${Math.min(...p.perWeek)}–${Math.max(...p.perWeek)}` : p.perWeek[0]}회`;

export function ProgramCards({ shelf }: { shelf: ProgramShelf; today: string }) {
  const c = usePalette();
  const all = useMemo(() => programChoiceList(), []);
  const items = shelf.items.map((it) => ({ ...it, p: all.find((p) => p.id === it.id) })).filter((x): x is typeof x & { p: ProgramChoice } => x.p != null)
    .sort((a, b) => Number(b.id === shelf.activeId) - Number(a.id === shelf.activeId));
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);
  /* 넘긴 자리(카드 몇 장째, 소수) — 점이 이 값을 따라 늘고 줄며 옮겨 간다 */
  const pos = useSharedValue(0);
  /* 화살표로 넘기는 동안 가는 카드 — 스크롤 중간 값이 번호를 앞 카드로 되돌리지 않게 */
  const target = useRef<number | null>(null);
  /* 카드 폭 — 다음 카드가 126pt 쯤 보이게(2026-12-07 더 작게), 넓은 화면(아이패드)에서는 230 에서 멈춘다 */
  const cardW = width ? Math.min(230, width - 126 - GAP) : 0;
  const step = cardW + GAP;
  const go = (i: number) => {
    const next = Math.max(0, Math.min(items.length - 1, i));
    target.current = next;
    setIndex(next);
    scroll.current?.scrollTo({ x: next * step, animated: true });
  };
  /*
   * 카드 → 프로그램 상세(2026-10-30 확정 시안 01). 진행 중 · 다른 프로그램 진행 중 · 오늘 일정이 있는 날도 설명은 볼 수 있다 — 시작할 수 있는지는
   * 상세의 아래 단추가 서버 판정으로 가른다(예전엔 여기서 알림 한 줄로 끝나 설명을 못 봤다). 상세를 열기만 해서는 아무것도 저장하지 않는다.
   */
  const lastOpen = useRef(0);
  const open = (id: string | null) => {
    const now = Date.now();
    if (now - lastOpen.current < 1000) return;
    lastOpen.current = now;
    if (!id) return router.push('/training/programs' as Href);
    void Haptics.selectionAsync();
    router.push(`/training/program/${id}` as Href);
  };
  if (!items.length) return null;
  return (
    <View>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.headText, { color: c.ink }]}>
          프로그램
        </Text>
        <Press
          accessibilityRole="button"
          accessibilityLabel={`프로그램 전체 ${items.length}개 보기`}
          onPress={() => open(null)}
          style={styles.headBtn}
        >
          <Text style={{ color: c.link, fontSize: 13, fontWeight: '600' }}>전체 {items.length}</Text>
          <Icon name="chevron-right" size={14} color={c.link} />
        </Press>
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {cardW > 0 ? (
          <ScrollView
            ref={scroll}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={step}
            snapToAlignment="start"
            decelerationRate="fast"
            disableIntervalMomentum
            /* 화면 끝까지 넘어가 보이게 — 바깥 여백만큼 밖으로 펴고 안에서 다시 띄운다(페이지 전체가 옆으로 넘치지 않게) */
            style={{ marginHorizontal: -BLEED }}
            contentContainerStyle={{ gap: GAP, paddingHorizontal: BLEED }}
            /* 점 · 번호는 넘기는 동안 따라간다 — 카드가 절반 지나면 바뀐다(예전엔 멈춘 뒤에야 바뀌어 한 박자 늦었다) */
            scrollEventThrottle={16}
            /* 화살표로 넘기던 중 손가락으로 잡으면 손가락을 따른다 */
            onScrollBeginDrag={() => { target.current = null; }}
            onScroll={(e) => {
              const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
              /* 끝 카드는 왼쪽에 맞출 수 없어(뒤가 없다) 끝까지 밀었으면 마지막으로 센다 */
              const n = items.length;
              const x = contentOffset.x;
              const maxX = contentSize.width - layoutMeasurement.width;
              const tail = Math.max(0, n - 2) * step;
              /* 마지막 카드는 끝까지 밀린 자리에서 n-1 이 되게 — 앞 칸과 끝 사이를 고르게 나눈다 */
              const p = n > 1 && x > tail && maxX > tail ? n - 2 + Math.min(1, (x - tail) / (maxX - tail)) : x / step;
              pos.value = Math.max(0, Math.min(n - 1, p));
              const at = Math.max(0, Math.min(n - 1, Math.round(pos.value)));
              if (target.current != null) {
                if (at !== target.current) return;
                target.current = null;
              }
              setIndex(at);
            }}
          >
            {items.map(({ id, blocked, p }, i) => (
              <Press
                key={id}
                accessibilityRole="button"
                accessibilityLabel={`${p.name}, ${weeksText(p)}${shelf.activeId === id ? ', 진행 중' : ''}${blocked ? `, ${blocked}` : ''}, ${i + 1} / ${items.length}`}
                onPress={() => open(id)}
                style={[styles.card, { width: cardW, backgroundColor: c.card, boxShadow: c.float }]}
              >
                <PhotoFace source={PROGRAM_COVERS[p.id]} />
                <PhotoBadges p={p} c={c} active={shelf.activeId === id} />
                <View style={styles.copy}>
                  <Text style={[OVER_SHADOW, { color: OVER.meta, fontSize: 12, fontWeight: '600' }]}>{weeksText(p)}</Text>
                  <Text numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={[styles.photoName, OVER_SHADOW, { color: OVER.ink }]}>
                    {p.name}
                  </Text>
                  {blocked ? (
                    <Text numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={[OVER_SHADOW, { color: OVER.warn, fontSize: 15, lineHeight: 21 }]}>
                      {blocked}
                    </Text>
                  ) : null}
                </View>
              </Press>
            ))}
          </ScrollView>
        ) : (
          <View style={{ height: CARD_H }} />
        )}
      </View>
      <View style={styles.foot}>
        <View style={styles.dots} accessible={false}>
          {items.map((it, i) => (
            <Pip key={it.id} i={i} pos={pos} on={c.link} off={withAlpha(c.ink, 0.15)} />
          ))}
        </View>
        <Text style={{ color: c.muted, fontSize: 13, fontVariant: ['tabular-nums'] }}>
          {index + 1} / {items.length}
        </Text>
        <Press accessibilityRole="button" accessibilityLabel="이전 프로그램" accessibilityState={{ disabled: index === 0 }} disabled={index === 0} onPress={() => go(index - 1)} style={[styles.nav, { backgroundColor: c.card, opacity: index === 0 ? 0.45 : 1 }]}>
          <Icon name="chevron-left" size={18} color={c.ink} />
        </Press>
        <Press
          accessibilityRole="button"
          accessibilityLabel="다음 프로그램"
          accessibilityState={{ disabled: index >= items.length - 1 }}
          disabled={index >= items.length - 1}
          onPress={() => go(index + 1)}
          style={[styles.nav, { backgroundColor: c.card, boxShadow: c.float, opacity: index >= items.length - 1 ? 0.45 : 1 }]}
        >
          <Icon name="chevron-right" size={18} color={c.ink} />
        </Press>
      </View>
    </View>
  );
}

export const PROGRAM_COVERS = {
  '531': require('../../assets/program-covers/531.webp'),
  'juggernaut-5s': require('../../assets/program-covers/juggernaut-5s.webp'),
  ws4sb: require('../../assets/program-covers/ws4sb.webp'),
  triphasic: require('../../assets/program-covers/triphasic.webp'),
  'basics-4w': require('../../assets/program-covers/basics-4w.webp'),
} satisfies Record<ProgramChoice['id'], number>;

/* 넓게 자르는 목록 표지(Cover)에서 사진의 어디를 보일지 — 파운데이션은 가운데로 자르면 머리가 잘려 조금 위로(2026-12-06 김민) */
const COVER_FOCUS: Partial<Record<ProgramChoice['id'], ImageContentPosition>> = {
  'basics-4w': { top: '40%', left: '50%' },
};

/** 카드 바탕 — 사진을 카드 전체에 깔고, 글이 놓이는 아래쪽만 어둡게 · 위 1pt 밝은 테 */
export function PhotoFace({ source }: { source: number }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
      <Image accessible={false} accessibilityIgnoresInvertColors source={source} contentFit="cover" style={StyleSheet.absoluteFill} />
      <View style={styles.rim} />
    </View>
  );
}

/** 사진 위 왼쪽 위 — 목표 배지(반투명) · 진행 중 */
export function PhotoBadges({ p, c, active }: { p: ProgramChoice; c: Palette; active: boolean }) {
  return (
    <View style={styles.cardTop}>
      <View style={styles.glassBadge}>
        <Text style={[styles.badgeText, { color: OVER.ink }]}>{GOAL_LABELS[p.goal]}</Text>
      </View>
      {active ? (
        <View style={[styles.badge, { backgroundColor: c.action }]}>
          <Text style={[styles.badgeText, { color: c.onAction }]}>진행 중</Text>
        </View>
      ) : null}
    </View>
  );
}

/** 프로그램 목록 · 상세 공통. 표지에는 그림만 넣고 목표와 진행 상태는 앱 글자로 읽는다. */
export function Cover({ p, c, active }: { p: ProgramChoice; c: Palette; active: boolean }) {
  const dark = useTheme() !== 'light';
  const source = PROGRAM_COVERS[p.id];
  return (
    <View style={[styles.cover, { backgroundColor: dark ? '#123049' : '#e3effb' }]}>
      {source ? (
        <Image
          accessible={false}
          accessibilityIgnoresInvertColors
          pointerEvents="none"
          source={source}
          contentFit="cover"
          contentPosition={COVER_FOCUS[p.id] ?? 'center'}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.art]} pointerEvents="none">
          <Svg width={150} height={104} viewBox="0 0 150 104" accessible={false}>
            <Rect x="28" y="66" width="32" height="28" rx="9" fill={c.skyStrong} opacity={0.7} />
            <Rect x="60" y="44" width="32" height="50" rx="9" fill={c.skyStrong} opacity={0.85} />
            <Rect x="92" y="20" width="32" height="74" rx="9" fill={c.skyStrong} />
          </Svg>
        </View>
      )}
      <View style={styles.coverTop}>
        <View style={[styles.badge, { backgroundColor: c.skyTint }]}>
          <Text style={[styles.badgeText, { color: c.skyStrong }]}>{GOAL_LABELS[p.goal]}</Text>
        </View>
        {active ? (
          <View style={[styles.badge, { backgroundColor: c.action }]}>
            <Text style={[styles.badgeText, { color: c.onAction }]}>진행 중</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** 위치 점 — 넘긴 자리에 가까울수록 길고 진하다(손가락 · 화살표 모두 스크롤을 그대로 따라감) */
function Pip({ i, pos, on, off }: { i: number; pos: SharedValue<number>; on: string; off: string }) {
  const style = useAnimatedStyle(() => {
    const d = Math.max(0, 1 - Math.abs(pos.value - i));
    return { width: 6 + 8 * d, backgroundColor: interpolateColor(d, [0, 1], [off, on]) };
  });
  return <Animated.View style={[styles.pip, style]} />;
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginHorizontal: 2 },
  headText: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4 },
  headBtn: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 3 },
  card: { minHeight: CARD_H, borderRadius: RADIUS.card, overflow: 'hidden', justifyContent: 'space-between' },
  rim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADIUS.card,
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.15), inset 1px 0 0 rgba(255,255,255,0.06), inset 0 -1px 0 rgba(0,0,0,0.3)',
  },
  cardTop: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 14 },
  glassBadge: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: 'rgba(11,18,32,0.62)', borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.14)' },
  copy: { paddingHorizontal: 12, paddingBottom: 12, paddingTop: 24, gap: 2 },
  photoName: { fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4 },
  cover: { width: '100%', minHeight: 164, aspectRatio: 960 / 492, paddingHorizontal: 16, paddingTop: 13, overflow: 'hidden' },
  coverTop: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' },
  art: { alignItems: 'center', justifyContent: 'center' },
  badge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  dots: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
  pip: { height: 6, borderRadius: 3 },
  nav: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
