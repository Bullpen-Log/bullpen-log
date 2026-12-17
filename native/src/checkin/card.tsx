import * as Haptics from 'expo-haptics';
import { Stack, router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { ARM_PAIN_LEVELS, CHECKIN_NOTE_MAX, MAX_CONDITION, MIN_CONDITION, PAIN_FORCED_CONDITION, SLEEP_QUALITY_LEVELS, armPainJointsToday } from '@/lib/checkin';
import { SPOT_DEFS, SPOT_GROUPS, partsFromSpots, spotId, spotOf, type BodySpots, type SpotGroupKey, type SpotLevel, type SpotPicture, type SpotSide } from '@/lib/body-spots';
import { shiftDateKey } from '@/lib/pitch-stats';
import { CONDITION_VISUAL_STAGES, conditionVisualStage } from '@/components/checkin-flow/condition-visual';
import type { CheckinFlowContext, CheckinPrefill } from '@/components/checkin-flow/types';
import { rpc } from '~/lib/rpc';
import { TYPE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { EntryBackdrop, EntryCardHead, EntryDatePill, EntryTabs, entryCard, entryDateText, useEntryCardFrame, useEntrySheetSkin } from '~/shell/entry-card';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { openWebAfter } from '~/shell/web-nav';
import { todayKey } from '~/videos/text';
import { ConditionPicture, SleepPicture } from './pictures';
import { checkinSaved } from './home-sync';

/**
 * 체크인 — 화면 가운데 뜨는 카드(2026-12-04 김민 확정 시안 2판). 웹 흐름(components/checkin-flow/flow.tsx)과 같은 답 · 같은 저장
 * (app/actions/checkin.ts saveAppCheckin 의 bodySpots 길 = 웹이 보내는 폼 칸 그대로).
 *   컨디션(+ 불편한 곳 스위치) → [불편한 곳(+ 팔 통증 정도)] → 잠 → 메모 → 저장 → 완료
 * 웹과 다른 것: 팔 통증 정도를 따로 묻지 않고 불편한 곳 박스 안에서(단계 하나 줄임), 진행 막대 대신 단계 탭.
 * ponytail: 적던 답을 폰에 남기지 않는다(웹은 localStorage 초안) — 네 칸짜리라 앱이 죽으면 다시 적는다. 필요해지면 pitch/entry-save 처럼.
 */

type Step = 'condition' | 'pain' | 'sleep' | 'memo';
type Answers = { condition: number | null; painOn: boolean; spots: BodySpots; armLevel: number | null; sleepQuality: number | null; note: string };

const EMPTY: Answers = { condition: null, painOn: false, spots: {}, armLevel: null, sleepQuality: null, note: '' };
const LABEL: Record<Step, string> = { condition: '컨디션', pain: '불편한 곳', sleep: '잠', memo: '메모' };
const fromPrefill = (p: CheckinPrefill): Answers => ({
  condition: p.condition,
  painOn: Object.keys(p.bodySpots).length > 0,
  spots: p.bodySpots,
  armLevel: p.armPainLevel,
  sleepQuality: p.sleepQuality,
  note: p.note ?? '',
});
/** 뻐근 · 통증 색 — 두 테마에서 같은 색(글자는 진하게, 대비 9:1 넘음) */
const LEVEL_TONE: Record<SpotLevel, { bg: string; fg: string; glow: string }> = {
  뻐근: { bg: '#fbbf24', fg: '#1b1203', glow: '#f59e0b' },
  통증: { bg: '#f87171', fg: '#2a0707', glow: '#e23a46' },
};

export function CheckinCard() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [today] = useState(todayKey);
  const [ctx, setCtx] = useState<CheckinFlowContext | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = () =>
    rpc<{ ok: true; ctx: CheckinFlowContext } | { ok: false; error: string }>('checkin.loadAppCheckin')
      .then((r) => (r.ok ? setCtx(r.ctx) : setLoadError(r.error)))
      .catch(() => setLoadError('불러오지 못했어요.'));
  useEffect(() => void load(), []);

  const existing = ctx?.recent.find((r) => r.date === today) ?? null;
  const yesterday = ctx?.recent.find((r) => r.date === shiftDateKey(today, -1)) ?? null;
  /* 답 = 처음 값(오늘 체크인이 있으면 그것) 위에 이 카드에서 고친 것 */
  const [edits, setEdits] = useState<Partial<Answers>>({});
  const a: Answers = { ...(existing ? fromPrefill(existing) : EMPTY), ...edits };
  const patch = (p: Partial<Answers>) => setEdits((cur) => ({ ...cur, ...p }));
  const dirty = Object.keys(edits).length > 0;

  const forced = a.condition != null && a.condition <= PAIN_FORCED_CONDITION;
  const [painSkipped, setPainSkipped] = useState(false);
  const painOn = (forced || a.painOn) && !painSkipped;
  const painJoints = armPainJointsToday(partsFromSpots(a.spots));
  const steps: Step[] = ['condition', ...(painOn ? (['pain'] as Step[]) : []), 'sleep', 'memo'];
  /* 지금 단계와 넘어온 쪽(1 다음 · -1 이전 — 들어오는 쪽 움직임) */
  const [view, setView] = useState<{ step: Step; dir: 1 | -1 }>({ step: 'condition', dir: 1 });
  const step = view.step;
  const idx = Math.max(0, steps.indexOf(step));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [saved, setSaved] = useState<false | 'new' | 'edit'>(false);

  const missingOf = (s: Step): string | null =>
    s === 'condition' && a.condition == null
      ? '오늘 컨디션을 골라 주세요'
      : s === 'pain' && Object.keys(a.spots).length === 0
        ? '불편한 곳을 고르거나 없어요를 눌러 주세요'
        : s === 'pain' && painJoints.length > 0 && a.armLevel == null
          ? '팔이 얼마나 아픈지 골라 주세요'
          : s === 'sleep' && a.sleepQuality == null
            ? '어젯밤 잠을 골라 주세요'
            : null;
  const go = (s: Step) => {
    setProblem(null);
    setView({ step: s, dir: steps.indexOf(s) >= idx ? 1 : -1 });
  };
  /* 앞 단계는 늘, 뒤 단계는 사이 단계를 다 채웠을 때만 — 못 채운 단계가 있으면 거기로 */
  const goTab = (i: number) => {
    if (busy) return;
    const target = steps[i];
    if (i <= idx) return go(target);
    const gap = steps.slice(idx, i).find((s) => missingOf(s));
    if (!gap) return go(target);
    go(gap);
    setProblem(missingOf(gap));
  };

  const save = async () => {
    setBusy(true);
    setProblem(null);
    const spots = painOn ? a.spots : {};
    try {
      const r = await rpc<{ error?: string; savedDate?: string } | undefined>('checkin.saveAppCheckin', {
        date: today,
        condition: a.condition,
        sleepQuality: a.sleepQuality,
        bodySpots: spots,
        armLevel: painOn && painJoints.length > 0 ? a.armLevel : null,
        note: a.note,
      });
      if (!r || r.error || r.savedDate !== today || a.condition == null) throw new Error(r?.error ?? '저장하지 못했어요. 다시 해 주세요.');
      checkinSaved(r.savedDate, a.condition, !existing);
      setSaved(existing ? 'edit' : 'new');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      /* 웹 틀(체크인 관문 · 종)이 오늘 체크인을 알게 */
      openWebAfter('#refresh');
    } catch (e) {
      setProblem(e instanceof Error && e.message ? e.message : '저장하지 못했어요. 다시 해 주세요.');
    } finally {
      setBusy(false);
    }
  };
  const next = () => {
    const miss = missingOf(step);
    if (miss) {
      setProblem(miss);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    if (step === 'memo') return void save();
    void Haptics.selectionAsync();
    go(steps[idx + 1]);
  };
  const back = () => {
    if (step === 'sleep' && painSkipped) {
      setPainSkipped(false);
      return go('pain');
    }
    if (idx > 0) go(steps[idx - 1]);
  };
  const skipPain = () => {
    patch({ painOn: false, spots: {}, armLevel: null });
    setPainSkipped(true);
    setProblem(null);
    setView({ step: 'sleep', dir: 1 });
  };

  const left = useRef(false);
  const leave = (to?: Href) => {
    if (left.current) return;
    left.current = true;
    if (to) router.replace(to);
    else router.back();
  };
  /* 닫기 — 안 저장하고 닫으면 웹처럼 '오늘 건너뛰기'(관문이 오늘은 다시 묻지 않게). 고친 게 있으면 한 번 묻는다 */
  const quit = () => {
    setConfirmExit(false);
    if (!existing) openWebAfter(`#checkin-skip=${today}`);
    leave();
  };
  const resume = () => setConfirmExit(false);
  const close = () => {
    if (busy) return;
    if (saved) return leave();
    if (!dirty) return quit();
    Keyboard.dismiss();
    setConfirmExit(true);
  };

  const { ready, pinned, narrow, restTop, keyboardOverlap, onRootLayout, onCardLayout } = useEntryCardFrame(inset);
  const skin = useEntrySheetSkin();
  const dateText = entryDateText(today);
  /* 채운 단계는 ✓ — 메모는 선택이라 저장 전엔 안 친다 */
  const tabs = steps.map((s, i) => ({ label: LABEL[s], done: s !== 'memo' && i !== idx && !missingOf(s) }));

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onRootLayout}>
      <Stack.Screen options={{ gestureEnabled: !dirty && !busy }} />
      <EntryBackdrop onPress={close} />
      {ready ? (
        <Animated.View
          entering={FadeIn.duration(180)}
          accessibilityViewIsModal
          onLayout={onCardLayout}
          style={[entryCard.sheet, skin, { top: restTop, bottom: restTop, paddingBottom: 14 + keyboardOverlap }]}
        >
          <EntryCardHead c={c} title="체크인" onClose={close} disabled={busy} />
          {!pinned ? <EntryDatePill c={c} text={dateText} label={`${dateText} 체크인`} /> : null}
          {!pinned && ctx && !saved ? <EntryTabs c={c} tabs={tabs} current={idx} narrow={narrow} onGo={goTab} /> : null}
          <View style={[st.panel, { backgroundColor: c.card }]}>
            <ScrollView
              key={saved ? 'done' : step}
              keyboardShouldPersistTaps="handled"
              style={st.scroll}
              alwaysBounceVertical={false}
              contentContainerStyle={st.panelContent}
            >
              {saved ? (
                <Done c={c} a={{ ...a, spots: painOn ? a.spots : {} }} today={today} days={ctx?.streakDays ?? []} edit={saved === 'edit'} armPain={painOn && painJoints.length > 0} />
              ) : !ctx ? (
                <View style={st.loading}>
                  {loadError ? (
                    <>
                      <Text style={[TYPE.body, { color: c.ink }]}>{loadError}</Text>
                      <ActionButton label="다시 시도" onPress={() => (setLoadError(null), void load())} />
                    </>
                  ) : (
                    <ActivityIndicator color={c.muted} />
                  )}
                </View>
              ) : (
                <Animated.View key={step} entering={(view.dir > 0 ? FadeInRight : FadeInLeft).duration(200).withInitialValues({ opacity: 0, transform: [{ translateX: 12 * view.dir }] })} pointerEvents={busy ? 'none' : 'auto'} style={st.section}>
                  {step === 'condition' ? (
                    <ConditionStep
                      c={c}
                      value={a.condition}
                      onChange={(condition) => (setProblem(null), setPainSkipped(false), patch({ condition }))}
                      painOn={forced || a.painOn}
                      forced={forced}
                      onPain={(on) => (setPainSkipped(false), patch({ painOn: on }))}
                      yesterday={yesterday?.condition ?? null}
                      usual={ctx.usualCondition}
                    />
                  ) : step === 'pain' ? (
                    <PainStep
                      c={c}
                      spots={a.spots}
                      onSpots={(spots) => (setProblem(null), patch({ spots }))}
                      side={ctx.throwingSide}
                      armLevel={painJoints.length > 0 ? a.armLevel : null}
                      askArm={painJoints.length > 0}
                      onArm={(armLevel) => (setProblem(null), patch({ armLevel }))}
                      onNone={skipPain}
                    />
                  ) : step === 'sleep' ? (
                    <SleepStep c={c} value={a.sleepQuality} onChange={(sleepQuality) => (setProblem(null), patch({ sleepQuality }))} yesterday={yesterday?.sleepQuality ?? null} />
                  ) : (
                    <MemoStep c={c} a={{ ...a, spots: painOn ? a.spots : {} }} onNote={(note) => patch({ note })} />
                  )}
                </Animated.View>
              )}
            </ScrollView>
          </View>
          {problem && !saved ? (
            <Text accessibilityRole="alert" style={[TYPE.body, st.problem, { color: c.danger }]}>
              {problem}
            </Text>
          ) : null}
          {ctx ? (
            <View style={[entryCard.foot, st.footer]}>
              {saved ? (
                <>
                  {painOn && painJoints.length > 0 ? (
                    <ActionButton label="암케어 보기" tone="secondary" onPress={() => leave('/training-armcare' as Href)} style={st.secondary} />
                  ) : null}
                  <ActionButton label="닫기" onPress={() => leave()} style={st.primary} />
                </>
              ) : (
                <>
                  {idx > 0 ? <ActionButton label="이전" icon="chevron-left" tone="secondary" onPress={back} disabled={busy} style={st.secondary} /> : null}
                  <ActionButton label={step === 'memo' ? '저장' : '다음'} icon={step === 'memo' ? undefined : 'arrow-right'} onPress={next} disabled={busy} busy={busy} style={st.primary} />
                </>
              )}
            </View>
          ) : null}
        </Animated.View>
      ) : null}
      <Modal visible={confirmExit} transparent animationType="fade" onRequestClose={resume}>
        <View style={st.confirmLayer} accessibilityViewIsModal onAccessibilityEscape={resume}>
          <Pressable accessible={false} onPress={resume} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(2,5,12,0.56)' }]} />
          <View style={[st.confirm, skin]}>
            <Text accessibilityRole="header" style={[TYPE.heading, { fontSize: 19, color: c.ink, textAlign: 'center' }]}>저장하지 않고 나갈까요?</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <ActionButton label="나가기" tone="secondary" onPress={quit} style={{ flex: 1, paddingHorizontal: 6 }} />
              <ActionButton label="계속 작성" onPress={resume} style={{ flex: 1, paddingHorizontal: 6 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function SectionHead({ c, title, right }: { c: Palette; title: string; right?: ReactNode }) {
  return (
    <View style={st.sectionHead}>
      <Text accessibilityRole="header" style={[TYPE.heading, st.sectionTitle, { color: c.ink }]}>{title}</Text>
      {right}
    </View>
  );
}

/** 칸 위 오른쪽 작은 칩('어제 7') */
function Pill({ c, text }: { c: Palette; text: string }) {
  return (
    <View style={[st.pill, { backgroundColor: withAlpha(c.ink, 0.06) }]}>
      <Text style={[TYPE.sub, { color: c.muted }]}>{text}</Text>
    </View>
  );
}

/**
 * 가로로 밀어 고르는 막대 — 누른 자리 값으로 바로 고른다(웹 rangePointer 와 같다). 안 고르면 손잡이를 숨긴다(미리 고르지 않음, 2026-10-18).
 * 밑 글은 칸마다 하나(컨디션은 다섯 단계라 두 칸에 하나). 화면 읽기는 adjustable(위아래로 쓸어 하나씩).
 */
function ScoreSlider({
  c,
  min,
  max,
  value,
  labels,
  labelIndex,
  a11yLabel,
  valueText,
  onChange,
}: {
  c: Palette;
  min: number;
  max: number;
  value: number | null;
  labels: readonly string[];
  labelIndex: number | null;
  a11yLabel: string;
  valueText: string;
  onChange: (v: number) => void;
}) {
  const [w, setW] = useState(0);
  const pick = (x: number) => {
    if (w <= KNOB) return;
    const f = Math.min(1, Math.max(0, (x - KNOB / 2) / (w - KNOB)));
    const v = Math.round(min + f * (max - min));
    if (v === value) return;
    void Haptics.selectionAsync();
    onChange(v);
  };
  const frac = value == null ? 0 : (value - min) / (max - min);
  return (
    <View style={{ gap: 10 }}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={a11yLabel}
        accessibilityValue={{ text: valueText }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const cur = value ?? Math.round((min + max) / 2);
          onChange(Math.min(max, Math.max(min, cur + (e.nativeEvent.actionName === 'increment' ? 1 : -1))));
        }}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
        onResponderMove={(e) => pick(e.nativeEvent.locationX)}
        style={st.slider}
      >
        <View pointerEvents="none" style={[st.track, { backgroundColor: withAlpha(c.ink, 0.12) }]}>
          {value != null ? <View style={[st.fill, { width: `${frac * 100}%`, backgroundColor: c.action }]} /> : null}
        </View>
        {value != null ? <View pointerEvents="none" style={[st.knob, { left: frac * Math.max(0, w - KNOB) }]} /> : null}
      </View>
      <View style={st.ticks} pointerEvents="none">
        {labels.map((l, i) => (
          <Text key={l} lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { flex: 1, textAlign: 'center', fontSize: 12, color: i === labelIndex ? c.link : c.muted, fontWeight: i === labelIndex ? '700' : '400' }]}>
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

function ConditionStep({
  c,
  value,
  onChange,
  painOn,
  forced,
  onPain,
  yesterday,
  usual,
}: {
  c: Palette;
  value: number | null;
  onChange: (v: number) => void;
  painOn: boolean;
  forced: boolean;
  onPain: (on: boolean) => void;
  yesterday: number | null;
  usual: number | null;
}) {
  const stage = value == null ? null : conditionVisualStage(value);
  const tone = value == null ? c.muted : stage!.key === 'very-low' || stage!.key === 'low' ? c.warn : stage!.key === 'normal' ? c.ink : c.link;
  const ref = [yesterday != null ? `어제 ${yesterday}` : null, usual != null ? `평소 ${usual}` : null].filter(Boolean).join(' · ');
  return (
    <>
      <SectionHead c={c} title="오늘 컨디션" right={ref ? <Pill c={c} text={ref} /> : null} />
      <View style={st.fig}>
        <View style={[st.picture, { backgroundColor: c.page }]}>
          <ConditionPicture score={value} color={tone} style={st.conditionPicture} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[st.big, { color: tone }]}>
            {value ?? '—'}
            <Text style={[TYPE.unit, { color: c.muted, fontSize: 17 }]}> /10</Text>
          </Text>
          {stage ? <Text style={[TYPE.button, { color: tone, marginTop: 4 }]}>{stage.label}</Text> : null}
        </View>
      </View>
      <ScoreSlider
        c={c}
        min={MIN_CONDITION}
        max={MAX_CONDITION}
        value={value}
        labels={CONDITION_VISUAL_STAGES.map((s) => s.shortLabel)}
        labelIndex={stage ? CONDITION_VISUAL_STAGES.findIndex((s) => s.key === stage.key) : null}
        a11yLabel="오늘 컨디션"
        valueText={value == null ? '아직 안 고름' : `${value}점, ${stage!.label}`}
        onChange={onChange}
      />
      <View style={[st.toggle, { borderTopColor: c.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>몸에 불편한 곳이 있어요</Text>
          {forced ? <Text style={[TYPE.sub, { color: c.muted }]}>컨디션이 낮은 날은 확인해요</Text> : null}
        </View>
        <Switch accessibilityLabel="몸에 불편한 곳이 있어요" value={painOn} disabled={forced} onValueChange={onPain} trackColor={{ true: c.ok }} />
      </View>
    </>
  );
}

const ART: Record<SpotPicture, number> = {
  front: require('../../assets/checkin-body/front.jpg'),
  back: require('../../assets/checkin-body/back.jpg'),
  'arm-inner': require('../../assets/checkin-body/arm-inner.jpg'),
  'arm-outer': require('../../assets/checkin-body/arm-outer.jpg'),
  'arm-back': require('../../assets/checkin-body/arm-back.jpg'),
  'legs-front': require('../../assets/checkin-body/legs-front.jpg'),
  'legs-back': require('../../assets/checkin-body/legs-back.jpg'),
};
const PIC_W = 128;
const PIC_H = 176;
/** 그림을 이만큼 키워 지금 자리를 가운데로 — 640 그림의 한 부분만 보인다 */
const PIC_ZOOM = 300;

/**
 * 불편한 곳 — 오른쪽 · 왼쪽(처음엔 던지는 팔), 큰 부위 넷, 그 부위 자리마다 뻐근 · 통증(웹 body-spot-picker 와 같은 자리 · 같은 값).
 * 그림은 누른(또는 고른) 자리를 가운데로 키워 보이고 고른 자리에 번짐을 얹는다. 어깨 · 팔꿈치가 통증이면 밑에서 정도까지.
 */
function PainStep({
  c,
  spots,
  onSpots,
  side: throwingSide,
  armLevel,
  askArm,
  onArm,
  onNone,
}: {
  c: Palette;
  spots: BodySpots;
  onSpots: (s: BodySpots) => void;
  side: SpotSide;
  armLevel: number | null;
  askArm: boolean;
  onArm: (l: number) => void;
  onNone: () => void;
}) {
  const first = Object.keys(spots).map(spotOf).find((s) => s != null);
  const [side, setSide] = useState<SpotSide>(first?.side ?? throwingSide);
  const [group, setGroup] = useState<SpotGroupKey>(first?.def.group ?? 'shoulder');
  const defs = SPOT_DEFS.filter((d) => d.group === group);
  const [focusKey, setFocusKey] = useState<string | null>(first?.def.key ?? null);
  const focus = defs.find((d) => d.key === focusKey) ?? defs.find((d) => spots[spotId(side, d.key)]) ?? defs[0];
  const set = (key: string, level: SpotLevel) => {
    const id = spotId(side, key);
    const next = { ...spots };
    if (next[id] === level) delete next[id];
    else next[id] = level;
    void Haptics.selectionAsync();
    setFocusKey(key);
    onSpots(next);
  };
  const countOf = (g: SpotGroupKey) => Object.keys(spots).filter((id) => spotOf(id)?.def.group === g);
  const mx = (x: number) => (side === 'L' ? 100 - x : x);
  const { width, fontScale } = useWindowDimensions();
  // 작은 화면에서도 부위 이름과 두 선택지가 들어가도록 그림을 초점 기준으로 잘라낸다.
  const picWidth = Math.min(PIC_W, Math.max(80, width - 220 - 48 * fontScale));
  const left = Math.min(0, Math.max(picWidth - PIC_ZOOM, picWidth / 2 - (mx(focus.x) / 100) * PIC_ZOOM));
  const topOff = Math.min(0, Math.max(PIC_H - PIC_ZOOM, PIC_H / 2 - (focus.y / 100) * PIC_ZOOM));
  const glows = defs.filter((d) => d.picture === focus.picture && (spots[spotId(side, d.key)] || d.key === focus.key));
  return (
    <>
      <SectionHead
        c={c}
        title="어디가 불편해요?"
        right={
          <Press accessibilityRole="button" accessibilityLabel="불편한 곳 없어요" onPress={onNone} style={st.textBtn}>
            <Text style={[TYPE.buttonCompact, { color: c.link }]}>없어요</Text>
          </Press>
        }
      />
      <View accessibilityRole="radiogroup" style={[st.seg, { backgroundColor: withAlpha(c.ink, 0.06) }]}>
        {(['R', 'L'] as const).map((s) => (
          <Press key={s} accessibilityRole="radio" accessibilityState={{ selected: side === s }} onPress={() => setSide(s)} style={[st.segBtn, side === s && { backgroundColor: c.raised }]}>
            <Text style={[TYPE.buttonCompact, { color: side === s ? c.ink : c.muted }]}>{s === 'R' ? '오른쪽' : '왼쪽'}</Text>
            {s === throwingSide ? <Text style={[TYPE.sub, { fontSize: 11, color: c.muted }]}>던지는 팔</Text> : null}
          </Press>
        ))}
      </View>
      <View style={st.groups}>
        {SPOT_GROUPS.map((g) => {
          const on = g.key === group;
          const picked = countOf(g.key);
          const red = picked.some((id) => spots[id] === '통증');
          return (
            <Press
              key={g.key}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${g.label}${picked.length ? `, ${picked.length}곳 고름` : ''}`}
              onPress={() => (setGroup(g.key), setFocusKey(null))}
              style={[st.group, { backgroundColor: on ? c.ink : withAlpha(c.ink, 0.06) }]}
            >
              <Text style={[TYPE.buttonCompact, { color: on ? c.page : c.ink }]}>{g.label}</Text>
              {picked.length ? (
                <View style={[st.badge, { backgroundColor: red ? LEVEL_TONE.통증.bg : LEVEL_TONE.뻐근.bg }]}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: red ? LEVEL_TONE.통증.fg : LEVEL_TONE.뻐근.fg }}>{picked.length}</Text>
                </View>
              ) : null}
            </Press>
          );
        })}
      </View>
      <View style={st.spotWrap}>
        <View accessible={false} style={[st.pic, { width: picWidth }]}>
          <View style={{ position: 'absolute', left, top: topOff, width: PIC_ZOOM, height: PIC_ZOOM }}>
            <Image source={ART[focus.picture]} style={{ width: PIC_ZOOM, height: PIC_ZOOM, transform: side === 'L' ? [{ scaleX: -1 }] : undefined }} resizeMode="cover" />
            <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100">
              <Defs>
                {(['뻐근', '통증'] as const).map((lv) => (
                  <RadialGradient key={lv} id={`g${lv === '통증' ? 'r' : 'a'}`} cx="50%" cy="50%" r="50%">
                    <Stop offset="0.45" stopColor={LEVEL_TONE[lv].glow} stopOpacity={0.72} />
                    <Stop offset="0.66" stopColor={LEVEL_TONE[lv].glow} stopOpacity={0.32} />
                    <Stop offset="1" stopColor={LEVEL_TONE[lv].glow} stopOpacity={0} />
                  </RadialGradient>
                ))}
              </Defs>
              {glows.map((d) => {
                const lv = spots[spotId(side, d.key)];
                return <Circle key={d.key} cx={mx(d.x)} cy={d.y} r={9} fill={`url(#g${lv === '뻐근' ? 'a' : 'r'})`} opacity={lv ? 1 : 0.45} />;
              })}
            </Svg>
          </View>
        </View>
        <View style={{ flex: 1 }}>
          {defs.map((d) => {
            const lv = spots[spotId(side, d.key)];
            return (
              <View key={d.key} style={[st.spot, lv && { backgroundColor: withAlpha(LEVEL_TONE[lv].glow, 0.12) }, d.key === focus.key && !lv && { backgroundColor: withAlpha(c.ink, 0.05) }]}>
                <Press accessibilityRole="button" accessibilityLabel={`${side === 'R' ? '오른쪽' : '왼쪽'} ${d.label}${lv ? `, ${lv}` : ''}`} onPress={() => setFocusKey(d.key)} style={st.spotName}>
                  <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { fontSize: 15, color: lv ? c.ink : c.muted, fontWeight: lv ? '600' : '400' }]}>
                    {d.chip}
                  </Text>
                </Press>
                {(['뻐근', '통증'] as const).map((level) => {
                  const on = lv === level;
                  return (
                    <Press
                      key={level}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${d.label} ${level}`}
                      hitSlop={{ top: 6, bottom: 6 }}
                      onPress={() => set(d.key, level)}
                      style={[st.lv, { backgroundColor: on ? LEVEL_TONE[level].bg : withAlpha(c.ink, 0.06) }]}
                    >
                      <Text style={[TYPE.sub, { fontSize: 13, fontWeight: '600', color: on ? LEVEL_TONE[level].fg : c.muted }]}>{level}</Text>
                    </Press>
                  );
                })}
              </View>
            );
          })}
        </View>
      </View>
      {askArm ? (
        <View style={[st.arm, { borderTopColor: c.line }]}>
          <Text accessibilityRole="header" style={[TYPE.body, { color: c.ink, fontWeight: '700' }]}>
            팔은 얼마나 아파요?
          </Text>
          <View style={st.armRow}>
            {ARM_PAIN_LEVELS.map((l) => {
              const on = armLevel === l.value;
              return (
                <Press
                  key={l.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => (void Haptics.selectionAsync(), onArm(l.value))}
                  style={[st.armBtn, { backgroundColor: on ? c.skyTint : withAlpha(c.ink, 0.06), borderColor: on ? c.sky : 'transparent' }]}
                >
                  <Text style={[TYPE.sub, { fontSize: 13, textAlign: 'center', fontWeight: '600', color: on ? c.ink : c.muted }]}>{l.label.replace(' · ', '\n')}</Text>
                </Press>
              );
            })}
          </View>
        </View>
      ) : null}
    </>
  );
}

function SleepStep({ c, value, onChange, yesterday }: { c: Palette; value: number | null; onChange: (v: number) => void; yesterday: number | null }) {
  const word = value == null ? null : SLEEP_QUALITY_LEVELS[value - 1];
  return (
    <>
      <SectionHead c={c} title="어젯밤 잠" right={yesterday != null ? <Pill c={c} text={`어제 ${SLEEP_QUALITY_LEVELS[yesterday - 1]}`} /> : null} />
      <View style={st.fig}>
        <View style={[st.picture, { backgroundColor: c.page }]}>
          <SleepPicture quality={value ?? 3} color={c.sky} style={st.sleepPicture} />
        </View>
        <Text style={[st.big2, { color: value == null ? c.muted : c.link }]}>{word ?? '—'}</Text>
      </View>
      <ScoreSlider
        c={c}
        min={1}
        max={SLEEP_QUALITY_LEVELS.length}
        value={value}
        labels={SLEEP_QUALITY_LEVELS}
        labelIndex={value == null ? null : value - 1}
        a11yLabel="어젯밤 수면의 질"
        valueText={word ?? '아직 안 고름'}
        onChange={onChange}
      />
    </>
  );
}

/** 고른 것 한 줄 칩 — 메모 · 완료가 같이 쓴다 */
function summaryChips(a: Answers): { text: string; warn: boolean }[] {
  const spots = Object.entries(a.spots).flatMap(([id, lv]) => {
    const s = spotOf(id);
    return s ? [{ text: `${s.def.label} · ${lv}`, warn: lv === '통증' }] : [];
  });
  return [
    { text: `컨디션 ${a.condition ?? '—'}`, warn: false },
    { text: `잠 ${a.sleepQuality == null ? '—' : SLEEP_QUALITY_LEVELS[a.sleepQuality - 1]}`, warn: false },
    ...(spots.length > 2 ? [{ text: `불편한 곳 ${spots.length}곳`, warn: spots.some((s) => s.warn) }] : spots),
  ];
}

function MemoStep({ c, a, onNote }: { c: Palette; a: Answers; onNote: (s: string) => void }) {
  return (
    <>
      <SectionHead c={c} title="메모" right={<Text style={[TYPE.sub, { color: c.muted }]}>선택</Text>} />
      <View style={st.chips}>
        {summaryChips(a).map((s) => (
          <View key={s.text} style={[st.chip, { backgroundColor: s.warn ? c.dangerBg : c.skyTint }]}>
            <Text style={[TYPE.sub, { fontWeight: '600', color: s.warn ? c.danger : c.link }]}>{s.text}</Text>
          </View>
        ))}
      </View>
      <View>
        <TextInput
          accessibilityLabel="메모"
          value={a.note}
          onChangeText={(t) => onNote(t.slice(0, CHECKIN_NOTE_MAX))}
          maxLength={CHECKIN_NOTE_MAX}
          multiline
          placeholder="예) 어제 롱토스 뒤 어깨 뒤가 당겼다"
          placeholderTextColor={withAlpha(c.muted, 0.7)}
          style={[st.memo, { backgroundColor: c.page, borderColor: c.line, color: c.ink }]}
        />
        <Text style={[TYPE.sub, st.count, { color: c.muted }]}>
          {a.note.length} / {CHECKIN_NOTE_MAX}
        </Text>
      </View>
    </>
  );
}

const DAY = ['일', '월', '화', '수', '목', '금', '토'];

/** 완료 — 체크, 고른 것 한 줄, 지난 이레, 가만히도 아픈 날(팔 통증 3)은 쉬라는 카드. 팔이 아프면 암케어로 가는 단추 */
function Done({
  c,
  a,
  today,
  days,
  edit,
  armPain,
}: {
  c: Palette;
  a: Answers;
  today: string;
  days: string[];
  edit: boolean;
  armPain: boolean;
}) {
  const have = new Set([...days, today]);
  const week = Array.from({ length: 7 }, (_, i) => shiftDateKey(today, i - 6));
  let streak = 0;
  for (let d = today; have.has(d); d = shiftDateKey(d, -1)) streak++;
  return (
    <View style={st.section}>
      <SectionHead c={c} title={edit ? '고쳤어요' : '체크인했어요'} right={
        <View style={[st.ok, { backgroundColor: c.skyTint }]}>
          <Icon name="check" size={20} color={c.link} />
        </View>
      } />
      <Text style={[TYPE.body, { color: c.muted }]}>{summaryChips(a).map((s) => s.text.replace(' · ', ' ')).join(' · ')}</Text>
      <View accessible accessibilityLabel={`${streak}일째 체크인`} style={[st.week, { backgroundColor: c.page }]}>
        {week.map((d) => {
          const on = have.has(d);
          const isToday = d === today;
          return (
            <View key={d} style={[st.day, isToday && { backgroundColor: c.skyTint }]}>
              <Text style={[TYPE.sub, { fontSize: 12, color: c.muted }]}>{DAY[new Date(`${d}T00:00:00Z`).getUTCDay()]}</Text>
              <Text style={[TYPE.body, { fontWeight: '700', color: isToday ? c.ink : c.muted }]}>{Number(d.slice(8))}</Text>
              {on ? <Icon name="check" size={12} color={c.link} /> : <View style={{ height: 12 }} />}
            </View>
          );
        })}
      </View>
      {a.armLevel === 3 && armPain ? (
        <View style={[st.rest, { backgroundColor: c.warnBg, borderColor: c.warnLine }]}>
          <Text style={[TYPE.body, { color: c.warn, fontWeight: '700' }]}>오늘은 던지지 말고 쉬어요</Text>
          <Text style={[TYPE.sub, { color: c.ink }]}>가만히 있어도 아픈 날이에요. 암케어만 하고, 며칠 이어지면 진료를 받아요.</Text>
        </View>
      ) : null}
    </View>
  );
}

const KNOB = 26;
const st = StyleSheet.create({
  confirmLayer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  confirm: { width: '100%', maxWidth: 340, borderRadius: 26, padding: 16, paddingTop: 26, gap: 24 },
  loading: { minHeight: 200, alignItems: 'center', justifyContent: 'center', gap: 12 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  panel: { flex: 1, minHeight: 0, borderRadius: 24, overflow: 'hidden' },
  scroll: { flex: 1 },
  panelContent: { padding: 16 },
  section: { gap: 16 },
  sectionHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', columnGap: 8, minHeight: 44 },
  sectionTitle: { flexShrink: 1, paddingVertical: 4, fontSize: 22 },
  footer: { alignItems: 'stretch' },
  primary: { flex: 1 },
  secondary: { maxWidth: '45%', paddingHorizontal: 12 },
  problem: { textAlign: 'center', marginTop: 8 },
  fig: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  big: { fontSize: 48, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  big2: { flex: 1, fontSize: 26, fontWeight: '800', letterSpacing: -0.8 },
  picture: { width: 108, height: 104, alignItems: 'center', justifyContent: 'center', borderRadius: 16, overflow: 'hidden' },
  conditionPicture: { width: 68, height: 96 },
  sleepPicture: { width: 96, height: 76 },
  slider: { height: 44, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, marginHorizontal: KNOB / 2, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  knob: { position: 'absolute', width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,0.35)' },
  ticks: { flexDirection: 'row' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  textBtn: { minHeight: 44, justifyContent: 'center', paddingLeft: 10 },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3, gap: 3 },
  segBtn: { flex: 1, minHeight: 40, borderRadius: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  groups: { flexDirection: 'row', gap: 6 },
  group: { flex: 1, minHeight: 44, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  spotWrap: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  pic: { height: PIC_H, borderRadius: 16, overflow: 'hidden', backgroundColor: '#eef0f4' },
  spot: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, borderRadius: 10, paddingRight: 4 },
  spotName: { flex: 1, minHeight: 44, justifyContent: 'center', paddingLeft: 10 },
  lv: { minWidth: 48, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  arm: { gap: 10, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  armRow: { flexDirection: 'row', gap: 6 },
  armBtn: { flex: 1, minHeight: 52, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  memo: { minHeight: 120, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, textAlignVertical: 'top' },
  count: { alignSelf: 'flex-end', marginTop: 6, fontSize: 12, fontVariant: ['tabular-nums'] },
  ok: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row', gap: 3, padding: 8, borderRadius: 18 },
  day: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 4, borderRadius: 12 },
  rest: { gap: 4, borderRadius: 16, borderWidth: 1, padding: 14 },
});
