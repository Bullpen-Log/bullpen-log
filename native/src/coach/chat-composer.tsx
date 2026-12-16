import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { AccessibilityInfo, ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputInstance, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useAppCoachLocale } from '~/lib/app-language';
import { RADIUS, TYPE, useTheme, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { COMPOSER_MAX, GLOW, boundComposerText, composerGlow, composerLimitOf, sendButtonState } from './chat-follow';
import { DM, pillRadius } from './chat-edges';
import { uxCopy } from './i18n-ux';
import { useQuietSurface } from './chat-empty';
import { coachCopy } from './i18n';

/** 입력 알약 — 기본 글씨 44pt(COACH-DM-1212, 예전 52)로 시작해 약 116pt 까지 자라고, 넘으면 면 안에서 굴린다. 끝 반지름은 22 를 넘지 않는다 */
const MIN_H = DM.pillMin;
/** 읽기 폭 — 넓은 화면에서도 답 · 입력은 약 660pt 안(sinker-coach-chat-design 치수와 색) */
export const READ_MAX = DM.readMax;

/**
 * 코치 대화 입력부(2026-12-08 대화 화면 다시 그리기) — 한 장의 떠 있는 면 안에 글과 보내기 화살표. 보낼 수 있을 때만 행동 색,
 * 보내는 중(돌개) · 못 보냄(흐린 칩 색)은 따로 보인다. 쓰던 글 · 500자 · 한글 조합 · 커서는 부르는 쪽 저장소(coach/thread-store.ts) 그대로.
 * 입력에 초점이 있으면 옅은 하늘 테두리.
 */
export function ChatComposer({
  c,
  inputRef,
  value,
  onChange,
  placeholder,
  onSend,
  wallpaper,
  busy,
  blocked,
  notice,
  usage,
  accessory,
  inputMaxH,
  inputPad,
  notesMaxH,
  onMetrics,
  onFocusChange,
}: {
  c: Palette;
  inputRef: Ref<TextInputInstance>;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  onSend: () => void;
  wallpaper?: { label: string; open: () => void };
  busy: boolean;
  /** 확인되지 않은 기록 · 막힘 — 보내기를 막는다 */
  blocked: boolean;
  /** 막힘 · 실패 알림(빨강) */
  notice: string | null;
  /** 남은 마디 알림(주의 색) */
  usage: string | null;
  /** 알약 위에 쌓을 덧붙임(붙인 자료 칩) — 알림 · 한도와 같은 쌓임 안 */
  accessory?: ReactNode;
  inputMaxH: number;
  /** 글 위아래 여백 — 낮은 창 · 큰 글씨에서 한 줄이 잘리지 않게 줄어든다(composerFit) */
  inputPad: number;
  notesMaxH: number;
  /** 잰 알약 높이 · 덧붙임 자연 높이(COACH-DM-1212 — 목록의 가려진 몫 · 쉬는 자리) */
  onMetrics?: (m: { pillH: number; accessoriesH: number }) => void;
  /** 입력 초점 — 대화 뒤 빛(ComposerGlow)이 따라 밝아진다 */
  onFocusChange?: (focused: boolean) => void;
}) {
  const [focused, setFocusedState] = useState(false);
  const setFocused = (f: boolean) => {
    setFocusedState(f);
    onFocusChange?.(f);
  };
  const [pillH, setPillH] = useState<number>(MIN_H);
  const [stackH, setStackH] = useState(0);
  /* 방금 붙인 글이 한도에서 잘렸는가 — 500자 밑으로 끝나도(이모지 등) 안내한다. 다음 입력에서 걷힌다 */
  const [clipped, setClipped] = useState(false);
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const u = uxCopy(locale);
  /* 500자 한도(C34) — 450자부터 남은 양, 500자면 더 붙인 글이 들어가지 않았다는 안내(붙여넣기가 말없이 잘리던 것). 입력칸의 한도 · 선택 · 자판은 그대로 */
  const limit = composerLimitOf(value.length);
  const full = limit?.kind === 'full' || clipped ? u.composerFull : null;
  useEffect(() => {
    if (full) AccessibilityInfo.announceForAccessibility(full);
  }, [full]);
  /* 보내기 막힘 · 실패 안내를 화면 읽기에도 — iOS VoiceOver 는 liveRegion 을 읽지 않는다(UX-135 8) */
  useEffect(() => {
    if (notice) AccessibilityInfo.announceForAccessibility(notice);
  }, [notice]);
  const state = sendButtonState({ text: value, busy, blocked });
  const outline = focused ? withAlpha(c.skyStrong, 0.6) : 'transparent';
  /* 알약 위 덧붙임 — 각자 불투명한 작은 판(지나가는 대화 위에서도 읽히게, 큰 빈 사각형 없이). 하나도 없으면 칸도 없다 */
  const notes: ReactNode[] = [];
  if (accessory) notes.push(<View key="accessory" style={{ alignSelf: 'stretch' }}>{accessory}</View>);
  if (notice) notes.push(<Note key="notice" c={c} color={c.danger} live text={notice} />);
  if (usage && !notice) notes.push(<Note key="usage" c={c} color={c.warn} text={usage} />);
  if (full) notes.push(<Note key="full" c={c} color={c.warn} text={full} />);
  else if (limit) notes.push(<Note key="limit" c={c} color={c.muted} text={u.composerNear(limit.len)} />);
  /* 잰 높이 알리기 — 마지막 알림이 사라지면 칸이 빠져 onLayout 이 0 을 알리지 않으므로 여기서 0 으로(대화가 빈 띠만큼 떠 있지 않게) */
  const noteCount = notes.length;
  useEffect(() => {
    onMetrics?.({ pillH, accessoriesH: noteCount ? stackH : 0 });
  }, [pillH, stackH, noteCount, onMetrics]);
  return (
    <View style={st.wrap}>
      {/* 안내가 있을 때만 안내 사이와 입력창 위의 작은 틈을 가린다. */}
      {noteCount > 0 && (
        <View pointerEvents="none" style={[st.noteBackdrop, { bottom: pillH - pillRadius(pillH), backgroundColor: c.page }]} />
      )}
      {notes.length ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          bounces={false}
          scrollEnabled={stackH > notesMaxH}
          style={{ maxHeight: notesMaxH, flexGrow: 0 }}>
          <View style={st.notes} onLayout={(e) => setStackH(Math.ceil(e.nativeEvent.layout.height))}>
            {notes}
          </View>
        </ScrollView>
      ) : null}
      <View
        onLayout={(e) => setPillH(Math.max(MIN_H, Math.round(e.nativeEvent.layout.height)))}
        style={[st.surface, { borderRadius: pillRadius(pillH), backgroundColor: c.chip, borderColor: outline, borderWidth: StyleSheet.hairlineWidth }]}>
        {wallpaper ? (
          <Press accessibilityRole="button" accessibilityLabel={wallpaper.label} onPress={wallpaper.open} style={st.sendHit}>
            <View style={[st.send, { backgroundColor: c.action }]}><Icon name="image-plus" size={20} color={c.onAction} /></View>
          </Press>
        ) : null}
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={(v) => {
            /* 한도는 여기서(네이티브 maxLength 의 잘라 넣기 길은 글자색을 잃는다 — C34). 줄인 값이 지금과 같아도 TextInput 이 네이티브 글을 맞춘다 */
            const b = boundComposerText(value, v, COMPOSER_MAX);
            setClipped(b.clipped);
            onChange(b.text);
          }}
          placeholder={placeholder}
          placeholderTextColor={c.muted}
          multiline
          scrollEnabled
          accessibilityLabel={t.composerA11y}
          accessibilityHint={u.composerLimitHint}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[st.input, { color: c.ink, paddingLeft: wallpaper ? 4 : 16, maxHeight: inputMaxH, paddingTop: inputPad, paddingBottom: inputPad }]}
        />
        <Press
          accessibilityRole="button"
          accessibilityLabel={t.composerSend}
          accessibilityState={{ disabled: state !== 'ready', busy: state === 'busy' }}
          disabled={state !== 'ready'}
          onPress={onSend}
          style={st.sendHit}>
          <View style={[st.send, { backgroundColor: state === 'disabled' ? c.chip : c.action, opacity: state === 'busy' ? 0.72 : 1 }]}>
            {state === 'busy' ? <ActivityIndicator size="small" color={c.onAction} /> : <Icon name="arrow-up" size={18} strokeWidth={2.6} color={state === 'ready' ? c.onAction : c.muted} />}
          </View>
        </Press>
      </View>
    </View>
  );
}

