import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FS_MAX } from '~/compare/fit';
import type { DrawTool } from '~/compare/ui/annotation-layer';
import { TYPE } from '~/lib/ui';
import { useComparePalette } from '~/compare/ui/compare-palette';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';

/**
 * 비교 화면의 작은 공용 조각. 도구 창 · 장면 · 메모 · 영상 정보는 한 화면 작은 창(workbench · workspace-parts)이 그린다(2026-11-02 한 화면 개편).
 * 여기는 글 한 줄 받기(비교 이름) 시트와 그리기 도구 표만 남긴다.
 */

/** 아래에서 올라오는 작은 시트 — 내용이 짧아 굴리지 않는다. 닫기 · 주 단추는 자판 위 */
export function Sheet({ title, onClose, children, primary }: { title: string; onClose: () => void; children: React.ReactNode; primary?: { label: string; onPress: () => void; disabled?: boolean } }) {
  const c = useComparePalette();
  const inset = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.sheetWrap}>
        <Pressable accessibilityRole="button" accessibilityLabel="닫기" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[st.sheet, { backgroundColor: c.card, paddingBottom: inset.bottom + 12 }]}>
          <View style={st.sheetHead}>
            <Text accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={FS_MAX} style={[TYPE.section, { color: c.ink, flex: 1 }]}>
              {title}
            </Text>
            <Press accessibilityRole="button" accessibilityLabel="닫기" onPress={onClose} style={st.iconBtn}>
              <Icon name="x" size={20} color={c.muted} />
            </Press>
          </View>
          <View style={{ gap: 12 }}>{children}</View>
          {primary ? (
            <Press
              accessibilityRole="button"
              accessibilityState={{ disabled: !!primary.disabled }}
              disabled={primary.disabled}
              onPress={primary.onPress}
              style={[st.primary, { backgroundColor: c.action }, primary.disabled && { opacity: 0.4 }]}
            >
              <Text maxFontSizeMultiplier={FS_MAX} style={[TYPE.button, { color: c.onAction }]}>
                {primary.label}
              </Text>
            </Press>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** 글 한 줄 받기(비교 이름 · 글 그림 · 길이 보정 · 시각) — 메모는 쪽으로 나누는 편집 줄(note-editor.tsx)이 받는다 */
export function TextSheet({
  title,
  initial,
  placeholder,
  numeric,
  max = 60,
  onDone,
  onClose,
}: {
  title: string;
  initial?: string;
  placeholder: string;
  numeric?: boolean;
  max?: number;
  onDone: (text: string) => void;
  onClose: () => void;
}) {
  const c = useComparePalette();
  const [text, setText] = useState(initial ?? '');
  const done = () => text.trim() && onDone(text.trim());
  return (
    <Sheet title={title} onClose={onClose} primary={{ label: '저장', onPress: done, disabled: !text.trim() }}>
      <TextInput
        autoFocus
        value={text}
        onChangeText={(t) => setText(t.slice(0, max))}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        keyboardType={numeric ? 'numbers-and-punctuation' : 'default'}
        returnKeyType="done"
        onSubmitEditing={done}
        accessibilityLabel={title}
        style={[st.input, { color: c.ink, borderColor: c.line, backgroundColor: c.page }]}
      />
    </Sheet>
  );
}

/* ---- 그리기 도구(R12 — 열두 가지 그대로) ---- */

/* 그리기 도구 넷(2026-12-21 단순화) — 그린 그림은 누르면 고르고, 고른 그림은 끌어 옮긴다(고르기 도구 없음) */
export const DRAW_TOOLS: { kind: DrawTool; label: string; icon: IconName }[] = [
  { kind: 'line', label: '선', icon: 'minus' },
  { kind: 'angle', label: '각도', icon: 'chevron-right' },
  { kind: 'circle', label: '원', icon: 'circle' },
  { kind: 'free', label: '펜', icon: 'pencil' },
];
const st = StyleSheet.create({
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  primary: { minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12, fontSize: 17, minHeight: 48 },
});
