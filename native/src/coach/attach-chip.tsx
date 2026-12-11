import { StyleSheet, Text, TextInput, View } from 'react-native';
import { TYPE, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';

/**
 * 입력칸 위 '붙일 자료' 칩(COACH-UX-135 4 · CONTEXT-ACCEPTANCE) — 처음엔 미리보기(흐린 테두리 · '붙이지 않음').
 * 이름 붙은 '붙이기'를 눌러야 보낼 때 함께 간다. 보낼 칸을 그대로 읽어 주고, ✕ 는 미리보기째 닫는다.
 */
export function AttachChip({ c, on, label, a11y, state, hint, toggle, toggleA11y, dismiss, videoNote, onToggle, onDismiss, note }: {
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
}) {
  return (
    <View style={[st.box, { borderColor: on ? c.link : c.line, backgroundColor: on ? c.skyTint : c.card, borderStyle: on ? 'solid' : 'dashed' }]}>
      <View style={st.row}>
        <View style={st.text} accessible accessibilityLabel={a11y} accessibilityHint={hint}>
          <Text style={[TYPE.sub, { color: on ? c.link : c.muted, fontWeight: '600' }]}>{state}</Text>
          <Text numberOfLines={3} style={[TYPE.sub, { color: c.ink }]}>
            {label}
          </Text>
        </View>
        <Press
          accessibilityRole="button"
          accessibilityLabel={toggleA11y}
          accessibilityState={{ checked: on }}
          onPress={onToggle}
          style={[st.toggle, { backgroundColor: on ? c.card : c.action }]}
        >
          <Text style={[TYPE.sub, { color: on ? c.ink : c.onAction, fontWeight: '700' }]}>{toggle}</Text>
        </Press>
        <Press accessibilityRole="button" accessibilityLabel={dismiss} onPress={onDismiss} hitSlop={8} style={st.x}>
          <Icon name="x" size={16} color={c.muted} />
        </Press>
      </View>
      {note ? (
        <View style={st.noteRow}>
          <TextInput
            value={note.value}
            onChangeText={note.onChange}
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
      {videoNote ? <Text style={[TYPE.sub, { color: c.muted }]}>{videoNote}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, paddingLeft: 12, paddingVertical: 6, gap: 4, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { flex: 1, gap: 2 },
  toggle: { minHeight: 44, minWidth: 64, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  x: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 8 },
  note: { flex: 1, minHeight: 44, maxHeight: 96, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  only: { minHeight: 44, minWidth: 56, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
