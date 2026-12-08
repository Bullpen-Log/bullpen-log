import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useId, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { formatSeconds } from '@/lib/exercise-meta';
import { formatWeight, round1, toWeight, type WeightUnit } from '@/lib/units';
import { volumeIn } from '@/lib/workout/summarize';
import { TRAINING_EFFORT_LEVELS, TRAINING_EFFORT_NOTE, trainingEffortLevel } from '@/lib/training-effort';
import type { NewRecord } from '@/lib/workout/bests';
import type { WorkoutDone } from '@/lib/workout/done-load';
import type { FinishReceipt } from '@/lib/workout/finish';
import { rpc, RpcError } from '~/lib/rpc';
import { takeWorkoutDone } from '~/workout/done-prefetch';
import { DiscomfortAsk } from '~/coach/discomfort';
import { Sheet } from '~/workout/sheets';
import { SPACE, SURFACE, TYPE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { leaveTo } from '~/shell/web-nav';
import { consumeOrgReturn } from '~/org/space-store';
import { READABLE } from '~/lib/layout';
import { Press } from '~/shell/press';
import { Icon } from '~/shell/icon';
import { ActionButton } from '~/shell/action-button';
import { SKY, SkyButton } from '~/training/today-start';
import { useDockGutter } from '~/coach/dock-room';
import { readableLeft } from '~/coach/dock-model';

/**
 * 운동 완료(2026-12-08 시안 B) — 마치기 한 번 뒤의 화면. 재료는 웹과 같은 곳(app-workout.loadAppWorkoutDone → lib/workout/done-load.ts).
 *
 * 차례: 닫기 → 완료 머리(체크 · 오늘 운동 끝 · 시간 · 세트 · 볼륨) → 오늘 강도(1~10 칸, ⓘ 기준표) → 신기록(있을 때만) →
 * 프로그램 결과(프로그램 날만) → 오늘 한 운동(누르면 세트 표) → [완료].
 *
 * 강도는 이 화면에서 묻는다 — 고르면 바로 그날 강도로 저장하고(rateWorkoutEffort replace, 메모는 그대로) [완료]가 켜진다. 다시 고르면 바뀐다.
 * 이 화면은 종료를 다시 부르지 않는다. 그 밖의 쓰기는 결과를 확인하지 못했을 때 사람이 누르는 '다시 확인'(recoverFinish)뿐이다.
 * 체크는 마치기에서 막 넘어왔을 때(?fresh=1) 한 번만 튄다.
 */
type Loaded = ({ ok: true } & WorkoutDone) | { ok: false; to: string };
type Row = WorkoutDone['rows'][number];

/** 체크를 이미 튀긴 판 — 같은 판을 다시 읽어도 되풀이하지 않는다 */
const stamped = new Set<string>();

/**
 * 강도 저장이 실패했을 때 — 닫고 나가도 기록 탭의 그날 운동(기록 상세)에서 남길 수 있다. 운동 일정 화면은 프로그램 날 · 자정 넘어 마친 운동이면
 * 강도 칸이 없어 거짓 안내였다(최종 검토 A5).
 */
const LATER = '닫으면 기록 탭에서 그날 운동을 눌러 남길 수 있어요.';

export default function WorkoutDoneScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  /* 바닥 줄 오른쪽에 코치 버튼 자리 — 동그라미가 줄 안 오른쪽 아래에 선다(좁으면 줄 오른쪽 위, 코치를 못 쓰면 0) */
  const { width: dockWin } = useWindowDimensions();
  const dockGutter = useDockGutter(readableLeft(dockWin, 16), readableLeft(dockWin, 16), Math.max(16, inset.bottom));
  const unit = useWeightUnit();
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const [data, setData] = useState<Extract<Loaded, { ok: true }> | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [detail, setDetail] = useState<Row | null>(null);
  const [programOpen, setProgramOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  /* 방금 고른 강도(저장 답을 기다리는 동안) — 답이 오면 그날 값(data.dailyNote)이 되고 이 값은 비운다 */
  const [picked, setPicked] = useState<number | null>(null);
  const [effortError, setEffortError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const pickSeq = useRef(0);

  useEffect(() => {
    let alive = true;
    (takeWorkoutDone<Loaded>(id ?? '') ?? rpc<Loaded>('app-workout.loadAppWorkoutDone', id ?? '')).then(
      (r) => {
        if (!alive) return;
        if (r.ok) {
          setData(r);
          setFailed(false);
        } else leaveTo(r.to);
      },
      (e: unknown) => {
        if (!alive) return;
        if (e instanceof RpcError && e.code === 'redirect') return leaveTo(e.to ?? '/login');
        setFailed(true);
      }
    );
    return () => {
      alive = false;
    };
  }, [id, tries]);

  /* 결과를 확인하지 못했을 때 — 같은 판의 뒤처리만 다시(종료를 다시 부르지 않는다), 그다음 요약을 다시 읽는다 */
  const recheck = async () => {
    if (!data || checking) return;
    setChecking(true);
    setCheckError(null);
    try {
      const r = await rpc<{ ok: true; receipt: FinishReceipt } | { error: string }>('workout.recoverFinish', { sessionId: data.sessionId });
      if ('error' in r) setCheckError(r.error);
      setTries((n) => n + 1);
    } catch {
      setCheckError('확인하지 못했어요. 신호가 잡히면 다시 눌러 주세요.');
    } finally {
      setChecking(false);
    }
  };

  /* 강도 고르기 — 바로 그날 강도로 저장한다. 늦게 온 앞 답은 버리고, 실패하면 저장된 값으로 되돌린다 */
  const [effortFailed, setEffortFailed] = useState(false);
  const pick = async (n: number) => {
    if (!data) return;
    setPicked(n);
    setEffortError(null);
    void Haptics.selectionAsync();
    const my = ++pickSeq.current;
    try {
      const r = await rpc<{ ok: true; intensity: number } | { error: string }>('workout.rateWorkoutEffort', {
        sessionId: data.sessionId,
        intensity: n,
        replace: true,
      });
      if (my !== pickSeq.current) return;
      setPicked(null);
      if ('error' in r) {
        setEffortFailed(true);
        return setEffortError(`${r.error} ${LATER}`);
      }
      setEffortFailed(false);
      setData((d) => (d ? { ...d, dailyNote: { intensity: r.intensity, memo: d.dailyNote?.memo ?? null } } : d));
    } catch (e) {
      if (e instanceof RpcError && e.code === 'redirect') return leaveTo(e.to ?? '/login');
      if (my !== pickSeq.current) return;
      setPicked(null);
      setEffortFailed(true);
      setEffortError(`저장하지 못했어요. 신호가 잡히면 다시 골라 주세요. ${LATER}`);
    }
  };

  /*
   * 강도는 필수 — 서버에 저장된 뒤에야 닫힌다(✕ · 쓸어 닫기 · [완료] 모두). 다만 저장이 실패했으면 닫을 수 있다 — 예전엔 신호가 없으면 이 화면에
   * 갇혀 앱을 꺼야 했다(2026-12-08 점검). 못 남긴 강도는 운동 일정 화면이 다시 묻는다(오늘 운동은 어땠나요?).
   */
  const needEffort = data != null && data.dailyNote?.intensity == null && !effortFailed;

  /* 조직 공간에서 연 운동이면 그 공간으로, 아니면 트레이닝 — 다시 마치기가 아니다 */
  const close = () => {
    if (needEffort) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      if (picked == null) setEffortError('강도를 골라야 마칠 수 있어요.');
      return;
    }
    if (!consumeOrgReturn()) leaveTo('/training');
  };

  const closeBtn = (
    <View style={[st.bar, { paddingTop: inset.top + 4 }]}>
      <Stack.Screen options={{ gestureEnabled: !needEffort }} />
      <Press accessibilityRole="button" accessibilityLabel="닫기" onPress={close} style={[st.closeBtn, { backgroundColor: c.chip }]}>
        <Icon name="x" size={20} color={c.ink} />
      </Press>
    </View>
  );

  if (!data) {
    return (
      <View style={{ flex: 1, backgroundColor: c.page }}>
        {closeBtn}
        <View style={{ alignItems: 'center', gap: 14, paddingTop: 60, paddingHorizontal: 24 }}>
          {failed ? (
            <>
              <Text style={[st.section, { color: c.ink, textAlign: 'center' }]}>요약을 불러오지 못했어요</Text>
              <Text style={[st.body, { color: c.muted, textAlign: 'center' }]}>
                운동을 마친 기록은 그대로예요. 요약만 다시 불러와요.
              </Text>
              <ActionButton compact label="요약 다시 불러오기" onPress={() => (setFailed(false), setTries((n) => n + 1))} />
              <Press accessibilityRole="button" onPress={close} style={st.pill}>
                <Text style={{ color: c.link, fontSize: 15, fontWeight: '600' }}>트레이닝으로</Text>
              </Press>
            </>
          ) : (
            <>
              <ActivityIndicator />
              <Text style={[st.small, { color: c.muted }]}>오늘 기록을 정리하는 중이에요</Text>
            </>
          )}
        </View>
      </View>
    );
  }

  const effort = picked ?? data.dailyNote?.intensity ?? null;
  const records = data.rows.filter((r) => r.record);
  const program = data.program;
  const outcome = program?.outcome ?? null;
  const summary = [
    `${data.minutes}분`,
    `${data.setCount}세트`,
    data.volumeKg > 0 ? `${round1(volumeIn(data.volumeKg, unit)).toLocaleString('ko-KR')} ${unit}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      {closeBtn}
      <ScrollView contentContainerStyle={[{ paddingHorizontal: SPACE.side, paddingTop: 12, paddingBottom: 24, gap: SPACE.gap }, READABLE]}>
        {/* 완료 머리 — 체크는 막 마치고 왔을 때 한 번 튄다 */}
        <View style={st.hero}>
          <Stamp sessionId={data.sessionId} play={fresh === '1'} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text accessibilityRole="header" style={[st.heroTitle, { color: c.ink }]}>
              오늘 운동 끝
            </Text>
            <Text style={[st.body, { color: c.muted, fontVariant: ['tabular-nums'] }]}>{summary}</Text>
          </View>
        </View>

        {data.noteOutcome.state === 'pending' ? (
          <View style={[st.inset, { backgroundColor: c.warnBg }]}>
            <Text style={[st.bodyBold, { color: c.ink }]}>강도 확인 필요</Text>
            <Text style={[st.small, { color: c.muted }]}>
              마칠 때 고른 강도{data.noteOutcome.submitted?.intensity != null ? `(${data.noteOutcome.submitted.intensity})` : ''}가 저장됐는지 아직 확인하지 못했어요.
            </Text>
            <Press accessibilityRole="button" disabled={checking} onPress={() => void recheck()} style={st.inlineBtn}>
              {checking ? <ActivityIndicator /> : <Text style={[st.bodyBold, { color: c.link }]}>다시 확인</Text>}
            </Press>
          </View>
        ) : null}

        <EffortCard value={effort} error={effortError} onPick={(n) => void pick(n)} onInfo={() => setInfoOpen(true)} c={c} />
        {data.dailyNote ? <DiscomfortAsk sessionId={data.sessionId} c={c} /> : null}

        {/* 신기록 — 있을 때만 */}
        {records.length > 0 ? (
          <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
            <View style={st.prHead}>
              <View style={[st.prBadge, { backgroundColor: withAlpha(GOLD, 0.16) }]}>
                <Icon name="trophy" size={17} color={GOLD} />
              </View>
              <Text style={[st.bodyBold, { color: c.ink }]}>신기록 {records.length}개</Text>
            </View>
            {records.map(({ id: rid, title, record }) => {
              if (!record) return null;
              const p = recordParts(record.kind, record.before, record.value, unit);
              return (
                <View key={rid} style={st.prRow} accessible accessibilityLabel={`${title}, ${p.from ? `${p.from}에서 ` : ''}${p.to}${p.up ? `, ${p.up} 올랐어요` : ''}`}>
                  <Text numberOfLines={2} style={[st.body, { flex: 1, color: c.ink }]}>
                    {title}
                  </Text>
                  <Text style={[st.body, { color: c.muted, fontVariant: ['tabular-nums'] }]}>
                    {p.from ? `${p.from} → ` : ''}
                    <Text style={{ color: c.ink, fontWeight: '700' }}>{p.to}</Text>
                    {p.up ? <Text style={{ color: c.ok, fontSize: 13, fontWeight: '600' }}>{`  ▲${p.up}`}</Text> : null}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {/* 프로그램 결과 — 다음 세션 · 이번 세션 유지 · 전체 완료 · 확인 필요 */}
        {program && outcome && outcome.state !== 'none' ? (
          <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
            <Press accessibilityRole="button" accessibilityState={{ expanded: programOpen }} onPress={() => setProgramOpen((v) => !v)} style={st.fold}>
              <View style={[st.badge, { backgroundColor: withAlpha(c.action, 0.12) }]}>
                <Icon name={outcome.state === 'pending' || outcome.state === 'unknown' ? 'circle-alert' : 'layers'} size={18} color={c.link} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={[st.small, { color: c.muted }]}>{outcome.name}</Text>
                <Text style={[st.bodyBold, { color: c.ink }]}>
                  {outcome.state === 'done'
                    ? '프로그램을 다 마쳤어요'
                    : outcome.state === 'advanced'
                      ? `${outcome.label} 완료`
                      : outcome.state === 'below'
                        ? `${outcome.label} 유지`
                        : '진행 상태 확인 필요'}
                </Text>
                <Text style={[st.small, { color: c.muted }]}>
                  {outcome.state === 'done'
                    ? '다음 프로그램은 트레이닝에서 골라요.'
                    : outcome.state === 'advanced'
                      ? outcome.nextLabel
                        ? `다음: ${outcome.nextLabel}`
                        : '다음 세션으로'
                      : outcome.state === 'below'
                        ? `기준 ${outcome.needed}세트 중 ${outcome.logged}세트 · 기록은 남았어요. 다음에도 이 세션을 해요.`
                        : '운동은 마쳤어요. 프로그램 진행 결과만 아직 확인하지 못했어요.'}
                </Text>
              </View>
              <Icon name={programOpen ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
            </Press>
            {outcome.state === 'pending' || outcome.state === 'unknown' ? (
              <Press accessibilityRole="button" disabled={checking} onPress={() => void recheck()} style={st.inlineBtn}>
                {checking ? <ActivityIndicator /> : <Text style={[st.bodyBold, { color: c.link }]}>다시 확인</Text>}
              </Press>
            ) : null}
            {programOpen && program.lifts.length > 0 ? (
              <View style={{ gap: 6 }}>
                {program.lifts.map((l) => (
                  <View key={l.title} style={{ gap: 2 }}>
                    <Text numberOfLines={2} style={[st.small, { color: c.ink, fontWeight: '600' }]}>
                      {l.title}
                    </Text>
                    <Text style={[st.small, { color: c.muted }]}>
                      추천 {formatWeight(l.suggested, unit)} · 실제 최고 {formatWeight(l.actual, unit) ?? '—'}
                      {l.rir != null ? ` · 마지막 세트 여유 ${l.rir >= 4 ? '4+' : l.rir}` : ''}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {programOpen && program.note ? <Text style={[st.small, { color: c.muted }]}>{program.note}</Text> : null}
          </View>
        ) : null}
        {checkError ? <Text style={[st.small, { color: c.danger }]}>{checkError}</Text> : null}

        {/* 오늘 한 운동 — 누르면 세트 표 */}
        <View style={{ gap: 10 }}>
          <View style={st.sectionHead}>
            <Text accessibilityRole="header" style={[st.section, { color: c.ink }]}>
              오늘 한 운동
            </Text>
            <Text style={[st.small, { color: c.muted, fontVariant: ['tabular-nums'] }]}>
              {data.planned != null && data.planned >= data.rows.length ? `${data.rows.length} / ${data.planned}개` : `${data.rows.length}개`}
            </Text>
          </View>
          <View style={[st.list, { backgroundColor: c.card, boxShadow: c.float }]}>
            {data.rows.map((r, i) => (
              <Press
                key={r.id}
                accessibilityRole="button"
                accessibilityHint="세트별 기록 보기"
                onPress={() => setDetail(r)}
                style={[st.exRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
              >
                <Text style={[st.bodyBold, { color: c.ink }]}>{r.title}</Text>
                <Text style={[st.small, { color: c.muted }]}>{rowLine(r, unit)}</Text>
              </Press>
            ))}
          </View>
        </View>

        {data.nutritionLine ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => leaveTo(data.nutritionLine!.href)}
            style={({ pressed }) => [st.nudge, { backgroundColor: pressed ? c.chip : c.card }]}
          >
            <View style={{ marginTop: 2 }}>
              <Icon name="utensils" size={17} color={c.link} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[st.small, { color: c.muted }]}>{data.nutritionLine.title}</Text>
              <Text style={[st.bodyBold, { color: c.ink }]}>{data.nutritionLine.text}</Text>
              {data.nutritionLine.example ? <Text style={[st.small, { color: c.muted }]}>{data.nutritionLine.example}</Text> : null}
            </View>
            <Icon name="chevron-right" size={16} color={c.muted} />
          </Pressable>
        ) : null}
      </ScrollView>

      {/* [완료] — 강도를 고르면 켜진다. 못 고르겠으면 위 닫기로 나간다 */}
      <View onLayout={dockGutter.onLayout} style={[st.foot, { paddingBottom: Math.max(16, inset.bottom), paddingRight: 16 + dockGutter.pad, backgroundColor: c.page }, READABLE]}>
        <SkyButton label="완료" onPress={close} disabled={needEffort && picked == null} busy={needEffort && picked != null} />
      </View>

      <Sheet fit open={detail != null} onClose={() => setDetail(null)} title={detail?.title ?? ''} description={detail ? metaLine(detail) : undefined} c={c}>
        {detail ? <SetTable row={detail} unit={unit} c={c} /> : null}
      </Sheet>
      <Sheet fit open={infoOpen} onClose={() => setInfoOpen(false)} title="강도는 이렇게 골라요" description={TRAINING_EFFORT_NOTE.rest} c={c}>
        <EffortGuide value={effort} c={c} />
      </Sheet>
    </View>
  );
}

const GOLD = '#fbbf24';

/** 오늘 강도 — 1~10 칸 한 줄, 밑에 두 칸씩 단계 이름. 고르기 전에는 카드 테두리가 하늘색이다 */
function EffortCard({
  value,
  error,
  onPick,
  onInfo,
  c,
}: {
  value: number | null;
  error: string | null;
  onPick: (n: number) => void;
  onInfo: () => void;
  c: Palette;
}) {
  const level = value != null ? trainingEffortLevel(value) : null;
  return (
    <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float, borderWidth: 1.5, borderColor: value == null ? SKY.mid : 'transparent' }]}>
      <View style={st.effortHead}>
        <Text style={[st.bodyBold, { color: c.ink, flexShrink: 1 }]}>오늘 얼마나 힘들었나요?</Text>
        <Press accessibilityRole="button" accessibilityLabel="강도 기준 보기" onPress={onInfo} hitSlop={10} style={st.infoBtn}>
          <Icon name="info" size={18} color={c.muted} />
        </Press>
        <View style={{ flex: 1 }} />
        <Text style={[st.effortNum, { color: value == null ? c.muted : c.ink }]} accessibilityLabel={value == null ? '아직 안 골랐어요' : `${value} / 10, ${level?.label ?? ''}`}>
          {value ?? '?'}
          <Text style={[st.body, { color: c.muted, fontWeight: '400' }]}>{` / 10${level ? ` · ${level.label}` : ''}`}</Text>
        </Text>
      </View>
      <View style={st.chips} accessibilityRole="radiogroup" accessibilityLabel="오늘 운동 강도">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
          const on = n === value;
          return (
            <Press
              key={n}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${n}, ${trainingEffortLevel(n)?.label ?? ''}`}
              onPress={() => !on && onPick(n)}
              style={[st.chip, { backgroundColor: on ? undefined : c.chip }, on && { boxShadow: `0 6px 14px -6px ${withAlpha(SKY.bottom, 0.8)}` }]}
            >
              {on ? <SkyFill radius={12} /> : null}
              <Text maxFontSizeMultiplier={1.3} style={[st.chipText, { color: on ? '#ffffff' : c.ink }]}>
                {n}
              </Text>
            </Press>
          );
        })}
      </View>
      <View style={st.chips} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {TRAINING_EFFORT_LEVELS.map((l) => (
          <Text key={l.label} maxFontSizeMultiplier={1.2} numberOfLines={1} style={[st.levelText, { color: level?.label === l.label ? c.ink : c.muted }]}>
            {l.label}
          </Text>
        ))}
      </View>
      {error ? <Text style={[st.small, { color: c.danger }]}>{error}</Text> : null}
    </View>
  );
}

