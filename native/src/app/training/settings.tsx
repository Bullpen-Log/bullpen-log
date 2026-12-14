import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TrainingSetupAnswers, TrainingStepKey } from '@/lib/training/setup-answers';
import { Bar, LoadState, useLoad } from '~/community/parts';
import { READABLE } from '~/lib/layout';
import { SPACE, TYPE, usePalette } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useDockBottom } from '~/coach/dock-room';
import { guideAutoDisplay } from '~/workout/guide/auto-display';
import { outboxOwner, subscribeOutboxOwner } from '~/workout/outbox';
import { GUIDE_LABELS, GUIDE_MESSAGES } from '@/lib/workout/guide/copy';

/** 설정 목록은 현재 값을 보여 주고, 각 항목은 첫 설정과 같은 질문→요약→저장 흐름으로 고친다. */
type Loaded = { ok: true; initial: TrainingSetupAnswers; hasSetup: boolean; askHand: boolean } | { ok: false; to: string };

const ROWS: { key: TrainingStepKey; label: string; hint: string; icon: IconName }[] = [
  { key: 'level', label: '웨이트 경력', hint: '운동 난이도를 정할 때 참고해요', icon: 'dumbbell' },
  { key: 'workoutFreq', label: '주당 운동 횟수', hint: '기록이 쌓일 때까지 이 횟수를 기준으로 삼아요', icon: 'calendar-days' },
  { key: 'minutes', label: '기본 운동 시간', hint: '새 일정을 만들 때 먼저 제안해요', icon: 'clock-3' },
];
const HAND_ROW: (typeof ROWS)[number] = { key: 'hand', label: '던지는 손', hint: '암케어와 메카닉의 기준이 돼요', icon: 'pitcher' };

