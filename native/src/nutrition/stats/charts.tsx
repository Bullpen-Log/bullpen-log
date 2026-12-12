import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { DaySummary } from '@/lib/nutrition/load';
import { kcalText } from '@/lib/nutrition/meta';


import type { Palette } from '~/lib/ui';
import { Press } from '~/shell/press';

/**
 * 목표 · 통계 화면의 그래프 둘 — 웹 app/(app)/nutrition/charts.tsx 의 WeekChart(7일 칼로리) · WeightTrend(8주 체중)를 옮겼다.
 * 범위 · 흐름선 · 흔들림 띠 · 목표 점선 셈은 웹과 같다. 웹은 막대를 누르면 그날로 가지만, 앱은 그날 숫자를 밑 줄에 보인다(날짜 고르기는 영양 탭).
 */

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const weekday = (date: string) => WEEKDAYS[new Date(`${date}T00:00:00.000Z`).getUTCDay()];
const md = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;

/** 막대 = 먹은 칼로리, 가로 짧은 선 = 그날 목표. 막대를 누르면 그날 숫자 */
export function WeekChart({ week, selected, c }: { week: DaySummary[]; selected: string; c: Palette }) {
  const [pick, setPick] = useState<string | null>(null);
  const max = Math.max(1, ...week.map((d) => Math.max(d.kcal, d.target)));
  const logged = week.filter((d) => d.kcal > 0);
  const avg = (key: 'kcal' | 'protein') => (logged.length ? Math.round(logged.reduce((s, d) => s + d[key], 0) / logged.length) : 0);
  const picked = week.find((d) => d.date === pick) ?? null;
  return (
    <View style={{ gap: 8 }}>
      <View style={st.bars}>
        {week.map((d) => {
          const on = d.date === (pick ?? selected);
          return (
            <Press
              key={d.date}
              accessibilityRole="button"
              accessibilityLabel={`${md(d.date)}, ${kcalText(d.kcal)}kcal 먹음, 목표 ${kcalText(d.target)}kcal`}
              onPress={() => {
                void Haptics.selectionAsync();
                setPick(pick === d.date ? null : d.date);
              }}
              style={st.barSlot}
            >
              <View
                style={{
                  height: `${(d.kcal / max) * 100}%`,
                  borderTopLeftRadius: 6,
                  borderTopRightRadius: 6,
                  backgroundColor: on ? (d.kcal > d.target ? c.warn : c.sky) : c.sky + '4d',
                }}
              />
              <View style={[st.target, { bottom: `${(d.target / max) * 100}%`, backgroundColor: c.ink + '59' }]} />
            </Press>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {week.map((d) => (
          <Text
            key={d.date}
            style={{ flex: 1, textAlign: 'center', fontSize: 13, color: d.date === (pick ?? selected) ? c.ink : c.muted, fontWeight: d.date === (pick ?? selected) ? '600' : '400' }}
          >
            {weekday(d.date)}
          </Text>
        ))}
      </View>
      <Text style={[st.caption, { color: c.muted }]}>
        {picked
          ? `${md(picked.date)} · ${kcalText(picked.kcal)} / ${kcalText(picked.target)}kcal · 단백질 ${picked.protein}g`
          : logged.length === 0
            ? '아직 이번 주 기록이 없어요.'
            : `기록한 ${logged.length}일 평균 ${kcalText(avg('kcal'))}kcal · 단백질 ${avg('protein')}g`}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 80 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  target: { position: 'absolute', left: -1, right: -1, height: 2, borderRadius: 1, marginBottom: -1 },
  caption: { fontSize: 13, fontVariant: ['tabular-nums'] },
  capRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
});
