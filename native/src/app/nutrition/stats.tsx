import { ActionButton } from '~/shell/action-button';

import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { loadAppNutritionStats } from '@/app/actions/app-nutrition';
import { ageRule } from '@/lib/nutrition/age';
import { SEASON_PHASES } from '@/lib/nutrition/diet-prefs';
import { ACTIVITIES, GOAL_KINDS, MACRO_PRESETS, kcalText } from '@/lib/nutrition/meta';
import { answersOfProfile, periodDate, previewOfProfile, type OnboardingBody } from '@/lib/nutrition/onboarding-answers';
import { dateText } from '@/lib/nutrition/period';


import { type WeightUnit } from '@/lib/units';
import { Bar, BarButton, LoadState, useLoad } from '~/community/parts';
import { refreshNutritionDays } from '~/nutrition/api';
import { WeekChart } from '~/nutrition/stats/charts';
import { GoalSheet, kgText, paceText } from '~/nutrition/stats/goal-sheet';

import { SURFACE, SPACE, TYPE, usePalette, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { READABLE } from '~/lib/layout';
import { WeightForecast } from '~/shell/weight-forecast';
import { MacroBar } from '~/setup/nutrition-steps';
import { Press } from '~/shell/press';
import { useDockBottom } from '~/coach/dock-room';

type Load = Awaited<ReturnType<typeof loadAppNutritionStats>>;
type Stats = Extract<Load, { ok: true }>;


export default function NutritionStatsScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const dockPad = useDockBottom(inset.bottom + 24);
  /* goal=1 — 영양 탭 머리의 목표 단추로 왔으면 목표 창부터(웹 머리 단추 = 목표 창) */
  const params = useLocalSearchParams<{ date?: string; goal?: string; tab?: string }>();
  const { data, error, reload } = useLoad<Load>('app-nutrition.loadAppNutritionStats', typeof params.date === 'string' ? params.date : null);
  const unit = useWeightUnit();
  const [goalOpen, setGoalOpen] = useState(params.goal === '1');
  const [pulling, setPulling] = useState(false);

  /* 목표가 바뀌었다 — 이 화면과 영양 탭(받아 둔 날마다 목표가 들어 있다)을 다시 받는다 */
  const changed = () => {
    if (data) refreshNutritionDays(data.date);
    void reload();
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Bar back="영양" title="목표 · 통계" right={data ? <BarButton label="목표" onPress={() => setGoalOpen(true)} c={c} /> : null} c={c} />
      {!data ? (
        <LoadState error={error} onRetry={() => void reload()} c={c} />
      ) : (
        <ScrollView
          contentContainerStyle={[{ padding: SPACE.side, gap: SPACE.gap, paddingBottom: dockPad }, READABLE]}
          refreshControl={
            <RefreshControl
              refreshing={pulling}
              onRefresh={() => {
                setPulling(true);
                void reload().finally(() => setPulling(false));
              }}
            />
          }
        >
          {error ? <Text style={{ color: c.danger, fontSize: 15 }}>{error}</Text> : null}
          {data.date !== data.today ? (
            <Text style={{ color: c.muted, fontSize: 15 }}>{dateText(data.date)}까지의 기록이에요.</Text>
          ) : null}

          {/* 온보딩을 안 끝낸 옛 계정 — 웹 첫 설정 화면을 권한다(막지는 않는다, 웹과 같다) */}
          {!data.onboarded ? (
            <View style={[st.banner, { backgroundColor: c.action + '14', borderColor: c.sky + '4d' }]}>
              <Text style={{ flex: 1, color: c.ink, fontSize: 15 }}>
                {data.hasProfile ? '새 계획 화면으로 목표를 다시 정해 볼까요?' : '열 가지 질문으로 내 계획을 만들어요.'}
              </Text>
              <ActionButton label="시작하기" onPress={() => router.push('/setup/nutrition' as Href)} compact />
            </View>
          ) : null}


          <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
            <View style={st.cardHead}>
              <Text style={[st.cardTitle, { color: c.ink }]}>최근 7일</Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>막대 = 먹은 칼로리 · 선 = 그날 목표</Text>
            </View>
            <WeekChart week={data.week} selected={data.date} c={c} />
          </View>

          {data.hasProfile ? <PlanCard day={data} unit={unit} onOpenGoal={() => setGoalOpen(true)} c={c} /> : null}
        </ScrollView>
      )}

      {goalOpen && data ? (
        <GoalSheet
          profile={data.profile}
          prefs={data.prefs}
          today={data.today}
          body={data.todayBody}
          assumed={data.targets.assumed}
          unit={unit}
          onSaved={changed}
          onClose={() => setGoalOpen(false)}
          initialTab={params.tab === 'diet' ? 'diet' : 'goal'}
          c={c}
        />
      ) : null}
    </View>
  );
}

/**
 * 내 계획 — 웹 MyPlanCard(components/nutrition/my-plan-card.tsx)와 같은 숫자: 저장된 목표 그대로 운동 없는 날로(previewOfProfile), 몸은 오늘 기준.
 * 보기만 — 고치기는 목표 창. 계산 내역(기초대사량 · 활동대사량 · 하루 목표 · 탄단지)은 눌러야 편다.
 */
