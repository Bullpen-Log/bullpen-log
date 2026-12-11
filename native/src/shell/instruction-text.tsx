import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { instructionMethod, METHOD_TITLE } from '~/lib/instruction-blocks';
import { Icon } from '~/shell/icon';
import { TYPE, type Palette } from '~/lib/ui';

export function InstructionText({ text, c, folded = false }: { text: string; c: Palette; folded?: boolean }) {
  const [open, setOpen] = useState(true);
  const lines = instructionMethod(text);
  if (!lines.length) return null;
  const titleStyle = [TYPE.card, styles.title, { color: c.ink }];
  return (
    <View style={styles.section}>
      {folded ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((v) => !v)} style={styles.foldHead}>
          <Text style={[titleStyle, { flex: 1 }]}>{METHOD_TITLE}</Text>
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <Icon name="chevron-down" size={18} color={c.muted} />
          </View>
        </Pressable>
      ) : <Text accessibilityRole="header" style={titleStyle}>{METHOD_TITLE}</Text>}
      {(!folded || open) && lines.map((line, n) => (
        <Text key={n} selectable style={[TYPE.reading, { color: c.ink }]}>
          {line.marker ? <Text style={{ color: c.link, fontWeight: '600' }}>{line.marker} </Text> : null}
          {line.text}
        </Text>
      ))}
      {/* 운동마다 적던 '통증이 생기면 중단합니다'를 걷고 여기 한 줄로(scripts/library-method-generic-lines-2026-12-11.mjs) */}
      {(!folded || open) && <Text style={[TYPE.sub, { color: c.muted }]}>하다가 아프면 바로 멈추세요.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  title: { lineHeight: 24 },
  foldHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
});
