import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { VELO_SOURCE_LABEL, type VeloSource, type VeloValue } from '@/lib/mechanics/throwing-velo-plan';
import { RpcError, markWrite, rpc } from '~/lib/rpc';
import { withAlpha, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { s } from '~/training/screen';
import { createRequestIds } from './velocity-request';

/**
 * 비시즌 구속 훈련 16주 일정 화면(VELO-16W-01)이 같이 쓰는 작은 조각 — 쓰기 한 번에 하나 · 같은 요청 id 재사용 · 칩 · 확인 상자 · 값의 출처 표시.
 * 날짜 · 순서 · 자격은 서버가 정한다(mechanics.velocityStep — lib/mechanics/throwing-velo.ts). 이 조각들은 그린 것을 누르게 할 뿐이다.
 */

/** 서버 isThrowingId 모양(UUID v4) — 앱에는 crypto.randomUUID 가 없다 */
export const newId = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    return (ch === 'x' ? r : (r & 3) | 8).toString(16);
  });

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
/** 'YYYY-MM-DD' → '12월 22일(월)' */
export const dayLabel = (key: string, weekday = true) => {
  const [y, m, d] = key.split('-').map(Number);
  const w = weekday ? `(${WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})` : '';
  return `${m}월 ${d}일${w}`;
};

const SAVED_BEFORE = '앞서 보낸 기록이 이미 저장되어 있습니다.\n저장된 값을 확인하고, 다르면 고쳐 주십시오.';

export type VeloWriteResult = { ok: true; token?: string } | { error: string; code?: string };

/**
 * 쓰기 하나씩 — 누르는 동안 다른 단추를 막고, 끝나면 다시 읽는다. 응답을 잃은 뒤 같은 값을 다시 보내면 같은 요청 id 라 한 번만 남고,
 * 값을 고쳐 보내면 새 id 로 보내 이미 저장된 값이 있으면 그 값을 보이고 알린다(velocity-request.ts).
 * 화면이 본 판(rev)을 함께 보내 다른 기기에서 바뀐 뒤의 늦은 쓰기를 막는다. 실패는 그 자리 한 줄로(성공한 척하지 않는다).
 */
export function useVeloWrite(reload: () => Promise<void> | void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const [ids] = useState(() => createRequestIds(newId));
  async function run(key: string, action: string, input: Record<string, unknown>): Promise<VeloWriteResult | null> {
    if (running.current) return null;
    running.current = true;
    setBusy(key);
    setError(null);
    const { rid, unsure } = ids.take(key, input);
    try {
      const r = await rpc<VeloWriteResult>(action, { ...input, rid });
      ids.settle(key);
      if ('error' in r) {
        setError(unsure && r.code === 'stale' ? SAVED_BEFORE : r.error);
        if (r.code) await reload();
        return r;
      }
      markWrite();
      await reload();
      return r;
    } catch (e) {
      /* 연결 실패는 같은 요청 id 를 남겨 둔다 — 다시 누르면 한 번만 남는다 */
      setError(e instanceof RpcError && e.code === 'update' ? '앱을 업데이트한 뒤 다시 시도해 주십시오.' : '연결을 확인한 뒤 다시 시도해 주십시오.\n같은 기록은 한 번만 남습니다.');
      return null;
    } finally {
      running.current = false;
      setBusy(null);
    }
  }
  return { busy, error, run, clearError: () => setError(null) };
}
export type VeloWrite = ReturnType<typeof useVeloWrite>;

export function Badge({ label, tone = 'muted', c }: { label: string; tone?: 'muted' | 'link' | 'danger'; c: Palette }) {
  const color = tone === 'link' ? c.link : tone === 'danger' ? c.danger : c.muted;
  return (
    <View style={[u.tag, { borderColor: tone === 'muted' ? c.line : withAlpha(color, 0.5) }]}>
      <Text style={[s.tiny, { color }]}>{label}</Text>
    </View>
  );
}

const SOURCE_TONE: Record<VeloSource, 'muted' | 'link' | 'danger'> = { source: 'muted', coach: 'link', na: 'muted', unset: 'danger' };
/** 처방 값 한 줄 — 이름 · 값 · 출처(원문 명시 / 코치 지정 / 해당 없음 / 미확정) */
export function ValueRow({ label, value, c }: { label: string; value: VeloValue; c: Palette }) {
  return (
    <View style={u.valueRow} accessible accessibilityLabel={`${label}, ${value.text}, ${VELO_SOURCE_LABEL[value.source]}`}>
      <Text style={[s.small, { color: c.muted, width: 92 }]}>{label}</Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.ink, flex: 1 }]}>
        {value.text}
      </Text>
      <Badge label={VELO_SOURCE_LABEL[value.source]} tone={SOURCE_TONE[value.source]} c={c} />
    </View>
  );
}

export function Chip({ label, on, onPress, c, a11y, disabled }: { label: string; on: boolean; onPress: () => void; c: Palette; a11y?: string; disabled?: boolean }) {
  return (
    <Press
      accessibilityRole="radio"
      accessibilityState={{ selected: on, disabled: !!disabled }}
      accessibilityLabel={a11y ?? label}
      disabled={disabled}
      onPress={onPress}
      style={[s.chip, { backgroundColor: on ? c.raised : c.chip, opacity: disabled ? 0.5 : 1 }]}
    >
      <Text style={[s.body, { color: on ? c.ink : c.muted, fontWeight: on ? '600' : '400' }]}>{label}</Text>
    </Press>
  );
}

export function Check({ label, on, onPress, c }: { label: string; on: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={onPress} style={u.check}>
      <View style={[u.box, { borderColor: on ? c.link : c.line, backgroundColor: on ? c.link : 'transparent' }]}>
        {on ? <Text style={[s.smallBold, { color: c.onAction }]}>✓</Text> : null}
      </View>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink, flex: 1 }]}>
        {label}
      </Text>
    </Press>
  );
}

export function Reason({ text, tone = 'muted', c }: { text: string; tone?: 'muted' | 'danger' | 'link'; c: Palette }) {
  const color = tone === 'danger' ? c.danger : tone === 'link' ? c.link : c.muted;
  return (
    <View accessibilityLiveRegion="polite" style={[u.reason, { backgroundColor: withAlpha(color, 0.1) }]}>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: tone === 'muted' ? c.ink : color, flex: 1 }]}>
        {text}
      </Text>
    </View>
  );
}

export function ErrorLine({ text, c }: { text: string | null; c: Palette }) {
  return text ? <Reason text={text} tone="danger" c={c} /> : null;
}

/** 숫자 · 글 입력 한 칸 */
export function Field({
  label,
  value,
  onChange,
  c,
  numeric = true,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  c: Palette;
  numeric?: boolean;
  placeholder?: string;
}) {
  return (
    <View style={{ gap: 4, minWidth: 96, flexGrow: 1 }}>
      <Text style={[s.tiny, { color: c.muted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        accessibilityLabel={label}
        style={[u.input, { borderColor: c.line, color: c.ink, backgroundColor: c.page }]}
      />
    </View>
  );
}

export const u = StyleSheet.create({
  tag: { borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44, paddingVertical: 6 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  input: { minHeight: 44, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth * 2, paddingHorizontal: 12, fontSize: 17 },
  list: { borderRadius: 20, paddingHorizontal: 16 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  progress: { flexDirection: 'row', gap: 3 },
  progressSeg: { flex: 1, height: 4, borderRadius: 2 },
});
