import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import type { Seg } from '@/lib/records/exercise-detail';
import { RADIUS, SPACE, TYPE, withAlpha, type Palette } from '~/lib/ui';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';

/**
 * 기록 탭 운동 상세 · 날짜 기록 · 부위별 세트가 같이 쓰는 모양(2026-12-17 시안 5판 .claude/shots/records-hevy-v5.png).
 * 트레이닝 탭 상세와 같은 말투 — 히어로 카드 하나 → 구역 제목 → 묶음 목록(왼쪽 배지 · 굵은 제목 · 옅은 보조 한 줄).
 * 숫자는 글 바로 옆에 둔다(좌우 끝으로 흩지 않는다). 한 줄에 숫자 덩어리는 하나.
 */

/**
 * 숫자 · 단위 한 줄(시안 6판) — 한 값은 한 색 · 한 글꼴. 숫자와 단위는 굵기로만 나눈다(숫자 600 · 단위 400).
 * 둥근 숫자 글꼴을 한글 옆에 섞지 않는다 — 높이 · 기준선이 달라 글자가 삐뚤게 떠 보였다(시뮬레이터 점검). 큰 머리 숫자(24 넘음)만 단위를 0.62 배로.
 */
export function SegLine({ segs, size, c, weight, muted = false, style, onLayout }: {
  segs: readonly Seg[]; size: number; c: Palette; weight?: '600' | '700' | '800'; muted?: boolean; style?: StyleProp<TextStyle>; onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const big = size > 24;
  const unitSize = big ? Math.round(size * 0.62) : size;
  const numWeight = weight ?? (big ? '800' : '600');
  return (
    <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={big ? 1.3 : 1.6} onLayout={onLayout}
      style={[{ fontSize: size, lineHeight: Math.round(size * (big ? 1.18 : 1.3)), color: muted ? c.muted : c.ink, fontVariant: ['tabular-nums'], letterSpacing: big ? -0.6 : -0.2 }, style]}>
      {segs.map((s, i) => {
        const gap = i > 0 && (s.t === 'text' || segs[i - 1].t === 'text' || (s.t === 'num' && segs[i - 1].t === 'unit' && segs[i - 1].v === '분')) ? ' ' : '';
        if (s.t === 'num') return <Text key={i} style={{ fontWeight: numWeight }}>{gap + s.v}</Text>;
        if (s.t === 'unit') return <Text key={i} style={{ fontSize: unitSize, fontWeight: big ? '600' : '400', letterSpacing: 0 }}>{s.v}</Text>;
        if (s.t === 'x') return <Text key={i} style={{ fontSize: big ? Math.round(size * 0.65) : size, fontWeight: '400' }}>{' × '}</Text>;
        if (s.t === 'sep') return <Text key={i} style={{ fontWeight: '400' }}>{' · '}</Text>;
        return <Text key={i} style={{ fontWeight: '400' }}>{gap + s.v}</Text>;
      })}
    </Text>
  );
}

/**
 * 무게 칸 폭 맞추기 — 한 목록 안의 무게(30kg · 100kg)를 같은 폭 오른쪽 끝에 세워 '×'와 횟수가 줄마다 같은 자리에 오게 한다
 * (자릿수가 달라 '×'가 들쭉날쭉하면 숫자가 삐뚤게 보였다 — 시뮬레이터 점검). 줄마다 잰 폭 중 가장 넓은 것.
 */
export function useWeightColumn() {
  const [width, setWidth] = useState(0);
  const report = useCallback((e: LayoutChangeEvent) => {
    const w = Math.ceil(e.nativeEvent.layout.width);
    setWidth((p) => (w > p ? w : p));
  }, []);
  return { width, report };
}
export type WeightColumn = ReturnType<typeof useWeightColumn>;

/** '무게 × 양' 한 줄 — 무게는 맞춘 폭의 오른쪽 끝, 그 뒤 '×' · 양. 무게가 없으면 양만 */
export function WeightLine({ segs, size, col, c, muted = false, lead }: {
  segs: readonly Seg[]; size: number; col: WeightColumn; c: Palette; muted?: boolean; /** 앞에 같은 기준선으로 붙는 글(‘1세트’ 등) */ lead?: ReactNode;
}) {
  const at = segs.findIndex((x) => x.t === 'x');
  if (at < 0) return <View style={styles.weightLine}>{lead}<SegLine segs={segs} size={size} muted={muted} c={c} /></View>;
  return (
    <View style={styles.weightLine}>
      {lead}
      <SegLine segs={segs.slice(0, at)} size={size} muted={muted} c={c} onLayout={col.report} style={{ minWidth: col.width, textAlign: 'right' }} />
      <SegLine segs={segs.slice(at)} size={size} muted={muted} c={c} />
    </View>
  );
}

/** 구역 제목 — 트레이닝 탭 상세와 같은 20/700. 곁글은 제목 바로 밑 왼쪽(오른쪽 끝에 홀로 떠 있지 않게) */
export function Section({ title, sub, c }: { title: string; sub?: string | null; c: Palette }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[TYPE.section, { color: c.ink }]}>{title}</Text>
      {sub ? <Text maxFontSizeMultiplier={1.5} style={[styles.sectionSub, { color: c.muted }]}>{sub}</Text> : null}
    </View>
  );
}

