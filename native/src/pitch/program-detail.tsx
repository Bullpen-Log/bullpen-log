import * as WebBrowser from 'expo-web-browser';
import { Image, type ImageContentPosition } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Animated, Share, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { mechanicsLevel, isLevelKey } from '@/lib/mechanics/levels';
import { THROWING_COMMON, throwingProgram, type ThrowingSource } from '@/lib/mechanics/throwing-catalog';
import { READABLE } from '~/lib/layout';
import { usePalette, withAlpha, type Palette } from '~/lib/ui';
import { DockRowSlot, useDockBottom } from '~/coach/dock-room';
import { ActionButton } from '~/shell/action-button';
import { showAppAlert } from '~/shell/app-dialog';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { s } from '~/training/screen';
import { programCopy } from './program-copy';
import {
  SCHEDULE_PREVIEW_ROWS,
  categoryOf,
  heroOf,
  levelSchedule,
  nameOf,
  previewFacts,
  previewSchedule,
  programShareText,
  variantCaption,
  type PreviewRow,
} from './program-preview';

/**
 * 투구 프로그램 미리보기(R4, 2026-12-22 — 사용자 확정 영상의 흐름을 싱커 모양으로). 읽기만 한다 — 서버에 쓰지 않는다.
 *   머리: 거의 정사각형 사진 · 파랑/남색 그늘 · 아래 왼쪽 흰 이름 · 위 뒤로 · 공유 · '일정 보기'. 사진이 지나가면 가운데 '프로그램 개요' 막대.
 *   본문: 사실 네 칸 → 프로그램 개요 · 추천 대상(문구 ./program-copy.ts — GPT 담당) → 훈련 구성(옆으로 넘기는 포스터) → 일정(실제 목록,
 *   처음 세 줄 · 모두 보기) → 코칭 포인트 · 시작 전 확인 · 출처(공개 일곱).
 *   바닥: 넓은 파란 단추 하나(부르는 쪽이 정한다 — 공개 프로그램은 실행 화면, 수준은 투구 레슨의 수준 고르기).
 * 문구가 아직 없는 열쇠는 그 칸을 그리지 않는다(지어낸 글을 넣지 않는다).
 */

export type PreviewCta = { label: string; a11y: string; onPress: () => void };

const HERO = {
  mechanics: require('../../assets/home-highlights/mechanics.webp'),
  pitch: require('../../assets/home-actions/pitch.webp'),
} as const;
/* 메커닉 사진은 가로 2.14:1, 투수가 가로 63% 쯤 — 정사각형으로 자를 때 그 자리를 남긴다(얼굴 포함) */
const HERO_FOCUS: Record<keyof typeof HERO, ImageContentPosition> = { mechanics: { left: '63%', top: '40%' }, pitch: 'center' };
const NAVY = '#061630';
const POSTER = ['#0A84D6', '#0B4A8F', '#081C3A'] as const;
const ICE = '#DCEFFF';
const BAR = 52;

function safeCopy(key: string) {
  try {
    return programCopy(key);
  } catch {
    return null;
  }
}

const openSource = (url: string) =>
  void WebBrowser.openBrowserAsync(url).catch(() => showAppAlert('원문을 열 수 없습니다', '인터넷 연결을 확인한 뒤 다시 시도해 주십시오.'));