/** ⓘ 기준표 — 다섯 단계, 지금 고른 단계에 표시 */
function EffortGuide({ value, c }: { value: number | null; c: Palette }) {
  const now = value != null ? trainingEffortLevel(value) : null;
  return (
    <View style={{ gap: 8 }}>
      {TRAINING_EFFORT_LEVELS.map((l) => {
        const on = now?.label === l.label;
        return (
          <View
            key={l.label}
            accessible
            accessibilityLabel={`${l.range}, ${l.label}${on ? ', 지금 고른 단계' : ''}. ${l.detail}`}
            style={[st.guideRow, { backgroundColor: on ? c.skyTint : c.chip, borderColor: on ? SKY.mid : 'transparent' }]}
          >
            <View style={[st.guideBadge, { backgroundColor: on ? undefined : c.card }]}>
              {on ? <SkyFill radius={10} /> : null}
              <Text style={[st.guideRange, { color: on ? '#ffffff' : c.ink }]}>{l.range.replace(/ /g, '')}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={[st.bodyBold, { color: c.ink }]}>
                {l.label}
                {on ? <Text style={[st.small, { color: c.link }]}> · 지금 고른 단계</Text> : null}
              </Text>
              <Text lineBreakStrategyIOS="hangul-word" style={[st.small, { color: c.muted }]}>
                {l.detail}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** 하늘 그라데이션 바탕 — 부모 칸을 꽉 채운다(고른 강도 칸 · 체크) */
function SkyFill({ radius }: { radius: number }) {
  const gid = `sky${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={SKY.top} />
            <Stop offset="1" stopColor={SKY.bottom} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gid})`} />
      </Svg>
    </View>
  );
}

/** 신기록 한 줄 — '30 → 35lb ▲5' · '10 → 12회 ▲2' · '0:40 → 1:05 ▲0:25'. 처음 세운 기록은 값만 */
function recordParts(kind: NewRecord['kind'], before: number | null | undefined, value: number, unit: WeightUnit) {
  const up = before != null && value > before;
  if (kind === 'weight') {
    return {
      from: before != null ? String(round1(toWeight(before, unit))) : null,
      to: formatWeight(value, unit) ?? `${value}kg`,
      up: up ? String(round1(toWeight(value - before, unit))) : null,
    };
  }
  if (kind === 'reps') return { from: before != null ? String(before) : null, to: `${value}회`, up: up ? String(value - before) : null };
  return { from: before != null ? formatSeconds(before) : null, to: formatSeconds(value), up: up ? formatSeconds(value - before) : null };
}

/** 운동 한 줄 — 세트가 다 같으면 '35lb × 10 · 3세트', 다르면 세트 수 · 최고 무게(또는 시간 · 횟수 합) */
function rowLine(r: Row, unit: WeightUnit): string {
  const sets = r.sets ?? [];
  const one = sets[0];
  if (one && sets.every((x) => x.weightKg === one.weightKg && x.reps === one.reps && x.holdSeconds === one.holdSeconds)) {
    const w = formatWeight(one.weightKg, unit);
    const amount = one.holdSeconds == null && one.reps != null ? (w ? String(one.reps) : `${one.reps}회`) : amountText(one, r);
    return [w ? `${w}${r.meta?.perHand ? ' (한 손)' : ''} × ${amount}` : amount, `${r.summary.setsDone}세트`].join(' · ');
  }
  return rowSummary(r, unit);
}

/**
 * 운동 한 줄 — 세트 수 · 최고 중량(또는 시간 · 횟수 합) · 그 운동의 볼륨. 최고 중량과 가장 많이 한 횟수는 서로 다른 세트일 수 있어
 * '50kg × 10회' 같은 한 세트로 묶지 않는다(실제 조합은 세트 표).
 */
function rowSummary(r: Row, unit: WeightUnit): string {
  const sets = r.sets ?? [];
  const parts = [`${r.summary.setsDone}세트`];
  const w = formatWeight(r.summary.weightKg, unit);
  if (w) parts.push(`최고 ${w}${r.meta?.perHand ? ' (한 손)' : ''}`);
  else if (r.meta?.isHold) {
    const best = Math.max(0, ...sets.map((x) => x.holdSeconds ?? 0));
    if (best > 0) parts.push(r.meta.inMinutes ? `최고 ${Math.round(best / 60)}분` : `최고 ${formatSeconds(best)}`);
  } else {
    const total = sets.reduce((n, x) => n + (x.reps ?? 0), 0);
    if (total > 0) parts.push(`총 ${total}회${r.meta?.perSide ? ' (좌우 각각)' : ''}`);
  }
  return parts.join(' · ');
}

function metaLine(r: Row): string | undefined {
  const m = r.meta;
  if (!m) return undefined;
  const out = [m.perHand ? '무게는 한 손 기준' : null, m.perSide ? '좌우 각각' : null, m.inMinutes ? '시간은 분' : null].filter(Boolean);
  return out.length ? out.join(' · ') : undefined;
}

/** 세트 표 — 원래 세트 번호 · 무게 · 횟수 또는 시간 · 여유. 읽기만 */
function SetTable({ row, unit, c }: { row: Row; unit: WeightUnit; c: Palette }) {
  const sets = [...(row.sets ?? [])].sort((a, b) => a.setNo - b.setNo);
  if (sets.length === 0) return <Text style={[st.body, { color: c.muted }]}>세트 기록을 읽지 못했어요.</Text>;
  return (
    <View style={{ gap: 0 }}>
      <View style={[st.tableRow, { borderBottomColor: c.line }]}>
        <Text style={[st.cellNo, st.small, { color: c.muted }]}>세트</Text>
        <Text style={[st.cell, st.small, { color: c.muted }]}>무게</Text>
        <Text style={[st.cell, st.small, { color: c.muted }]}>{row.meta?.isHold ? '시간' : '횟수'}</Text>
        <Text style={[st.cell, st.small, { color: c.muted }]}>여유</Text>
      </View>
      {sets.map((x) => (
        <View
          key={x.setNo}
          style={[st.tableRow, { borderBottomColor: c.line }]}
          accessible
          accessibilityLabel={`${x.setNo}번 세트, ${formatWeight(x.weightKg, unit) ?? '무게 없음'}, ${amountText(x, row)}, 여유 ${x.rir == null ? '안 답함' : x.rir >= 4 ? '4개 이상' : `${x.rir}개`}`}
        >
          <Text style={[st.cellNo, st.body, { color: c.ink }]}>{x.setNo}</Text>
          <Text style={[st.cell, st.body, { color: c.ink }]}>{formatWeight(x.weightKg, unit) ?? '—'}</Text>
          <Text style={[st.cell, st.body, { color: c.ink }]}>{amountText(x, row)}</Text>
          <Text style={[st.cell, st.body, { color: x.rir == null ? c.muted : c.ink }]}>{x.rir == null ? '—' : x.rir >= 4 ? '4+' : x.rir}</Text>
        </View>
      ))}
    </View>
  );
}

function amountText(x: { reps: number | null; holdSeconds: number | null }, row: Row): string {
  if (x.holdSeconds != null) return row.meta?.inMinutes ? `${Math.round(x.holdSeconds / 60)}분` : formatSeconds(x.holdSeconds);
  return x.reps != null ? `${x.reps}회` : '—';
}


/** 완료 체크 — 하늘 칸. 막 마치고 왔을 때 한 번(약 0.48초) 튀고, 동작 줄이기면 멈춘 모습. 내용 · 단추는 기다리지 않는다 */
function Stamp({ sessionId, play }: { sessionId: string; play: boolean }) {
  const reduced = useReducedMotion();
  const first = play && !stamped.has(sessionId);
  const scale = useSharedValue(first && !reduced ? 0.6 : 1);
  const turn = useSharedValue(first && !reduced ? -12 : 0);
  useEffect(() => {
    if (!first) return;
    stamped.add(sessionId);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (reduced) return;
    scale.set(withSequence(withTiming(1.08, { duration: 260 }), withSpring(1, { damping: 12, stiffness: 260 })));
    turn.set(withTiming(0, { duration: 480 }));
  }, [first, reduced, sessionId, scale, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }, { rotate: `${turn.get()}deg` }] }));
  return (
    <Animated.View style={[st.stamp, { boxShadow: `0 10px 22px -8px ${withAlpha(SKY.bottom, 0.8)}` }, style]} accessible accessibilityLabel="완료">
      <SkyFill radius={18} />
      <View>
        <Icon name="check" size={30} color="#ffffff" strokeWidth={3} />
      </View>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  bar: { paddingHorizontal: SPACE.side, paddingBottom: 4 },
  closeBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroTitle: TYPE.hero,
  stamp: { width: 60, height: 60, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  card: SURFACE.card,
  inset: SURFACE.inset,
  list: { borderRadius: SURFACE.card.borderRadius, paddingHorizontal: SPACE.pad },
  effortHead: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  infoBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  effortNum: { fontSize: 34, fontWeight: '800', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', gap: 4 },
  chip: { flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  levelText: { flex: 1, fontSize: 12, textAlign: 'center' },
  guideRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1.5, padding: 12 },
  guideBadge: { width: 52, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  guideRange: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  prHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  prBadge: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  prRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingTop: 8 },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  exRow: { minHeight: 64, paddingVertical: 12, justifyContent: 'center', gap: 2 },
  inlineBtn: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  nudge: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  foot: { paddingHorizontal: 16, paddingTop: 12, width: '100%', alignSelf: 'center' },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  tableRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth },
  cellNo: { width: 48 },
  cell: { flex: 1, fontVariant: ['tabular-nums'] },
  section: TYPE.section,
  body: TYPE.body,
  bodyBold: TYPE.card,
  small: TYPE.sub,
});
