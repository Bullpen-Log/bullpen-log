import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { HistoryMonth } from '~/lib/history-months';
import { CONTROL, RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';

/*
 * 메인 기록 머리(김민 12-22) — '비교 기록 12' 와 오른쪽 해 넘기기 '‹ 2026년 ›'(두 해 이상일 때만), 밑에 그 해 달 칩(달이 하나면 없음).
 * 고른 달만 밑 카드에 보인다. 영상 비교 · 3D 동작 분석이 같이 쓴다 — 고르는 규칙은 lib/history-months historyPick.
 */
export function HistoryHead({ title, count, unit, years, year, months, month, onYear, onMonth }: {
  title: string; count: number;
  /** 칩 읽기 말 '12월 비교 3개' 의 '비교' */
  unit: string;
  years: string[]; year: string | undefined; months: HistoryMonth[]; month: string | undefined;
  onYear: (year: string) => void; onMonth: (key: string) => void;
}) {
  const c = usePalette();
  const i = year ? years.indexOf(year) : -1;
  const older = years[i + 1];
  const newer = i > 0 ? years[i - 1] : undefined;
  const arrow = (to: string | undefined, icon: 'chevron-left' | 'chevron-right', label: string) => (
    <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !to }} disabled={!to} hitSlop={{ left: 4, right: 4 }}
      onPress={() => to && onYear(to)} style={[st.yearArrow, !to && st.dim]}>
      <Icon name={icon} size={18} color={c.link} />
    </Press>
  );
  return (
    <>
      <View style={st.row}>
        <View style={st.title}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[TYPE.section, { color: c.ink }]}>{title}</Text>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.muted }]}>{count}</Text>
        </View>
        {years.length > 1 && year ? (
          <View style={st.stepper}>
            {arrow(older, 'chevron-left', '지난해')}
            <Text maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite" style={[TYPE.buttonCompact, { color: c.ink }]}>{year}년</Text>
            {arrow(newer, 'chevron-right', '다음 해')}
          </View>
        ) : null}
      </View>
      {months.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.chipsBleed} contentContainerStyle={st.chips}>
          {months.map((m) => {
            const on = m.key === month;
            return (
              <Press key={m.key} accessibilityRole="button" accessibilityLabel={`${m.label} ${unit} ${m.data.length}개`} accessibilityState={{ selected: on }}
                hitSlop={{ top: 4, bottom: 4 }} onPress={() => onMonth(m.key)} style={[st.chip, { backgroundColor: on ? c.skyTint : c.chip }]}>
                <Text maxFontSizeMultiplier={1.4} style={[TYPE.buttonCompact, { color: on ? c.link : c.muted }]}>{m.month}</Text>
              </Press>
            );
          })}
        </ScrollView>
      ) : null}
    </>
  );
}

const st = StyleSheet.create({
  row: { minHeight: CONTROL.icon, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 32, marginBottom: 12 },
  title: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', marginRight: -10 },
  yearArrow: { width: 36, height: CONTROL.icon, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.3 },
  chipsBleed: { marginHorizontal: -SPACE.side, marginBottom: 12 },
  chips: { gap: 8, paddingHorizontal: SPACE.side },
  chip: { minHeight: 40, paddingHorizontal: 16, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
});
