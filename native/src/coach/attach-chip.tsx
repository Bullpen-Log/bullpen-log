import { useEffect } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { TYPE, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { CHIP_LINE_H, type ChipShape } from './attach-model';

/**
 * 입력칸 위 '붙일 자료' 칩(COACH-UX-135 4 · CONTEXT-ACCEPTANCE) — 처음엔 미리보기(흐린 테두리 · '붙이지 않음').
 * 낮은 창에서는 한 줄(shape 'line') — 메모 · 안내는 자판을 접으면 다시 보이고, 화면 읽기는 늘 온전한 글을 읽는다.
 * 이름 붙은 '붙이기'를 눌러야 보낼 때 함께 간다. 보낼 칸을 그대로 읽어 주고, ✕ 는 미리보기째 닫는다.
 */
export function AttachChip({ c, on, label, a11y, state, hint, toggle, toggleA11y, dismiss, videoNote, onToggle, onDismiss, note, shape = 'full', onNoteFocus }: {
  c: Palette;
  on: boolean;
  label: string;
  a11y: string;
  state: string;
  hint: string;
  toggle: string;
  toggleA11y: string;
  dismiss: string;
  videoNote: string | null;
  onToggle: () => void;
  onDismiss: () => void;
  /** 영상 비교만 — 선수가 직접 쓰는 메모 칸(빈 칸에서 시작) · '메모만' 고르기 */
  note?: { value: string; max: number; placeholder: string; a11y: string; only: boolean; onlyLabel: string; onlyA11y: string; onChange: (v: string) => void; onOnly: () => void } | null;
  shape?: ChipShape;
  onNoteFocus?: (on: boolean) => void;
}) {
  const line = shape === 'line';
  /* 칩째 사라지면 메모 칸의 초점 끝 알림이 오지 않는다 — 다음 칩이 메모 모양으로 시작하지 않게 한다 */
  useEffect(() => () => onNoteFocus?.(false), [onNoteFocus]);
  /* 한 줄 모양은 높이가 정해져 있어 글자도 그 안에서만 커진다 */
  const cap = line ? 1.7 : undefined;
  return (
    <View style={[st.box, shape !== 'full' && st.low, line && st.line, shape === 'note' && st.noteBox, { borderColor: on ? c.link : c.line, backgroundColor: on ? c.skyTint : c.card, borderStyle: on ? 'solid' : 'dashed' }]}>
      {shape !== 'note' ? (
      <View style={st.row}>
        <View style={[st.text, line && st.textLine]} accessible accessibilityLabel={a11y} accessibilityHint={hint}>
          <Text numberOfLines={line ? 1 : undefined} maxFontSizeMultiplier={cap} style={[TYPE.sub, { color: on ? c.link : c.muted, fontWeight: '600' }]}>{state}</Text>
          {line ? (
            <Text numberOfLines={1} maxFontSizeMultiplier={cap} style={[TYPE.sub, st.shrink, { color: c.ink }]}>{label}</Text>
          ) : (
            <Text numberOfLines={3} style={[TYPE.sub, { color: c.ink }]}>{label}</Text>
          )}
        </View>
        <Press
          accessibilityRole="button"
          accessibilityLabel={toggleA11y}
          accessibilityState={{ checked: on }}
          onPress={onToggle}
          hitSlop={line ? 6 : undefined}
          style={[st.toggle, line && st.toggleLine, { backgroundColor: on ? c.card : c.action }]}
        >
          <Text numberOfLines={line ? 1 : undefined} maxFontSizeMultiplier={cap} style={[TYPE.sub, { color: on ? c.ink : c.onAction, fontWeight: '700' }]}>{toggle}</Text>
        </Press>
        <Press accessibilityRole="button" accessibilityLabel={dismiss} onPress={onDismiss} hitSlop={8} style={st.x}>
          <Icon name="x" size={16} color={c.muted} />
        </Press>
      </View>
      ) : null}
      {note && shape !== 'line' ? (
        <View style={st.noteRow}>
          <TextInput
            value={note.value}
            onChangeText={note.onChange}
            onFocus={() => onNoteFocus?.(true)}
            onBlur={() => onNoteFocus?.(false)}
            maxLength={note.max}
            placeholder={note.placeholder}
            placeholderTextColor={c.muted}
            accessibilityLabel={note.a11y}
            multiline
            style={[TYPE.sub, st.note, { color: c.ink, borderColor: c.line }]}
          />
          {note.value.trim() ? (
            <Press accessibilityRole="switch" accessibilityLabel={note.onlyA11y} accessibilityState={{ checked: note.only }} onPress={note.onOnly} style={[st.only, { borderColor: note.only ? c.link : c.line }]}>
              <Text style={[TYPE.sub, { color: note.only ? c.link : c.muted, fontWeight: '600' }]}>{note.onlyLabel}</Text>
            </Press>
          ) : null}
        </View>
      ) : null}
      {videoNote && shape === 'full' ? <Text style={[TYPE.sub, st.videoNote, { color: c.muted }]}>{videoNote}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, paddingLeft: 12, paddingVertical: 6, gap: 4, marginBottom: 8 },
  low: { paddingVertical: 0, marginBottom: 0, gap: 0 },
  line: { height: CHIP_LINE_H, justifyContent: 'center', overflow: 'hidden' },
  noteBox: { borderWidth: 0 },
  textLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shrink: { flexShrink: 1 },
  toggleLine: { minHeight: 32, borderRadius: 16 },
  videoNote: { paddingRight: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { flex: 1, gap: 2 },
  toggle: { minHeight: 44, minWidth: 64, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  x: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 8 },
  note: { flex: 1, minHeight: 44, maxHeight: 96, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  only: { minHeight: 44, minWidth: 56, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