/** 알약 위 한 줄 알림 — 불투명한 작은 판 */
function Note({ c, color, text, live }: { c: Palette; color: string; text: string; live?: boolean }) {
  return (
    <View style={[st.note, { backgroundColor: c.card, borderColor: c.line }]}>
      <Text accessibilityLiveRegion={live ? 'polite' : undefined} style={[TYPE.sub, { color }]}>
        {text}
      </Text>
    </View>
  );
}

/** 빛 상자 — 기준점(입력 면 밑 GLOW.below) 위아래로 GLOW.height. 네 변에서 0 이 되고, 기준 아래쪽 절반은 창 바닥이 자른다 */
const BOX = GLOW.height * 2;

/**
 * 입력창 뒤 빛(12-09 → COACH-DM-1212: 대화 목록 뒤 층으로) — 꾸밈이라 누름을 받지 않고, 대화 글 뒤에 깔린다(입력 알약 · 쓰던 글 위로 번지지 않는다).
 * 입력창 뒤 빛(12-09) — 싱커 파랑 · 시안이 중심, 보라는 오른쪽에 약하게. 평상 14% / 6%, 입력에 초점이 있으면 22% / 10%(약 220ms, 움직임 줄이기면 바로).
 * 계속 움직이지 않는다. 투명도 줄이기 · 대비 높이기면 그리지 않는다(불투명한 입력 면 먼저). 라이트는 같은 색을 조금 옅게.
 */
