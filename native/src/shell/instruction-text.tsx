import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { instructionSections } from '~/lib/instruction-blocks';
import { Icon } from '~/shell/icon';
import { TYPE, type Palette } from '~/lib/ui';

/**
 * 운동·드릴 원문을 펼쳐 읽는 공통 본문. 주의사항을 포함한 모든 구역을 표시한다.
 * folded 에 든 제목의 구역은 접힌 채로 시작하고 제목을 누르면 펼친다(2026-11-28 김민: 운동 상세의 '이렇게 하세요').
 */
export function InstructionText({ text, c, folded = [] }: { text: string; c: Palette; folded?: readonly string[] }) {
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  return (
    <View style={styles.sections}>
      {instructionSections(text).map((section, index) => {
        const foldable = section.title != null && folded.includes(section.title);
        const shut = foldable && !open.has(index);
        const titleStyle = [TYPE.card, styles.title, { color: section.caution ? c.warn : c.ink }];
        return (
          <View key={index} style={[styles.section, section.caution && { backgroundColor: c.warnBg, borderColor: c.warnLine, borderWidth: 1, borderRadius: 14, padding: 14 }]}>
            {foldable ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: !shut }}
                onPress={() => setOpen((cur) => {
                  const next = new Set(cur);
                  if (next.has(index)) next.delete(index);
                  else next.add(index);
                  return next;
                })}
                style={styles.foldHead}
              >
                <Text style={[titleStyle, { flex: 1 }]}>{section.title}</Text>
                <View style={{ transform: [{ rotate: shut ? '0deg' : '180deg' }] }}>
                  <Icon name="chevron-down" size={18} color={c.muted} />
                </View>
              </Pressable>
            ) : section.title ? (
              <Text accessibilityRole="header" selectable style={titleStyle}>{section.title}</Text>
            ) : null}
            {shut
              ? null
              : section.lines.map((line, n) => (
                  <Text key={n} selectable style={[TYPE.reading, { color: c.ink }]}>
                    {line.marker ? <Text style={{ color: section.caution ? c.warn : c.link, fontWeight: '600' }}>{line.marker} </Text> : null}
                    {line.text}
                  </Text>
                ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  sections: { gap: 22 },
  section: { gap: 10 },
  title: { lineHeight: 24 },
  foldHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
});