export default function TrainingSettingsScreen() {
  const c = usePalette();
  const { data, error, reload } = useLoad<Loaded>('training-setup.loadAppTrainingSetup');
  const inset = useSafeAreaInsets();
  const owner = useSyncExternalStore(subscribeOutboxOwner, outboxOwner);
  const dockPad = useDockBottom(inset.bottom + 32);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Bar back="트레이닝" title="트레이닝 설정" c={c} />
      <ScrollView contentContainerStyle={[st.content, { paddingBottom: dockPad }, READABLE]}>
        {/* 첫 운동 가이드 — 숨긴 가이드를 다시 보거나 자동 표시를 되살린다(FIRST-EXERCISE-GUIDE r1) */}
        <View style={[st.group, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
          {owner ? <GuideSwitch key={owner} account={owner} /> : null}
          <Press
            accessibilityRole="button"
            accessibilityLabel={GUIDE_LABELS.settingsRow}
            accessibilityHint={GUIDE_LABELS.settingsHint}
            onPress={() => router.push('/training/guides' as Href)}
            style={st.row}
          >
            <Icon name="book-open" size={17} color={c.link} />
            <View style={st.rowCopy}>
              <Text style={[st.rowLabel, { color: c.ink }]}>{GUIDE_LABELS.settingsRow}</Text>
              <Text style={[st.rowHint, { color: c.muted }]}>{GUIDE_LABELS.settingsHint}</Text>
            </View>
            <Icon name="chevron-right" size={16} color={c.muted} />
          </Press>
        </View>
        {data ? <Body initial={data.initial} askHand={data.askHand} /> : <LoadState error={error} onRetry={() => void reload()} c={c} />}
      </ScrollView>
    </View>
  );
}

function GuideSwitch({ account }: { account: string }) {
  const c = usePalette();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const writing = useRef(false);
  useEffect(() => {
    let live = true;
    void guideAutoDisplay.read(account).then((value) => {
      if (!live) return;
      setEnabled(value);
      setError(value === null);
    });
    return () => { live = false; };
  }, [account, retry]);

  const change = async (next: boolean) => {
    if (enabled === null || writing.current || outboxOwner() !== account) return;
    writing.current = true;
    setBusy(true);
    setError(false);
    setEnabled(next);
    const saved = await guideAutoDisplay.set(account, next);
    writing.current = false;
    if (!saved) {
      setEnabled(enabled);
      setError(true);
    }
    setBusy(false);
  };

  return (
    <View style={[st.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <Icon name="settings2" size={17} color={c.link} />
      <View style={st.rowCopy}>
        <Text style={[st.rowLabel, { color: c.ink }]}>{GUIDE_LABELS.autoDisplay}</Text>
        {enabled !== null ? <Text style={[st.rowHint, { color: c.muted }]}>{enabled ? GUIDE_LABELS.autoHint : GUIDE_LABELS.autoOffHint}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={[TYPE.sub, { color: c.danger }]}>{enabled === null ? GUIDE_MESSAGES.listFailed : GUIDE_MESSAGES.saveFailed}</Text> : null}
      </View>
      {enabled !== null ? (
        <Switch
          accessibilityLabel={GUIDE_LABELS.autoDisplay}
          accessibilityHint={enabled ? GUIDE_LABELS.autoHint : GUIDE_LABELS.autoOffHint}
          disabled={busy}
          value={enabled}
          onValueChange={(value) => void change(value)}
          trackColor={{ true: c.action }}
          hitSlop={7}
        />
      ) : error ? (
        <Press accessibilityRole="button" onPress={() => { setError(false); setRetry((n) => n + 1); }} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={[TYPE.card, { color: c.link }]}>{GUIDE_LABELS.retry}</Text>
        </Press>
      ) : <ActivityIndicator />}
    </View>
  );
}

function Body({ initial, askHand }: { initial: TrainingSetupAnswers; askHand: boolean }) {
  const c = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / Math.max(1, fontScale) < 310;
  const values: Record<string, string> = {
    level: initial.trainingLevel ?? '선택 전',
    workoutFreq: initial.baselineWorkoutFreq ?? '선택 전',
    minutes: initial.dailyWorkoutMinutes ? `${initial.dailyWorkoutMinutes}분` : '선택 전',
    hand: initial.throwingHand ?? '선택 전',
  };
  return (
    <>
      <View style={st.heading}>
        <Text style={[st.kicker, { color: c.link }]}>MY TRAINING BASE</Text>
        <Text accessibilityRole="header" style={[st.title, { color: c.ink }]}>내 운동 기준</Text>
        <Text style={[st.body, { color: c.muted }]}>새 운동 일정을 만들 때 이 설정을 반영해요.</Text>
      </View>
      <View style={[st.group, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
        {[...ROWS, ...(askHand ? [HAND_ROW] : [])].map((row, i) => (
          <Press
            key={row.key}
            accessibilityRole="button"
            accessibilityLabel={`${row.label}, ${values[row.key]}, 수정`}
            onPress={() => router.push({ pathname: '/setup/training', params: { edit: row.key } } as Href)}
            style={[st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
          >
            <Icon name={row.icon} size={17} color={c.link} />
            <View style={st.rowCopy}>
              <Text style={[st.rowLabel, { color: c.ink }]}>{row.label}</Text>
              <Text style={[st.rowHint, { color: c.muted }]}>{row.hint}</Text>
              {stacked ? <Text style={[st.value, { textAlign: 'left', color: c.link }]}>{values[row.key]}</Text> : null}
            </View>
            {!stacked ? <Text style={[st.value, { color: c.link }]}>{values[row.key]}</Text> : null}
            <Icon name="chevron-right" size={16} color={c.muted} />
          </Press>
        ))}
      </View>
      <View style={[st.note, { backgroundColor: c.skyTint }]}>
        <Icon name="info" size={17} color={c.link} />
        <Text style={[st.noteText, { color: c.ink }]}>이미 만든 오늘 일정은 그대로예요. 장비는 일정을 만들 때 선택해요.</Text>
      </View>
    </>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: SPACE.side, paddingTop: SPACE.pad, gap: SPACE.gap },
  heading: { gap: 5 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: TYPE.hero,
  body: TYPE.body,
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 17, paddingHorizontal: 15, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 70, paddingVertical: 12 },
  rowCopy: { flex: 1, gap: 3 },
  rowLabel: TYPE.card,
  rowHint: TYPE.sub,
  value: { fontSize: 14, fontWeight: '700', textAlign: 'right' },
  note: { borderRadius: 14, padding: 14, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  noteText: { flex: 1, fontSize: 13, lineHeight: 19 },
});