function PlanCard({ day, unit, onOpenGoal, c }: { day: Stats; unit: WeightUnit; onOpenGoal: () => void; c: Palette }) {
  const [open, setOpen] = useState(false);
  const body: OnboardingBody = {
    age: day.todayBody.age,
    sex: day.todayBody.sex,
    heightCm: day.todayBody.heightCm,
    weightKg: day.todayBody.weightKg,
    level: null,
  };
  const p = previewOfProfile(day.profile, body);
  const a = answersOfProfile(day.profile, day.prefs, body.age);
  const t = p.targets;
  const goal = GOAL_KINDS.find((g) => g.key === a.goalKind)?.label ?? '유지';
  const activity = ACTIVITIES.find((x) => x.key === p.draft.activity) ?? ACTIVITIES[1];
  const parts = [
    ACTIVITIES.find((x) => x.key === day.profile.activity)?.label ?? null,
    MACRO_PRESETS.find((m) => m.key === day.profile.macroPreset)?.label ?? null,
    SEASON_PHASES.find((s) => s.key === day.prefs.seasonPhase)?.label ?? null,
    t.paceKg ? paceText(t.paceKg, unit) : null,
    a.goalEndDate ? `${dateText(a.goalEndDate)}까지` : null,
  ].filter(Boolean);
  const sign = t.delta > 0 ? '+' : t.delta < 0 ? '−' : '';
  const rule = ageRule(p.age);

  return (
    <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <View style={st.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[st.cardTitle, { color: c.ink }]}>
            내 계획 · <Text style={{ color: c.link }}>{goal}</Text>
          </Text>
          <Text style={{ color: c.ink, fontSize: 15, fontVariant: ['tabular-nums'] }}>
            하루 {t.kcal.toLocaleString('ko-KR')}kcal · 단백질 {t.protein}g
          </Text>
          {t.floored ? (
            <Text style={[st.small, { color: c.muted }]}>
              {t.ageBand === 'adult' ? '기초대사량보다 낮게 잡지 않아요.' : '성장기는 계산한 목표보다 낮게 잡지 않아요.'}
            </Text>
          ) : null}
          {parts.length > 0 ? <Text style={[st.small, { color: c.muted }]}>{parts.join(' · ')}</Text> : null}
        </View>
        <Press accessibilityRole="button" onPress={onOpenGoal} style={[st.smallBtn, { backgroundColor: c.chip }]}>
          <Text style={{ color: c.ink, fontSize: 15, fontWeight: '600' }}>고치기</Text>
        </Press>
      </View>
      <Press accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} style={st.link}>
        <Text style={{ color: c.muted, fontSize: 13, fontWeight: '400' }}>{open ? '계산 내역 접기' : '계산 내역 보기'}</Text>
      </Press>
      {open ? (
        <View style={{ gap: 10 }}>
          <View style={st.statRow}>
            <PlanStat label="기초대사량" value={t.bmr} sub="가만히 있어도" c={c} />
            <PlanStat label="활동대사량" value={t.tdee} sub={`× ${activity.factor} ${activity.label}`} c={c} />
            <PlanStat
              label="하루 목표"
              value={t.base}
              sub={t.manual ? '직접 정함' : t.delta === 0 ? '유지' : `${sign}${kcalText(Math.abs(t.delta))} 목표`}
              strong
              c={c}
            />
          </View>
          {/* 탄 · 단 · 지 막대(웹 PlanStats MacroBar) */}
          <MacroBar carbs={t.carbs} protein={t.protein} fat={t.fat} c={c} />
          <Text style={[st.small, { color: c.muted }]}>
            단백질은 체중 1kg 당 {t.proteinPerKg}g · 지방은 {Math.round(t.fatShare * 100)}% · 탄수화물은 나머지. 운동 · 투구를 적은 날은 쓴 만큼 더해요.
          </Text>
          {p.forecast.length > 1 && p.etaWeeks !== null && a.targetWeightKg !== null ? (
            <View style={{ backgroundColor: c.page, borderRadius: 14, padding: 10, gap: 4 }}>
              <WeightForecast points={p.forecast} c={c} />
              <Text style={[st.small, { color: c.muted, textAlign: 'center' }]}>
                계획대로면 약 <Text style={{ color: c.ink, fontWeight: '600' }}>{p.etaWeeks}주</Text>, {dateText(periodDate(day.today, p.etaWeeks))}쯤 {kgText(a.targetWeightKg, unit)}
                {t.paceKg ? ` · ${paceText(t.paceKg, unit)}씩` : ''}
              </Text>
            </View>
          ) : null}
          <Text style={[st.small, { color: c.muted }]}>
            계산에 쓴 몸: {body.weightKg !== null ? kgText(body.weightKg, unit) : `${kgText(t.weightKg, unit)}(짐작)`}
            {body.heightCm !== null ? ` · ${body.heightCm}cm` : ' · 178cm(짐작)'}
            {p.age !== null ? ` · 만 ${p.age}세` : ' · 20세(짐작)'}
            {body.sex ? (body.sex === 'M' ? ' · 남' : ' · 여') : ' · 성별 모름'} · {rule.bmrName}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function PlanStat({ label, value, sub, strong, c }: { label: string; value: number; sub: string; strong?: boolean; c: Palette }) {
  return (
    <View style={[st.stat, { backgroundColor: strong ? c.sky + '1a' : c.page }]}>
      <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>
        {label}
      </Text>
      <Text style={{ color: strong ? c.link : c.ink, fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
        {kcalText(value)}
        <Text style={[TYPE.unit, { color: c.muted }]}> kcal</Text>
      </Text>
      <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>
        {sub}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  card: SURFACE.card,
  cardHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  small: { fontSize: 13, lineHeight: 18 },
  big: { fontSize: 30, fontWeight: '700', fontVariant: ['tabular-nums'] },
  center: { textAlign: 'center' },
  link: { minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' },
  smallBtn: { minHeight: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center' },
  ghost: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  statRow: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, borderRadius: 14, padding: 10, gap: 4 },
});
