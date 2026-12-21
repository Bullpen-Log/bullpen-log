import { sameEnds } from '@/lib/coach/period';
import { LimitPeriod, selectedEnds, type Ends } from '~/coach/limit-period';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { saveCoachAnswer } from '@/app/actions/coach';
import type { CoachLimit } from '@/lib/coach/answers';
import { limitSummary, sameLimits, trainingLimitOptions, trainingLimits } from '@/lib/coach/training-limits';
import { rpc } from '~/lib/rpc';
import { usePalette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';
import { Sheet } from '~/workout/sheets';

type Props = {
  all: CoachLimit[];
  day?: string;
  ends?: Ends;
  related: CoachLimit[];
  busy: boolean;
  onSaved: (limits: CoachLimit[], ends?: Ends) => void;
  reload: () => void;
};

export function CoachLimitNotice({ all, related, busy, onSaved, reload, day, ends = {} }: Props) {
  const c = usePalette();
  const [edit, setEdit] = useState<{
    original: CoachLimit[];
    draft: CoachLimit[];
    previous: Ends;
    ends: Ends;
    day?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const until = related.length === 1 && ends[related[0]];
  const summary = until
    ? trainingLimitOptions.find((o) => o.value === related[0])!.label + ' · ' + until + '까지 제외해요.'
    : limitSummary(related);
  const selected = edit && selectedEnds(edit.draft, edit.ends);
  const unchanged = !!edit && sameLimits(edit.original, edit.draft) && sameEnds(edit.previous, selected);
  const close = () => {
    if (!pending.current) setEdit(null);
  };
  const save = async () => {
    if (!edit || pending.current || busy) return;
    pending.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await rpc<Awaited<ReturnType<typeof saveCoachAnswer>>>('coach.saveCoachAnswer', 'limits', {
        previousLimits: edit.original,
        limits: edit.draft,
        ...(edit.day ? { periodDay: edit.day, previousLimitUntil: edit.previous, limitUntil: selected } : {}),
      });
      if ('error' in result || !sameLimits(edit.draft, trainingLimits(result.answers.limits))) {
        setEdit(null);
        reload();
        toast('설정을 저장하지 못했어요. 최신 코치 설정을 확인해 주세요.', 'error');
        return;
      }
      setEdit(null);
      onSaved(trainingLimits(result.answers.limits), result.answers.limitUntil);
      toast('피해야 할 동작을 저장했어요.');
    } catch {
      setError('저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  if (!summary && !edit) return null;
  return (
    <>
      {summary ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={summary + ' 피해야 할 동작 설정'}
          disabled={busy}
          style={st.notice}
          onPress={() => {
            setError(null);
            setEdit({ original: all, draft: all, previous: ends, ends, day });
          }}
        >
          <Icon name="info" size={17} color={c.link} />
          <Text style={[st.summary, { color: c.ink }]}>{summary}</Text>
          <View style={st.tail}>
            <Text style={[st.action, { color: c.link }]}>설정</Text>
            <Icon name="chevron-right" color={c.link} size={15} />
          </View>
        </Press>
      ) : null}
      {edit ? (
        <Sheet
          open
          fit
          c={c}
          onClose={close}
          title="피해야 할 동작"
          description="코치 설정에서 고른 동작은 새로 만드는 운동에서 빠져요. 전문가가 제한한 동작은 그대로 두세요."
          footer={
            <View style={{ gap: 8 }}>
              {error ? (
                <Text accessibilityRole="alert" style={{ color: c.danger }}>
                  {error}
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Press accessibilityRole="button" disabled={saving} onPress={close} style={st.cancel}>
                  <Text style={[st.action, { color: c.muted }]}>취소</Text>
                </Press>
                <Press
                  accessibilityRole="button"
                  disabled={saving || unchanged}
                  onPress={() => void save()}
                  style={[st.save, { backgroundColor: unchanged ? c.raised : '#396ea4' }]}
                >
                  <Text style={[st.action, { color: unchanged ? c.muted : '#fff' }]}>
                    {saving ? '저장 중…' : '저장'}
                  </Text>
                </Press>
              </View>
            </View>
          }
        >
          {trainingLimitOptions.map(({ value, label }) => {
            const checked = edit.draft.includes(value);
            return (
              <View key={value}>
                <Press
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  disabled={saving}
                  onPress={() => {
                    setError(null);
                    setEdit({
                      ...edit,
                      draft: checked ? edit.draft.filter((x) => x !== value) : [...edit.draft, value],
                    });
                  }}
                  style={[st.row, { borderTopColor: c.line }]}
                >
                  <Text style={[st.name, { color: c.ink }]}>{label}</Text>
                  <View
                    style={[
                      st.check,
                      {
                        borderColor: checked ? c.link : c.muted,
                        backgroundColor: checked ? c.link : 'transparent',
                      },
                    ]}
                  >
                    {checked ? <Icon name="check" color={c.page} size={16} strokeWidth={3} /> : null}
                  </View>
                </Press>
                {checked && edit.day && (
                  <LimitPeriod
                    label={label}
                    day={edit.day}
                    value={edit.ends[value]}
                    disabled={saving}
                    change={(end) => setEdit({ ...edit, ends: { ...edit.ends, [value]: end } })}
                  />
                )}
              </View>
            );
          })}
        </Sheet>
      ) : null}
    </>
  );
}

const st = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    minHeight: 48,
    gap: 9,
    alignItems: 'center',
    marginVertical: -7,
    paddingVertical: 6,
  },
  summary: { flex: 1, fontSize: 14, lineHeight: 21, fontWeight: '500' },
  tail: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  action: { fontSize: 15, fontWeight: '700' },
  row: {
    minHeight: 54,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  name: { flex: 1, fontSize: 16, fontWeight: '600' },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancel: { minHeight: 50, minWidth: 64, alignItems: 'center', justifyContent: 'center' },
  save: { minHeight: 50, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 15 },
});
