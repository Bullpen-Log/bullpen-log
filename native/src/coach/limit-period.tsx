import { coachCopy } from './i18n';
import { Text, View } from 'react-native';
import type { CoachLimit, CoachSaved } from '@/lib/coach/answers';
import { periodEnds } from '@/lib/coach/period';
import { usePalette } from '~/lib/ui';
import { useAppCoachLocale } from '~/lib/app-language';
import { Press } from '~/shell/press';

export type Ends = NonNullable<CoachSaved['limitUntil']>;
export function selectedEnds(limits: readonly CoachLimit[], ends: Ends = {}): Ends {
  return Object.fromEntries(limits.flatMap((k) => (ends[k] ? [[k, ends[k]]] : [])));
}

export function LimitPeriod({
  day,
  label,
  value,
  disabled,
  change,
}: {
  day: string;
  label: string;
  value?: string;
  disabled: boolean;
  change: (end?: string) => void;
}) {
  const c = usePalette();
  const t = coachCopy(useAppCoachLocale()).limitPeriod;
  const ends = [...periodEnds(day), undefined];
  const choices = ends.map((end, i) => ({ end, title: t[i] })).filter(({ end }, i) => ends.indexOf(end) === i);
  if (value && !ends.includes(value)) choices.unshift({ end: value, title: value.slice(5) });
  return (
    <View style={{ gap: 6, marginBottom: 14 }}>
      <Text style={{ color: c.muted, fontSize: 14 }}>
        {label} · {value ? value + t[4] : t[3]}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {choices.map(({ end, title }) => (
          <Press
            key={end ?? 'always'}
            accessibilityRole="radio"
            accessibilityLabel={label + ' ' + title}
            accessibilityState={{ selected: end === value }}
            disabled={disabled}
            onPress={() => change(end)}
            style={{
              minHeight: 44,
              paddingHorizontal: 10,
              justifyContent: 'center',
              borderRadius: 12,
              backgroundColor: c.raised,
              borderWidth: 1,
              borderColor: end === value ? c.link : c.line,
            }}
          >
            <Text
              style={{
                fontSize: 14,
                color: end === value ? c.link : c.ink,
                fontWeight: end === value ? '700' : '500',
              }}
            >
              {title}
            </Text>
          </Press>
        ))}
      </View>
    </View>
  );
}
