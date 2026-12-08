import { DatePicker, Host } from '@expo/ui/swift-ui';
import { datePickerStyle, labelsHidden } from '@expo/ui/swift-ui/modifiers';
import { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePrefs } from '~/lib/prefs';
import { CONTROL, RADIUS, TYPE, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { Sheet } from '~/workout/sheets';
import { isDateKey } from './intent';
import type { RecordsRange } from './model';

const MIN_DATE = '1900-01-01';
const PICKER_STYLE = [datePickerStyle('wheel'), labelsHidden()];
const FIELDS = [{ field: 'from', label: '시작일' }, { field: 'to', label: '종료일' }] as const;
const localDate = (date: string) => new Date(`${date}T12:00:00`);
const dateKey = (date: Date) =>
  [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');

export function RecordsRangeSheet({ initial, today, onClose, onApply, c }: {
  initial: RecordsRange;
  today: string;
  onClose: () => void;
  onApply: (range: RecordsRange) => void;
  c: Palette;
}) {
  const [draft, setDraft] = useState(initial);
  const [field, setField] = useState<keyof RecordsRange>('from');
  const { theme } = usePrefs();
  const valid = isDateKey(draft.from) && isDateKey(draft.to)
    && draft.from >= MIN_DATE && draft.from <= draft.to && draft.to <= today;

  const pick = (value: Date) => {
    const day = dateKey(value);
    if (day < MIN_DATE || day > today) return;
    setDraft((last) => field === 'from'
      ? { from: day, to: day > last.to ? day : last.to }
      : { from: day < last.from ? day : last.from, to: day });
  };

  return (
    <Sheet
      fit open onClose={onClose} title="기간 선택" c={c}
      footer={
        <Press
          accessibilityRole="button" accessibilityLabel="기간 적용" disabled={!valid}
          onPress={() => onApply(draft)}
          style={[styles.apply, { backgroundColor: c.action, opacity: valid ? 1 : 0.45 }]}
        >
          <Text style={[TYPE.button, { color: c.onAction }]}>적용</Text>
        </Press>
      }
    >
      <View style={styles.fields}>
        {FIELDS.map(({ field: key, label }) => (
          <Press
            key={key} accessibilityRole="button" accessibilityLabel={`${label} ${draft[key]}`}
            accessibilityState={{ selected: field === key }} onPress={() => setField(key)}
            style={[styles.field, { backgroundColor: field === key ? c.skyTint : c.card, borderColor: field === key ? c.link : c.line }]}
          >
            <Text style={[TYPE.sub, { color: c.muted }]}>{label}</Text>
            <Text style={[TYPE.body, { color: c.ink, fontWeight: '700' }]}>{draft[key]}</Text>
          </Press>
        ))}
      </View>
      {Platform.OS === 'ios' ? (
        <Host colorScheme={theme === 'system' ? undefined : theme === 'light' ? 'light' : 'dark'} seedColor={c.action} style={styles.picker}>
          <DatePicker
            key={field} title={field === 'from' ? '시작일' : '종료일'} selection={localDate(draft[field])}
            range={{ start: localDate(MIN_DATE), end: localDate(today) }}
            displayedComponents={['date']} onDateChange={pick} modifiers={PICKER_STYLE}
          />
        </Host>
      ) : (
        <TextInput
          key={field} accessibilityLabel={field === 'from' ? '시작일 입력' : '종료일 입력'}
          value={draft[field]} autoCorrect={false} maxLength={10} placeholder="YYYY-MM-DD"
          onChangeText={(value) => setDraft((last) => ({ ...last, [field]: value }))}
          style={[styles.input, { backgroundColor: c.card, color: c.ink }]}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  field: { flex: 1, minWidth: 124, minHeight: 60, borderRadius: RADIUS.inset, borderWidth: StyleSheet.hairlineWidth, padding: 10, gap: 3 },
  picker: { width: '100%', height: 205 },
  input: { minHeight: 48, borderRadius: 14, paddingHorizontal: 14, marginTop: 12, fontSize: 16 },
  apply: { alignItems: 'center', justifyContent: 'center', minHeight: CONTROL.height, borderRadius: RADIUS.pill },
});