export function ProgramPreview({ programKey, backLabel, cta, activeVariant }: { programKey: string; activeVariant?: string | null; backLabel: string; cta: PreviewCta }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const heroH = Math.round(Math.min(width * 0.94, 560));
  const [scrollY] = useState(() => new Animated.Value(0));
  const scroller = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);
  const [scheduleY, setScheduleY] = useState(0);
  const [barH, setBarH] = useState(88);
  const program = throwingProgram(programKey);
  const level = isLevelKey(programKey) ? mechanicsLevel(programKey) : null;
  const copy = useMemo(() => safeCopy(programKey), [programKey]);
  const name = nameOf(programKey);
  const top = inset.top + 6;
  /* 사진이 머리 막대 밑으로 들어가면 단색 막대 · 가운데 제목 */
  const solidFrom = heroH - (top + BAR) - 24;
  const { solid, glass, onScroll } = useMemo(() => {
    const solid = scrollY.interpolate({ inputRange: [solidFrom, solidFrom + 24], outputRange: [0, 1], extrapolate: 'clamp' });
    return {
      solid,
      glass: solid.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
      onScroll: Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true }),
    };
  }, [scrollY, solidFrom]);
  const bottomPad = useDockBottom(barH + 24);

  const share = () => void Share.share({ message: programShareText(programKey) }).catch(() => {});
  const jump = () => scroller.current?.scrollTo({ y: Math.max(0, scheduleY - (top + BAR)), animated: true });

  return (
    <View style={[s.fill, { backgroundColor: c.page }]}>
      <Animated.ScrollView
        ref={scroller}
        scrollEventThrottle={16}
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: bottomPad }}
      >
        <View style={{ height: heroH }} accessibilityRole="header" accessibilityLabel={`${categoryOf(programKey)}, ${name}`}>
          <Image
            accessibilityIgnoresInvertColors
            source={HERO[heroOf(programKey)]}
            contentFit="cover"
            contentPosition={HERO_FOCUS[heroOf(programKey)]}
            style={StyleSheet.absoluteFill}
          />
          <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
              <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={NAVY} stopOpacity={0.45} />
                <Stop offset="0.35" stopColor={NAVY} stopOpacity={0.05} />
                <Stop offset="0.62" stopColor={NAVY} stopOpacity={0.35} />
                <Stop offset="1" stopColor={NAVY} stopOpacity={0.92} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#scrim)" />
          </Svg>
          <View style={st.heroText}>
            <Text style={[s.smallBold, { color: ICE }]} maxFontSizeMultiplier={1.6}>
              {categoryOf(programKey)}
            </Text>
            <Text lineBreakStrategyIOS="hangul-word" style={st.heroTitle} maxFontSizeMultiplier={1.5}>
              {name}
            </Text>
            <Press accessibilityRole="button" accessibilityLabel="일정 보기" accessibilityHint="아래 일정으로 이동" onPress={jump} style={st.jump}>
              <Icon name="calendar-days" size={14} color="#fff" />
              <Text style={[s.smallBold, { color: '#fff' }]}>일정 보기</Text>
            </Press>
          </View>
        </View>

        <View style={[st.body, READABLE]}>
          <View style={{ gap: 14 }}>
            {previewFacts(programKey).map((f) => (
              <View key={f.label} style={st.fact} accessible accessibilityLabel={`${f.label}, ${f.value}`}>
                <View style={[st.factIcon, { backgroundColor: withAlpha(c.link, 0.12) }]}>
                  <Icon name={f.icon} size={16} color={c.link} />
                </View>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={[s.small, { color: c.muted }]}>{f.label}</Text>
                  <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink }]}>
                    {f.value}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          {copy ? (
            <>
              <Section title="프로그램 개요" c={c}>
                <Prose text={copy.overview} c={c} />
              </Section>
              <Section title="추천 대상" c={c}>
                <Prose text={copy.audience} c={c} />
              </Section>
            </>
          ) : null}

          {copy?.types.length ? (
            <Section title="훈련 구성" c={c}>
              <Posters types={copy.types} width={width} c={c} />
            </Section>
          ) : null}

          <View onLayout={(e: LayoutChangeEvent) => setScheduleY(e.nativeEvent.layout.y + heroH)}>
            {program ? <ProgramSchedule activeVariant={activeVariant} programKey={programKey} c={c} /> : level ? <ScheduleList schedule={levelSchedule(level)} c={c} /> : null}
          </View>

          {copy ? (
            <Section title="코칭 포인트" c={c}>
              <Prose text={copy.tip} c={c} />
            </Section>
          ) : null}

          <Section title="시작 전 확인" c={c}>
            <View style={{ gap: 8 }}>
              {[...(program ? [...program.readiness, program.load] : level ? ['오늘의 투구 계획에 맞춰 훈련 강도를 조절합니다.'] : []), THROWING_COMMON.painStop].map((line) => (
                <View key={line} style={st.bullet}>
                  <Text style={[s.body, { color: c.muted }]}>·</Text>
                  <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink, flex: 1 }]}>
                    {line}
                  </Text>
                </View>
              ))}
            </View>
          </Section>

          {program ? (
            <Section title="출처" c={c}>
              <View>
                {program.sources.map((src, i) => (
                  <SourceRow key={src.url} src={src} first={i === 0} c={c} />
                ))}
              </View>
              <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
                {THROWING_COMMON.notice}
              </Text>
            </Section>
          ) : null}
        </View>
      </Animated.ScrollView>

      {/* 머리 막대 — 사진 위에서는 투명 · 흰 단추, 사진이 지나가면 단색 · 가운데 '프로그램 개요' */}
      <View style={[st.topBar, { paddingTop: top, height: top + BAR }]} pointerEvents="box-none">
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.page, opacity: solid, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]} />
        <RoundButton icon="back" label={`${backLabel}으로 돌아가기`} onPress={() => router.back()} glass={glass} solid={solid} c={c} />
        <Animated.Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={[st.barTitle, { color: c.ink, opacity: solid }]} accessibilityElementsHidden importantForAccessibility="no">
          프로그램 개요
        </Animated.Text>
        <RoundButton icon="share" label={`${name} 공유`} onPress={share} glass={glass} solid={solid} c={c} />
      </View>

      {/* 바닥 단추 하나 — 홈 막대 · 코치 동그라미 위 */}
      <View
        onLayout={(e) => setBarH(Math.round(e.nativeEvent.layout.height))}
        style={[st.ctaBar, { paddingBottom: Math.max(inset.bottom, 12) + 4, backgroundColor: withAlpha(c.page, 0.96) }]}
      >
        <View style={[st.ctaRow, READABLE]}>
          <ActionButton label={cta.label} a11yLabel={cta.a11y} onPress={cta.onPress} style={{ flex: 1 }} />
          <DockRowSlot left={16} right={16} gap={10} />
        </View>
      </View>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  glass,
  solid,
  c,
}: {
  icon: 'back' | 'share';
  label: string;
  onPress: () => void;
  glass: Animated.AnimatedInterpolation<number>;
  solid: Animated.AnimatedInterpolation<number>;
  c: Palette;
}) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={st.round}>
      <Animated.View style={[StyleSheet.absoluteFill, st.roundFace, { backgroundColor: 'rgba(6,22,48,0.42)', opacity: glass }]} />
      <Animated.View style={[st.iconLayer, { opacity: glass }]}>
        <Icon name={icon} size={20} color="#fff" />
      </Animated.View>
      <Animated.View style={[st.iconLayer, { opacity: solid }]}>
        <Icon name={icon} size={20} color={c.link} />
      </Animated.View>
    </Press>
  );
}

