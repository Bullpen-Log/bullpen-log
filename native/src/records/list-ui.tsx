import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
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

/** 배지 · 줄 사이 선이 시작하는 자리(왼쪽 여백 16 + 배지 36 + 간격 13) */
const INDENT = 65;

/**
 * 숫자 · 단위 한 줄 — 숫자는 둥근 굵은 글꼴, 단위 · × 는 옅게. 줄 글씨 크기에서는 단위를 줄이지 않는다(작은 단위가 숫자를 떠 보이게 했다).
 * 큰 머리 숫자(24 넘음)만 단위를 0.62 배로.
 */
export function SegLine({ segs, size, c, weight = '700', muted = false }: { segs: readonly Seg[]; size: number; c: Palette; weight?: '600' | '700' | '800'; muted?: boolean }) {
  const big = size > 24;
  const unitSize = big ? Math.round(size * 0.62) : size;
  return (
    <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={big ? 1.3 : 1.6} style={{ fontSize: size, color: muted ? c.muted : c.ink }}>
      {segs.map((s, i) => {
        const gap = i > 0 && (s.t === 'text' || segs[i - 1].t === 'text' || (s.t === 'num' && segs[i - 1].t === 'unit' && segs[i - 1].v === '분')) ? ' ' : '';
        if (s.t === 'num') return <Text key={i} style={[TYPE.num, { fontSize: size, fontWeight: weight }]}>{gap + s.v}</Text>;
        if (s.t === 'unit') return <Text key={i} style={{ fontSize: unitSize, fontWeight: '600', color: c.muted }}>{s.v}</Text>;
        if (s.t === 'x') return <Text key={i} style={{ fontSize: big ? Math.round(size * 0.65) : size, fontWeight: '500', color: c.muted }}>{' × '}</Text>;
        if (s.t === 'sep') return <Text key={i} style={{ color: c.muted }}>{' · '}</Text>;
        return <Text key={i} style={{ fontWeight: '600' }}>{gap + s.v}</Text>;
      })}
    </Text>
  );
}

/** 구역 제목 — 트레이닝 탭 상세와 같은 20/700, 오른쪽에 옅은 한마디 */
export function Section({ title, right, c }: { title: string; right?: string | null; c: Palette }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[TYPE.section, { color: c.ink, flexShrink: 1 }]}>{title}</Text>
      {right ? <Text maxFontSizeMultiplier={1.5} style={[styles.sectionRight, { color: c.muted }]}>{right}</Text> : null}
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

/** 왼쪽 배지 — 번호 '01' · 날짜 '11' · 세트 번호(둥근) */
export function Badge({ text, on = false, round = false, c }: { text: string; on?: boolean; round?: boolean; c: Palette }) {
  return (
    <View style={[round ? styles.dot : styles.badge, { backgroundColor: on ? withAlpha(c.action, 0.22) : c.chip }]}>
      <Text maxFontSizeMultiplier={1.3} style={[TYPE.num, { fontSize: round ? 13 : 15, color: on ? c.link : round ? c.muted : c.ink }]}>{text}</Text>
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
      {!first ? <View style={[styles.rule, { left: badge ? INDENT : 16, backgroundColor: c.line }]} /> : null}
      {badge}
      <View style={styles.grow}>
        {typeof title === 'string' ? <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.card, { color: c.ink }]}>{title}</Text> : title}
        {sub ? <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.sub, { color: c.muted }]}>{sub}</Text> : null}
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
  section: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, paddingHorizontal: 4, marginTop: 12 },
  sectionRight: { fontSize: 15, flexShrink: 1, textAlign: 'right' },
  card: { borderRadius: RADIUS.card, overflow: 'hidden' },
  hero: { padding: SPACE.pad },
  object: { position: 'absolute', right: SPACE.pad, top: SPACE.pad, width: 54, height: 54, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-8deg' }] },
  badge: { width: 36, minHeight: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 12 },
  compact: { minHeight: 52, paddingVertical: 8 },
  rule: { position: 'absolute', top: 0, right: 0, height: StyleSheet.hairlineWidth },
  grow: { flex: 1, minWidth: 0 },
  sub: { marginTop: 2 },
});
