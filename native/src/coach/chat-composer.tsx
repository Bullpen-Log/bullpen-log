import { useState, type Ref } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { RADIUS, TYPE, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { sendButtonState } from './chat-follow';

/** 입력 면 — 기본 글씨 약 52pt 로 시작해 약 116pt 까지 자라고, 넘으면 면 안에서 굴린다 */
const MIN_H = 52;
const MAX_H = 116;
/** 읽기 폭 — 넓은 화면에서도 답 · 입력은 약 660pt 안(sinker-coach-chat-design 치수와 색) */
export const READ_MAX = 660;

/**
 * 코치 대화 입력부(2026-12-08 대화 화면 다시 그리기) — 한 장의 떠 있는 면 안에 글과 보내기 화살표. 보낼 수 있을 때만 행동 색,
 * 보내는 중(돌개) · 못 보냄(흐린 칩 색)은 따로 보인다. 쓰던 글 · 500자 · 한글 조합 · 커서는 부르는 쪽 저장소(coach/thread-store.ts) 그대로.
 * 입력에 초점이 있으면 옅은 하늘 테두리. 개인 정보 안내는 입력 바로 밑에 늘 둔다.
 */
export function ChatComposer({
  c,
  inputRef,
  value,
  onChange,
  placeholder,
  onSend,
  busy,
  blocked,
  notice,
  usage,
}: {
  c: Palette;
  inputRef: Ref<TextInputInstance>;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  onSend: () => void;
  busy: boolean;
  /** 확인되지 않은 기록 · 막힘 — 보내기를 막는다 */
  blocked: boolean;
  /** 막힘 · 실패 알림(빨강) */
  notice: string | null;
  /** 남은 마디 알림(주의 색) */
  usage: string | null;
}) {
  const [focused, setFocused] = useState(false);
  const state = sendButtonState({ text: value, busy, blocked });
  const outline = focused ? withAlpha(c.skyStrong, 0.6) : c.line;
  return (
    <View style={st.wrap}>
      {notice ? <Text accessibilityLiveRegion="polite" style={[TYPE.sub, { color: c.danger }]}>{notice}</Text> : null}
      {usage && !notice ? <Text style={[TYPE.sub, { color: c.warn }]}>{usage}</Text> : null}
      <View style={[st.surface, { backgroundColor: c.card, borderColor: outline, borderWidth: focused ? 1 : StyleSheet.hairlineWidth, boxShadow: c.float }]}>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={c.muted}
          multiline
          maxLength={500}
          scrollEnabled
          accessibilityLabel="코치에게 할 말"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[st.input, { color: c.ink }]}
        />
        <Press
          accessibilityRole="button"
          accessibilityLabel="보내기"
          accessibilityState={{ disabled: state !== 'ready', busy: state === 'busy' }}
          disabled={state !== 'ready'}
          onPress={onSend}
          style={st.sendHit}>
          <View style={[st.send, { backgroundColor: state === 'disabled' ? c.chip : c.action, opacity: state === 'busy' ? 0.72 : 1 }]}>
            {state === 'busy' ? <ActivityIndicator size="small" color={c.onAction} /> : <Icon name="arrow-up" size={18} strokeWidth={2.6} color={state === 'ready' ? c.onAction : c.muted} />}
          </View>
        </Press>
      </View>
      <Text style={[TYPE.sub, { color: c.muted, paddingHorizontal: 4 }]}>이름 · 연락처는 적지 마세요.</Text>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { width: '100%', maxWidth: READ_MAX, alignSelf: 'center', gap: 6 },
  surface: { flexDirection: 'row', alignItems: 'flex-end', minHeight: MIN_H, borderRadius: 24, paddingLeft: 16, paddingRight: 4 },
  input: { flex: 1, minHeight: MIN_H, maxHeight: MAX_H, fontSize: 17, paddingTop: 15, paddingBottom: 15, paddingRight: 6 },
  sendHit: { width: 44, height: 44, marginBottom: 4, alignItems: 'center', justifyContent: 'center' },
  send: { width: 36, height: 36, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
});