function Section({ title, c, children }: { title: string; c: Palette; children: React.ReactNode }) {
  return (
    <View style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={[st.h2, { color: c.ink }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Prose({ text, c }: { text: string; c: Palette }) {
  return (
    <Text lineBreakStrategyIOS="hangul-word" style={[s.body, st.prose, { color: c.ink }]}>
      {text}
    </Text>
  );
}

/* ---------- 훈련 구성 — 옆으로 넘기는 포스터(다음 장이 보인다) ---------- */

function Posters({ types, width, c }: { types: readonly { title: string; body: string }[]; width: number; c: Palette }) {
  const cardW = Math.round(Math.min(width - 72, 320));
  const gap = 12;
  return (
    <Animated.ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={cardW + gap}
      decelerationRate="fast"
      style={{ marginHorizontal: -20 }}
      contentContainerStyle={{ paddingHorizontal: 20, gap }}
    >
      {types.map((t, i) => (
        <View key={t.title} style={{ width: cardW, gap: 10 }} accessible accessibilityLabel={`${i + 1}번째 구성, ${t.title}. ${t.body}`}>
          <View style={[st.poster, { width: cardW, height: cardW }]}>
            <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id={`poster${i}`} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor={POSTER[i % 2 ? 1 : 0]} />
                  <Stop offset="1" stopColor={POSTER[2]} />
                </LinearGradient>
              </Defs>
              <Rect width="100" height="100" fill={`url(#poster${i})`} />
            </Svg>
            <BallMotif size={cardW * 0.78} />
            <Text style={st.posterNum} maxFontSizeMultiplier={1.3}>
              {String(i + 1).padStart(2, '0')}
            </Text>
            <Text lineBreakStrategyIOS="hangul-word" style={st.posterTitle} maxFontSizeMultiplier={1.4}>
              {t.title}
            </Text>
          </View>
          <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
            {t.body}
          </Text>
        </View>
      ))}
    </Animated.ScrollView>
  );
}

/** 공의 실밥 — 오른쪽 위로 크게 걸친 원과 두 줄 솔기 */
function BallMotif({ size }: { size: number }) {
  const stitches = Array.from({ length: 9 }, (_, i) => -64 + i * 16);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" style={[st.ball, { width: size, height: size }]} pointerEvents="none">
      <Circle cx="50" cy="50" r="46" fill="none" stroke={ICE} strokeOpacity={0.22} strokeWidth="2" />
      <Path d="M 22 14 C 42 34 42 66 22 86" fill="none" stroke={ICE} strokeOpacity={0.3} strokeWidth="2" />
      <Path d="M 78 14 C 58 34 58 66 78 86" fill="none" stroke={ICE} strokeOpacity={0.3} strokeWidth="2" />
      {stitches.map((d) => (
        <Path key={d} d={`M ${35 - Math.abs(d) * 0.12} ${50 + d * 0.5} l 6 -3`} stroke={ICE} strokeOpacity={0.26} strokeWidth="1.6" />
      ))}
    </Svg>
  );
}

/* ---------- 일정 ---------- */

function ProgramSchedule({ programKey, c, activeVariant }: { programKey: string; activeVariant?: string | null; c: Palette }) {
  const p = throwingProgram(programKey)!;
  const [variant, setVariant] = useState<string | null>(null);
  const schedule = previewSchedule(p, variant ?? activeVariant ?? null);
  return (
    <ScheduleList
      schedule={schedule}
      c={c}
      picker={
        p.variants?.length ? (
          <View style={{ gap: 8 }}>
            <Text style={[s.smallBold, { color: c.muted }]}>{`${p.variantLabel} 미리보기${activeVariant ? ' · 진행 중인 일정은 변경되지 않습니다.' : ''}`}</Text>
            <View style={s.wrap}>
              {p.variants.map((v) => {
                const on = v.key === (variant ?? activeVariant);
                return (
                  <Press
                    key={v.key}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${p.variantLabel} ${variantCaption(v)} 미리보기`}
                    onPress={() => setVariant(on ? null : v.key)}
                    style={[s.chip, { backgroundColor: on ? c.raised : c.chip }]}
                  >
                    <Text style={[s.body, { color: on ? c.ink : c.muted, fontWeight: on ? '600' : '400' }]}>{variantCaption(v)}</Text>
                  </Press>
                );
              })}
            </View>
          </View>
        ) : null
      }
    />
  );
}

function ScheduleList({ schedule, c, picker }: { schedule: ReturnType<typeof levelSchedule>; c: Palette; picker?: React.ReactNode }) {
  const [all, setAll] = useState(false);
  const long = schedule.rows.length > SCHEDULE_PREVIEW_ROWS;
  const rows = all || !long ? schedule.rows : schedule.rows.slice(0, SCHEDULE_PREVIEW_ROWS);
  return (
    <Section title="일정" c={c}>
      {picker}
      {schedule.example ? (
        <View style={[st.note, { backgroundColor: withAlpha(c.link, 0.08) }]}>
          <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.ink }]}>
            {schedule.example}
          </Text>
        </View>
      ) : null}
      <View>
        {rows.map((r, i) => (
          <Row key={r.key} row={r} index={i} ordered={schedule.ordered} first={i === 0} c={c} />
        ))}
      </View>
      {long ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={all ? '일정 접기' : `일정 모두 보기, ${schedule.rows.length}개`}
          onPress={() => setAll(!all)}
          style={[st.more, { borderColor: c.line }]}
        >
          <Text style={[s.bodyBold, { color: c.ink }]}>{all ? '접기' : '모두 보기'}</Text>
        </Press>
      ) : null}
      {schedule.note ? (
        <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
          {schedule.note}
        </Text>
      ) : null}
    </Section>
  );
}

function Row({ row, index, ordered, first, c }: { row: PreviewRow; index: number; ordered: boolean; first: boolean; c: Palette }) {
  return (
    <View
      accessible
      accessibilityLabel={`${ordered ? `${index + 1}번째, ` : ''}${row.when}, ${row.title}. ${row.body}`}
      style={[st.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
    >
      <Text style={[s.smallBold, { color: c.link }]}>{row.when}</Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
        {row.title}
      </Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
        {row.body}
      </Text>
    </View>
  );
}

function SourceRow({ src, first, c }: { src: ThrowingSource; first: boolean; c: Palette }) {
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={`원문 보기, ${src.label}`}
      accessibilityHint="출처 웹 페이지 열기"
      onPress={() => openSource(src.url)}
      style={[st.source, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink }]}>
          {src.label}
        </Text>
        <Text style={[s.small, { color: c.link }]}>{src.edition ? `원문 보기 · ${src.edition}` : '원문 보기'}</Text>
      </View>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </Press>
  );
}

const st = StyleSheet.create({
  heroText: { position: 'absolute', left: 20, right: 20, bottom: 20, gap: 6 },
  heroTitle: { color: '#fff', fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -0.5 },
  jump: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  body: { paddingHorizontal: 20, paddingTop: 24, gap: 36 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  factIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  h2: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 },
  prose: { lineHeight: 26 },
  poster: { borderRadius: 20, overflow: 'hidden', padding: 18, justifyContent: 'flex-end' },
  ball: { position: 'absolute', right: -40, top: -30 },
  posterNum: { position: 'absolute', top: 16, left: 18, color: ICE, fontSize: 44, fontWeight: '800', letterSpacing: -1 },
  posterTitle: { color: '#fff', fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.4 },
  note: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  row: { paddingVertical: 14, gap: 4 },
  more: { alignSelf: 'center', minHeight: 44, paddingHorizontal: 24, borderRadius: 22, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  bullet: { flexDirection: 'row', gap: 8 },
  source: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  topBar: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  barTitle: { position: 'absolute', left: 64, right: 64, bottom: 14, textAlign: 'center', fontSize: 17, fontWeight: '600' },
  round: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  roundFace: { borderRadius: 22 },
  iconLayer: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  ctaBar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 12, paddingHorizontal: 16 },
  ctaRow: { flexDirection: 'row', alignItems: 'center' },
});