/** 묶음 목록 카드 — 줄은 그 안에서 선으로만 나뉜다 */
export function ListCard({ children, c, style }: { children: ReactNode; c: Palette; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.card, { backgroundColor: c.card, boxShadow: c.float }, style]}>
      <HomeCardLight c={c} />
      {children}
    </View>
  );
}

/** 히어로 카드 — 트레이닝 탭 '운동 예정' 카드처럼, 오른쪽 위에 기울인 그림 칸 */
export function HeroCard({ children, icon, c, style }: { children: ReactNode; icon?: IconName; c: Palette; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.card, styles.hero, { backgroundColor: c.card, boxShadow: c.float }, style]}>
      <HomeCardLight c={c} />
      {icon ? (
        <View style={[styles.object, { backgroundColor: withAlpha(c.ink, 0.05), borderColor: withAlpha(c.ink, 0.08) }]}>
          <Icon name={icon} size={26} color={c.link} />
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** 왼쪽 배지 — 번호 '01' · 날짜 '11' */
export function Badge({ text, on = false, c }: { text: string; on?: boolean; c: Palette }) {
  return (
    <View style={[styles.badge, { backgroundColor: on ? withAlpha(c.action, 0.22) : c.chip }]}>
      <Text maxFontSizeMultiplier={1.3} style={[styles.badgeText, { color: on ? c.link : c.ink }]}>{text}</Text>
    </View>
  );
}

/** 목록 한 줄 — 배지 · 제목 · 보조 · 오른쪽. onPress 가 있으면 누를 수 있다 */
export function ListRow({ badge, title, sub, right, first, lit = false, onPress, label, expanded, compact = false, c }: {
  badge?: ReactNode;
  title: ReactNode;
  sub?: string | null;
  right?: ReactNode;
  first: boolean;
  lit?: boolean;
  onPress?: () => void;
  label: string;
  expanded?: boolean;
  compact?: boolean;
  c: Palette;
}) {
  const body = (
    <>
      {!first ? <View style={[styles.rule, { backgroundColor: c.line }]} /> : null}
      {badge}
      <View style={styles.grow}>
        {typeof title === 'string' ? <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.card, { color: c.ink }]}>{title}</Text> : title}
        {sub ? <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[styles.sub, { color: c.muted }]}>{sub}</Text> : null}
      </View>
      {right}
    </>
  );
  const style = [styles.row, compact && styles.compact, lit && { backgroundColor: withAlpha(c.action, 0.12) }];
  return onPress ? (
    <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={expanded != null ? { expanded } : undefined} onPress={onPress} style={style}>
      {body}
    </Press>
  ) : (
    <View accessible accessibilityLabel={label} style={style}>
      {body}
    </View>
  );
}

export function Chevron({ name = 'chevron-right', on = false, c }: { name?: 'chevron-right' | 'chevron-down' | 'chevron-up'; on?: boolean; c: Palette }) {
  return <Icon name={name} size={15} color={on ? c.link : c.muted} />;
}

const styles = StyleSheet.create({
  section: { gap: 4, paddingHorizontal: 4, marginTop: 12 },
  weightLine: { flexDirection: 'row', alignItems: 'baseline' },
  sectionSub: { fontSize: 15, lineHeight: 20 },
  card: { borderRadius: RADIUS.card, overflow: 'hidden' },
  hero: { padding: SPACE.pad },
  object: { position: 'absolute', right: SPACE.pad, top: SPACE.pad, width: 54, height: 54, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-8deg' }] },
  badge: { width: 36, minHeight: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 12 },
  compact: { minHeight: 52, paddingVertical: 8 },
  rule: { position: 'absolute', top: 0, left: 16, right: 0, height: StyleSheet.hairlineWidth },
  grow: { flex: 1, minWidth: 0 },
  sub: { fontSize: 15, lineHeight: 20, marginTop: 2 },
});
