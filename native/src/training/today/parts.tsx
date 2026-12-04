import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CONTROL, RADIUS, SPACE, SURFACE, TYPE, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';

/** 트레이닝 '운동' 화면(native/src/app/training-today.tsx)의 작은 조각 · 모양 — 웹 app/(app)/training/* 의 카드 모양을 앱 모양으로 */

/**
 * 화면이 조각에 넘기는 길 — 다시 읽기 · 운동 판 열기 · 체크인 · 웹으로 보내기. 조각마다 따로 rpc 를 부르지만 redirect · 다시 읽기는 화면 하나가 맡는다.
 */
export type TodayActions = {
  reload: () => Promise<void>;
  /** 운동 판 열기 — program 이면 근력 프로그램 판 */
  start: (program: boolean) => void;
  starting: boolean;
  checkin: () => void;
  /** 일정 만들기(웹 폼과 같은 칸 줄) — 끝나면 다시 읽는다. 못 만들었으면 그 까닭 글 */
  generate: (fields: [string, string][]) => Promise<string | null>;
  /** 화면을 닫고 웹을 그 주소로 */
  web: (href: string) => void;
};

export { useWeightUnit } from '~/lib/weight-unit';

export function Card({ c, children, tone }: { c: Palette; children: ReactNode; tone?: 'warn' | 'sky' | 'done' }) {
  return (
    <View
      style={[
        s.card,
        { backgroundColor: tone === 'warn' ? c.warnBg : c.card, boxShadow: tone === 'sky' ? c.floatHero : c.float },
        tone === 'done' && { borderWidth: 1, borderColor: c.sky },
      ]}
    >
      {children}
    </View>
  );
}

/** 글 단추 한 줄(파란 글 · ›) — 웹으로 보내는 칸 · 접이 */
export function LinkRow({ c, label, onPress, danger = false }: { c: Palette; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.linkRow, pressed && { opacity: 0.6 }]}>
      <Text style={[s.bodyBold, { flex: 1, color: danger ? c.danger : c.link }]}>{label}</Text>
      {danger ? null : <Text style={{ color: c.muted, fontSize: 18 }}>›</Text>}
    </Pressable>
  );
}

/** 웹으로 가는 줄들을 한 상자에 — 앱이 아직 안 그리는 칸(운동 추가 · 조건 바꾸기 · 설정 …) */
export function WebRows({ c, rows }: { c: Palette; rows: { label: string; href: string; onPress: (href: string) => void }[] }) {
  if (rows.length === 0) return null;
  return (
    <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float, paddingVertical: 4, gap: 0 }]}>
      {rows.map((r, i) => (
        <View key={r.label} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null}>
          <LinkRow c={c} label={r.label} onPress={() => r.onPress(r.href)} />
        </View>
      ))}
    </View>
  );
}

/** 고르는 칩(웹 Chip) */
export function Chip({ c, label, on, onPress }: { c: Palette; label: string; on: boolean; onPress: () => void }) {
  return (
    <Press
      select
      selected={on}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[s.chip, { backgroundColor: on ? c.action : c.chip }]}
    >
      <Text style={[s.bodyBold, { color: on ? c.onAction : c.ink }]}>{label}</Text>
    </Press>
  );
}

export const s = StyleSheet.create({
  fill: { flex: 1 },
  centerBox: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headTitle: { ...TYPE.card, flex: 1, textAlign: 'center' },
  content: { paddingHorizontal: SPACE.side, paddingTop: 12, gap: SPACE.gap },
  card: SURFACE.card,
  pill: { minHeight: 48, borderRadius: 24, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  linkRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  chip: { minHeight: CONTROL.compact, borderRadius: RADIUS.pill, paddingHorizontal: 14, justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: TYPE.section,
  cardTitle: TYPE.card,
  tiny: { fontSize: 13, lineHeight: 19 },
  small: TYPE.sub,
  smallBold: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  body: TYPE.body,
  bodyBold: TYPE.card,
  num: { fontVariant: ['tabular-nums'] },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row' },
  box: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