export function ComposerGlow({ c, focused, style: place }: { c: Palette; focused: boolean; style?: StyleProp<ViewStyle> }) {
  const quiet = useQuietSurface(c);
  const light = useTheme() === 'light';
  const reduceMotion = useReducedMotion();
  const idle = composerGlow(false);
  const on = composerGlow(true);
  /* 초점 때 값으로 칠하고 평상은 그 비율만큼 옅게(파랑 · 보라의 비율이 거의 같다) */
  const rest = idle.blue / on.blue;
  const k = useSharedValue(focused ? 1 : rest);
  useEffect(() => {
    const to = focused ? 1 : rest;
    k.set(reduceMotion ? to : withTiming(to, { duration: 220 }));
  }, [focused, rest, reduceMotion, k]);
  const style = useAnimatedStyle(() => ({ opacity: k.value }));
  if (quiet) return null;
  const scale = light ? 0.7 : 1;
  return (
    <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[st.glow, place, style]}>
      <Svg width="100%" height={BOX}>
        <Defs>
          <RadialGradient id="composer-blue" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#38bdf8" stopOpacity={on.blue * scale} />
            <Stop offset="0.6" stopColor="#3b82f6" stopOpacity={on.blue * scale * 0.7} />
            <Stop offset="1" stopColor="#3b82f6" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="composer-violet" cx="68%" cy="52%" rx="32%" ry="44%">
            <Stop offset="0" stopColor="#8b5cf6" stopOpacity={on.violet * scale} />
            <Stop offset="0.6" stopColor="#8b5cf6" stopOpacity={on.violet * scale * 0.6} />
            <Stop offset="1" stopColor="#8b5cf6" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={BOX} fill="url(#composer-blue)" />
        <Rect x="0" y="0" width="100%" height={BOX} fill="url(#composer-violet)" />
      </Svg>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  glow: { position: 'absolute', height: BOX },
  wrap: { width: '100%', maxWidth: READ_MAX, alignSelf: 'center', gap: DM.stackGap },
  noteBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  notes: { gap: 4, alignItems: 'flex-start' },
  note: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, paddingVertical: 5, borderCurve: 'continuous' },
  surface: { flexDirection: 'row', alignItems: 'flex-end', minHeight: MIN_H, borderCurve: 'circular' },
  input: { flex: 1, minHeight: MIN_H, fontSize: 16, paddingRight: 4 },
  sendHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  send: { width: 34, height: 34, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
});
